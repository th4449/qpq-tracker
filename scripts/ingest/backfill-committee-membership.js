#!/usr/bin/env node

// scripts/ingest/backfill-committee-membership.js
//
// Fixes the 0-member_of-edge bug in congress-legislator-edges.js
// Step 2. The congress.gov committee endpoint does NOT expose member
// rows — confirmed by direct API call against
// /committee/119/house/hsju00, which returns bills, subcommittees,
// history, reports, but no `members` array. Both
// /committee/{id}/members and /member/{id}/committees return
// "Unknown resource: ...".
//
// The reliable source for current congressional committee assignments
// is the unitedstates/congress-legislators GitHub project, which
// publishes a daily-updated YAML file with every member's committee
// and subcommittee assignments keyed by bioguide id.
//
//   https://raw.githubusercontent.com/unitedstates/congress-legislators
//     /main/committee-membership-current.yaml
//
// The YAML file's top-level keys are committee thomas_id codes —
// uppercase 4-char codes for full committees (SSAF = Senate
// Agriculture), uppercase 6-char codes for subcommittees (SSAF13).
// Our entity rows store these as lowercase with a trailing "00"
// appended to 4-char codes:
//
//   YAML key "SSAF"   ->  DB internal_key "congress_committee:ssaf00"
//   YAML key "SSAF13" ->  DB internal_key "congress_committee:ssaf13"
//
// For each YAML committee key, this script iterates its `members`
// list, looks up each member's entity by bioguide id, looks up the
// committee entity by systemCode, and stamps a `member_of` edge with
// description, source_url, and metadata.
//
// Usage:
//   node scripts/ingest/backfill-committee-membership.js
//   node scripts/ingest/backfill-committee-membership.js --dry-run

const yaml = require("js-yaml");
const { supabase, sleep, requireEnv } = require("./_lib");

const YAML_URL =
  "https://raw.githubusercontent.com/unitedstates/congress-legislators/main/committee-membership-current.yaml";

// Optional — only used for the descriptive name shown in the edge
// description. The script does not need a CONGRESS_API_KEY because the
// YAML is the source of truth.
const CONGRESS = 119;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");


// ---------------------------------------------------------------------------
// Map a YAML thomas_id to our entity systemCode suffix.
//   SSAF   -> ssaf00
//   SSAF13 -> ssaf13
// ---------------------------------------------------------------------------
function thomasToSystemCode(key) {
  const lower = key.toLowerCase();
  if (lower.length === 4) return lower + "00";
  return lower;
}


// ---------------------------------------------------------------------------
// Fetch the YAML file and parse it. Returns a Map of thomas_id -> array of
// member rows ({ name, bioguide, party, rank, title? }).
// ---------------------------------------------------------------------------
async function loadCommitteeMembership() {
  const r = await fetch(YAML_URL, {
    headers: { "User-Agent": "qpq-tracker/1.0" },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) {
    throw new Error(`Failed to fetch committee YAML: ${r.status}`);
  }
  const text = await r.text();
  const parsed = yaml.load(text);
  if (typeof parsed !== "object" || !parsed) {
    throw new Error("YAML parsed to non-object");
  }
  const out = new Map();
  for (const [key, members] of Object.entries(parsed)) {
    if (Array.isArray(members)) out.set(key, members);
  }
  return out;
}


// ---------------------------------------------------------------------------
// Build a bioguide -> entity_id map for all legislators currently in DB.
// ---------------------------------------------------------------------------
async function loadBioguideMap() {
  const { data } = await supabase
    .from("entities")
    .select("id, name, external_ids")
    .filter("external_ids->>bioguide", "neq", "")
    .limit(2000);
  const m = new Map();
  for (const e of data || []) {
    const bg = e.external_ids && e.external_ids.bioguide;
    if (bg) m.set(bg, { id: e.id, name: e.name });
  }
  return m;
}


// ---------------------------------------------------------------------------
// Build a systemCode -> { id, name } map for all committee entities in DB.
// ---------------------------------------------------------------------------
async function loadCommitteeMap() {
  const { data } = await supabase
    .from("entities")
    .select("id, name, external_ids")
    .eq("type", "legislative_body")
    .like("external_ids->>internal_key", "congress_committee:%")
    .limit(2000);
  const m = new Map();
  for (const e of data || []) {
    const key = e.external_ids && e.external_ids.internal_key;
    if (key && key.startsWith("congress_committee:")) {
      const sc = key.slice("congress_committee:".length);
      m.set(sc, { id: e.id, name: e.name });
    }
  }
  return m;
}


// ---------------------------------------------------------------------------
// Stamp one member_of edge with idempotency guard. Returns true if a new
// edge was inserted, false if the edge already exists or insert failed.
// ---------------------------------------------------------------------------
async function upsertMemberEdge(memberId, committeeId, opts) {
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", memberId)
    .eq("target_entity_id", committeeId)
    .eq("relationship_type", "member_of")
    .limit(1)
    .maybeSingle();
  if (existing) return false;
  if (dryRun) return true;
  const { error } = await supabase.from("relationships").insert({
    source_entity_id: memberId,
    target_entity_id: committeeId,
    relationship_type: "member_of",
    description: opts.description,
    source_url: opts.source_url,
    metadata: {
      source: "unitedstates_congress_legislators",
      yaml_thomas_id: opts.thomas_id,
      role: opts.role || null,
      party_in_committee: opts.party || null,
      rank: opts.rank || null,
    },
  });
  if (error) {
    console.warn(`  insert error: ${error.message.slice(0, 160)}`);
    return false;
  }
  return true;
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Committee membership backfill ===");
  console.log(`  Source: unitedstates/congress-legislators YAML`);
  console.log(`  Dry run: ${dryRun}\n`);

  console.log("Loading YAML ...");
  const yamlData = await loadCommitteeMembership();
  console.log(`  ${yamlData.size} committee/subcommittee keys parsed`);

  console.log("Loading bioguide -> entity map ...");
  const bioguideMap = await loadBioguideMap();
  console.log(`  ${bioguideMap.size} legislators with bioguide`);

  console.log("Loading committee systemCode -> entity map ...");
  const committeeMap = await loadCommitteeMap();
  console.log(`  ${committeeMap.size} committees in DB\n`);

  let edgesAdded = 0;
  let edgesSkipped = 0;
  let committeesMatched = 0;
  let committeesUnmatched = 0;
  let membersUnmatched = 0;

  for (const [thomasId, members] of yamlData.entries()) {
    const systemCode = thomasToSystemCode(thomasId);
    const committee = committeeMap.get(systemCode);
    if (!committee) {
      committeesUnmatched++;
      continue;
    }
    committeesMatched++;

    for (const m of members) {
      const bg = m.bioguide;
      if (!bg) continue;
      const member = bioguideMap.get(bg);
      if (!member) {
        membersUnmatched++;
        continue;
      }
      const added = await upsertMemberEdge(member.id, committee.id, {
        description: `Member of ${committee.name} (${CONGRESS}th Congress).`,
        source_url: `https://www.congress.gov/committee/119/${systemCode}`,
        thomas_id: thomasId,
        role: m.title || null,
        party: m.party || null,
        rank: m.rank || null,
      });
      if (added) edgesAdded++;
      else edgesSkipped++;
    }
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  Committees matched to DB: ${committeesMatched}`);
  console.log(`  Committees in YAML but not in DB: ${committeesUnmatched}`);
  console.log(`  member_of edges added: ${edgesAdded}`);
  console.log(`  member_of edges skipped (already existed): ${edgesSkipped}`);
  console.log(`  Members in YAML not in our DB by bioguide: ${membersUnmatched}`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
