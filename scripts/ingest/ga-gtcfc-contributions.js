// scripts/ingest/ga-gtcfc-contributions.js
//
// Georgia state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 GA in
// docs/reports/WORK-PLAN.md): the Georgia Power / Southern Company
// ecosystem (the Georgia Power Company State Employee PAC, Southern Company
// and its PACs, their executives), Troutman Pepper (Georgia Power's PSC
// counsel) and its Georgia PAC, the gas-infrastructure contractors the
// Energy and Policy Institute named, the Data Center Coalition and the
// Georgia Digital Infrastructure PAC, Microsoft, Google, Amazon, Meta, QTS
// and Switch, giving to the PSC commissioners and candidates, Gov. Brian
// Kemp and the HB 1192 (2024) sponsors and committee chairs, 2023-01-01 on.
//
// SOURCE. The Georgia Government Transparency and Campaign Finance
// Commission keeps three systems (ethics.ga.gov/records-search-all, read
// 2026-10-14): the Legacy system for 2005-2021 (media.ethics.ga.gov,
// WebForms), the EFile system for 2022-2025 (recordsearch.ethics.ga.gov)
// and PeachFile for 2026 onward (peachfile.ethics.ga.gov; efile.ethics.ga.gov
// now redirects there). EFile and PeachFile are the same vendor application
// and expose the same unauthenticated JSON endpoints their public search
// pages call (no login, no bot challenge; checked 2026-10-14):
//
//   POST https://api-recordsearch.ethics.ga.gov/api/PublicTransactionDetails/GetTransactionDetails   (EFile, contributions)
//   POST https://api-peachfile.ethics.ga.gov/api/PublicTransactionDetails/GetTransactionDetails      (PeachFile, contributions)
//   POST .../api/PublicTransactionDetails/GetExpenditureDetails                                        (both, expenditures)
//
// with body {pageNumber, pageSize (<=100), sortBy:"Transaction Date",
// sortType, transactionTypeCode:"TCON"|"TEXP", filerName, sourceName, ...}.
// filerName and sourceName are token searches ("Echols" finds "Echols,
// Timothy Guy" and "Friends of Drew Echols"; "Tim Echols" finds nothing), so
// filers are pinned by filerEntityId after the pull. Each row carries the
// filed report's guid (filerReportGuid) and the filer's employer /
// occupation fields; the report PDF comes back from
// POST .../api/PublicFiledReportAndDownload/DownloadDocument
// {documentGuid:<filerReportGuid>, fileName, openInNewTab:true}. The public
// Filed Reports page is https://<system>.ethics.ga.gov/public/cf/reports;
// source_url points there with the report guid appended, and metadata
// carries the guid and the download endpoint.
//
// PeachFile also holds the reports that were migrated into it (every 2025
// PSC report and the Georgians First 2024-2025 reports appear in both
// systems, with different transaction ids), so a row present in both is
// ingested once: the PeachFile copy wins, matched on (recipient, date,
// amount, contributor name). PeachFile's bulk CSVs
// (POST .../api/ExportPublicData/GetExportPublicDownloadData) cover filing
// years 2025-2026 only and are not used.
//
// SIDES. Georgia law bars regulated utilities from giving directly to PSC
// candidates, so the money reaches them as PAC, counsel, contractor and
// employee gifts. Contributions are reported by the recipient; the PACs'
// own expenditure reports are the payer side. The recipient side is
// canonical ("... reported by recipient"): every itemized contribution to a
// PSC candidate in the study set is ingested (the EPI reconciliation needs
// the whole set), and for the governor, legislators and leadership
// committees only the rows the payer rules attribute to the payer set. The
// payer side ("... reported by payer committee") is ingested for the payer
// PACs' gifts to everyone else, dropping a row the recipient already reports
// (same amount within 21 days).
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.ga_gtcfc_row_key (<system>:<transactionId>; idempotent):
//   donor_id      payer PAC / company entity (existing FEC rows where the
//                 payer is a federal PAC: Southern Company PAC C00144774,
//                 Microsoft PAC C00227546, Google NETPAC C00428623, Amazon PAC
//                 C00360354, Meta Platforms PAC; new rows keyed
//                 ga_gtcfc_filer:<slug> for state PACs and ga_gtcfc_org:<slug>
//                 for corporate givers), or a person keyed
//                 ga_gtcfc_contributor:<name>|<employer>
//   recipient_id  person keyed ga_gtcfc_candidate:<slug> (STUDY_FILERS), else
//                 a pac row keyed ga_gtcfc_filer:<slug>
//   type          'pac' committee, 'corporate' company treasury, 'individual'
//   metadata      source 'ga_gtcfc', methodology_label, reported_by, the
//                 system and ids, the filing's own regulated-entity flag
//                 (isRegulatedEntity / regulatedEntityName, which Georgia PSC
//                 candidates must report), employer/occupation, payer_key.
//
// Usage:
//   node scripts/ingest/ga-gtcfc-contributions.js --dry-run
//   node scripts/ingest/ga-gtcfc-contributions.js
//   node scripts/ingest/ga-gtcfc-contributions.js --cache-dir /path --cache-only
//   node scripts/ingest/ga-gtcfc-contributions.js --reconcile-only

const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  supabase, sleep,
  upsertEntity, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
const CACHE_ONLY = argv.includes("--cache-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "ga-gtcfc-cache"));
const DATE_FROM = argVal("--date-from", "2023-01-01");
const INGESTED_AT = new Date().toISOString();

const SYSTEMS = {
  efile: { api: "https://api-recordsearch.ethics.ga.gov/api/", site: "https://recordsearch.ethics.ga.gov", label: "EFile (2022-2025)" },
  peachfile: { api: "https://api-peachfile.ethics.ga.gov/api/", site: "https://peachfile.ethics.ga.gov", label: "PeachFile (2026 on; migrated 2024-2025 reports)" },
};
const LABEL_RECIPIENT = "Georgia state campaign contributions (GTCFC, reported by recipient)";
const LABEL_PAYER = "Georgia state campaign contributions (GTCFC, reported by payer committee)";

// ---------------------------------------------------------------------------
// Study filers: filerEntityId per system, resolved 2026-10-14 by searching
// the surname and reading candidate names on the rows. `full` = ingest every
// itemized contribution (PSC candidates); otherwise payer-attributed only.
// entity_id reuses an existing person row judged the same person (FEC
// contributor rows carrying "PSC COMMISSIONER" / "GEORGIA PUBLIC SERVICE
// COMMISSION" as occupation/employer with the Hoschton / Marietta address).
// ---------------------------------------------------------------------------
const STUDY_FILERS = [
  { key: "tim-echols", name: "Tim Echols", search: "Echols", ids: { efile: [14959], peachfile: [100700, 101295] }, full: true, entity_id: "a300b84f-4021-4c64-90fc-de42ea7cd584",
    office: "Public Service Commission", district: "2", party: "Republican", role: "PSC commissioner 2011-2025 (lost the 2025-11-04 election); voted for the 2025-01-23 large-load rules and the 2025-12-19 certification" },
  { key: "fitz-johnson", name: "Fitz Johnson", search: "Fitz", ids: { efile: [14169], peachfile: [101081] }, full: true,
    office: "Public Service Commission", district: "3", party: "Republican", role: "PSC commissioner 2021-2025 (lost the 2025-11-04 election; 2026 rematch candidate); voted for the 2025-01-23 large-load rules and the 2025-12-19 certification" },
  { key: "peter-hubbard", name: "Peter Hubbard", search: "Hubbard", ids: { efile: [781579, 61817], peachfile: [103362] }, full: true,
    office: "Public Service Commission", district: "3", party: "Democrat", role: "PSC commissioner since 2026-01 (won 2025-11-04); moved to reconsider the certification 2026-02-18" },
  { key: "alicia-m-johnson", name: "Alicia M. Johnson", search: "Alicia", ids: { efile: [781534], peachfile: [105375] }, full: true,
    office: "Public Service Commission", district: "2", party: "Democrat", role: "PSC commissioner since 2026-01 (won 2025-11-04); voted to reconsider the certification 2026-02-18" },
  { key: "tricia-pridemore", name: "Tricia Pridemore", search: "Pridemore", ids: { efile: [42163], peachfile: [100580] }, full: true, entity_id: "8f004c9c-b654-4623-8390-04918c13f3b8",
    office: "Public Service Commission", district: "5", party: "Republican", role: "PSC commissioner since 2018; voted for the 2025-01-23 rules, the 2025-12-19 certification and against reconsideration 2026-02-18" },
  { key: "josh-tolbert", name: "Josh Tolbert", search: "Tolbert", ids: { efile: [], peachfile: [100927] }, full: true,
    office: "Public Service Commission", district: "5", party: "Republican", role: "2026 PSC District 5 Republican nominee" },
  { key: "josh-tolbert", name: "Josh Tolbert", search: "Tolbert", ids: { efile: [881055], peachfile: [] }, full: true,
    committee_note: "Tolbert's 2025 state Senate special-election committee (EFile filer 881055), closed at zero; kept apart from the PSC committee in the EPI reconciliation" },
  { key: "shelia-edwards", name: "Shelia Edwards", search: "Shelia Edwards", ids: { efile: [], peachfile: [104655] }, full: true,
    office: "Public Service Commission", district: "5", party: "Democrat", role: "2026 PSC District 5 Democratic nominee" },
  { key: "brian-kemp", name: "Brian Kemp", search: "Kemp", ids: { efile: [6081], peachfile: [] }, full: false,
    office: "Governor", party: "Republican", role: "Governor of Georgia since 2019; vetoed HB 1192 on 2024-05-07 (Veto 7)" },
  { key: "brian-kemp", name: "Brian Kemp", search: "Georgians First", ids: { efile: [75319], peachfile: [100003] }, full: false, committee_note: "Georgians First Leadership Committee, Inc., the governor's leadership committee under O.C.G.A. 21-5-34.2; attributed to Kemp" },
  { key: "john-carson", name: "John Carson", search: "Carson", ids: { efile: [705], peachfile: [100323, 103161] }, full: false,
    office: "State House", district: "46", party: "Republican", role: "Lead sponsor of HB 1192 (2024)" },
  { key: "chuck-martin", name: "Chuck Martin", search: "Martin, Charles", ids: { efile: [1421], peachfile: [] }, full: false,
    office: "State House", district: "49", party: "Republican", role: "Sponsor of HB 1192 (2024)" },
  { key: "shaw-blackmon", name: "Shaw Blackmon", search: "Blackmon", ids: { efile: [7219], peachfile: [100113] }, full: false,
    office: "State House", district: "146", party: "Republican", role: "Sponsor of HB 1192 (2024); chair of House Ways and Means" },
  { key: "john-albers", name: "John Albers", search: "Albers", ids: { efile: [2897], peachfile: [102739] }, full: false,
    office: "State Senate", district: "56", party: "Republican", role: "Senate sponsor of HB 1192 (2024)" },
  { key: "chuck-hufstetler", name: "Chuck Hufstetler", search: "Hufstetler", ids: { efile: [5123], peachfile: [102399] }, full: false,
    office: "State Senate", district: "52", party: "Republican", role: "Chair of Senate Finance, which reported HB 1192 (2024)" },
];
const SEARCHES = Array.from(new Set(STUDY_FILERS.map((f) => f.search)));
const FILER_BY_ID = new Map();
for (const f of STUDY_FILERS) for (const [sys, ids] of Object.entries(f.ids)) for (const id of ids) FILER_BY_ID.set(`${sys}:${id}`, f);

// ---------------------------------------------------------------------------
// Payer set. Organizations by contributor name; individuals by employer.
// `corporate` marks company treasury money (legal in Georgia outside PSC
// races); `entity` is the existing row to attach to, else a new row.
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "georgia_power_pac", re: /georgia power (company )?(state )?employee(s)? pac|georgia power.*pac/i, name: "Georgia Power Company State Employee PAC, Inc.", internal_key: "ga_gtcfc_filer:georgia-power-company-state-employee-pac", type: "pac", sponsor: "Georgia Power", sectors: ["utilities"],
    description: "Georgia Power's state-registered PAC (Georgia Government Transparency and Campaign Finance Commission filer); gives to Georgia candidates and leadership committees." },
  { key: "georgia_power_corp", re: /^georgia power( company)?$/i, name: "Georgia Power Company", internal_key: "ga_gtcfc_org:georgia-power-company", type: "organization", corporate: true, sponsor: "Georgia Power", sectors: ["utilities"],
    description: "Georgia Power Company, the Southern Company retail utility, giving corporate (treasury) money where Georgia law allows it." },
  { key: "southern_pac", re: /southern ?pac|southern company (employees )?pac|southern company political/i, name: "Southern Company PAC (SouthernPAC)", internal_key: "pac_southern", type: "pac", sponsor: "Southern Company", sectors: ["utilities"],
    description: "Southern Company's PAC (FEC C00144774)." },
  { key: "southern_gas_pac", re: /southern company gas pac|atlanta gas light.*pac|agl resources.*pac/i, name: "SOUTHERN COMPANY GAS PAC, INC.", internal_key: "fec_committee:C00145037", type: "pac", sponsor: "Southern Company", sectors: ["utilities"],
    description: "Southern Company Gas PAC (FEC C00145037)." },
  { key: "southern_corp", re: /^(the )?southern company$|^southern co\.?$|^southern company services|^southern company gas$|^atlanta gas light( company)?$|^southern nuclear/i, name: "Southern Company (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:southern-company", type: "organization", corporate: true, sponsor: "Southern Company", sectors: ["utilities"],
    description: "Southern Company and its subsidiaries giving corporate (treasury) money to Georgia committees, as reported by the recipients." },
  { key: "troutman_pac", re: /troutman.*pac/i, name: "Troutman Pepper Locke LLP Georgia PAC, Inc.", internal_key: "ga_gtcfc_filer:troutman-pepper-georgia-pac", type: "pac", sponsor: "Troutman Pepper", sectors: ["utilities"],
    description: "The Georgia PAC of Troutman Pepper Locke (formerly Troutman Pepper Hamilton Sanders), Georgia Power's counsel before the Public Service Commission; a state filer distinct from the firm's federal PAC (FEC C00311142)." },
  { key: "troutman_corp", re: /^troutman pepper( locke| hamilton sanders)?( llp)?$/i, name: "Troutman Pepper Locke LLP (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:troutman-pepper", type: "organization", corporate: true, sponsor: "Troutman Pepper", sectors: ["utilities"],
    description: "Troutman Pepper Locke LLP, Georgia Power's PSC counsel, giving firm money to Georgia committees (mostly to its own Georgia PAC)." },
  { key: "data_center_coalition", re: /data center coalition/i, name: "Data Center Coalition (Georgia contributor)", internal_key: "ga_gtcfc_org:data-center-coalition", type: "organization", corporate: true, sponsor: "Data Center Coalition", sectors: ["tech_ai"],
    description: "The Data Center Coalition as it appears on Georgia committee receipts." },
  { key: "ga_digital_infrastructure_pac", re: /georgia digital infrastructure/i, name: "Georgia Digital Infrastructure PAC, Inc.", internal_key: "ga_gtcfc_filer:georgia-digital-infrastructure-pac", type: "pac", sponsor: "Georgia Digital Infrastructure PAC", sectors: ["tech_ai"],
    description: "Georgia data center industry PAC (GTCFC filer); funded by Switch, Ltd. among others." },
  { key: "microsoft_pac", re: /microsoft.*pac/i, name: "MICROSOFT CORPORATION POLITICAL ACTION COMMITTEE", internal_key: "fec_committee:C00227546", type: "pac", sponsor: "Microsoft", sectors: ["tech_ai"], description: "Microsoft's federal PAC (FEC C00227546)." },
  { key: "microsoft_corp", re: /^microsoft/i, name: "Microsoft Corporation (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:microsoft", type: "organization", corporate: true, sponsor: "Microsoft", sectors: ["tech_ai"], description: "Microsoft corporate money on Georgia committee receipts." },
  { key: "google_pac", re: /netpac|google.*pac/i, name: "GOOGLE LLC NETPAC", internal_key: "fec_committee:C00428623", type: "pac", sponsor: "Google", sectors: ["tech_ai"], description: "Google's federal PAC (FEC C00428623)." },
  { key: "google_corp", re: /^google|^alphabet/i, name: "Google (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:google", type: "organization", corporate: true, sponsor: "Google", sectors: ["tech_ai"], description: "Google / Alphabet corporate money on Georgia committee receipts (filed as Google Client Services LLC, Alphabet/Google, Google LLC)." },
  { key: "amazon_pac", re: /amazon.*(pac|segregated)/i, name: "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND (AMAZON PAC)", internal_key: "fec_committee:C00360354", type: "pac", sponsor: "Amazon", sectors: ["tech_ai"], description: "Amazon's federal PAC (FEC C00360354)." },
  { key: "amazon_corp", re: /^amazon/i, name: "Amazon (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:amazon", type: "organization", corporate: true, sponsor: "Amazon", sectors: ["tech_ai"], description: "Amazon corporate money on Georgia committee receipts (filed as Amazon.com Services LLC, Amazon)." },
  { key: "meta_pac", re: /meta.*pac|facebook.*pac/i, name: "Meta Platforms PAC", internal_key: "pac_meta", type: "pac", sponsor: "Meta", sectors: ["tech_ai"], description: "Meta's federal PAC (FEC C00502906)." },
  { key: "meta_corp", re: /^meta platforms|^facebook/i, name: "Meta Platforms (corporate giving, Georgia)", internal_key: "ga_gtcfc_org:meta-platforms", type: "organization", corporate: true, sponsor: "Meta", sectors: ["tech_ai"], description: "Meta Platforms corporate money on Georgia committee receipts." },
  { key: "qts", re: /\bqts\b|quality technology services/i, name: "QTS Data Centers (Georgia contributor)", internal_key: "ga_gtcfc_org:qts", type: "organization", corporate: true, sponsor: "QTS", sectors: ["tech_ai"], description: "QTS as it appears on Georgia committee receipts." },
  { key: "switch", re: /^switch,? ?(ltd|inc|llc)/i, name: "Switch, Ltd. (Georgia contributor)", internal_key: "ga_gtcfc_org:switch-ltd", type: "organization", corporate: true, sponsor: "Switch", sectors: ["tech_ai"], description: "Switch, Ltd., data center operator, giving corporate money to Georgia committees." },
  // Gas-infrastructure contractors and trade PACs named by the Energy and Policy Institute (Aug 19, 2026)
  { key: "gucа_pac", re: /georgia utility contractors/i, name: "Georgia Utility Contractors Association PAC", internal_key: "ga_gtcfc_filer:georgia-utility-contractors-association-pac", type: "pac", sponsor: "Georgia Utility Contractors Association", sectors: ["utilities"], description: "Trade PAC of Georgia utility contractors (GTCFC filer); named by EPI among regulated-entity-associated donors to PSC candidates." },
  { key: "contractor_3e", re: /^3e,? llc/i, name: "3E, LLC", internal_key: "ga_gtcfc_org:3e-llc", type: "organization", corporate: true, sponsor: "3E, LLC (gas infrastructure contractor)", sectors: ["utilities"], description: "Gas-infrastructure contractor (Benton Georgia LLC / Pipe Strong LLC); named by EPI among regulated-entity-associated donors to PSC candidates." },
  { key: "regulators_roundtable", re: /regulators roundtable/i, name: "Regulators Roundtable PAC", internal_key: "ga_gtcfc_filer:regulators-roundtable-pac", type: "pac", sponsor: "Regulators Roundtable", sectors: ["utilities"], description: "PAC of the Regulators Roundtable, funded by regulated utilities (Gas South PAC $25,000, Sept 2025, per its FEC filing); gives to Georgia PSC candidates." },
  { key: "gas_south_pac", re: /gas south.*pac/i, name: "Gas South PAC", internal_key: "ga_gtcfc_filer:gas-south-pac", type: "pac", sponsor: "Gas South", sectors: ["utilities"], description: "PAC of Gas South, a Georgia natural gas marketer regulated by the PSC." },
];
const EMPLOYER_RULES = [
  { sponsor: "Georgia Power", re: /georgia power/i, sectors: ["utilities"] },
  { sponsor: "Southern Company", re: /southern company|southern co\b|southern nuclear|southern power|southern linc|atlanta gas light|southern company gas|southern co gas|southern gas\b/i, exclude: /norfolk|southern states|southern eagle|southern pipeline|southern renewable|southern utility partners/i, sectors: ["utilities"] },
  { sponsor: "Troutman Pepper", re: /troutman/i, sectors: ["utilities"] },
  { sponsor: "Gas South", re: /gas south/i, sectors: ["utilities"] },
  { sponsor: "Gunter Construction", re: /gunter construction/i, sectors: ["utilities"] },
  { sponsor: "Southern Pipeline", re: /southern pipeline/i, sectors: ["utilities"] },
  { sponsor: "Southeast Connections / Artera", re: /southeast connections|artera/i, sectors: ["utilities"] },
  { sponsor: "3E, LLC", re: /^3e,? llc|3e infrastructure/i, sectors: ["utilities"] },
  { sponsor: "Beasley Group", re: /beasley (group|forest)/i, sectors: ["utilities"] },
  { sponsor: "Data Center Coalition", re: /data center coalition/i, sectors: ["tech_ai"] },
  { sponsor: "Microsoft", re: /microsoft/i, sectors: ["tech_ai"] },
  { sponsor: "Google", re: /google|alphabet/i, sectors: ["tech_ai"] },
  { sponsor: "Amazon", re: /amazon|\baws\b/i, sectors: ["tech_ai"] },
  { sponsor: "Meta", re: /\bmeta\b(?!l)|facebook/i, sectors: ["tech_ai"] },
  { sponsor: "QTS", re: /\bqts\b|quality technology/i, sectors: ["tech_ai"] },
  { sponsor: "Switch", re: /^switch,? ?(ltd|inc)|switch ltd/i, sectors: ["tech_ai"] },
];
// Payer PACs whose own expenditure reports are pulled (payer side).
const PAYER_EXPENDITURE_SEARCHES = [
  { search: "Georgia Power", filerRe: /georgia power.*pac/i, payer: "georgia_power_pac" },
  { search: "Troutman", filerRe: /troutman.*pac/i, payer: "troutman_pac" },
  { search: "Digital Infrastructure", filerRe: /georgia digital infrastructure/i, payer: "ga_digital_infrastructure_pac" },
  { search: "Regulators Roundtable", filerRe: /regulators roundtable/i, payer: "regulators_roundtable" },
];
// Contributor-name searches for payer-side-of-receipts coverage beyond the study filers.
const PAYER_SOURCE_SEARCHES = ["Georgia Power", "Troutman", "Southern", "Data Center", "Digital Infrastructure", "Microsoft", "Google", "Amazon", "Meta Platforms", "Switch", "Quality Technology", "Regulators Roundtable", "Gas South", "Utility Contractors"];

// EPI figures (energyandpolicy.org): the acceptance tests.
// EPI's Aug 13, 2025 figures were "current as of August 8, 2025", a filing
// cutoff: they include every report filed by then (the 2024 non-election-year
// reports, the January 31, 2025 and 2024 year-end reports and the 15-days-
// prior-to-primary reports) and none filed later (the October 2025 general-
// election and 2025 year-end reports), even where those later reports carry
// transactions dated inside the window. `filedBy` reproduces that cutoff from
// the EFile report names. The Aug 19, 2026 figures run on transaction dates
// (1/1/25 - 7/31/26) and need no filing filter.
const EPI = [
  { label: "Echols, Jan 1 2024 - Aug 8 2025 (EPI Aug 13, 2025)", key: "tim-echols", from: "2024-01-01", to: "2025-08-08", total: 360786.29, rows: 272, associated: 221250, filedBy: "2025-08-08" },
  { label: "Fitz Johnson, Jan 1 2024 - Aug 8 2025 (EPI Aug 13, 2025)", key: "fitz-johnson", from: "2024-01-01", to: "2025-08-08", total: 200325, rows: 166, associated: 174500, filedBy: "2025-08-08" },
  { label: "Fitz Johnson, Jan 1 2025 - Jul 31 2026 (EPI Aug 19, 2026)", key: "fitz-johnson", from: "2025-01-01", to: "2026-07-31", total: 306929.08, rows: 263, associated: 199900 },
  { label: "Peter Hubbard, Jan 1 2025 - Jul 31 2026 (EPI Aug 19, 2026)", key: "peter-hubbard", from: "2025-01-01", to: "2026-07-31", total: 378699.17, rows: 3549, associated: 6500 },
  { label: "Josh Tolbert (PSC committee only), Jan 1 2025 - Jul 31 2026 (EPI Aug 19, 2026)", key: "josh-tolbert", filerIds: ["peachfile:100927"], from: "2025-01-01", to: "2026-07-31", total: 37993.49, rows: 26, associated: 14200 },
  { label: "Shelia Edwards, Jan 1 2025 - Jul 31 2026 (EPI Aug 19, 2026)", key: "shelia-edwards", from: "2025-01-01", to: "2026-07-31", total: 21426.50, rows: 116, associated: 0 },
];
// Reports in the EFile system that were on file by August 8, 2025, as named on
// Echols's and Fitz Johnson's rows; the year-end report is ambiguous by name
// (the 2024 one was filed in January 2025, the 2025 one in January 2026) and
// is resolved by the transaction year.
const FILED_BY_AUG_2025 = /15 Days Prior to (Primary|Special Primary)|Non-Election Year|January 31st Election Year/i;
function filedByAug2025(rec) {
  const name = rec.sys === "efile" ? rec.report : rec.efileReport;
  if (!name) return false;
  if (FILED_BY_AUG_2025.test(name)) return true;
  if (/End of Year/i.test(name) && rec.date.startsWith("2024")) return true;
  return false;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
async function apiPost(sys, ep, body) {
  const s = SYSTEMS[sys];
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(s.api + ep, { method: "POST", headers: { "Content-Type": "application/json", Origin: s.site, Referer: s.site + "/", "User-Agent": "Mozilla/5.0 (compatible; qpq-tracker ingest)" }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`${ep} ${r.status}`);
      return await r.json();
    } catch (e) { if (attempt === 3) throw e; await sleep(3000 * (attempt + 1)); }
  }
  return null;
}
async function pullAll(sys, kind, filerName, sourceName) {
  const tag = `${sys}_${kind}_${slugify(filerName || "")}_${slugify(sourceName || "")}`;
  const cacheFile = path.join(CACHE_DIR, `${tag}.json`);
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  if (CACHE_ONLY) return [];
  const ep = kind === "exp" ? "PublicTransactionDetails/GetExpenditureDetails" : "PublicTransactionDetails/GetTransactionDetails";
  const items = []; let page = 1; let total = Infinity;
  while (items.length < total) {
    const d = await apiPost(sys, ep, { pageNumber: page, pageSize: 100, sortBy: "Transaction Date", sortType: "desc", transactionTypeCode: kind === "exp" ? "TEXP" : "TCON", filerName: filerName || "", isProfile: false, sourceName: sourceName || "", transactionAmountMax: null, sourceTypeCode: "", committeeType: "", electionID: "", reportName: "", toDate: null, fromDate: null, byState: "", electionType: "", electionYear: "" });
    const it = (d && d.data && d.data.items) || []; total = d && d.data ? d.data.totalItems : 0;
    items.push(...it); if (!it.length) break; page++; await sleep(400);
  }
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(items));
  return items;
}

// ---------------------------------------------------------------------------
// Row shaping
// ---------------------------------------------------------------------------
function isoDate(d) {
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
function slugify(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
// Contributor names as the two systems print them: EFile keeps generational
// suffixes ("Tarbutton, Ben, III"), PeachFile drops them ("Tarbutton, Ben"),
// and a candidate committee's transfer is a person in one ("Jones, William
// Burton") and a committee in the other ("Burt Jones for Georgia").
function normName(s) {
  return String(s || "").toLowerCase().replace(/[.,'"]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/\s+/g, " ").trim();
}
function nameTokens(s) { return normName(s).split(" ").filter((t) => t.length >= 4 && !/^(for|the|inc|llc|committee|friends|georgia|campaign)$/.test(t)); }
// Same gift in both systems? Exact normalized name, or (same date and amount
// already required) a shared surname-length token.
function sameContributor(a, b) {
  const na = normName(a), nb = normName(b);
  if (na === nb) return true;
  const ta = nameTokens(a), tb = new Set(nameTokens(b));
  return ta.some((t) => tb.has(t));
}
function titleCase(s) { return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`); }
// Shaped record -> display name: the filing's first/middle/last fields when
// present, else "Last, First [Suffix]" from the source name turned around.
function personName(rec) {
  if (rec.payeeFirst || rec.payeeLast) return [rec.payeeFirst, rec.payeeMiddle, rec.payeeLast].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const s = (rec.source || "").trim();
  const m = s.match(/^([^,]+),\s*([^,]+)(?:,\s*(.+))?$/);
  return m ? [m[2].trim(), m[1].trim(), m[3] ? m[3].trim() : ""].filter(Boolean).join(" ") : s;
}
function shape(sys, i, kind) {
  return {
    sys, kind, guid: i.guid, transactionId: i.transactionId, filerEntityId: i.filerEntityId, filerName: (i.filerName || "").trim(),
    candidate: [i.candidateFirstName, i.candidateLastName].filter(Boolean).join(" ") || null,
    source: (i.sourceName || "").trim(), payeeFirst: (i.payeeFirstName || "").trim(), payeeMiddle: (i.payeeMiddleName || "").trim(), payeeLast: (i.payeeLastName || "").trim(), isIndividual: i.transactionSourceTypeCode === "TIND" || i.transactionSourceTypeCode === "IND" || (i.transactionSource || "").toLowerCase().startsWith("individual"),
    sourceType: i.transactionSource || i.transactionSourceTypeCode || null, subType: i.transactionSubTypeDesc || "", category: i.transactionCategory || null,
    date: isoDate(i.transactionDate), amount: Number(i.transactionAmount), employer: (i.payeeEmployer || "").trim(), occupation: (i.payeeOccupation || "").trim(),
    city: i.transactionSourceCity || null, state: i.transactionSourceStateCode || null, zip: i.transactionSourceZipcode || null,
    regulated: i.isRegulatedEntity || null, regulatedName: i.regulatedEntityName || null,
    report: i.reportName || null, reportGuid: i.filerReportGuid || null, reportId: i.filerReportId || null, reportVersion: i.filerReportVersionId || null,
    election: i.electionTypeDescription || null, electionYear: i.electionYear || null, status: i.transactionStatusCode || null,
  };
}
function attributeSource(rec) {
  if (!rec.isIndividual) {
    for (const p of PAYERS) if (p.re.test(rec.source)) return { kind: p.corporate ? "corporate" : "pac", payer: p };
    return { kind: "other_org" };
  }
  for (const r of EMPLOYER_RULES) if (r.re.test(rec.employer) && !(r.exclude && r.exclude.test(rec.employer))) return { kind: "individual", rule: r };
  return { kind: "unmatched" };
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map();
// A multi-hour run meets the occasional gateway hiccup (a Cloudflare 502 from
// Supabase ended one load after 2,000 entities); every database call retries.
async function withRetry(label, fn) {
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    try { return await fn(); }
    catch (e) { lastErr = e; console.warn(`  ${label}: attempt ${attempt + 1} failed (${String(e && (e.message || e)).slice(0, 80).replace(/\s+/g, " ")}); retrying`); await sleep(5000 * (attempt + 1)); }
  }
  throw lastErr;
}
async function findByKey(key) {
  return withRetry(`findByKey ${key}`, async () => {
    const { data, error } = await supabase.from("entities").select("id, name, external_ids, metadata").filter("external_ids->>internal_key", "eq", key).limit(1);
    if (error) throw error;
    if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids, metadata").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
  });
}
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  await withRetry(`patchEntity ${id}`, async () => {
    const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
    if (error) throw error;
    const ids = { ...(data.external_ids || {}) };
    for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
    const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: { ...(data.metadata || {}), ...(extraMeta || {}) } }).eq("id", id);
    if (upErr) throw upErr;
  });
}
async function uniqueName(name, type) {
  return withRetry(`uniqueName ${name}`, async () => {
    const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
    if (error) throw error;
    return data && data.length ? `${name} (Georgia)` : name;
  });
}
const upsertEntityR = (args) => withRetry(`upsertEntity ${args.internal_key}`, () => upsertEntity(args));
async function ensurePayerEntity(p) {
  if (entityCache.has(p.internal_key)) return entityCache.get(p.internal_key);
  const existing = await findByKey(p.internal_key);
  let id;
  if (existing) { id = existing.id; await patchEntity(id, {}, { ga_gtcfc_contributor: true }); }
  else if (DRY) id = `dry:${p.internal_key}`;
  else id = await upsertEntityR({ name: await uniqueName(p.name, p.type), type: p.type, description: p.description, internal_key: p.internal_key, metadata: { state: "GA", sponsor: p.sponsor, study_role: "data_center_payer", ga_gtcfc_contributor: true }, sectors: p.sectors });
  entityCache.set(p.internal_key, id);
  return id;
}
async function ensureIndividualEntity(rec, sponsor, sectors) {
  const name = personName(rec) || rec.source;
  if (!name) throw new Error(`contributor row ${rec.sys}:${rec.transactionId} has no name`);
  const key = `ga_gtcfc_contributor:${slugify(name)}|${slugify(rec.employer || rec.city).slice(0, 40)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  // entities has a unique (lower(name), type) index and upsertEntity's
  // duplicate fallback would return an unrelated same-named person (an FEC
  // contributor); suffix the state instead, as the Ohio and Wisconsin
  // scripts do.
  else id = await upsertEntityR({ name: await uniqueName(titleCase(name), "person"), type: "person",
    description: `Georgia campaign contributor${rec.employer ? `; employer reported as "${rec.employer}"` : ""}${rec.occupation ? `, ${rec.occupation}` : ""}${rec.city ? `; ${rec.city}, ${rec.state || ""}`.replace(/, $/, "") : ""} (Georgia Government Transparency and Campaign Finance Commission).`,
    internal_key: key, metadata: { state: "GA", ga_gtcfc_employer: rec.employer || null, ga_gtcfc_occupation: rec.occupation || null, ga_gtcfc_city: rec.city, ...(sponsor ? { employer_sponsor: sponsor } : {}), source: "ga_gtcfc" }, sectors: sectors || [] });
  entityCache.set(key, id);
  return id;
}
async function ensureCandidateEntity(f, committeeName) {
  const key = `ga_gtcfc_candidate:${f.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  const meta = { state: "GA", ga_gtcfc_candidate_name: f.name, ga_gtcfc_filer_ids: f.ids, ga_gtcfc_committee_name: committeeName, ga_gtcfc_office: f.office || null, ga_gtcfc_district: f.district || null, ga_gtcfc_party: f.party || null, ...(f.role ? { role: f.role } : {}) };
  if (existing) id = existing.id;
  else if (f.entity_id) { id = f.entity_id; await patchEntity(id, { internal_key: key }, meta); }
  else if (DRY) id = `dry:${key}`;
  else id = await upsertEntityR({ name: await uniqueName(f.name, "person"), type: "person",
    description: `Georgia ${f.office ? `candidate for ${f.office}${f.district ? ` District ${f.district}` : ""}` : "candidate"}${f.party ? ` (${f.party})` : ""}${f.role ? `; ${f.role}` : ""} (Georgia Government Transparency and Campaign Finance Commission filer).`,
    internal_key: key, metadata: meta });
  entityCache.set(key, id);
  return id;
}
async function ensureCommitteeEntity(name) {
  const key = `ga_gtcfc_filer:${slugify(name)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await upsertEntityR({ name: await uniqueName(name, "pac"), type: "pac", description: "Georgia candidate or non-candidate committee; filer with the Georgia Government Transparency and Campaign Finance Commission.", internal_key: key, metadata: { state: "GA", ga_gtcfc_committee_name: name } });
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------
async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await withRetry("loadIngestedKeys", () => supabase.from("donations").select("metadata->>ga_gtcfc_row_key").filter("metadata->>source", "eq", "ga_gtcfc").range(from, from + 999));
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.ga_gtcfc_row_key));
    if (!data || data.length < 1000) break;
  }
  // Rows a proofing migration archived as duplicates (qpq_proof_removed_donations,
  // migration 245: the same cheque on a later or amended report) count as
  // ingested, so a re-run does not put them back.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await withRetry("loadRemovedKeys", () => supabase.from("qpq_proof_removed_donations").select("metadata->>ga_gtcfc_row_key").filter("metadata->>source", "eq", "ga_gtcfc").range(from, from + 999));
    if (error) { console.warn(`  qpq_proof_removed_donations not read (${error.message}); archived duplicates could be re-inserted`); break; }
    for (const d of data || []) keys.add(String(d.ga_gtcfc_row_key));
    if (!data || data.length < 1000) break;
  }
  return keys;
}

// Pull every study filer's contributions from both systems and merge:
// PeachFile wins for a (filer, date, amount, contributor) tuple present in both.
async function pullStudyContributions() {
  const byFiler = new Map(); // filer key -> rows
  const stats = { efile: 0, peachfile: 0, dropped_efile_dupes: 0 };
  for (const sys of ["efile", "peachfile"]) {
    for (const search of SEARCHES) {
      const items = await pullAll(sys, "con", search, "");
      for (const i of items) {
        const f = FILER_BY_ID.get(`${sys}:${i.filerEntityId}`);
        if (!f) continue;
        const rec = shape(sys, i, "con");
        if (!rec.date || !Number.isFinite(rec.amount) || rec.amount <= 0) continue;
        rec.filer = f;
        if (!byFiler.has(f.key)) byFiler.set(f.key, []);
        byFiler.get(f.key).push(rec);
        stats[sys]++;
      }
    }
  }
  const merged = new Map();
  for (const [key, rows] of byFiler) merged.set(key, mergeSystems(rows, stats));
  return { merged, stats };
}
// PeachFile rows win; each EFile row is matched to one unmatched PeachFile
// row with the same date and amount and the same contributor (see
// sameContributor) and dropped, leaving its EFile report name on the twin
// (the filing-cutoff reconciliation needs it).
function mergeSystems(rows, stats) {
  const pf = rows.filter((x) => x.sys === "peachfile");
  const byDateAmt = new Map();
  for (const r of pf) { const k = `${r.date}|${r.amount}`; if (!byDateAmt.has(k)) byDateAmt.set(k, []); byDateAmt.get(k).push(r); }
  const out = pf.slice();
  for (const r of rows.filter((x) => x.sys === "efile")) {
    const cands = (byDateAmt.get(`${r.date}|${r.amount}`) || []).filter((p) => !p.efileReport);
    const twin = cands.find((p) => normName(p.source) === normName(r.source)) || cands.find((p) => sameContributor(p.source, r.source));
    if (twin) { twin.efileReport = r.report; twin.efileTransactionId = r.transactionId; if (stats) stats.dropped_efile_dupes++; continue; }
    out.push(r);
  }
  return out;
}

function sumRows(rows, e) {
  const sel = rows.filter((r) => r.date >= e.from && r.date <= e.to && !/return/i.test(r.subType) && !/loan/i.test(r.subType)
    && (!e.filerIds || e.filerIds.includes(`${r.sys}:${r.filerEntityId}`) || (r.efileTransactionId && e.filerIds.some((f) => f.startsWith("peachfile:")) && r.sys === "peachfile"))
    && (!e.filedBy || filedByAug2025(r)));
  return { rows: sel.length, total: Math.round(sel.reduce((a, r) => a + r.amount, 0) * 100) / 100, sel };
}

async function run() {
  console.log(`Georgia GTCFC contributions${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; since ${DATE_FROM}`);
  const { merged, stats } = await pullStudyContributions();
  console.log(`study filers: ${stats.efile} EFile rows, ${stats.peachfile} PeachFile rows, ${stats.dropped_efile_dupes} EFile rows dropped as PeachFile twins`);
  const counts = { recipient_rows: 0, payer_rows: 0, payer_dropped_dup: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped_unitemized: 0, skipped_not_payer: 0, skipped_returns: 0, skipped_nameless: 0 };
  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} ga_gtcfc rows already in the database`);
  const byPayer = new Map();
  const add = (label, year, recipient, amount) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() });
    const s = byPayer.get(label); s.total += amount; s.n++;
    s.byYear.set(year, (s.byYear.get(year) || 0) + amount); s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount);
  };
  const rowsOut = [];
  const recipientSeen = []; // {key, amount, date}

  // 1. Recipient side
  for (const [fkey, rows] of merged) {
    const f = STUDY_FILERS.find((x) => x.key === fkey);
    const recipientId = await ensureCandidateEntity(f, rows[0] ? rows[0].filerName : null);
    for (const rec of rows) {
      if (rec.date < DATE_FROM) continue;
      // EFile says "Monetary Non-Itemized", PeachFile "Unitemized Contribution".
      if (/unitemized|non-itemized|anonymous/i.test(rec.subType)) { counts.skipped_unitemized++; continue; }
      if (/return/i.test(rec.subType) || /loan|interest/i.test(rec.subType)) { counts.skipped_returns++; continue; }
      // A few itemized rows carry no contributor name at all (the filing's
      // isRedacted flag, or an empty field); there is nobody to attach them to.
      if (!rec.source && !rec.payeeLast && !rec.payeeFirst) { counts.skipped_nameless++; continue; }
      const attr = attributeSource(rec);
      if (!f.full && (attr.kind === "other_org" || attr.kind === "unmatched")) { counts.skipped_not_payer++; continue; }
      let donorId, type, label, extra;
      if (attr.kind === "pac" || attr.kind === "corporate") { donorId = await ensurePayerEntity(attr.payer); type = attr.kind; label = attr.payer.name; extra = { payer_key: attr.payer.key, sponsor: attr.payer.sponsor }; }
      else if (attr.kind === "individual") { donorId = await ensureIndividualEntity(rec, attr.rule.sponsor, attr.rule.sectors); type = "individual"; label = `${attr.rule.sponsor} employees (by employer field)`; extra = { employer_sponsor: attr.rule.sponsor }; }
      else if (attr.kind === "other_org") { donorId = await ensureCommitteeEntity(rec.source); type = "pac"; label = null; extra = {}; }
      else { donorId = await ensureIndividualEntity(rec, null, []); type = "individual"; label = null; extra = {}; }
      recipientSeen.push({ key: f.key, amount: rec.amount, date: rec.date });
      counts.recipient_rows++;
      if (label) add(label, Number(rec.date.slice(0, 4)), f.name, rec.amount);
      rowsOut.push({ rec, donorId, recipientId, type, label: LABEL_RECIPIENT, reported_by: "recipient", filer: f, extra });
    }
  }

  // 2. Payer side: the payer PACs' expenditure reports, both systems, deduped the same way.
  for (const ps of PAYER_EXPENDITURE_SEARCHES) {
    const payer = PAYERS.find((p) => p.key === ps.payer);
    let rows = [];
    for (const sys of ["efile", "peachfile"]) rows.push(...(await pullAll(sys, "exp", ps.search, "")).map((i) => shape(sys, i, "exp")).filter((r) => ps.filerRe.test(r.filerName) && r.date && r.date >= DATE_FROM && Number.isFinite(r.amount) && r.amount > 0 && /contribution|donation|monetary|in-kind/i.test(`${r.category || ""} ${r.subType}`)));
    rows = mergeSystems(rows, null);
    const donorId = await ensurePayerEntity(payer);
    for (const rec of rows) {
      if (!rec.source) continue;
      const study = STUDY_FILERS.find((f) => normName(f.name).split(" ").every((w) => normName(rec.source).includes(w)) || (f.search === "Georgians First" && /georgians first/i.test(rec.source)) || /^echols, timothy|friends for tim g echols/i.test(rec.source) && f.key === "tim-echols" || /friends for fitz/i.test(rec.source) && f.key === "fitz-johnson");
      if (study) {
        const d = new Date(rec.date + "T00:00:00Z").getTime();
        const twin = recipientSeen.find((s) => s.key === study.key && s.amount === rec.amount && Math.abs(new Date(s.date + "T00:00:00Z").getTime() - d) <= 21 * 86400000);
        if (twin) { counts.payer_dropped_dup++; continue; }
      }
      const recipientId = study ? await ensureCandidateEntity(study, rec.source) : await ensureCommitteeEntity(rec.source);
      counts.payer_rows++;
      add(payer.name, Number(rec.date.slice(0, 4)), study ? study.name : rec.source, rec.amount);
      rowsOut.push({ rec, donorId, recipientId, type: "pac", label: LABEL_PAYER, reported_by: "payer committee", filer: study || null, extra: { payer_key: payer.key, sponsor: payer.sponsor } });
    }
  }

  // 3. Write
  for (const o of rowsOut) {
    const rec = o.rec; const sysInfo = SYSTEMS[rec.sys];
    const rowKey = `${rec.sys}:${rec.transactionId}`;
    const row = {
      donor_id: o.donorId, recipient_id: o.recipientId, amount: rec.amount, date: rec.date, cycle: null, type: o.type,
      source_url: `${sysInfo.site}/public/cf/reports?filerReportGuid=${rec.reportGuid || ""}`,
      metadata: {
        source: "ga_gtcfc", state: "GA", methodology_label: o.label, reported_by: o.reported_by, ga_gtcfc_row_key: rowKey,
        ga_gtcfc_system: rec.sys, ga_gtcfc_system_label: sysInfo.label, ga_gtcfc_transaction_id: rec.transactionId, ga_gtcfc_transaction_guid: rec.guid,
        ga_gtcfc_filer_entity_id: rec.filerEntityId, ga_gtcfc_filer_name: rec.filerName, ga_gtcfc_report_name: rec.report, ga_gtcfc_report_guid: rec.reportGuid, ga_gtcfc_report_id: rec.reportId, ga_gtcfc_report_version: rec.reportVersion,
        ...(rec.efileReport ? { ga_gtcfc_efile_twin_report_name: rec.efileReport, ga_gtcfc_efile_twin_transaction_id: rec.efileTransactionId } : {}),
        ga_gtcfc_report_download: `POST ${sysInfo.api}PublicFiledReportAndDownload/DownloadDocument {"documentGuid":"${rec.reportGuid}","fileName":"report","openInNewTab":true}`,
        ga_gtcfc_source_name: rec.source, ga_gtcfc_source_type: rec.sourceType, ga_gtcfc_sub_type: rec.subType, ga_gtcfc_category: rec.category,
        ga_gtcfc_employer: rec.employer || null, ga_gtcfc_occupation: rec.occupation || null, ga_gtcfc_source_city: rec.city, ga_gtcfc_source_state: rec.state,
        ga_gtcfc_regulated_entity_flag: rec.regulated, ga_gtcfc_regulated_entity_name: rec.regulatedName || null, ga_gtcfc_election: rec.election, ga_gtcfc_status: rec.status,
        ...(o.filer ? { ga_gtcfc_candidate_key: o.filer.key, ga_gtcfc_candidate_name: o.filer.name, ga_gtcfc_office: o.filer.office || null, ga_gtcfc_district: o.filer.district || null, ...(o.filer.committee_note ? { attribution_note: o.filer.committee_note } : {}) } : {}),
        ...o.extra, year: Number(rec.date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(rowKey)) { counts.duplicate++; continue; }
    const outcome = await withRetry(`insert ${rowKey}`, () => insertDonationDeduped(row));
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  console.log(`\nrecipient-side rows ${counts.recipient_rows} (skipped ${counts.skipped_unitemized} unitemized/anonymous lumps, ${counts.skipped_returns} returns/loans, ${counts.skipped_nameless} itemized rows with no contributor name, ${counts.skipped_not_payer} non-payer rows on non-PSC filers); payer-side rows ${counts.payer_rows} (${counts.payer_dropped_dup} dropped as recipient-side twins)`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    console.log(`  top recipients: ${Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  return { merged, rowsOut };
}

function reconcile(merged) {
  console.log("\n=== Reconciliation against the Energy and Policy Institute ===");
  for (const e of EPI) {
    const rows = merged.get(e.key) || [];
    const s = sumRows(rows, e);
    const pct = e.total ? (100 * s.total / e.total).toFixed(1) : "n/a";
    const assoc = s.sel.filter((r) => attributeSource(r).kind !== "other_org" && attributeSource(r).kind !== "unmatched").reduce((a, r) => a + r.amount, 0);
    const flagged = s.sel.filter((r) => r.regulated === "YES").reduce((a, r) => a + r.amount, 0);
    console.log(`${e.label}: ours $${s.total.toLocaleString()} in ${s.rows} rows vs EPI $${e.total.toLocaleString()} in ${e.rows} rows = ${pct}% ${Math.abs(s.total - e.total) / e.total <= 0.1 ? "WITHIN 10%" : "OUTSIDE 10%"}`);
    console.log(`   payer-set share by our rules $${assoc.toLocaleString()} (EPI's broader 'regulated-associated' set: $${e.associated.toLocaleString()}); filer-flagged regulated-entity gifts $${flagged.toLocaleString()}`);
  }
}

async function main() {
  if (RECONCILE_ONLY) { const { merged } = await pullStudyContributions(); reconcile(merged); return; }
  const { merged } = await run();
  reconcile(merged);
  if (!DRY) await refreshHomepageStatsCache();
}
// ga-gtcfc-whole-state.js reuses the payer rules, API client, row shaping and
// entity helpers; running this file directly still runs the study-filer load.
module.exports = {
  SYSTEMS, LABEL_RECIPIENT, STUDY_FILERS, FILER_BY_ID, PAYERS, EMPLOYER_RULES, PAYER_EXPENDITURE_SEARCHES, PAYER_SOURCE_SEARCHES, EPI,
  apiPost, pullAll, shape, attributeSource, mergeSystems, normName, slugify, isoDate, withRetry, findByKey,
  ensurePayerEntity, ensureIndividualEntity, ensureCommitteeEntity, pullStudyContributions, sumRows, loadIngestedKeys,
};
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
