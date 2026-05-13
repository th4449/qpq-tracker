#!/usr/bin/env node

// scripts/ingest/backfill-legislator-chamber.js
//
// Unblock the bottleneck found while running congress-legislator-edges.js
// in May 2026. Only 104 of 655 bioguide-tagged legislators had
// metadata.chamber set, because 551 of them were ingested through
// FEC candidate paths rather than congress.gov term records. Step 1
// of the legislator edges script (held_office stamping) silently
// skips any entity with a missing chamber, so the held_office edge
// total was capped at 104.
//
// This script walks /v3/member/congress/119 (paginated 250 per page,
// ~540 sitting members) and stamps metadata.chamber for any entity
// whose external_ids->bioguide matches a returned member. Safe to
// run repeatedly. Takes ~30 seconds at 350ms sleep between calls.
//
// Usage:
//   node scripts/ingest/backfill-legislator-chamber.js
//   node scripts/ingest/backfill-legislator-chamber.js --congress 119
//   node scripts/ingest/backfill-legislator-chamber.js --dry-run

const { supabase, sleep, requireEnv } = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");
const SLEEP_MS = 350;

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const congress = parseInt(argVal("--congress") || "119", 10);
const dryRun = args.includes("--dry-run");


// ---------------------------------------------------------------------------
// Walk congress.gov member endpoint paginated. Each returned member has
// terms[].chamber which is either "Senate" or "House of Representatives".
// We pick the most recent term to determine the chamber.
// ---------------------------------------------------------------------------
async function fetchAllMembers() {
  const out = [];
  let offset = 0;
  while (true) {
    const url = new URL(`${BASE}/member/congress/${congress}`);
    url.searchParams.set("api_key", KEY);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "250");
    url.searchParams.set("offset", String(offset));
    const r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`Congress ${r.status} at offset ${offset}: ${body.slice(0, 200)}`);
    }
    const payload = await r.json();
    const members = payload.members || [];
    out.push(...members);
    if (members.length < 250) break;
    offset += 250;
    await sleep(SLEEP_MS);
  }
  return out;
}


function deriveChamber(member) {
  // Members endpoint nests terms under terms.item
  const terms = member.terms?.item || member.terms || [];
  if (!terms.length) return null;
  // Take the most recent term that matches this congress, fall back to last
  const matching = terms.filter((t) => Number(t.congress) === congress);
  const pick = matching.length ? matching[matching.length - 1] : terms[terms.length - 1];
  if (!pick) return null;
  if (pick.chamber === "Senate") return "senate";
  if (pick.chamber === "House of Representatives") return "house";
  // Some payloads use a lowercase chamber field
  const raw = (pick.chamber || "").toLowerCase();
  if (raw.includes("senate")) return "senate";
  if (raw.includes("house")) return "house";
  return null;
}


async function main() {
  console.log("=== Legislator chamber backfill ===");
  console.log(`  Congress: ${congress}`);
  console.log(`  Dry run: ${dryRun}\n`);

  console.log("Fetching all sitting members from congress.gov ...");
  const members = await fetchAllMembers();
  console.log(`  ${members.length} members returned\n`);

  // Build bioguide -> chamber map
  const chamberMap = new Map();
  for (const m of members) {
    const bg = m.bioguideId;
    if (!bg) continue;
    const ch = deriveChamber(m);
    if (ch) chamberMap.set(bg, ch);
  }
  console.log(`  ${chamberMap.size} bioguide->chamber pairs derived\n`);

  // Pull all legislators with bioguide but no chamber
  const { data: gaps, error: selErr } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .filter("external_ids->>bioguide", "neq", "")
    .limit(2000);
  if (selErr) {
    console.error("Select error:", selErr.message);
    return;
  }

  let updated = 0;
  let alreadySet = 0;
  let noMatch = 0;
  for (const ent of gaps || []) {
    const bg = ent.external_ids?.bioguide;
    if (!bg) continue;
    const existingChamber = (ent.metadata || {}).chamber;
    if (existingChamber === "house" || existingChamber === "senate") {
      alreadySet++;
      continue;
    }
    const ch = chamberMap.get(bg);
    if (!ch) {
      noMatch++;
      continue;
    }
    if (!dryRun) {
      const newMeta = {
        ...(ent.metadata || {}),
        chamber: ch,
        chamber_backfilled_from: "congress_gov_member_endpoint",
        chamber_backfilled_at: new Date().toISOString(),
      };
      const { error: upErr } = await supabase
        .from("entities")
        .update({ metadata: newMeta })
        .eq("id", ent.id);
      if (upErr) {
        console.warn(`  update error for ${ent.name}: ${upErr.message.slice(0, 120)}`);
        continue;
      }
    }
    updated++;
    if (updated % 50 === 0) console.log(`  ... ${updated} updated`);
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  Legislators with bioguide: ${(gaps || []).length}`);
  console.log(`  Already had chamber: ${alreadySet}`);
  console.log(`  Updated with chamber: ${updated}`);
  console.log(`  No match in congress.gov member list: ${noMatch}`);
  if (noMatch > 0) {
    console.log("\n  (No-match rows are typically former members or candidates who never seated.");
    console.log("  Re-run with --congress 118 to catch the previous Congress.)");
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
