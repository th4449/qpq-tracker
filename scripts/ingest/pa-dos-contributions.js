// scripts/ingest/pa-dos-contributions.js
//
// Pennsylvania state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (Anthropic, Clayco,
// Constellation, Cozen O'Connor, PPL, PECO/Exelon, Amazon, Microsoft, Google,
// Meta, the Data Center Coalition, Talen) to Pennsylvania filers, and every
// large contribution to Gov. Josh Shapiro and the leadership of both
// chambers, from 2023 on. Before this script the study's Pennsylvania money
// rows were Food & Water Watch's reading of one Shapiro filing; this
// replaces them with the filed rows.
//
// SOURCE. The Department of State publishes its campaign finance database as
// one zip per year (no login, no bot wall; checked 2026-10-14):
//   https://www.pa.gov/content/dam/copapwp-pagov/en/dos/resources/voting-and-elections/campaign-finance/campaign-finance-data/<year>.zip
//   readme: .../campaign-finance-data/readme-cf-data.txt
// (linked from https://www.pa.gov/agencies/dos/resources/voting-and-elections-resources/campaign-finance-data).
// Each zip holds contrib_<year>.txt, filer_<year>.txt, expense, debt and
// receipt files (CSV with a header; the 2023 and 2024 zips nest a
// <year>/ folder). Download and unzip them OUTSIDE the repo and pass the
// folder as --data-dir; the script finds contrib_<year>.txt and
// filer_<year>.txt anywhere under it.
//   contrib: CampaignFinanceID (the report; the portal shows it at
//            https://www.campaignfinanceonline.pa.gov/pages/ShowReport.aspx?ReportID=<id>),
//            FilerID, EYEAR, SubmittedDate, CYCLE, Section (IA unitemized,
//            IB < $250, IC committees/PACs, ID individuals > $250, IIF/IIG
//            in-kind), CONTRIBUTOR, address, OCCUPATION, ENAME (employer),
//            CONTDATE1/CONTAMT1, CONTDATE2/CONTAMT2, CONTDATE3/CONTAMT3
//            (one row can carry up to three dated amounts), CONTDESC.
//   filer:   CampaignfinanceID, FILERID, EYEAR, SubmittedDate, CYCLE, AMMEND,
//            TERMINATE, FILERTYPE (1 candidate, 2 committee), FILERNAME,
//            OFFICE, DISTRICT, PARTY, ...
// An amended report is a new CampaignFinanceID for the same (FILERID, EYEAR,
// CYCLE); only the latest submission per (filer, year, cycle) is read.
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: CONTRIBUTOR matches a PAYERS pattern, to ANY filer that is
//      not itself a payer committee (a payer PAC's own report lists its
//      employee donors; those are PAC receipts, not political giving).
//   2. Employer rows: ENAME matches a PAYERS pattern, but only for filers in
//      the POLITICIANS set (employer matching across every filer sweeps in
//      payroll deductions and unrelated races).
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set.
// Dated on or after --since (default 2023-01-01). Sections IB, IC, ID and
// the in-kind sections are kept (in-kind rows carry pa_dos_in_kind = true);
// IA (unitemized) has no contributor and is skipped.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.pa_dos_row_key (idempotent re-runs):
//   donor_id      pac / organization / person entity keyed
//                 pa_dos_contributor:<kind>:<NAME>|<ZIP>; PAYERS entries
//                 with an existing row (FEC PACs, LDA clients) fold onto it
//   recipient_id  POLITICIANS: the person row (existing or
//                 pa_dos_candidate:<slug>); other filers: a person row for
//                 FILERTYPE 1 or a pac row for FILERTYPE 2, keyed
//                 pa_dos_filer:<FILERID>. A committee is mapped to a person
//                 only through POLITICIANS, never by last name.
//   type          'pac' (section IC or a PAC-named contributor),
//                 'individual' (ID/IB), 'corporate' (an organization in ID)
//   metadata      source = 'pa_dos', methodology_label, reported_by, report
//                 id / cycle / year, contributor fields as filed incl.
//                 occupation and employer, selection, payer_key,
//                 payer_match ('contributor name' | 'employer'), year.
//
// RECONCILIATION (printed at the end): Food & Water Watch's Sept 23, 2026
// reading of Shapiro's June 9 - Sept 14, 2026 report (CampaignFinanceID
// 444035, cycle 4): $100,000 associated with Anthropic, $100,000 with
// Clayco, $25,000 from Constellation Energy Corporation, $25,000 associated
// with Cozen O'Connor.
//
// Usage:
//   node scripts/ingest/pa-dos-contributions.js --data-dir /tmp/pa-dos --dry-run
//   node scripts/ingest/pa-dos-contributions.js --data-dir /tmp/pa-dos
//   node scripts/ingest/pa-dos-contributions.js --reconcile-only

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const {
  supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", path.join(os.tmpdir(), "pa-dos"));
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const INGESTED_AT = new Date().toISOString();
const PORTAL = "https://www.campaignfinanceonline.pa.gov/pages/ShowReport.aspx?ReportID=";
const METHOD_LABEL = "Pennsylvania state campaign contributions (Department of State full export, reported by recipient)";

// ---------------------------------------------------------------------------
// Politician set: committees and candidate filers -> one person each.
// Filer ids from filer_2023..2026.txt (read 2026-10-14). Existing person
// rows were checked by hand: the "Josh Shapiro" row that existed before this
// script is a Jupiter, FL retiree from FEC data and was renamed in migration
// 185 so the governor can carry the plain name.
// ---------------------------------------------------------------------------
const POLITICIANS = [
  { slug: "josh-shapiro", name: "Josh Shapiro", filers: ["20160016", "2026C0403"], office: "Governor of Pennsylvania (2023-)", party: "Democratic", committee: "Shapiro for Pennsylvania" },
  { slug: "kim-ward", name: "Kim Ward", filers: ["2008336", "2024C0051"], office: "State Senator, District 39; President Pro Tempore of the Senate", party: "Republican", committee: "Friends of Kim Ward" },
  { slug: "joe-pittman", name: "Joe Pittman", filers: ["20190081", "2024C0273"], office: "State Senator, District 41; Senate Majority Leader", party: "Republican", committee: "Friends of Joe Pittman" },
  { slug: "jay-costa", name: "Jay Costa", filers: ["9600029", "2024C0094"], office: "State Senator, District 43; Senate Minority Leader", party: "Democratic", committee: "Jay Costa Jr for State Senate" },
  { slug: "joanna-mcclinton", name: "Joanna McClinton", filers: ["20150217", "2024C0214", "2026C0275"], office: "State Representative, District 191; Speaker of the House", party: "Democratic", committee: "Friends of Joanna McClinton" },
  { slug: "matt-bradford", name: "Matt Bradford", filers: ["2008319", "2024C0736", "2026C0957"], office: "State Representative, District 70; House Majority Leader", party: "Democratic", committee: "Friends of Matt Bradford" },
  { slug: "jesse-topper", name: "Jesse Topper", filers: ["20130283", "2024C0125", "2026C0157"], office: "State Representative, District 78; House Minority Leader", party: "Republican", committee: "Friends of Jesse Topper" },
];
const FILER_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const f of p.filers) FILER_TO_POLITICIAN.set(f, p);

// ---------------------------------------------------------------------------
// Payers. `test` runs on the upper-cased contributor name or employer.
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "anthropic", test: (n) => /^ANTHROPIC\b/.test(n), name: "ANTHROPIC", type: "organization", sectors: ["tech_ai"], entity_id: "134b59a3-6303-41fc-baa5-7f1bfe04bb42" },
  { key: "clayco", test: (n) => /^CLAYCO\b/.test(n), name: "Clayco", type: "organization", sectors: ["tech_ai"], description: "St. Louis design-build contractor and data center developer (Project Jupiter, New Mexico), as named in Pennsylvania filings." },
  { key: "constellation", test: (n) => /CONSTELLATION (ENERGY|POWER|NEW ENERGY|NUCLEAR)|^CONSTELLATION$|CONSTELLATION ENERGY CORPORATION \(CEPAC\)|\bCEPAC\b/.test(n) && !/BRANDS/.test(n), name: "CONSTELLATION ENERGY CORPORATION EMPLOYEE POLITICAL ACTION COMMITTEE (CEPAC)", type: "pac", sectors: ["utilities"], entity_id: "850438b0-7689-4f9e-a8d4-ec0f3704e5ad", pac_only: true,
    org: { key: "constellation_corp", name: "Constellation Energy", type: "organization", sectors: ["utilities"], entity_id: "e391b714-c686-4930-aeac-e348693edb88" } },
  { key: "cozen", test: (n) => /COZEN O ?'?CONNOR/.test(n), name: "COZEN O'CONNOR POLITICAL ACTION COMMITTEE", type: "pac", sectors: [], entity_id: "48c0e26e-c65e-461e-8669-89e8f9a5dce9", pac_only: true,
    org: { key: "cozen_firm", name: "Cozen O'Connor", type: "organization", sectors: [], description: "Philadelphia law firm; counsel to Talen Energy in the Amazon data center transaction. Named as employer in Pennsylvania filings." } },
  { key: "ppl", test: (n) => /^PPL (CORP|CORPORATION|ELECTRIC|PEOPLE|UTILITIES|SERVICES|PAC)|^PPL$/.test(n), name: "PPL CORPORATION PEOPLE FOR GOOD GOVERNMENT", type: "pac", sectors: ["utilities"], entity_id: "1a6e048d-7706-4e91-b135-c0831aa4cd71", pac_only: true,
    org: { key: "ppl_corp", name: "PPL CORPORATION", type: "organization", sectors: ["utilities"], entity_id: "3097d153-a773-4853-80cb-e7c8344dcffb" } },
  { key: "peco", test: (n) => /^PECO( ENERGY)?( PAC|PAC)|^PECOPAC|^EXELON( CORP| CORPORATION)?( PAC|$)|^EXELONPAC/.test(n), name: "PECO PAC (Pennsylvania)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "PECOPAC (An Exelon Company), the Pennsylvania-registered PAC of PECO Energy / Exelon; a state committee distinct from the federal EXELONPAC (C00141218).",
    org: { key: "exelon_corp", name: "Exelon", type: "organization", sectors: ["utilities"], entity_id: "02a806d4-9ebc-47a2-9b75-9f31fa237366" } },
  { key: "amazon", test: (n) => /^AMAZON(\.COM)?( SERVICES| INC| LLC| HOLDINGS| PAC|$)|AMAZON PAC|SEPARATE SEGREGATED FUND \(AMAZON/.test(n) && !/MKTPLACE|MARKETPLACE|PMTS|PAYMENTS|REFUND|WEB SERVICES CREDIT/.test(n), name: "Amazon PAC", type: "pac", sectors: ["tech_ai"], entity_id: "19ea4376-e88d-4cc7-b82b-7da2c3825082", pac_only: true,
    org: { key: "amazon_corp", name: "Amazon", type: "organization", sectors: ["tech_ai"] } },
  { key: "microsoft", test: (n) => /^MICROSOFT( CORP| CORPORATION)?( PAC| STAKEHOLDERS|$)/.test(n), name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], entity_id: "a395e443-a84b-470c-95c6-15f61defcced", pac_only: true,
    org: { key: "microsoft_corp", name: "Microsoft", type: "organization", sectors: ["tech_ai"] } },
  { key: "google", test: (n) => /GOOGLE (LLC |INC )?NETPAC|^GOOGLE (LLC|INC)$|^ALPHABET( INC)?$/.test(n), name: "Google/Alphabet NetPAC", type: "pac", sectors: ["tech_ai"], entity_id: "89b29b77-edc3-480a-a40d-339d73fc01fc", pac_only: true,
    org: { key: "google_corp", name: "Google", type: "organization", sectors: ["tech_ai"] } },
  { key: "meta", test: (n) => /^META PLATFORMS|^FACEBOOK( INC| LLC|$)|^META( INC)?$/.test(n), name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], entity_id: "304caed0-3d1a-41b1-a0d1-902fcd2b6cad", pac_only: true,
    org: { key: "meta_corp", name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999" } },
  { key: "dcc", test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  { key: "talen", test: (n) => /^TALEN ENERGY|TALEN ENERGY PAC|^TALEN PAC/.test(n), name: "TALEN ENERGY (FKA TALEN ENERGY SUPPLY, LLC)", type: "organization", sectors: ["utilities"], entity_id: "92d0733f-64bc-48f5-aed6-65e1357be0c2" },
];
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
function findFiles(dir, re, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findFiles(p, re, out); else if (re.test(e.name)) out.push(p);
  }
  return out.sort();
}
// Line-based CSV reader. Both exports contain lines with a stray unbalanced
// quote (149 of 340K lines in the current Louisiana file, 3 in the 2026
// Pennsylvania file); a strict RFC 4180 stream reader swallows the rest of
// the file into one field. A quoted field may still hold a newline, so a
// line with an odd number of quotes is joined with the next (up to five)
// before parsing; if that never balances, the line is split naively.
async function* csvRows(file, encoding = "latin1") {
  const readline = require("readline");
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding, highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  let header = null, pending = null, pendingLines = 0, first = true;
  const quoteCount = (s) => (s.match(/"/g) || []).length;
  const parseLine = (line) => {
    if (!line.includes('"')) return line.split(",");
    const out = []; let field = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) { if (c === '"') { if (line[i + 1] === '"') { field += '"'; i++; } else inQ = false; } else field += c; }
      else if (c === '"') inQ = true;
      else if (c === ",") { out.push(field); field = ""; }
      else field += c;
    }
    out.push(field);
    return out;
  };
  for await (let line of rl) {
    if (first) { line = line.replace(/^﻿/, ""); first = false; }
    if (pending !== null) { line = pending + "\n" + line; pending = null; }
    if (quoteCount(line) % 2 === 1) {
      if (pendingLines < 5) { pending = line; pendingLines++; continue; }
      line = line.replace(/"/g, ""); // give up: strip the stray quote
    }
    pendingLines = 0;
    let fields = parseLine(line);
    if (!header) { header = fields.map((h) => h.trim()); continue; }
    if (fields.length !== header.length) {
      const naive = line.replace(/"/g, "").split(",");
      if (naive.length === header.length) fields = naive; else continue;
    }
    yield Object.fromEntries(header.map((h, k) => [h, (fields[k] || "").trim()]));
  }
}
function isoDate(s) { const m = String(s).match(/^(\d{4})(\d{2})(\d{2})$/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Jr|Sr|Cpa|Md)\b\.?/g, (m) => m.toUpperCase().replace("JR", "Jr").replace("SR", "Sr"));
}
function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function decode(s) { return String(s).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'); }

// Filer directory: latest filing per (filer, year, cycle); filer facts.
async function loadFilers() {
  const latest = new Map(); // `${filer}|${year}|${cycle}` -> CampaignfinanceID (max)
  const filers = new Map();  // filer id -> { type, name, office, district, party }
  for (const f of findFiles(DATA_DIR, /^filer_\d{4}\.txt$/i)) {
    for await (const r of csvRows(f)) {
      const id = r.FILERID; if (!id) continue;
      const k = `${id}|${r.EYEAR}|${r.CYCLE}`;
      const cf = Number(r.CampaignfinanceID || r.CampaignFinanceID);
      if (!latest.has(k) || cf > latest.get(k)) latest.set(k, cf);
      const prev = filers.get(id);
      if (!prev || cf > prev.cf) filers.set(id, { cf, type: r.FILERTYPE, name: decode(r.FILERNAME).trim(), office: r.OFFICE || prev?.office || null, district: r.DISTRICT || prev?.district || null, party: r.PARTY || prev?.party || null });
    }
  }
  return { latest, filers };
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

// Transient network failures (ECONNRESET, fetch failed) killed a 13,000-row
// run two thousand rows in; every lookup and write here is retried a few
// times with a pause before it is allowed to throw.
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
  if (error) throw error; if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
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
  const key = `pa_dos_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "Pennsylvania"), type: "person", description: `${p.office} (${p.party}); principal committee ${p.committee} (Pennsylvania DOS filer ${p.filers[0]}).`, internal_key: key,
    external_ids: { pa_dos_filer_ids: p.filers.join(",") }, metadata: { state: "PA", pa_dos_filer_ids: p.filers, pa_dos_committee: p.committee, pa_dos_office: p.office, pa_dos_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureOtherFiler(filerId, info) {
  const key = `pa_dos_filer:${filerId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const isCandidate = info && info.type === "1";
  const type = isCandidate ? "person" : "pac";
  const rawName = info ? info.name : `Pennsylvania filer ${filerId}`;
  const name = isCandidate ? titleCase(rawName.includes(",") ? rawName.split(",").reverse().map((s) => s.trim()).join(" ") : rawName) : (/[a-z]/.test(rawName) ? rawName : titleCase(rawName));
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name, type, "Pennsylvania"), type,
    description: `Pennsylvania ${isCandidate ? "candidate" : "political committee"} filer ${filerId}${info && info.office ? ` (${info.office}${info.district && info.district !== "-1" ? ` ${info.district}` : ""}${info.party ? `, ${info.party}` : ""})` : ""}; name as filed: ${rawName}.`,
    internal_key: key, metadata: { state: "PA", pa_dos_filer_id: filerId, pa_dos_filer_type: info ? info.type : null, pa_dos_filer_name: rawName, pa_dos_office: info ? info.office : null, pa_dos_district: info ? info.district : null, pa_dos_party: info ? info.party : null } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg) {
  const spec = asOrg && p.org ? p.org : p;
  const key = `pa_dos_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_pa: key }, { pa_dos_payer_key: spec.key, data_center_study: true, ...(p.note ? { pa_dos_note: p.note } : {}) }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "Pennsylvania filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { pa_dos_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(r, kind, payer) {
  const raw = decode(r.CONTRIBUTOR);
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = `pa_dos_contributor:${type}:${normName(raw)}|${(r.ZIPCODE || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(r.CITY || ""), r.STATE || ""].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, place || "Pennsylvania filings"), type,
      description: `Pennsylvania campaign contributor as named in Department of State filings${place ? `, ${place}` : ""}${r.OCCUPATION ? `; occupation reported as "${decode(r.OCCUPATION)}"` : ""}${r.ENAME ? `, employer "${decode(r.ENAME)}"` : ""}.`,
      internal_key: key, metadata: { state: "PA", pa_dos_contributor_name: raw, pa_dos_city: r.CITY || null, pa_dos_state: r.STATE || null, pa_dos_zip: r.ZIPCODE || null, pa_dos_occupation: decode(r.OCCUPATION || "") || null, pa_dos_employer: decode(r.ENAME || "") || null,
        ...(payer ? { pa_dos_employer_payer_key: payer.key, employer_match: "employer field as filed (Pennsylvania DOS); not a statement by the employer" } : {}) },
      ...(payer ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------------
function kindOf(r, upper) {
  if (r.Section === "IC" || /\bPAC\b|POLITICAL ACTION|COMMITTEE/.test(upper)) return "pac";
  if (/\b(LLC|INC|CORP|CORPORATION|COMPANY|CO\.|LP|LLP|ASSOCIATION|ASSOC|GROUP|PARTNERS|HOLDINGS|UNION|LOCAL \d|FUND|TRUST)\b/.test(upper) && r.Section !== "ID" && r.Section !== "IB") return "corporate";
  if (/\b(LLC|INC|CORP|CORPORATION|LLP|ASSOCIATION|HOLDINGS|UNION|LOCAL \d)\b/.test(upper)) return "corporate";
  return "individual";
}

async function selectRows(latest, filers) {
  const out = [];
  const counts = { scanned: 0, superseded_report: 0, payer: 0, employer: 0, recipient_set: 0, payer_pac_receipts_skipped: 0, dated_before_since: 0 };
  for (const f of findFiles(DATA_DIR, /^contrib_\d{4}\.txt$/i)) {
    console.log(`scanning ${path.basename(f)} ...`);
    let n = 0;
    for await (const r of csvRows(f)) {
      n++; counts.scanned++;
      const cf = Number(r.CampaignFinanceID);
      if (latest.get(`${r.FilerID}|${r.EYEAR}|${r.CYCLE}`) !== cf) { counts.superseded_report++; continue; }
      if (!r.CONTRIBUTOR || r.Section === "IA") continue;
      const upper = normName(decode(r.CONTRIBUTOR));
      const empUpper = normName(decode(r.ENAME || ""));
      const politician = FILER_TO_POLITICIAN.get(r.FilerID) || null;
      const recipientInfo = filers.get(r.FilerID);
      const payerByName = payerFor(upper);
      const payerByEmployer = politician && !payerByName && empUpper ? payerFor(empUpper) : null;
      // a payer PAC's own report (its receipts) is out of scope
      if (payerByName && recipientInfo && payerFor(normName(recipientInfo.name))) { counts.payer_pac_receipts_skipped++; continue; }
      for (const k of [1, 2, 3]) {
        const date = isoDate(r[`CONTDATE${k}`]); const amount = Number(r[`CONTAMT${k}`]);
        if (!date || !Number.isFinite(amount) || amount <= 0) continue;
        if (date < SINCE) { counts.dated_before_since++; continue; }
        let selection = null;
        if (payerByName) selection = "payer";
        else if (payerByEmployer) selection = "employer";
        else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
        if (!selection) continue;
        counts[selection]++;
        out.push({ r, k, date, amount, upper, politician, recipientInfo, payer: payerByName || payerByEmployer, selection });
      }
    }
    console.log(`  ${n.toLocaleString()} rows`);
  }
  console.log(`selected ${out.length}: ${JSON.stringify(counts)}`);
  return out;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>pa_dos_row_key").filter("metadata->>source", "eq", "pa_dos").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.pa_dos_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  // Pages are read in id order: PostgREST .range() without .order() has no
  // stable order, and a 2,718-key preload read that way missed 1,049 keys on
  // 2026-10-14, so the resumed run inserted those rows twice.
  if (ingested.size) console.log(`${ingested.size} pa_dos rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, k, date, amount, upper, politician, recipientInfo, payer, selection } = s;
    const rowKey = crypto.createHash("sha1").update(`${r.CampaignFinanceID}|${r.FilerID}|${upper}|${date}|${amount.toFixed(2)}|${k}|${r.Section}`).digest("hex").slice(0, 24);
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r, upper);
    const recipientId = politician ? await ensurePolitician(politician) : await ensureOtherFiler(r.FilerID, recipientInfo);
    let donorId;
    if (selection === "payer") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only);
    else donorId = await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: `${PORTAL}${r.CampaignFinanceID}&isStatement=0&is24Hour=False`,
      metadata: {
        source: "pa_dos", state: "PA", methodology_label: METHOD_LABEL, reported_by: "recipient", pa_dos_row_key: rowKey, selection,
        pa_dos_report_id: Number(r.CampaignFinanceID), pa_dos_filer_id: r.FilerID, pa_dos_filer_name: recipientInfo ? recipientInfo.name : null, pa_dos_eyear: Number(r.EYEAR), pa_dos_cycle: Number(r.CYCLE), pa_dos_submitted: r.SubmittedDate, pa_dos_section: r.Section,
        ...(politician ? { pa_dos_candidate: politician.name } : {}),
        pa_dos_contributor_name: decode(r.CONTRIBUTOR), pa_dos_city: r.CITY || null, pa_dos_state: r.STATE || null, pa_dos_zip: r.ZIPCODE || null,
        pa_dos_occupation: decode(r.OCCUPATION || "") || null, pa_dos_employer: decode(r.ENAME || "") || null,
        ...(r.CONTDESC ? { pa_dos_description: decode(r.CONTDESC).slice(0, 200) } : {}),
        ...(/^II/.test(r.Section) ? { pa_dos_in_kind: true } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed (ENAME)" : "contributor name pattern (scripts/ingest/pa-dos-contributions.js PAYERS)" } : {}),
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

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------
function fmt(n) { return "$" + Math.round(n).toLocaleString(); }
async function reconcile(rows) {
  let flat;
  if (RECONCILE_ONLY) {
    flat = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount, date, metadata").filter("metadata->>source", "eq", "pa_dos").order("id").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) flat.push({ amount: Number(d.amount), date: d.date, report: d.metadata.pa_dos_report_id, filer: d.metadata.pa_dos_filer_id, payer_key: d.metadata.payer_key || null, selection: d.metadata.selection, name: d.metadata.pa_dos_contributor_name, employer: d.metadata.pa_dos_employer, candidate: d.metadata.pa_dos_candidate || null });
      if (!data || data.length < 1000) break;
    }
  } else flat = rows.map((s) => ({ amount: s.amount, date: s.date, report: Number(s.r.CampaignFinanceID), filer: s.r.FilerID, payer_key: s.payer ? s.payer.key : null, selection: s.selection, name: decode(s.r.CONTRIBUTOR), employer: decode(s.r.ENAME || ""), candidate: s.politician ? s.politician.name : null }));
  const sum = (a) => a.reduce((x, r) => x + r.amount, 0);
  console.log(`\n=== Food & Water Watch (Sept 23, 2026) vs Shapiro for Pennsylvania report 444035 (June 9 - Sept 14, 2026) ===`);
  const rep = flat.filter((r) => r.report === 444035);
  const check = (label, keys, expected, sel) => {
    const mine = rep.filter((r) => keys.includes(r.payer_key) && (!sel || r.selection === sel));
    const ok = expected ? Math.abs(sum(mine) - expected) / expected <= 0.10 : false;
    console.log(`${label}: ${fmt(sum(mine))} vs FWW ${fmt(expected)} -> ${ok ? "within 10%" : "OUTSIDE 10%"}; rows: ${mine.map((r) => `${r.name} ${fmt(r.amount)} ${r.date}`).join("; ") || "none"}`);
  };
  check("Anthropic-associated (employer = Anthropic)", ["anthropic"], 100000);
  check("Clayco-associated", ["clayco"], 100000);
  check("Constellation Energy Corporation (CEPAC, the committee itself)", ["constellation"], 25000, "payer");
  console.log(`  Constellation employees (employer field) on the same report: ${fmt(sum(rep.filter((r) => r.payer_key === "constellation" && r.selection === "employer")))} in ${rep.filter((r) => r.payer_key === "constellation" && r.selection === "employer").length} rows, mostly Aug 17 - Sept 2, 2026; FWW did not count these`);
  check("Cozen O'Connor (PAC + attorneys by employer)", ["cozen"], 25000);
  console.log(`\n=== Payer set to the politician set since ${SINCE} ===`);
  for (const p of POLITICIANS) {
    const mine = flat.filter((r) => r.candidate === p.name && r.payer_key);
    const by = {};
    for (const r of mine) by[r.payer_key] = (by[r.payer_key] || 0) + r.amount;
    console.log(`${p.name}: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "$0 from the payer set"}`);
  }
  console.log(`\n=== Payer totals to all Pennsylvania filers since ${SINCE} (name matches; employer matches counted for the politician set only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key) { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);
}

async function main() {
  console.log(`Pennsylvania DOS full-export contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  let rows = [];
  if (!RECONCILE_ONLY) {
    const { latest, filers } = await loadFilers();
    console.log(`${filers.size} filers, ${latest.size} (filer, year, cycle) reports`);
    rows = await selectRows(latest, filers);
    await load(rows);
  }
  await reconcile(rows);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
