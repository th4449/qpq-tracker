// scripts/ingest/mi-mitn-contributions.js
//
// Michigan state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (DTE Energy,
// CMS Energy / Consumers Energy, ITC Holdings, AEP / Indiana Michigan Power,
// Walbridge, Related Digital, Oracle, OpenAI, Switch, Microsoft, Google,
// Amazon, Meta, the Data Center Coalition) to Michigan filers, plus local
// data center opposition committees as the counterweight class, and every
// large contribution to the governor and legislative leaders, from 2023 on.
//
// SOURCE. The Michigan Department of State's MiTN all-transactions export
// (no login; checked 2026-10-20):
//   https://mi-boe.entellitrak.com/etk-mi-boe-prod/page.request.do?page=gov.mi.boe.component.cfrexport.page.cfrexportdownload
// One zip per year (Contribution_<year>.zip) holding tab-delimited
// <year>_mi_cfr_contributions<n>.txt files. MiTN replaced the legacy system in
// April 2025 and carries the legacy filings: the 2024 MiTN export has
// 1,296,548 rows against the legacy 2024 file's 1,298,394, with identical DTE
// rows, so the legacy .7z archives are not read. Unzip the yearly files
// OUTSIDE the repo and pass the folder as --data-dir.
//   Columns: doc_seq_no (the statement), contribution_id, cont_detail_id
//   (unique only within a statement), doc_stmnt_year, doc_type_desc,
//   com_legal_name, cfr_com_id, com_type, can_first_name, can_last_name,
//   contribtype, contributor_f_name, contributor_l_name_or_org, address, city,
//   state, zip, occupation, employer, received_date (MM/DD/YYYY; a few rows
//   carry year 00YY), amount, aggregate, extra_desc, party, office, district.
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: the contributor (organization name, no first name) matches
//      a PAYERS pattern, to any committee that is not itself a payer committee.
//   2. Employer rows: the employer matches a PAYERS pattern, only for
//      committees in the POLITICIANS set.
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set.
// Dated on or after --since (default 2023-01-01). Loans
// ("Direct Contributions - Loan") are skipped, as migration 255 does for
// federal receipts.
//
// AMENDMENTS. A committee often files several statements for one period, and
// almost all are supplements, not replacements (of 342 such 2024 periods, 5
// share most of their lines). A line is dropped only when the same
// contributor, date and amount appear in a later statement of the same
// committee and period; the latest statement's copy is kept.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.mi_mitn_row_key (idempotent re-runs). Entities are keyed
// mi_mitn_candidate:<slug>, mi_mitn_committee:<cfr_com_id>,
// mi_mitn_payer:<key>, mi_mitn_contributor:<type>:<NAME>|<ZIP>; a committee is
// mapped to a person only through POLITICIANS.
//
// Usage:
//   node scripts/ingest/mi-mitn-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/mi-mitn-contributions.js --data-dir <dir>
//   node scripts/ingest/mi-mitn-contributions.js --reconcile-only

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const readline = require("readline");
const { supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const INGESTED_AT = new Date().toISOString();
const SOURCE_URL = "https://mi-boe.entellitrak.com/etk-mi-boe-prod/page.request.do?page=gov.mi.boe.component.cfrexport.page.cfrexportdownload";
const METHOD_LABEL = "Michigan state campaign contributions (MiTN all-transactions export, reported by recipient)";

// ---------------------------------------------------------------------------
// Politician set: MiTN committees -> one person each. Filled from the
// committee names in the export; see docs/reports/data-center-study/dc7-il-mi-notes.md.
// ---------------------------------------------------------------------------
const POLITICIANS = require("./mi-mitn-politicians.json");
const COM_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const c of p.committees) COM_TO_POLITICIAN.set(c, p);

// ---------------------------------------------------------------------------
// Payers. `test` runs on the upper-cased organization name or employer.
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "dte", test: (n) => /^(THE )?DTE (ENERGY|ENGERGY|ELECTRIC|GAS|PAC|ENG\b)|^DTE ENERGY|^DTE$/.test(n), name: "DTE Energy Company PAC (Michigan)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "DTE Energy's Michigan state political action committee (filed as DTE ENERGY COMPANY POLITICAL ACTION COMMITTEE and variants); a state committee distinct from DTE's federal PAC.",
    org: { key: "dte_corp", name: "DTE Energy", type: "organization", sectors: ["utilities"] } },
  { key: "cms", test: (n) => /^CMS ENERGY|^CONSUMERS ENERGY|^CMS ENERGY EMPL/.test(n), name: "CMS Energy Employees for Better Government (Michigan)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "CMS Energy / Consumers Energy's Michigan state PAC (CMS Energy Corp Employees for Better Government and variants).",
    org: { key: "cms_corp", name: "CMS Energy / Consumers Energy", type: "organization", sectors: ["utilities"] } },
  { key: "itc", test: (n) => /^ITC HOLDINGS|^ITC$|^ITC (PAC|MICHIGAN)/.test(n), name: "ITC Holdings Corp PAC (Michigan)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "ITC Holdings (electric transmission) Michigan state PAC.",
    org: { key: "itc_corp", name: "ITC Holdings Corp", type: "organization", sectors: ["utilities"] } },
  { key: "aep", test: (n) => /^(THE )?AMERICAN ELECTRIC POWER|^INDIANA MICHIGAN POWER|^AEP\b/.test(n), name: "American Electric Power (Michigan filings)", type: "organization", sectors: ["utilities"],
    description: "American Electric Power and its Indiana Michigan Power subsidiary as named in Michigan filings." },
  { key: "walbridge", test: (n) => /^WALBRIDGE/.test(n), name: "Walbridge Aldinger LLC", type: "organization", sectors: ["tech_ai"],
    description: "Detroit-based contractor building the Related Digital / Oracle / OpenAI Stargate campus in Saline Township (as named in Michigan filings)." },
  { key: "related", test: (n) => /^RELATED (DIGITAL|COMPANIES|COS|DEVELOPMENT)|^THE RELATED COMPANIES/.test(n), name: "Related Digital / The Related Companies", type: "organization", sectors: ["tech_ai"] },
  { key: "oracle", test: (n) => /^ORACLE (AMERICA|CORP|CORPORATION|PAC)|^ORACLE$/.test(n), name: "ORACLE AMERICA, INC. POLITICAL ACTION COMMITTEE (ORACLE PAC)", type: "pac", sectors: ["tech_ai"], pac_only: true,
    org: { key: "oracle_corp", name: "Oracle", type: "organization", sectors: ["tech_ai"] } },
  { key: "openai", test: (n) => /^OPENAI/.test(n), name: "OpenAI", type: "organization", sectors: ["tech_ai"] },
  { key: "switch", test: (n) => /^SWITCH (LTD|INC|LLC|COMMUNICATIONS)/.test(n), name: "Switch (data centers)", type: "organization", sectors: ["tech_ai"] },
  { key: "microsoft", test: (n) => /^MICROSOFT( CORP| CORPORATION)?( PAC| STAKEHOLDERS|$)/.test(n), name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], entity_id: "a395e443-a84b-470c-95c6-15f61defcced", pac_only: true,
    org: { key: "microsoft_corp", name: "Microsoft", type: "organization", sectors: ["tech_ai"] } },
  { key: "google", test: (n) => /GOOGLE (LLC |INC )?NETPAC|^GOOGLE (LLC|INC)$|^ALPHABET( INC)?$/.test(n), name: "Google/Alphabet NetPAC", type: "pac", sectors: ["tech_ai"], entity_id: "89b29b77-edc3-480a-a40d-339d73fc01fc", pac_only: true,
    org: { key: "google_corp", name: "Google", type: "organization", sectors: ["tech_ai"] } },
  // Bare "AMAZON" / "AMAZON.COM" rows in Michigan are vendor refunds to
  // committees (sign posts, card returns), so only the PAC and corporate
  // entity names count.
  { key: "amazon", test: (n) => /^AMAZON( SERVICES| INC| LLC| HOLDINGS| PAC)|AMAZON PAC/.test(n) && !/MKTPLACE|MARKETPLACE|PMTS|PAYMENTS|REFUND/.test(n), name: "Amazon PAC", type: "pac", sectors: ["tech_ai"], entity_id: "19ea4376-e88d-4cc7-b82b-7da2c3825082", pac_only: true,
    org: { key: "amazon_corp", name: "Amazon", type: "organization", sectors: ["tech_ai"] } },
  { key: "meta", test: (n) => /^META PLATFORMS|^FACEBOOK( INC| LLC|$)|^META( INC)?$/.test(n), name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], entity_id: "304caed0-3d1a-41b1-a0d1-902fcd2b6cad", pac_only: true,
    org: { key: "meta_corp", name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999" } },
  { key: "dcc", test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  // Counterweight class: local committees formed to oppose a data center.
  { key: "local_opposition", test: (n) => /\bNO DATA CENTERS?\b|\bSTOP (THE )?DATA CENTER|\bAGAINST (THE )?DATA CENTER/.test(n), name: null, type: "pac", sectors: [], counterweight: true },
];
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

// ---------------------------------------------------------------------------
// Files and parsing
// ---------------------------------------------------------------------------
function findFiles(dir, re, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findFiles(p, re, out); else if (re.test(e.name)) out.push(p);
  }
  return out.sort();
}
async function* tsvRows(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8", highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  let header = null;
  for await (let line of rl) {
    if (!header) { header = line.replace(/^﻿/, "").split("\t").map((h) => h.trim()); continue; }
    const f = line.split("\t");
    if (f.length < header.length - 4) continue;
    yield Object.fromEntries(header.map((h, k) => [h, (f[k] || "").trim()]));
  }
}
function isoDate(s) {
  const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  let y = Number(m[3]); if (y < 100) y += 2000; else if (y < 1000) y = 2000 + (y % 100);
  return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Cpa)\b\.?/g, (m) => m.toUpperCase());
}
function contributorName(r) {
  const f = r.contributor_f_name || ""; const l = r.contributor_l_name_or_org || "";
  return f ? `${f} ${l}`.trim() : l;
}

// ---------------------------------------------------------------------------
// Entities (same pattern as pa-dos-contributions.js)
// ---------------------------------------------------------------------------
async function withRetry(label, fn, attempts = 5) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const msg = String(e && (e.message || e.details || e));
      const transient = /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|terminat|timeout|503|502|521/i.test(msg);
      if (!transient || i >= attempts - 1) throw e;
      console.warn(`  ${label}: ${msg.slice(0, 100)}; retry ${i + 1}/${attempts}`);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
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
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  return withRetry("patchEntity", async () => {
    const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
    if (error) throw error;
    const ids = { ...(data.external_ids || {}) };
    for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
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
async function ensurePolitician(p) {
  const key = `mi_mitn_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = p.entity_id; await patchEntity(id, { internal_key_alias_mi: key }, { mi_mitn_committees: p.committees, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "Michigan"), type: "person",
    description: `${p.office} (${p.party}); committees ${p.committee_names.join("; ")} (Michigan MiTN ${p.committees.join(", ")}).`, internal_key: key,
    external_ids: { mi_mitn_committee_ids: p.committees.join(",") }, metadata: { state: "MI", mi_mitn_committees: p.committees, mi_mitn_office: p.office, mi_mitn_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureCommittee(r) {
  const comId = r.cfr_com_id;
  const key = `mi_mitn_committee:${comId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const isCandidate = /^candidate$/i.test(r.com_type) && r.can_last_name;
  const type = isCandidate ? "person" : "pac";
  const rawName = r.com_legal_name || `Michigan committee ${comId}`;
  const name = isCandidate ? titleCase(`${r.can_first_name} ${r.can_last_name}`) : (/[a-z]/.test(rawName) ? rawName : titleCase(rawName));
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name, type, "Michigan"), type,
    description: `Michigan ${isCandidate ? "candidate" : (r.com_type || "political").toLowerCase()} committee ${comId}${r.can_office_sought ? ` (${r.can_office_sought}${r.can_district_sought ? `, ${r.can_district_sought}` : ""}${r.can_political_party ? `, ${r.can_political_party}` : ""})` : ""}; committee name as filed: ${rawName}.`,
    internal_key: key, metadata: { state: "MI", mi_mitn_committee_id: comId, mi_mitn_committee_type: r.com_type || null, mi_mitn_committee_name: rawName, mi_mitn_office: r.can_office_sought || null, mi_mitn_district: r.can_district_sought || null, mi_mitn_party: r.can_political_party || null } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg, rawName) {
  if (p.counterweight) {
    // Each opposition committee is its own entity, named as filed.
    const key = `mi_mitn_payer:${p.key}:${normName(rawName)}`;
    if (entityCache.has(key)) return entityCache.get(key);
    const existing = await findByKey(key);
    const id = existing ? existing.id : DRY ? `dry:${key}` : await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(rawName), "pac", "Michigan"), type: "pac",
      description: `Local committee opposing a data center, as named in Michigan MiTN filings: ${rawName}.`, internal_key: key, metadata: { state: "MI", study_role: "data_center_counterweight", data_center_study: true } }));
    entityCache.set(key, id);
    return id;
  }
  const spec = asOrg && p.org ? p.org : p;
  const key = `mi_mitn_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_mi: key }, { mi_mitn_payer_key: spec.key, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "Michigan filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { mi_mitn_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(r, kind, payer) {
  const raw = contributorName(r);
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = `mi_mitn_contributor:${type}:${normName(raw)}|${(r.contributor_zip || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(r.contributor_city || ""), r.contributor_state || ""].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, place || "Michigan filings"), type,
      description: `Michigan campaign contributor as named in MiTN filings${place ? `, ${place}` : ""}${r.contributor_occupation ? `; occupation reported as "${r.contributor_occupation}"` : ""}${r.contributor_employer ? `, employer "${r.contributor_employer}"` : ""}.`,
      internal_key: key, metadata: { state: "MI", mi_mitn_contributor_name: raw, mi_mitn_city: r.contributor_city || null, mi_mitn_state: r.contributor_state || null, mi_mitn_zip: r.contributor_zip || null, mi_mitn_occupation: r.contributor_occupation || null, mi_mitn_employer: r.contributor_employer || null,
        ...(payer ? { mi_mitn_employer_payer_key: payer.key, employer_match: "employer field as filed (Michigan MiTN); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------------
function kindOf(r, upper) {
  if (r.contributor_f_name) return "individual";
  if (/\bPAC\b|POLITICAL ACTION|COMMITTEE|\bFUND\b|CAUCUS|\bPARTY\b/.test(upper)) return "pac";
  return "corporate";
}
async function selectRows() {
  const files = findFiles(DATA_DIR, /_mi_cfr_contributions\d*\.txt$/i);
  const raw = [];
  const counts = { scanned: 0, loans_skipped: 0, before_since: 0, payer: 0, employer: 0, recipient_set: 0, payer_pac_receipts_skipped: 0 };
  for (const f of files) {
    console.log(`scanning ${path.basename(f)} ...`);
    for await (const r of tsvRows(f)) {
      counts.scanned++;
      if (/loan/i.test(r.contribtype)) { counts.loans_skipped++; continue; }
      const date = isoDate(r.received_date); const amount = Number(r.amount);
      if (!date || !Number.isFinite(amount) || amount <= 0) continue;
      if (date < SINCE) { counts.before_since++; continue; }
      const name = contributorName(r); if (!name) continue;
      // Refunds, returns and rebates filed as contributions are not gifts.
      if (/\b(REFUND|RETURN(ED)?|REBATE|REIMBURS)/i.test(r.extra_desc || "")) { counts.refunds_skipped = (counts.refunds_skipped || 0) + 1; continue; }
      const upper = normName(name);
      const empUpper = normName(r.contributor_employer || "");
      const politician = COM_TO_POLITICIAN.get(r.cfr_com_id) || null;
      const payerByName = !r.contributor_f_name ? payerFor(upper) : null;
      const payerByEmployer = politician && !payerByName && empUpper ? payerFor(empUpper) : null;
      if (payerByName && !payerByName.counterweight && payerFor(normName(r.com_legal_name || ""))) { counts.payer_pac_receipts_skipped++; continue; }
      let selection = null;
      if (payerByName) selection = payerByName.counterweight ? "counterweight" : "payer";
      else if (payerByEmployer && !payerByEmployer.counterweight) selection = "employer";
      else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
      if (!selection) continue;
      raw.push({ r, date, amount, upper, politician, payer: payerByName || payerByEmployer, selection });
    }
  }
  // Amendments: same committee, period, contributor, date and amount in more
  // than one statement -> keep the latest statement's line.
  const groups = new Map();
  for (const s of raw) {
    const k = `${s.r.cfr_com_id}|${s.r.doc_stmnt_year}|${s.r.doc_type_desc}|${s.upper}|${s.date}|${s.amount.toFixed(2)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  const out = [];
  let amendedDropped = 0;
  for (const list of groups.values()) {
    const docs = new Set(list.map((s) => s.r.doc_seq_no));
    if (docs.size <= 1) { out.push(...list); continue; }
    const latest = [...docs].sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true }))[0];
    const keep = list.filter((s) => s.r.doc_seq_no === latest);
    amendedDropped += list.length - keep.length;
    out.push(...keep);
  }
  for (const s of out) counts[s.selection] = (counts[s.selection] || 0) + 1;
  console.log(`selected ${out.length} (dropped ${amendedDropped} lines repeated in a later statement): ${JSON.stringify(counts)}`);
  return out;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>mi_mitn_row_key").filter("metadata->>source", "eq", "mi_mitn").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.mi_mitn_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} mi_mitn rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, date, amount, upper, politician, payer, selection } = s;
    const rowKey = crypto.createHash("sha1").update(`${r.doc_seq_no}|${r.contribution_id}|${r.cont_detail_id}`).digest("hex").slice(0, 24);
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r, upper);
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(r);
    let donorId;
    if (selection === "payer" || selection === "counterweight") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only, contributorName(r));
    else donorId = await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: SOURCE_URL,
      metadata: {
        source: "mi_mitn", state: "MI", methodology_label: METHOD_LABEL, reported_by: "recipient", mi_mitn_row_key: rowKey, selection,
        mi_mitn_doc_seq_no: r.doc_seq_no, mi_mitn_contribution_id: r.contribution_id, mi_mitn_detail_id: r.cont_detail_id,
        mi_mitn_statement_year: Number(r.doc_stmnt_year) || null, mi_mitn_statement: r.doc_type_desc || null,
        mi_mitn_committee_id: r.cfr_com_id, mi_mitn_committee_name: r.com_legal_name || null, mi_mitn_committee_type: r.com_type || null,
        mi_mitn_contribution_type: r.contribtype || null,
        ...(politician ? { mi_mitn_candidate: politician.name } : {}),
        mi_mitn_contributor_name: contributorName(r), mi_mitn_city: r.contributor_city || null, mi_mitn_state: r.contributor_state || null, mi_mitn_zip: r.contributor_zip || null,
        mi_mitn_occupation: r.contributor_occupation || null, mi_mitn_employer: r.contributor_employer || null,
        ...(r.extra_desc ? { mi_mitn_description: r.extra_desc.slice(0, 200) } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed" : "contributor name pattern (scripts/ingest/mi-mitn-contributions.js PAYERS)" } : {}),
        year: Number(date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    const outcome = await withRetry("insertDonation", () => insertDonationDeduped(donation));
    counts[outcome] = (counts[outcome] || 0) + 1;
    if (n % 500 === 0) console.log(`  ${n.toLocaleString()} rows: ${JSON.stringify(counts)}`);
  }
  console.log(`load: ${JSON.stringify(counts)}`);
  return counts;
}

function fmt(n) { return "$" + Math.round(n).toLocaleString(); }
async function reconcile(rows) {
  let flat;
  if (RECONCILE_ONLY) {
    flat = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount, date, metadata").filter("metadata->>source", "eq", "mi_mitn").order("id").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) flat.push({ amount: Number(d.amount), payer_key: d.metadata.payer_key || null, selection: d.metadata.selection, candidate: d.metadata.mi_mitn_candidate || null, committee: d.metadata.mi_mitn_committee_name });
      if (!data || data.length < 1000) break;
    }
  } else flat = rows.map((s) => ({ amount: s.amount, payer_key: s.payer ? s.payer.key : null, selection: s.selection, candidate: s.politician ? s.politician.name : null, committee: s.r.com_legal_name }));
  console.log(`\n=== Payer set to the politician set since ${SINCE} ===`);
  for (const p of POLITICIANS) {
    const by = {};
    for (const r of flat) if (r.candidate === p.name && r.payer_key) by[r.payer_key] = (by[r.payer_key] || 0) + r.amount;
    console.log(`${p.name}: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "$0 from the payer set"}`);
  }
  console.log(`\n=== Payer totals to all Michigan committees since ${SINCE} (name matches; employer matches for the politician set only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key) { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);
}

async function main() {
  if (!RECONCILE_ONLY && !DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  console.log(`Michigan MiTN contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  let rows = [];
  if (!RECONCILE_ONLY) { rows = await selectRows(); await load(rows); }
  await reconcile(rows);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
