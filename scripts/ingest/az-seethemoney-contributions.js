// scripts/ingest/az-seethemoney-contributions.js
//
// Arizona state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): Pinnacle West / APS and Salt River Project
// committees and employees, the Data Center Coalition, the hyperscalers and
// Beale Infrastructure (Project Blue), giving to Arizona candidates and
// committees from 2023 on, plus the money of the politicians in the chain
// (Gov. Hobbs, the Corporation Commissioners and 2026 ACC candidates, the
// sponsors of the 2026 budget bill that paused the exemption).
//
// SOURCE. The Secretary of State's "See The Money" portal
// (https://seethemoney.az.gov), an ASP.NET MVC app. Its Advanced Search
// (/Reporting/AdvancedSearch) is a DataTables server-side grid; the grid's
// request is reproducible without a browser (probed 2026-10-14, no
// challenge, no login):
//
//   POST https://seethemoney.az.gov/Reporting/AdvancedSearch/?CategoryType=Income
//        &JurisdictionId=0&CycleId=<id~begin~end>&StartDate=YYYY-MM-DD&EndDate=YYYY-MM-DD
//        &FilerName=&FilerId=&BallotName=&BallotMeasureId=&FilerTypeId=&OfficeTypeId=
//        &OfficeId=&PartyId=&ContributorName=<substring>&VendorName=&StateId=&City=
//        &Employer=<substring>&Occupation=&CandidateName=
//   body: draw=1&start=<offset>&length=<n>&search[value]=&order[0][column]=0&order[0][dir]=asc
//   -> {"draw","recordsTotal","recordsFiltered","data":[{TransactionDate,
//       CommitteeID, CommitteeName, Amount, TransactionName, TransactionType,
//       Occupation, Employer, City, State, ZipCode, FilerName ("Last, First"
//       for a candidate committee, "" for a PAC/party), ...}]}
//
// CycleId values come from the page's <select>: 43 = 2024 cycle
// (2023-01-01..2024-12-31), 44 = 2026 cycle (2025-01-01..2026-12-31).
// ContributorName / Employer / FilerName are case-insensitive substring
// filters ("Meta" also matches "Metal"), so every result is re-checked
// against a regex here. /Reporting/ExportReport/?<same query>&ExportOptions=CSV
// returns the same rows as UTF-16 CSV; the JSON is used because it carries
// the CommitteeID.
//
// Per-committee citation: the Explore page for the recipient committee,
//   https://seethemoney.az.gov/Reporting/Explore#JurisdictionId=0|Page=20|startYear=<y>|endYear=<y>|entityId=<CommitteeID>|TablePage=1|TableLength=10
// and the Advanced Search hash that reproduces the query is kept in
// metadata.az_sos_query_url.
//
// WHAT IS PULLED.
//   1. Payer committees and corporate rows, every recipient: the
//      ContributorName queries below, filtered by regex and by
//      TransactionType (PAC / corporate / party contributions).
//   2. Employees by employer field, every recipient, at --employee-floor
//      ($200, as the Ohio pull) or more: an unrestricted "APS" employer
//      search returns 33,000 rows, nearly all payroll deductions of $10-$50
//      into APS's own PAC; the amount floor (the form's LowAmount field)
//      leaves the executives' cheques. A FilerName x Employer loop over the
//      study recipients was tried first and ran at ~40 s a query.
//   3. Every contribution of --recipient-floor ($2,500) or more to a study
//      recipient, whoever gave it (FilerName query with LowAmount, the
//      form's amount-range field; "Multiple Contributors" aggregate lines
//      are dropped). FilerName is queried by surname because a value with a
//      comma returns nothing; the full "Last, First" is matched client-side.
//   A sponsor's own committee as recipient (payroll deductions into the
//   Pinnacle West PAC, Microsoft's transfers to MSVPAC) is dropped.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.az_sos_row_key:
//   donor_id      payer entity (existing FEC rows for Pinnacle West's and
//                 SRP's federal PACs are NOT reused: the Arizona committees
//                 are state-registered PACs of the same sponsors, keyed
//                 az_sos_contributor:<slug>), a person row for an employee
//                 (az_sos_contributor:<slug name>|<slug employer>), or a
//                 person / organisation row for a recipient-set donor.
//   recipient_id  a person entity for the candidate (az_sos_candidate:<slug
//                 of FilerName>, so a candidate's several committees share
//                 one person), else a pac entity (az_sos_committee:<CommitteeID>).
//   type          'pac' / 'corporate' / 'individual' from TransactionType.
//   metadata      source = 'az_sos', methodology_label, the row fields, the
//                 query, year.
//
// Usage:
//   node scripts/ingest/az-seethemoney-contributions.js --dry-run
//   node scripts/ingest/az-seethemoney-contributions.js
//   node scripts/ingest/az-seethemoney-contributions.js --cache-dir /tmp/az-stm --delay-ms 1500 --recipient-floor 5000 --employee-floor 200

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { supabase, sleep, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "az-seethemoney-cache"));
const DELAY_MS = Number(argVal("--delay-ms", "800"));
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "2500"));
const EMPLOYEE_FLOOR = Number(argVal("--employee-floor", "200"));
const DATE_FROM = argVal("--date-from", "2023-01-01");
const INGESTED_AT = new Date().toISOString();
const BASE = "https://seethemoney.az.gov";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const METHOD_LABEL = "Arizona state campaign contributions (See The Money, reported by recipient)";

const CYCLES = [
  { id: "43", value: "43~1/1/2023 12:00:00 AM~12/31/2024 11:59:59 PM", start: "2023-01-01", end: "2024-12-31", years: [2023, 2024] },
  { id: "44", value: "44~1/1/2025 12:00:00 AM~12/31/2026 11:59:59 PM", start: "2025-01-01", end: "2026-12-31", years: [2025, 2026] },
];

// Committee contributors: query substring -> regex that the TransactionName
// must match, and the entity the row belongs to.
const PAYERS = [
  { query: "Pinnacle", key: "pinnacle_west_pac", internal_key: "az_sos_contributor:pinnacle-west-capital-corporation-pac",
    re: /^pinnacle west/i, name: "Pinnacle West Capital Corporation PAC (Arizona)", type: "pac", sectors: ["utilities"], sponsor: "Pinnacle West / APS",
    description: "Pinnacle West Capital Corporation's political action committee as it gives to Arizona state candidates and parties (Arizona SOS filer; also filed as 'Pinnacle West PAC' and 'PINNACLE WEST CAP CORP PAC FORMERLY AZ PUBLIC SERVICE CO PAC (APS)'). Pinnacle West is the parent of Arizona Public Service." },
  { query: "Arizona Public Service", key: "aps_corporate", internal_key: "az_sos_contributor:arizona-public-service",
    re: /^arizona public service|^aps$|^aps -|^aps\b.*(company|co\.?)$/i, name: "Arizona Public Service Company (corporate)", type: "organization", sectors: ["utilities"], sponsor: "Pinnacle West / APS",
    description: "Arizona Public Service Company giving corporate money to Arizona committees (Arizona bars corporate gifts to candidates; these rows go to PACs, parties and ballot committees)." },
  { query: "Salt River", key: "srp_pac", internal_key: "az_sos_contributor:salt-river-project-political-involvement-committee",
    re: /^salt river (project|valley)(?!.*pima)/i, name: "Salt River Project Political Involvement Committee (SRPPIC, Arizona)", type: "pac", sectors: ["utilities"], sponsor: "Salt River Project",
    description: "Salt River Project's political involvement committee as it gives to Arizona state candidates (Arizona SOS filer; also filed as 'Salt River Project PAC' and 'SALT RIVER VALLEY WATER USERS ASSN POLITICAL INVOLVEMENT COMMITTEE')." },
  { query: "SRP", key: "srp_pac", internal_key: "az_sos_contributor:salt-river-project-political-involvement-committee", re: /^srp\b.*(pac|pic|political)|^srppic/i, alias_of: "srp_pac" },
  { query: "Data Center", key: "data_center_coalition", internal_key: "az_sos_contributor:data-center-coalition", re: /data center coalition/i,
    name: "Data Center Coalition (Arizona filer)", type: "pac", sectors: ["tech_ai"], sponsor: "Data Center Coalition", description: "The Data Center Coalition as it files with the Arizona Secretary of State." },
  { query: "Microsoft", key: "microsoft_pac", internal_key: "fec_committee:C00227546", fec_id: "C00227546", re: /^microsoft/i,
    name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Microsoft", description: "Microsoft's federal PAC (FEC C00227546)." },
  { query: "Google", key: "google_pac", internal_key: "fec_committee:C00428623", fec_id: "C00428623", re: /^google|^alphabet/i,
    name: "GOOGLE LLC NETPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Google", description: "Google's federal PAC (FEC C00428623)." },
  { query: "Amazon", key: "amazon_pac", internal_key: "fec_committee:C00360354", fec_id: "C00360354", re: /^amazon/i,
    name: "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND (AMAZON PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Amazon", description: "Amazon's federal PAC (FEC C00360354)." },
  { query: "Meta", key: "meta_pac", internal_key: "pac_meta", fec_id: "C00502906", re: /^meta platforms|^facebook/i,
    name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], sponsor: "Meta", description: "Meta's federal PAC (FEC C00502906)." },
  { query: "Oracle", key: "oracle_pac", internal_key: "fec_committee:C00323048", fec_id: "C00323048", re: /^oracle/i,
    name: "ORACLE AMERICA, INC. POLITICAL ACTION COMMITTEE (ORACLE PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Oracle", description: "Oracle's federal PAC (FEC C00323048)." },
  { query: "Beale", key: "beale", internal_key: "az_sos_contributor:beale-infrastructure", re: /^beale infrastructure/i,
    name: "Beale Infrastructure", type: "organization", sectors: ["tech_ai"], sponsor: "Beale Infrastructure", description: "Beale Infrastructure, the developer of Project Blue (Tucson / Pima County), as it files with the Arizona Secretary of State." },
];
const COMMITTEE_TX_TYPES = /^contributions from (pacs|corps and llcs|parties|political parties)/i;
// Receipt types that are contributions. The portal also lists loans, refunds,
// interest, "Non-Contribution Income", $5 qualifying contributions and
// Clean Elections public funding ("Receive CCEC Funding"), none of which is
// a donor's gift; the Corporation Commission candidates run on Clean
// Elections money, which is tallied separately in the run log.
const CONTRIBUTION_TX_RE = /^(contribution from individuals|contributions from (pacs|corps and llcs|parties|political parties|candidate committees)|in-kind cont\. from individual|contribution from candidate or family|in-state contributions)/i;

// Employees by employer: substring query -> regex on Employer, sponsor label.
const EMPLOYERS = [
  { query: "Pinnacle West", re: /pinnacle west/i, sponsor: "Pinnacle West / APS", sectors: ["utilities"] },
  { query: "Arizona Public Service", re: /arizona public service/i, sponsor: "Pinnacle West / APS", sectors: ["utilities"] },
  { query: "APS", re: /^aps$|^aps\b[ -]|\(aps\)|\baps\b.*(company|co\b|energy|corp)/i, sponsor: "Pinnacle West / APS", sectors: ["utilities"] },
  { query: "Salt River", re: /salt river (project|valley)/i, sponsor: "Salt River Project", sectors: ["utilities"] },
  { query: "SRP", re: /^srp$|^srp\b[ -]|\(srp\)/i, sponsor: "Salt River Project", sectors: ["utilities"] },
  { query: "Microsoft", re: /microsoft/i, sponsor: "Microsoft", sectors: ["tech_ai"] },
  { query: "Google", re: /google|alphabet/i, sponsor: "Google", sectors: ["tech_ai"] },
  { query: "Amazon", re: /amazon|\baws\b/i, sponsor: "Amazon", sectors: ["tech_ai"] },
  { query: "Meta", re: /^meta$|^meta\b[ ,]|meta platforms|facebook/i, sponsor: "Meta", sectors: ["tech_ai"] },
  { query: "Oracle", re: /oracle/i, sponsor: "Oracle", sectors: ["tech_ai"] },
  { query: "Beale", re: /beale/i, sponsor: "Beale Infrastructure", sectors: ["tech_ai"] },
  { query: "Data Center", re: /data center/i, sponsor: "data center industry (employer field)", sectors: ["tech_ai"] },
];

// Study recipients: FilerName substring as See The Money spells it ->
// the person. Committee ids were read from the portal on 2026-10-14.
const STUDY_RECIPIENTS = [
  { filer: "Hobbs, Katie", candidate: "Katie Hobbs", role: "Governor of Arizona (D); signed HB 4168 (Laws 2026, Ch. 140) pausing new data center exemption applications, June 13, 2026", committee_ids: [201800057] },
  { filer: "THOMPSON, KEVIN", candidate: "Kevin Thompson", role: "Arizona Corporation Commissioner (R), chair; 2026 candidate", committee_ids: [101859] },
  { filer: "Myers, Nick", candidate: "Nick Myers", role: "Arizona Corporation Commissioner (R); lost the 2026 primary", committee_ids: [100484] },
  { filer: "Marquez Peterson", candidate: "Lea Marquez Peterson", role: "Arizona Corporation Commissioner (R)", committee_ids: [] },
  { filer: "Walden, Rachel", candidate: "Rachel Walden", role: "Arizona Corporation Commissioner (R), elected 2024", committee_ids: [] },
  { filer: "Lopez, Rene", candidate: "Rene Lopez", role: "Arizona Corporation Commissioner (R), elected 2024", committee_ids: [] },
  { filer: "Heap, Ralph", candidate: "Ralph Heap", role: "Arizona House member (R); 2026 Corporation Commission candidate", committee_ids: [101945, 101617] },
  { filer: "Pratte, Clara", candidate: "Clara Pratte", role: "2026 Arizona Corporation Commission candidate (D)", committee_ids: [101905] },
  { filer: "Hill, Jonathon", candidate: "Jonathon Hill", role: "2026 Arizona Corporation Commission candidate (D)", committee_ids: [100699] },
  { filer: "Cease, Michael", candidate: "Mike Cease", role: "2026 Arizona Corporation Commission candidate (Green)", committee_ids: [102220] },
  { filer: "Livingston, David", candidate: "David Livingston", role: "Arizona House member (R), Appropriations chair; prime sponsor of HB 4168 (2026 taxation omnibus with the data center exemption pause)", committee_ids: [201600197] },
  { filer: "Farnsworth, David", candidate: "David Farnsworth", role: "Arizona Senate member (R); prime sponsor of SB 1861, the Senate companion of HB 4168", committee_ids: [] },
  { filer: "Petersen, Warren", candidate: "Warren Petersen", role: "President of the Arizona Senate (R), 2026 budget negotiator", committee_ids: [201600171] },
  { filer: "MONTENEGRO, STEVE", candidate: "Steve Montenegro", role: "Speaker of the Arizona House (R), 2026 budget negotiator; HB 4168 co-sponsor", committee_ids: [100932] },
  { filer: "Carbone, Michael", candidate: "Michael Carbone", role: "Arizona House member (R); HB 4168 co-sponsor", committee_ids: [] },
  { filer: "Carter, Neal", candidate: "Neal Carter", role: "Arizona House member (R); HB 4168 co-sponsor; sponsor of HB 2820 (2026) to repeal the exemption", committee_ids: [] },
  { filer: "Willoughby, Julie", candidate: "Julie Willoughby", role: "Arizona House member (R); HB 4168 co-sponsor", committee_ids: [101383] },
];


// A sponsor's own committee as a recipient (Pinnacle West employees' payroll
// deductions into the Pinnacle West PAC, Microsoft's administrative transfers
// to MSVPAC) is the committee's funding, not political giving to a candidate.
const OWN_COMMITTEE_RE = {
  "Pinnacle West / APS": /pinnacle west|arizona public service|\baps\b/i,
  "Salt River Project": /salt river|\bsrp\b/i,
  "Microsoft": /microsoft/i, "Google": /google|alphabet|netpac/i, "Amazon": /amazon/i, "Meta": /meta platforms|facebook/i, "Oracle": /oracle/i,
  "Beale Infrastructure": /beale/i, "Data Center Coalition": /data center coalition/i,
};
function isOwnCommittee(committeeName, sponsor) {
  const re = OWN_COMMITTEE_RE[sponsor];
  return Boolean(re && re.test(String(committeeName || "")));
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
let cookie = "";
async function primeSession() {
  const r = await fetch(`${BASE}/Reporting/AdvancedSearch/`, { headers: { "User-Agent": UA } });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(/,(?=\s*\w+=)/).map((c) => c.split(";")[0]).join("; ");
}
function cacheName(parts) { return crypto.createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 24) + ".json"; }

async function searchAll(cycle, { contributor = "", employer = "", filer = "", lowAmount = "" }) {
  const file = path.join(CACHE_DIR, cacheName([cycle.id, contributor, employer, filer, lowAmount]));
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const qs = new URLSearchParams({
    CategoryType: "Income", JurisdictionId: "0", CycleId: cycle.value, StartDate: cycle.start, EndDate: cycle.end,
    FilerName: filer, FilerId: "", BallotName: "", BallotMeasureId: "", FilerTypeId: "", OfficeTypeId: "", OfficeId: "", PartyId: "",
    ContributorName: contributor, VendorName: "", StateId: "", City: "", Employer: employer, Occupation: "", CandidateName: "",
    LowAmount: lowAmount === "" ? "" : String(lowAmount), HighAmount: "",
  }).toString();
  const url = `${BASE}/Reporting/AdvancedSearch/?${qs}`;
  const rows = [];
  let total = null;
  for (let start = 0; ; start += 500) {
    const body = `draw=1&start=${start}&length=500&search%5Bvalue%5D=&order%5B0%5D%5Bcolumn%5D=0&order%5B0%5D%5Bdir%5D=asc`;
    const r = await fetch(url, { method: "POST", headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Referer: `${BASE}/Reporting/AdvancedSearch/`, ...(cookie ? { Cookie: cookie } : {}) }, body });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    const j = await r.json();
    total = j.recordsTotal;
    rows.push(...(j.data || []));
    await sleep(DELAY_MS);
    if (!j.data || j.data.length < 500 || rows.length >= total) break;
  }
  const out = { url, hash_url: `${BASE}/Reporting/AdvancedSearch#${qs.replace(/&/g, "|")}`, total, rows };
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

function isoDate(msDate) {
  const m = String(msDate).match(/\/Date\((-?\d+)\)\//);
  if (!m) return null;
  // The portal stores midnight Arizona time; take the UTC date of the stamp plus 7h.
  return new Date(Number(m[1]) + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function slugify(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function personDisplay(filerOrName) {
  // "Hobbs, Katie" -> "Katie Hobbs"; "THOMPSON, KEVIN" -> "Kevin Thompson"
  const m = String(filerOrName).trim().match(/^([^,]+),\s*(.+)$/);
  const tc = (s) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bMc([a-z])/g, (x, c) => `Mc${c.toUpperCase()}`);
  return m ? `${tc(m[2].trim())} ${tc(m[1].trim())}` : tc(String(filerOrName).trim());
}
function rowKey(r) {
  return crypto.createHash("sha1").update([r.CommitteeID, isoDate(r.TransactionDate), r.Amount, r.TransactionName, r.TransactionType, r.Employer || "", r.City || "", r.ZipCode || ""].join("|")).digest("hex").slice(0, 20);
}
function txType(r) {
  const t = String(r.TransactionType || "");
  if (/corps and llcs/i.test(t)) return "corporate";
  if (/from pacs|from parties|political parties/i.test(t)) return "pac";
  return "individual";
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map();
async function findByKey(key) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids").filter("external_ids->>internal_key", "eq", key).limit(1);
  if (error) throw error;
  if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
}
async function findByFecId(fecId) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids").filter("external_ids->>fec_committee_id", "eq", fecId).eq("type", "pac").limit(1);
  if (error) throw error;
  return data && data.length ? data[0] : null;
}
async function uniqueName(name, type) {
  const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
  if (error) throw error;
  return data && data.length ? `${name} (Arizona)` : name;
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
async function ensurePayerEntity(p) {
  if (entityCache.has(p.internal_key)) return entityCache.get(p.internal_key);
  let existing = await findByKey(p.internal_key);
  if (!existing && p.fec_id) existing = await findByFecId(p.fec_id);
  let id;
  if (existing) { id = existing.id; await patchEntity(id, existing.external_ids && existing.external_ids.internal_key ? {} : { internal_key: p.internal_key }, { az_sos_filer: true, study_role: "data_center_payer" }); }
  else if (DRY) id = `dry:${p.internal_key}`;
  else id = await upsertEntity({ name: p.name, type: p.type, description: p.description, internal_key: p.internal_key, external_ids: p.fec_id ? { fec_committee_id: p.fec_id } : {}, metadata: { state: "AZ", az_sos_filer: true, sponsor: p.sponsor, study_role: "data_center_payer", source: "az_sos" }, sectors: p.sectors });
  entityCache.set(p.internal_key, id);
  return id;
}
async function ensureEmployeeEntity(r, rule) {
  const key = `az_sos_contributor:${slugify(r.TransactionName)}|${slugify(r.Employer).slice(0, 40)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await upsertEntity({ name: await uniqueName(personDisplay(r.TransactionName), "person"), type: "person", description: `Arizona campaign contributor; employer reported as "${r.Employer}"${r.Occupation ? `, occupation "${r.Occupation}"` : ""} (Arizona Secretary of State, See The Money).`, internal_key: key, metadata: { state: "AZ", az_sos_employer: r.Employer, az_sos_occupation: r.Occupation || null, az_sos_contributor_city: r.City || null, employer_sponsor: rule.sponsor, source: "az_sos" }, sectors: rule.sectors });
  entityCache.set(key, id);
  return id;
}
async function ensureOtherDonor(r) {
  const t = txType(r);
  const key = `az_sos_contributor:${slugify(r.TransactionName)}|${slugify(r.City || "")}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const type = t === "individual" ? "person" : t === "pac" ? "pac" : "organization";
    id = await upsertEntity({ name: await uniqueName(t === "individual" ? personDisplay(r.TransactionName) : r.TransactionName.trim(), type), type, description: `Arizona campaign contributor (${r.TransactionType}${r.Employer ? `; employer "${r.Employer}"` : ""}${r.City ? `; ${r.City}, ${r.State || ""}` : ""}); Arizona Secretary of State, See The Money.`, internal_key: key, metadata: { state: "AZ", az_sos_transaction_type: r.TransactionType, az_sos_employer: r.Employer || null, az_sos_occupation: r.Occupation || null, az_sos_contributor_city: r.City || null, source: "az_sos" } });
  }
  entityCache.set(key, id);
  return id;
}
const recipientCache = new Map();
async function resolveRecipient(r, cycle) {
  const cid = String(r.CommitteeID);
  if (recipientCache.has(cid)) return recipientCache.get(cid);
  const study = STUDY_RECIPIENTS.find((s) => s.committee_ids.includes(Number(cid)) || (r.FilerName && r.FilerName.toLowerCase().includes(s.filer.toLowerCase())));
  let result;
  const exploreUrl = `${BASE}/Reporting/Explore#JurisdictionId=0|Page=20|startYear=${cycle.years[0]}|endYear=${cycle.years[1]}|entityId=${cid}|TablePage=1|TableLength=10`;
  if (r.FilerName && r.FilerName.trim()) {
    const display = study ? study.candidate : personDisplay(r.FilerName);
    const key = `az_sos_candidate:${slugify(display)}`;
    let id = entityCache.get(key);
    if (!id) {
      const existing = await findByKey(key);
      if (existing) { id = existing.id; await patchEntity(id, {}, { [`az_sos_committee_${cid}`]: r.CommitteeName }); }
      else if (DRY) id = `dry:${key}`;
      else id = await upsertEntity({ name: await uniqueName(display, "person"), type: "person", description: `Arizona candidate${study ? `; ${study.role}` : ""}; committee: ${r.CommitteeName.trim()} (Arizona SOS committee id ${cid}).`, internal_key: key, external_ids: { az_sos_committee_id: cid }, metadata: { state: "AZ", az_sos_filer_name: r.FilerName, az_sos_committee_id: cid, az_sos_committee_name: r.CommitteeName.trim(), ...(study ? { role: study.role } : {}), source: "az_sos" } });
      entityCache.set(key, id);
    }
    result = { kind: "candidate", entity_id: id, candidate: display, study, exploreUrl };
  } else {
    const key = `az_sos_committee:${cid}`;
    let id = entityCache.get(key);
    if (!id) {
      const existing = await findByKey(key);
      if (existing) id = existing.id;
      else if (DRY) id = `dry:${key}`;
      else id = await upsertEntity({ name: await uniqueName(r.CommitteeName.trim(), "pac"), type: "pac", description: `Arizona political committee (Arizona SOS committee id ${cid}).`, internal_key: key, external_ids: { az_sos_committee_id: cid }, metadata: { state: "AZ", az_sos_committee_id: cid, az_sos_committee_name: r.CommitteeName.trim(), source: "az_sos" } });
      entityCache.set(key, id);
    }
    result = { kind: "committee", entity_id: id, candidate: null, study: null, exploreUrl };
  }
  recipientCache.set(cid, result);
  return result;
}

async function loadIngestedKeys() {
  // Ordered offset pages. An unordered .range() page is unstable and dropped a
  // third of the keys on a re-run (Tennessee, 2026-10-14; the twins were
  // deleted by key), and a keyset scan over the whole donations table filtered
  // by source hits the statement timeout; the per-source set is a few
  // thousand rows, so ordered offset pages are cheap. Stops on an empty page.
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id, metadata->>az_sos_row_key")
      .filter("metadata->>source", "eq", "az_sos").order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.az_sos_row_key));
    if (!data || data.length === 0) break;
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function run() {
  await primeSession();
  const picked = new Map(); // row_key -> { r, cycle, attribution }
  const take = (r, cycle, attr) => { const k = rowKey(r); if (!picked.has(k)) picked.set(k, { r, cycle, attr, row_key: k }); };
  const queryLog = [];
  const ccec = new Map(); // candidate -> Clean Elections public funding seen (not ingested)

  for (const cycle of CYCLES) {
    for (const p of PAYERS) {
      const res = await searchAll(cycle, { contributor: p.query });
      let kept = 0;
      for (const r of res.rows) {
        if (!p.re.test(String(r.TransactionName || "").trim())) continue;
        if (!COMMITTEE_TX_TYPES.test(r.TransactionType || "") && !/^pac$/i.test(r.Employer || "")) continue;
        if (isOwnCommittee(r.CommitteeName, p.sponsor || (p.alias_of && PAYERS.find((q) => q.key === p.alias_of).sponsor))) continue; // the sponsor funding its own PAC
        const payer = p.alias_of ? PAYERS.find((q) => q.key === p.alias_of) : p;
        take(r, cycle, { kind: "payer", payer, query: res.hash_url });
        kept++;
      }
      queryLog.push(`cycle ${cycle.id} ContributorName=${p.query}: ${res.total} rows, ${kept} kept`);
    }
    for (const e of EMPLOYERS) {
      const res = await searchAll(cycle, { employer: e.query, lowAmount: EMPLOYEE_FLOOR });
      let kept = 0;
      for (const r of res.rows) {
        if (!e.re.test(String(r.Employer || ""))) continue;
        if (!/individual/i.test(r.TransactionType || "")) continue;
        if (Number(r.Amount) < EMPLOYEE_FLOOR) continue;
        if (isOwnCommittee(r.CommitteeName, e.sponsor)) continue; // payroll deduction into the employer's own PAC
        take(r, cycle, { kind: "employee", rule: e, query: res.hash_url });
        kept++;
      }
      queryLog.push(`cycle ${cycle.id} Employer=${e.query} >= $${EMPLOYEE_FLOOR}: ${res.total} rows, ${kept} kept`);
    }
    for (const s of STUDY_RECIPIENTS) {
      // The portal returns nothing for a FilerName that contains a comma, so
      // the query uses the surname and the full "Last, First" is matched here.
      const res = await searchAll(cycle, { filer: s.filer.split(",")[0].trim(), lowAmount: RECIPIENT_FLOOR });
      let kept = 0;
      for (const r of res.rows) {
        if (String(r.FilerName || "").trim().toLowerCase() !== s.filer.toLowerCase()) continue;
        if (Number(r.Amount) < RECIPIENT_FLOOR) continue;
        if (/receive ccec funding/i.test(r.TransactionType || "")) { ccec.set(s.candidate, (ccec.get(s.candidate) || 0) + Number(r.Amount)); continue; }
        if (!CONTRIBUTION_TX_RE.test(r.TransactionType || "")) continue; // loans, refunds, interest, non-contribution income
        if (/^multiple contributors|^unitemized|^aggregate/i.test(String(r.TransactionName || ""))) continue; // unitemized aggregate lines, not a donor
        take(r, cycle, { kind: "recipient_set", query: res.hash_url });
        kept++;
      }
      queryLog.push(`cycle ${cycle.id} FilerName=${s.filer}: ${res.total} rows, ${kept} at >= $${RECIPIENT_FLOOR}`);
    }
  }
  for (const l of queryLog) console.log("  " + l);
  for (const [c, v] of ccec.entries()) console.log(`  Clean Elections public funding (not ingested): ${c} $${v.toLocaleString()}`);

  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} az_sos rows already in the database`);
  const counts = { payer: 0, employee: 0, recipient_set: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, negative: 0, before_date: 0 };
  const byPayer = new Map();
  const add = (label, year, recipient, amount) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() });
    const s = byPayer.get(label); s.total += amount; s.n++;
    s.byYear.set(year, (s.byYear.get(year) || 0) + amount);
    s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount);
  };
  const studyTotals = new Map();

  for (const { r, cycle, attr, row_key } of picked.values()) {
    const amount = Number(r.Amount);
    const date = isoDate(r.TransactionDate);
    if (!date || date < DATE_FROM) { counts.before_date++; continue; }
    if (!Number.isFinite(amount) || amount <= 0) { counts.negative++; continue; }
    let donorId, label, type;
    if (attr.kind === "payer") { donorId = await ensurePayerEntity(attr.payer); label = attr.payer.name; type = txType(r) === "individual" ? "pac" : txType(r); }
    else if (attr.kind === "employee") { donorId = await ensureEmployeeEntity(r, attr.rule); label = `${attr.rule.sponsor} employees (by employer field)`; type = "individual"; }
    else { donorId = await ensureOtherDonor(r); label = null; type = txType(r); }
    counts[attr.kind]++;
    const resolved = await resolveRecipient(r, cycle);
    const year = Number(date.slice(0, 4));
    const recipientLabel = resolved.candidate || r.CommitteeName.trim();
    if (label) add(label, year, recipientLabel, amount);
    if (resolved.study) { const s = studyTotals.get(resolved.study.candidate) || { payer: 0, other: 0, n: 0 }; if (label) s.payer += amount; else s.other += amount; s.n++; studyTotals.set(resolved.study.candidate, s); }
    const row = {
      donor_id: donorId, recipient_id: resolved.entity_id, amount, date, cycle: null, type,
      source_url: resolved.exploreUrl,
      metadata: {
        source: "az_sos", state: "AZ", methodology_label: METHOD_LABEL, reported_by: "recipient",
        az_sos_row_key: row_key, az_sos_query: attr.kind, az_sos_query_url: attr.query, az_sos_cycle_id: cycle.id,
        az_sos_committee_id: String(r.CommitteeID), az_sos_committee_name: r.CommitteeName.trim(), az_sos_filer_name: r.FilerName || null,
        az_sos_transaction_name: r.TransactionName, az_sos_transaction_type: r.TransactionType, az_sos_transaction_type_id: r.TransactionTypeId,
        az_sos_employer: r.Employer || null, az_sos_occupation: r.Occupation || null,
        az_sos_contributor_city: r.City || null, az_sos_contributor_state: r.State || null, az_sos_contributor_zip: r.ZipCode || null,
        ...(attr.kind === "payer" ? { payer_key: attr.payer.key, sponsor: attr.payer.sponsor } : {}),
        ...(attr.kind === "employee" ? { employer_sponsor: attr.rule.sponsor } : {}),
        ...(resolved.study ? { recipient_role: resolved.study.role } : {}),
        year, ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(row_key)) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  console.log(`\nrows: payer committees ${counts.payer}, employees of payers to study recipients ${counts.employee}, other donors >= $${RECIPIENT_FLOOR} to study recipients ${counts.recipient_set}; ${counts.before_date} before ${DATE_FROM}, ${counts.negative} non-positive`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    const top = Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`  top recipients: ${top.map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  console.log("\n=== Study politician set ===");
  for (const s of STUDY_RECIPIENTS) {
    const t = studyTotals.get(s.candidate);
    const parts = [];
    for (const [label, ps] of byPayer.entries()) { const v = ps.byRecipient.get(s.candidate); if (v) parts.push(`${label} $${v.toLocaleString()}`); }
    console.log(`  ${s.candidate}: ${t ? `payer set $${t.payer.toLocaleString()} (${parts.join("; ") || "none"}); other donors >= floor $${t.other.toLocaleString()}; ${t.n} rows` : "no rows (no committee found under that filer name)"}`);
  }
}

async function main() {
  console.log(`Arizona See The Money contributions${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; recipient floor $${RECIPIENT_FLOOR}`);
  await run();
  if (!DRY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
