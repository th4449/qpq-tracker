#!/usr/bin/env node

// scripts/ingest/congress-legislator-edges.js
//
// P6-T4. Build relationship edges around every sitting legislator:
//   held_office (legislator -> chamber body)
//   member_of (legislator -> committee body, when committee data
//     is available in the response)
//
// Companion to scripts/ingest/congress-members.js which only
// upserts the person entity. This script reads the existing
// bioguide-keyed entities from our DB, then walks the congress.gov
// committee endpoints to attach edges.
//
// Usage:
//   node scripts/ingest/congress-legislator-edges.js            # 119th congress
//   node scripts/ingest/congress-legislator-edges.js --congress 119
//   node scripts/ingest/congress-legislator-edges.js --dry-run

const { supabase, sleep, requireEnv, upsertEntity } = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");
const SLEEP_MS = 350;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const congress = parseInt(argVal("--congress") || "119", 10);


// ---------------------------------------------------------------------------
// Congress.gov API caller. 5000 requests per hour with the key; we sleep
// 350ms between calls so we stay well under the cap.
// ---------------------------------------------------------------------------
async function cg(pathname, params = {}) {
  const url = new URL(`${BASE}${pathname}`);
  url.searchParams.set("api_key", KEY);
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Congress ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(SLEEP_MS);
  return r.json();
}


// ---------------------------------------------------------------------------
// Find or create the House/Senate legislative_body entities.
// ---------------------------------------------------------------------------
async function upsertChamberBody(chamber) {
  if (chamber === "house") {
    return upsertEntity({
      name: "U.S. House of Representatives",
      type: "legislative_body",
      description: "Lower chamber of the United States Congress, comprising 435 voting members elected to two-year terms.",
      internal_key: "us_house_of_representatives",
      external_ids: {},
      metadata: {
        source: "congress_gov",
        description_source: "https://www.house.gov/the-house-explained",
      },
    });
  }
  if (chamber === "senate") {
    return upsertEntity({
      name: "U.S. Senate",
      type: "legislative_body",
      description: "Upper chamber of the United States Congress, comprising 100 members, two from each state, elected to six-year terms.",
      internal_key: "us_senate",
      external_ids: {},
      metadata: {
        source: "congress_gov",
        description_source: "https://www.senate.gov/about/origins-foundations.htm",
      },
    });
  }
  return null;
}


// ---------------------------------------------------------------------------
// Insert a relationship row if it doesn't already exist.
// Idempotent on (source, target, type).
// ---------------------------------------------------------------------------
async function upsertRelationship(sourceId, targetEntityId, type, opts = {}) {
  if (!sourceId || !targetEntityId) return false;
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", sourceId)
    .eq("target_entity_id", targetEntityId)
    .eq("relationship_type", type)
    .limit(1)
    .maybeSingle();
  if (existing) return false;
  if (dryRun) return true;

  const { error } = await supabase.from("relationships").insert({
    source_entity_id: sourceId,
    target_entity_id: targetEntityId,
    relationship_type: type,
    description: opts.description || null,
    date: opts.date || null,
    source_url: opts.source_url || null,
    metadata: opts.metadata || { source: "congress_gov" },
  });
  if (error) {
    console.warn(`  rel insert error (${type}): ${error.message.slice(0, 160)}`);
    return false;
  }
  return true;
}


// ---------------------------------------------------------------------------
// Committee body upsert. Each committee gets one entity row keyed by
// systemCode (the canonical congress.gov identifier like "ssbk00" for
// Senate Banking).
// ---------------------------------------------------------------------------
async function upsertCommitteeBody(committee, chamber) {
  const systemCode = committee.systemCode;
  if (!systemCode) return null;
  return upsertEntity({
    name: committee.name || committee.chamber + " Committee on " + systemCode,
    type: "legislative_body",
    description: `${chamber === "house" ? "House" : "Senate"} committee. System code ${systemCode}.`,
    internal_key: `congress_committee:${systemCode}`,
    external_ids: { congress_committee_system_code: systemCode },
    metadata: {
      source: "congress_gov",
      committee_url: committee.url || null,
      chamber: chamber,
    },
  });
}


// ---------------------------------------------------------------------------
// Walk committees for a chamber and stamp member_of edges from each
// committee member to the committee body entity.
// ---------------------------------------------------------------------------
async function processCommittees(chamberSlug, chamberLabel) {
  console.log(`\nFetching ${chamberLabel} committees ...`);
  let offset = 0;
  const committees = [];
  while (true) {
    const data = await cg(`/committee/${congress}/${chamberSlug}`, {
      limit: 250,
      offset,
    });
    const items = data.committees || [];
    committees.push(...items);
    if (items.length < 250) break;
    offset += 250;
  }
  console.log(`  ${committees.length} ${chamberLabel} committees found`);

  let memberEdges = 0;
  let committeesProcessed = 0;
  for (const c of committees) {
    if (!c.systemCode) continue;
    // Skip subcommittees on the first pass; many of them are sparsely
    // documented and add noise. We can extend later if needed.
    if (c.subcommittees && Array.isArray(c.subcommittees)) {
      // The committee endpoint returns subcommittees inline; we only
      // create the parent-committee body here.
    }
    const committeeBodyId = await upsertCommitteeBody(c, chamberSlug);
    if (!committeeBodyId) continue;
    committeesProcessed++;

    // Pull this committee's members
    try {
      const detail = await cg(`/committee/${congress}/${chamberSlug}/${c.systemCode}`);
      const members = detail.committee?.members || [];
      for (const m of members) {
        const bioguide = m.bioguideId;
        if (!bioguide) continue;
        const { data: personRow } = await supabase
          .from("entities")
          .select("id")
          .filter("external_ids->>bioguide", "eq", bioguide)
          .maybeSingle();
        if (!personRow) continue;
        const added = await upsertRelationship(
          personRow.id,
          committeeBodyId,
          "member_of",
          {
            description: `Member of ${c.name} (${congress}th Congress).`,
            source_url: c.url || null,
            metadata: {
              source: "congress_gov",
              congress: congress,
              committee_system_code: c.systemCode,
              role: m.title || null,
            },
          }
        );
        if (added) memberEdges++;
      }
    } catch (e) {
      console.warn(`  committee ${c.systemCode} fetch error: ${e.message.slice(0, 120)}`);
    }
  }
  return { committeesProcessed, memberEdges };
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Congress legislator edges ===");
  console.log(`  Congress: ${congress}`);
  console.log(`  Dry run: ${dryRun}\n`);

  // Step 1: Upsert chamber bodies and create held_office edges
  console.log("Step 1: Held-office edges for sitting legislators ...");
  const houseId = await upsertChamberBody("house");
  const senateId = await upsertChamberBody("senate");

  // Find all legislators in our DB tagged with a bioguide id
  const { data: legislators } = await supabase
    .from("entities")
    .select("id, name, metadata, external_ids")
    .filter("external_ids->>bioguide", "neq", "")
    .limit(2000);
  console.log(`  ${legislators?.length || 0} legislators tagged with bioguide_id`);

  let heldOfficeEdges = 0;
  for (const leg of legislators || []) {
    const meta = leg.metadata || {};
    const chamber = meta.chamber;
    let chamberBody = null;
    if (chamber === "house") chamberBody = houseId;
    else if (chamber === "senate") chamberBody = senateId;
    if (!chamberBody) continue;
    const bioguide = leg.external_ids && leg.external_ids.bioguide;
    const added = await upsertRelationship(
      leg.id,
      chamberBody,
      "held_office",
      {
        description: `Sitting member of the ${chamber === "house" ? "U.S. House" : "U.S. Senate"} in the ${congress}th Congress.`,
        source_url: meta.official_url || (bioguide ? `https://www.congress.gov/member/${bioguide}` : null),
        metadata: {
          source: "congress_gov",
          congress: congress,
        },
      }
    );
    if (added) heldOfficeEdges++;
  }
  console.log(`  Added ${heldOfficeEdges} held_office edges\n`);

  // Step 2: Walk committees and stamp member_of edges
  console.log("Step 2: Member-of edges for committee assignments ...");
  const houseRes = await processCommittees("house", "House");
  const senateRes = await processCommittees("senate", "Senate");

  console.log("\n=== SUMMARY ===");
  console.log(`  Held-office edges added: ${heldOfficeEdges}`);
  console.log(`  House committees processed: ${houseRes.committeesProcessed}`);
  console.log(`  House member_of edges added: ${houseRes.memberEdges}`);
  console.log(`  Senate committees processed: ${senateRes.committeesProcessed}`);
  console.log(`  Senate member_of edges added: ${senateRes.memberEdges}`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
