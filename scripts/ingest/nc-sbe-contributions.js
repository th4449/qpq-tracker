// scripts/ingest/nc-sbe-contributions.js
//
// North Carolina state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 NC in
// docs/reports/WORK-PLAN.md): Duke Energy's PACs and employees, the
// hyperscalers' PACs and employees and the Data Center Coalition, giving to
// the SB 266 (2025) actors: the three House Democrats who supplied the veto
// override votes on July 29, 2025 (Carla Cunningham, Nasif Majeed, Shelly
// Willingham), the bill's Senate sponsors, the chamber leaders and Gov. Josh
// Stein, from 2023-01-01 on.
//
// SOURCE. The State Board of Elections campaign finance portal
// (https://cf.ncsbe.gov), checked 2026-10-14. No login, no bot challenge;
// plain HTTP works. Three pages matter:
//
//   1. Transaction Search By Entity (/CFTxnLkup/): a committee search
//      endpoint (GET /CFTxnLkup/CommitteeSearch?handler=Search&name=...)
//      returns {Data:[{OrgGroupID, OrgName}]}; the search form is POSTed to
//      /CFTxnLkup/Index (antiforgery token + session cookie), which redirects
//      to /CFTxnLkup/Results, whose #divGrid carries the server's
//      data-search-params JSON; POST /CFTxnLkup/Export with that JSON returns
//      the full result set as CSV ("transinq_results.csv", 24 columns).
//   2. Campaign Document Search By Entity (/CFOrgLkup/): the document list for
//      a committee (GET /CFOrgLkup/DocumentGeneralResult?sid=<SBoE id>&ogid=
//      <OrgGroupID>) embeds one JSON object per filed document with
//      ReportYear, ReportType ("2026 First Quarter" in the transaction CSV is
//      ReportYear 2026 + ReportType "First Quarter"), IsAmendment and the
//      report image link /CFOrgLkup/ViewDocumentImage/?DID=<id> (a PDF).
//      That link is each donation's source_url.
//   3. Election results come from the Board's bulk ENRS files on S3
//      (dl.ncsbe.gov); they are used by migration 178, not here.
//
// SIDES. Every gift is on two reports: the payer PAC's expenditure report
// ("Cont to Other Comm") and the recipient committee's receipts. Duke
// Energy's federal PAC (NCSBE id FED-7XS493-C-001, OrgGroupID 5554) filed
// its NC expenditures through 2023 only; its 2024 and 2026 gifts to the
// study set appear only on the recipients' reports. So:
//   * recipient side (label "... reported by recipient") is canonical for the
//     politician set: every receipt of a study committee that the payer rules
//     attribute to the payer set is ingested;
//   * payer side (label "... reported by payer committee") is ingested for
//     the payer PACs' gifts to every other committee, and a payer-side row to
//     a study committee is dropped when the recipient already reports the
//     same amount within 21 days (metadata.nc_sbe_payer_side_match records it).
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.nc_sbe_row_key (idempotent on re-run):
//   donor_id      the payer PAC entity (existing FEC rows for Duke Energy PAC
//                 C00083535, Microsoft PAC C00227546, Google NETPAC
//                 C00428623; new pac rows keyed nc_sbe_committee:<id> for the
//                 state-registered Duke PACs), or a person row for an
//                 individual matched by the employer field
//                 (nc_sbe_contributor:<name>|<employer>)
//   recipient_id  the person behind a candidate committee
//                 (nc_sbe_candidate:<slug>, from STUDY_COMMITTEES or the PAC's
//                 own "Purpose" field, which names the candidate and office),
//                 else a pac row for the committee (nc_sbe_committee:<slug>)
//   type          'pac' for committee contributors, 'individual' otherwise
//   metadata      source = 'nc_sbe', methodology_label, reported_by, the CSV
//                 fields, the report document id and url, year.
// North Carolina bans corporate treasury contributions to candidates, so the
// companies appear only through PACs and employees.
//
// Usage:
//   node scripts/ingest/nc-sbe-contributions.js --dry-run
//   node scripts/ingest/nc-sbe-contributions.js
//   node scripts/ingest/nc-sbe-contributions.js --cache-dir /path --cache-only
//   node scripts/ingest/nc-sbe-contributions.js --reconcile-only

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const {
  supabase, sleep,
  upsertEntity, resolveDistinctPerson, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
const CACHE_ONLY = argv.includes("--cache-only");
function argVal(flag, dflt) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "nc-sbe-cache"));
const DATE_FROM = argVal("--date-from", "2023-01-01");
const INGESTED_AT = new Date().toISOString();
// Filers mistype years ("04/26/2099" on a 1999 report, "9007" on a 2023
// one); a date after today is a typo, not a transaction, and is dropped.
const TODAY = INGESTED_AT.slice(0, 10);
const inRange = (d) => d && d >= DATE_FROM && d <= TODAY;
const BASE = "https://cf.ncsbe.gov";
const UA = "Mozilla/5.0 (compatible; qpq-tracker ingest; +https://github.com/th4449/qpq-tracker)";
const LABEL_RECIPIENT = "North Carolina state campaign contributions (NCSBE, reported by recipient)";
const LABEL_PAYER = "North Carolina state campaign contributions (NCSBE, reported by payer committee)";

// ---------------------------------------------------------------------------
// Payer set
// ---------------------------------------------------------------------------
// Committees whose own expenditure reports are pulled (payer side). ids are
// the portal's OrgGroupID; sboe_id its SBoE ID. internal_key points at the
// existing FEC entity where the state filer is the federal PAC.
const PAYER_COMMITTEES = [
  { id: 5554, name: "DUKE ENERGY CORP PAC", sboe_id: "FED-7XS493-C-001", internal_key: "pac_duke_energy", fec: "C00083535",
    entity_name: "Duke Energy PAC", sponsor: "Duke Energy", sectors: ["utilities"],
    description: "Duke Energy Corporation's federal PAC (FEC C00083535), which also gives to North Carolina state candidates and files those gifts with the State Board of Elections as FED-7XS493-C-001." },
  { id: 3634, name: "DUKE ENERGY CORP PAC STATE", sboe_id: "STA-C3336N-C-001", internal_key: "nc_sbe_committee:3634",
    entity_name: "Duke Energy Corp PAC State", sponsor: "Duke Energy", sectors: ["utilities"],
    description: "Duke Energy's North Carolina state-registered PAC (NCSBE STA-C3336N-C-001); no transactions reported since 2023." },
  { id: 3633, name: "DUKE ENERGY CORPORATION CAROLINAS PAC", sboe_id: null, internal_key: "nc_sbe_committee:3633",
    entity_name: "Duke Energy Corporation Carolinas PAC", sponsor: "Duke Energy", sectors: ["utilities"],
    description: "Duke Energy Corporation Carolinas PAC (formerly Progress Energy Employees Carolinas PAC), an NCSBE filer; no transactions reported since 2023." },
  { id: 477, name: "DUKE ENERGY PIEDMONT NATURAL GAS COMP INC PAC", sboe_id: null, internal_key: "nc_sbe_committee:477",
    entity_name: "Duke Energy Piedmont Natural Gas Company PAC", sponsor: "Duke Energy", sectors: ["utilities"],
    description: "Piedmont Natural Gas (Duke Energy) PAC, an NCSBE filer; no transactions reported since 2023." },
  { id: 460, name: "MICROSOFT CORP PAC", sboe_id: null, internal_key: "fec_committee:C00227546", fec: "C00227546",
    entity_name: "MICROSOFT CORPORATION POLITICAL ACTION COMMITTEE", sponsor: "Microsoft", sectors: ["tech_ai"],
    description: "Microsoft's federal PAC (FEC C00227546), registered with the NCSBE as MICROSOFT CORP PAC (MSVPAC)." },
  { id: 26532, name: "GOOGLE INC NETPAC", sboe_id: null, internal_key: "fec_committee:C00428623", fec: "C00428623",
    entity_name: "GOOGLE LLC NETPAC", sponsor: "Google", sectors: ["tech_ai"],
    description: "Google's federal PAC (FEC C00428623), registered with the NCSBE as GOOGLE INC NETPAC." },
];

// A contributor row on a recipient's report is attributed to a payer by name
// (organizations) or by the employer field (individuals).
const ORG_RULES = [
  { re: /PIEDMONT NATURAL GAS/i, payer: 477 },
  { re: /DUKE ENERGY|^DUKE PAC\b|DUKE ENERGY CORP(ORATION)? PAC|DUKE EMPLOYEES/i, payer: 5554 },
  { re: /MICROSOFT/i, payer: 460 },
  { re: /GOOGLE|NETPAC|ALPHABET/i, payer: 26532 },
  { re: /AMAZON/i, sponsor: "Amazon", key: "fec_committee:C00360354", name: "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND (AMAZON PAC)", sectors: ["tech_ai"] },
  { re: /META PLATFORMS|FACEBOOK/i, sponsor: "Meta", key: "pac_meta", name: "Meta Platforms PAC", sectors: ["tech_ai"] },
  { re: /^APPLE (INC|PAC)|APPLE INC/i, sponsor: "Apple", key: "nc_sbe_contributor_org:apple", name: "Apple Inc. (NCSBE contributor)", sectors: ["tech_ai"] },
  { re: /DATA CENTER COALITION/i, sponsor: "Data Center Coalition", key: "nc_sbe_contributor_org:data-center-coalition", name: "Data Center Coalition (NCSBE contributor)", sectors: ["tech_ai"] },
];
const EMPLOYER_RULES = [
  { sponsor: "Duke Energy", re: /DUKE ENERGY|DUKE POWER|PIEDMONT NATURAL GAS|PROGRESS ENERGY/i, sectors: ["utilities"] },
  { sponsor: "Microsoft", re: /MICROSOFT/i, sectors: ["tech_ai"] },
  { sponsor: "Google", re: /GOOGLE|ALPHABET/i, sectors: ["tech_ai"] },
  { sponsor: "Amazon", re: /AMAZON|\bAWS\b/i, sectors: ["tech_ai"] },
  { sponsor: "Meta", re: /\bMETA\b(?!L)|FACEBOOK/i, sectors: ["tech_ai"] },
  { sponsor: "Apple", re: /^APPLE\b|\bAPPLE (INC|COMPUTER)/i, sectors: ["tech_ai"] },
  { sponsor: "Data Center Coalition", re: /DATA CENTER COALITION/i, sectors: ["tech_ai"] },
];

// ---------------------------------------------------------------------------
// Politician set: committee OrgGroupIDs resolved by hand in the portal's
// committee search on 2026-10-14. entity_id reuses an existing person row
// where one exists (Tim Moffitt's FEC contributor row carries "NCGA /
// SENATOR" and the Hendersonville address: same person).
// ---------------------------------------------------------------------------
const STUDY_COMMITTEES = {
  22565: { candidate: "Carla D. Cunningham", office: "NC House", district: "106", party: "DEM", role: "Voted to override the SB 266 veto (H-586, 2025-07-29); lost the 2026-03-03 primary" },
  36262: { candidate: "Nasif Majeed", office: "NC House", district: "99", party: "DEM", role: "Voted to override the SB 266 veto (H-586, 2025-07-29); lost the 2026-03-03 primary" },
  26465: { candidate: "Nasif Majeed", office: "NC House", district: "99", party: "DEM" },
  27107: { candidate: "Shelly Willingham", office: "NC House", district: "23", party: "DEM", role: "Voted to override the SB 266 veto (H-586, 2025-07-29); lost the 2026-03-03 primary" },
  1436:  { candidate: "Shelly Willingham", office: "NC House", district: "23", party: "DEM" },
  11448: { candidate: "Josh Stein", office: "Governor", party: "DEM", role: "Governor of North Carolina; vetoed SB 266 on 2025-07-02" },
  31532: { candidate: "Danny Earl Britt Jr.", office: "NC Senate", district: "24", party: "REP", role: "Primary sponsor of SB 266 (2025)" },
  12429: { candidate: "Tim Moffitt", office: "NC Senate", district: "48", party: "REP", role: "Sponsor of SB 266 (2025)", entity_id: "d7c5b0df-3267-45a4-b6ec-ee55eb7d3779" },
  17117: { candidate: "Warren Daniel", office: "NC Senate", district: "46", party: "REP", role: "Sponsor of SB 266 (2025)" },
  1159:  { candidate: "Phil Berger", office: "NC Senate", district: "26", party: "REP", role: "President Pro Tempore of the NC Senate" },
  31116: { candidate: "Destin Hall", office: "NC House", district: "87", party: "REP", role: "Speaker of the NC House" },
  16702: { candidate: "Ralph Hise", office: "NC Senate", district: "47", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  22393: { candidate: "Norman Sanderson", office: "NC Senate", district: "1", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  35787: { candidate: "Steve Jarvis", office: "NC Senate", district: "30", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  52842: { candidate: "Bob Brinson", office: "NC Senate", district: "3", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  44756: { candidate: "Bob Brinson", office: "NC Senate", district: "3", party: "REP" },
  35021: { candidate: "Jim Burgin", office: "NC Senate", district: "12", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  36266: { candidate: "Bobby Hanig", office: "NC Senate", district: "1", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
  46705: { candidate: "Eddie Settle", office: "NC Senate", district: "36", party: "REP", role: "Co-sponsor of SB 266 (2025)" },
};
const STUDY_NAMES = new Set(Object.values(STUDY_COMMITTEES).map((s) => s.candidate));

// EPI (Mar 24, 2026): Duke Energy's PAC gave each of the three Democrats
// $5,000 in early January 2026 (disbursement dated Jan 5, 2026).
const EPI_CHECKS = [
  { candidate: "Carla D. Cunningham", amount: 5000, epi_date: "2026-01-05" },
  { candidate: "Nasif Majeed", amount: 5000, epi_date: "2026-01-05" },
  { candidate: "Shelly Willingham", amount: 5000, epi_date: "2026-01-05" },
];
const EPI_URL = "https://energyandpolicy.org/north-carolina-voters-rejected-duke-energy-funded-democrats-who-cast-decisive-votes-for-controversial-utility-bill/";

// ---------------------------------------------------------------------------
// HTTP: a tiny cookie jar (Node fetch keeps none) and the portal's flows
// ---------------------------------------------------------------------------
class Session {
  constructor() { this.cookies = new Map(); }
  header() { return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; "); }
  absorb(res) {
    const set = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const c of set) {
      const [kv] = c.split(";"); const eq = kv.indexOf("=");
      if (eq > 0) this.cookies.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
    }
  }
  async fetch(url, init = {}) {
    const headers = { "User-Agent": UA, ...(init.headers || {}) };
    if (this.cookies.size) headers.Cookie = this.header();
    const res = await fetch(url, { ...init, headers, redirect: "manual" });
    this.absorb(res);
    return res;
  }
}

function tokenFrom(html) {
  const m = html.match(/name="__RequestVerificationToken" type="hidden" value="([^"]+)"/);
  return m ? m[1] : null;
}
function unescapeHtml(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

async function committeeSearch(name) {
  const s = new Session();
  const u = new URL(`${BASE}/CFTxnLkup/CommitteeSearch`);
  for (const [k, v] of Object.entries({ handler: "Search", take: 100, skip: 0, page: 1, pageSize: 100, name, useCand: true, useOrg: true, useInhouse: true, useAcronym: true, validateName: true })) u.searchParams.set(k, v);
  const r = await s.fetch(u); if (!r.ok) throw new Error(`committee search ${r.status}`);
  return (await r.json()).Data || [];
}

// The transaction CSV for one committee: receipts or expenditures since
// DATE_FROM. The Export endpoint takes the same searchParamsJson the Results
// page embeds, so the filter is built here directly (the portal's own
// receipt-type list, the committee id, the date floor and, optionally, an
// organization-name or employer pattern; "%" is a SQL wildcard, as the
// portal's own "sounds like" option shows). A gubernatorial committee's full
// receipt list times out server-side (HTTP 504 for Josh Stein for North
// Carolina), so when the unfiltered export fails the committee is pulled
// through one export per payer pattern instead (see payerPatternExports).
const RECEIPT_TYPES = "'GEN ','OTLN','IND ','PPTY','CPCM','LOAN','RFND','INT ','NFPC','OUTS','GNS ','FRLN','CNRE','LEFO','EPPS','DEBT','DON ','BFND'";
const EXPENDITURE_TYPES = "'BFND','CCPC','CPE ','DEBT','IEXP','INTR','LNRP','NMG ','OPER','RFND'";
function searchParamsFor(committee, side, extra = {}) {
  return JSON.stringify({
    ReceiptType: side === "rec" ? RECEIPT_TYPES : "' '", ExpenditureType: side === "exp" ? EXPENDITURE_TYPES : "' '",
    CommitteeType: "", PartyType: "", OfficeType: "", CommitteeIDs: String(committee.id), SelectedCommitteeNames: committee.name, CommitteeName: "",
    Cities: "", Counties: "", State: "", ZipCodes: "", DateFrom: `${DATE_FROM.slice(5, 7)}/${DATE_FROM.slice(8, 10)}/${DATE_FROM.slice(0, 4)}`, DateTo: "",
    OrganizationName: "", FirstName: "", LastName: "", NameSoundsLike: false, NameIsOrg: false, Purpose: "", AmountFrom: "", AmountTo: "",
    JobProfession: "", JobProfSoundsLike: false, Employer: "", EmployerSoundsLike: false, PaymentType: "", Page: 0, Debug: false, IsAdvancedSearch: false,
    ...extra,
  });
}
async function exportCsv(committee, side, extra, tag) {
  const cacheFile = path.join(CACHE_DIR, `txn_${committee.id}_${side}${tag ? `_${tag}` : ""}.csv`);
  if (fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile, "utf8");
  if (CACHE_ONLY) return "";
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const s = new Session();
      const form = await s.fetch(`${BASE}/CFTxnLkup/`);
      const token = tokenFrom(await form.text());
      const exp = await s.fetch(`${BASE}/CFTxnLkup/Export`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ searchParamsJson: searchParamsFor(committee, side, extra), __RequestVerificationToken: token }), signal: AbortSignal.timeout(240000) });
      if (!exp.ok) throw new Error(`export for ${committee.name}${tag ? ` [${tag}]` : ""} returned ${exp.status}`);
      const csv = await exp.text();
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(cacheFile, csv);
      await sleep(1000);
      return csv;
    } catch (e) {
      lastErr = e;
      // The portal answers 504 when its query runs long; a retry after a pause usually succeeds.
      await sleep(15000 * (attempt + 1));
    }
  }
  throw lastErr;
}
// One export per payer pattern (organization name, then employer), for a
// committee whose full list the server will not export.
const ORG_PATTERNS = ["%DUKE%", "%PIEDMONT NATURAL%", "%MICROSOFT%", "%GOOGLE%", "%NETPAC%", "%ALPHABET%", "%AMAZON%", "%META PLATFORMS%", "%FACEBOOK%", "%APPLE%", "%DATA CENTER%"];
const EMPLOYER_PATTERNS = ["%DUKE ENERGY%", "%DUKE POWER%", "%PIEDMONT NATURAL%", "%PROGRESS ENERGY%", "%MICROSOFT%", "%GOOGLE%", "%ALPHABET%", "%AMAZON%", "%META PLATFORMS%", "%FACEBOOK%", "%APPLE INC%", "%APPLE COMPUTER%", "%DATA CENTER COALITION%"];
async function payerPatternExports(committee) {
  const parts = [];
  const failed = [];
  const tryOne = async (extra, tag) => {
    try { parts.push(await exportCsv(committee, "rec", extra, tag)); }
    catch (e) { failed.push(tag); console.warn(`    ${committee.name}: ${tag} failed after retries (${e.message || e.name})`); }
  };
  for (const p of ORG_PATTERNS) await tryOne({ OrganizationName: p, NameIsOrg: true }, `org_${slugify(p)}`);
  for (const p of EMPLOYER_PATTERNS) await tryOne({ Employer: p, IsAdvancedSearch: true }, `emp_${slugify(p)}`);
  if (failed.length) { committee.failed_patterns = failed; console.warn(`    ${committee.name}: ${failed.length} pattern exports failed; the committee's receipts are incomplete for those patterns`); }
  return parts;
}
async function exportTransactions(committee, side) {
  try {
    return [await exportCsv(committee, side, {}, "")];
  } catch (e) {
    if (side !== "rec" || !/504|timeout|aborted/i.test(String(e.message || e.name))) throw e;
    console.warn(`  ${committee.name} (${committee.id}): full export failed (${e.message || e.name}); pulling one export per payer pattern`);
    committee.partial = true;
    return payerPatternExports(committee);
  }
}

// Filed documents of a committee: (ReportYear, ReportType) -> image DID.
async function documentIndex(committee) {
  if (!committee.sboe_id) return new Map();
  const cacheFile = path.join(CACHE_DIR, `docs_${committee.id}.json`);
  let rows;
  if (fs.existsSync(cacheFile)) rows = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  else if (CACHE_ONLY) rows = [];
  else {
    const s = new Session();
    const r = await s.fetch(`${BASE}/CFOrgLkup/DocumentGeneralResult?sid=${encodeURIComponent(committee.sboe_id)}&ogid=${committee.id}`);
    const html = await r.text();
    rows = [];
    for (const m of html.matchAll(/\{"[^{}]*"ReportType"[^{}]*\}/g)) { try { rows.push(JSON.parse(m[0])); } catch (e) { /* template fragment */ } }
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(rows));
    await sleep(500);
  }
  const idx = new Map();
  for (const d of rows) {
    if (d.DocumentType !== "Disclosure Report" || !d.ImageLink) continue;
    const key = `${d.ReportYear} ${d.ReportType}`.trim();
    const did = String(d.ImageLink).match(/DID=(\d+)/);
    if (!did) continue;
    const cur = idx.get(key);
    // Prefer the amended filing (it supersedes the original), then the newest.
    const rank = (x) => (x.IsAmendment === "Y" ? 1 : 0);
    if (!cur || rank(d) > rank(cur.doc) || (rank(d) === rank(cur.doc) && String(d.DataImportDate || "") > String(cur.doc.DataImportDate || ""))) {
      idx.set(key, { did: did[1], url: `${BASE}/CFOrgLkup/ViewDocumentImage/?DID=${did[1]}`, doc: d });
    }
  }
  return idx;
}

// ---------------------------------------------------------------------------
// CSV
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
function isoDate(mdy) {
  const m = String(mdy).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
function slugify(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function titleCase(s) { return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`); }

// "Carla Cunningham, STATE HOUSE 106th NC" -> {candidate, office, district}
function parsePurpose(purpose) {
  const m = String(purpose || "").match(/^(.+?),\s*(STATE HOUSE|STATE SENATE|GOVERNOR|LT GOVERNOR|LIEUTENANT GOVERNOR|ATTORNEY GENERAL|[A-Z ]+?)\s*(\d+)?(?:st|nd|rd|th)?\s*NC\s*$/i);
  if (!m) return null;
  return { candidate: m[1].trim(), office: m[2].trim().toUpperCase().replace(/^STATE /, "NC "), district: m[3] || null };
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map();
async function findByKey(key) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids, metadata").filter("external_ids->>internal_key", "eq", key).limit(1);
  if (error) throw error;
  if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids, metadata").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
}
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
  if (error) throw error;
  const ids = { ...(data.external_ids || {}) };
  for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
  const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: { ...(data.metadata || {}), ...(extraMeta || {}) } }).eq("id", id);
  if (upErr) throw upErr;
}
async function uniquePersonName(name) {
  const { data, error } = await supabase.from("entities").select("id").eq("type", "person").ilike("name", name).limit(1);
  if (error) throw error;
  return data && data.length ? `${name} (North Carolina)` : name;
}

async function ensurePayerEntity(p) {
  if (entityCache.has(p.internal_key)) return entityCache.get(p.internal_key);
  const existing = await findByKey(p.internal_key);
  let id;
  const meta = { nc_sbe_filer: true, ...(p.id ? { nc_sbe_org_group_id: p.id } : {}), ...(p.sboe_id ? { nc_sbe_id: p.sboe_id } : {}) };
  if (existing) { id = existing.id; await patchEntity(id, {}, meta); }
  else if (DRY) id = `dry:${p.internal_key}`;
  else {
    id = await upsertEntity({ name: p.entity_name || p.name, type: "pac", description: p.description, internal_key: p.internal_key,
      external_ids: { ...(p.fec ? { fec_committee_id: p.fec } : {}), ...(p.sboe_id ? { nc_sbe_id: p.sboe_id } : {}) },
      metadata: { state: "NC", sponsor: p.sponsor, study_role: "data_center_payer", ...meta }, sectors: p.sectors || [] });
  }
  entityCache.set(p.internal_key, id);
  return id;
}
async function ensureIndividualEntity(rec, rule) {
  const key = `nc_sbe_contributor:${slugify(rec.name)}|${slugify(rec.employer).slice(0, 40)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const nm = titleCase(rec.name), place = rec.city ? `${titleCase(rec.city)}, ${(rec.state || "NC").toUpperCase()}` : (rec.state ? `${rec.state.toUpperCase()} contributor` : "North Carolina contributor");
    const distinct = await resolveDistinctPerson({ name: nm, internal_key: key, place: { city: rec.city, state: rec.state },
      variants: [`${nm} (${place})`, `${nm} (${place}, ${titleCase(rec.employer || "no employer")})`] });
    id = distinct.id || await upsertEntity({ name: distinct.name, type: "person",
    description: `North Carolina campaign contributor; employer reported as "${rec.employer}"${rec.job ? `, ${rec.job}` : ""} (NC State Board of Elections).`,
    internal_key: key, metadata: { state: "NC", nc_sbe_employer: rec.employer, nc_sbe_profession: rec.job || null, nc_sbe_contributor_city: rec.city || null, nc_sbe_contributor_state: rec.state || null, employer_sponsor: rule.sponsor, source: "nc_sbe" }, sectors: rule.sectors });
  }
  entityCache.set(key, id);
  return id;
}
async function ensureCandidateEntity(info, committeeName, committeeId) {
  const key = `nc_sbe_candidate:${slugify(info.candidate)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  const meta = { state: "NC", nc_sbe_candidate_name: info.candidate, nc_sbe_committee_name: committeeName, ...(committeeId ? { nc_sbe_org_group_id: committeeId } : {}),
    nc_sbe_office: info.office || null, nc_sbe_district: info.district || null, nc_sbe_party: info.party || null, ...(info.role ? { role: info.role } : {}) };
  if (existing) id = existing.id;
  else if (info.entity_id) { id = info.entity_id; await patchEntity(id, { internal_key: key }, meta); }
  else if (DRY) id = `dry:${key}`;
  else id = await upsertEntity({ name: await uniquePersonName(info.candidate), type: "person",
    description: `North Carolina candidate${info.office ? ` for ${info.office}${info.district ? ` district ${info.district}` : ""}` : ""}${info.party ? ` (${info.party === "DEM" ? "Democrat" : info.party === "REP" ? "Republican" : info.party})` : ""}${info.role ? `; ${info.role}` : ""}; committee: ${committeeName} (NC State Board of Elections).`,
    internal_key: key, metadata: meta });
  entityCache.set(key, id);
  return id;
}
async function ensureCommitteeEntity(name) {
  const key = `nc_sbe_committee:${slugify(name)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await upsertEntity({ name, type: "pac", description: "North Carolina political committee; filer with the State Board of Elections.", internal_key: key, metadata: { state: "NC", nc_sbe_committee_name: name } });
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Attribution
// ---------------------------------------------------------------------------
function attributeContributor(rec) {
  const n = rec.name.toUpperCase();
  if (rec.is_org) {
    for (const r of ORG_RULES) if (r.re.test(n)) return { kind: "pac", rule: r };
    return { kind: "other_org" };
  }
  for (const r of EMPLOYER_RULES) if (r.re.test(rec.employer)) return { kind: "individual", rule: r };
  return { kind: "unmatched" };
}

function recFromCsv(r, side, committee) {
  const name = r["Name"] || "";
  return {
    side, committee_id: committee.id, committee_name: r["Committee Name"] || committee.name, sboe_id: r["Committee SBoE ID"] || committee.sboe_id,
    name, is_org: !/,/.test(name) && /PAC|COMMITTEE|COMM\b|ASSN|ASSOCIATION|INC\b|LLC|CORP|FUND|PARTY|CAUCUS|FOR NC|FOR SENATE|FOR HOUSE|CAMPAIGN|CITIZENS|FRIENDS|ELECT/i.test(name) || /^AGGREGATED/i.test(name),
    street: r["Street Line 1"] || "", city: r["City"] || "", state: r["State"] || "", zip: r["Zip Code"] || "",
    job: r["Profession/Job Title"] || "", employer: r["Employer's Name/Specific Field"] || "",
    trans_type: r["Transction Type"] || r["Transaction Type"] || "", report: r["Report Name"] || "",
    date: isoDate(r["Date Occured"] || r["Date Occurred"]), amount: Number(r["Amount"]), account: r["Account Code"] || "",
    payment: r["Form of Payment"] || "", purpose: r["Purpose"] || "", related: r["Candidate/Referendum Name"] || "", declaration: r["Declaration"] || "",
  };
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------
async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>nc_sbe_row_key").filter("metadata->>source", "eq", "nc_sbe").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.nc_sbe_row_key));
    if (!data || data.length < 1000) break;
  }
  // Rows a proofing migration archived as duplicates (qpq_proof_removed_donations,
  // migration 245: the same cheque on a later or amended report) count as
  // ingested, so a re-run does not put them back.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("qpq_proof_removed_donations").select("metadata->>nc_sbe_row_key").filter("metadata->>source", "eq", "nc_sbe").range(from, from + 999);
    if (error) { console.warn(`  qpq_proof_removed_donations not read (${error.message}); archived duplicates could be re-inserted`); break; }
    for (const d of data || []) keys.add(String(d.nc_sbe_row_key));
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function run() {
  console.log(`NC SBE contributions${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; since ${DATE_FROM}`);
  const counts = { recipient_rows: 0, payer_rows: 0, payer_dropped_dup: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped_other: 0, skipped_unmatched: 0, skipped_nonstudy_payer: 0 };
  const byPayer = new Map();
  const add = (label, year, recipient, amount) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() });
    const s = byPayer.get(label); s.total += amount; s.n++;
    s.byYear.set(year, (s.byYear.get(year) || 0) + amount); s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount);
  };
  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} nc_sbe rows already in the database`);
  const rowsOut = []; // {rec, donorId, recipientId, type, label, extra}

  // 1. Recipient side: receipts of every study committee, payer-attributed only.
  const recipientSeen = []; // for payer-side dedupe: {candidate, amount, date}
  const studyTotals = new Map();
  for (const [idStr, info] of Object.entries(STUDY_COMMITTEES)) {
    const id = Number(idStr);
    const hits = await committeeSearch(info.candidate.split(" ").pop());
    const hit = hits.find((h) => h.OrgGroupID === id);
    const committee = { id, name: hit ? hit.OrgName.replace(/\s*\(.*$/, "") : info.candidate, sboe_id: null };
    const csvs = await exportTransactions(committee, "rec");
    const seenKeys = new Set();
    const rows = csvs.flatMap((csv) => parseCsv(csv)).map((r) => recFromCsv(r, "rec", committee))
      .filter((r) => inRange(r.date) && Number.isFinite(r.amount) && r.amount > 0)
      .filter((r) => { const k = [r.name, r.date, r.amount, r.report, r.employer, r.trans_type].join("|"); if (seenKeys.has(k)) return false; seenKeys.add(k); return true; });
    if (rows.length) committee.sboe_id = rows[0].sboe_id;
    const docs = await documentIndex(committee);
    const total = rows.reduce((a, r) => a + r.amount, 0);
    studyTotals.set(`${info.candidate} [${id}]`, { rows: rows.length, total, partial: Boolean(committee.partial) });
    for (const rec of rows) {
      const attr = attributeContributor(rec);
      if (attr.kind === "other_org") { counts.skipped_other++; continue; }
      if (attr.kind === "unmatched") { counts.skipped_unmatched++; continue; }
      let donorId, type, label;
      if (attr.kind === "pac") {
        const payer = attr.rule.payer ? PAYER_COMMITTEES.find((p) => p.id === attr.rule.payer) : { internal_key: attr.rule.key, entity_name: attr.rule.name, sponsor: attr.rule.sponsor, sectors: attr.rule.sectors, description: `${attr.rule.sponsor} as it appears on North Carolina committee receipts (NC State Board of Elections).` };
        donorId = await ensurePayerEntity(payer); type = "pac"; label = payer.entity_name || payer.name;
      } else { donorId = await ensureIndividualEntity(rec, attr.rule); type = "individual"; label = `${attr.rule.sponsor} employees (by employer field)`; }
      const recipientId = await ensureCandidateEntity(info, committee.name, id);
      const doc = docs.get(rec.report);
      recipientSeen.push({ candidate: info.candidate, amount: rec.amount, date: rec.date });
      counts.recipient_rows++;
      add(label, Number(rec.date.slice(0, 4)), info.candidate, rec.amount);
      rowsOut.push({ rec, donorId, recipientId, type, label: LABEL_RECIPIENT, reported_by: "recipient", doc, candidate: info, committee,
        extra: attr.kind === "pac" ? { payer_key: attr.rule.payer ? PAYER_COMMITTEES.find((p) => p.id === attr.rule.payer).internal_key : attr.rule.key, sponsor: attr.rule.sponsor || PAYER_COMMITTEES.find((p) => p.id === attr.rule.payer).sponsor } : { employer_sponsor: attr.rule.sponsor } });
    }
  }

  // 2. Payer side: the payer PACs' own "Cont to Other Comm" expenditures.
  for (const p of PAYER_COMMITTEES) {
    const csvs = await exportTransactions(p, "exp");
    const rows = csvs.flatMap((csv) => parseCsv(csv)).map((r) => recFromCsv(r, "exp", p)).filter((r) => inRange(r.date) && Number.isFinite(r.amount) && r.amount > 0 && /Cont to Other Comm|Contribution/i.test(r.trans_type));
    const docs = await documentIndex(p);
    const donorId = await ensurePayerEntity(p);
    for (const rec of rows) {
      const parsed = parsePurpose(rec.purpose);
      const candidate = parsed ? parsed.candidate : null;
      const studyMatch = candidate && Array.from(STUDY_NAMES).find((n) => slugify(n).includes(slugify(candidate.split(" ").pop())) && slugify(n).startsWith(slugify(candidate.split(" ")[0]).slice(0, 3)));
      if (studyMatch) {
        const d = new Date(rec.date + "T00:00:00Z").getTime();
        const twin = recipientSeen.find((s) => s.candidate === studyMatch && s.amount === rec.amount && Math.abs(new Date(s.date + "T00:00:00Z").getTime() - d) <= 21 * 86400000);
        if (twin) { counts.payer_dropped_dup++; continue; }
      }
      let recipientId, recipientLabel;
      if (parsed) {
        const info = studyMatch ? Object.values(STUDY_COMMITTEES).find((s) => s.candidate === studyMatch) : { candidate: parsed.candidate, office: parsed.office, district: parsed.district };
        recipientId = await ensureCandidateEntity(info, rec.name, null); recipientLabel = info.candidate;
      } else { recipientId = await ensureCommitteeEntity(rec.name); recipientLabel = rec.name; }
      counts.payer_rows++;
      add(p.entity_name || p.name, Number(rec.date.slice(0, 4)), recipientLabel, rec.amount);
      rowsOut.push({ rec, donorId, recipientId, type: "pac", label: LABEL_PAYER, reported_by: "payer committee", doc: docs.get(rec.report), committee: p, candidate: parsed, extra: { payer_key: p.internal_key, sponsor: p.sponsor } });
    }
  }

  // 3. Write
  for (const o of rowsOut) {
    const rec = o.rec;
    const rowKey = crypto.createHash("sha1").update([rec.side, rec.committee_id, rec.name, rec.date, rec.amount, rec.report, rec.purpose, rec.trans_type].join("|")).digest("hex").slice(0, 20);
    const row = {
      donor_id: o.donorId, recipient_id: o.recipientId, amount: rec.amount, date: rec.date, cycle: null, type: o.type,
      source_url: o.doc ? o.doc.url : `${BASE}/CFOrgLkup/DocumentGeneralResult?sid=${encodeURIComponent(rec.sboe_id || "")}&ogid=${rec.committee_id}`,
      metadata: {
        source: "nc_sbe", state: "NC", methodology_label: o.label, reported_by: o.reported_by, nc_sbe_row_key: rowKey, nc_sbe_side: rec.side,
        nc_sbe_filing_committee: rec.committee_name, nc_sbe_filing_committee_id: rec.committee_id, nc_sbe_filing_sboe_id: rec.sboe_id,
        nc_sbe_name: rec.name, nc_sbe_is_org: rec.is_org, nc_sbe_city: rec.city || null, nc_sbe_state: rec.state || null, nc_sbe_zip: rec.zip || null,
        nc_sbe_profession: rec.job || null, nc_sbe_employer: rec.employer || null, nc_sbe_transaction_type: rec.trans_type, nc_sbe_report_name: rec.report,
        nc_sbe_account_code: rec.account || null, nc_sbe_form_of_payment: rec.payment || null, nc_sbe_purpose: rec.purpose || null, nc_sbe_declaration: rec.declaration || null,
        ...(o.doc ? { nc_sbe_document_id: o.doc.did, nc_sbe_document_amended: o.doc.doc.IsAmendment === "Y", nc_sbe_document_period: `${o.doc.doc.PeriodStartDate}-${o.doc.doc.PeriodEndDate}` } : { nc_sbe_document_id: null, source_note: "report image not matched; source_url is the committee's document list" }),
        ...(o.candidate ? { nc_sbe_candidate_name: o.candidate.candidate, nc_sbe_office: o.candidate.office || null, nc_sbe_district: o.candidate.district || null, ...(o.candidate.party ? { nc_sbe_party: o.candidate.party } : {}) } : {}),
        ...o.extra, year: Number(rec.date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(rowKey)) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  console.log(`\nrecipient-side rows ${counts.recipient_rows}, payer-side rows ${counts.payer_rows} (${counts.payer_dropped_dup} dropped as recipient-side twins); skipped ${counts.skipped_other} other organizations and ${counts.skipped_unmatched} individuals outside the payer employers`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log("\n=== Study committees: receipts since " + DATE_FROM + " (all contributors, for context; only payer-attributed rows are ingested) ===");
  for (const [k, v] of studyTotals) console.log(`  ${k}: ${v.rows} rows, $${v.total.toLocaleString()}${v.partial ? " (payer-pattern exports only; the full list timed out server-side)" : ""}`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    console.log(`  top recipients: ${Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  return rowsOut;
}

async function reconcile(rowsOut) {
  console.log(`\n=== Reconciliation: EPI (Mar 24, 2026) $5,000 from Duke Energy's PAC to each of the three override Democrats, dated Jan 5, 2026 ===`);
  let rows = [];
  if (rowsOut) rows = rowsOut.filter((o) => o.reported_by === "recipient" && o.type === "pac" && /duke/i.test(o.label || "") || (o.extra && o.extra.payer_key === "pac_duke_energy")).map((o) => ({ candidate: o.candidate && o.candidate.candidate, amount: o.rec.amount, date: o.rec.date, name: o.rec.name, report: o.rec.report }));
  else {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount, date, metadata").filter("metadata->>source", "eq", "nc_sbe").filter("metadata->>payer_key", "eq", "pac_duke_energy").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) rows.push({ candidate: d.metadata.nc_sbe_candidate_name, amount: Number(d.amount), date: d.date, name: d.metadata.nc_sbe_name, report: d.metadata.nc_sbe_report_name });
      if (!data || data.length < 1000) break;
    }
  }
  for (const c of EPI_CHECKS) {
    const hits = rows.filter((r) => r.candidate === c.candidate && r.amount === c.amount && r.date >= "2025-12-20" && r.date <= "2026-02-15");
    console.log(`  ${c.candidate}: ${hits.length ? hits.map((h) => `$${h.amount.toLocaleString()} received ${h.date} from "${h.name}" (${h.report})`).join("; ") + " -> MATCH (receipt date; EPI's Jan 5 is the PAC's disbursement date)" : "NO ROW FOUND"}`);
  }
  console.log(`  EPI: ${EPI_URL}`);
}

async function main() {
  let rowsOut = null;
  if (!RECONCILE_ONLY) rowsOut = await run();
  await reconcile(rowsOut);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
