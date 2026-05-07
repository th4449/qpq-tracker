// scripts/ingest/readthedonation.js
//
// Pulls campaign-finance summary data from ReadTheDonation
// (https://www.readthedonation.com), a third-party FEC aggregation service
// with a clean JSON API. Used as a *verification source* — we store the
// totals in entity.metadata.readthedonation so we can flag mismatches
// between our own SUM(donations) and the official totals.
//
// Two endpoints we use:
//   GET /api/candidate/{fec_candidate_id}  -> totalRaised, totalSpent, etc.
//   GET /api/committee/{fec_committee_id}  -> totalRaised, disbursements
//
// Run from the qpq-tracker folder:
//   node scripts/ingest/readthedonation.js                # update all known
//   node scripts/ingest/readthedonation.js --limit 50     # only top 50
//   node scripts/ingest/readthedonation.js --candidate S4OH00192   # one
//
// No API key is required. Rate limit politely.

const { supabase, sleep } = require("./_lib");

const BASE = "https://www.readthedonation.com/api";
const DELAY_MS = 400;


async function fetchJson(path) {
  const url = `${BASE}${path}`;
  try {
    const r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) {
      // 404 is normal when a candidate/committee isn't in their database
      if (r.status === 404) return null;
      throw new Error(`HTTP ${r.status} for ${path}`);
    }
    const ct = r.headers.get("content-type") || "";
    // The site returns SPA HTML for many paths; only treat JSON as data.
    if (!ct.includes("json")) return null;
    return await r.json();
  } catch (err) {
    console.warn(`  fetch error ${path}: ${err.message.slice(0, 100)}`);
    return null;
  }
}


function nowIso() {
  return new Date().toISOString();
}


// Update an entity's metadata.readthedonation block with verified totals.
async function applyVerification(entityId, kind, data) {
  if (!data) return false;

  // Pull current metadata so we don't clobber other keys.
  const { data: existing, error: readErr } = await supabase
    .from("entities")
    .select("id, metadata")
    .eq("id", entityId)
    .maybeSingle();
  if (readErr) {
    console.warn(`  read error ${entityId}: ${readErr.message}`);
    return false;
  }
  if (!existing) return false;

  const current = existing.metadata || {};

  // Common fields we keep regardless of kind.
  const verification = {
    source: "readthedonation",
    kind, // 'candidate' or 'committee'
    fetched_at: nowIso(),
    total_raised: data.totalRaised ?? null,
    total_spent: data.totalSpent ?? data.disbursements ?? null,
  };

  if (kind === "candidate") {
    verification.cash_on_hand = data.cashOnHand ? Number(data.cashOnHand) : null;
    verification.individual_contributions = data.individualContributions ?? null;
    verification.pac_contributions = data.pacContributions ?? null;
    verification.party_contributions = data.partyContributions ?? null;
    verification.cycle = data.cycle ?? null;
  } else if (kind === "committee") {
    verification.committee_type = data.type ?? null;
    verification.committee_party = data.party ?? null;
  }

  const newMetadata = { ...current, readthedonation: verification };

  const { error: updErr } = await supabase
    .from("entities")
    .update({ metadata: newMetadata })
    .eq("id", entityId);
  if (updErr) {
    console.warn(`  update error ${entityId}: ${updErr.message}`);
    return false;
  }
  return true;
}


// Fetch one candidate by FEC ID and apply.
async function processCandidate(entity) {
  const fecId = entity.external_ids?.fec_candidate_id;
  if (!fecId) return false;
  const data = await fetchJson(`/candidate/${encodeURIComponent(fecId)}`);
  await sleep(DELAY_MS);
  if (!data) {
    console.log(`    ${entity.name} (${fecId}): no data`);
    return false;
  }
  const ok = await applyVerification(entity.id, "candidate", data);
  if (ok) {
    console.log(`    ${entity.name} (${fecId}): raised $${(data.totalRaised || 0).toLocaleString()}, spent $${(data.totalSpent || 0).toLocaleString()}`);
  }
  return ok;
}


// Fetch one committee (PAC/super PAC) by FEC ID and apply.
async function processCommittee(entity) {
  const fecId = entity.external_ids?.fec_committee_id;
  if (!fecId) return false;
  const data = await fetchJson(`/committee/${encodeURIComponent(fecId)}`);
  await sleep(DELAY_MS);
  if (!data) {
    console.log(`    ${entity.name} (${fecId}): no data`);
    return false;
  }
  const ok = await applyVerification(entity.id, "committee", data);
  if (ok) {
    console.log(`    ${entity.name} (${fecId}): raised $${(data.totalRaised || 0).toLocaleString()}, type ${data.type || "?"}`);
  }
  return ok;
}


async function main() {
  const args = process.argv.slice(2);
  const candidateArg = args.includes("--candidate") ? args[args.indexOf("--candidate") + 1] : null;
  const committeeArg = args.includes("--committee") ? args[args.indexOf("--committee") + 1] : null;
  const limitArg = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;

  console.log("=== ReadTheDonation Verification Ingest ===\n");

  let touched = 0;

  // Single-candidate mode
  if (candidateArg) {
    const { data: ents } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .filter("external_ids->>fec_candidate_id", "eq", candidateArg);
    for (const e of ents || []) {
      if (await processCandidate(e)) touched++;
    }
    console.log(`\nDone. Updated ${touched} entities.`);
    return;
  }
  if (committeeArg) {
    const { data: ents } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .filter("external_ids->>fec_committee_id", "eq", committeeArg);
    for (const e of ents || []) {
      if (await processCommittee(e)) touched++;
    }
    console.log(`\nDone. Updated ${touched} entities.`);
    return;
  }

  // Bulk mode: pull all entities with a fec_candidate_id or fec_committee_id.
  console.log("Pulling all entities with FEC IDs...");

  // Candidates first.
  let candQuery = supabase
    .from("entities")
    .select("id, name, external_ids")
    .not("external_ids->>fec_candidate_id", "is", null);
  if (limitArg) candQuery = candQuery.limit(limitArg);
  const { data: candidates } = await candQuery;
  console.log(`  Candidates: ${(candidates || []).length}`);
  for (const e of candidates || []) {
    if (await processCandidate(e)) touched++;
  }

  // Committees (PACs).
  let cmteQuery = supabase
    .from("entities")
    .select("id, name, external_ids")
    .not("external_ids->>fec_committee_id", "is", null);
  if (limitArg) cmteQuery = cmteQuery.limit(limitArg);
  const { data: committees } = await cmteQuery;
  console.log(`  Committees: ${(committees || []).length}`);
  for (const e of committees || []) {
    if (await processCommittee(e)) touched++;
  }

  console.log(`\nDone. Updated ${touched} entities with verification data.`);
}


main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
