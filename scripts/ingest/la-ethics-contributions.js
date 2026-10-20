// scripts/ingest/la-ethics-contributions.js
//
// Louisiana state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): Entergy's PACs and corporate giving, Cleco,
// Bernhard Capital, Meta and the Data Center Coalition to Louisiana filers,
// plus every contribution of $250 or more to the Public Service Commission
// set since 2015 and every contribution of $5,000 or more to Gov. Landry and
// the HB 827 (2024) author and committee chairs since 2023. Before this
// script the study's Louisiana money rows came from Floodlight, Mother Jones
// and the Energy and Policy Institute; this replaces them with the primary
// filings.
//
// SOURCE. The Louisiana Ethics Administration's campaign finance portal
// (https://ethics.la.gov/CampaignFinanceSearch/) is an ASP.NET WebForms site
// with no bot wall (checked 2026-10-14: plain curl gets the search form and
// a postback to PerformSearchLinkButton returns a 25-row GridView through a
// LoadSearch.aspx frameset). Its "Download E-filed Contributions" page
// (ShowPremadereports.aspx) publishes the whole e-filed contribution table
// as CSVs, which is what this script reads:
//   https://www.ethics.la.gov/Pub/CampFinan/DataDownload/ContributionReports/Contributions_2024_to_2027.csv
//   .../Contributions_2020_to_2023.csv, _2016_to_2019.csv, _2012_to_2015.csv
//   (76-178 MB each; the page said "Last updated: 10/14/2026" for the
//   current file on the day of the first load).
// Columns: FilerNumber, FilerLastName, FilerFirstName, ReportCode (F102
// candidate / F202 committee), ReportType (ANN, 30P, 10G, MON ...),
// ReportNumber (LA-nnnnnn), ContributorTypeCode (IND, BUS, PAC, LEG, FIN,
// ORG, CAN), ContributorName, address, ContributionType (CONTRIB, IN-KIND),
// ContributionDescription, ContributionDate, ContributionAmt. Louisiana
// filings carry NO employer or occupation field, which limits "executives by
// employer" to a curated name list (see ENTERGY_EXECUTIVES).
//
// The CSV's FilerNumber is not the portal's combobox id (CAN990099 etc.).
// The mapping in RECIPIENTS was made by name and checked by report number:
// a portal search by filer CAN990099 (Campbell) from 2024-01-01 returned 36
// records on report LA-127565, and the CSV has 36 rows for FilerNumber 179
// on the same report.
//
// Every row cites the filed report: the portal shows an e-filed report at
//   https://ethics.la.gov/CampaignFinanceSearch/ShowEForm.aspx?ReportID=<n>
// where <n> is the ReportNumber without its "LA-" prefix (the link the
// results grid itself uses).
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: ContributorName matches a PAYERS pattern (ENPAC and the
//      Entergy corporate variants, Cleco PAC and Cleco, Bernhard Capital,
//      Meta/Facebook, the Data Center Coalition, Hyperion-site contractors
//      Kiewit and Burns & McDonnell, GENENPAC), to ANY Louisiana filer, dated
//      on or after --psc-since (default 2015-01-01). "ATMOS ENTERGY" and
//      "CHESAPEAKE ENTERGY" (misspellings of Energy) are excluded.
//   2. Recipient-set rows: every contribution of --psc-floor (default $250,
//      Floodlight's threshold) or more to the PSC set since --psc-since, and
//      every contribution of --leg-floor (default $5,000) or more to the
//      governor / legislative set since --leg-since (default 2023-01-01).
//      Entergy executives are recognised by name only inside this set
//      (ENTERGY_EXECUTIVES), and those rows are tagged as an editorial
//      name match, never as an employer fact.
// An amended report repeats the rows of the report it replaces under a new
// ReportNumber; a (filer, contributor, date, amount) tuple seen on more than
// one report is kept once, from the highest report number.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.la_ethics_row_key, so re-runs are idempotent:
//   donor_id      pac / organization / person entity keyed
//                 la_ethics_contributor:<TYPE>:<NAME>|<ZIP> (ENPAC variants
//                 fold onto the existing FEC ENPAC row C00363879; Entergy
//                 corporate variants fold onto one organization row)
//   recipient_id  the person behind the filer (RECIPIENTS: la_ethics_filer:
//                 <CAN id>, or the existing person row named there)
//   type          'pac' (PAC), 'individual' (IND, CAN), 'corporate' (BUS,
//                 ORG, LEG, FIN)
//   metadata      source = 'la_ethics', methodology_label, reported_by,
//                 filer / report / contributor fields as filed, selection
//                 ('payer' | 'recipient_set'), payer_key, payer_match,
//                 sector_class (editorial keyword class used only for the
//                 Floodlight share), year, ingested_at.
//
// RECONCILIATION (printed at the end, --reconcile-only reads the database):
//   Floodlight (Nov 3, 2024): Entergy Louisiana, its executives and family
//   ~$350,000 to commissioners over the decade; Cleco and executives
//   $206,000; Bernhard Capital >$200,000 over seven years, $149,000 (71%) to
//   Greene; share of each commissioner's decade from utility/fossil sources:
//   Campbell 34%, Lewis 11%, Greene 34%, Francis ~50%, Skrmetta ~50%.
//   EPI (May 13, 2026, Jan 1 2025-Apr 16 2026): Young ENPAC $5,000; Hilferty
//   State Capital Solutions $500 on Feb 24, 2026; Atkins AEP $1,000 refunded.
//
// Usage:
//   node scripts/ingest/la-ethics-contributions.js --download --dry-run
//   node scripts/ingest/la-ethics-contributions.js --data-dir /tmp/la-ethics
//   node scripts/ingest/la-ethics-contributions.js --reconcile-only

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const {
  supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
const DOWNLOAD = argv.includes("--download");
function argVal(flag, dflt) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const DATA_DIR = argVal("--data-dir", path.join(os.tmpdir(), "la-ethics"));
const PSC_SINCE = argVal("--psc-since", "2015-01-01");
const LEG_SINCE = argVal("--leg-since", "2023-01-01");
const PSC_FLOOR = Number(argVal("--psc-floor", "250"));
const LEG_FLOOR = Number(argVal("--leg-floor", "5000"));
const TODAY = new Date().toISOString().slice(0, 10);
const INGESTED_AT = new Date().toISOString();

const PORTAL = "https://ethics.la.gov/CampaignFinanceSearch";
const DL_BASE = "https://www.ethics.la.gov/Pub/CampFinan/DataDownload/ContributionReports";
const FILES = ["Contributions_2012_to_2015.csv", "Contributions_2016_to_2019.csv", "Contributions_2020_to_2023.csv", "Contributions_2024_to_2027.csv"];
const METHOD_LABEL = "Louisiana state campaign contributions (Ethics Administration e-filings, reported by recipient)";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";

// ---------------------------------------------------------------------------
// Recipients: CSV FilerNumber -> who. `entity_id` reuses an existing person
// row checked by hand on 2026-10-14 (FEC contributor rows whose employer /
// occupation is the office, or the OPM Plum Book row for the governor, who
// sits on the Advisory Council on Historic Preservation ex officio).
// ---------------------------------------------------------------------------
const RECIPIENTS = {
  // Public Service Commission (elected; six-year terms)
  "179":  { can_id: "CAN990099", name: "Foster Campbell", filed_as: "Campbell, Jr., Foster L.", group: "psc", office: "Public Service Commissioner, District 5", party: "Democratic", entity_id: "d750d478-a9e4-4218-a375-2009c259ae8d" },
  "781":  { can_id: "CAN990676", name: "Eric Skrmetta", filed_as: "Skrmetta, Eric", group: "psc", office: "Public Service Commissioner, District 1", party: "Republican", entity_id: "aa28592d-d7f8-4626-aa8b-fcb3bb5459c3" },
  "952":  { can_id: "CAN990821", name: "Mike Francis", filed_as: "Francis, Mike", group: "psc", office: "Public Service Commissioner, District 4", party: "Republican" },
  "4043": { can_id: "CAN993571", name: "Craig C. Greene", filed_as: "Greene, Craig C.", group: "psc", office: "Public Service Commissioner, District 2 (2017-2024)", party: "Republican" },
  "5265": { can_id: "CAN994641", name: "Davante Lewis", filed_as: "Lewis, Davante", group: "psc", office: "Public Service Commissioner, District 3", party: "Democratic" },
  "2800": { can_id: "CAN992457", name: "Jean-Paul Coussan", filed_as: "Coussan, Jean-Paul", group: "psc", office: "Public Service Commissioner, District 2 (2025-); state senator 2024", party: "Republican" },
  // 2026 PSC candidates (EPI review)
  "3731": { can_id: "CAN993331", name: "Stephanie Hilferty", filed_as: "Hilferty, Stephanie", group: "psc", office: "2026 PSC District 1 candidate; state representative 2016-2026", party: "Republican" },
  "1373": { can_id: "CAN991158", name: "John F. Young Jr.", filed_as: "Young, Jr., John F.", group: "psc", office: "2026 PSC District 1 candidate; former Jefferson Parish President", party: "Republican" },
  "3375": { can_id: "CAN992989", name: "John E. Atkins", filed_as: "Atkins, John E", group: "psc", office: "2026 PSC District 5 candidate", party: "Republican" },
  "7069": { can_id: "CAN996202", name: "Connie Norris", filed_as: "Norris, Connie", group: "psc", office: "2026 PSC District 1 candidate", party: "Democratic" },
  "6926": { can_id: "CAN996052", name: "Christopher Justin", filed_as: "Justin, Christopher", group: "psc", office: "2026 PSC District 1 candidate", party: "No party" },
  // Governor and the HB 827 (2024) author and committee chairs
  "1625": { can_id: "CAN991431", name: "Jeff Landry", filed_as: "Landry, Jeff", group: "leg", office: "Governor of Louisiana (2024-); Attorney General 2016-2024", party: "Republican", entity_id: "31ac92ff-5dc9-4120-b074-8ea998487ea6" },
  "4414": { can_id: "CAN993879", name: "Christopher Turner", filed_as: "Turner, Christopher", group: "leg", office: "State Representative, District 12; author of HB 827 (2024)", party: "Republican" },
  "3622": { can_id: "CAN993234", name: "Julie Emerson", filed_as: "Emerson, Julie", group: "leg", office: "State Representative, District 39; chair, House Ways and Means (2024)", party: "Republican", entity_id: "f1192464-2e3f-432a-84de-f0b6fdb21b1e" },
  "3501": { can_id: "CAN993108", name: "Jack G. McFarland", filed_as: "McFarland, Jack G.", group: "leg", office: "State Representative, District 13; chair, House Appropriations (2024)", party: "Republican" },
  "1554": { can_id: "CAN991345", name: "Franklin Foil", filed_as: "Foil, Franklin J.", group: "leg", office: "State Senator, District 16; chair, Senate Revenue and Fiscal Affairs (2024)", party: "Republican" },
};
const PSC_COMMISSIONERS = ["179", "781", "952", "4043", "5265"]; // Floodlight's five (Nov 2024)

// ---------------------------------------------------------------------------
// Payers. `test` runs on the upper-cased ContributorName. `entity` is the row
// every variant folds onto (an existing id, or a new row by key).
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "enpac", test: (n) => /^(ENPAC\b|ENTERGY CORP(ORATION)?\.? (EMPLOYEE )?(PAC|POLITICAL ACTION)|ENTERGY CORPORATION EMPLOYEE PAC|ENPAC)/.test(n) || /\bENPAC\b/.test(n) && !/GENENPAC/.test(n),
    entity_id: "52b8ba56-1b32-4982-a996-8d896cb4f44c", // ENTERGY CORPORATION POLITICAL ACTION COMMITTEE (ENPAC), fec_committee:C00363879
    name: "ENTERGY CORPORATION POLITICAL ACTION COMMITTEE (ENPAC)", type: "pac", sectors: ["utilities"], sponsor: "Entergy", kind: "pac",
    note: "Louisiana filings name the committee ENPAC, ENPAC Louisiana, Entergy Corporation PAC and variants; all fold onto the federal ENPAC row (state registration PAC990054)" },
  { key: "genenpac", test: (n) => /GENENPAC/.test(n), name: "GENENPAC (Entergy Gulf States PAC)", type: "pac", sectors: ["utilities"], sponsor: "Entergy", kind: "pac",
    description: "Louisiana-registered PAC filed as GENENPAC in contributor fields; Entergy-affiliated per the name. Kept separate from ENPAC." },
  { key: "entergy_corp", test: (n, code) => /^ENTERGY\b/.test(n) && !/ENPAC|PAC\b|POLITICAL|ELECTRIC TECHNOLOGY|TRANSFER|AT&T/.test(n) && /^(BUS|ORG|LEG|FIN)$/.test(code), name: "Entergy", type: "organization", sectors: ["utilities"], sponsor: "Entergy", kind: "corporate",
    entity_id: "922a7ed3-a731-4e16-a8f6-2ee8371999c7", description: "Entergy Corporation and its Louisiana subsidiaries (Entergy Louisiana, Entergy New Orleans, Entergy Services) as named in Louisiana contribution filings; Louisiana allows corporate contributions." },
  { key: "cleco_pac", test: (n) => /^CLECO\b/.test(n) && /PAC|POLI?T?I?C?A?L ACTION/.test(n), name: "Cleco PAC (Louisiana)", type: "pac", sectors: ["utilities"], sponsor: "Cleco", kind: "pac",
    description: "Louisiana-registered PAC of Cleco Power (portal id PAC990043)." },
  { key: "cleco", test: (n, code) => /^CLECO\b/.test(n) && !/PAC|ACTION COMMITTEE|SUPPORT GROUP/.test(n) && /^(BUS|ORG|LEG|FIN)$/.test(code), name: "Cleco Power LLC", type: "organization", sectors: ["utilities"], sponsor: "Cleco", kind: "corporate",
    entity_id: "f50e6a89-cac6-4f1c-a234-37998051a179", description: "Louisiana's second-largest electric utility; corporate contributions as named in Louisiana filings." },
  { key: "bernhard", test: (n) => /^BERNHARD CAPITAL/.test(n), name: "Bernhard Capital Partners", type: "organization", sectors: ["utilities"], sponsor: "Bernhard Capital Partners", kind: "corporate",
    entity_id: "9b15aac1-9440-4599-b5e7-bb1d32d37433", description: "Baton Rouge private equity firm; bought Entergy Louisiana's gas distribution system (PSC approval Aug 14, 2024). Filed as Bernhard Capital Partners / Bernhard Capital Partners Management LP." },
  { key: "bernhard_jim", test: (n, code) => /^(JIM|JAMES M\.?) BERNHARD(,? JR\.?)?$/.test(n) && code === "IND", name: "Jim Bernhard", type: "person", sectors: ["utilities"], sponsor: "Bernhard Capital Partners", kind: "exec",
    description: "James M. Bernhard Jr., founder and managing partner of Bernhard Capital Partners (former Shaw Group CEO); personal contributions as filed in Louisiana." },
  { key: "meta", test: (n) => /^META PLATFORMS|^FACEBOOK(,? INC\.?|$)/.test(n), name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], sponsor: "Meta", kind: "corporate",
    entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999" },
  { key: "dcc", test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], sponsor: "Data Center Coalition", kind: "corporate",
    entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  { key: "laidley", test: (n) => /LAIDLEY/.test(n), name: "Laidley LLC", type: "organization", sectors: ["tech_ai"], sponsor: "Meta", kind: "corporate",
    description: "Meta affiliate that holds the Richland Parish (Hyperion) site." },
  { key: "kiewit", test: (n) => /\bKIEWIT\b/.test(n), name: "Kiewit Corporation", type: "organization", sectors: ["tech_ai"], sponsor: "Kiewit", kind: "corporate",
    description: "Contractor on Entergy's Hyperion-site generation build, as named in Louisiana filings." },
  { key: "burns_mcdonnell", test: (n) => /BURNS (&|AND) MC ?DONNELL/.test(n), name: "Burns & McDonnell", type: "organization", sectors: ["utilities"], sponsor: "Burns & McDonnell", kind: "corporate",
    description: "Engineering contractor for Entergy Louisiana, as named in Louisiana filings." },
];

// Entergy officers recognised by name inside the recipient set only. The
// Louisiana filing carries no employer, so this is an editorial name match
// and every row says so. Roles from the LPSC minutes (Hand) and Entergy's
// own leadership announcements; checked 2026-10-14.
const ENTERGY_EXECUTIVES = [
  { re: /^(LARRY|LAWRENCE)( [A-Z]\.?)? HAND$/, who: "Larry Hand", role: "Vice President, Regulatory and Public Affairs, Entergy Louisiana (named in LPSC minutes of Aug 20, 2025 and Apr 15, 2026)" },
  { re: /^PHIL(LIP)?( R\.?)? MAY$/, who: "Phillip May", role: "President and CEO, Entergy Louisiana (2015-2023)" },
  { re: /^(DREW|ANDREW)( S\.?)? MARSH$/, who: "Drew Marsh", role: "Chair and CEO, Entergy Corporation (2022-)" },
  { re: /^LEO( P\.?)? DENAULT$/, who: "Leo Denault", role: "Chair and CEO, Entergy Corporation (2013-2022)" },
  { re: /^ROD(ERICK)?( K\.?)? WEST$/, who: "Rod West", role: "Group President, Utility Operations, Entergy Corporation" },
  { re: /^MARCUS( V\.?)? BROWN$/, who: "Marcus Brown", role: "Executive Vice President and General Counsel, Entergy Corporation" },
  { re: /^KIMBERLY( A\.?)? FONTAN$/, who: "Kimberly Fontan", role: "Executive Vice President and CFO, Entergy Corporation" },
  { re: /^DEANNA( D\.?)? RODRIGUEZ$/, who: "Deanna Rodriguez", role: "President and CEO, Entergy New Orleans" },
  { re: /^CHARLES( L\.?)? RICE( JR\.?)?$/, who: "Charles Rice", role: "former President and CEO, Entergy New Orleans (named by EPI, May 13, 2026)" },
  { re: /^HALEY( R\.?)? FISACKERLY$/, who: "Haley Fisackerly", role: "President and CEO, Entergy Mississippi" },
  { re: /^PETE(R)?( S\.?)? NORGEOT$/, who: "Pete Norgeot", role: "Executive Vice President and COO, Entergy Corporation" },
];

// Editorial keyword classes for the Floodlight share (metadata only; no
// relationship rows are created from them).
const SECTOR_CLASS = [
  ["utility", /^ENTERGY\b|ENPAC|^CLECO\b|SWEPCO|SOUTHWESTERN ELECTRIC|\bAEP\b|AMERICAN ELECTRIC POWER|CENTERPOINT|ATMOS|BERNHARD|MAGNOLIA WATER|LOUISIANA WATER|WATER (CO|COMPANY|WORKS)|ELECTRIC (COOP|MEMBERSHIP)|UTILIT|\bDEMCO\b|\bSLEMCO\b|\bCLECO\b|TELEPHONE|\bAT ?& ?T\b|COX COMMUNICATIONS|ENTERGY|POWER (CO|COMPANY|LLC)|LOUISIANA GENERATING|\bLG&E\b|\bNRG\b|VISTRA|CALPINE|NEXTERA|\bEEI\b|EDISON ELECTRIC/],
  ["fossil", /\bOIL\b|\bGAS\b|PETROLEUM|EXPLORATION|DRILLING|ROYALTY|MINERAL|REFIN|CHEVRON|EXXON|\bSHELL\b|MARATHON|VALERO|PHILLIPS 66|LOGPAC|MIDSTREAM|\bLNG\b|OFFSHORE|OILFIELD|WELL SERVICE|PRODUCTION (CO|COMPANY|LLC)|PIPELINE|ENERGY|PETROCHEM|\bCITGO\b|\bKOCH\b|HALLIBURTON|SCHLUMBERGER|BAKER HUGHES|SEMPRA|CHENIERE|VENTURE GLOBAL|ENBRIDGE|KINDER MORGAN|ENERGY TRANSFER|BOARDWALK PIPELINE|ENTERPRISE PRODUCTS|TELLURIAN|\bOXY\b|OCCIDENTAL|HILCORP|LLOG|TALOS|\bW&T\b|FIELDWOOD|CANTIUM|BASIN ROYALTY|CRUDE|FRAC\b|COMPRESSION|OPERATING (CO|COMPANY|LLC)/],
  ["utility_counsel_lobby", /JONES WALKER|PHELPS DUNBAR|STONE PIGMAN|SOUTHERN STRATEGY|PICARD GROUP|ADAMS (AND|&) REESE|KEAN MILLER|TAYLOR PORTER|BREAZEALE|CORNERSTONE GOVERNMENT|HAYNIE|COURSON|ROEDEL|CAPITOL STRATEGIES|CAPITAL STRATEGIES|STATE CAPITAL SOLUTIONS|MITTENDORF|LIGHTFOOT|HARRIS DEVILLE|LONG LAW|BAKER DONELSON|FISHMAN HAYGOOD|GORDON ARATA|LISKOW|HELLER DRAPER|KELLY HART|BRADLEY ARANT|GIEGER LABORDE|DAIGLE FISSE|CHAFFE MCCALL|GOVERNMENTAL (AFFAIRS|RELATIONS)|GOVERNMENT AFFAIRS|GOVERNMENT RELATIONS|PUBLIC AFFAIRS|LOBBY/],
];

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------
async function ensureFiles() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const f of FILES) {
    const p = path.join(DATA_DIR, f);
    if (fs.existsSync(p) && fs.statSync(p).size > 1e6) continue;
    if (!DOWNLOAD) throw new Error(`${p} is missing; pass --download or fetch ${DL_BASE}/${f} into --data-dir`);
    console.log(`downloading ${f} ...`);
    const r = await fetch(`${DL_BASE}/${f}`, { headers: { "user-agent": UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${f}`);
    fs.writeFileSync(p, Buffer.from(await r.arrayBuffer()));
    console.log(`  ${(fs.statSync(p).size / 1e6).toFixed(1)} MB`);
  }
}

// Line-based CSV reader. Both exports contain lines with a stray unbalanced
// quote (149 of 340K lines in the current Louisiana file, 3 in the 2026
// Pennsylvania file); a strict RFC 4180 stream reader swallows the rest of
// the file into one field. A quoted field may still hold a newline, so a
// line with an odd number of quotes is joined with the next (up to five)
// before parsing; if that never balances, the line is split naively.
async function* csvRows(file, encoding = "utf8") {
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

function isoDate(s) {
  const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Dds|Md|Cpa|Pc|Apc|Ii|Iii|Iv|Jr|Sr)\b\.?/g, (m) => m.toUpperCase().replace("JR", "Jr").replace("SR", "Sr"));
}
function normName(s) {
  return String(s).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function classifySector(n) {
  for (const [cls, re] of SECTOR_CLASS) if (re.test(n)) return cls;
  return "other";
}
function donationType(code, name) {
  if (code === "PAC" || /\bPAC\b|POLITICAL ACTION/.test(name)) return "pac";
  if (code === "IND" || code === "CAN") return "individual";
  return "corporate"; // BUS, ORG, LEG, FIN
}
function entityTypeFor(code, name) {
  if (donationType(code, name) === "pac") return "pac";
  if (code === "IND" || code === "CAN") return "person";
  return "organization";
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
  if (error) throw error;
  if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
  });
}
// A hard-coded entity_id below can point at a row a later merge folded into
// another (migration 202 merged the ENPAC key twin 52b8ba56 into the FEC
// row 9be99451). Follow entity_redirects (old_id -> new_id), chained, before
// using one.
const redirectCache = new Map();
async function resolveRedirect(id) {
  if (redirectCache.has(id)) return redirectCache.get(id);
  let cur = id;
  for (let hop = 0; hop < 5; hop++) {
    const { data, error } = await supabase.from("entity_redirects").select("new_id").eq("old_id", cur).limit(1);
    if (error) throw error;
    if (!data || !data.length) break;
    cur = data[0].new_id;
  }
  redirectCache.set(id, cur);
  return cur;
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
// entities has a unique (lower(name), type) index and upsertEntity's
// duplicate fallback would hand back an unrelated same-name row; suffix the
// place instead (the Wisconsin lesson, migration 176).
async function uniqueName(name, type, suffix) {
  return withRetry("uniqueName", async () => {
  const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
  if (error) throw error;
  return data && data.length ? `${name} (${suffix})` : name;
  });
}

async function ensureRecipient(filerNumber) {
  const r = RECIPIENTS[filerNumber];
  const key = `la_ethics_filer:${r.can_id}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const meta = { state: "LA", la_ethics_filer_number: filerNumber, la_ethics_filer_can_id: r.can_id, la_ethics_filer_name: r.filed_as, la_ethics_office: r.office, la_ethics_party: r.party, la_ethics_group: r.group, data_center_study: true };
  if (existing) id = existing.id;
  else if (r.entity_id) { id = await resolveRedirect(r.entity_id); await patchEntity(id, { internal_key: key, la_ethics_filer_can_id: r.can_id, la_ethics_filer_number: filerNumber }, meta); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: r.name, type: "person", description: `${r.office} (${r.party}); Louisiana Ethics Administration filer ${r.can_id}.`, internal_key: key, external_ids: { la_ethics_filer_can_id: r.can_id, la_ethics_filer_number: filerNumber }, metadata: meta }));
  entityCache.set(key, id);
  return id;
}

async function ensurePayer(p) {
  const key = `la_ethics_payer:${p.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = await resolveRedirect(p.entity_id); await patchEntity(id, { internal_key_aliases_la: key }, { la_ethics_payer_key: p.key, data_center_study: true, ...(p.note ? { la_ethics_note: p.note } : {}) }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, p.type, "Louisiana"), type: p.type, description: p.description || null, internal_key: key, metadata: { state: "LA", la_ethics_payer_key: p.key, sponsor: p.sponsor, study_role: "data_center_payer", data_center_study: true }, sectors: p.sectors }));
  entityCache.set(key, id);
  return id;
}

async function ensureContributor(row, exec) {
  const code = row.ContributorTypeCode, raw = row.ContributorName;
  const type = entityTypeFor(code, raw.toUpperCase());
  const key = `la_ethics_contributor:${type}:${normName(raw)}|${(row.ContributorZip || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(row.ContributorCity || ""), row.ContributorrState || row.ContributorState || ""].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({
      name: await uniqueName(display, type, place || "Louisiana filings"), type,
      description: `Louisiana campaign contributor (${code}) as named in Ethics Administration e-filings${place ? `, ${place}` : ""}${exec ? `; ${exec.role}` : ""}.`,
      internal_key: key,
      metadata: { state: "LA", la_ethics_contributor_type_code: code, la_ethics_contributor_name: raw, la_ethics_contributor_city: row.ContributorCity || null, la_ethics_contributor_state: row.ContributorrState || row.ContributorState || null, la_ethics_contributor_zip: row.ContributorZip || null,
        ...(exec ? { entergy_executive: exec.who, entergy_role: exec.role, entergy_match: "editorial: contributor name matches the Entergy executive list in scripts/ingest/la-ethics-contributions.js; Louisiana filings carry no employer field" } : {}) },
      ...(exec ? { sectors: ["utilities"] } : {}),
    }));
  }
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Pass over the CSVs: select rows, collapse amendment copies.
// ---------------------------------------------------------------------------
// Lines that are not contributions (migration 236, the Louisiana analogue of
// 255): ContributionType OTHER ("other receipts": interest, reversals,
// offsets) and CONTRIB lines whose filed description says refund, rebate,
// reimbursement, return, interest, deposit, credit, overpayment, reversal,
// stop payment, void, returned check or accidental charge. IN-KIND lines are
// gifts of goods and always kept.
const NON_GIFT_DESC_RE = /\b(REFUND|REBATE|REIMBURS|RETURN|INTEREST|DIVIDEND|DEPOSIT|CREDIT|OVER ?PAYMENT|EXCESS PAYMENT|REVERSAL|STOP PAYMENT|ACCIDENTAL|INSUFFICIENT|NSF|CHARGEBACK|VOID)/i;
function nonContribution(row) {
  const t = String(row.ContributionType || "").toUpperCase();
  if (t === "OTHER") return true;
  return t === "CONTRIB" && NON_GIFT_DESC_RE.test(row.ContributionDescription || "");
}

function payerFor(upperName, code) {
  for (const p of PAYERS) if (p.test(upperName, code)) return p;
  return null;
}
function execFor(upperName) {
  const n = upperName.replace(/[.,]/g, "").replace(/\s+/g, " ").trim();
  for (const e of ENTERGY_EXECUTIVES) if (e.re.test(n)) return e;
  return null;
}

async function selectRows() {
  const selected = new Map(); // tupleKey -> best row
  const counts = { scanned: 0, payer: 0, recipient_set: 0, amended_copies: 0, excluded_misspelling: 0, non_contribution: 0 };
  for (const f of FILES) {
    const file = path.join(DATA_DIR, f);
    console.log(`scanning ${f} ...`);
    let n = 0;
    for await (const row of csvRows(file)) {
      n++; counts.scanned++;
      const date = isoDate(row.ContributionDate);
      const amount = Number(row.ContributionAmt);
      if (!date || !Number.isFinite(amount) || amount <= 0) continue;
      if (nonContribution(row)) { counts.non_contribution++; continue; }
      const upper = row.ContributorName.toUpperCase();
      if (/ATMOS ENTERGY|CHESAPEAKE ENTERGY/.test(upper)) { counts.excluded_misspelling++; continue; }
      const recipient = RECIPIENTS[row.FilerNumber];
      const payer = date >= PSC_SINCE ? payerFor(upper.replace(/\s+/g, " ").trim(), row.ContributorTypeCode) : null;
      let selection = null, exec = null;
      if (payer) selection = "payer";
      else if (recipient) {
        const since = recipient.group === "psc" ? PSC_SINCE : LEG_SINCE;
        const floor = recipient.group === "psc" ? PSC_FLOOR : LEG_FLOOR;
        if (date >= since && amount >= floor) selection = "recipient_set";
      }
      if (!selection) continue;
      if (recipient && (row.ContributorTypeCode === "IND" || row.ContributorTypeCode === "CAN")) exec = execFor(upper);
      // Collapse amendment copies: same filer, contributor, date, amount,
      // keep the row from the highest report number; the same tuple inside
      // ONE report is a genuine repeat and is kept (seq suffix).
      const base = `${row.FilerNumber}|${normName(upper)}|${date}|${amount.toFixed(2)}`;
      const rep = Number(String(row.ReportNumber).replace(/\D/g, "")) || 0;
      let seq = 0;
      while (selected.has(`${base}|${seq}`) && selected.get(`${base}|${seq}`).rep === rep) seq++;
      const k = `${base}|${seq}`;
      const prev = selected.get(k);
      if (prev && prev.rep !== rep) {
        counts.amended_copies++;
        if (rep < prev.rep) continue;
      }
      selected.set(k, { row, date, amount, upper, recipient, payer, exec, selection, rep, seq });
    }
    console.log(`  ${n.toLocaleString()} rows`);
  }
  for (const s of selected.values()) counts[s.selection]++;
  return { selected, counts };
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>la_ethics_row_key").filter("metadata->>source", "eq", "la_ethics").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.la_ethics_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

const unresolvedRecipients = new Map(); // payer rows to filers outside RECIPIENTS: pac/person rows keyed by filer number
async function ensureOtherFiler(row) {
  const key = `la_ethics_filer_number:${row.FilerNumber}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const isCommittee = row.ReportCode === "F202" || !row.FilerFirstName;
  const name = isCommittee ? row.FilerLastName.trim() : `${row.FilerFirstName.trim()} ${row.FilerLastName.trim()}`.replace(/\s+/g, " ");
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({
    name: await uniqueName(name, isCommittee ? "pac" : "person", "Louisiana"), type: isCommittee ? "pac" : "person",
    description: `Louisiana ${isCommittee ? "political committee" : "candidate"} filer ${row.FilerNumber} (Ethics Administration e-filings; name as filed: ${row.FilerLastName}${row.FilerFirstName ? ", " + row.FilerFirstName : ""}).`,
    internal_key: key, metadata: { state: "LA", la_ethics_filer_number: row.FilerNumber, la_ethics_filer_name: `${row.FilerLastName}${row.FilerFirstName ? ", " + row.FilerFirstName : ""}`, la_ethics_filer_kind: isCommittee ? "committee" : "candidate" },
  }));
  entityCache.set(key, id);
  unresolvedRecipients.set(row.FilerNumber, name);
  return id;
}

async function load(selected) {
  const ingested = await loadIngestedKeys();
  // Pages are read in id order: PostgREST .range() without .order() has no
  // stable order, and a 2,718-key preload read that way missed 1,049 keys on
  // 2026-10-14, so the resumed run inserted those rows twice.
  if (ingested.size) console.log(`${ingested.size} la_ethics rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of selected.values()) {
    const { row, date, amount, upper, recipient, payer, exec, selection } = s;
    const rowKey = crypto.createHash("sha1").update(`${row.FilerNumber}|${row.ReportNumber}|${upper}|${date}|${amount.toFixed(2)}|${s.seq}`).digest("hex").slice(0, 24);
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const recipientId = recipient ? await ensureRecipient(row.FilerNumber) : await ensureOtherFiler(row);
    const donorId = payer ? await ensurePayer(payer) : await ensureContributor(row, exec);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const reportId = String(row.ReportNumber).replace(/\D/g, "");
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: donationType(row.ContributorTypeCode, upper),
      source_url: reportId ? `${PORTAL}/ShowEForm.aspx?ReportID=${reportId}` : `${PORTAL}/`,
      metadata: {
        source: "la_ethics", state: "LA", methodology_label: METHOD_LABEL, reported_by: "recipient",
        la_ethics_row_key: rowKey, selection,
        la_ethics_filer_number: row.FilerNumber, la_ethics_filer_name: `${row.FilerLastName}${row.FilerFirstName ? ", " + row.FilerFirstName : ""}`,
        ...(recipient ? { la_ethics_filer_can_id: recipient.can_id, la_ethics_recipient_group: recipient.group } : {}),
        la_ethics_report_number: row.ReportNumber, la_ethics_report_code: row.ReportCode, la_ethics_report_type: row.ReportType,
        la_ethics_contributor_type_code: row.ContributorTypeCode, la_ethics_contributor_name: row.ContributorName,
        la_ethics_contributor_city: row.ContributorCity || null, la_ethics_contributor_state: row.ContributorrState || row.ContributorState || null, la_ethics_contributor_zip: row.ContributorZip || null,
        la_ethics_contribution_type: row.ContributionType, ...(row.ContributionDescription ? { la_ethics_description: row.ContributionDescription.slice(0, 200) } : {}),
        ...(payer ? { payer_key: payer.key, payer_sponsor: payer.sponsor, payer_match: "contributor name pattern (scripts/ingest/la-ethics-contributions.js PAYERS)" } : {}),
        ...(exec ? { entergy_executive: exec.who, entergy_role: exec.role, payer_match: "editorial: contributor name matches the Entergy executive list; Louisiana filings carry no employer field" } : {}),
        sector_class: payer ? (payer.sectors[0] === "utilities" ? "utility" : "other_payer") : (exec ? "utility" : classifySector(upper)),
        sector_class_method: "editorial keyword classification for the Floodlight share, not a fact about the contributor",
        year: Number(date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    const outcome = await withRetry("insertDonation", () => insertDonationDeduped(donation));
    counts[outcome] = (counts[outcome] || 0) + 1;
    if (n % 500 === 0) console.log(`  ${n.toLocaleString()} rows: ${JSON.stringify(counts)}`);
  }
  console.log(`load: ${JSON.stringify(counts)}`);
  if (unresolvedRecipients.size) console.log(`payer money reached ${unresolvedRecipients.size} filers outside RECIPIENTS (pac/person rows keyed la_ethics_filer_number:<n>)`);
  return counts;
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------
function fmt(n) { return "$" + Math.round(n).toLocaleString(); }

async function rowsForReconciliation(selected) {
  if (!RECONCILE_ONLY) {
    return Array.from(selected.values()).map((s) => ({ filer: s.row.FilerNumber, date: s.date, amount: s.amount, payer_key: s.payer ? s.payer.key : null, exec: !!s.exec, cls: s.payer ? (s.payer.sectors[0] === "utilities" ? "utility" : "other_payer") : (s.exec ? "utility" : classifySector(s.upper)), name: s.upper }));
  }
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("amount, date, metadata").filter("metadata->>source", "eq", "la_ethics").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) out.push({ filer: d.metadata.la_ethics_filer_number, date: d.date, amount: Number(d.amount), payer_key: d.metadata.payer_key || null, exec: !!d.metadata.entergy_executive, cls: d.metadata.sector_class, name: (d.metadata.la_ethics_contributor_name || "").toUpperCase() });
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function reconcile(selected) {
  const rows = await rowsForReconciliation(selected);
  const W0 = "2014-11-01", W1 = "2024-10-31"; // Floodlight: "the past decade" as of Nov 3, 2024
  const inWin = (r) => r.date >= W0 && r.date <= W1;
  const sum = (arr) => arr.reduce((a, r) => a + r.amount, 0);
  console.log(`\n=== Floodlight (Nov 3, 2024) vs Ethics filings, window ${W0}..${W1}, five commissioners, contributions >= $${PSC_FLOOR} ===`);
  const comm = rows.filter((r) => PSC_COMMISSIONERS.includes(r.filer) && inWin(r) && r.amount >= PSC_FLOOR);
  const entergy = comm.filter((r) => ["enpac", "genenpac", "entergy_corp"].includes(r.payer_key) || r.exec);
  const bernKeys = ["bernhard", "bernhard_jim"];
  const pct = (a, b) => (b ? `${(100 * a / b).toFixed(0)}%` : "n/a");
  console.log(`Entergy PACs + corporate + named executives to commissioners: ${fmt(sum(entergy))} vs Floodlight ~$350,000 (${pct(sum(entergy), 350000)}); PAC ${fmt(sum(entergy.filter((r) => r.payer_key === "enpac" || r.payer_key === "genenpac")))}, corporate ${fmt(sum(entergy.filter((r) => r.payer_key === "entergy_corp")))}, executives by name ${fmt(sum(entergy.filter((r) => r.exec)))}. Floodlight also counted executives' family members, who cannot be identified without an employer field.`);
  const cleco = comm.filter((r) => ["cleco", "cleco_pac"].includes(r.payer_key));
  console.log(`Cleco PAC + corporate to commissioners: ${fmt(sum(cleco))} vs Floodlight $206,000 (${pct(sum(cleco), 206000)}) (Floodlight included Cleco executives, not identifiable here).`);
  const bern = rows.filter((r) => PSC_COMMISSIONERS.includes(r.filer) && bernKeys.includes(r.payer_key) && r.date >= "2017-08-14" && r.date <= "2024-08-14");
  console.log(`Bernhard Capital Partners + Jim Bernhard to commissioners, 7 years to Aug 14, 2024: ${fmt(sum(bern))} vs Floodlight >$200,000; to Greene ${fmt(sum(bern.filter((r) => r.filer === "4043")))} vs $149,000 (firm ${fmt(sum(bern.filter((r) => r.payer_key === "bernhard")))}, Jim Bernhard personally ${fmt(sum(bern.filter((r) => r.payer_key === "bernhard_jim")))}).`);
  const target = { "179": 34, "5265": 11, "4043": 34, "952": 50, "781": 50 };
  for (const f of PSC_COMMISSIONERS) {
    const mine = comm.filter((r) => r.filer === f);
    const uf = mine.filter((r) => ["utility", "fossil", "utility_counsel_lobby"].includes(r.cls));
    const share = sum(mine) ? 100 * sum(uf) / sum(mine) : 0;
    const diff = Math.abs(share - target[f]);
    console.log(`${RECIPIENTS[f].name}: ${fmt(sum(uf))} of ${fmt(sum(mine))} = ${share.toFixed(0)}% utility/fossil/counsel by keyword (utility ${fmt(sum(mine.filter((r) => r.cls === "utility")))}, fossil ${fmt(sum(mine.filter((r) => r.cls === "fossil")))}, counsel/lobby ${fmt(sum(mine.filter((r) => r.cls === "utility_counsel_lobby")))}) vs Floodlight ${target[f]}% -> ${diff <= 10 ? "within 10 points" : "OUTSIDE 10 points"} (${mine.length} rows)`);
  }
  console.log(`\n=== EPI (May 13, 2026), Jan 1, 2025 - Apr 16, 2026 ===`);
  const epi = (f, test) => rows.filter((r) => r.filer === f && r.date >= "2025-01-01" && r.date <= "2026-04-16" && test(r));
  const young = epi("1373", (r) => r.payer_key === "enpac");
  console.log(`Young: ENPAC ${fmt(sum(young))} vs EPI $5,000 ${young.map((r) => r.date).join(", ")}`);
  const hil = epi("3731", (r) => /STATE CAPITAL SOLUTIONS/.test(r.name));
  console.log(`Hilferty: State Capital Solutions ${fmt(sum(hil))} on ${hil.map((r) => r.date).join(", ") || "none"} vs EPI $500 on 2026-02-24`);
  const atk = epi("3375", (r) => /\bAEP\b|AMERICAN ELECTRIC POWER/.test(r.name));
  console.log(`Atkins: AEP ${fmt(sum(atk))} on ${atk.map((r) => r.date).join(", ") || "none"} vs EPI $1,000 (refunded Mar/Apr 2026; refunds are expenditures, not in this file)`);
  console.log(`\n=== Payer set to the governor and HB 827 set since ${LEG_SINCE} ===`);
  for (const f of Object.keys(RECIPIENTS).filter((k) => RECIPIENTS[k].group === "leg")) {
    const mine = rows.filter((r) => r.filer === f && r.payer_key && r.date >= LEG_SINCE);
    const by = {};
    for (const r of mine) by[r.payer_key] = (by[r.payer_key] || 0) + r.amount;
    console.log(`${RECIPIENTS[f].name}: ${Object.entries(by).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "$0 from the payer set"}`);
  }
  console.log(`\n=== Payer totals to all Louisiana filers since ${PSC_SINCE} ===`);
  const byPayer = {};
  for (const r of rows) if (r.payer_key) { byPayer[r.payer_key] = byPayer[r.payer_key] || { n: 0, amt: 0 }; byPayer[r.payer_key].n++; byPayer[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(byPayer).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Louisiana Ethics e-filed contributions${DRY ? " [DRY RUN]" : ""}; PSC set from ${PSC_SINCE} (floor $${PSC_FLOOR}), governor/legislative set from ${LEG_SINCE} (floor $${LEG_FLOOR}); data ${DATA_DIR}`);
  let selected = new Map();
  if (!RECONCILE_ONLY) {
    await ensureFiles();
    const r = await selectRows();
    selected = r.selected;
    console.log(`selected ${selected.size} rows: ${JSON.stringify(r.counts)}`);
    await load(selected);
  }
  await reconcile(selected);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}

main().catch((e) => { console.error(e); process.exit(1); });
