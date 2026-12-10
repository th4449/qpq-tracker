#!/usr/bin/env node

// scripts/ingest/congress-legislator-edges.js
//
// P6-T4. Build relationship edges around every sitting legislator:
//   held_office (legislator -> chamber body)
//   member_of (legislator -> committee body)
//
// v2 — fixes two bugs from v1:
//   1. held_office relied on metadata.chamber which was null for 620/723
//      legislators (imported from FEC, not congress.gov). Now fetches the
//      full member list from congress.gov to build a bioguide→chamber map.
//   2. member_of used detail.committee?.members which returned empty.
//      Congress.gov v3 nests members under a separate subpath. Now
//      fetches /committee/{congress}/{chamber}/{code}/members explicitly.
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
// Congress.gov API caller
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
// Fetch ALL members from congress.gov for this congress, paginating.
// Returns an array of member objects with bioguideId and terms.
// ---------------------------------------------------------------------------
async function fetchAllMembers() {
  const all = [];
  let offset = 0;
  while (true) {
    const data = await cg(`/member/congress/${congress}`, { limit: 250, offset });
    const items = data.members || [];
    all.push(...items);
    console.log(`  fetched ${all.length} members (offset ${offset}) ...`);
    if (items.length < 250) break;
    offset += 250;
  }
  return all;
}

// Determine chamber from the terms array in the congress.gov response
function chamberFromTerms(terms) {
  if (!Array.isArray(terms) || terms.length === 0) return null;
  const last = terms[terms.length - 1];
  if (last.chamber === "Senate") return "senate";
  if (last.chamber === "House of Representatives") return "house";
  return (last.chamber || "").toLowerCase() || null;
}


// ---------------------------------------------------------------------------
// Find or create the House/Senate legislative_body entities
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
// Committee body upsert
// ---------------------------------------------------------------------------
// congress.gov names committees without chamber or parent ("Judiciary
// Committee", "Health Subcommittee"). Entities are unique on (lower(name),
// type), so a bare name made the second committee of that name collide with
// the first, and upsertEntity's duplicate-name fallback handed back the first
// committee's id. House Judiciary members landed on the Senate committee and
// Energy and Commerce's Health members on Ways and Means' (migration 389).
// Qualify every name with chamber and parent.
function committeeDisplayName(committee, chamber) {
  const label = chamber === "house" ? "House" : chamber === "senate" ? "Senate" : "Joint";
  const base = committee.name || `Committee ${committee.systemCode}`;
  const parent = committee.parent && committee.parent.name
    ? committee.parent.name.replace(/\s+Committee$/i, "")
    : null;
  if (!parent) return `${label} ${base}`;
  const sub = base.replace(/\s+Subcommittee$/i, "");
  return `${label} ${parent} Subcommittee on ${sub}`;
}

async function upsertCommitteeBody(committee, chamber) {
  const systemCode = committee.systemCode;
  if (!systemCode) return null;
  const internalKey = `congress_committee:${systemCode}`;
  const id = await upsertEntity({
    name: committeeDisplayName(committee, chamber),
    type: "legislative_body",
    description: `${chamber === "house" ? "House" : "Senate"} committee. System code ${systemCode}.`,
    internal_key: internalKey,
    external_ids: { congress_committee_system_code: systemCode },
    metadata: {
      source: "congress_gov",
      committee_url: committee.url || null,
      chamber: chamber,
    },
    // Names fixed by hand (migration 389) stay fixed.
    preserveName: true,
  });
  if (!id) return null;
  // The duplicate-name fallback can still return some other committee. Never
  // stamp members on a committee whose key is not this one.
  const { data: row } = await supabase
    .from("entities")
    .select("external_ids")
    .eq("id", id)
    .maybeSingle();
  const ext = (row && row.external_ids) || {};
  const key = ext.internal_key;
  const aliases = Array.isArray(ext.internal_key_aliases) ? ext.internal_key_aliases : [];
  if (key !== internalKey && !aliases.includes(internalKey)) {
    console.warn(`  committee ${systemCode}: name match returned ${key || "an unkeyed row"}; skipping its members`);
    return null;
  }
  return id;
}


// ---------------------------------------------------------------------------
// Walk committees for a chamber and stamp member_of edges.
// Fetches members via the /members sub-endpoint (not inline on detail).
// ---------------------------------------------------------------------------
async function processCommittees(chamberSlug, chamberLabel, bioguideToDbId) {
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
    const committeeBodyId = await upsertCommitteeBody(c, chamberSlug);
    if (!committeeBodyId) continue;
    committeesProcessed++;

    // Fetch committee members from the dedicated sub-endpoint
    try {
      // Try the /members sub-path first (congress.gov v3 standard)
      let members = [];
      try {
        const membersData = await cg(
          `/committee/${congress}/${chamberSlug}/${c.systemCode}/members`,
          { limit: 250 }
        );
        // Response could have members at several paths depending on API version
        members = membersData.members
          || membersData.committeeMemberships
          || membersData.committee?.members
          || [];
      } catch (subErr) {
        // If /members sub-path 404s, fall back to the detail endpoint
        if (subErr.message.includes("404")) {
          const detail = await cg(`/committee/${congress}/${chamberSlug}/${c.systemCode}`);
          members = detail.committee?.members
            || detail.committee?.currentMembers
            || [];
        } else {
          throw subErr;
        }
      }

      for (const m of members) {
        const bioguide = m.bioguideId || m.bioguide;
        if (!bioguide) continue;
        const personDbId = bioguideToDbId.get(bioguide);
        if (!personDbId) continue;
        const added = await upsertRelationship(
          personDbId,
          committeeBodyId,
          "member_of",
          {
            description: `Member of ${c.name} (${congress}th Congress).`,
            source_url: c.url || `https://www.congress.gov/committee/${chamberSlug}-${c.systemCode}/${congress}th-congress`,
            metadata: {
              source: "congress_gov",
              congress: congress,
              committee_system_code: c.systemCode,
              role: m.title || m.role || null,
            },
          }
        );
        if (added) memberEdges++;
      }
    } catch (e) {
      console.warn(`  committee ${c.systemCode} error: ${e.message.slice(0, 140)}`);
    }
  }
  return { committeesProcessed, memberEdges };
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Congress legislator edges (v2) ===");
  console.log(`  Congress: ${congress}`);
  console.log(`  Dry run: ${dryRun}\n`);

  // -----------------------------------------------------------------------
  // Step 0: Fetch the full member list from congress.gov so we have an
  // authoritative bioguide → chamber map. This is the fix for the v1 bug
  // where 620/723 legislators had metadata.chamber = null.
  // -----------------------------------------------------------------------
  console.log("Step 0: Fetching member list from congress.gov ...");
  const apiMembers = await fetchAllMembers();
  const bioguideToApiChamber = new Map();
  for (const m of apiMembers) {
    if (!m.bioguideId) continue;
    const ch = chamberFromTerms(m.terms?.item || m.terms);
    if (ch) bioguideToApiChamber.set(m.bioguideId, ch);
  }
  console.log(`  ${bioguideToApiChamber.size} members with chamber info from API\n`);

  // -----------------------------------------------------------------------
  // Step 1: Upsert chamber bodies and create held_office edges.
  // Uses the API-fetched chamber map instead of metadata.chamber.
  // -----------------------------------------------------------------------
  console.log("Step 1: Held-office edges for sitting legislators ...");
  const houseId = await upsertChamberBody("house");
  const senateId = await upsertChamberBody("senate");

  // Build a bioguide → DB entity ID map
  const { data: legislators } = await supabase
    .from("entities")
    .select("id, name, external_ids")
    .filter("external_ids->>bioguide", "neq", "")
    .limit(2000);
  console.log(`  ${legislators?.length || 0} legislators in our DB with bioguide_id`);

  const bioguideToDbId = new Map();
  for (const leg of legislators || []) {
    const bg = leg.external_ids?.bioguide;
    if (bg) bioguideToDbId.set(bg, leg.id);
  }

  let heldOfficeEdges = 0;
  let chamberBackfills = 0;
  for (const leg of legislators || []) {
    const bioguide = leg.external_ids?.bioguide;
    if (!bioguide) continue;

    // Use the API-sourced chamber, not metadata.chamber
    const chamber = bioguideToApiChamber.get(bioguide);
    if (!chamber) continue;

    const chamberBody = chamber === "house" ? houseId : senateId;
    if (!chamberBody) continue;

    const added = await upsertRelationship(
      leg.id,
      chamberBody,
      "held_office",
      {
        description: `Sitting member of the ${chamber === "house" ? "U.S. House" : "U.S. Senate"} in the ${congress}th Congress.`,
        source_url: `https://www.congress.gov/member/${bioguide}`,
        metadata: {
          source: "congress_gov",
          congress: congress,
        },
      }
    );
    if (added) heldOfficeEdges++;

    // Also backfill metadata.chamber on the entity if it was null
    if (!dryRun) {
      const { error: upErr } = await supabase
        .from("entities")
        .update({
          metadata: supabase.rpc ? undefined : undefined, // can't use rpc in update
        })
        .eq("id", leg.id);
      // Use a raw SQL approach via jsonb_set instead
      // We'll do a batch update after the loop
    }
  }
  console.log(`  Added ${heldOfficeEdges} held_office edges`);

  // Batch backfill metadata.chamber for all legislators with null chamber
  if (!dryRun && heldOfficeEdges > 0) {
    console.log("  Backfilling metadata.chamber on entities ...");
    for (const [bioguide, chamber] of bioguideToApiChamber) {
      const dbId = bioguideToDbId.get(bioguide);
      if (!dbId) continue;
      // Fetch current metadata to merge (don't overwrite)
      const { data: ent } = await supabase
        .from("entities")
        .select("metadata")
        .eq("id", dbId)
        .single();
      if (!ent) continue;
      const meta = ent.metadata || {};
      if (meta.chamber) continue; // already set
      meta.chamber = chamber;
      chamberBackfills++;
      await supabase.from("entities").update({ metadata: meta }).eq("id", dbId);
    }
    console.log(`  Backfilled chamber on ${chamberBackfills} entities`);
  }

  // -----------------------------------------------------------------------
  // Step 2: Walk committees and stamp member_of edges
  // -----------------------------------------------------------------------
  console.log("\nStep 2: Member-of edges for committee assignments ...");
  const houseRes = await processCommittees("house", "House", bioguideToDbId);
  const senateRes = await processCommittees("senate", "Senate", bioguideToDbId);

  console.log("\n=== SUMMARY ===");
  console.log(`  Held-office edges added: ${heldOfficeEdges}`);
  console.log(`  Chamber metadata backfilled: ${chamberBackfills}`);
  console.log(`  House committees processed: ${houseRes.committeesProcessed}`);
  console.log(`  House member_of edges added: ${houseRes.memberEdges}`);
  console.log(`  Senate committees processed: ${senateRes.committeesProcessed}`);
  console.log(`  Senate member_of edges added: ${senateRes.memberEdges}`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
