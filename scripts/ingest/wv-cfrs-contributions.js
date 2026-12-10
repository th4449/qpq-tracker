// scripts/ingest/wv-cfrs-contributions.js
//
// West Virginia state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3; research notes in
// docs/reports/data-center-study/dc7-wv-notes.md): the data center payer set
// (AEP / Appalachian Power, FirstEnergy / Mon Power, Dominion, NextEra,
// Fundamental Data, Fidelis New Energy, the hyperscalers) to West Virginia
// committees; the gas and coal companies HB 2014 set out to supply, as a
// separate context class; and every large contribution to the governor,
// legislative leaders, the HB 2014 sponsors, the members for the data center
// counties and the caucus committees, from 2023 on.
//
// SOURCE. The West Virginia Secretary of State's Campaign Finance Reporting
// System (CFRS) data download (https://cfrs.wvsos.gov/public/accessreports?tab=datadownload;
// no login, no bot wall; checked 2026-12-07). The page lists one CSV per data
// type and year, rebuilt daily. Its API:
//   POST https://cfrs.wvsos.gov/api/Public-Service/AccessReport/getDataDownloadDataList
//        {"pageNumber":1,"pageSize":100}   -> [{id, dataType, year, s3ReportFilePath}]
//   POST https://cfrs.wvsos.gov/api/Public-Service/AccessReport/getDataDownloadfile/<id>
//        -> {responseData: {fileUrl}}  (a presigned S3 link, one hour)
// Download Contributions_<year>_*.csv (and Expenditure_<year>_*.csv for the
// reconcile) OUTSIDE the repo and pass the folder as --data-dir. Columns:
//   RegistrantID, CommitteeName, CandidateName, TransactionType,
//   TransactionCategory (Monetary, In-Kind, Other Income, Return, Receipt of
//   Transfer of Excess Funds), TransactionDate, TransactionAmount,
//   ContributorPayeeType, ContributorPayeeName, ContributorAddress,
//   EmployerName, FiledDate.
// The file carries no transaction or report id. A line that a committee
// reported again on a later report (same committee, date, contributor, amount
// and category, a different FiledDate) appears once per report: 157 such
// groups in 2023-2026. The loader counts the copies of a line on each filing
// date and keeps the largest set, so a re-reported gift counts once and two
// equal cheques on one day count twice. The row key is a hash of committee,
// date, contributor, amount and category plus a running count.
//
// WHAT IS KEPT (all reported by the recipient; Monetary and In-Kind only;
// Other Income, Returns and transfers of excess funds are skipped, and so is
// a candidate's own money):
//   1. Payer rows: a non-individual contributor whose name matches a 'payer'
//      entry of wv-cfrs-payers.js, to any committee. selection 'payer'.
//   2. Fuel rows: a non-individual contributor matching a 'fuel' entry, to any
//      committee. selection 'fuel_supplier'; never counted as payer money.
//   3. Employer rows: an individual whose employer matches a payer entry, only
//      for committees in the politician set (wv-cfrs-politicians.json).
//   4. Politician-set rows: every contribution of --recipient-floor (default
//      $1,000) or more to a politician-set committee. West Virginia caps gifts
//      to a candidate at $2,800 an election, so the $10,000 floor used for
//      Minnesota would keep almost nothing.
// Dated on or after --since (default 2023-01-01).
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.wv_cfrs_row_key. Entities are keyed wv_cfrs_candidate:<slug>,
// wv_cfrs_committee:<RegistrantID>, wv_cfrs_payer:<key>,
// wv_cfrs_contributor:<type>:<NAME>|<ZIP>; a committee is mapped to a person
// only through the politician list. Payer entities carry study_role
// 'data_center_payer'; fuel entities 'data_center_fuel_supplier'.
//
// Usage:
//   node scripts/ingest/wv-cfrs-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/wv-cfrs-contributions.js --data-dir <dir>
//   node scripts/ingest/wv-cfrs-contributions.js --reconcile-only --data-dir <dir>

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "1000"));
const LIMIT = Number(argVal("--limit", "0"));
const INGESTED_AT = new Date().toISOString();
const SOURCE_URL = "https://cfrs.wvsos.gov/public/accessreports?tab=datadownload";
const METHOD_LABEL = "West Virginia state campaign contributions (Secretary of State CFRS data download, reported by recipient)";

// The database client is loaded only for a real run, so a dry run works
// without credentials.
const lib = DRY ? null : require("./_lib");
const supabase = lib ? lib.supabase : null;

const POLITICIANS = require("./wv-cfrs-politicians.json");
const REG_TO_POLITICIAN = new Map();
for (const p of POLITICIANS.people) for (const c of p.committees) REG_TO_POLITICIAN.set(String(c), p);
const STUDY_COMMITTEES = new Map();
for (const c of POLITICIANS.committees) STUDY_COMMITTEES.set(String(c.registrant_id), c);
const inStudySet = (reg) => REG_TO_POLITICIAN.has(reg) || STUDY_COMMITTEES.has(reg);

const PAYERS = require("./wv-cfrs-payers.js");
// `addr` is the contributor address as filed: two entries (GOPAC) need it to
// tell a West Virginia group from a national one of the same name.
function payerFor(upper, cls, addr = "") { for (const p of PAYERS) if ((!cls || p.class === cls) && p.test(upper, String(addr).toUpperCase())) return p; return null; }
function employerPayerFor(upper) { for (const p of PAYERS) if (p.class === "payer" && (p.employer || p.test)(upper)) return p; return null; }

const KEEP_CATEGORIES = new Set(["Monetary", "In-Kind"]);
const PAC_TYPES = /State Political Action Committee|Political Party Committee|State Candidate|Independent Expenditure Committee/;
const PAC_NAME = /\b(PAC|POLITICAL ACTION|COMMITTEE|COMM|COMMITTE|FUND)\b/;

// RFC 4180 reader: quoted fields may hold commas, doubled quotes and line
// breaks (addresses do). The files are Windows-1252, not UTF-8: a curly
// apostrophe arrives as byte 0x92.
function* csvRecords(file) {
  const text = new TextDecoder("windows-1252").decode(fs.readFileSync(file)).replace(/^﻿|^ï»¿/, "");
  let field = "", row = [], inQ = false, header = null;
  for (let i = 0; i <= text.length; i++) {
    const c = i < text.length ? text[i] : "\n";
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
      continue;
    }
    // A quote opens a quoted field only at the start of a field; inside an
    // unquoted field (a nickname: Robert "Bob" Smith) it is literal.
    if (c === '"' && field === "") { inQ = true; continue; }
    if (c === ",") { row.push(field); field = ""; continue; }
    if (c === "\r") continue;
    if (c === "\n") {
      row.push(field); field = "";
      if (row.length === 1 && row[0] === "") { row = []; continue; }
      if (!header) header = row.map((h) => h.trim());
      else yield Object.fromEntries(header.map((h, k) => [h, (row[k] || "").trim()]));
      row = [];
      continue;
    }
    field += c;
  }
}
function filesFor(kind) {
  return fs.readdirSync(DATA_DIR).filter((f) => f.startsWith(`${kind}_`) && f.endsWith(".csv"))
    .filter((f) => Number(f.split("_")[1]) >= Number(SINCE.slice(0, 4))).sort();
}

function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(/])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Llp|Pllc|Inc|Pac|Ii|Iii|Iv|Wv|Usa|Aep|Eqt|Cnx|Gop|Ibew|Umwa)\b\.?/g, (m) => m.toUpperCase());
}
function zipOf(addr) { const m = String(addr || "").match(/\b(\d{5})(?:-\d{4})?\s*$/); return m ? m[1] : ""; }
function isIndividual(r) { return r.ContributorPayeeType === "Individual"; }
function kindOf(r, payer) {
  if (isIndividual(r)) return "individual";
  if (payer) return payer.type === "pac" || PAC_NAME.test(normName(r.ContributorPayeeName)) ? "pac" : "corporate";
  if (PAC_TYPES.test(r.ContributorPayeeType) || PAC_NAME.test(normName(r.ContributorPayeeName))) return "pac";
  return "corporate";
}
function slug(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

async function withRetry(label, fn, attempts = 5) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const msg = String(e && (e.message || e.details || e));
      const transient = /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|terminat|timeout|503|502|521/i.test(msg);
      if (!transient || i >= attempts - 1) throw e;
      console.warn(`  ${label}: ${msg.slice(0, 100)}; retry ${i + 1}/${attempts}`);
      await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
    }
  }
}
const entityCache = new Map();
async function findByKey(key) {
  return withRetry("findByKey", async () => {
    const { data, error } = await supabase.from("entities").select("id, name").filter("external_ids->>internal_key", "eq", key).limit(1);
    if (error) throw error; if (data && data.length) return data[0];
    const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name").contains("external_ids", { internal_key_aliases: [key] }).limit(1);
    if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
  });
}
async function patchEntity(id, extraIds, extraMeta, aliasKey) {
  if (DRY) return;
  return withRetry("patchEntity", async () => {
    const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
    if (error) throw error;
    const ids = { ...(data.external_ids || {}) };
    for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
    if (aliasKey) {
      const aliases = Array.isArray(ids.internal_key_aliases) ? ids.internal_key_aliases : [];
      if (!aliases.includes(aliasKey) && ids.internal_key !== aliasKey) ids.internal_key_aliases = [...aliases, aliasKey];
    }
    const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: { ...(data.metadata || {}), ...(extraMeta || {}) } }).eq("id", id);
    if (upErr) throw upErr;
  });
}
async function uniqueName(name, type, suffix) {
  return withRetry("uniqueName", async () => {
    const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
    if (error) throw error;
    return data && data.length ? `${name} (${suffix})` : name;
  });
}
async function cached(key, make) {
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  if (DRY) id = `dry:${key}`;
  else { const existing = await findByKey(key); id = existing ? existing.id : await make(); }
  entityCache.set(key, id);
  return id;
}
async function ensurePolitician(p) {
  const key = `wv_cfrs_candidate:${p.slug}`;
  return cached(key, async () => {
    // An existing entity (Morrisey's came from the FEC data) gets the same office, party and role keys a
    // new one does: the study function reads office and party from keys ending _office and _party.
    if (p.entity_id) { await patchEntity(p.entity_id, {}, { state: "WV", wv_cfrs_committees: p.committees, wv_cfrs_office: p.office, wv_cfrs_party: p.party, study_role_wv: p.role || null, data_center_study: true }, key); return p.entity_id; }
    return withRetry("upsertEntity", async () => lib.upsertEntity({ name: await uniqueName(p.name, "person", "West Virginia"), type: "person",
      description: `${p.office} (${p.party}). West Virginia campaign committees: ${p.committee_names.join("; ")} (CFRS ${p.committees.join(", ")}).`, internal_key: key,
      external_ids: { wv_cfrs_registrant_ids: p.committees.join(",") },
      metadata: { state: "WV", wv_cfrs_committees: p.committees, wv_cfrs_office: p.office, wv_cfrs_party: p.party, study_role_wv: p.role || null, data_center_study: true } }));
  });
}
async function ensureCommittee(reg, rawName, candidateName) {
  const key = `wv_cfrs_committee:${reg}`;
  const study = STUDY_COMMITTEES.get(reg);
  return cached(key, async () => {
    const name = study ? study.name : (/[a-z]/.test(rawName) ? rawName : titleCase(rawName)) || `West Virginia committee ${reg}`;
    return withRetry("upsertEntity", async () => lib.upsertEntity({ name: await uniqueName(name, "pac", "West Virginia"), type: "pac",
      description: study ? study.description : `West Virginia campaign committee ${reg} (Secretary of State CFRS)${candidateName ? `, candidate ${candidateName}` : ""}; name as filed: ${rawName}.`,
      internal_key: key, metadata: { state: "WV", wv_cfrs_registrant_id: reg, wv_cfrs_committee_name: rawName, wv_cfrs_candidate_name: candidateName || null, ...(study ? { study_role_wv: study.role, data_center_study: true } : {}) } }));
  });
}
async function ensurePayerEntity(p) {
  const key = `wv_cfrs_payer:${p.key}`;
  const role = p.class === "fuel" ? "data_center_fuel_supplier" : "data_center_payer";
  return cached(key, async () => {
    if (p.entity_id) { await patchEntity(p.entity_id, {}, { wv_cfrs_payer_key: p.key, data_center_study: true }, key); return p.entity_id; }
    return withRetry("upsertEntity", async () => lib.upsertEntity({ name: await uniqueName(p.name, p.type, "West Virginia filings"), type: p.type, description: p.description || null, internal_key: key,
      metadata: { wv_cfrs_payer_key: p.key, study_role: role, data_center_study: true }, sectors: p.sectors }));
  });
}
async function ensureContributor(r, kind, payer) {
  const raw = r.ContributorPayeeName || "";
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const zip = zipOf(r.ContributorAddress);
  const key = `wv_cfrs_contributor:${type}:${normName(raw)}|${zip}`;
  return cached(key, async () => {
    const display = /[a-z]/.test(raw) ? raw : titleCase(raw);
    return withRetry("upsertEntity", async () => lib.upsertEntity({ name: await uniqueName(display, type, "West Virginia filings"), type,
      description: `West Virginia campaign contributor as named in Secretary of State CFRS filings${zip ? `, ZIP ${zip}` : ""}${r.EmployerName ? `; employer "${r.EmployerName}"` : ""}.`,
      internal_key: key, metadata: { state: "WV", wv_cfrs_contributor_name: raw, wv_cfrs_contributor_type: r.ContributorPayeeType || null, wv_cfrs_zip: zip || null, wv_cfrs_employer: r.EmployerName || null,
        ...(payer ? { wv_cfrs_employer_payer_key: payer.key, employer_match: "employer field as filed (West Virginia CFRS); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  });
}

// Read every contribution line, fold re-reported lines, pick the kept ones.
function selectRows() {
  const counts = { scanned: 0, before_since: 0, skipped_category: 0, self: 0, rereported_copies: 0, payer: 0, fuel_supplier: 0, employer: 0, recipient_set: 0 };
  const groups = new Map();
  for (const file of filesFor("Contributions")) {
    for (const r of csvRecords(path.join(DATA_DIR, file))) {
      counts.scanned++;
      const date = (r.TransactionDate || "").slice(0, 10);
      if (date < SINCE) { counts.before_since++; continue; }
      if (!KEEP_CATEGORIES.has(r.TransactionCategory)) { counts.skipped_category++; continue; }
      if (r.ContributorPayeeType === "Self") { counts.self++; continue; }
      const amount = Number(r.TransactionAmount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      r._file = file;
      const base = [r.RegistrantID, date, normName(r.ContributorPayeeName), amount.toFixed(2), r.TransactionCategory].join("|");
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push(r);
    }
  }
  const out = [];
  for (const [base, lines] of groups) {
    // Copies of one line per filing date; keep the filing with the most
    // copies (latest filing on a tie).
    const byFiled = new Map();
    for (const r of lines) { const k = r.FiledDate || ""; if (!byFiled.has(k)) byFiled.set(k, []); byFiled.get(k).push(r); }
    const [keptFiled, kept] = [...byFiled.entries()].sort((a, b) => b[1].length - a[1].length || b[0].localeCompare(a[0]))[0];
    counts.rereported_copies += lines.length - kept.length;
    const otherFiled = [...byFiled.keys()].filter((k) => k !== keptFiled).sort();
    kept.forEach((r, i) => {
      const reg = r.RegistrantID;
      const upper = normName(r.ContributorPayeeName);
      const amount = Number(r.TransactionAmount);
      const indiv = isIndividual(r);
      const payer = !indiv ? payerFor(upper, null, r.ContributorAddress) : null;
      const studySet = inStudySet(reg);
      const empPayer = !payer && indiv && studySet && r.EmployerName ? employerPayerFor(normName(r.EmployerName)) : null;
      let selection = null;
      if (payer) selection = payer.class === "fuel" ? "fuel_supplier" : "payer";
      else if (empPayer) selection = "employer";
      else if (studySet && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
      if (!selection) return;
      counts[selection]++;
      const rowKey = "wvcfrs:" + crypto.createHash("sha1").update(`${base}|${i + 1}`).digest("hex").slice(0, 24);
      out.push({ r, date: r.TransactionDate.slice(0, 10), amount, rowKey, politician: REG_TO_POLITICIAN.get(reg) || null, studyCommittee: STUDY_COMMITTEES.get(reg) || null,
        payer: payer || empPayer, selection, rereportedOn: otherFiled });
    });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.rowKey.localeCompare(b.rowKey));
  console.log(`selected ${out.length}: ${JSON.stringify(counts)}`);
  return LIMIT ? out.slice(0, LIMIT) : out;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>wv_cfrs_row_key").filter("metadata->>source", "eq", "wv_cfrs").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.wv_cfrs_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} wv_cfrs rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, date, amount, rowKey, politician, studyCommittee, payer, selection, rereportedOn } = s;
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r, selection === "payer" || selection === "fuel_supplier" ? payer : null);
    const reg = r.RegistrantID;
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(reg, r.CommitteeName || "", r.CandidateName || "");
    const donorId = selection === "payer" || selection === "fuel_supplier" ? await ensurePayerEntity(payer) : await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: SOURCE_URL,
      metadata: {
        source: "wv_cfrs", state: "WV", methodology_label: METHOD_LABEL, reported_by: "recipient", wv_cfrs_row_key: rowKey, selection,
        wv_cfrs_file: r._file, wv_cfrs_registrant_id: reg, wv_cfrs_committee_name: r.CommitteeName || null, wv_cfrs_candidate_name: r.CandidateName || null,
        ...(politician ? { wv_cfrs_candidate: politician.name } : {}),
        ...(studyCommittee ? { wv_cfrs_study_committee: studyCommittee.role } : {}),
        wv_cfrs_contributor_name: r.ContributorPayeeName, wv_cfrs_contributor_type: r.ContributorPayeeType || null,
        wv_cfrs_zip: zipOf(r.ContributorAddress) || null, wv_cfrs_employer: r.EmployerName || null,
        wv_cfrs_category: r.TransactionCategory, wv_cfrs_filed_date: r.FiledDate || null,
        ...(rereportedOn.length ? { wv_cfrs_also_reported_on: rereportedOn } : {}),
        ...(r.TransactionCategory === "In-Kind" ? { wv_cfrs_in_kind: true } : {}),
        ...(payer ? { payer_key: payer.key, payer_class: payer.class, payer_match: selection === "employer" ? "employer field as filed" : "contributor name pattern (scripts/ingest/wv-cfrs-payers.js)" } : {}),
        year: Number(date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    const outcome = await withRetry("insertDonation", () => lib.insertDonationDeduped(donation));
    counts[outcome] = (counts[outcome] || 0) + 1;
    if (n % 250 === 0) console.log(`  ${n.toLocaleString()} rows: ${JSON.stringify(counts)}`);
  }
  console.log(`load: ${JSON.stringify(counts)}`);
  return counts;
}

function fmt(n) { return "$" + Math.round(n).toLocaleString(); }
function report(rows) {
  const add = (m, k, v) => { m[k] = m[k] || { n: 0, amt: 0 }; m[k].n++; m[k].amt += v; };
  console.log(`\n=== Payer and fuel totals to all West Virginia committees since ${SINCE} ===`);
  const by = {};
  for (const s of rows) if (s.selection === "payer" || s.selection === "fuel_supplier") add(by, `${s.payer.class}:${s.payer.key}`, s.amount);
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);

  console.log(`\n=== Payer set to the politician set (payer rows; employees in brackets; fuel in braces) ===`);
  const targets = [...POLITICIANS.people.map((p) => ({ label: p.name, match: (s) => s.politician === p })),
    ...POLITICIANS.committees.map((c) => ({ label: c.name, match: (s) => s.studyCommittee === c }))];
  for (const t of targets) {
    const pay = {}, emp = {}, fuel = {};
    let total = 0;
    for (const s of rows) {
      if (!t.match(s)) continue;
      total += s.amount;
      if (!s.payer) continue;
      const m = s.selection === "employer" ? emp : s.selection === "fuel_supplier" ? fuel : pay;
      m[s.payer.key] = (m[s.payer.key] || 0) + s.amount;
    }
    const f = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ");
    console.log(`${t.label}: ${f(pay) || "$0 from the payer set"}${Object.keys(emp).length ? ` [${f(emp)}]` : ""}${Object.keys(fuel).length ? ` {${f(fuel)}}` : ""}; kept rows total ${fmt(total)}`);
  }
}

// Federal PACs report their West Virginia gifts on FEC Schedule B. Compare
// the payer PACs' Schedule B lines to West Virginia recipients with the
// recipient-reported rows: same amount, dates within 60 days, and the
// candidate's surname in the FEC recipient name (without a candidate name, a
// committee-name word of five letters or more). Rows filed under the company
// name count too: W. Va. Code 3-8-8(a) bars corporate gifts to candidates, and
// recipients often enter a utility PAC's cheque as "AEP" or "Dominion Energy".
// Migration 383 moved the company-named rows matched this way on 2026-12-07 to
// the PAC entities; a fresh load would need the same step.
const MATCH_STOP = new Set("COMMITTEE COMMITEE ELECT REELECT FRIENDS HOUSE SENATE STATE WEST VIRGINIA DELEGATE DELEGATES CAMPAIGN FOR THE AND PEOPLE TEAM CITIZENS FUND DISTRICT".split(" "));
const matchWords = (s) => String(s || "").toUpperCase().replace(/[^A-Z ]/g, " ").split(/\s+/).filter(Boolean);
function sameRecipient(fecName, r) {
  const fec = new Set(matchWords(fecName));
  const cand = matchWords(r.CandidateName).filter((w) => !["JR", "SR", "II", "III", "IV"].includes(w) && w.length >= 3);
  if (cand.length) return fec.has(cand[cand.length - 1]);
  return matchWords(r.CommitteeName).some((w) => w.length >= 5 && !MATCH_STOP.has(w) && fec.has(w));
}
async function reconcileFec(rows) {
  const key = process.env.FEC_API_KEY || process.env.DATA_GOV_API_KEY;
  if (!key) { console.log("\n(no FEC_API_KEY: Schedule B reconcile skipped)"); return; }
  const pacs = [
    { payer: "aep_pac", committee: "C00096842" }, { payer: "firstenergy_pac", committee: "C00140855" },
    { payer: "dominion_pac", committee: "C00108209" }, { payer: "microsoft", committee: "C00227546" },
  ];
  for (const { payer, committee } of pacs) {
    const lines = [];
    let last = null;
    for (let page = 0; page < 40; page++) {
      const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_b/");
      u.searchParams.set("api_key", key); u.searchParams.set("committee_id", committee); u.searchParams.set("recipient_state", "WV");
      u.searchParams.set("min_date", SINCE); u.searchParams.set("per_page", "100"); u.searchParams.set("sort", "disbursement_date");
      if (last) { u.searchParams.set("last_index", last.last_index); u.searchParams.set("last_disbursement_date", last.last_disbursement_date); }
      const res = await fetch(u); if (!res.ok) { console.log(`  FEC ${committee}: HTTP ${res.status}`); break; }
      const j = await res.json();
      lines.push(...(j.results || []));
      last = j.pagination && j.pagination.last_indexes; if (!last || !(j.results || []).length) break;
    }
    const recs = rows.filter((s) => s.selection === "payer" && s.payer.key.split("_")[0] === payer.split("_")[0]).map((s) => ({ amount: s.amount, t: Date.parse(s.date), r: s.r }));
    const used = new Set(); const missing = [];
    for (const l of lines) {
      if (l.memoed_subtotal || l.memo_code === "X") continue;
      const t = Date.parse(l.disbursement_date), amt = Number(l.disbursement_amount);
      let best = -1, gap = Infinity;
      recs.forEach((r, i) => { const g = Math.abs(r.t - t) / 86400000; if (!used.has(i) && r.amount === amt && g <= 60 && g < gap && sameRecipient(l.recipient_name, r.r)) { best = i; gap = g; } });
      if (best >= 0) used.add(best); else missing.push(l);
    }
    const total = lines.reduce((a, l) => a + (l.memo_code === "X" ? 0 : Number(l.disbursement_amount)), 0);
    console.log(`\n${payer} (FEC ${committee}): Schedule B to WV recipients ${lines.length} lines, ${fmt(total)}; matched to recipient rows ${used.size}; recipient rows with no Schedule B line ${recs.length - used.size}`);
    for (const l of missing.slice(0, 10)) console.log(`  not on a WV report: ${l.disbursement_date} ${fmt(Number(l.disbursement_amount))} ${l.recipient_name}`);
  }
}

async function main() {
  if (!DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  console.log(`West Virginia CFRS contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  const rows = selectRows();
  if (!RECONCILE_ONLY) await load(rows);
  report(rows);
  await reconcileFec(rows);
  if (!DRY && !RECONCILE_ONLY) await lib.refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
