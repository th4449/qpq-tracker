// scripts/ingest/or-orestar-contributions.js
//
// Oregon state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (Portland General
// Electric, PacifiCorp, the hyperscalers with Oregon campuses and the data
// center operators) to Oregon committees, and every large contribution to the
// governor, legislative leaders and the POWER Act sponsors, from 2023 on.
//
// SOURCE. ORESTAR, the Secretary of State's campaign finance system
// (https://secure.sos.state.or.us/orestar/gotoPublicTransactionSearch.do; no
// login, no bot wall; checked 2026-10-20). The public transaction search runs
// behind OWASP CSRFGuard: the page's own script fetches a token by POSTing to
// /orestar/JavaScriptServlet with the header FETCH-CSRF-TOKEN: 1, and the form
// carries it as OWASP_CSRFTOKEN. --fetch does the same and then downloads the
// search's "Export To Excel Format" file (/orestar/XcelCNESearch, an .xlsx of
// matching rows up to 4,999; larger searches are split by date, see fetchAll).
// Exports are saved OUTSIDE the repo in
// --data-dir. The contributor search matches anywhere in the name although the
// results page labels it "starts with" (checked: "Candidate Assistance" finds
// the PGE Employee Candidate Assistance Fund).
//
// Searches (transaction type Contribution, so every row is reported by the
// recipient, dated --since to today):
//   payer-<key>-<n>.xlsx   contributor name contains each PAYERS search term
//   filer-<id>.xlsx        every contribution to a POLITICIANS committee
//   exp-<key>.xlsx         expenditures filed by a payer's own PAC (reconcile)
// ORESTAR shows only the current version of a transaction: an amendment
// replaces its original under a new Tran Id with the same Original Id, so the
// row key is the Original Id and nothing is counted twice. Deleted and expired
// transactions are not shown by default and are not fetched.
//
// WHAT IS KEPT:
//   1. Payer rows: the contributor (not an individual) matches a PAYERS
//      pattern, to any committee that is not itself a payer committee.
//   2. Employer rows: the employer matches a PAYERS pattern, only for
//      committees in the POLITICIANS set.
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set. Oregon had no contribution
//      limits before 2027, so this set is large.
// Cash and in-kind contributions; pledges and loans are not contributions
// in ORESTAR and do not appear under the Contribution type.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.or_orestar_row_key. Entities are keyed or_orestar_candidate:<slug>,
// or_orestar_committee:<filer id>, or_orestar_payer:<key>,
// or_orestar_contributor:<type>:<NAME>|<ZIP>; a committee is mapped to a
// person only through POLITICIANS.
//
// Usage:
//   node scripts/ingest/or-orestar-contributions.js --fetch --data-dir <dir>
//   node scripts/ingest/or-orestar-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/or-orestar-contributions.js --data-dir <dir>
//   node scripts/ingest/or-orestar-contributions.js --reconcile-only

const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const { supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const FETCH = argv.includes("--fetch");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const FETCH_DELAY = Number(argVal("--delay", "20"));
const EXPORT_CAP = 4999;
const INGESTED_AT = new Date().toISOString();
const BASE = "https://secure.sos.state.or.us";
const COMMITTEE_URL = `${BASE}/orestar/CommitteeSearchFirstPage.do?buttonName=committeeHome&committeeId=`;
const METHOD_LABEL = "Oregon state campaign contributions (ORESTAR transaction search exports, reported by recipient)";

const POLITICIANS = require("./or-orestar-politicians.json");
const COM_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const c of p.committees) COM_TO_POLITICIAN.set(String(c), p);

const PAYERS = require("./or-orestar-payers.js");
const PAYER_COMMITTEES = new Set(PAYERS.flatMap((p) => p.committees || []).map(String));
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

// ---------------------------------------------------------------- fetch ----

function usDate(iso) { const [y, m, d] = iso.split("-"); return `${m}/${d}/${y}`; }
const TODAY = new Date().toISOString().slice(0, 10);

class OrestarSession {
  constructor() { this.jar = new Map(); }
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "); }
  async req(url, opts = {}) {
    const headers = { "User-Agent": "qpq-tracker research (data center study)", ...(opts.headers || {}) };
    if (this.jar.size) headers.Cookie = this.cookie();
    const r = await fetch(url.startsWith("http") ? url : BASE + url, { ...opts, headers, redirect: "manual" });
    for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const kv = c.split(";")[0]; const i = kv.indexOf("="); this.jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (/csrfInvalid/.test(loc)) throw new Error("ORESTAR rejected the CSRF token");
      return this.req(loc, { headers: opts.headers });
    }
    return r;
  }
  // One search, then its Excel export. Each search starts a fresh session so a
  // stale search never leaks into the next export.
  async search(fields) {
    this.jar.clear();
    const form = await this.req("/orestar/gotoPublicTransactionSearch.do");
    const formHtml = await form.text();
    const action = (formHtml.match(/name="cneSearchForm" method="post" action="([^"]+)"/) || [])[1];
    if (!action) throw new Error("search form not found");
    const tok = await (await this.req("/orestar/JavaScriptServlet", { method: "POST", headers: { "FETCH-CSRF-TOKEN": "1", Referer: form.url, "X-Requested-With": "XMLHttpRequest" } })).text();
    const [tname, tval] = tok.trim().split(":");
    if (!tname || !tval) throw new Error("no CSRF token");
    const body = new URLSearchParams({ cneSearchButtonName: "search", cneSearchPageIdx: "0", cneSearchContributorTxtSearchType: "C", cneSearchFilerCommitteeTxtSearchType: "C",
      cneSearchTranType: "C", cneSearchTranStartDate: usDate(SINCE), cneSearchTranEndDate: usDate(TODAY), ...fields, [tname]: tval });
    const res = await this.req(action, { method: "POST", body, headers: { Referer: form.url, "Content-Type": "application/x-www-form-urlencoded" } });
    const html = await res.text();
    if (/403 - Forbidden|request has been blocked/i.test(html)) { const e = new Error("ORESTAR blocked the request (403); stop and resume later at a slower pace"); e.blocked = true; throw e; }
    const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    const m = text.match(/Results\s*:\s*([\d,]+) records? found/i);
    const count = m ? Number(m[1].replace(/,/g, "")) : 0;
    if (!m && !/No (records|transactions) (were )?found/i.test(text)) throw new Error(`no result count on the results page: ${text.slice(text.indexOf("Search Criteria"), text.indexOf("Search Criteria") + 200)}`);
    if (!count) return { count: 0, buf: null };
    const x = await this.req(`/orestar/XcelCNESearch?${new URLSearchParams({ [tname]: tval })}`, { headers: { Referer: res.url } });
    const buf = Buffer.from(await x.arrayBuffer());
    if (buf.subarray(0, 2).toString() !== "PK") throw new Error("export is not an xlsx file");
    return { count, buf };
  }
}

async function fetchAll() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const s = new OrestarSession();
  const jobs = [];
  for (const p of PAYERS) (p.search || []).forEach((term, i) => jobs.push({ file: `payer-${p.key}-${i}.xlsx`, fields: { cneSearchContributorTxt: term } }));
  for (const p of POLITICIANS) for (const c of p.committees) jobs.push({ file: `filer-${c}.xlsx`, fields: { cneSearchFilerCommitteeId: String(c) } });
  for (const p of PAYERS) for (const c of p.committees || []) jobs.push({ file: `exp-${p.key}-${c}.xlsx`, fields: { cneSearchFilerCommitteeId: String(c), cneSearchTranType: "E" } });
  // A re-run resumes: jobs marked complete in the manifest are not fetched
  // again. ORESTAR's firewall blocks a client after a burst of searches (it did
  // after 19 on 2026-10-20), so searches are spaced by --delay seconds and a
  // block stops the run instead of retrying into it. The Excel export stops at
  // 4,999 rows (Kotek's committee: 13,861 on screen, 4,999 in the file), so a
  // search over the cap is split into date halves until every piece fits.
  const manifestPath = path.join(DATA_DIR, "manifest.json");
  const prior = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")).jobs : [];
  const manifest = [...prior];
  const complete = new Set(prior.filter((m) => m.complete).map((m) => m.job));
  const save = () => fs.writeFileSync(manifestPath, JSON.stringify({ since: SINCE, until: TODAY, jobs: manifest }, null, 2));
  const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  for (const j of jobs) {
    if (complete.has(j.file)) continue;
    const pieces = [{ start: SINCE, end: TODAY }];
    while (pieces.length) {
      const piece = pieces.shift();
      const fields = { ...j.fields, cneSearchTranStartDate: usDate(piece.start), cneSearchTranEndDate: usDate(piece.end) };
      let out;
      for (let a = 0; ; a++) {
        try { out = await s.search(fields); break; } catch (e) {
          if (e.blocked || a >= 3) { save(); throw e; }
          console.warn(`  ${j.file} ${piece.start}..${piece.end}: ${e.message}; retry ${a + 1}`);
          await new Promise((r) => setTimeout(r, 5000 * (a + 1)));
        }
      }
      await new Promise((r) => setTimeout(r, FETCH_DELAY * 1000));
      if (out.count >= EXPORT_CAP) {
        if (piece.start === piece.end) throw new Error(`${j.file}: ${out.count} rows on ${piece.start} alone, over the export cap`);
        const span = Math.round((Date.parse(piece.end) - Date.parse(piece.start)) / 86400000);
        const mid = addDays(piece.start, Math.floor(span / 2));
        pieces.unshift({ start: piece.start, end: mid }, { start: addDays(mid, 1), end: piece.end });
        console.log(`  ${j.file} ${piece.start}..${piece.end}: ${out.count} records, over the cap; splitting`);
        continue;
      }
      const file = piece.start === SINCE && piece.end === TODAY ? j.file : j.file.replace(/\.xlsx$/, `_${piece.start}_${piece.end}.xlsx`);
      if (out.buf) fs.writeFileSync(path.join(DATA_DIR, file), out.buf);
      manifest.push({ file, job: j.file, fields, count: out.count, fetched_at: new Date().toISOString() });
      save();
      console.log(`  ${file}: ${out.count} records`);
    }
    manifest.push({ job: j.file, complete: true, completed_at: new Date().toISOString() });
    save();
  }
}

// ---------------------------------------------------------------- parse ----

function colIndex(ref) { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
function xmlText(s) { return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(d)).replace(/&amp;/g, "&"); }
async function readXlsx(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const shared = [];
  const ss = zip.file("xl/sharedStrings.xml");
  if (ss) for (const si of (await ss.async("string")).match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(xmlText((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  const sheetName = Object.keys(zip.files).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const xml = await zip.file(sheetName).async("string");
  const rows = [];
  for (const row of xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []) {
    const cells = [];
    for (const c of row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
      const ref = (c.match(/ r="([A-Z]+\d+)"/) || [])[1];
      const t = (c.match(/ t="([^"]+)"/) || [])[1];
      const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const is = (c.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      const val = t === "s" ? shared[Number(v)] : t === "inlineStr" ? xmlText(is || "") : v != null ? xmlText(v) : "";
      cells[ref ? colIndex(ref) : cells.length] = val;
    }
    rows.push(cells);
  }
  const header = (rows.shift() || []).map((h) => String(h || "").trim());
  return rows.map((r) => Object.fromEntries(header.map((h, k) => [h, r[k] == null ? "" : String(r[k]).trim()])));
}

function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Cpa)\b\.?/g, (m) => m.toUpperCase());
}
function isoDate(us) { const m = String(us).match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; }
// ORESTAR appends the contributor's committee id in parentheses: "PGE ... Fund (2480)".
function contributorName(r) { return String(r["Contributor/Payee"] || "").replace(/\s*\(\d+\)\s*$/, "").trim(); }
function isIndividual(r) { return /^(Individual|Candidate & Immediate Family)$/i.test(r["Book Type"] || ""); }
function kindOf(r) {
  if (isIndividual(r)) return "individual";
  if (/Committee/i.test(r["Book Type"] || "") || r["Contributor/Payee Committee ID"]) return "pac";
  return "corporate";
}

async function readAll() {
  const files = fs.readdirSync(DATA_DIR).filter((f) => /^(payer|filer)-.*\.xlsx$/.test(f)).sort();
  const byKey = new Map();
  for (const f of files) for (const r of await readXlsx(path.join(DATA_DIR, f))) {
    const key = r["Original Id"] || r["Tran Id"];
    const prev = byKey.get(key);
    if (!prev || Number(r["Tran Id"]) > Number(prev["Tran Id"])) byKey.set(key, r);
  }
  console.log(`${files.length} export files, ${byKey.size} distinct transactions`);
  return [...byKey.values()];
}

// --------------------------------------------------------------- select ----

function selectRows(all) {
  const out = [];
  const counts = { read: all.length, before_since: 0, payer: 0, employer: 0, recipient_set: 0, counterweight: 0, payer_committee_receipts_skipped: 0, refunds_skipped: 0 };
  for (const r of all) {
    const date = isoDate(r["Tran Date"]);
    if (!date || date < SINCE) { counts.before_since++; continue; }
    const amount = Number(r.Amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (/\b(REFUND|RETURN(ED)?|REBATE|REIMBURS)/i.test(r["Purp Desc"] || "")) { counts.refunds_skipped++; continue; }
    const name = contributorName(r); if (!name) continue;
    const upper = normName(name);
    const empUpper = normName(r["Emp Name"] || "");
    const filerId = String(r["Filer Id"] || "");
    const politician = COM_TO_POLITICIAN.get(filerId) || null;
    const payerByName = !isIndividual(r) ? payerFor(upper) : null;
    const payerByEmployer = politician && !payerByName && empUpper ? payerFor(empUpper) : null;
    if (payerByName && !payerByName.counterweight && (PAYER_COMMITTEES.has(filerId) || payerFor(normName(r.Filer || "")))) { counts.payer_committee_receipts_skipped++; continue; }
    let selection = null;
    if (payerByName) selection = payerByName.counterweight ? "counterweight" : "payer";
    else if (payerByEmployer && !payerByEmployer.counterweight) selection = "employer";
    else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
    if (!selection) continue;
    counts[selection]++;
    out.push({ r, date, amount, upper, politician, payer: payerByName || payerByEmployer, selection });
  }
  console.log(`selected ${out.length}: ${JSON.stringify(counts)}`);
  return out;
}

// ------------------------------------------------------------- entities ----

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
  const key = `or_orestar_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = p.entity_id; await patchEntity(id, { internal_key_alias_or: key }, { or_orestar_committees: p.committees, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "Oregon"), type: "person",
    description: `${p.office} (${p.party}); committees ${p.committee_names.join("; ")} (ORESTAR ${p.committees.join(", ")}).`, internal_key: key,
    external_ids: { or_orestar_committee_ids: p.committees.join(",") }, metadata: { state: "OR", or_orestar_committees: p.committees, or_orestar_office: p.office, or_orestar_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureCommittee(filerId, filerName) {
  const key = `or_orestar_committee:${filerId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const name = /[a-z]/.test(filerName) ? filerName : titleCase(filerName);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name || `Oregon committee ${filerId}`, "pac", "Oregon"), type: "pac",
    description: `Oregon political committee ${filerId} (ORESTAR); name as filed: ${filerName}.`,
    internal_key: key, metadata: { state: "OR", or_orestar_committee_id: filerId, or_orestar_committee_name: filerName } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg, rawName) {
  if (p.counterweight) {
    const key = `or_orestar_payer:${p.key}:${normName(rawName)}`;
    if (entityCache.has(key)) return entityCache.get(key);
    const existing = await findByKey(key);
    const id = existing ? existing.id : DRY ? `dry:${key}` : await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(rawName), "pac", "Oregon"), type: "pac",
      description: `Local committee opposing a data center, as named in Oregon filings: ${rawName}.`, internal_key: key, metadata: { state: "OR", study_role: "data_center_counterweight", data_center_study: true } }));
    entityCache.set(key, id);
    return id;
  }
  const spec = asOrg && p.org ? p.org : p;
  const key = `or_orestar_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_or: key }, { or_orestar_payer_key: spec.key, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "Oregon filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { or_orestar_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(r, kind, payer) {
  const raw = contributorName(r);
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = `or_orestar_contributor:${type}:${normName(raw)}|${String(r.Zip || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(r.City || ""), r.State || ""].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, place || "Oregon filings"), type,
      description: `Oregon campaign contributor as named in ORESTAR filings${place ? `, ${place}` : ""}${r["Occptn Txt"] ? `; occupation reported as "${r["Occptn Txt"]}"` : ""}${r["Emp Name"] ? `, employer "${r["Emp Name"]}"` : ""}.`,
      internal_key: key, metadata: { state: "OR", or_orestar_contributor_name: raw, or_orestar_city: r.City || null, or_orestar_state: r.State || null, or_orestar_zip: r.Zip || null, or_orestar_occupation: r["Occptn Txt"] || null, or_orestar_employer: r["Emp Name"] || null,
        ...(r["Contributor/Payee Committee ID"] ? { or_orestar_committee_id: r["Contributor/Payee Committee ID"] } : {}),
        ...(payer ? { or_orestar_employer_payer_key: payer.key, employer_match: "employer field as filed (ORESTAR); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

// ----------------------------------------------------------------- load ----

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>or_orestar_row_key").filter("metadata->>source", "eq", "or_orestar").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.or_orestar_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} or_orestar rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, date, amount, politician, payer, selection } = s;
    const rowKey = `orestar:${r["Original Id"] || r["Tran Id"]}`;
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r);
    const filerId = String(r["Filer Id"]);
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(filerId, r.Filer || "");
    let donorId;
    if (selection === "payer" || selection === "counterweight") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only, contributorName(r));
    else donorId = await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: `${COMMITTEE_URL}${filerId}`,
      metadata: {
        source: "or_orestar", state: "OR", methodology_label: METHOD_LABEL, reported_by: "recipient", or_orestar_row_key: rowKey, selection,
        or_orestar_tran_id: Number(r["Tran Id"]), or_orestar_original_id: Number(r["Original Id"] || r["Tran Id"]), or_orestar_tran_status: r["Tran Status"] || null,
        or_orestar_sub_type: r["Sub Type"] || null, or_orestar_filed_date: isoDate(r["Filed Date"]),
        or_orestar_committee_id: filerId, or_orestar_committee_name: r.Filer || null,
        ...(politician ? { or_orestar_candidate: politician.name } : {}),
        or_orestar_contributor_name: contributorName(r), or_orestar_contributor_committee_id: r["Contributor/Payee Committee ID"] || null, or_orestar_book_type: r["Book Type"] || null,
        or_orestar_city: r.City || null, or_orestar_state: r.State || null, or_orestar_zip: r.Zip || null,
        or_orestar_occupation: r["Occptn Txt"] || null, or_orestar_employer: r["Emp Name"] || null,
        ...(r["Purp Desc"] ? { or_orestar_purpose: r["Purp Desc"].slice(0, 200) } : {}),
        ...(/In-Kind/i.test(r["Sub Type"] || "") ? { or_orestar_in_kind: true } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed" : "contributor name pattern (scripts/ingest/or-orestar-payers.js)" } : {}),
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

// ------------------------------------------------------------ reconcile ----

function fmt(n) { return "$" + Math.round(n).toLocaleString(); }
async function reconcile(rows) {
  let flat;
  if (RECONCILE_ONLY) {
    flat = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount, metadata").filter("metadata->>source", "eq", "or_orestar").order("id").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) flat.push({ amount: Number(d.amount), payer_key: d.metadata.payer_key || null, selection: d.metadata.selection, candidate: d.metadata.or_orestar_candidate || null, original_id: String(d.metadata.or_orestar_original_id) });
      if (!data || data.length < 1000) break;
    }
  } else flat = rows.map((s) => ({ amount: s.amount, payer_key: s.payer ? s.payer.key : null, selection: s.selection, candidate: s.politician ? s.politician.name : null, original_id: String(s.r["Original Id"] || s.r["Tran Id"]) }));
  console.log(`\n=== Payer set to the politician set since ${SINCE} ===`);
  for (const p of POLITICIANS) {
    const by = {};
    for (const r of flat) if (r.candidate === p.name && r.payer_key) by[r.payer_key] = (by[r.payer_key] || 0) + r.amount;
    console.log(`${p.name}: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "$0 from the payer set"}`);
  }
  console.log(`\n=== Payer totals to all Oregon committees since ${SINCE} (name matches; employer matches for the politician set only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key) { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);

  // A payer PAC files its own gifts as expenditures (Sub Type "Cash
  // Expenditure", Purpose Codes "Cash Contribution"); the recipient files the
  // same gift as a contribution. Match gift by gift: the payee's committee id
  // is the recipient's filer id, same amount, dates within 60 days.
  if (!DATA_DIR || RECONCILE_ONLY) return;
  for (const p of PAYERS) for (const c of p.committees || []) {
    const f = path.join(DATA_DIR, `exp-${p.key}-${c}.xlsx`);
    if (!fs.existsSync(f)) continue;
    const exp = (await readXlsx(f)).filter((r) => /Contribution/i.test(r["Purpose Codes"] || "") && (isoDate(r["Tran Date"]) || "") >= SINCE);
    const total = exp.reduce((a, r) => a + Number(r.Amount || 0), 0);
    // Recipients sometimes book the fund's cheque under the company's name, so
    // any row from this payer counts, the fund's own id first.
    const rec = rows.filter((s) => s.payer && s.payer.key === p.key && s.selection === "payer")
      .map((s) => ({ filer: String(s.r["Filer Id"]), filerName: normName(s.r.Filer || ""), amount: s.amount, t: Date.parse(s.date), viaFund: String(s.r["Contributor/Payee Committee ID"] || "") === String(c) }))
      .sort((a, b) => Number(b.viaFund) - Number(a.viaFund));
    const used = new Set();
    const missing = [];
    for (const e of exp) {
      // The payer sometimes names a candidate's old committee id (PGE's fund
      // lists Sollman's discontinued 13654 for gifts her 17890 reported), so a
      // row under the same committee name counts too.
      const t = Date.parse(isoDate(e["Tran Date"])), amt = Number(e.Amount), payee = String(e["Contributor/Payee Committee ID"] || "");
      const payeeName = normName(contributorName(e));
      let best = -1, gap = Infinity;
      rec.forEach((r, i) => { const g = Math.abs(r.t - t) / 86400000; if (!used.has(i) && (r.filer === payee || r.filerName === payeeName) && r.amount === amt && g <= 60 && g < gap) { best = i; gap = g; } });
      if (best >= 0) used.add(best); else missing.push(e);
    }
    const found = total - missing.reduce((a, e) => a + Number(e.Amount), 0);
    console.log(`\n${p.key} committee ${c}: its own reports list ${exp.length} contributions, ${fmt(total)}; found on the recipients' reports ${exp.length - missing.length} (${fmt(found)}, ${(100 * found / total).toFixed(1)}%)`);
    // Recipients report on their own schedule, so the last 30 days are shown apart.
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const recent = missing.filter((e) => isoDate(e["Tran Date"]) >= cutoff), older = missing.filter((e) => isoDate(e["Tran Date"]) < cutoff);
    const sum = (a) => a.reduce((x, e) => x + Number(e.Amount), 0);
    const olderTotal = total - sum(recent);
    console.log(`  not found: ${recent.length} gifts (${fmt(sum(recent))}) dated after ${cutoff}, which recipients may not have reported yet; ${older.length} older gifts (${fmt(sum(older))}). Excluding the last 30 days: ${(100 * (olderTotal - sum(older)) / olderTotal).toFixed(1)}% of ${fmt(olderTotal)} found`);
    for (const e of older) console.log(`  not found: ${e["Tran Date"]} ${fmt(Number(e.Amount))} ${e["Contributor/Payee"]}`);
    const viaCompany = [...used].filter((i) => !rec[i].viaFund).length;
    console.log(`  of the gifts found, ${viaCompany} are booked by the recipient under the company's name`);
    console.log(`  recipient-reported rows naming committee ${c} not on its reports: ${rec.filter((r, i) => r.viaFund && !used.has(i)).length}`);
  }
}

async function main() {
  if (!RECONCILE_ONLY && !DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  if (FETCH) { console.log(`Fetching ORESTAR exports ${SINCE} to ${TODAY} into ${DATA_DIR}`); await fetchAll(); return; }
  console.log(`Oregon ORESTAR contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  let rows = [];
  if (!RECONCILE_ONLY) {
    rows = selectRows(await readAll());
    await load(rows);
  }
  await reconcile(rows);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
