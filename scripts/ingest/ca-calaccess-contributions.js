// scripts/ingest/ca-calaccess-contributions.js
//
// California state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (PG&E, Edison / SCE,
// Sempra / SDG&E and the hyperscalers and data center operators) to
// California committees, and every large contribution to the governor,
// legislative leaders and the data center bill authors, from 2023 on.
//
// SOURCE. The Cal-Access bulk export
// (https://campaignfinance.cdn.sos.ca.gov/dbwebexport.zip, 1.6 GB, rebuilt
// nightly, tab-separated, no quoting; the cal-access.sos.ca.gov search pages
// sit behind bot protection, the export on the state CDN is open). Cut the
// tables to 2023 and later OUTSIDE the repo and pass the folder as --data-dir:
//   unzip -p dbwebexport.zip CalAccess/DATA/RCPT_CD.TSV | LC_ALL=C awk -F'\t' 'NR==1 || $19 ~ /\/(2023|2024|2025|2026) /' > RCPT_2023.tsv
//   unzip -p dbwebexport.zip CalAccess/DATA/S497_CD.TSV | LC_ALL=C awk -F'\t' 'NR==1 || $19 ~ /\/(2023|2024|2025|2026) /' > S497_2023.tsv
//   unzip -p dbwebexport.zip CalAccess/DATA/CVR_CAMPAIGN_DISCLOSURE_CD.TSV > CVR_CAMPAIGN_DISCLOSURE_CD.tsv
//   (and EXPN_2023.tsv, the payer committees' own expenditures, for the
//   reconcile: see --reconcile below)
//
// WHAT IS READ. Form 460 Schedule A (monetary) and C (nonmonetary)
// contributions received (RCPT_CD FORM_TYPE A and C), only the highest
// AMEND_ID of each filing, memo lines (MEMO_CODE X) skipped because they
// itemize lines already counted. Form 497 late contribution reports (S497_CD
// F497P1) repeat on the next Form 460, so a 497 line is read only when it is
// dated after the recipient's last Form 460 period (THRU_DATE), which keeps
// pre-election gifts without counting any gift twice. Form 496 receipts are
// not read (the same gifts are on Form 460).
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: the contributor's committee id (CMTE_ID) or name matches a
//      PAYERS entry, to any committee that is not itself a payer committee.
//   2. Employer rows: the employer matches a PAYERS pattern, only for
//      committees in the POLITICIANS set.
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set.
// Dated on or after --since (default 2023-01-01).
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.ca_calaccess_row_key (cal:<filing>:<tran id>, stable across
// amendments). Entities are keyed ca_calaccess_candidate:<slug>,
// ca_calaccess_committee:<filer id> (the key cal-access-committee.js uses is
// cal_access_filer:<id>, checked first), ca_calaccess_payer:<key>,
// ca_calaccess_contributor:<type>:<NAME>|<ZIP>.
//
// Usage:
//   node scripts/ingest/ca-calaccess-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/ca-calaccess-contributions.js --data-dir <dir>

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const INGESTED_AT = new Date().toISOString();
const FILER_URL = "https://cal-access.sos.ca.gov/Campaign/Committees/Detail.aspx?id=";
const METHOD_LABEL = "California state campaign contributions (Cal-Access Form 460 and late Form 497 reports, reported by recipient)";

const POLITICIANS = require("./ca-calaccess-politicians.json");
const FILER_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const c of p.committees) FILER_TO_POLITICIAN.set(String(c), p);

const PAYERS = require("./ca-calaccess-payers.js");
const CMTE_TO_PAYER = new Map();
for (const p of PAYERS) for (const r of p.committees || []) CMTE_TO_PAYER.set(String(r), p);
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

async function* tsvRows(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "latin1", highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  let header = null;
  for await (const line of rl) {
    if (!header) { header = line.replace(/^﻿/, "").split("\t").map((h) => h.trim()); continue; }
    const f = line.split("\t");
    if (f.length !== header.length) continue;
    yield Object.fromEntries(header.map((h, k) => [h, (f[k] || "").trim()]));
  }
}
function isoDate(s) { const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; }
function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Cpa)\b\.?/g, (m) => m.toUpperCase());
}
// Receipts and 497 lines name the contributor in different columns.
function contrib(r) {
  const last = r.CTRIB_NAML ?? r.ENTY_NAML ?? "", first = r.CTRIB_NAMF ?? r.ENTY_NAMF ?? "";
  return { name: [first, last].filter(Boolean).join(" ").trim(), last, first, entity: r.ENTITY_CD || "", cmte: r.CMTE_ID || "",
    city: r.CTRIB_CITY ?? r.ENTY_CITY ?? "", st: r.CTRIB_ST ?? r.ENTY_ST ?? "", zip: r.CTRIB_ZIP4 ?? r.ENTY_ZIP4 ?? "", emp: r.CTRIB_EMP || "", occ: r.CTRIB_OCC || "" };
}
const CORPORATE_IDS = new Set(PAYERS.flatMap((p) => p.corporate_ids || []));
function kindOf(c) {
  if (c.entity === "IND") return "individual";
  if (CORPORATE_IDS.has(c.cmte)) return "corporate";
  if (c.entity === "COM" || c.entity === "PTY" || c.entity === "SCC" || c.cmte) return "pac";
  return "corporate";
}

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
  const key = `ca_calaccess_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = p.entity_id; await patchEntity(id, { internal_key_alias_ca: key }, { ca_calaccess_committees: p.committees, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "California"), type: "person",
    description: `${p.office} (${p.party}); committees ${p.committee_names.join("; ")} (Cal-Access ${p.committees.join(", ")}).`, internal_key: key,
    external_ids: { cal_access_filer_ids: p.committees.join(",") }, metadata: { state: "CA", ca_calaccess_committees: p.committees, ca_calaccess_office: p.office, ca_calaccess_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureCommittee(filerId, rawName) {
  const key = `ca_calaccess_committee:${filerId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = (await findByKey(`cal_access_filer:${filerId}`)) || (await findByKey(key));
  const name = /[a-z]/.test(rawName) ? rawName : titleCase(rawName);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name || `California committee ${filerId}`, "pac", "California"), type: "pac",
    description: `California political committee, Cal-Access filer ${filerId}; name as filed: ${rawName}.`,
    internal_key: key, external_ids: { cal_access_filer_id: filerId }, metadata: { state: "CA", cal_access_filer_id: filerId, ca_calaccess_committee_name: rawName } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg, rawName) {
  if (p.counterweight) {
    const key = `ca_calaccess_payer:${p.key}:${normName(rawName)}`;
    if (entityCache.has(key)) return entityCache.get(key);
    const existing = await findByKey(key);
    const id = existing ? existing.id : DRY ? `dry:${key}` : await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(rawName), "pac", "California"), type: "pac",
      description: `Local committee opposing a data center, as named in California filings: ${rawName}.`, internal_key: key, metadata: { state: "CA", study_role: "data_center_counterweight", data_center_study: true } }));
    entityCache.set(key, id);
    return id;
  }
  const spec = asOrg && p.org ? p.org : p;
  const key = `ca_calaccess_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_ca: key }, { ca_calaccess_payer_key: spec.key, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "California filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { ca_calaccess_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
// A payer's PAC: the federal PAC entity by FEC id, or the state PAC keyed
// ca_calaccess_committee:<filer id> (created if missing).
async function ensurePayerPac(p, c) {
  const fec = p.pacs[c.cmte];
  const key = fec ? `fec:${fec}` : `ca_calaccess_committee:${c.cmte}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id = null;
  if (fec) {
    const { data, error } = await withRetry("findFec", () => supabase.from("entities").select("id").filter("external_ids->>fec_committee_id", "eq", fec).eq("type", "pac").limit(1));
    if (error) throw error;
    id = data && data.length ? data[0].id : null;
  }
  if (!id) {
    const existing = (await findByKey(`ca_calaccess_committee:${c.cmte}`)) || (await findByKey(`cal_access_filer:${c.cmte}`));
    if (existing) id = existing.id;
    else if (DRY) id = `dry:${key}`;
    else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(c.name), "pac", "California"), type: "pac",
      description: `California state PAC, Cal-Access filer ${c.cmte}; PAC of the study payer ${p.key}.`, internal_key: `ca_calaccess_committee:${c.cmte}`,
      external_ids: { cal_access_filer_id: c.cmte }, metadata: { state: "CA", cal_access_filer_id: c.cmte, study_role: "data_center_payer_pac", data_center_study: true }, sectors: p.sectors }));
  }
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(c, kind, payer) {
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = c.cmte && type === "pac" ? `ca_calaccess_committee:${c.cmte}` : `ca_calaccess_contributor:${type}:${normName(c.name)}|${c.zip.slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = (c.cmte && type === "pac" ? await findByKey(`cal_access_filer:${c.cmte}`) : null) || (await findByKey(key));
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(c.city), c.st].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(c.name) : (/[a-z]/.test(c.name) ? c.name : titleCase(c.name));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, place || "California filings"), type,
      description: `California campaign contributor as named in Cal-Access filings${place ? `, ${place}` : ""}${c.occ ? `; occupation reported as "${c.occ}"` : ""}${c.emp ? `, employer "${c.emp}"` : ""}.`,
      internal_key: key, ...(c.cmte ? { external_ids: { cal_access_filer_id: c.cmte } } : {}),
      metadata: { state: "CA", ca_calaccess_contributor_name: c.name, ca_calaccess_entity_cd: c.entity || null, ca_calaccess_city: c.city || null, ca_calaccess_state: c.st || null, ca_calaccess_zip: c.zip || null, ca_calaccess_occupation: c.occ || null, ca_calaccess_employer: c.emp || null,
        ...(payer ? { ca_calaccess_employer_payer_key: payer.key, employer_match: "employer field as filed (Cal-Access); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

// Cover pages: the filer behind each filing (latest amendment), and each
// filer's last Form 460 period end.
async function loadCovers() {
  const filing = new Map();
  const last460 = new Map();
  for await (const r of tsvRows(path.join(DATA_DIR, "CVR_CAMPAIGN_DISCLOSURE_CD.tsv"))) {
    const amend = Number(r.AMEND_ID || 0);
    const prev = filing.get(r.FILING_ID);
    if (!prev || amend > prev.amend) filing.set(r.FILING_ID, { amend, filer: r.FILER_ID, name: [r.FILER_NAMF, r.FILER_NAML].filter(Boolean).join(" ").trim(), form: r.FORM_TYPE, thru: isoDate(r.THRU_DATE) });
    if (r.FORM_TYPE === "F460") { const t = isoDate(r.THRU_DATE); if (t && (!last460.has(r.FILER_ID) || t > last460.get(r.FILER_ID))) last460.set(r.FILER_ID, t); }
  }
  return { filing, last460 };
}
async function maxAmend(file) {
  const m = new Map();
  for await (const r of tsvRows(file)) { const a = Number(r.AMEND_ID || 0); if (!m.has(r.FILING_ID) || a > m.get(r.FILING_ID)) m.set(r.FILING_ID, a); }
  return m;
}

function classify(r, c, cover, counts, out, source) {
  const date = isoDate(source === "460" ? r.RCPT_DATE : r.CTRIB_DATE);
  if (!date || date < SINCE) { counts.before_since++; return; }
  const amount = Number(r.AMOUNT);
  if (!Number.isFinite(amount) || amount <= 0) return;
  if (!c.name) return;
  const filerId = cover.filer;
  const upper = normName(c.name);
  const politician = FILER_TO_POLITICIAN.get(filerId) || null;
  const payerByCmte = CMTE_TO_PAYER.get(c.cmte) || null;
  const payerByName = payerByCmte || (c.entity !== "IND" ? payerFor(upper) : null);
  const empUpper = normName(c.emp);
  const payerByEmployer = politician && !payerByName && c.entity === "IND" && empUpper ? payerFor(empUpper) : null;
  if (payerByName && !payerByName.counterweight && CMTE_TO_PAYER.has(filerId)) { counts.payer_committee_receipts_skipped++; return; }
  let selection = null;
  if (payerByName) selection = payerByName.counterweight ? "counterweight" : "payer";
  else if (payerByEmployer && !payerByEmployer.counterweight) selection = "employer";
  else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
  if (!selection) return;
  counts[selection]++;
  out.push({ r, c, cover, date, amount, source, politician, payer: payerByName || payerByEmployer, selection, rowKey: `${source === "460" ? "cal" : "cal497"}:${r.FILING_ID}:${r.TRAN_ID}` });
}

async function selectRows() {
  const { filing, last460 } = await loadCovers();
  console.log(`${filing.size} filings on cover pages`);
  const out = [];
  const counts = { before_since: 0, not_latest_amend: 0, memo: 0, form_skipped: 0, no_cover: 0, late_497_superseded: 0, payer: 0, employer: 0, recipient_set: 0, counterweight: 0, payer_committee_receipts_skipped: 0 };
  const rcptFile = path.join(DATA_DIR, "RCPT_2023.tsv");
  const latest = await maxAmend(rcptFile);
  for await (const r of tsvRows(rcptFile)) {
    if (Number(r.AMEND_ID || 0) !== latest.get(r.FILING_ID)) { counts.not_latest_amend++; continue; }
    if (r.FORM_TYPE !== "A" && r.FORM_TYPE !== "C") { counts.form_skipped++; continue; }
    if (r.MEMO_CODE) { counts.memo++; continue; }
    const cover = filing.get(r.FILING_ID);
    if (!cover) { counts.no_cover++; continue; }
    classify(r, contrib(r), cover, counts, out, "460");
  }
  const s497File = path.join(DATA_DIR, "S497_2023.tsv");
  const latest497 = await maxAmend(s497File);
  for await (const r of tsvRows(s497File)) {
    if (Number(r.AMEND_ID || 0) !== latest497.get(r.FILING_ID)) { counts.not_latest_amend++; continue; }
    if (r.FORM_TYPE !== "F497P1") { counts.form_skipped++; continue; }
    if (r.MEMO_CODE) { counts.memo++; continue; }
    const cover = filing.get(r.FILING_ID);
    if (!cover) { counts.no_cover++; continue; }
    const d = isoDate(r.CTRIB_DATE);
    const lastThru = last460.get(cover.filer);
    if (lastThru && d && d <= lastThru) { counts.late_497_superseded++; continue; }
    classify(r, contrib(r), cover, counts, out, "497");
  }
  // A filer sometimes reports the same gift (same transaction id, date and
  // amount) in two separate filings: a 497 filed twice, or a second 460 for
  // the same period. Keep the one in the latest filing.
  const byTran = new Map();
  for (const s of out) {
    const k = [s.cover.filer, s.r.TRAN_ID, s.date, s.amount.toFixed(2)].join("|");
    const prev = byTran.get(k);
    if (!prev || Number(s.r.FILING_ID) > Number(prev.r.FILING_ID)) byTran.set(k, s);
  }
  const deduped = [...byTran.values()];
  console.log(`selected ${out.length}, ${out.length - deduped.length} dropped as the same gift in two filings: ${JSON.stringify(counts)}`);
  return deduped;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>ca_calaccess_row_key").filter("metadata->>source", "eq", "ca_calaccess").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.ca_calaccess_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} ca_calaccess rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, c, cover, date, amount, source, politician, payer, selection, rowKey } = s;
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(c);
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(cover.filer, cover.name);
    let donorId;
    if (selection === "payer" && payer.pacs && c.cmte in payer.pacs) donorId = await ensurePayerPac(payer, c);
    else if (selection === "payer" || selection === "counterweight") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only, c.name);
    else donorId = await ensureContributor(c, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: `${FILER_URL}${cover.filer}`,
      metadata: {
        source: "ca_calaccess", state: "CA", methodology_label: METHOD_LABEL, reported_by: "recipient", ca_calaccess_row_key: rowKey, selection,
        ca_calaccess_form: source === "460" ? `460-${r.FORM_TYPE}` : "497-P1", ca_calaccess_filing_id: r.FILING_ID, ca_calaccess_amend_id: r.AMEND_ID, ca_calaccess_tran_id: r.TRAN_ID,
        ca_calaccess_filer_id: cover.filer, ca_calaccess_filer_name: cover.name || null,
        ...(politician ? { ca_calaccess_candidate: politician.name } : {}),
        ca_calaccess_contributor_name: c.name, ca_calaccess_contributor_cmte_id: c.cmte || null, ca_calaccess_entity_cd: c.entity || null,
        ca_calaccess_city: c.city || null, ca_calaccess_state: c.st || null, ca_calaccess_zip: c.zip || null, ca_calaccess_occupation: c.occ || null, ca_calaccess_employer: c.emp || null,
        ...(source === "460" && r.FORM_TYPE === "C" ? { ca_calaccess_in_kind: true, ca_calaccess_in_kind_descr: (r.CTRIB_DSCR || "").slice(0, 200) || null } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed" : CMTE_TO_PAYER.has(c.cmte) ? "contributor Cal-Access committee id (scripts/ingest/ca-calaccess-payers.js)" : "contributor name pattern (scripts/ingest/ca-calaccess-payers.js)" } : {}),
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
  const flat = rows.map((s) => ({ amount: s.amount, payer_key: s.payer ? s.payer.key : null, selection: s.selection, candidate: s.politician ? s.politician.name : null }));
  console.log(`\n=== Payer set to the politician set since ${SINCE} (payer rows; employer rows in brackets) ===`);
  for (const p of POLITICIANS) {
    const by = {}, emp = {};
    for (const r of flat) if (r.candidate === p.name && r.payer_key) { const t = r.selection === "employer" ? emp : by; t[r.payer_key] = (t[r.payer_key] || 0) + r.amount; }
    const fmtMap = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ");
    console.log(`${p.name}: ${fmtMap(by) || "$0 from the payer set"}${Object.keys(emp).length ? ` [employees: ${fmtMap(emp)}]` : ""}`);
  }
  console.log(`\n=== Payer totals to all California committees since ${SINCE} (payer rows only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key && r.selection === "payer") { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);

  // A payer's own reports list its contributions made (EXPN_CD): a major
  // donor's Form 461 Part 5 (F461P5) and a recipient committee's Form 460
  // Schedule E lines coded CTB (Schedule D repeats the same gifts), with the
  // recipient's committee id in CMTE_ID. Match gift by gift against the
  // recipients' receipts: same recipient filer, same amount, within 60 days.
  // Local candidates file with city and county clerks, not in Cal-Access, so
  // gifts to committees with no cover page in the export are counted apart.
  const expFile = path.join(DATA_DIR, "EXPN_2023.tsv");
  if (!fs.existsSync(expFile) || !CMTE_TO_PAYER.size) return;
  const { filing } = await loadCovers();
  const stateFilers = new Set([...filing.values()].map((f) => f.filer));
  const latest = await maxAmend(expFile);
  const exp = [];
  for await (const e of tsvRows(expFile)) {
    if (Number(e.AMEND_ID || 0) !== latest.get(e.FILING_ID) || e.MEMO_CODE) continue;
    if (!(e.FORM_TYPE === "F461P5" || (e.FORM_TYPE === "E" && e.EXPN_CODE === "CTB"))) continue;
    const cover = filing.get(e.FILING_ID);
    if (!cover || !CMTE_TO_PAYER.has(cover.filer)) continue;
    const d = isoDate(e.EXPN_DATE);
    if (!d || d < SINCE) continue;
    exp.push({ payer: CMTE_TO_PAYER.get(cover.filer), to: e.CMTE_ID || "", toName: normName([e.PAYEE_NAMF, e.PAYEE_NAML].filter(Boolean).join(" ")), amount: Number(e.AMOUNT), t: Date.parse(d), d });
  }
  for (const p of PAYERS.filter((x) => (x.committees || []).length)) {
    // Gifts into the payer's own committees are internal transfers, skipped
    // by the load, so they are left out here too.
    const own = exp.filter((e) => e.payer === p && e.amount > 0 && p.committees.includes(e.to));
    const all = exp.filter((e) => e.payer === p && e.amount > 0 && !p.committees.includes(e.to));
    const local = all.filter((e) => !stateFilers.has(e.to));
    const mine = all.filter((e) => stateFilers.has(e.to));
    if (own.length) console.log(`\n${p.key}: ${own.length} transfers (${fmt(own.reduce((a, e) => a + e.amount, 0))}) into its own committees, left out`);
    if (!mine.length) continue;
    console.log(`\n${p.key}: ${local.length} gifts (${fmt(local.reduce((a, e) => a + e.amount, 0))}) went to committees that do not file in Cal-Access (local candidates and measures, out-of-state committees) and cannot be checked here`);
    // Recipients often split one cheque across accounts or lines (the
    // California Republican Party books PG&E's Aug 2023 gift as five lines),
    // so the two sides are compared as totals per recipient committee: the
    // overlap is min(payer-reported, recipient-reported) for each recipient.
    const total = mine.reduce((a, e) => a + e.amount, 0);
    const byTo = new Map();
    for (const e of mine) { const t = byTo.get(e.to) || { name: e.toName, payer: 0, recip: 0 }; t.payer += e.amount; byTo.set(e.to, t); }
    for (const s of rows) if (s.selection === "payer" && s.payer === p && byTo.has(s.cover.filer)) byTo.get(s.cover.filer).recip += s.amount;
    let overlap = 0;
    for (const t of byTo.values()) overlap += Math.min(t.payer, t.recip);
    const recipTotal = [...byTo.values()].reduce((a, t) => a + t.recip, 0);
    console.log(`\n${p.key} (Cal-Access ${p.committees.join(", ")}): its own reports list ${mine.length} contributions, ${fmt(total)}, to ${byTo.size} committees that file in Cal-Access; those committees report ${fmt(recipTotal)} from it; overlap per committee ${fmt(overlap)} (${(100 * overlap / total).toFixed(1)}% of what it reports giving)`);
    const short = [...byTo.entries()].map(([id, t]) => ({ id, ...t, gap: t.payer - t.recip })).filter((t) => t.gap > 0).sort((a, b) => b.gap - a.gap);
    for (const t of short.slice(0, 10)) console.log(`  short: ${t.name} (${t.id}) payer ${fmt(t.payer)} vs recipient ${fmt(t.recip)}`);
  }
}

async function main() {
  if (!DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  console.log(`California Cal-Access contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  const rows = await selectRows();
  await load(rows);
  await reconcile(rows);
  if (!DRY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
