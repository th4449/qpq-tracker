#!/usr/bin/env node

// scripts/ingest/fec-committee-candidate-map.js
//
// DC-1: committee -> candidate map for federal campaign committees.
//
// Problem. Principal campaign committees live in `entities` as type 'pac'
// ("KAINE FOR VIRGINIA", external_ids.fec_committee_id C00495358) with no
// link to the person who runs for office on that money. Members of Congress
// themselves exist as several person rows per senator: the Congress.gov row
// (external_ids.bioguide K000384), the senate.gov vote-roster row (whose
// LIS id "S362" was stored under the bioguide key by congress-votes.js), the
// FEC Schedule E/B stub ("Timothy Michael Kaine", fec_candidate_id
// S2VA00142) and the stock-watcher row ("Timothy M Kaine"). A join from PAC
// money to a member's votes therefore finds almost nothing (8 of 100
// senators on the Blackburn Amdt. 2814 roll call before this ran).
//
// What this does.
//   1. Downloads the FEC bulk candidate-committee linkage file (ccl) and the
//      candidate master (cn) for the requested cycles and stamps every pac
//      entity that is a principal (P) or authorized (A) candidate committee
//      with external_ids.fec_candidate_id and metadata.fec_candidate_* .
//      Joint fundraising (J), leadership and unauthorized designations are
//      left alone: they are not a candidate's own committee.
//   2. Stamps every Congress.gov member row (internal_key bioguide:<id>)
//      with the FEC candidate ids, LIS id and OpenSecrets id from the
//      @unitedstates/congress-legislators crosswalk, so the join
//      committee.fec_candidate_id -> person.fec_candidate_ids works.
//   3. Repairs vote-roster rows keyed by LIS id that have no Congress.gov
//      twin: they become the canonical row (bioguide key rewritten).
//   4. Computes the twin merges (LIS row -> bioguide row; FEC candidate stub
//      -> bioguide row; stock-watcher row -> bioguide row; duplicate
//      non-member candidate stubs -> the best-populated stub), writes them to
//      docs/reports/DC1-merge-pairs.json, upserts them into the staging table
//      dc1_merge_pairs (migration 208) and writes migration 209, the merge
//      machinery in the 136/143 form extended to repoint every table with a
//      foreign key to entities (votes included). Apply 208, run this, apply 209.
//      (Both ran live on 2026-10-14 as 159 and 160; the files were renumbered
//      to 208 and 209 the same day. See docs/reports/data-center-study/migration-ledger.md.)
//
// Usage:
//   node scripts/ingest/fec-committee-candidate-map.js --dry-run
//   node scripts/ingest/fec-committee-candidate-map.js
//   node scripts/ingest/fec-committee-candidate-map.js --cycles 2024,2026 \
//        --cache-dir /tmp/fec-bulk --migration-out supabase/migrations/209_x.sql
//
// Sources (public records):
//   https://www.fec.gov/files/bulk-downloads/<cycle>/ccl<yy>.zip  (linkage)
//   https://www.fec.gov/files/bulk-downloads/<cycle>/cn<yy>.zip   (candidates)
//   https://unitedstates.github.io/congress-legislators/legislators-current.json
//   https://unitedstates.github.io/congress-legislators/legislators-historical.json

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { supabase, sleep, fetchAllByKeyset, fecDisplayName } = require("./_lib");
const { buildIndex } = require("./legislator-ids");

const args = process.argv.slice(2);
const argVal = (flag, dflt) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const DRY_RUN = args.includes("--dry-run");
// --merges-only: recompute and upload the merge pairs without re-stamping
// committees and members (the stamps are idempotent but take a few minutes).
const MERGES_ONLY = args.includes("--merges-only");
// --stamp-only: stamp committees and members (steps 1-2) and stop. No merge
// pairs are computed or uploaded and no migration file is written; use it to
// map committees whose fec_committee_id was filled in after the first run.
const STAMP_ONLY = args.includes("--stamp-only");
const CYCLES = argVal("--cycles", "2024,2026").split(",").map((s) => parseInt(s.trim(), 10)).filter(Boolean).sort();
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "qpq-fec-bulk"));
const MIGRATION_OUT = argVal("--migration-out", path.join(__dirname, "..", "..", "supabase", "migrations", "209_dc1_candidate_person_twin_merges.sql"));
const PAIRS_OUT = argVal("--pairs-out", path.join(__dirname, "..", "..", "docs", "reports", "DC1-merge-pairs.json"));
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", "DC1-Committee-Candidate-Map.md"));
const TODAY = new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// FEC bulk files
// ---------------------------------------------------------------------------
async function fetchBulk(cycle, prefix) {
  const yy = String(cycle).slice(2);
  const name = `${prefix}${yy}`;
  const dir = path.join(CACHE_DIR, name);
  const txt = path.join(dir, prefix === "ccl" ? "ccl.txt" : "cn.txt");
  if (fs.existsSync(txt) && (Date.now() - fs.statSync(txt).mtimeMs) < 7 * 86400000) return txt;
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(CACHE_DIR, `${name}.zip`);
  const url = `https://www.fec.gov/files/bulk-downloads/${cycle}/${name}.zip`;
  console.log(`  downloading ${url}`);
  const r = await fetch(url, { headers: { "User-Agent": "qpq-tracker/1.0" }, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  const res = spawnSync("unzip", ["-o", "-q", zip, "-d", dir]);
  if (res.status !== 0) throw new Error(`unzip failed for ${zip}: ${res.stderr}`);
  if (!fs.existsSync(txt)) throw new Error(`expected ${txt} after unzip`);
  return txt;
}

function readPipeFile(file) {
  return fs.readFileSync(file, "latin1").split("\n").filter(Boolean).map((l) => l.split("|"));
}

// ccl.txt: CAND_ID|CAND_ELECTION_YR|FEC_ELECTION_YR|CMTE_ID|CMTE_TP|CMTE_DSGN|LINKAGE_ID
// Returns Map cmte_id -> { cand_id, designation, cmte_type, fec_election_yr, alternates:[...] }
function loadLinkage(files) {
  const rank = (d) => (d === "P" ? 2 : d === "A" ? 1 : 0);
  const byCmte = new Map();
  for (const { cycle, file } of files) {
    for (const [cand_id, , fec_yr, cmte_id, cmte_tp, dsgn] of readPipeFile(file)) {
      if (!cmte_id || !cand_id) continue;
      if (dsgn !== "P" && dsgn !== "A") continue;
      const row = { cand_id, designation: dsgn, cmte_type: cmte_tp, fec_election_yr: parseInt(fec_yr, 10) || cycle, source_cycle: cycle };
      const cur = byCmte.get(cmte_id);
      if (!cur) { byCmte.set(cmte_id, { ...row, alternates: [] }); continue; }
      const better = rank(row.designation) > rank(cur.designation)
        || (rank(row.designation) === rank(cur.designation) && row.fec_election_yr > cur.fec_election_yr);
      if (better) {
        const alt = cur.cand_id !== row.cand_id ? [cur.cand_id, ...cur.alternates] : cur.alternates;
        byCmte.set(cmte_id, { ...row, alternates: [...new Set(alt.filter((a) => a !== row.cand_id))] });
      } else if (row.cand_id !== cur.cand_id && !cur.alternates.includes(row.cand_id)) {
        cur.alternates.push(row.cand_id);
      }
    }
  }
  return byCmte;
}

// cn.txt: CAND_ID|CAND_NAME|PTY|CAND_ELECTION_YR|OFFICE_ST|OFFICE|DISTRICT|ICI|STATUS|PCC|...
function loadCandidates(files) {
  const byId = new Map();
  for (const { file } of files) {
    for (const [cand_id, name, party, yr, st, office, district, ici, status, pcc] of readPipeFile(file)) {
      if (!cand_id) continue;
      const prev = byId.get(cand_id);
      if (prev && prev.election_yr > (parseInt(yr, 10) || 0)) continue;
      byId.set(cand_id, { cand_id, name, party, election_yr: parseInt(yr, 10) || null, state: st, office, district, incumbent_challenger: ici, status, pcc });
    }
  }
  return byId;
}

const displayName = fecDisplayName;

// ---------------------------------------------------------------------------
// Supabase helpers
// ---------------------------------------------------------------------------
async function updateEntity(id, fields) {
  if (DRY_RUN || MERGES_ONLY) return true;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await supabase.from("entities").update(fields).eq("id", id);
    if (!error) return true;
    if (attempt === 2) { console.warn(`  update failed for ${id}: ${error.message.slice(0, 160)}`); return false; }
    await sleep(1500 * (attempt + 1));
  }
  return false;
}

async function runPool(items, worker, size = 8) {
  let i = 0; let ok = 0;
  const lanes = Array.from({ length: size }, async () => {
    while (i < items.length) { const item = items[i++]; if (await worker(item)) ok++; }
  });
  await Promise.all(lanes);
  return ok;
}

const sqlStr = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== DC-1 committee -> candidate map ===");
  console.log(`  cycles ${CYCLES.join(", ")}  cache ${CACHE_DIR}  dry-run ${DRY_RUN}\n`);

  // --- 0. inputs
  const cclFiles = []; const cnFiles = [];
  for (const cycle of CYCLES) {
    cclFiles.push({ cycle, file: await fetchBulk(cycle, "ccl") });
    cnFiles.push({ cycle, file: await fetchBulk(cycle, "cn") });
  }
  const linkage = loadLinkage(cclFiles);
  const candidates = loadCandidates(cnFiles);
  const legis = await buildIndex({ cacheDir: CACHE_DIR });
  console.log(`  linkage rows (P/A): ${linkage.size} committees; candidates: ${candidates.size}; legislators: ${legis.byBioguide.size}\n`);

  const report = { committees_seen: 0, committees_mapped: 0, members_stamped: 0, lis_repaired: 0, pairs: [], unmatched_trader: [], candidates_for_persons: 0 };

  // --- 1. committees
  console.log("1. Stamping candidate committees ...");
  const pacs = await fetchAllByKeyset((c) => c.from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "pac")
    .not("external_ids->>fec_committee_id", "is", null), { label: "pac entities" });
  report.committees_seen = pacs.length;
  const mapped = [];
  for (const p of pacs) {
    const cid = p.external_ids?.fec_committee_id;
    const link = linkage.get(cid);
    if (!link) continue;
    const cand = candidates.get(link.cand_id) || {};
    mapped.push({ pac: p, link, cand });
  }
  report.committees_mapped = mapped.length;
  console.log(`  ${pacs.length} pac entities with an FEC committee id, ${mapped.length} are principal/authorized candidate committees`);
  const stamped = await runPool(mapped, async ({ pac, link, cand }) => {
    const ext = { ...(pac.external_ids || {}), fec_candidate_id: link.cand_id };
    const meta = {
      ...(pac.metadata || {}),
      fec_candidate_id: link.cand_id,
      fec_candidate_ids_all: [link.cand_id, ...link.alternates],
      fec_committee_designation: link.designation,            // P = principal, A = authorized
      fec_committee_type: link.cmte_type,                      // H / S / P
      fec_candidate_name: cand.name || null,
      fec_candidate_display_name: displayName(cand.name) || null,
      fec_candidate_party: cand.party || null,
      fec_candidate_office: cand.office || link.cmte_type || null,
      fec_candidate_state: cand.state || null,
      fec_candidate_district: cand.district || null,
      fec_linkage_source: `FEC bulk candidate-committee linkage (ccl${String(link.source_cycle).slice(2)}.zip), downloaded ${TODAY}`,
      fec_linkage_cycle: link.fec_election_yr,
    };
    return updateEntity(pac.id, { external_ids: ext, metadata: meta });
  });
  console.log(`  stamped ${stamped}\n`);

  // --- 2. members (Congress.gov rows)
  console.log("2. Stamping members with FEC / LIS / OpenSecrets ids ...");
  const persons = await fetchAllByKeyset((c) => c.from("entities")
    .select("id, name, type, external_ids, metadata")
    .eq("type", "person")
    .like("external_ids->>internal_key", "bioguide:%"), { label: "bioguide-keyed persons" });
  const stdByBioguide = new Map();   // real bioguide -> row
  const lisRows = [];                // rows keyed bioguide:S### (LIS ids)
  for (const p of persons) {
    const key = p.external_ids?.internal_key || "";
    const id = key.slice("bioguide:".length);
    if (/^[A-Z][0-9]{6}$/.test(id)) { if (!stdByBioguide.has(id)) stdByBioguide.set(id, p); }
    else if (/^S[0-9]{3}$/.test(id)) lisRows.push(p);
  }

  // Which of a legislator's FEC ids is "primary": the one with a P linkage in
  // the newest cycle for the chamber they sit in; else the newest P linkage;
  // else the last id listed.
  const pByCand = new Map(); // cand_id -> newest fec_election_yr with P/A linkage
  for (const [, link] of linkage) {
    for (const cid of [link.cand_id, ...link.alternates]) {
      const prev = pByCand.get(cid) || 0;
      if (link.fec_election_yr > prev) pByCand.set(cid, link.fec_election_yr);
    }
  }
  function primaryFec(entry) {
    if (!entry.fec.length) return null;
    const chamberLetter = entry.chamber === "senate" ? "S" : entry.chamber === "house" ? "H" : null;
    const scored = entry.fec.map((f) => ({ f, yr: pByCand.get(f) || 0, chamber: f[0] === chamberLetter ? 1 : 0 }));
    scored.sort((a, b) => (b.chamber - a.chamber) || (b.yr - a.yr));
    return scored[0].f;
  }

  const memberUpdates = [];
  for (const [bioguide, row] of stdByBioguide) {
    const entry = legis.byBioguide.get(bioguide);
    if (!entry) continue;
    const primary = primaryFec(entry);
    const ext = { ...(row.external_ids || {}) };
    if (primary) { ext.fec_candidate_id = primary; ext.fec_candidate_ids = entry.fec; }
    if (entry.lis) ext.lis = entry.lis;
    if (entry.opensecrets) ext.opensecrets = entry.opensecrets;
    const meta = { ...(row.metadata || {}) };
    if (primary) meta.fec_candidate_id = primary;
    meta.id_crosswalk_source = `unitedstates/congress-legislators, fetched ${TODAY}`;
    memberUpdates.push({ id: row.id, external_ids: ext, metadata: meta });
  }
  report.members_stamped = await runPool(memberUpdates, (u) => updateEntity(u.id, { external_ids: u.external_ids, metadata: u.metadata }));
  console.log(`  ${report.members_stamped} of ${stdByBioguide.size} Congress.gov member rows stamped\n`);

  if (STAMP_ONLY) { console.log("--stamp-only: stopping after the stamps."); return; }

  // --- 3. LIS-keyed roster rows
  console.log("3. Resolving senate.gov LIS-keyed roster rows ...");
  const pairs = []; // { dup, canon, reason }
  const addPair = (dup, canon, reason) => {
    if (!dup || !canon || dup.id === canon.id) return;
    if (dup.metadata?.quarantined === "true") return;
    if (pairs.some((p) => p.dup.id === dup.id)) return;
    pairs.push({ dup, canon, reason });
  };
  const repairs = [];
  for (const row of lisRows) {
    const lis = row.external_ids.internal_key.slice("bioguide:".length);
    const entry = legis.byLis.get(lis);
    if (!entry) { console.warn(`  LIS ${lis} (${row.name}) not in crosswalk; left alone`); continue; }
    const canon = stdByBioguide.get(entry.bioguide);
    if (canon) { addPair(row, canon, `senate.gov LIS roster row ${lis} = Congress.gov bioguide ${entry.bioguide} (${entry.official_full})`); continue; }
    // No Congress.gov twin: this row becomes canonical under its real bioguide id.
    const primary = primaryFec(entry);
    const ext = { ...(row.external_ids || {}), bioguide: entry.bioguide, internal_key: `bioguide:${entry.bioguide}`, lis, internal_key_aliases: [...new Set([...(row.external_ids.internal_key_aliases || []), `bioguide:${lis}`])] };
    if (primary) { ext.fec_candidate_id = primary; ext.fec_candidate_ids = entry.fec; }
    if (entry.opensecrets) ext.opensecrets = entry.opensecrets;
    const meta = { ...(row.metadata || {}), lis_key_repaired_in: "DC-1", id_crosswalk_source: `unitedstates/congress-legislators, fetched ${TODAY}` };
    if (primary) meta.fec_candidate_id = primary;
    if (!meta.chamber && entry.chamber) meta.chamber = entry.chamber;
    repairs.push({ id: row.id, external_ids: ext, metadata: meta });
    stdByBioguide.set(entry.bioguide, { ...row, external_ids: ext, metadata: meta });
  }
  report.lis_repaired = await runPool(repairs, (u) => updateEntity(u.id, { external_ids: u.external_ids, metadata: u.metadata }));
  console.log(`  ${lisRows.length} LIS rows: ${pairs.length} merge into a Congress.gov twin, ${report.lis_repaired} repaired in place\n`);

  // --- 4. FEC candidate stubs and other twins
  console.log("4. Collecting candidate-id twins ...");
  const stubs = await fetchAllByKeyset((c) => c.from("entities")
    .select("id, name, type, external_ids, metadata")
    .eq("type", "person")
    .or("external_ids->>fec_candidate_id.not.is.null,metadata->>fec_candidate_id.not.is.null,external_ids->>internal_key.like.fec_candidate:*,external_ids->>internal_key.like.fec_cand_*,external_ids->>congress_trader_key.not.is.null"),
    { label: "candidate stubs" });
  const candIdOf = (p) => p.external_ids?.fec_candidate_id || p.metadata?.fec_candidate_id
    || (p.external_ids?.internal_key || "").replace(/^fec_candidate:/, "").replace(/^fec_cand_/, "").match(/^[HSP][0-9][A-Z]{2}[0-9]{5}$/)?.[0] || null;
  const canonIds = new Set([...stdByBioguide.values()].map((r) => r.id));
  const byCand = new Map();
  for (const s of stubs) {
    if (canonIds.has(s.id)) continue;
    if ((s.external_ids?.internal_key || "").startsWith("va_lis:")) continue;
    const cid = candIdOf(s);
    if (cid) { if (!byCand.has(cid)) byCand.set(cid, []); byCand.get(cid).push(s); }
  }
  let nonMemberDupes = 0;
  for (const [cid, rows] of byCand) {
    const entry = legis.byFec.get(cid);
    const canon = entry ? stdByBioguide.get(entry.bioguide) : null;
    if (canon) {
      for (const r of rows) addPair(r, canon, `FEC candidate ${cid} = ${entry.official_full} (bioguide ${entry.bioguide})`);
    } else if (rows.length > 1) {
      // Non-member candidate with several stub rows: keep the fec_candidate:-keyed
      // row if there is one, else the first created (lowest id is arbitrary but stable).
      const keyed = rows.find((r) => (r.external_ids?.internal_key || "").startsWith("fec_candidate:"));
      const keep = keyed || rows.slice().sort((a, b) => (a.id < b.id ? -1 : 1))[0];
      for (const r of rows) if (r.id !== keep.id) { addPair(r, keep, `duplicate stub for FEC candidate ${cid}`); nonMemberDupes++; }
    }
  }

  // Stock-watcher rows: external_ids.congress_trader_key = "senate:timothy_kaine"
  // with metadata.state/chamber. Match on last name + first name (or nickname)
  // + state + chamber against the crosswalk, then to the Congress.gov row.
  const norm = (s) => (s || "").toLowerCase().replace(/[^a-z]/g, "");
  for (const s of stubs) {
    const tk = s.external_ids?.congress_trader_key;
    if (!tk || canonIds.has(s.id)) continue;
    if (pairs.some((p) => p.dup.id === s.id)) continue;
    const [chamber, slug] = tk.split(":");
    const tokens = (slug || "").split("_").filter(Boolean);
    const first = norm(tokens[0]); const last = norm(tokens[tokens.length - 1]);
    const state = (s.metadata?.state || "").toUpperCase();
    const matches = legis.all.filter((e) => e.chamber === chamber && (!state || e.state === state)
      && norm(e.last) === last && (norm(e.first) === first || norm(e.nickname) === first || norm(e.first).startsWith(first) || first.startsWith(norm(e.first))));
    const canon = matches.length === 1 ? stdByBioguide.get(matches[0].bioguide) : null;
    if (canon) addPair(s, canon, `stock-watcher row ${tk} = ${matches[0].official_full} (bioguide ${matches[0].bioguide}, ${state})`);
    else report.unmatched_trader.push(`${s.name} [${tk}, ${state}] -> ${matches.length} crosswalk matches`);
  }
  report.pairs = pairs;
  console.log(`  ${pairs.length} merge pairs (${nonMemberDupes} non-member duplicate stubs; ${report.unmatched_trader.length} stock-watcher rows unmatched)\n`);

  // --- 5. pairs -> JSON + staging table; machinery -> migration file; report
  fs.mkdirSync(path.dirname(PAIRS_OUT), { recursive: true });
  fs.writeFileSync(PAIRS_OUT, JSON.stringify(pairs.map((p) => ({
    dup_id: p.dup.id, canon_id: p.canon.id, dup_name: p.dup.name, dup_key: p.dup.external_ids?.internal_key || null,
    canon_name: p.canon.name, canon_key: p.canon.external_ids?.internal_key || null, reason: p.reason,
  })), null, 1));
  if (!DRY_RUN) {
    const rows = pairs.map((p) => ({ dup_id: p.dup.id, canon_id: p.canon.id, dup_name: p.dup.name, dup_key: p.dup.external_ids?.internal_key || null, reason: p.reason }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from("dc1_merge_pairs").upsert(rows.slice(i, i + 200), { onConflict: "dup_id", ignoreDuplicates: true });
      if (error) { console.error(`  staging upsert failed: ${error.message} (apply migration 208 first)`); process.exit(1); }
    }
    console.log(`  ${rows.length} pairs upserted into dc1_merge_pairs`);
  }
  writeMigration(pairs);
  writeReport(report, mapped.length, pacs.length);
  console.log(`\nPairs written to ${PAIRS_OUT}\nMigration written to ${MIGRATION_OUT}\nReport written to ${REPORT_OUT}`);
  console.log("Apply migration 209, then run the acceptance query in the report.");
}

function writeMigration(pairs) {
  const sql = `-- 209_dc1_candidate_person_twin_merges.sql
--
-- DC-1 (data center study). Generated by scripts/ingest/fec-committee-candidate-map.js
-- on ${TODAY}. Applies every pending pair in dc1_merge_pairs (migration 208;
-- ${pairs.length} pairs at generation time, listed in docs/reports/DC1-merge-pairs.json):
-- person twins merged into one canonical row per member of Congress /
-- federal candidate.
--
-- Why. Senators existed as up to four person rows: the Congress.gov row
-- (bioguide K000384), the senate.gov roll-call row whose LIS id (S362) was
-- stored under the bioguide key, the FEC Schedule B/E recipient stub
-- (fec_candidate_id S2VA00142) and the stock-watcher row. Votes hung off the
-- LIS row, PAC money off the FEC stub and the campaign committee, so the
-- money-to-vote join found 8 of 100 senators on Blackburn Amdt. 2814.
--
-- Canonical row: the Congress.gov bioguide:<id> row (its key is what
-- congress-members.js, the House clerk rosters and congress-votes.js now
-- resolve to). The three id systems are reconciled through the
-- unitedstates/congress-legislators crosswalk, not by name similarity; the
-- stock-watcher rows are the only name-matched pairs and each required a
-- unique last+first+state+chamber hit.
--
-- Machinery: migration 136/143 form - external_ids absorbed (canonical keys
-- win, every twin's internal_key kept in internal_key_aliases, every twin
-- recorded in metadata.merged_from), family-wide duplicate donations and
-- relationships removed (a senator's twins can carry the same FEC line as
-- each other, not only as the canonical row), both directions repointed, then
-- every other table with a foreign key to entities repointed dynamically
-- (votes, stock_holdings, election_results, pac_attribution, policy_positions,
-- ... with their unique keys pre-cleared), an entity_redirects row written so
-- old profile URLs resolve, cache rows for both ids dropped, twins deleted
-- last. Idempotent: pairs are marked applied_at, and a twin id that is already
-- gone matches nothing.
--
-- Shape: blocks, each its own transaction, over three scratch tables
-- (dc1_pending, dc1_fam, dc1_frows) instead of one long transaction with temp
-- tables. The single-transaction form was rolled back twice on 2026-10-14 when
-- the Supabase connector's request timeout cancelled the backend; every block
-- here finishes in seconds and can be re-run.

-- Block 1: the pending pairs and the merge families.
drop table if exists dc1_pending, dc1_fam, dc1_frows;
create table dc1_pending as
select dup_id, canon_id, dup_name, dup_key, reason from dc1_merge_pairs
where applied_at is null
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.dup_id)
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.canon_id)
  and dup_id <> canon_id;
create index on dc1_pending (dup_id);
create index on dc1_pending (canon_id);
create table dc1_fam (entity_id uuid primary key, canon_id uuid not null);
insert into dc1_fam select dup_id, canon_id from dc1_pending
union select canon_id, canon_id from dc1_pending
on conflict (entity_id) do nothing;
create table dc1_frows as
select d.id,
       coalesce(fd.canon_id, d.donor_id)      as donor_c,
       coalesce(fr.canon_id, d.recipient_id)  as recip_c,
       d.amount, d.date, coalesce(d.type,'') as type,
       d.metadata->>'fec_transaction_id'      as txn,
       d.metadata->>'fec_sub_id'              as sub,
       ((fd.entity_id is not null and fd.entity_id <> fd.canon_id)
        or (fr.entity_id is not null and fr.entity_id <> fr.canon_id)) as touches_dup
from donations d
left join dc1_fam fd on fd.entity_id = d.donor_id
left join dc1_fam fr on fr.entity_id = d.recipient_id
where fd.entity_id is not null or fr.entity_id is not null;

-- Block 2: external_ids - canonical keys win; every twin's internal_key becomes
-- an alias and every twin is recorded in metadata.merged_from (aggregated per
-- canonical row, because a senator can have three twins at once).
update entities t
set external_ids = agg.ext || coalesce(t.external_ids,'{}'::jsonb) || jsonb_build_object('internal_key_aliases', agg.aliases),
    metadata = coalesce(t.metadata,'{}'::jsonb)
               || jsonb_build_object('merged_from', coalesce(t.metadata->'merged_from','[]'::jsonb) || agg.merged)
from (
  select s.canon_id,
    coalesce((select jsonb_object_agg(kv.key, kv.value)
                from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
                cross join lateral jsonb_each(coalesce(p2.external_ids,'{}'::jsonb) - 'internal_key' - 'internal_key_aliases' - 'bioguide') kv
               where s2.canon_id = s.canon_id), '{}'::jsonb) as ext,
    coalesce((select jsonb_agg(jsonb_build_object('id', p2.id, 'name', p2.name, 'internal_key', p2.external_ids->>'internal_key',
                                                  'migration', '209', 'reason', s2.reason))
                from dc1_pending s2 join entities p2 on p2.id = s2.dup_id where s2.canon_id = s.canon_id), '[]'::jsonb) as merged,
    (select coalesce(jsonb_agg(distinct u.x), '[]'::jsonb) from (
        select jsonb_array_elements_text(coalesce(c.external_ids->'internal_key_aliases','[]'::jsonb)) as x from entities c where c.id = s.canon_id
        union
        select p2.external_ids->>'internal_key' from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id and p2.external_ids->>'internal_key' is not null
        union
        select jsonb_array_elements_text(coalesce(p2.external_ids->'internal_key_aliases','[]'::jsonb)) from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id
     ) u) as aliases
  from (select distinct canon_id from dc1_pending) s
) agg
where t.id = agg.canon_id
  and not (coalesce(t.metadata->'merged_from','[]'::jsonb) @> (select jsonb_agg(jsonb_build_object('id', p3.id)) from dc1_pending s3 join entities p3 on p3.id = s3.dup_id where s3.canon_id = agg.canon_id));

-- Block 3: donations. One survivor per key across the family, the row already
-- on the canonical side preferred, then the oldest id; only rows touching a
-- twin are ever deleted, and every deleted row is archived first in
-- qpq_proof_removed_donations with the id of the row kept.
--   (a) Same source line: same (donor, recipient, amount, date) and the same
--       fec_transaction_id (the donations_txn_id_uniq key; a repoint would
--       collide on it).
--   (b) Rows with NO line id (neither fec_sub_id nor fec_transaction_id) only:
--       the 143 rule, same (donor, recipient, amount, date, type).
-- Changed 2026-10-15. The earlier form applied (b) to every row, which removed
-- genuine lines: two cheques or two ad buys of the same amount on the same day
-- carry different sub_ids and are two payments (13 Louisiana lines, $29,750,
-- in 202; see docs/reports/DC1-Dedupe-Rule-Audit.md for 209).
begin;
create temp table _dc1_drop on commit drop as
select id, kept_id, reason from (
  select id, touches_dup,
         first_value(id) over w as kept_id,
         row_number() over w as rn,
         'merge dedupe (a): same fec_transaction_id' as reason
  from dc1_frows where txn is not null
  window w as (partition by donor_c, recip_c, amount, date, txn order by touches_dup, id)) x
where rn > 1 and touches_dup
union all
select id, kept_id, reason from (
  select f.id, f.touches_dup,
         first_value(f.id) over w as kept_id,
         row_number() over w as rn,
         'merge dedupe (b): no line id, same donor/recipient/amount/date/type' as reason
  from dc1_frows f
  window w as (partition by donor_c, recip_c, amount, date, type order by (f.sub is null and f.txn is null), touches_dup, id)) x
where rn > 1 and touches_dup
  and exists (select 1 from dc1_frows g where g.id = x.id and g.sub is null and g.txn is null);
insert into qpq_proof_removed_donations
select d.*, k.reason, k.kept_id, now() from donations d join (select distinct on (id) * from _dc1_drop) k on k.id = d.id;
delete from donations d using _dc1_drop k where d.id = k.id;
-- a twin that gave to or received from its own canonical row is a self-edge after the merge
insert into qpq_proof_removed_donations
select a.*, 'merge: twin gave to or received from its own canonical row (self-edge after merge)', null, now()
from donations a join dc1_pending s on (a.donor_id = s.dup_id and a.recipient_id = s.canon_id) or (a.recipient_id = s.dup_id and a.donor_id = s.canon_id);
delete from donations a using dc1_pending s where (a.donor_id = s.dup_id and a.recipient_id = s.canon_id) or (a.recipient_id = s.dup_id and a.donor_id = s.canon_id);
update donations d set donor_id = s.canon_id from dc1_pending s where d.donor_id = s.dup_id;
update donations d set recipient_id = s.canon_id from dc1_pending s where d.recipient_id = s.dup_id;
commit;

-- Block 4: relationships - self-edges out, repoint, then one edge per
-- (source, target, type) on every canonical row (twins of one senator each
-- carried the same voted_on edge).
begin;
delete from relationships r using dc1_pending s
where (r.source_entity_id = s.dup_id and r.target_entity_id = s.canon_id)
   or (r.target_entity_id = s.dup_id and r.source_entity_id = s.canon_id);
update relationships r set source_entity_id = s.canon_id from dc1_pending s where r.source_entity_id = s.dup_id;
update relationships r set target_entity_id = s.canon_id from dc1_pending s where r.target_entity_id = s.dup_id;
delete from relationships r using relationships k, (select distinct canon_id from dc1_pending) c
where r.source_entity_id = c.canon_id
  and k.source_entity_id = r.source_entity_id
  and k.target_entity_id is not distinct from r.target_entity_id
  and k.target_outcome_id is not distinct from r.target_outcome_id
  and k.relationship_type = r.relationship_type
  and k.id < r.id;
delete from relationships r using relationships k, (select distinct canon_id from dc1_pending) c
where r.target_entity_id = c.canon_id
  and k.target_entity_id = r.target_entity_id
  and k.source_entity_id = r.source_entity_id
  and k.target_outcome_id is not distinct from r.target_outcome_id
  and k.relationship_type = r.relationship_type
  and k.id < r.id;
commit;

-- Block 5: votes (unique member, outcome, roll) and the other tables whose
-- unique key includes the entity id.
begin;
delete from votes v using (
  select id from (
    select v.id, (f.entity_id <> f.canon_id) as touches_dup,
           row_number() over (partition by f.canon_id, v.outcome_id, v.roll_number order by (f.entity_id <> f.canon_id), v.id) as rn
    from votes v join dc1_fam f on f.entity_id = v.member_entity_id) x
  where rn > 1 and touches_dup) k
where v.id = k.id;
update votes v set member_entity_id = s.canon_id from dc1_pending s where v.member_entity_id = s.dup_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k
where h.member_entity_id = s.dup_id and k.member_entity_id = s.canon_id and h.company_entity_id = k.company_entity_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k
where h.company_entity_id = s.dup_id and k.company_entity_id = s.canon_id and h.member_entity_id = k.member_entity_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k, dc1_pending s2
where h.member_entity_id = s.dup_id and k.member_entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < h.id
  and h.company_entity_id = k.company_entity_id;
delete from election_results r using dc1_pending s, election_results k
where r.candidate_entity_id = s.dup_id and k.candidate_entity_id = s.canon_id
  and r.election_year = k.election_year and r.election_type is not distinct from k.election_type
  and r.office is not distinct from k.office and r.state is not distinct from k.state;
delete from election_results r using dc1_pending s, election_results k, dc1_pending s2
where r.candidate_entity_id = s.dup_id and k.candidate_entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < r.id
  and r.election_year = k.election_year and r.election_type is not distinct from k.election_type
  and r.office is not distinct from k.office and r.state is not distinct from k.state;
delete from pac_attribution a using dc1_pending s, pac_attribution k
where a.origin_entity_id = s.dup_id and k.origin_entity_id = s.canon_id
  and a.terminal_entity_id = k.terminal_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from pac_attribution a using dc1_pending s, pac_attribution k
where a.terminal_entity_id = s.dup_id and k.terminal_entity_id = s.canon_id
  and a.origin_entity_id = k.origin_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from policy_positions p using dc1_pending s, policy_positions k
where p.entity_id = s.dup_id and k.entity_id = s.canon_id
  and p.policy_event_id = k.policy_event_id and p.evidence_url is not distinct from k.evidence_url;
delete from crypto_asset_links c using dc1_pending s, crypto_asset_links k
where c.entity_id = s.dup_id and k.entity_id = s.canon_id and c.asset_symbol = k.asset_symbol;
delete from news_watchlist w using dc1_pending s, news_watchlist k
where w.entity_id = s.dup_id and k.entity_id = s.canon_id;
delete from news_watchlist w using dc1_pending s, news_watchlist k, dc1_pending s2
where w.entity_id = s.dup_id and k.entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < w.id;
commit;

-- Block 6: every remaining foreign key to entities(id), repointed dynamically
-- so a table added after this migration was written is not left dangling.
do $$
declare fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'entities'::regclass
      and c.conrelid::regclass::text not in ('donations','relationships','votes','entity_redirects','dc1_merge_pairs','dc1_pending','dc1_fam')
  loop
    execute format('update %s t set %I = s.canon_id from dc1_pending s where t.%I = s.dup_id', fk.tbl, fk.col, fk.col);
  end loop;
end $$;

-- Block 7: redirects, stale cache rows, the twins themselves.
begin;
insert into entity_redirects (old_id, new_id, old_name, reason)
select s.dup_id, s.canon_id, s.dup_name, 'DC-1 twin merge (migration 209): ' || s.reason from dc1_pending s
on conflict (old_id) do update set new_id = excluded.new_id, reason = excluded.reason;
update entity_redirects r set new_id = s.canon_id from dc1_pending s where r.new_id = s.dup_id;
delete from entity_profile_stats_cache c using dc1_pending s where c.entity_id in (s.dup_id, s.canon_id);
delete from entities e using dc1_pending s where e.id = s.dup_id;
update dc1_merge_pairs m set applied_at = now() from dc1_pending s where m.dup_id = s.dup_id;
commit;

-- Block 8: one canonical person per candidate whose committee carries money. A
-- mapped committee (metadata.fec_candidate_id from the FEC linkage file) with
-- donation rows and no person under its candidate id gets one, named from the
-- FEC candidate master, keyed fec_candidate:<id> (the key
-- seed-fairshake-expenditures.js and fec-crypto-pacs.js already use) so
-- Schedule E ingests resolve to it instead of minting another stub. The
-- candidate ids persons already hold are materialised once: an anti-join
-- against the 395K-row person table per committee ran past the statement
-- timeout.
drop table if exists dc1_person_cands;
create table dc1_person_cands as
select distinct cid from (
  select external_ids->>'fec_candidate_id' as cid from entities where type = 'person' and external_ids->>'fec_candidate_id' is not null
  union all
  select metadata->>'fec_candidate_id' from entities where type = 'person' and metadata->>'fec_candidate_id' is not null
  union all
  select jsonb_array_elements_text(external_ids->'fec_candidate_ids') from entities where type = 'person' and jsonb_typeof(external_ids->'fec_candidate_ids') = 'array'
) u where cid is not null;
create index on dc1_person_cands (cid);
begin;
insert into entities (name, type, description, external_ids, metadata)
select distinct on (c.metadata->>'fec_candidate_id')
  c.metadata->>'fec_candidate_display_name',
  'person',
  'Federal candidate, ' || case c.metadata->>'fec_candidate_office' when 'H' then 'House' when 'S' then 'Senate' when 'P' then 'President' else coalesce(c.metadata->>'fec_candidate_office','') end
    || coalesce(' (' || (c.metadata->>'fec_candidate_state') || case when nullif(c.metadata->>'fec_candidate_district','') is not null and c.metadata->>'fec_candidate_office' = 'H' then '-' || (c.metadata->>'fec_candidate_district') else '' end || ')', ''),
  jsonb_build_object('internal_key', 'fec_candidate:' || (c.metadata->>'fec_candidate_id'), 'fec_candidate_id', c.metadata->>'fec_candidate_id'),
  jsonb_build_object('source', 'fec_committee_candidate_map', 'created_via', 'dc1_candidate_canonical',
                     'fec_candidate_id', c.metadata->>'fec_candidate_id',
                     'fec_original_name', c.metadata->>'fec_candidate_name',
                     'party', c.metadata->>'fec_candidate_party', 'office', c.metadata->>'fec_candidate_office',
                     'state', c.metadata->>'fec_candidate_state', 'district', c.metadata->>'fec_candidate_district',
                     'description_source', 'https://www.fec.gov/data/candidate/' || (c.metadata->>'fec_candidate_id') || '/',
                     'description_source_label', 'FEC candidate page')
from entities c
where c.type = 'pac'
  and c.metadata->>'fec_candidate_id' is not null
  and c.metadata->>'fec_candidate_display_name' is not null
  and (exists (select 1 from donations d where d.recipient_id = c.id) or exists (select 1 from donations d where d.donor_id = c.id))
  and not exists (select 1 from dc1_person_cands pc where pc.cid = c.metadata->>'fec_candidate_id')
order by c.metadata->>'fec_candidate_id', c.metadata->>'fec_linkage_cycle' desc
on conflict (lower(name), type) do nothing;
drop table if exists dc1_person_cands, dc1_frows, dc1_fam, dc1_pending;
commit;
`;
  fs.mkdirSync(path.dirname(MIGRATION_OUT), { recursive: true });
  fs.writeFileSync(MIGRATION_OUT, sql);
}

function writeReport(report, mappedCount, pacCount) {
  const byReason = {};
  for (const p of report.pairs) { const k = p.reason.split(" ")[0] + (p.reason.includes("duplicate stub") ? " (non-member dup)" : p.reason.startsWith("FEC") ? " candidate stub" : p.reason.startsWith("senate") ? " LIS roster" : p.reason.startsWith("stock") ? " stock-watcher" : ""); byReason[k] = (byReason[k] || 0) + 1; }
  const lines = [
    `# DC-1 committee -> candidate map (${TODAY})`,
    "",
    "Generated by `scripts/ingest/fec-committee-candidate-map.js`. Sources: FEC bulk candidate-committee linkage and candidate master files for cycles " + CYCLES.join(", ") + " (fec.gov/files/bulk-downloads), and the unitedstates/congress-legislators id crosswalk.",
    "",
    "| Step | Count |",
    "|---|---|",
    `| pac entities carrying an FEC committee id | ${pacCount} |`,
    `| of which principal (P) / authorized (A) candidate committees, now stamped with fec_candidate_id | ${mappedCount} |`,
    `| Congress.gov member rows stamped with FEC candidate ids, LIS id, OpenSecrets id | ${report.members_stamped} |`,
    `| senate.gov LIS-keyed roster rows re-keyed in place (no Congress.gov twin) | ${report.lis_repaired} |`,
    `| person twins merged by migration 209 | ${report.pairs.length} |`,
    ...Object.entries(byReason).map(([k, v]) => `| &nbsp;&nbsp;${k} | ${v} |`),
    `| stock-watcher rows left unmerged (no unique crosswalk match) | ${report.unmatched_trader.length} |`,
    "",
    "## Merge pairs",
    "",
    "| Twin (deleted) | Twin key | Canonical | Reason |",
    "|---|---|---|---|",
    ...report.pairs.map((p) => `| ${p.dup.name} | ${p.dup.external_ids?.internal_key || p.dup.external_ids?.fec_candidate_id || p.dup.external_ids?.congress_trader_key || ""} | ${p.canon.name} (${p.canon.external_ids?.internal_key}) | ${p.reason} |`),
    "",
    "## Unmerged stock-watcher rows",
    "",
    ...(report.unmatched_trader.length ? report.unmatched_trader.map((u) => `- ${u}`) : ["- none"]),
    "",
    "## Acceptance query (Blackburn Amdt. 2814, hyperscaler PAC money through the committee map)",
    "",
    "```sql",
    "with payer as (select id from entities where type='pac' and external_ids->>'fec_committee_id' in ('C00227546','C00428623','C00360354','C00502906','C00323048')),",
    "     cmte as (select id, external_ids->>'fec_candidate_id' cand from entities where type='pac' and external_ids->>'fec_candidate_id' is not null),",
    "     money as (select c.cand, sum(d.amount) amt, count(*) n from donations d join payer p on p.id=d.donor_id join cmte c on c.id=d.recipient_id group by 1)",
    "select e.name, v.vote_position, m.amt, m.n",
    "from votes v join entities e on e.id=v.member_entity_id",
    "join money m on (e.external_ids->'fec_candidate_ids') ? m.cand or e.external_ids->>'fec_candidate_id' = m.cand",
    "where v.outcome_id = (select id from policy_outcomes where title = 'Striking the AI-preemption from H.R. 1 (Blackburn Amdt. 2814)')",
    "order by m.amt desc;",
    "```",
    "",
  ];
  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, lines.join("\n"));
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
