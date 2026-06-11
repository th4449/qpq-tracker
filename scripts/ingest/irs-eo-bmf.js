#!/usr/bin/env node

// scripts/ingest/irs-eo-bmf.js
//
// IRS Exempt Organizations Business Master File (EO BMF) tax-status tagger.
//
// Why: the dark money Super PAC route matcher
// (scripts/ingest/fec-c4-superpac-route.js) identifies non-disclosing
// contributors by metadata.tax_status, but almost no organization entities
// carry tax status. This script backfills metadata.tax_status from the IRS
// EO BMF — the authoritative IRS record of every recognized exempt org,
// keyed by EIN, with the 501(c) paragraph number in the SUBSECTION column.
//
// Source files (verified resolving Jun 2026):
//   https://www.irs.gov/pub/irs-soi/eo1.csv   (Northeast)
//   https://www.irs.gov/pub/irs-soi/eo2.csv   (Mid-Atlantic & Great Lakes)
//   https://www.irs.gov/pub/irs-soi/eo3.csv   (Gulf Coast & Pacific)
//   https://www.irs.gov/pub/irs-soi/eo4.csv   (All other / international)
// Index page: https://www.irs.gov/charities-non-profits/exempt-organizations-business-master-file-extract-eo-bmf
//
// CSV header:
//   EIN,NAME,ICO,STREET,CITY,STATE,ZIP,GROUP,SUBSECTION,AFFILIATION,...
// SUBSECTION is the 501(c) paragraph number, zero-padded ("03", "04", "06").
//
// Two passes:
//
//   Pass A (EIN match — high confidence):
//     For every QPQ entity that already has an EIN (external_ids->>ein or
//     metadata->>ein), look up its BMF record and set
//       metadata.tax_status        = '501(c)(N)'
//       metadata.tax_status_source = 'irs_eo_bmf'
//       metadata.irs_bmf_name      = <NAME from BMF>
//     Idempotent: skipped when tax_status already equals the BMF value.
//
//   Pass B (exact normalized-name match — flagged lower confidence):
//     For organization/pac entities WITHOUT an EIN that appear as donors in
//     the donations table (they are what the route matcher cares about),
//     attempt an exact normalized-name match against the BMF. The match is
//     accepted ONLY when exactly one EIN in the entire BMF carries that
//     normalized name. Sets the same fields as Pass A, plus
//       metadata.tax_status_match = 'name_exact_unique'
//     and writes the EIN into external_ids.ein (it is a verified IRS
//     record for that exact name).
//
//     Normalization is deliberately conservative: uppercase, punctuation
//     stripped to spaces, whitespace collapsed, and at most one trailing
//     corporate suffix token removed (INC / INCORPORATED / LLC / CORP /
//     CORPORATION / LTD / CO). Semantic trailing words like FUND or
//     COMMITTEE are NOT stripped — "X ACTION" and "X ACTION FUND" are
//     different organizations. Names shorter than 5 characters after
//     normalization are never matched.
//
// Memory: the four CSVs total ~300 MB and ~1.9M rows. They are streamed
// to disk on download and streamed line-by-line on parse; we never hold a
// whole file — or a full EIN index — in memory. Instead we pre-load the
// (small) sets of needed EINs and candidate names, then collect only the
// BMF rows that hit those sets during a single streaming pass.
//
// Usage:
//   node scripts/ingest/irs-eo-bmf.js --dry-run --limit 500   # sanity check
//   node scripts/ingest/irs-eo-bmf.js                          # full run
//   node scripts/ingest/irs-eo-bmf.js --pass a                 # EIN pass only
//   node scripts/ingest/irs-eo-bmf.js --pass b                 # name pass only
//
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local.

const fs = require("fs");
const path = require("path");
const https = require("https");
const readline = require("readline");
const { supabase, sleep } = require("./_lib");

const BMF_FILES = [
  "https://www.irs.gov/pub/irs-soi/eo1.csv",
  "https://www.irs.gov/pub/irs-soi/eo2.csv",
  "https://www.irs.gov/pub/irs-soi/eo3.csv",
  "https://www.irs.gov/pub/irs-soi/eo4.csv",
];
const CACHE_DIR = path.resolve(__dirname, ".cache", "irs-eo-bmf");
const DONOR_CACHE = path.join(CACHE_DIR, "distinct-donor-ids.json");

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { dryRun: false, pass: "both", limit: Infinity, scanDonorsOnly: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dry-run") opts.dryRun = true;
    else if (args[i] === "--scan-donors-only") opts.scanDonorsOnly = true;
    else if (args[i] === "--pass") {
      const v = (args[++i] || "").toLowerCase();
      if (!["a", "b", "both"].includes(v)) {
        console.error(`Invalid --pass value "${v}" (use a, b, or both)`);
        process.exit(1);
      }
      opts.pass = v;
    } else if (args[i] === "--limit") {
      opts.limit = parseInt(args[++i], 10);
      if (!Number.isFinite(opts.limit) || opts.limit <= 0) {
        console.error("Invalid --limit value");
        process.exit(1);
      }
    } else {
      console.error(`Unknown argument: ${args[i]}`);
      process.exit(1);
    }
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Download with on-disk cache (streaming, never buffered in memory)
// ---------------------------------------------------------------------------
function downloadToFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 3) return reject(new Error(`Too many redirects for ${url}`));
    const tmp = dest + ".part";
    const file = fs.createWriteStream(tmp);
    https.get(url, { headers: { "User-Agent": "qpq-tracker-ingest/1.0" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close();
        fs.rmSync(tmp, { force: true });
        return resolve(downloadToFile(res.headers.location, dest, redirects + 1));
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.rmSync(tmp, { force: true });
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      res.pipe(file);
      file.on("finish", () => {
        file.close(() => {
          fs.renameSync(tmp, dest);
          resolve();
        });
      });
      file.on("error", (err) => { fs.rmSync(tmp, { force: true }); reject(err); });
      res.on("error", (err) => { file.close(); fs.rmSync(tmp, { force: true }); reject(err); });
    }).on("error", reject);
  });
}

async function ensureBmfFiles() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const paths = [];
  for (const url of BMF_FILES) {
    const dest = path.join(CACHE_DIR, path.basename(url));
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1024) {
      console.log(`  cached: ${path.basename(url)} (${(fs.statSync(dest).size / 1e6).toFixed(1)} MB)`);
    } else {
      process.stdout.write(`  downloading ${url} ... `);
      await downloadToFile(url, dest);
      console.log(`done (${(fs.statSync(dest).size / 1e6).toFixed(1)} MB)`);
    }
    paths.push(dest);
  }
  return paths;
}

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------
function normalizeEin(raw) {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 0 || digits.length > 9) return null;
  return digits.padStart(9, "0");
}

// One trailing corporate suffix token only; never strip semantic words
// (FUND, COMMITTEE, ACTION, TRUST...). Conservative by design.
const CORP_SUFFIXES = new Set(["INC", "INCORPORATED", "LLC", "CORP", "CORPORATION", "LTD", "CO"]);

function normalizeName(raw) {
  if (!raw) return null;
  let s = String(raw).toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]+/g, " ")   // punctuation -> space
    .replace(/\s+/g, " ")
    .trim();
  let words = s.split(" ");
  if (words.length > 1 && CORP_SUFFIXES.has(words[words.length - 1])) {
    words.pop();
    s = words.join(" ");
    words = s.split(" ");
  }
  // Single-word or very short names are too collision-prone to name-match:
  // a donor named "PROGRESSIVE" (the insurer) must not match a nonprofit
  // that happens to be named "PROGRESSIVE INC". Require >= 2 words and
  // >= 8 characters after normalization.
  if (words.length < 2 || s.length < 8) return null;
  return s;
}

// Minimal CSV field splitter that honors double-quoted fields.
function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur); cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function taxStatusFromSubsection(subsectionRaw) {
  const n = parseInt(subsectionRaw, 10);
  if (!Number.isFinite(n) || n < 1 || n > 29) return null; // 0 = undetermined
  return `501(c)(${n})`;
}

// ---------------------------------------------------------------------------
// Generic paginated select (range-based, deterministic order by id)
// ---------------------------------------------------------------------------
async function selectAll(buildQuery, label) {
  // Waves of 8 parallel 1000-row pages, ordered by id so offsets are
  // stable. Offsets here stay small (tens of thousands), so offset
  // pagination is safe from statement timeouts.
  const all = [];
  const pageSize = 1000;
  const waveSize = 8;
  let from = 0;
  while (true) {
    const offsets = [];
    for (let i = 0; i < waveSize; i++) offsets.push(from + i * pageSize);
    const results = await Promise.all(offsets.map((o) =>
      buildQuery().order("id", { ascending: true }).range(o, o + pageSize - 1)));
    let done = false;
    for (const { data, error } of results) {
      if (error) throw new Error(`${label} query error near offset ${from}: ${error.message}`);
      if (!data || data.length === 0) { done = true; continue; }
      all.push(...data);
      if (data.length < pageSize) done = true;
    }
    if (done) break;
    from += waveSize * pageSize;
  }
  return all;
}

// ---------------------------------------------------------------------------
// Load QPQ entities for Pass A (have an EIN)
// ---------------------------------------------------------------------------
async function loadEntitiesWithEin() {
  const byExt = await selectAll(() =>
    supabase.from("entities")
      .select("id, name, type, metadata, external_ids")
      .not("external_ids->>ein", "is", null), "entities ext-ein");
  const byMeta = await selectAll(() =>
    supabase.from("entities")
      .select("id, name, type, metadata, external_ids")
      .not("metadata->>ein", "is", null), "entities meta-ein");
  const map = new Map();
  for (const e of [...byExt, ...byMeta]) map.set(e.id, e);
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// Load Pass B candidates: org/pac entities without EIN that appear as donors
// ---------------------------------------------------------------------------
// The donations table has ~1M rows; we keyset-paginate selecting only ids.
// The scan takes minutes, so progress is checkpointed to disk every
// CHECKPOINT_PAGES pages and the scan resumes from the last checkpoint if
// interrupted. Delete the cache file to force a full rescan.
const CHECKPOINT_PAGES = 50;

const HEX = "0123456789abcdef".split("");

function readDonorCheckpoint() {
  if (!fs.existsSync(DONOR_CACHE)) {
    const cursors = {};
    for (const h of HEX) cursors[h] = null; // null = not started, "done" = finished
    return { complete: false, cursors, rows: 0, donors: new Set() };
  }
  const c = JSON.parse(fs.readFileSync(DONOR_CACHE, "utf-8"));
  return { complete: !!c.complete, cursors: c.cursors, rows: c.rows || 0, donors: new Set(c.donors || []) };
}

function writeDonorCheckpoint(cp) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const tmp = DONOR_CACHE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({
    complete: cp.complete, cursors: cp.cursors, rows: cp.rows, donors: [...cp.donors],
  }));
  fs.renameSync(tmp, DONOR_CACHE);
}

async function loadDistinctDonorIds() {
  const cp = readDonorCheckpoint();
  if (cp.complete) {
    console.log(`  distinct donor ids: ${cp.donors.size} (from completed cache ${DONOR_CACHE})`);
    return cp.donors;
  }
  console.log(`  scanning donations for distinct donor_id (16 parallel keyset scans by uuid prefix, resuming at ${cp.rows} rows)...`);
  // The uuid keyspace is split into 16 partitions by first hex character.
  // Each partition runs its own keyset scan (pure index range scans — no
  // OFFSET, so no statement timeouts at depth). All 16 run concurrently.
  const PAGE = 1000;
  let sinceCheckpoint = 0;

  async function scanPartition(h) {
    if (cp.cursors[h] === "done") return;
    const lo = `${h}0000000-0000-0000-0000-000000000000`;
    const hiIdx = HEX.indexOf(h) + 1;
    const hi = hiIdx < 16 ? `${HEX[hiIdx]}0000000-0000-0000-0000-000000000000` : null;
    while (true) {
      let q = supabase.from("donations")
        .select("id, donor_id")
        .order("id", { ascending: true })
        .limit(PAGE);
      q = q.gte("id", cp.cursors[h] || lo);
      if (cp.cursors[h]) q = q.gt("id", cp.cursors[h]);
      if (hi) q = q.lt("id", hi);
      const { data, error } = await q;
      if (error) throw new Error(`donations scan error (partition ${h}): ${error.message}`);
      if (!data || data.length === 0) break;
      for (const d of data) if (d.donor_id) cp.donors.add(d.donor_id);
      cp.rows += data.length;
      cp.cursors[h] = data[data.length - 1].id;
      sinceCheckpoint += data.length;
      if (sinceCheckpoint >= 50000) {
        sinceCheckpoint = 0;
        writeDonorCheckpoint(cp);
        console.log(`    ...${cp.rows} donation rows scanned, ${cp.donors.size} distinct donors (checkpointed)`);
      }
      if (data.length < PAGE) break;
    }
    cp.cursors[h] = "done";
  }

  await Promise.all(HEX.map((h) => scanPartition(h)));
  cp.complete = true;
  writeDonorCheckpoint(cp);
  console.log(`  donation rows scanned: ${cp.rows}, distinct donor ids: ${cp.donors.size}`);
  return cp.donors;
}

async function loadPassBCandidates() {
  console.log("  loading organization/pac entities without an EIN...");
  const entities = await selectAll(() =>
    supabase.from("entities")
      .select("id, name, type, metadata, external_ids")
      .in("type", ["organization", "pac"])
      .is("external_ids->>ein", null)
      .is("metadata->>ein", null), "entities no-ein");
  console.log(`  org/pac entities without EIN: ${entities.length}`);

  const donorIds = await loadDistinctDonorIds();
  const candidates = entities.filter((e) => donorIds.has(e.id));
  console.log(`  of those, appearing as donors in donations: ${candidates.length}`);
  return candidates;
}

// ---------------------------------------------------------------------------
// Single streaming pass over the BMF CSVs
// ---------------------------------------------------------------------------
async function streamBmf(files, neededEins, candidateNames) {
  // einHits:  ein -> { name, subsection }
  // nameHits: normalizedName -> { eins: Set, record: {ein, name, subsection} }
  const einHits = new Map();
  const nameHits = new Map();
  let totalRows = 0;
  const subsectionCounts = new Map();

  for (const file of files) {
    const rl = readline.createInterface({
      input: fs.createReadStream(file, { encoding: "utf-8" }),
      crlfDelay: Infinity,
    });
    let header = true;
    for await (const line of rl) {
      if (header) { header = false; continue; }
      if (!line.trim()) continue;
      // Fast path: most lines have no quotes
      const fields = line.includes('"') ? splitCsvLine(line) : line.split(",");
      const ein = normalizeEin(fields[0]);
      if (!ein) continue;
      const name = (fields[1] || "").trim();
      const subsection = (fields[8] || "").trim();
      totalRows++;
      subsectionCounts.set(subsection, (subsectionCounts.get(subsection) || 0) + 1);

      if (neededEins.has(ein)) {
        einHits.set(ein, { name, subsection });
      }
      if (candidateNames.size > 0) {
        const norm = normalizeName(name);
        if (norm && candidateNames.has(norm)) {
          if (!nameHits.has(norm)) nameHits.set(norm, { eins: new Set(), record: null });
          const hit = nameHits.get(norm);
          hit.eins.add(ein);
          if (hit.eins.size === 1) hit.record = { ein, name, subsection };
        }
      }
    }
    console.log(`  parsed ${path.basename(file)} (cumulative rows: ${totalRows})`);
  }
  return { einHits, nameHits, totalRows };
}

// ---------------------------------------------------------------------------
// Update writer (shared by both passes)
// ---------------------------------------------------------------------------
async function applyUpdate(entity, bmfRecord, taxStatus, { isNameMatch, dryRun }, stats) {
  const meta = entity.metadata || {};
  if (meta.tax_status === taxStatus && meta.tax_status_source === "irs_eo_bmf") {
    stats.skippedSame++;
    return;
  }
  if (meta.tax_status && meta.tax_status !== taxStatus) {
    stats.overwrittenDifferent++;
    if (stats.overwrittenDifferent <= 10) {
      console.log(`    note: "${entity.name}" tax_status "${meta.tax_status}" -> "${taxStatus}" (BMF is authoritative)`);
    }
  }
  const newMeta = {
    ...meta,
    tax_status: taxStatus,
    tax_status_source: "irs_eo_bmf",
    irs_bmf_name: bmfRecord.name,
    ...(isNameMatch ? { tax_status_match: "name_exact_unique" } : {}),
  };
  const update = { metadata: newMeta };
  if (isNameMatch) {
    update.external_ids = { ...(entity.external_ids || {}), ein: bmfRecord.ein };
  }
  stats.byStatus.set(taxStatus, (stats.byStatus.get(taxStatus) || 0) + 1);
  if (dryRun) {
    stats.tagged++;
    if (stats.tagged <= 15) {
      console.log(`    [DRY RUN] "${entity.name}" -> ${taxStatus}${isNameMatch ? ` (name match, EIN ${bmfRecord.ein}, BMF "${bmfRecord.name}")` : ""}`);
    }
    return;
  }
  stats.pending.push({ id: entity.id, name: entity.name, update });
}

// Execute queued updates in waves of 10 parallel requests.
async function flushUpdates(stats) {
  const waveSize = 10;
  for (let i = 0; i < stats.pending.length; i += waveSize) {
    const wave = stats.pending.slice(i, i + waveSize);
    const results = await Promise.all(wave.map((u) =>
      supabase.from("entities").update(u.update).eq("id", u.id)));
    results.forEach(({ error }, j) => {
      if (error) {
        stats.errors++;
        if (stats.errors <= 5) console.error(`    update error on ${wave[j].id} ("${wave[j].name}"): ${error.message}`);
      } else {
        stats.tagged++;
      }
    });
    if ((i + waveSize) % 500 < waveSize && i > 0) {
      console.log(`    ${stats.tagged} tagged...`);
      await sleep(50);
    }
  }
  stats.pending = [];
}

function newStats() {
  return { tagged: 0, skippedSame: 0, overwrittenDifferent: 0, noBmfMatch: 0, noSubsection: 0, ambiguous: 0, errors: 0, byStatus: new Map(), pending: [] };
}

function printStats(label, stats) {
  console.log(`\n  ${label} results:`);
  console.log(`    tagged:                 ${stats.tagged}`);
  console.log(`    skipped (already same): ${stats.skippedSame}`);
  console.log(`    overwrote different:    ${stats.overwrittenDifferent}`);
  console.log(`    no BMF match:           ${stats.noBmfMatch}`);
  console.log(`    BMF subsection 0/blank: ${stats.noSubsection}`);
  if (stats.ambiguous) console.log(`    ambiguous name (multi-EIN, rejected): ${stats.ambiguous}`);
  console.log(`    errors:                 ${stats.errors}`);
  const breakdown = [...stats.byStatus.entries()].sort((a, b) => b[1] - a[1]);
  if (breakdown.length > 0) {
    console.log(`    by status: ${breakdown.map(([k, v]) => `${k}=${v}`).join(", ")}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const { dryRun, pass, limit, scanDonorsOnly } = parseArgs();
  console.log("=== IRS EO BMF tax-status tagger ===");
  console.log(`  dry run: ${dryRun}, pass: ${pass}, limit: ${limit === Infinity ? "none" : limit}\n`);

  if (scanDonorsOnly) {
    // Build (or resume) just the distinct-donor cache, then exit. Useful in
    // environments where long runs get interrupted; the scan checkpoints
    // and resumes automatically.
    await loadDistinctDonorIds();
    console.log("Donor scan complete (or checkpointed). Exiting (--scan-donors-only).");
    return;
  }

  // -------------------------------------------------------------------
  // Step 1 — load QPQ-side inputs (so the BMF stream knows what to keep)
  // -------------------------------------------------------------------
  console.log("Step 1 — loading QPQ entities...");
  let passAEntities = [];
  let passBCandidates = [];

  if (pass === "a" || pass === "both") {
    passAEntities = await loadEntitiesWithEin();
    console.log(`  entities with an EIN (Pass A input): ${passAEntities.length}`);
    if (passAEntities.length > limit) passAEntities = passAEntities.slice(0, limit);
  }
  if (pass === "b" || pass === "both") {
    passBCandidates = await loadPassBCandidates();
    if (passBCandidates.length > limit) passBCandidates = passBCandidates.slice(0, limit);
  }

  const neededEins = new Set();
  for (const e of passAEntities) {
    const ein = normalizeEin((e.external_ids || {}).ein || (e.metadata || {}).ein);
    if (ein) neededEins.add(ein);
  }
  // candidateNames: normalizedName -> [entities] (collisions among our own
  // entities are fine; each gets the same unique BMF record if one exists)
  const candidateNames = new Map();
  let unnormalizable = 0;
  for (const e of passBCandidates) {
    const norm = normalizeName(e.name);
    if (!norm) { unnormalizable++; continue; }
    if (!candidateNames.has(norm)) candidateNames.set(norm, []);
    candidateNames.get(norm).push(e);
  }
  if (pass !== "a") {
    console.log(`  Pass B candidate names (normalized): ${candidateNames.size} (${unnormalizable} skipped as too short/empty)`);
  }

  // -------------------------------------------------------------------
  // Step 2 — download + stream the BMF
  // -------------------------------------------------------------------
  console.log("\nStep 2 — IRS EO BMF files...");
  const files = await ensureBmfFiles();
  console.log("  streaming BMF rows (this parses ~1.9M rows)...");
  const { einHits, nameHits, totalRows } = await streamBmf(
    files, neededEins, new Set(candidateNames.keys()));
  console.log(`  BMF rows parsed: ${totalRows}`);
  console.log(`  EIN hits (Pass A): ${einHits.size} of ${neededEins.size} needed`);
  console.log(`  name hits (Pass B, pre-uniqueness): ${nameHits.size} of ${candidateNames.size} candidate names`);

  // -------------------------------------------------------------------
  // Pass A — EIN match
  // -------------------------------------------------------------------
  const statsA = newStats();
  if (pass === "a" || pass === "both") {
    console.log(`\nPass A — EIN match (${passAEntities.length} entities)...`);
    for (const e of passAEntities) {
      const ein = normalizeEin((e.external_ids || {}).ein || (e.metadata || {}).ein);
      if (!ein) { statsA.noBmfMatch++; continue; }
      const rec = einHits.get(ein);
      if (!rec) { statsA.noBmfMatch++; continue; }
      const taxStatus = taxStatusFromSubsection(rec.subsection);
      if (!taxStatus) { statsA.noSubsection++; continue; }
      await applyUpdate(e, { ...rec, ein }, taxStatus, { isNameMatch: false, dryRun }, statsA);
    }
    await flushUpdates(statsA);
    printStats("Pass A (EIN match)", statsA);
  }

  // -------------------------------------------------------------------
  // Pass B — exact normalized-name match, unique in BMF only
  // -------------------------------------------------------------------
  const statsB = newStats();
  if (pass === "b" || pass === "both") {
    console.log(`\nPass B — unique exact-name match (${passBCandidates.length} candidate entities)...`);
    for (const [norm, entities] of candidateNames) {
      const hit = nameHits.get(norm);
      if (!hit) { statsB.noBmfMatch += entities.length; continue; }
      if (hit.eins.size !== 1) { statsB.ambiguous += entities.length; continue; }
      const taxStatus = taxStatusFromSubsection(hit.record.subsection);
      if (!taxStatus) { statsB.noSubsection += entities.length; continue; }
      for (const e of entities) {
        await applyUpdate(e, hit.record, taxStatus, { isNameMatch: true, dryRun }, statsB);
      }
    }
    await flushUpdates(statsB);
    printStats("Pass B (name match)", statsB);
  }

  // -------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------
  console.log("\n=== Summary ===");
  if (pass !== "b") console.log(`  Pass A tagged: ${statsA.tagged} (skipped same: ${statsA.skippedSame}, no BMF match: ${statsA.noBmfMatch})`);
  if (pass !== "a") console.log(`  Pass B tagged: ${statsB.tagged} (ambiguous rejected: ${statsB.ambiguous}, no BMF match: ${statsB.noBmfMatch})`);
  const combined = new Map();
  for (const s of [statsA, statsB]) {
    for (const [k, v] of s.byStatus) combined.set(k, (combined.get(k) || 0) + v);
  }
  const line = [...combined.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(", ");
  if (line) console.log(`  Combined by status: ${line}`);
  if (dryRun) console.log("  [DRY RUN] No writes were performed.");
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
