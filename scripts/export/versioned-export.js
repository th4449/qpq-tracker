#!/usr/bin/env node

// scripts/export/versioned-export.js
//
// Writes a versioned export of the tracker's money records: every row of
// `donations` with the identifier of the filing it came from and whether it
// counts toward totals (and if not, which rule excludes it), the archived rows
// (`donations_superseded`), the entity records, the entity merges, the FEC
// committee id corrections, the repeated-rows log, a RULES.md that states the
// include, exclude and merge rules with this version's counts, and a
// MANIFEST.json with row counts and SHA-256 checksums.
//
// The status of a row is computed here with the same tests as the database
// function qpq_donation_countable(metadata, side). The manifest carries the
// counts so they can be checked against the database.
//
// Usage:
//   node scripts/export/versioned-export.js --out <dir> --version v1
//   node scripts/export/versioned-export.js --out <dir> --version v1 --concurrency 6
//
// Read-only: it changes nothing in the database.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const { execSync } = require("child_process");
const { supabase, sleep } = require("../ingest/_lib");
const { renderRules } = require("./rules");

const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(argVal("--out", "export-out"));
const VERSION = argVal("--version", "v1");
const CONCURRENCY = parseInt(argVal("--concurrency", "6"), 10);
const PAGE = 1000;
const HEX = "0123456789abcdef".split("");

fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const csvCell = (v) => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(",") + "\n";

function gzWriter(file, header) {
  const gz = zlib.createGzip({ level: 6 });
  const ws = fs.createWriteStream(path.join(OUT, file));
  gz.pipe(ws);
  let rows = 0;
  gz.write(csvLine(header));
  return {
    file,
    write(cells) { rows++; if (!gz.write(csvLine(cells))) return new Promise((r) => gz.once("drain", r)); },
    close() { return new Promise((resolve) => { ws.on("finish", () => resolve(rows)); gz.end(); }); },
  };
}

function plainWriter(file, header) {
  const ws = fs.createWriteStream(path.join(OUT, file));
  let rows = 0;
  ws.write(csvLine(header));
  return {
    file,
    write(cells) { rows++; ws.write(csvLine(cells)); },
    close() { return new Promise((resolve) => { ws.on("finish", () => resolve(rows)); ws.end(); }); },
  };
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(path.join(OUT, file))).digest("hex");

async function withRetry(label, fn) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await fn();
    if (!error) return data;
    if (attempt >= 6) throw new Error(`${label}: ${error.message}`);
    await sleep(1500 * attempt);
  }
}

// Keyset pages over one id range (ids starting with one hex digit).
async function* pages(table, select, hexDigit, idCol = "id") {
  const lo = `${hexDigit}0000000-0000-0000-0000-000000000000`;
  const hi = `${hexDigit}fffffff-ffff-ffff-ffff-ffffffffffff`;
  let last = null;
  for (;;) {
    const rows = await withRetry(`${table} ${hexDigit}`, () => {
      let q = supabase.from(table).select(select).lte(idCol, hi).order(idCol).limit(PAGE);
      q = last ? q.gt(idCol, last) : q.gte(idCol, lo);
      return q;
    });
    if (!rows.length) return;
    yield rows;
    last = rows[rows.length - 1][idCol];
    if (rows.length < PAGE) return;
  }
}

async function pool(items, n, worker) {
  const queue = items.slice();
  await Promise.all(Array.from({ length: n }, async () => {
    for (;;) { const it = queue.shift(); if (it === undefined) return; await worker(it); }
  }));
}

// ---------------------------------------------------------------------------
// Which metadata keys the export reads
// ---------------------------------------------------------------------------
const FLAG_KEYS = [
  "source", "type", "quarantined", "quarantine_reason", "quarantined_reason", "quarantine_migration", "quarantined_in",
  "quarantined_by", "is_conduit_memo", "memo_flag_reason", "memo_flag_migration", "self_transfer", "superseded_filing",
  "unverified_name_match", "unverified_recipient_match", "duplicate_of", "corrected_in", "donor_repointed_from",
  "recipient_repointed_from",
];
const FEC_KEYS = [
  "fec_sub_id", "fec_transaction_id", "fec_image_number", "fec_file_number", "fec_committee_id",
  "fec_recipient_committee_id", "schedule", "fec_line_number", "fec_memo_code", "fec_entity_type",
];
// The filing or report id, and the row key, of each non-FEC source system.
const SOURCE_FILING_KEY = {
  ca_calaccess: "ca_calaccess_filing_id", cal_access: "cal_access_filing_id", ga_gtcfc: "ga_gtcfc_report_id",
  il_isbe: "il_isbe_filed_doc_id", in_ied: "in_ied_file_number", la_ethics: "la_ethics_report_number",
  mi_mitn: "mi_mitn_doc_seq_no", nc_sbe: "nc_sbe_document_id", pa_dos: "pa_dos_report_id", tn_tref: "tn_tref_report_id",
  tx_tec: "tec_report_id", wi_cfis: "wi_cfis_report_id", irs_8872: "irs_report_id", irs_form_990: "irs_object_id",
  fec_form_13: "fec_file_number", fec_schedule_e_api: "fec_file_number",
};
const SOURCE_ROW_KEY = {
  az_sos: "az_sos_row_key", ca_calaccess: "ca_calaccess_row_key", cal_access: "cal_access_tran_id",
  ga_gtcfc: "ga_gtcfc_row_key", il_isbe: "il_isbe_row_key", in_ied: "in_ied_row_key", la_ethics: "la_ethics_row_key",
  mi_mitn: "mi_mitn_row_key", mn_cfb: "mn_cfb_row_key", nc_sbe: "nc_sbe_row_key", oh_sos: "oh_sos_row_key",
  or_orestar: "or_orestar_row_key", pa_dos: "pa_dos_row_key", tn_tref: "tn_tref_row_key", tx_tec: "tec_contribution_id",
  vpap: "vpap_row_key", wi_cfis: "wi_cfis_transaction_id", irs_8872: "irs_sched_id",
};
const META_KEYS = [...new Set([...FLAG_KEYS, ...FEC_KEYS, ...Object.values(SOURCE_FILING_KEY), ...Object.values(SOURCE_ROW_KEY)])];
const META_SELECT = META_KEYS.map((k, i) => `m${i}:metadata->>${k}`).join(",");
const readMeta = (row) => { const m = {}; META_KEYS.forEach((k, i) => { m[k] = row[`m${i}`]; }); return m; };

// Whose filing a row was read from. A stored fec_committee_id is the filing
// committee. Otherwise the loader tells us: payer-side loaders read the
// giver's filing, recipient-side loaders read the recipient's.
const GIVER_FILED = new Set(["fec_pac_outflows", "fec_schedule_e_api", "fec_dark_money_f5", "fec_dark_money_f9", "fec_bulk_pas2"]);
const RECIPIENT_FILED = new Set(["fec_pac_inflows", "fec_individual_donors", "fec_employer_giving", "fec_form_13", "conduit_reingest"]);

const NOT_POLITICAL = new Set(["enforcement_fine", "federal_subsidy", "post_office_investment"]);

// The same tests as qpq_donation_countable(metadata, side), in its order.
function classify(m) {
  const rules = [];
  let given = true, received = true;
  if (m.is_conduit_memo === "true") { rules.push("memo_or_conduit_line"); given = received = false; }
  if (m.self_transfer === "true") { rules.push("self_transfer"); given = received = false; }
  if (m.quarantined === "true") { rules.push("quarantined"); given = received = false; }
  if (m.superseded_filing) { rules.push("superseded_filing"); given = received = false; }
  if (NOT_POLITICAL.has(m.type || "")) { rules.push("not_a_political_payment"); given = received = false; }
  if (m.unverified_name_match === "true") { rules.push("giver_matched_by_name_only"); given = false; }
  if (m.unverified_recipient_match === "true") { rules.push("recipient_matched_by_name_only"); received = false; }
  const status = given && received ? "counted" : !given && !received ? "excluded" : "counted_on_one_side";
  let reason = "", ref = "";
  if (m.quarantined === "true") {
    reason = m.quarantine_reason || m.quarantined_reason || "";
    ref = m.quarantine_migration || m.quarantined_in || m.quarantined_by || "";
  } else if (m.is_conduit_memo === "true") {
    reason = m.memo_flag_reason || "FEC memo annotation naming the conduit a gift was routed through, or a memo line of a transfer. Not a second gift.";
    ref = m.memo_flag_migration || "134 and the loader rule";
  } else if (m.self_transfer === "true") { reason = "A payer's transfer into its own committee."; ref = "210"; }
  else if (m.superseded_filing) { reason = "Replaced by an amended filing."; ref = String(m.superseded_filing); }
  else if (NOT_POLITICAL.has(m.type || "")) { reason = "Not a political payment."; ref = "counting rule"; }
  else if (m.unverified_name_match === "true") { reason = "The giver was matched by name alone and is not verified. Counted for the recipient only."; ref = "144"; }
  else if (m.unverified_recipient_match === "true") { reason = "The recipient was matched by name alone and is not verified. Counted for the giver only."; ref = "150"; }
  return { status, given, received, rules, reason, ref };
}

const DONATION_HEADER = [
  "record_id", "status", "counts_as_given", "counts_as_received", "exclusion_rules", "exclusion_reason", "rule_reference",
  "duplicate_of", "giver_id", "giver_fec_committee_id", "recipient_id", "recipient_fec_committee_id",
  "recipient_fec_candidate_id", "amount", "date", "cycle", "type", "source", "fec_line_id", "fec_transaction_id",
  "fec_image_number", "fec_file_number", "filing_committee_id", "filing_committee_basis", "fec_schedule", "fec_line_number",
  "fec_memo_code", "fec_entity_type", "source_filing_id", "source_record_key", "source_url", "corrected_in",
  "giver_repointed_from", "recipient_repointed_from",
];

function donationCells(row, m, ent, extra = []) {
  const c = classify(m);
  const g = ent.get(row.donor_id) || {}, r = ent.get(row.recipient_id) || {};
  const src = m.source || "";
  let filer = m.fec_committee_id || "", basis = filer ? "stored on the row" : "";
  if (!filer && GIVER_FILED.has(src)) { filer = g.fec || ""; basis = filer ? "giver's filing" : ""; }
  if (!filer && RECIPIENT_FILED.has(src)) { filer = r.fec || ""; basis = filer ? "recipient's filing" : ""; }
  const sFiling = SOURCE_FILING_KEY[src] ? m[SOURCE_FILING_KEY[src]] : "";
  const sKey = SOURCE_ROW_KEY[src] ? m[SOURCE_ROW_KEY[src]] : "";
  return {
    c, src,
    cells: [
      row.id, ...extra, c.status, c.given, c.received, c.rules.join(";"), c.reason, c.ref, m.duplicate_of,
      row.donor_id, g.fec, row.recipient_id, r.fec, r.cand, row.amount, row.date, row.cycle, row.type, src,
      m.fec_sub_id, m.fec_transaction_id, m.fec_image_number, m.fec_file_number, filer, basis, m.schedule,
      m.fec_line_number, m.fec_memo_code, m.fec_entity_type, sFiling, sKey, row.source_url, m.corrected_in,
      m.donor_repointed_from, m.recipient_repointed_from,
    ],
  };
}

const bump = (map, key, amount) => {
  const e = map.get(key) || { rows: 0, amount: 0 };
  e.rows++; e.amount += Number(amount || 0); map.set(key, e);
};
const dump = (map) => [...map.entries()].map(([k, v]) => ({ key: k, rows: v.rows, amount: Math.round(v.amount * 100) / 100 }))
  .sort((a, b) => b.rows - a.rows);

// ---------------------------------------------------------------------------
(async () => {
  const started = new Date();
  const files = [];
  const done = async (w) => { const rows = await w.close(); files.push({ file: w.file, rows }); console.log(`  ${w.file}: ${rows} rows`); };

  // 1. Entities, and the merges recorded on them.
  console.log("entities");
  const ent = new Map();
  const entW = gzWriter("entities.csv.gz", ["entity_id", "name", "type", "fec_committee_id", "fec_candidate_id", "bioguide_id", "records_merged_into_this"]);
  const mergeW = plainWriter("entity_merges.csv", ["merged_record_id", "merged_record_name", "kept_record_id", "kept_record_name", "kept_fec_committee_id", "reason", "reference", "merged_at", "recorded_in"]);
  const mergeRefs = new Map();
  const entSelect = "id,name,type,fec:external_ids->>fec_committee_id,cand:external_ids->>fec_candidate_id,bio:external_ids->>bioguide,bio2:external_ids->>bioguide_id,merged:metadata->merged_from";
  const seenMerged = new Set();
  // Shards are read side by side and written in id order, so the same data
  // always gives the same file.
  const entShards = new Map();
  await pool(HEX, CONCURRENCY, async (h) => {
    const list = [];
    for await (const rows of pages("entities", entSelect, h)) list.push(...rows);
    entShards.set(h, list);
  });
  for (const h of HEX) {
    for (const e of entShards.get(h) || []) {
      ent.set(e.id, { fec: e.fec || "", cand: e.cand || "", name: e.name });
      const merged = Array.isArray(e.merged) ? e.merged : [];
      await entW.write([e.id, e.name, e.type, e.fec, e.cand, e.bio || e.bio2, merged.length || ""]);
      for (const mg of merged) {
        if (!mg || typeof mg !== "object") continue;
        const ref = mg.migration ? String(mg.migration) : (String(mg.reason || "").match(/migration (\d+[a-z]?)/i) || [])[1] || "";
        mergeW.write([mg.id, mg.name, e.id, e.name, e.fec, mg.reason, ref, mg.merged_at, "kept record"]);
        if (mg.id) seenMerged.add(mg.id);
        bump(mergeRefs, ref || "(no reference)", 0);
      }
    }
    entShards.delete(h);
  }
  await done(entW);
  // Redirects: merges recorded only in entity_redirects are added.
  let redirects = 0, last = null;
  for (;;) {
    const rows = await withRetry("entity_redirects", () => {
      let q = supabase.from("entity_redirects").select("old_id,new_id,old_name,reason,created_at").order("old_id").limit(PAGE);
      if (last) q = q.gt("old_id", last);
      return q;
    });
    for (const r of rows) {
      redirects++;
      if (seenMerged.has(r.old_id)) continue;
      const k = ent.get(r.new_id) || {};
      const ref = (String(r.reason || "").match(/migration (\d+[a-z]?)/i) || [])[1] || "";
      mergeW.write([r.old_id, r.old_name, r.new_id, k.name, k.fec, r.reason, ref, r.created_at, "redirect"]);
      bump(mergeRefs, ref || "(no reference)", 0);
    }
    if (rows.length < PAGE) break;
    last = rows[rows.length - 1].old_id;
  }
  await done(mergeW);

  // 2. Live records, one file per first character of the record id.
  console.log("donations");
  const byStatus = new Map(), byRule = new Map(), bySource = new Map(), byQuarantineRef = new Map();
  let noFilingId = 0, withLineId = 0;
  const donSelect = `id,donor_id,recipient_id,amount,date,cycle,type,source_url,${META_SELECT}`;
  await pool(HEX, CONCURRENCY, async (h) => {
    const w = gzWriter(`donations-${h}.csv.gz`, DONATION_HEADER);
    for await (const rows of pages("donations", donSelect, h)) {
      for (const row of rows) {
        const m = readMeta(row);
        const { c, src, cells } = donationCells(row, m, ent);
        await w.write(cells);
        bump(byStatus, c.status, row.amount);
        for (const r of c.rules) bump(byRule, r, row.amount);
        const s = bySource.get(src || "(none)") || { rows: 0, amount: 0, with_fec_line_id: 0, with_any_filing_id: 0 };
        s.rows++; s.amount += Number(row.amount || 0);
        const anyId = m.fec_sub_id || m.fec_transaction_id || m.fec_image_number || m.fec_file_number || cells[28] || cells[29];
        if (m.fec_sub_id) { s.with_fec_line_id++; withLineId++; }
        if (anyId) s.with_any_filing_id++; else noFilingId++;
        bySource.set(src || "(none)", s);
        if (m.quarantined === "true") bump(byQuarantineRef, c.ref || "(no reference)", row.amount);
      }
    }
    await done(w);
  });

  // 3. Archived records.
  console.log("archived records");
  const archHeader = [DONATION_HEADER[0], "archived_at", "archive_reason", ...DONATION_HEADER.slice(1)];
  const archW = gzWriter("archived-records.csv.gz", archHeader);
  const byArchiveRef = new Map();
  const archSelect = `id,donor_id,recipient_id,amount,date,cycle,type,source_url,superseded_at,superseded_reason,${META_SELECT}`;
  const archShards = new Map();
  await pool(HEX, CONCURRENCY, async (h) => {
    const list = [];
    for await (const rows of pages("donations_superseded", archSelect, h)) list.push(...rows);
    archShards.set(h, list);
  });
  for (const h of HEX) {
    for (const row of archShards.get(h) || []) {
      const m = readMeta(row);
      const { cells } = donationCells(row, m, ent, [row.superseded_at, row.superseded_reason]);
      cells[3] = "archived"; cells[4] = false; cells[5] = false;
      await archW.write(cells);
      const reason = String(row.superseded_reason || "");
      const mig = (reason.match(/^migration (\d+[a-z]?)/i) || [])[1];
      const ref = mig ? `migration ${mig}` : reason.split(/[:(]/)[0].trim().slice(0, 60) || "(no reason)";
      const e = byArchiveRef.get(ref) || { rows: 0, amount: 0, example: reason.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>").slice(0, 220) };
      e.rows++; e.amount += Number(row.amount || 0); byArchiveRef.set(ref, e);
    }
    archShards.delete(h);
  }
  await done(archW);

  // 4. The small logs.
  console.log("logs");
  const corrW = plainWriter("fec_id_corrections.csv", ["id", "reference", "record_id", "record_name", "earlier_fec_id", "current_fec_id", "kept_record_id", "action", "detail", "created_at"]);
  for (const r of await withRetry("qpq_fec_id_corrections", () => supabase.from("qpq_fec_id_corrections").select("*").order("id").limit(5000))) {
    corrW.write([r.id, r.tag, r.duplicate_id, r.duplicate_name, r.earlier_fec_id, r.current_fec_id, r.target_id, r.action, r.detail, r.created_at]);
  }
  await done(corrW);
  const repW = plainWriter("repeated_rows_log.csv", ["record_id", "kind", "kept_record_id", "amount", "giver_id", "recipient_id", "reference", "created_at"]);
  last = null;
  for (;;) {
    const rows = await withRetry("qpq_repeated_rows_log", () => {
      let q = supabase.from("qpq_repeated_rows_log").select("*").order("donation_id").limit(PAGE);
      if (last) q = q.gt("donation_id", last);
      return q;
    });
    for (const r of rows) repW.write([r.donation_id, r.kind, r.duplicate_of, r.amount, r.donor_id, r.recipient_id, r.tag, r.created_at]);
    if (rows.length < PAGE) break;
    last = rows[rows.length - 1].donation_id;
  }
  await done(repW);

  // 5. Rules and manifest.
  const finished = new Date();
  let commit = "";
  try { commit = execSync("git rev-parse HEAD", { cwd: path.resolve(__dirname, "..", "..") }).toString().trim(); } catch (_) { /* not a checkout */ }
  const migrations = fs.readdirSync(path.resolve(__dirname, "..", "..", "supabase", "migrations")).filter((f) => /^\d+.*\.sql$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  const counts = {
    version: VERSION,
    snapshot_started_utc: started.toISOString(),
    snapshot_finished_utc: finished.toISOString(),
    code_commit: commit,
    latest_migration_file: migrations[migrations.length - 1],
    live_records: files.filter((f) => f.file.startsWith("donations-")).reduce((s, f) => s + f.rows, 0),
    archived_records: (files.find((f) => f.file === "archived-records.csv.gz") || {}).rows || 0,
    entities: (files.find((f) => f.file === "entities.csv.gz") || {}).rows || 0,
    entity_merges: (files.find((f) => f.file === "entity_merges.csv") || {}).rows || 0,
    entity_redirects: redirects,
    by_status: dump(byStatus),
    by_exclusion_rule: dump(byRule),
    quarantined_by_reference: dump(byQuarantineRef),
    archived_by_reference: [...byArchiveRef.entries()].map(([k, v]) => ({ key: k, rows: v.rows, amount: Math.round(v.amount * 100) / 100, example: v.example })).sort((a, b) => b.rows - a.rows),
    merges_by_reference: dump(mergeRefs),
    by_source: [...bySource.entries()].map(([k, v]) => ({ key: k, rows: v.rows, amount: Math.round(v.amount * 100) / 100, with_fec_line_id: v.with_fec_line_id, with_any_filing_id: v.with_any_filing_id })).sort((a, b) => b.rows - a.rows),
    records_with_fec_line_id: withLineId,
    records_with_no_filing_id: noFilingId,
  };
  fs.writeFileSync(path.join(OUT, "RULES.md"), renderRules(counts, files));
  files.push({ file: "RULES.md", rows: null });
  const manifest = {
    name: "QPQ Tracker data export",
    ...counts,
    files: files.sort((a, b) => a.file.localeCompare(b.file)).map((f) => ({ file: f.file, rows: f.rows, bytes: fs.statSync(path.join(OUT, f.file)).size, sha256: sha256(f.file) })),
  };
  fs.writeFileSync(path.join(OUT, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`done: ${counts.live_records} live records, ${counts.archived_records} archived, ${counts.entity_merges} merges`);
  console.log(JSON.stringify(counts.by_status));
})().catch((e) => { console.error("Fatal:", e.message); process.exit(1); });
