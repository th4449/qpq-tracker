// scripts/ingest/ga-gtcfc-whole-state.js
//
// Georgia whole-state pass for the data center study (DC-7 GA in
// docs/reports/WORK-PLAN.md). ga-gtcfc-contributions.js loads the study
// filers (PSC commissioners and candidates, Gov. Kemp and his leadership
// committee, the HB 1192 sponsors and chairs) and the four payer PACs' own
// expenditure reports. This pass adds every OTHER Georgia filer's itemized
// receipts from the same payer set (PAYERS by contributor name, EMPLOYER_RULES
// by the contributor's employer), so a legislator or local candidate who took
// Georgia Power, Southern Company, Troutman, Gas South or data-center money
// shows up even though they are not a study filer.
//
// INPUTS (read 2026-10-20; no login, no bot challenge):
//   1. PeachFile bulk contribution CSVs, every filer, filing years 2025 and
//      2026 (2023 and 2024 return a header only):
//        POST https://api-peachfile.ethics.ga.gov/api/ExportPublicData/GetExportPublicDownloadData
//        {"transactionTypeCode":"TCON","type":"CSV","filingYear":"2026","openInNewTab":false}
//      The file is Windows-1252 text. Its Filing Entity ID and Transaction Id
//      are the API's filerEntityId and transactionId, so a bulk row and an API
//      row of the same gift share the row key peachfile:<transactionId>.
//      The export leaves the contributor's employer and occupation blank (the
//      "Contributor/Person Responsible for Loan Employer" column is filled for
//      515 of 386,799 rows in filing year 2026, all loan guarantors), so the
//      EMPLOYER_RULES side cannot be applied statewide: this pass covers the
//      payer ORGANIZATIONS only, in both systems. Employees giving in their own
//      name are covered for the study filers alone, through the API rows
//      ga-gtcfc-contributions.js reads.
//   2. EFile (2022-2025) has no working bulk export (the site's own
//      ExportPublicData button returns HTTP 406 for every year, checked
//      2026-10-14 and 2026-10-20), so EFile is read through the transaction
//      search with sourceName set to each PAYER_SOURCE_SEARCHES term and no
//      filer filter. sourceName matches the contributor's name only, so this
//      input too reaches the payer organizations, not their employees.
//
// EXCLUSIONS
//   - study filers (both systems): ga-gtcfc-contributions.js already loads them;
//   - rows from the four payer PACs whose own expenditure reports are loaded
//     (Georgia Power PAC, Troutman Georgia PAC, Georgia Digital Infrastructure
//     PAC, Regulators Roundtable PAC): the payer side is canonical for them;
//   - money INTO a payer-set committee (employees funding the Georgia Power
//     PAC, Troutman funding its own PAC, Switch funding the Georgia Digital
//     Infrastructure PAC): that is the payer raising money, not giving it;
//     counted and reported, not stored;
//   - unitemized lumps, anonymous gifts, returns, loans and interest; the
//     candidate's own money and a spouse's or dependent child's;
//   - an EFile row whose report was migrated into PeachFile (same date, amount
//     and contributor at a filer of the same name): the PeachFile copy wins,
//     as in the study-filer load;
//   - any row key, or EFile twin transaction id, already in the database.
//
// WRITES donations rows like the study-filer load (metadata.source
// 'ga_gtcfc', methodology_label "... reported by recipient"), plus
// ga_gtcfc_scope 'whole_state' and ga_gtcfc_input 'peachfile_bulk_csv' or
// 'efile_api_source_search'. Recipients are the filing committees, keyed
// ga_gtcfc_filer:<slug of the filer name> as the payer-side rows key them;
// they are not linked to legislator rows (that needs a filer-to-member record,
// not a name match).
//
// Usage:
//   node scripts/ingest/ga-gtcfc-whole-state.js --bulk-dir <dir with tcon_2025.csv, tcon_2026.csv> --dry-run
//   node scripts/ingest/ga-gtcfc-whole-state.js --bulk-dir <dir>
//   node scripts/ingest/ga-gtcfc-whole-state.js --bulk-dir <dir> --check-only   (bulk totals for the EPI windows)

const fs = require("fs");
const path = require("path");
const { supabase, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");
const L = require("./ga-gtcfc-contributions");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const CHECK_ONLY = argv.includes("--check-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const BULK_DIR = argVal("--bulk-dir", null);
const DATE_FROM = argVal("--date-from", "2023-01-01");
const BULK_YEARS = ["2025", "2026"];
const INGESTED_AT = new Date().toISOString();
const BULK_ENDPOINT = "POST https://api-peachfile.ethics.ga.gov/api/ExportPublicData/GetExportPublicDownloadData";

const PAYER_SIDE_CANONICAL = new Set(L.PAYER_EXPENDITURE_SEARCHES.map((p) => p.payer));
// A filer that is itself part of the payer set: money it receives is the payer raising money.
const PAYER_COMMITTEE_RE = /georgia power|southern company|troutman|digital infrastructure|regulators roundtable|gas south|utility contractors|data center coalition|atlanta gas light/i;

// ---------------------------------------------------------------------------
// Bulk CSV
// ---------------------------------------------------------------------------
function parseCsv(text) {
  const rows = []; let row = []; let field = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.replace(/^﻿/, "").trim());
  return rows.slice(1).filter((r) => r.length >= header.length - 1 && r.some((x) => x)).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] || "").trim()])));
}
const money = (s) => Number(String(s || "").replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
const unExcel = (s) => String(s || "").replace(/^="?|"$/g, "");
function bulkRecord(r, filingYear) {
  const last = r["Contributor Last Name"], first = r["Contributor First Name"], middle = r["Contributor Middle Name"];
  const ctype = r["Contributor Type"] || "";
  const individual = /^(individual|self|spouse|lobbyist)/i.test(ctype);
  return {
    sys: "peachfile", kind: "con", guid: null, transactionId: Number(r["Transaction Id"]), filerEntityId: Number(r["Filing Entity ID"]),
    filerName: (r["Filing Entity Name"] || r["Campaign Committee Name"] || "").trim(), committeeName: r["Campaign Committee Name"] || null,
    registrationType: r["Registration Type"] || null, candidate: null,
    source: individual ? [last, [first, middle].filter(Boolean).join(" ")].filter(Boolean).join(", ") : (last || "").trim(),
    payeeFirst: individual ? first : "", payeeMiddle: individual ? middle : "", payeeLast: individual ? last : "",
    isIndividual: individual, sourceType: ctype || null, subType: r["Transaction Sub Type"] || "", transactionType: r["Transaction Type"] || "", category: null,
    date: L.isoDate(r["Transaction Date"]), amount: money(r["Transaction Amount"]),
    employer: (r["Contributor/Person Responsible for Loan Employer"] || "").trim(), occupation: (r["Contributor/Person Responsible for Loan Occupation"] || "").trim(),
    city: r["Contributor Address City"] || null, state: r["Contributor Address State"] || null, zip: unExcel(r["Contributor Address Zip Code"]) || null,
    regulated: r["Regulated Entity"] ? r["Regulated Entity"].toUpperCase() : null, regulatedName: r["Regulated Entity Name"] || null,
    report: r["Disclosure Report Name"] || null, reportFiledDate: L.isoDate(r["Report Filed Date"]), timedReport: r["Timed Report Name"] || null,
    amended: r["Amended"] || null, election: r["Election Type"] || null, electionYear: r["Election Year"] || null, description: r["Transaction Description"] || null,
    input: "peachfile_bulk_csv", bulkFilingYear: filingYear,
  };
}
function readBulk() {
  if (!BULK_DIR) throw new Error("--bulk-dir is required");
  const out = [];
  for (const y of BULK_YEARS) {
    const file = path.join(BULK_DIR, `tcon_${y}.csv`);
    const text = fs.readFileSync(file).toString("latin1"); // Windows-1252; the payer names and employers are ASCII
    const rows = parseCsv(text).map((r) => bulkRecord(r, y));
    console.log(`bulk ${y}: ${rows.length} rows`);
    for (const r of rows) out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------------------
// EFile source-name searches
// ---------------------------------------------------------------------------
async function readEfile() {
  const byId = new Map();
  for (const s of L.PAYER_SOURCE_SEARCHES.concat(["Atlanta Gas Light", "Quality Technology", "Alphabet"])) {
    const items = await L.pullAll("efile", "con", "", s);
    for (const i of items) { const rec = L.shape("efile", i, "con"); rec.input = "efile_api_source_search"; rec.search = s; byId.set(rec.transactionId, rec); }
    console.log(`efile sourceName "${s}": ${items.length} rows`);
  }
  return Array.from(byId.values());
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------
function classify(rec, counts) {
  const bump = (k) => { counts[k] = (counts[k] || 0) + 1; return null; };
  if (!rec.date || rec.date < DATE_FROM) return bump("skip_before_date_from");
  if (!Number.isFinite(rec.amount) || rec.amount <= 0) return bump("skip_nonpositive");
  if (rec.transactionType && !/contribution/i.test(rec.transactionType)) return bump("skip_not_contribution");
  if (/unitemized|non-itemized|anonymous/i.test(rec.subType)) return bump("skip_unitemized");
  if (/return|refund/i.test(rec.subType) || /loan|interest/i.test(rec.subType)) return bump("skip_returns_loans");
  if (/^(self|spouse)/i.test(rec.sourceType || "")) return bump("skip_self_or_family");
  // A vendor's credit filed as a contribution ("Facebook advertising Billing Credit", "Amazon Marketplace Credit",
  // EFile rows from "Amazon Marketplace" of $15.51-$32.31) is a refund on a purchase, not a gift.
  if (/(billing|marketplace|account|advertising|ad) credit|refund|reimburse/i.test(rec.description || "") || /amazon marketplace|marketplace credit/i.test(rec.source)) return bump("skip_vendor_credit");
  if (!rec.source && !rec.payeeLast && !rec.payeeFirst) return bump("skip_nameless");
  if (L.FILER_BY_ID.has(`${rec.sys}:${rec.filerEntityId}`)) return bump("skip_study_filer");
  const attr = L.attributeSource(rec);
  if (attr.kind === "other_org" || attr.kind === "unmatched") return bump("skip_not_payer");
  if (attr.payer && PAYER_SIDE_CANONICAL.has(attr.payer.key)) return bump(`skip_payer_side_canonical:${attr.payer.key}`);
  if (PAYER_COMMITTEE_RE.test(rec.filerName)) { counts.into_payer_committee = (counts.into_payer_committee || 0) + 1; counts.into_payer_committee_amount = (counts.into_payer_committee_amount || 0) + rec.amount; return null; }
  return attr;
}
// An EFile row whose report also sits in PeachFile: same date and amount, the
// same contributor, at a filer whose name shares a surname-length token.
function dropMigratedTwins(efileRows, pfRows) {
  const byDateAmt = new Map();
  for (const r of pfRows) { const k = `${r.date}|${r.amount}`; if (!byDateAmt.has(k)) byDateAmt.set(k, []); byDateAmt.get(k).push(r); }
  const kept = []; let dropped = 0;
  const tokens = (s) => new Set(L.normName(s).split(" ").filter((t) => t.length >= 4 && !/^(for|the|inc|llc|committee|friends|georgia|campaign|elect)$/.test(t)));
  for (const r of efileRows) {
    const ft = tokens(r.filerName);
    const twin = (byDateAmt.get(`${r.date}|${r.amount}`) || []).find((p) => !p.efileTransactionId
      && (L.normName(p.source) === L.normName(r.source) || [...tokens(p.source)].some((t) => tokens(r.source).has(t)))
      && [...tokens(p.filerName)].some((t) => ft.has(t)));
    if (twin) { twin.efileTransactionId = r.transactionId; twin.efileReport = r.report; dropped++; continue; }
    kept.push(r);
  }
  return { kept, dropped };
}

async function loadExistingKeys() {
  const keys = new Set(); const efileTwins = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await L.withRetry("loadExistingKeys", () => supabase.from("donations").select("k:metadata->>ga_gtcfc_row_key, t:metadata->>ga_gtcfc_efile_twin_transaction_id").filter("metadata->>source", "eq", "ga_gtcfc").range(from, from + 999));
    if (error) throw error;
    for (const d of data || []) { keys.add(String(d.k)); if (d.t) efileTwins.add(`efile:${d.t}`); }
    if (!data || data.length < 1000) break;
  }
  return { keys, efileTwins };
}

// ---------------------------------------------------------------------------
// EPI windows from the bulk file alone (an independent check on the study-filer load)
// ---------------------------------------------------------------------------
function bulkCheck(bulk) {
  console.log("\n=== EPI windows from the PeachFile bulk file alone ===");
  for (const e of L.EPI) {
    if (e.filedBy) continue; // the 2025 EPI figures use an EFile filing cutoff; bulk is PeachFile only
    const f = L.STUDY_FILERS.filter((x) => x.key === e.key);
    const ids = new Set((e.filerIds || f.flatMap((x) => (x.ids.peachfile || []).map((id) => `peachfile:${id}`))));
    const sel = bulk.filter((r) => ids.has(`peachfile:${r.filerEntityId}`) && r.date && r.date >= e.from && r.date <= e.to && r.amount > 0 && /contribution/i.test(r.transactionType) && !/return|refund|loan|interest/i.test(r.subType));
    const total = Math.round(sel.reduce((a, r) => a + r.amount, 0) * 100) / 100;
    console.log(`${e.label}: bulk $${total.toLocaleString()} in ${sel.length} rows vs EPI $${e.total.toLocaleString()} in ${e.rows} rows = ${(100 * total / e.total).toFixed(1)}%`);
  }
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Georgia whole-state payer pass${DRY ? " [DRY RUN]" : ""}; since ${DATE_FROM}`);
  const bulk = readBulk();
  bulkCheck(bulk);
  if (CHECK_ONLY) return;
  const efile = await readEfile();

  const counts = {};
  const pfKept = []; const efKept = [];
  for (const r of bulk) { const a = classify(r, counts); if (a) { r.attr = a; pfKept.push(r); } }
  const efCounts = {};
  for (const r of efile) { const a = classify(r, efCounts); if (a) { r.attr = a; efKept.push(r); } }
  // Within-bulk duplicates: an amended report can repeat a gift under a new transaction id.
  const seen = new Map(); const pf = [];
  for (const r of pfKept) { const k = `${r.filerEntityId}|${r.date}|${r.amount}|${L.normName(r.source)}`; if (seen.has(k)) { const prev = seen.get(k); (prev.sameTupleIds = prev.sameTupleIds || []).push(r.transactionId); counts.bulk_same_tuple_kept_both = (counts.bulk_same_tuple_kept_both || 0) + 1; } else seen.set(k, r); pf.push(r); }
  const { kept: ef, dropped } = dropMigratedTwins(efKept, pf);
  console.log("\nbulk filter counts", counts);
  console.log("efile filter counts", efCounts);
  console.log(`payer-set rows: PeachFile bulk ${pf.length}, EFile ${ef.length} (${dropped} EFile rows dropped as PeachFile twins)`);
  if (DRY) fs.writeFileSync(path.join(argVal("--cache-dir", "."), "whole-state-dry-rows.json"), JSON.stringify(pf.concat(ef).map((r) => ({ sys: r.sys, id: r.transactionId, filer: r.filerName, fid: r.filerEntityId, src: r.source, type: r.sourceType, sub: r.subType, date: r.date, amount: r.amount, payer: r.attr.payer ? r.attr.payer.key : r.attr.rule.sponsor, report: r.report, desc: r.description, twin: r.efileTransactionId || null })), null, 1));

  const { keys, efileTwins } = DRY ? { keys: new Set(), efileTwins: new Set() } : await loadExistingKeys();
  const out = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, already_loaded: 0 };
  const byPayer = new Map(); const byRecipient = new Map();
  const tally = (label, rec) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), bySys: new Map() });
    const s = byPayer.get(label); s.total += rec.amount; s.n++;
    const y = rec.date.slice(0, 4); s.byYear.set(y, (s.byYear.get(y) || 0) + rec.amount); s.bySys.set(rec.sys, (s.bySys.get(rec.sys) || 0) + rec.amount);
    byRecipient.set(rec.filerName, (byRecipient.get(rec.filerName) || 0) + rec.amount);
  };
  const patched = new Set();
  for (const rec of pf.concat(ef)) {
    const rowKey = `${rec.sys}:${rec.transactionId}`;
    if (keys.has(rowKey) || efileTwins.has(rowKey) || (rec.efileTransactionId && keys.has(`efile:${rec.efileTransactionId}`))) { out.already_loaded++; continue; }
    const a = rec.attr;
    let donorId, type, label, extra;
    if (a.kind === "pac" || a.kind === "corporate") { donorId = await L.ensurePayerEntity(a.payer); type = a.kind; label = a.payer.name; extra = { payer_key: a.payer.key, sponsor: a.payer.sponsor }; }
    else { donorId = await L.ensureIndividualEntity(rec, a.rule.sponsor, a.rule.sectors); type = "individual"; label = `${a.rule.sponsor} employees (by employer field)`; extra = { employer_sponsor: a.rule.sponsor }; }
    const recipientId = await L.ensureCommitteeEntity(rec.filerName);
    if (!DRY && !patched.has(recipientId)) {
      patched.add(recipientId);
      await L.withRetry(`patch ${recipientId}`, async () => {
        const { data, error } = await supabase.from("entities").select("metadata").eq("id", recipientId).single();
        if (error) throw error;
        const m = data.metadata || {}; const ids = new Set(m.ga_gtcfc_filer_entity_ids || []); ids.add(`${rec.sys}:${rec.filerEntityId}`);
        const { error: e2 } = await supabase.from("entities").update({ metadata: { ...m, ga_gtcfc_filer_entity_ids: Array.from(ids), ...(rec.registrationType ? { ga_gtcfc_registration_type: rec.registrationType } : {}), ...(rec.candidate ? { ga_gtcfc_candidate_name: rec.candidate } : {}) } }).eq("id", recipientId);
        if (e2) throw e2;
      });
    }
    tally(label, rec);
    const site = L.SYSTEMS[rec.sys];
    const row = {
      donor_id: donorId, recipient_id: recipientId, amount: rec.amount, date: rec.date, cycle: null, type,
      source_url: rec.reportGuid ? `${site.site}/public/cf/reports?filerReportGuid=${rec.reportGuid}` : `${site.site}/public/cf/reports`,
      metadata: {
        source: "ga_gtcfc", state: "GA", methodology_label: L.LABEL_RECIPIENT, reported_by: "recipient", ga_gtcfc_scope: "whole_state", ga_gtcfc_input: rec.input,
        ga_gtcfc_row_key: rowKey, ga_gtcfc_system: rec.sys, ga_gtcfc_system_label: site.label, ga_gtcfc_transaction_id: rec.transactionId, ga_gtcfc_transaction_guid: rec.guid,
        ga_gtcfc_filer_entity_id: rec.filerEntityId, ga_gtcfc_filer_name: rec.filerName, ga_gtcfc_registration_type: rec.registrationType || null,
        ga_gtcfc_report_name: rec.report, ga_gtcfc_report_guid: rec.reportGuid || null, ga_gtcfc_report_filed_date: rec.reportFiledDate || null,
        ...(rec.input === "peachfile_bulk_csv" ? { ga_gtcfc_bulk_export: `${BULK_ENDPOINT} {"transactionTypeCode":"TCON","type":"CSV","filingYear":"${rec.bulkFilingYear}","openInNewTab":false}`, ga_gtcfc_amended: rec.amended } : { ga_gtcfc_source_search: rec.search }),
        ...(rec.reportGuid ? { ga_gtcfc_report_download: `POST ${site.api}PublicFiledReportAndDownload/DownloadDocument {"documentGuid":"${rec.reportGuid}","fileName":"report","openInNewTab":true}` } : {}),
        ...(rec.efileTransactionId ? { ga_gtcfc_efile_twin_transaction_id: rec.efileTransactionId, ga_gtcfc_efile_twin_report_name: rec.efileReport } : {}),
        ...(rec.sameTupleIds ? { ga_gtcfc_same_tuple_transaction_ids: rec.sameTupleIds } : {}),
        ga_gtcfc_source_name: rec.source, ga_gtcfc_source_type: rec.sourceType, ga_gtcfc_sub_type: rec.subType,
        ga_gtcfc_employer: rec.employer || null, ga_gtcfc_occupation: rec.occupation || null, ga_gtcfc_source_city: rec.city, ga_gtcfc_source_state: rec.state,
        ga_gtcfc_regulated_entity_flag: rec.regulated, ga_gtcfc_regulated_entity_name: rec.regulatedName || null, ga_gtcfc_election: rec.election,
        ...(rec.candidate ? { ga_gtcfc_candidate_name: rec.candidate } : {}),
        ...extra, year: Number(rec.date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { out.inserted++; continue; }
    const outcome = await L.withRetry(`insert ${rowKey}`, () => insertDonationDeduped(row));
    out[outcome] = (out[outcome] || 0) + 1;
    keys.add(rowKey);
  }
  console.log("\nwrites", out);
  console.log(`money into payer-set committees (not stored): ${counts.into_payer_committee || 0} bulk rows $${(counts.into_payer_committee_amount || 0).toLocaleString()}; ${efCounts.into_payer_committee || 0} EFile rows $${(efCounts.into_payer_committee_amount || 0).toLocaleString()}`);
  console.log("\n=== New whole-state rows by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${Math.round(s.total).toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${Math.round(v).toLocaleString()}`).join(", ")}; by system ${Array.from(s.bySys.entries()).map(([y, v]) => `${y} $${Math.round(v).toLocaleString()}`).join(", ")}`);
  }
  console.log("\ntop recipients:", Array.from(byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n, v]) => `${n} $${Math.round(v).toLocaleString()}`).join("; "));
  if (!DRY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
