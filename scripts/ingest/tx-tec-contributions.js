// scripts/ingest/tx-tec-contributions.js
//
// Texas state campaign money from the Texas Ethics Commission (TEC) bulk
// export, for the data center study (docs/reports/QPQ-Data-Center-Study.md
// section 6.3, ticket DC-7 in docs/reports/WORK-PLAN.md). Before this script
// the Texas rows in the study came from KSAT, Texas Monthly and Transparency
// USA; this replaces them with the primary filings.
//
// SOURCE. TEC publishes every electronically filed campaign finance report
// since July 2000 as one zip of CSVs:
//   https://prd.tecprd.ethicsefile.com/public/cf/public/TEC_CF_CSV.zip
//   (linked from https://www.ethics.state.tx.us/search/cf/; data dictionary
//   at https://www.ethics.state.tx.us/data/search/cf/CFS-ReadMe.txt)
// The zip is ~1 GB and unpacks to ~18 GB. Download and unzip it into an
// empty directory OUTSIDE the repo and pass that directory as --data-dir.
// Files used:
//   filers.csv        filer index: filer id, type (COH, SPAC, GPAC, ...),
//                     name, office held / sought, district
//   contribs_##.csv   Schedule A/C contribution records (the readme calls
//                     this ContributionData). cont_ss.csv and cont_t.csv
//                     hold special-session and pre-election ("telegram")
//                     reports that are re-reported on the next regular
//                     report; they are skipped so nothing double counts.
// Every row cites the filed report:
//   https://prd.tecprd.ethicsefile.com/public/cf/<received year>/pdfs/ScrubbedReport_<reportInfoIdent>.PDF
// which is the "PDF Data" link TEC's own search shows for the report number.
//
// WHAT IS KEPT. Contributions dated on or after --since (default 2023-01-01)
// on schedules A1/A2/AJ1/AS1/AS2 (monetary and in-kind political
// contributions) and C1/C2 (corporate/labor contributions, which Texas only
// allows to general-purpose committees and parties), excluding rows TEC flags
// as superseded by an amended report (infoOnlyFlag = Y), pledges (B, D) and
// refunds (K), where
//   (a) the contributor is in the PAYER set below (matched on the reported
//       contributor organization name, on the named executives, or for
//       individuals on the reported employer), or
//   (b) the recipient filer is in the POLITICIAN set below and the amount is
//       at least --recipient-floor (default $10,000; Texas has no
//       contribution limits, so this is where the large individual money
//       to the governor and the Senate / House committee members lives).
// Employer matching only applies under (b): a payer PAC's own payroll
// receipts (Oncor's state PAC reports ~130,000 employee deductions) are not
// money to politicians.
//
// WRITES. donations rows with
//   donor_id      the payer entity (existing FEC-keyed rows are reused when
//                 TEC reports the federal PAC's FEC id, or via the curated
//                 map below; otherwise a tec:contributor:* / tec:person:*
//                 keyed entity)
//   recipient_id  a person entity for the candidate/officeholder (keyed
//                 tec:filer:<COH filer id>; metadata.state = 'TX',
//                 metadata.legislature = 'tx_legislature' for legislators),
//                 or a pac entity for a committee recipient. Money reported
//                 by a candidate's specific-purpose committee ("Texans for
//                 Greg Abbott") is attached to the person, with the committee
//                 recorded in metadata and linked by an affiliated_with edge.
//   type          'pac' for committee contributors, 'corporate' for other
//                 ENTITY contributors, 'individual' for people
//   metadata      source = 'tx_tec', methodology_label, TEC filer id and
//                 name, report id, contribution id, schedule, raw contributor
//                 name / employer / occupation, in_kind, payer key
//
// Usage:
//   node scripts/ingest/tx-tec-contributions.js --data-dir /path/to/unzipped --dry-run
//   node scripts/ingest/tx-tec-contributions.js --data-dir /path/to/unzipped
//   node scripts/ingest/tx-tec-contributions.js --data-dir ... --since 2023-01-01 --recipient-floor 10000
//   node scripts/ingest/tx-tec-contributions.js --data-dir ... --dry-run --files contribs_10
//   node scripts/ingest/tx-tec-contributions.js --reconcile-only      # DB-side checks only

const fs = require("fs");
const path = require("path");
const {
  supabase, findEntityIdByKey,
  upsertEntity, upsertRelationship, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
function flag(name) { return args.includes(name); }
function opt(name, dflt) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt;
}
const DRY_RUN = flag("--dry-run");
const RECONCILE_ONLY = flag("--reconcile-only");
const DATA_DIR = opt("--data-dir", null);
const SINCE = opt("--since", "2023-01-01").replace(/-/g, "");
const RECIPIENT_FLOOR = Number(opt("--recipient-floor", "10000"));
const FILE_FILTER = opt("--files", null);
const MAX_ROWS = Number(opt("--max-rows", "0"));
const CONCURRENCY = Math.max(1, Number(opt("--concurrency", "8")));

const METHOD_LABEL = "Texas state campaign contributions (TEC, reported by recipient)";
const INGESTED_AT = new Date().toISOString();
const TEC_DATA_URL = "https://www.ethics.state.tx.us/search/cf/";

function reportUrl(reportId, receivedDt) {
  return `https://prd.tecprd.ethicsefile.com/public/cf/${String(receivedDt).slice(0, 4)}/pdfs/ScrubbedReport_${reportId}.PDF`;
}

// ---------------------------------------------------------------------------
// POLITICIAN set. TEC filer ids resolved from filers.csv on 2026-10-14. A
// person can report through a candidate/officeholder (COH) account and a
// specific-purpose committee (SPAC) that carries most of the money; both are
// listed and both attach to the one person entity. existing_* ids point at
// rows already in the database so no twins are created.
// ---------------------------------------------------------------------------

const SEN_BC = "senate_business_commerce_89r";
const HOUSE_SA = "house_state_affairs_89r";

const POLITICIANS = [
  { key: "tec:filer:00019652", name: "Greg Abbott", filers: ["00019652", "00051153"], office: "Governor of Texas", study_role: "governor",
    committees: { "00051153": { name: "Texans for Greg Abbott", existing_id: "644a2055-5a26-4d38-b874-d8061f928646" } },
    description: "Governor of Texas since 2015. Signed SB 6 (2025) and, in 2026, directed the ERCOT/PUCT data center audit and the TCEQ permit halt." },
  { key: "tec:filer:00057897", name: "Dan Patrick", filers: ["00057897", "00064090"], office: "Lieutenant Governor of Texas", study_role: "lt_governor",
    committees: { "00064090": { name: "Texans for Dan Patrick", existing_id: "2fd5a3b0-6a92-45fe-bf89-c211007a448e" } },
    description: "Lieutenant Governor of Texas since 2015; presides over the Texas Senate and named SB 6 (2025) a priority bill." },
  { key: "tec:filer:00036483", name: "Phil King", filers: ["00036483"], chamber: "senate", district: 10, committees_89r: [SEN_BC], study_role: "sb6_author",
    existing_id: "8ff57270-5113-4ab2-b758-89d6a9fb4fef",
    description: "Texas state senator (R-Weatherford, SD-10), vice chair of Senate Business & Commerce; author of SB 6 (2025) and SB 1015 (2023)." },
  { key: "tec:filer:00065996", name: "Charles Schwertner", filers: ["00065996", "00065997"], chamber: "senate", district: 5, committees_89r: [SEN_BC], study_role: "sb6_joint_author",
    committees: { "00065997": { name: "Texans for Charles Schwertner", existing_id: "e599856f-2553-40c4-9fb4-298b3a8e8df2" } },
    description: "Texas state senator (R-Georgetown, SD-5), chair of Senate Business & Commerce; joint author of SB 6 (2025)." },
  { key: "tec:filer:00020493", name: "Todd Hunter", filers: ["00020493"], chamber: "house", district: 32, study_role: "named_in_study",
    description: "Texas state representative (R-Corpus Christi, HD-32)." },
  { key: "tec:filer:00037510", name: "Joan Huffman", filers: ["00037510", "00065047"], chamber: "senate", district: 17, study_role: "senate_finance_chair",
    committees: { "00065047": { name: "Texans for Joan Huffman" } },
    description: "Texas state senator (R-Houston, SD-17), chair of Senate Finance; 2026 candidate for Attorney General." },
  { key: "tec:filer:00057801", name: "Kelly Hancock", filers: ["00057801", "00067719"], office: "Acting Comptroller of Texas (2025–2026); 2026 comptroller candidate", study_role: "comptroller_candidate_2026",
    committees: { "00067719": { name: "Texans for Kelly Hancock SPAC", existing_id: "a2179b10-94da-4037-bb83-77eff1112d6d" } },
    description: "Former Texas state senator (R-North Richland Hills); acting Comptroller from July 2025; 2026 comptroller candidate." },
  { key: "tec:filer:00030098", name: "Christi Craddick", filers: ["00030098"], office: "Texas Railroad Commissioner; 2026 comptroller candidate", study_role: "comptroller_candidate_2026",
    description: "Texas Railroad Commissioner since 2012; 2026 candidate for Comptroller." },
  { key: "tec:filer:00069651", name: "Don Huffines", filers: ["00069651"], office: "2026 comptroller candidate", study_role: "comptroller_candidate_2026",
    description: "Former Texas state senator; 2026 candidate for Comptroller." },
  { key: "tec:filer:00084783", name: "Sarah Eckhardt", filers: ["00084783"], chamber: "senate", district: 14, study_role: "comptroller_candidate_2026",
    description: "Texas state senator (D-Austin, SD-14); 2026 candidate for Comptroller." },
  // Senate Business & Commerce, 89th Regular Session (chair Schwertner, vice chair King above)
  { key: "tec:filer:00069541", name: "César Blanco", filers: ["00069541"], chamber: "senate", district: 29, committees_89r: [SEN_BC] },
  { key: "tec:filer:00067809", name: "Donna Campbell", filers: ["00067809"], chamber: "senate", district: 25, committees_89r: [SEN_BC] },
  { key: "tec:filer:00085712", name: "Brent Hagenbuch", filers: ["00085712", "00088740"], chamber: "senate", district: 30, committees_89r: [SEN_BC],
    committees: { "00088740": { name: "Friends of Brent Hagenbuch" } } },
  { key: "tec:filer:00086098", name: "Adam Hinojosa", filers: ["00086098", "00089230"], chamber: "senate", district: 27, committees_89r: [SEN_BC],
    committees: { "00089230": { name: "Friends of Adam Hinojosa" } } },
  { key: "tec:filer:00081605", name: "Nathan Johnson", filers: ["00081605"], chamber: "senate", district: 16, committees_89r: [SEN_BC] },
  { key: "tec:filer:00041354", name: "Lois Kolkhorst", filers: ["00041354"], chamber: "senate", district: 18, committees_89r: [SEN_BC] },
  { key: "tec:filer:00042411", name: "José Menéndez", filers: ["00042411"], chamber: "senate", district: 26, committees_89r: [SEN_BC] },
  { key: "tec:filer:00085798", name: "Kevin Sparks", filers: ["00085798"], chamber: "senate", district: 31, committees_89r: [SEN_BC] },
  { key: "tec:filer:00020971", name: "Judith Zaffirini", filers: ["00020971"], chamber: "senate", district: 21, committees_89r: [SEN_BC] },
  // House State Affairs, 89th Regular Session
  { key: "tec:filer:00067681", name: "Ken King", filers: ["00067681"], chamber: "house", district: 88, committees_89r: [HOUSE_SA], study_role: "house_state_affairs_chair" },
  { key: "tec:filer:00057411", name: "Ana Hernandez", filers: ["00057411"], chamber: "house", district: 143, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00054808", name: "Rafael Anchía", filers: ["00054808"], chamber: "house", district: 103, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00051651", name: "Drew Darby", filers: ["00051651"], chamber: "house", district: 72, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00019811", name: "Yvonne Davis", filers: ["00019811"], chamber: "house", district: 111, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00029493", name: "Charlie Geren", filers: ["00029493"], chamber: "house", district: 99, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00051797", name: "Ryan Guillen", filers: ["00051797"], chamber: "house", district: 31, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00084135", name: "Lacey Hull", filers: ["00084135"], chamber: "house", district: 138, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00088263", name: "John McQueeney", filers: ["00088263"], chamber: "house", district: 97, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00069477", name: "Will Metcalf", filers: ["00069477"], chamber: "house", district: 16, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00062288", name: "Dade Phelan", filers: ["00062288"], chamber: "house", district: 21, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00021186", name: "Richard Peña Raymond", filers: ["00021186", "00067623"], chamber: "house", district: 42, committees_89r: [HOUSE_SA],
    committees: { "00067623": { name: "Representative Richard Pena Raymond Future of Texas Fund" } } },
  { key: "tec:filer:00020664", name: "John Smithee", filers: ["00020664"], chamber: "house", district: 86, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00020791", name: "Senfronia Thompson", filers: ["00020791"], chamber: "house", district: 141, committees_89r: [HOUSE_SA] },
  { key: "tec:filer:00062790", name: "Chris Turner", filers: ["00062790"], chamber: "house", district: 101, committees_89r: [HOUSE_SA] },
];

const FILER_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const f of p.filers) FILER_TO_POLITICIAN.set(f, p);

// ---------------------------------------------------------------------------
// PAYER set. `org` matches contributorNameOrganization (ENTITY rows);
// `employer` matches contributorEmployer on INDIVIDUAL rows (politician-set
// recipients only); `person` matches a named executive by last/first name.
// `entity` says which database row the money attaches to: an existing
// internal_key, a curated existing id (rows that predate internal keys), or
// a new tec:* key. PAC rows that carry an FEC id are first matched to the
// FEC-keyed entity for that committee.
// ---------------------------------------------------------------------------

const PAC = /(\bPAC\b|POLITICAL ACTION)/i;

const PAYERS = [
  // Utilities and generators
  { key: "oncor_pac", kind: "pac", org: /\bONCOR\b/i, requirePac: true, entity: { key: "tec:contributor:ONCOR_TEXAS_STATE_PAC", name: "Oncor Texas State PAC", type: "pac", sectors: ["utilities"], description: "Oncor Electric Delivery's Texas state political action committee (TEC filer). Reported by recipients as 'Oncor Texas State PAC', 'ONCOR PAC' and variants." } },
  { key: "oncor_corp", kind: "corporate", org: /^ONCOR( ELECTRIC DELIVERY)?\b/i, entity: { key: "lda_client:ONCOR_ELECTRIC_DELIVERY", name: "ONCOR ELECTRIC DELIVERY", type: "organization", sectors: ["utilities"] } },
  { key: "oncor_employee", kind: "employee", employer: /\bONCOR\b/i, company: "Oncor Electric Delivery", sectors: ["utilities"] },
  { key: "vistra_pac", kind: "pac", org: /\bVISTRA\b/i, requirePac: true, entity: { key: "tec:contributor:VISTRA_EMPLOYEE_STATE_PAC", name: "Vistra Employee State PAC", type: "pac", sectors: ["utilities"], description: "Vistra Corp.'s employee state political action committee (TEC filer). Reported by recipients as 'Vistra Employee PAC', 'Vistra Employee State Political Action Committee of Vistra Corp.' and variants." } },
  { key: "vistra_corp", kind: "corporate", org: /^VISTRA\b/i, entity: { key: "lda_client:VISTRA_CORPORATE_SERVICES_COMPANY_(FKA_VISTRA_CORP.)", name: "VISTRA CORPORATE SERVICES COMPANY (FKA VISTRA CORP.)", type: "organization", sectors: ["utilities"] } },
  { key: "vistra_employee", kind: "employee", employer: /\bVISTRA\b/i, company: "Vistra Corp.", sectors: ["utilities"] },
  { key: "nrg_pac", kind: "pac", org: /\bNRG\b/i, requirePac: true, entity: { key: "tec:contributor:NRG_ENERGY_PAC", name: "NRG Energy PAC", type: "pac", sectors: ["utilities"], description: "NRG Energy's political action committee as reported to the Texas Ethics Commission ('NRG Energy Inc PAC' and variants)." } },
  { key: "nrg_corp", kind: "corporate", org: /^(THE )?NRG\b/i, entity: { key: "tec:contributor:NRG_ENERGY_INC", name: "NRG Energy, Inc.", type: "organization", sectors: ["utilities"], description: "Houston-based power generator and retail electricity provider." } },
  { key: "nrg_employee", kind: "employee", employer: /\bNRG\b/i, company: "NRG Energy", sectors: ["utilities"] },
  { key: "centerpoint_pac", kind: "pac", org: /CENTERPOINT/i, requirePac: true, entity: { key: "tec:contributor:CENTERPOINT_ENERGY_PAC", name: "CenterPoint Energy PAC", type: "pac", sectors: ["utilities"], description: "CenterPoint Energy, Inc.'s political action committee as reported to the Texas Ethics Commission." } },
  { key: "centerpoint_corp", kind: "corporate", org: /^CENTERPOINT/i, entity: { key: "lda_client:CENTERPOINT_ENERGY,_INC.", name: "CENTERPOINT ENERGY, INC.", type: "organization", sectors: ["utilities"] } },
  { key: "centerpoint_employee", kind: "employee", employer: /CENTERPOINT/i, company: "CenterPoint Energy", sectors: ["utilities"] },
  { key: "nextera_pac", kind: "pac", org: /NEXTERA/i, requirePac: true, entity: { key: "tec:contributor:NEXTERA_ENERGY_PAC", name: "NextEra Energy PAC", type: "pac", sectors: ["utilities"], description: "NextEra Energy, Inc.'s political action committee as reported to the Texas Ethics Commission." } },
  { key: "nextera_corp", kind: "corporate", org: /^NEXTERA/i, entity: { key: "lda_client:NEXTERA_ENERGY,_INC.", name: "NEXTERA ENERGY, INC.", type: "organization", sectors: ["utilities"] } },
  { key: "nextera_employee", kind: "employee", employer: /NEXTERA/i, company: "NextEra Energy", sectors: ["utilities"] },
  { key: "epe_pac", kind: "pac", org: /EL PASO ELECTRIC/i, requirePac: true, entity: { key: "tec:contributor:EL_PASO_ELECTRIC_EMPLOYEE_PAC", name: "El Paso Electric Employee PAC", type: "pac", sectors: ["utilities"], description: "El Paso Electric Company's employee political action committee (TEC filer)." } },
  { key: "epe_corp", kind: "corporate", org: /^EL PASO ELECTRIC/i, entity: { key: "tec:contributor:EL_PASO_ELECTRIC_COMPANY", name: "El Paso Electric Company", type: "organization", sectors: ["utilities"] } },
  { key: "epe_employee", kind: "employee", employer: /EL PASO ELECTRIC/i, company: "El Paso Electric", sectors: ["utilities"] },
  // Energy Transfer and its executives
  { key: "et_pac", kind: "pac", org: /ENERGY TRANSFER/i, requirePac: true, entity: { key: "tec:contributor:ENERGY_TRANSFER_PARTNERS_TEXAS_PAC", name: "Energy Transfer Partners Texas PAC", type: "pac", sectors: ["energy_fossil_fuels"], description: "Energy Transfer's Texas state political action committee (TEC filer)." } },
  { key: "et_corp", kind: "corporate", org: /^ENERGY TRANSFER/i, entity: { existing_id: "6ab8a37a-7883-4edd-a59b-4b8f9a724871", key: "tec:contributor:ENERGY_TRANSFER_LP", name: "ENERGY TRANSFER LP", type: "organization", sectors: ["energy_fossil_fuels"] } },
  { key: "kelcy_warren", kind: "person", person: { last: /^WARREN$/i, first: /^KELCY\b/i }, entity: { key: "person_kelcy_warren", name: "Kelcy Warren", type: "person", sectors: ["energy_fossil_fuels"] }, employer_hint: "Energy Transfer" },
  { key: "thomas_long", kind: "person", person: { last: /^LONG$/i, first: /^(THOMAS|TOM)\b/i, employer: /ENERGY TRANSFER/i }, entity: { key: "tec:person:LONG_THOMAS_ENERGY_TRANSFER", name: "Thomas E. Long", type: "person", sectors: ["energy_fossil_fuels"], description: "Co-chief executive officer of Energy Transfer LP (Dallas). Not the same person as the Florida sports adviser of the same name in the FEC data." }, employer_hint: "Energy Transfer" },
  { key: "et_employee", kind: "employee", employer: /ENERGY TRANSFER/i, company: "Energy Transfer", sectors: ["energy_fossil_fuels"] },
  // Hyperscalers and data center developers
  { key: "oracle_pac", kind: "pac", org: /\bORACLE\b/i, requirePac: true, entity: { key: "tec:contributor:ORACLE_PAC", name: "Oracle America, Inc. PAC (Oracle PAC)", type: "pac", sectors: ["tech_ai"] } },
  { key: "oracle_corp", kind: "corporate", org: /^ORACLE\b/i, entity: { key: "lda_client:ORACLE_CORPORATION", name: "ORACLE CORPORATION", type: "organization", sectors: ["tech_ai"] } },
  { key: "oracle_employee", kind: "employee", employer: /\bORACLE\b/i, company: "Oracle", sectors: ["tech_ai"] },
  { key: "microsoft_pac", kind: "pac", org: /MICROSOFT/i, requirePac: true, entity: { key: "pac_microsoft", name: "Microsoft PAC (MSPAC)", type: "pac", sectors: ["tech_ai"] } },
  { key: "microsoft_corp", kind: "corporate", org: /^MICROSOFT/i, entity: { key: "funder_microsoft", name: "Microsoft", type: "organization", sectors: ["tech_ai"] } },
  { key: "microsoft_employee", kind: "employee", employer: /MICROSOFT/i, company: "Microsoft", sectors: ["tech_ai"] },
  { key: "meta_pac", kind: "pac", org: /META PLATFORMS|FACEBOOK/i, requirePac: true, entity: { key: "pac_meta", name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"] } },
  { key: "meta_corp", kind: "corporate", org: /^(META PLATFORMS|FACEBOOK)/i, entity: { key: "lda_client:META_PLATFORMS,_INC.", name: "Meta Platforms", type: "organization", sectors: ["tech_ai"] } },
  { key: "meta_employee", kind: "employee", employer: /META PLATFORMS|\bFACEBOOK\b|^META$/i, company: "Meta Platforms", sectors: ["tech_ai"] },
  { key: "google_pac", kind: "pac", org: /\bGOOGLE\b|ALPHABET/i, requirePac: true, entity: { key: "pac_google", name: "Google/Alphabet NetPAC", type: "pac", sectors: ["tech_ai"] } },
  { key: "google_corp", kind: "corporate", org: /^(GOOGLE|ALPHABET)\b/i, entity: { key: "org_google", name: "Alphabet/Google", type: "organization", sectors: ["tech_ai"] } },
  { key: "google_employee", kind: "employee", employer: /\bGOOGLE\b|^ALPHABET\b/i, company: "Google", sectors: ["tech_ai"] },
  { key: "amazon_pac", kind: "pac", org: /\bAMAZON\b/i, requirePac: true, entity: { key: "pac_amazon", name: "Amazon PAC", type: "pac", sectors: ["tech_ai"] } },
  { key: "amazon_corp", kind: "corporate", org: /^AMAZON\b/i, entity: { key: "company_ticker_AMZN", name: "Amazon.com Inc", type: "organization", sectors: ["tech_ai"] } },
  { key: "amazon_employee", kind: "employee", employer: /\bAMAZON\b|\bAWS\b/i, company: "Amazon", sectors: ["tech_ai"] },
  { key: "crusoe_corp", kind: "corporate", org: /^CRUSOE\b/i, entity: { key: "lda_client:CRUSOE_TECHNOLOGIES_(FKA_CRUSOE_ENERGY)", name: "CRUSOE TECHNOLOGIES (FKA CRUSOE ENERGY)", type: "organization", sectors: ["tech_ai"] } },
  { key: "crusoe_employee", kind: "employee", employer: /\bCRUSOE\b/i, company: "Crusoe", sectors: ["tech_ai"] },
  { key: "lancium_corp", kind: "corporate", org: /^LANCIUM\b/i, entity: { key: "tec:contributor:LANCIUM", name: "Lancium LLC", type: "organization", sectors: ["tech_ai"], description: "Houston-based data center developer; holder of the City of Abilene Stargate-site tax abatements (2025)." } },
  { key: "lancium_employee", kind: "employee", employer: /\bLANCIUM\b/i, company: "Lancium", sectors: ["tech_ai"] },
  // Real-estate money named in the study
  { key: "ed_roski", kind: "person", person: { last: /^ROSKI$/i, first: /^(ED|EDWARD)\b/i }, entity: { key: "tec:person:ROSKI_EDWARD", name: "Edward P. Roski Jr.", type: "person", sectors: [], description: "Chairman of Majestic Realty Co. (City of Industry, California), an industrial landlord whose tenants include Google; among the largest individual donors to Texans for Greg Abbott." }, employer_hint: "Majestic Realty" },
  { key: "majestic_corp", kind: "corporate", org: /^MAJESTIC REALTY/i, entity: { key: "tec:contributor:MAJESTIC_REALTY", name: "Majestic Realty Co.", type: "organization", sectors: [] } },
  { key: "majestic_employee", kind: "employee", employer: /MAJESTIC REALTY/i, company: "Majestic Realty", sectors: [] },
  { key: "harlan_crow", kind: "person", person: { last: /^CROW$/i, first: /^HARLAN\b/i }, entity: { existing_id: "640b1c1a-62ff-41d4-8058-018b78962f89", key: "tec:person:CROW_HARLAN", name: "Harlan Crow", type: "person", sectors: [] }, employer_hint: "Crow Holdings" },
  { key: "crow_corp", kind: "corporate", org: /^CROW (HOLDINGS|FAMILY HOLDINGS)/i, entity: { key: "tec:contributor:CROW_HOLDINGS", name: "Crow Holdings", type: "organization", sectors: [], description: "Dallas real-estate investment firm chaired by Harlan Crow." } },
  { key: "crow_employee", kind: "employee", employer: /CROW (HOLDINGS|FAMILY HOLDINGS)/i, company: "Crow Holdings", sectors: [] },
  // Control and trade association
  { key: "tlr_pac", kind: "pac", org: /LAWSUIT REFORM/i, entity: { key: "tec:contributor:TEXANS_FOR_LAWSUIT_REFORM_PAC", name: "Texans for Lawsuit Reform PAC", type: "pac", sectors: [], description: "Texas tort-reform political action committee; included in the data center study as a control payer (large, unrelated to data centers)." }, study_role: "control" },
  { key: "dcc", kind: "corporate", org: /DATA CENTER COALITION/i, entity: { key: "lda_client:DATA_CENTER_COALITION", name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"] } },
  { key: "dcc_employee", kind: "employee", employer: /DATA CENTER COALITION/i, company: "Data Center Coalition", sectors: ["tech_ai"] },
];

// A payer PAC's own receipts are not money to politicians: when the
// recipient filer's name matches a payer PAC pattern, skip the row.
const PAYER_PAC_PATTERNS = PAYERS.filter((p) => p.kind === "pac").map((p) => p.org);

// ---------------------------------------------------------------------------
// CSV reading. TEC rows are RFC-4180 quoted; a handful of fields carry
// embedded newlines, so lines are joined until the quotes balance. Records
// whose report-received date precedes --since are discarded on the raw line
// (a contribution dated 2023+ cannot sit on a report received earlier),
// which skips parsing ~70% of the 30M rows.
// ---------------------------------------------------------------------------

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else { inQ = false; }
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function countQuotes(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 34) n++;
  return n;
}

async function* csvRecords(file, { rawFilter } = {}) {
  const stream = fs.createReadStream(file, { encoding: "utf-8", highWaterMark: 4 * 1024 * 1024 });
  let header = null;
  let pending = "";      // partial line from the previous chunk
  let record = "";       // multi-line record under construction
  let recQuotes = 0;
  for await (const chunk of stream) {
    const text = pending + chunk;
    const lines = text.split("\n");
    pending = lines.pop();
    for (let line of lines) {
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (record) {
        record += "\n" + line;
        recQuotes += countQuotes(line);
        if (recQuotes % 2 !== 0) continue;
        line = record; record = ""; recQuotes = 0;
      } else {
        const q = countQuotes(line);
        if (q % 2 !== 0) { record = line; recQuotes = q; continue; }
      }
      if (!header) { header = splitCsvLine(line); continue; }
      if (rawFilter && !rawFilter(line)) continue;
      const vals = splitCsvLine(line);
      const row = {};
      for (let i = 0; i < header.length; i++) row[header[i]] = vals[i] === undefined ? "" : vals[i];
      yield row;
    }
  }
  const tail = (record ? record + "\n" : "") + pending;
  if (tail.trim() && header) {
    const vals = splitCsvLine(tail.replace(/\r$/, ""));
    if (!rawFilter || rawFilter(tail)) {
      const row = {};
      for (let i = 0; i < header.length; i++) row[header[i]] = vals[i] === undefined ? "" : vals[i];
      yield row;
    }
  }
}

// ---------------------------------------------------------------------------
// Filer index
// ---------------------------------------------------------------------------

function titleCase(s) {
  return s.toLowerCase().replace(/(^|[\s\-'.])([a-z])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\bIii\b/g, "III").replace(/\bIi\b/g, "II").replace(/\bJr\b/g, "Jr").replace(/\bMd\b/g, "M.D.");
}

function filerDisplayName(f) {
  if (f.filerPersentTypeCd === "INDIVIDUAL" && f.filerNameLast) {
    const first = (f.filerNameFirst || "").trim();
    const last = (f.filerNameLast || "").trim();
    const suffix = (f.filerNameSuffixCd || "").trim();
    return `${first} ${last}${suffix ? " " + suffix : ""}`.replace(/\s+/g, " ").trim();
  }
  return (f.filerNameOrganization || f.filerName || "").trim();
}

async function loadFilers(dataDir) {
  const filers = new Map();
  for await (const f of csvRecords(path.join(dataDir, "filers.csv"))) {
    // The index can carry one row per filer type for the same account; keep
    // the first and let a COH/SPAC row win over a JCOH/other one.
    const prev = filers.get(f.filerIdent);
    if (prev && !(["COH", "SPAC", "GPAC", "MPAC"].includes(f.filerTypeCd) && !["COH", "SPAC", "GPAC", "MPAC"].includes(prev.filerTypeCd))) continue;
    filers.set(f.filerIdent, f);
  }
  return filers;
}

const OFFICE_LABEL = {
  GOVERNOR: "Governor", LTGOVERNOR: "Lieutenant Governor", ATTYGEN: "Attorney General", COMPTROLLER: "Comptroller",
  STATESEN: "State Senator", STATEREP: "State Representative", RRCOMM: "Railroad Commissioner", LANDCOMM: "Land Commissioner",
  AGCOMM: "Agriculture Commissioner", SOS: "Secretary of State", STATEEDU: "State Board of Education",
};

function officeLabel(code, district) {
  if (!code) return null;
  const label = OFFICE_LABEL[code] || code;
  return district ? `${label}, District ${district}` : label;
}

// ---------------------------------------------------------------------------
// Entity resolution (cached per run)
// ---------------------------------------------------------------------------

const entityCache = new Map();
let existingDonationIds = new Set();   // tec contribution ids already in donations
const stats = {
  rows_read: 0, rows_kept: 0, by_payer: new Map(), by_recipient: new Map(), by_type: new Map(),
  inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, already: 0,
  entities_created: 0, skipped_payer_self: 0, recipient_only: 0,
};
function bump(map, key, amount) {
  const v = map.get(key) || { n: 0, amount: 0 };
  v.n++; v.amount += amount; map.set(key, v);
}

async function patchInternalKey(existingId, key) {
  // Rows that predate internal keys (FEC-era person and committee rows) get
  // the tec key added so upsertEntity can find them; nothing else is touched.
  const { data, error } = await supabase.from("entities").select("id, external_ids").eq("id", existingId).limit(1);
  if (error) throw error;
  if (!data || data.length === 0) return false;
  const ext = data[0].external_ids || {};
  if (ext.internal_key === key) return true;
  if (ext.internal_key && ext.internal_key !== key) {
    console.warn(`  entity ${existingId} already keyed ${ext.internal_key}; using that key instead of ${key}`);
    return ext.internal_key;
  }
  if (DRY_RUN) return true;
  const { error: upErr } = await supabase.from("entities").update({ external_ids: { ...ext, internal_key: key } }).eq("id", existingId);
  if (upErr) throw upErr;
  return true;
}

// Entity resolution is cached as a promise per key so that concurrent rows
// for the same new donor or recipient share one lookup/insert instead of
// racing to create twins.
function cached(cacheKey, fn) {
  if (entityCache.has(cacheKey)) return entityCache.get(cacheKey);
  const p = fn().catch((e) => { entityCache.delete(cacheKey); throw e; });
  entityCache.set(cacheKey, p);
  return p;
}

function resolveEntity(spec, extraMetadata = {}) {
  return cached(spec.key, () => resolveEntityUncached(spec, extraMetadata));
}

async function resolveEntityUncached(spec, extraMetadata = {}) {
  // spec: { key, name, type, sectors, description, existing_id }
  let key = spec.key;
  if (spec.existing_id) {
    const patched = await patchInternalKey(spec.existing_id, key);
    if (typeof patched === "string") key = patched;
    if (patched === false) console.warn(`  curated entity id ${spec.existing_id} not found; creating ${spec.name}`);
  }
  if (DRY_RUN) {
    const id = (await findEntityIdByKey(key)) || (spec.existing_id || null);
    if (!id) stats.entities_created++;
    return id || `dry:${key}`;
  }
  const before = await findEntityIdByKey(key);
  const id = await upsertEntity({
    name: spec.name, type: spec.type, description: spec.description || undefined, internal_key: key,
    sectors: spec.sectors || [], preserveName: Boolean(before),
    metadata: { ...(spec.metadata || {}), ...extraMetadata, tec_source_url: TEC_DATA_URL, data_center_study: true },
  });
  if (!id) throw new Error(`could not resolve entity ${spec.name}`);
  if (!before) stats.entities_created++;
  return id;
}

function findFecCommitteeEntity(fecId) {
  return cached(`fec:${fecId}`, async () => {
    const { data, error } = await supabase.from("entities").select("id")
      .filter("external_ids->>fec_committee_id", "eq", fecId).eq("type", "pac").limit(1);
    if (error) throw error;
    return data && data.length > 0 ? data[0].id : null;
  });
}

function normKey(s) {
  return String(s || "").toUpperCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function personDisplayName(row) {
  const first = (row.contributorNameFirst || "").trim();
  const last = (row.contributorNameLast || "").trim();
  const suffix = (row.contributorNameSuffixCd || "").trim();
  return titleCase(`${first} ${last}`).replace(/\s+/g, " ").trim() + (suffix ? ` ${suffix}` : "");
}

async function findExistingTexasPerson(name) {
  // Reuse an existing person row only when the name matches exactly and the
  // row is already placed in Texas; a bare name match is how migration 144's
  // misattributions happened.
  const { data, error } = await supabase.from("entities").select("id, metadata")
    .eq("type", "person").ilike("name", name).limit(5);
  if (error) throw error;
  const hits = (data || []).filter((e) => (e.metadata && (e.metadata.fec_state === "TX" || e.metadata.state === "TX")));
  return hits.length === 1 ? hits[0].id : null;
}

// Donors whose TEC name variants collide across two real people. The
// name+city key cannot tell Oncor CEO E. Allen Nye Jr. (filed as "Nye, Erle",
// "Nye Jr., Erle", "Nye, Allen", ...) from his father Erle A. Nye (former TXU
// chairman, filed as "Nye, Erle", "Nye, Earl"); the TEC employer field can.
// Migration 172 split the rows already ingested; this keeps re-runs right.
const IDENTITY_OVERRIDES = [
  { last: /^NYE\b/i, first: /^(ERLE|EARL|EARLE|ALLEN|E\.?\s*ALLEN)\b/i, employer: /ONCOR/i,
    key: "tec:person:NYE_E_ALLEN_JR", name: "E. Allen Nye Jr." },
  { last: /^NYE\b/i, first: /^(ERLE|EARL)\b/i, employer: /EN\s*CONSULT|TEXAS UTILITIES|\bTXU\b|^RETIRED$/i,
    key: "tec:person:NYE_ERLE_A_DALLAS", name: "Erle A. Nye" },
];

function resolveIndividual(row, payer) {
  let name = personDisplayName(row);
  const city = (row.contributorStreetCity || "").trim();
  let key = `tec:person:${normKey(row.contributorNameLast)}_${normKey(row.contributorNameFirst)}_${normKey(city) || "NOCITY"}`;
  const override = IDENTITY_OVERRIDES.find((o) =>
    o.last.test((row.contributorNameLast || "").trim()) && o.first.test((row.contributorNameFirst || "").trim())
    && o.employer.test((row.contributorEmployer || row.contributorOccupation || "").trim()));
  if (override) { key = override.key; name = override.name; }
  return cached(key, async () => {
    let existing = await findEntityIdByKey(key);
    let matched = false;
    if (!existing) {
      existing = await findExistingTexasPerson(name);
      matched = Boolean(existing);
      if (existing) {
        const patched = await patchInternalKey(existing, key);
        if (typeof patched === "string") return existing;
      }
    }
    const metadata = {
      state: row.contributorStreetStateCd || undefined,
      tec_contributor_city: city || undefined,
      tec_employer: row.contributorEmployer || undefined,
      tec_occupation: row.contributorOccupation || undefined,
      ...(matched ? { tec_name_match: "exact name + Texas, unverified" } : {}),
    };
    const spec = { key, name, type: "person", sectors: payer ? payer.sectors || [] : [],
      description: payer ? `${row.contributorOccupation ? titleCase(row.contributorOccupation) + ", " : ""}${payer.company} (as reported on Texas campaign finance filings).` : undefined };
    return resolveEntityUncached(spec, metadata);
  });
}

function resolveRecipient(filerIdent, filerName, filers) {
  const pol = FILER_TO_POLITICIAN.get(filerIdent);
  if (pol) return resolvePolitician(pol);
  const key = `tec:filer:${filerIdent}`;
  const f = filers.get(filerIdent);
  const isPerson = f && ["COH", "JCOH", "SCC", "COHFR", "COHUC"].includes(f.filerTypeCd) && f.filerPersentTypeCd === "INDIVIDUAL";
  const name = f ? filerDisplayName(f) : (filerName || `TEC filer ${filerIdent}`);
  const heldOffice = f ? officeLabel(f.filerHoldOfficeCd, f.filerHoldOfficeDistrict) : null;
  const soughtOffice = f ? officeLabel(f.contestSeekOfficeCd || f.ctaSeekOfficeCd, f.contestSeekOfficeDistrict || f.ctaSeekOfficeDistrict) : null;
  const legislator = f && ["STATESEN", "STATEREP"].includes(f.filerHoldOfficeCd);
  const spec = {
    key, name, type: isPerson ? "person" : "pac", sectors: [],
    description: isPerson
      ? (heldOffice ? `Texas ${heldOffice}.` : soughtOffice ? `Candidate for Texas ${soughtOffice}.` : "Texas candidate/officeholder (TEC filer).")
      : `Texas political committee (TEC ${f ? f.filerTypeCd : "filer"}).`,
    metadata: {
      state: "TX", tec_filer_id: filerIdent, tec_filer_type: f ? f.filerTypeCd : undefined, tec_filer_name: f ? f.filerName : filerName,
      ...(legislator ? { legislature: "tx_legislature", chamber: f.filerHoldOfficeCd === "STATESEN" ? "senate" : "house", district: Number(f.filerHoldOfficeDistrict) || undefined } : {}),
      ...(heldOffice ? { office_held: heldOffice } : {}),
      ...(soughtOffice ? { office_sought: soughtOffice } : {}),
    },
  };
  return resolveEntity(spec);
}

async function resolvePolitician(pol) {
  if (entityCache.has(pol.key)) return entityCache.get(pol.key);
  const metadata = {
    state: "TX", tec_filer_ids: pol.filers, study_role: pol.study_role || undefined,
    ...(pol.chamber ? { legislature: "tx_legislature", chamber: pol.chamber, district: pol.district } : {}),
    ...(pol.office ? { office_held: pol.office } : {}),
    ...(pol.committees_89r ? { committees_89r: pol.committees_89r } : {}),
  };
  const id = await resolveEntity({ key: pol.key, name: pol.name, type: "person", sectors: [], description: pol.description, existing_id: pol.existing_id }, metadata);
  // Specific-purpose committees that report the candidate's money: a pac
  // entity each, linked to the person.
  for (const [filerId, c] of Object.entries(pol.committees || {})) {
    const cid = await resolveEntity({ key: `tec:filer:${filerId}`, name: c.name, type: "pac", sectors: [], existing_id: c.existing_id,
      description: `Specific-purpose committee supporting ${pol.name} (Texas Ethics Commission filer ${filerId}).` },
      { state: "TX", tec_filer_id: filerId, tec_filer_type: "SPAC", affiliated_person_key: pol.key });
    if (!DRY_RUN) {
      await upsertRelationship({
        source_entity_id: cid, target_entity_id: id, relationship_type: "affiliated_with",
        description: `${c.name} is the Texas specific-purpose committee that reports campaign money for ${pol.name}.`,
        date: null, source_url: TEC_DATA_URL, evidence_type: "government_record",
      });
    }
  }
  return id;
}

// ---------------------------------------------------------------------------
// Row matching
// ---------------------------------------------------------------------------

function matchPayer(row, recipientInSet) {
  const org = (row.contributorNameOrganization || "").trim();
  const emp = (row.contributorEmployer || "").trim();
  const isEntity = row.contributorPersentTypeCd === "ENTITY" || (org && !row.contributorNameLast);
  if (isEntity) {
    if (!org) return null;
    for (const p of PAYERS) {
      if (p.kind === "pac" && p.org.test(org) && (!p.requirePac || PAC.test(org))) return p;
    }
    for (const p of PAYERS) {
      if (p.kind === "corporate" && p.org.test(org) && !PAC.test(org)) return p;
    }
    return null;
  }
  const last = (row.contributorNameLast || "").trim();
  const first = (row.contributorNameFirst || "").trim();
  for (const p of PAYERS) {
    if (p.kind !== "person") continue;
    if (p.person.last.test(last) && p.person.first.test(first) && (!p.person.employer || p.person.employer.test(emp))) return p;
  }
  if (recipientInSet && emp) {
    for (const p of PAYERS) if (p.kind === "employee" && p.employer.test(emp)) return p;
  }
  return null;
}

function donationType(row, payer) {
  const org = (row.contributorNameOrganization || "").trim();
  const isEntity = row.contributorPersentTypeCd === "ENTITY" || (org && !row.contributorNameLast);
  if (!isEntity) return "individual";
  if (payer && payer.kind === "pac") return "pac";
  if (payer && payer.kind === "corporate") return "corporate";
  if (PAC.test(org) || row.contributorOosPacFlag === "Y" || row.contributorPacFein) return "pac";
  if (/COMMITTEE|CAMPAIGN|FRIENDS OF|TEXANS FOR|CITIZENS FOR|\bPARTY\b|CAUCUS/i.test(org)) return "pac";
  return "corporate";
}

const KEEP_SCHEDULES = new Set(["A1", "A2", "AJ1", "AS1", "AS2", "C1", "C2", "A2SS"]);

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function loadExistingDonationIds() {
  let from = 0;
  const ids = new Set();
  for (;;) {
    const { data, error } = await supabase.from("donations").select("metadata->>tec_contribution_id")
      .eq("metadata->>source", "tx_tec").range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) if (r.tec_contribution_id) ids.add(r.tec_contribution_id);
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return ids;
}

const reconciliationRows = [];   // Abbott and King payer rows, printed at the end

// Synchronous part: decide whether the row is kept, count it, and hand the
// write to writeRow (returns null when there is nothing to write).
function processRow(row, filers) {
  const sched = row.schedFormTypeCd;
  if (!KEEP_SCHEDULES.has(sched)) return null;
  if (row.infoOnlyFlag === "Y") return null;
  const dt = row.contributionDt;
  if (!dt || dt < SINCE) return null;
  const amount = Number(row.contributionAmount);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const filerIdent = row.filerIdent;
  const pol = FILER_TO_POLITICIAN.get(filerIdent);
  const payer = matchPayer(row, Boolean(pol));
  if (!payer && !(pol && amount >= RECIPIENT_FLOOR)) return null;
  if (payer && PAYER_PAC_PATTERNS.some((re) => re.test(row.filerName || "") && PAC.test(row.filerName || ""))) {
    stats.skipped_payer_self++;
    return null;
  }

  stats.rows_kept++;
  const type = donationType(row, payer);
  bump(stats.by_type, type, amount);
  bump(stats.by_payer, payer ? payer.key : "(recipient-set, other donor)", amount);
  bump(stats.by_recipient, pol ? pol.name : `${row.filerName} [${filerIdent}]`, amount);
  if (!payer) stats.recipient_only++;

  const contribId = row.contributionInfoId;
  const sourceUrl = reportUrl(row.reportInfoIdent, row.receivedDt);
  const contributorName = row.contributorPersentTypeCd === "ENTITY" || (row.contributorNameOrganization && !row.contributorNameLast)
    ? row.contributorNameOrganization
    : [row.contributorNameLast, row.contributorNameFirst].filter(Boolean).join(", ");

  if (pol && (pol.name === "Greg Abbott" || pol.name === "Phil King") && payer) {
    reconciliationRows.push({ who: pol.name, payer: payer.key, contributor: contributorName, employer: row.contributorEmployer, amount, date: dt, filer: row.filerName, report: row.reportInfoIdent, received: row.receivedDt, url: sourceUrl });
  }

  if (existingDonationIds.has(contribId)) { stats.already++; return null; }
  if (DRY_RUN) return null;
  return writeRow(row, filers, { payer, pol, type, sched, dt, amount, contribId, sourceUrl, contributorName, filerIdent });
}

async function writeRow(row, filers, ctx) {
  const { payer, pol, type, sched, dt, amount, contribId, sourceUrl, contributorName, filerIdent } = ctx;
  // donor
  let donorId;
  if (payer && payer.kind === "pac") {
    donorId = row.contributorPacFein ? await findFecCommitteeEntity(row.contributorPacFein.trim()) : null;
    if (!donorId) donorId = await resolveEntity(payer.entity, { study_role: payer.study_role || "payer" });
  } else if (payer && payer.kind === "corporate") {
    donorId = await resolveEntity(payer.entity, { study_role: payer.study_role || "payer" });
  } else if (payer && payer.kind === "person") {
    donorId = await resolveEntity(payer.entity, { study_role: "payer_executive", tec_employer: row.contributorEmployer || payer.employer_hint });
  } else if (payer && payer.kind === "employee") {
    donorId = await resolveIndividual(row, payer);
  } else if (type === "individual") {
    donorId = await resolveIndividual(row, null);
  } else {
    // Other ENTITY donor above the floor to a politician-set filer.
    const org = (row.contributorNameOrganization || "").trim();
    donorId = (row.contributorPacFein ? await findFecCommitteeEntity(row.contributorPacFein.trim()) : null)
      || await resolveEntity({ key: `tec:contributor:${normKey(org)}`, name: org, type: type === "pac" ? "pac" : "organization", sectors: [],
        description: type === "pac" ? "Political committee as reported on Texas campaign finance filings." : "Organization as reported on Texas campaign finance filings." },
        { state: row.contributorStreetStateCd || undefined, tec_contributor_city: row.contributorStreetCity || undefined });
  }
  const recipientId = await resolveRecipient(filerIdent, row.filerName, filers);
  if (!donorId || !recipientId) { stats.error++; return; }

  const result = await insertDonationDeduped({
    donor_id: donorId, recipient_id: recipientId, amount, date: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`,
    cycle: null, type, source_url: sourceUrl,
    metadata: {
      source: "tx_tec",
      methodology_label: METHOD_LABEL,
      reported_by: "recipient",
      tec_filer_id: filerIdent,
      tec_filer_name: row.filerName,
      tec_filer_type: row.filerTypeCd,
      tec_report_id: row.reportInfoIdent,
      tec_report_received: row.receivedDt,
      tec_form: row.formTypeCd,
      tec_schedule: sched,
      tec_contribution_id: contribId,
      tec_contributor_name: contributorName,
      ...(row.contributorEmployer ? { tec_contributor_employer: row.contributorEmployer } : {}),
      ...(row.contributorOccupation ? { tec_contributor_occupation: row.contributorOccupation } : {}),
      ...(row.contributorStreetCity ? { tec_contributor_city: row.contributorStreetCity, tec_contributor_state: row.contributorStreetStateCd } : {}),
      ...(row.contributorPacFein ? { tec_contributor_fec_id: row.contributorPacFein } : {}),
      ...(row.contributionDescr ? { tec_description: row.contributionDescr } : {}),
      in_kind: sched === "A2" || sched === "A2SS" || sched === "C2" || sched === "AS2",
      ...(payer ? { payer_key: payer.key, study_role: payer.study_role || "payer" } : { recipient_set_only: true }),
      ...(pol ? { politician_key: pol.key } : {}),
      year: Number(dt.slice(0, 4)),
      ingested_at: INGESTED_AT,
    },
  });
  if (result === "inserted") existingDonationIds.add(contribId);
  stats[result] = (stats[result] || 0) + 1;
}

function fmt(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

function printCounts() {
  console.log(`\nRows read: ${stats.rows_read.toLocaleString()}   kept: ${stats.rows_kept.toLocaleString()}   recipient-set-only: ${stats.recipient_only.toLocaleString()}   payer-PAC self receipts skipped: ${stats.skipped_payer_self}`);
  console.log("\nBy payer:");
  for (const [k, v] of [...stats.by_payer].sort((a, b) => b[1].amount - a[1].amount)) console.log(`  ${k.padEnd(40)} n=${String(v.n).padStart(6)}  ${fmt(v.amount)}`);
  console.log("\nBy recipient (top 60):");
  for (const [k, v] of [...stats.by_recipient].sort((a, b) => b[1].amount - a[1].amount).slice(0, 60)) console.log(`  ${k.slice(0, 60).padEnd(60)} n=${String(v.n).padStart(6)}  ${fmt(v.amount)}`);
  console.log("\nBy donation type:");
  for (const [k, v] of stats.by_type) console.log(`  ${k.padEnd(12)} n=${v.n}  ${fmt(v.amount)}`);
}

function printReconciliation() {
  // Published figures the TEC rows must explain. KSAT (Aug 7, 2026) quoted
  // Transparency USA for Abbott's "recent reporting periods"; Transparency
  // USA's Phil King page is cycle-undated. Each expected figure is matched
  // against TEC rows by payer; every expected row that has no TEC row of the
  // same amount is printed as a mismatch rather than forced.
  const EXPECTED = [
    { who: "Greg Abbott", payer: "vistra_pac", amount: 25000, label: "Vistra Employee State PAC $25,000 (KSAT/Transparency USA, Aug 7 2026)" },
    { who: "Greg Abbott", payer: "nrg_pac", amount: 35000, label: "NRG Energy PAC $35,000 (KSAT/Transparency USA)" },
    { who: "Greg Abbott", payer: "centerpoint_pac", amount: 20000, label: "CenterPoint PAC $20,000 (KSAT/Transparency USA)" },
    { who: "Greg Abbott", payer: "nextera_pac", amount: 15000, label: "NextEra Energy PAC $15,000 (KSAT/Transparency USA)" },
    { who: "Greg Abbott", payer: "epe_pac", amount: 10000, label: "El Paso Electric Employee PAC $10,000 (KSAT/Transparency USA)" },
    { who: "Phil King", payer: "oncor_pac", amount: 10000, label: "Oncor TX State PAC $10,000 (Transparency USA)" },
    { who: "Phil King", payer: "nrg_pac", amount: 5000, label: "NRG Energy PAC $5,000 (Transparency USA)" },
    { who: "Phil King", payer: "vistra_pac", amount: 2500, label: "Vistra Employee PAC $2,500 (Transparency USA)" },
  ];
  console.log("\n=== Reconciliation: Abbott and King payer rows in TEC (2023+) ===");
  const byWhoPayer = new Map();
  for (const r of reconciliationRows) {
    const k = `${r.who}|${r.payer}`;
    if (!byWhoPayer.has(k)) byWhoPayer.set(k, []);
    byWhoPayer.get(k).push(r);
  }
  for (const [k, rows] of [...byWhoPayer].sort()) {
    const total = rows.reduce((s, r) => s + r.amount, 0);
    console.log(`\n${k}  n=${rows.length}  total ${fmt(total)}`);
    for (const r of rows.sort((a, b) => a.date.localeCompare(b.date))) {
      console.log(`   ${r.date}  ${fmt(r.amount).padStart(12)}  ${r.contributor}${r.employer ? " [" + r.employer + "]" : ""}  → ${r.filer}  report ${r.report} (recv ${r.received})`);
    }
  }
  console.log("\n--- Published figures vs TEC rows ---");
  for (const e of EXPECTED) {
    const rows = byWhoPayer.get(`${e.who}|${e.payer}`) || [];
    const exact = rows.filter((r) => Math.abs(r.amount - e.amount) < 0.5);
    const sumAll = rows.reduce((s, r) => s + r.amount, 0);
    // Also try: does any single report period's sum equal the expected amount?
    const byReport = new Map();
    for (const r of rows) byReport.set(r.report, (byReport.get(r.report) || 0) + r.amount);
    const reportSum = [...byReport].filter(([, v]) => Math.abs(v - e.amount) < 0.5);
    // Transparency USA's "recent reporting periods" figures are sums over the
    // last few reports; try the most recent two and three.
    const recentReports = [...byReport].sort((a, b) => b[0].localeCompare(a[0]));
    const lastN = (n) => recentReports.slice(0, n).reduce((s, [, v]) => s + v, 0);
    const spanMatch = [2, 3].find((n) => recentReports.length >= n && Math.abs(lastN(n) - e.amount) < 0.5);
    if (exact.length > 0) {
      console.log(`  MATCH     ${e.label}: ${exact.length} TEC row(s) of ${fmt(e.amount)} (${exact.map((r) => r.date + " report " + r.report).join("; ")}); payer total 2023+ ${fmt(sumAll)} over ${rows.length} rows`);
    } else if (reportSum.length > 0) {
      console.log(`  MATCH*    ${e.label}: equals the sum of rows on report ${reportSum.map(([k]) => k).join(", ")}; payer total 2023+ ${fmt(sumAll)} over ${rows.length} rows`);
    } else if (spanMatch) {
      console.log(`  MATCH**   ${e.label}: equals the sum of the ${spanMatch} most recent reports (${recentReports.slice(0, spanMatch).map(([k, v]) => k + " " + fmt(v)).join(" + ")}); payer total 2023+ ${fmt(sumAll)} over ${rows.length} rows`);
    } else {
      console.log(`  MISMATCH  ${e.label}: no TEC row or single report of that amount; TEC has ${rows.length} row(s) totalling ${fmt(sumAll)}: ${rows.map((r) => r.date + " " + fmt(r.amount)).join(", ") || "none"}`);
    }
  }
}

async function reconcileOnly() {
  const { data, error } = await supabase.from("donations")
    .select("amount, date, type, metadata")
    .eq("metadata->>source", "tx_tec").limit(20000);
  if (error) throw error;
  const rows = data || [];
  console.log(`tx_tec donation rows in DB: ${rows.length}`);
  const byPol = new Map();
  for (const r of rows) {
    const k = `${r.metadata.politician_key || "(other recipient)"} | ${r.metadata.payer_key || "(recipient-set)"}`;
    bump(byPol, k, Number(r.amount));
  }
  for (const [k, v] of [...byPol].sort((a, b) => b[1].amount - a[1].amount).slice(0, 80)) console.log(`  ${k.padEnd(64)} n=${String(v.n).padStart(5)} ${fmt(v.amount)}`);
}

async function main() {
  if (RECONCILE_ONLY) { await reconcileOnly(); return; }
  if (!DATA_DIR) { console.error("ERROR, --data-dir <unzipped TEC_CF_CSV folder> is required"); process.exit(1); }
  if (!fs.existsSync(path.join(DATA_DIR, "filers.csv"))) { console.error(`ERROR, ${DATA_DIR}/filers.csv not found`); process.exit(1); }
  console.log(`TEC ingest ${DRY_RUN ? "(DRY RUN) " : ""}data=${DATA_DIR} since=${SINCE} recipient-floor=${RECIPIENT_FLOOR}`);

  const filers = await loadFilers(DATA_DIR);
  console.log(`filers.csv: ${filers.size.toLocaleString()} filers`);
  for (const p of POLITICIANS) for (const f of p.filers) {
    if (!filers.has(f)) console.warn(`  WARNING, politician filer ${f} (${p.name}) is not in filers.csv`);
  }

  existingDonationIds = await loadExistingDonationIds();
  console.log(`already in donations: ${existingDonationIds.size.toLocaleString()} tx_tec rows`);

  let files = fs.readdirSync(DATA_DIR).filter((f) => /^contribs_\d+\.csv$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  if (FILE_FILTER) files = files.filter((f) => f.includes(FILE_FILTER));
  const sinceYear = SINCE.slice(0, 8);
  const rawFilter = (line) => {
    // RCPT,formType,sched,reportId,receivedDt,... — the first five fields are never quoted.
    let pos = -1;
    for (let k = 0; k < 4; k++) { pos = line.indexOf(",", pos + 1); if (pos < 0) return true; }
    return line.slice(pos + 1, pos + 9) >= sinceYear;
  };
  let done = 0;
  // Writes run CONCURRENCY rows at a time; entity lookups are promise-cached
  // so concurrent rows for one donor or recipient never race to create twins.
  const inflight = new Set();
  for (const file of files) {
    const t0 = Date.now();
    let n = 0;
    for await (const row of csvRecords(path.join(DATA_DIR, file), { rawFilter })) {
      n++; stats.rows_read++;
      const p = processRow(row, filers);
      if (p) {
        const h = p.catch((e) => { stats.error++; console.warn(`  row ${row.contributionInfoId} error: ${String(e.message || e).slice(0, 200)}`); })
          .then(() => inflight.delete(h));
        inflight.add(h);
        if (inflight.size >= CONCURRENCY) await Promise.race(inflight);
      }
      if (MAX_ROWS && stats.rows_kept >= MAX_ROWS) break;
    }
    await Promise.all(inflight);
    done++;
    console.log(`  ${file}: ${n.toLocaleString()} rows on 2023+ reports, kept so far ${stats.rows_kept.toLocaleString()} (${((Date.now() - t0) / 1000).toFixed(1)}s, ${done}/${files.length})`);
    if (MAX_ROWS && stats.rows_kept >= MAX_ROWS) break;
  }

  printCounts();
  printReconciliation();
  if (!DRY_RUN) {
    console.log(`\nDonations: inserted ${stats.inserted}, already present ${stats.already}, duplicate ${stats.duplicate}, updated ${stats.updated}, superseded ${stats.superseded}, error ${stats.error}; entities created ${stats.entities_created}`);
    await refreshHomepageStatsCache();
  } else {
    console.log(`\nDry run: would write ${stats.rows_kept - stats.already} donation rows (${stats.already} already present).`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
