// scripts/ingest/lda-all-sectors.js
// Pulls Senate Lobbying Disclosure Act filings across ALL tracked sectors,
// using the public LDA REST API at lda.senate.gov (no API key needed).
//
// For each sector, searches for filings that mention key bills or regulatory
// issues. Creates entities for lobbying clients and registrants, and links
// them to policy outcomes with evidence_type = 'lobbying_disclosure'.
//
// Run from the qpq-tracker folder:
//   node scripts/ingest/lda-all-sectors.js
//
// Optional: pass a sector name to run just one sector:
//   node scripts/ingest/lda-all-sectors.js crypto

const {
  supabase, sleep,
  upsertEntity, findOutcomeIdBySlug, upsertSource, upsertRelationship,
  upsertLobbyingFiling,
} = require("./_lib");

const BASE = "https://lda.senate.gov/api/v1";

// Filing years to search. Hardcoding this list once left every 2026 filing
// invisible for seven months (found 2026-08-11 via the $0 Data Center
// Coalition dossier) - so derive it from the clock instead.
const LDA_YEARS = [];
for (let y = 2023; y <= new Date().getFullYear(); y++) LDA_YEARS.push(y);


// ---------------------------------------------------------------------------
// Sector whitelist patterns. An entity gets a sector tag only if its name
// matches the pattern for that sector. This is the same playbook used in
// migration 014_sector_scrub.sql and prevents the script from spam-tagging
// multi-issue lobbying firms (Mercury Public Affairs, K&L Gates) and
// trade associations (AARP, AFL-CIO) with sector tags that don't reflect
// their actual industry. The lobbying_filings table still records the
// filing with the sector context — only the entity sector tag is gated.
// ---------------------------------------------------------------------------
const SECTOR_WHITELIST = {
  crypto: /\b(crypto|bitcoin|blockchain|coinbase|binance|kraken|gemini|circle|ripple|tether|polygon|polymarket|solana|ethereum|FTX|paradigm|pantera|galaxy digital|marathon digital|riot blockchain|coin center|chainalysis|chamber of digital commerce|digital asset|web3|stablecoin|defi|uniswap|consensys|bitfury|HDR Global|world liberty|craft ventures|trump memecoin|defend american jobs|protect progress|andreessen|a16z|ah capital)\b/i,
  defense: /\b(lockheed|raytheon|northrop|boeing|general dynamics|RTX|L3harris|huntington ingalls|booz allen|leidos|palantir|anduril|kratos|aerospace|defense|military|missile|fighter|nuclear weapons|weapons|munition|drone|tank|warship|submarine|stealth|combat|armament|TRW|grumman|sikorsky|pratt|whitney|safran|thales|BAE systems)\b/i,
  pharmaceuticals: /\b(pfizer|merck|lilly|novartis|pharma|drug|biotech|abbvie|johnson \& johnson|J&J|GSK|glaxosmithkline|astrazeneca|bristol[ -]myers|sanofi|roche|moderna|biontech|amgen|gilead|regeneron|vertex|biogen|celgene|alnylam|takeda|teva|mallinckrodt|endo|allergan|bayer|novo nordisk|eli lilly|PhRMA|biopharm|vaccine|medicines|therapeutic)\b/i,
  energy_fossil_fuels: /\b(exxon|chevron|BP|shell|oil|gas|petroleum|coal|fossil|fracking|pipeline|refinery|drilling|conocophillips|marathon petroleum|valero|phillips 66|occidental|anadarko|hess|halliburton|schlumberger|baker hughes|kinder morgan|williams cos|enbridge|TC energy|API|american petroleum|edison electric|peabody|arch coal|murray energy|continental resources|EQT|antero|range resources|cabot oil|cheniere|LNG|refining)\b/i,
  tech_ai: /\b(google|alphabet|apple|meta|facebook|microsoft|amazon|adobe|nvidia|intel|AMD|oracle|salesforce|cisco|IBM|HP|dell|qualcomm|broadcom|netflix|tesla|spacex|openai|anthropic|deepmind|tiktok|bytedance|uber|lyft|airbnb|stripe|paypal|twitter|X corp|linkedin|reddit|snap|pinterest|spotify|yelp|ebay|samsung|sony|huawei|nokia|ericsson|VMware|softbank|paradigm|sequoia|kleiner|founders fund|techcrunch|software|semiconductor|tech industry|internet|chip)\b/i,
  finance_banking: /\b(goldman|JPMorgan|JP morgan|chase|citi|citigroup|bank of america|wells fargo|morgan stanley|barclays|credit suisse|UBS|deutsche bank|HSBC|state street|northern trust|BNY mellon|capital one|US bancorp|truist|PNC|TD bank|charles schwab|fidelity|vanguard|blackrock|black rock|carlyle|KKR|blackstone|apollo|bain capital|silver lake|TPG|ares|warburg|millennium|citadel|two sigma|bridgewater|elliott|paulson|lone pine|tiger global|coatue|D\.E\. shaw|renaissance technologies|hedge fund|private equity|investment bank|securities|asset management|capital markets|brokerage|financial services|wall street|sifma|ICI|ABA|american bankers|FSR|financial roundtable|NAFCU|MBA|mortgage bankers|credit union|broker[- ]dealer)\b/i,
  insurance: /\b(insurance|insurer|AIG|allstate|progressive|GEICO|metlife|state farm|aflac|travelers|prudential|chubb|hartford|farmers insurance|liberty mutual|nationwide|USAA|guardian|mass mutual|new york life|northwestern mutual|principal financial|lincoln financial|unum|CNA financial|berkshire|markel|cincinnati financial|american international|zurich|allianz|axa|swiss re|munich re|RGA|reinsurance|underwriter|actuarial|NAIC|americas health insurance|AHIP|NAIFA|IIABA)\b/i,
  utilities: /\b(utility|utilities|electric|power|nextera|dominion energy|duke energy|southern company|NRG|exelon|american electric|AEP|xcel|consolidated edison|ConEd|sempra|PG&E|edison|entergy|first ?energy|alliant|ameren|CenterPoint|ETP|williams|TVA|tennessee valley|EEI|edison electric|natural gas distribution|pipeline operator|water utility|sewer|wastewater|grid|transmission|generation|nuclear power)\b/i,
  sugar: /\b(sugar|cane|beet|fanjul|domino sugar|US sugar|florida crystals|imperial sugar|amalgamated sugar|western sugar|american sugar|sweetener|HFCS|corn syrup|ASCFA|sugar association|ASA|coca[- ]?cola|pepsico|nestle|hershey|mars inc|mondelez|general mills)\b/i,
  corn: /\b(corn|ethanol|ADM|archer daniels|cargill|bunge|NCGA|national corn|growth energy|RFA|renewable fuels|POET|valero renewable|green plains|biofuel|RFS|renewable fuel standard|grain|elevator|farm bureau|monsanto|bayer|syngenta|pioneer hi[- ]bred|dekalb|john deere|deere & co|case IH|AGCO|farm credit)\b/i,
};

// Returns the sector array to assign to a client entity. Returns [] (no
// sector tag) when the client name does not match the sector whitelist,
// which keeps the entity row clean while still recording the lobbying
// activity in lobbying_filings.
function sectorTagsForClient(clientName, sectorKey) {
  const pattern = SECTOR_WHITELIST[sectorKey];
  if (!pattern) return []; // no whitelist = don't tag (prevents sector pollution)
  return pattern.test(clientName || "") ? [sectorKey] : [];
}


// ---------------------------------------------------------------------------
// Filing tests. The LDA search is loose: it matches the words of a query
// anywhere in a filing. "late fee" found filings that say "late" in one
// place and "fee" in another; "1071" found S. 1071, the RISE Act; "star
// rating" found NHTSA's 5-Star crash ratings. A search hit is only a
// candidate. The client is linked to the outcome only when the filing's
// specific-issues text passes the bill's test below.
//
//   match  names the bill or rule with its own context. A bill number must
//          sit next to its subject, because each Congress reuses numbers
//          (H.R. 3633 is the CLARITY Act in 2025 and the PREVENT HPV
//          Cancers Act in 2023, and filings cite stale numbers).
//   years  the filing years in which `match` means this outcome. null means
//          no end year.
//   also   optional extra { match, years } tests: a name that holds in other
//          years ("FIT21"), or a looser rule for one year.
//
// The patterns use only syntax Postgres also accepts, so migration 398
// could run the same tests on the stored edges (\b becomes \y there).
// A bill with no test here gets no edges.
// ---------------------------------------------------------------------------
const HR = (n) => String.raw`\bh\.? ?r[.,]? ?${n}\b`;
const SB = (n) => String.raw`\bs\.? ?${n}\b`;
const near = (a, b, n = 120) => `(?:${a}).{0,${n}}(?:${b})|(?:${b}).{0,${n}}(?:${a})`;
const rx = (src) => new RegExp(src, "is");

const CRYPTO = String.raw`crypto|digital assets?|blockchain|market structure|\bcftc\b|\bsec\b|securities|commodit|stablecoins?|tokens?\b|financial innovation|fit ?21|clarity`;
const CBDC = String.raw`\bcbdcs?\b|central bank digital|digital dollar|digital currenc|surveillance`;
const IRA = String.raw`\bh\.? ?r[.,]? ?5376\b(?! share the savings)|inflation reduction act`;
const ENERGY = String.raw`energy|tax credits?|clean|electric|hydrogen|methane|renewable|solar|wind|nuclear|natural gas|\boil\b|fuels?\b|emissions?|climate|carbon`;
const DRUGS = String.raw`drugs?\b|prescription|pharm|part d\b|negotiat|insulin|rebate|biolog|orphan|pill penalty|small molecule`;
const NDAA = String.raw`\bndaa\b|national defense authorization`;
const DEFENSE = String.raw`\bndaa\b|defense|military|armed services|servicemember|\bnavy\b|\barmy\b|air force|marine corps|pentagon|\bdod\b`;

const BILL_TESTS = {
  // Crypto
  "hr4763-118": { match: rx(near(HR(4763), CRYPTO, 150)), years: [2023, 2024],
    also: [{ match: rx(String.raw`\bfit ?21\b|financial innovation and technology for the 21st century`), years: [2023, null] }] },
  "hr5403-118": { match: rx(near(HR(5403), CBDC, 150) + String.raw`|cbdc anti-surveillance|anti-cbdc surveillance`), years: [2023, 2024] },
  "hjres109-118": { match: rx(near(String.raw`\bh\.? ?j\.? ?res(?:olution)?\.? ?109\b`, String.raw`\bsab\b|staff accounting|custody|crypto|digital assets?|\bsec\b|securities and exchange`, 150)
    + String.raw`|staff accounting bulletin (?:no\.? ?)?121|\bsab ?-?121\b`), years: [2024, 2024] },
  "s4356-118": { match: rx(String.raw`lummis[- ]gillibrand|responsible financial innovation act`), years: [2023, 2024] },
  "s1582-119": { match: rx(near(SB(1582), String.raw`genius|genuis|stablecoins?|digital assets?|crypto|payment`, 150)
    + String.raw`|\bgenius act\b|guiding and establishing national innovation`), years: [2025, null] },
  "hr3633-119": { match: rx(near(HR(3633), CRYPTO, 150) + String.raw`|digital asset market clarity|\bclarity act\b`), years: [2025, null] },
  "hr1919-119": { match: rx(near(HR(1919), CBDC, 150) + String.raw`|anti-cbdc surveillance|cbdc anti-surveillance`), years: [2025, null] },
  // Energy. H.R. 1 in 2025 is the One Big Beautiful Bill Act.
  "HR-1-118": { match: rx(String.raw`lower energy costs act|` + near(String.raw`\bh\.? ?r[.,]? ?1\b(?![.,]?[0-9])`,
    String.raw`energy|permitting|\boil\b|natural gas|minerals?|mining|\blng\b|pipelines?|leasing|coal|hydropower|nuclear|transmission|\bnepa\b|refin|fossil`, 150)), years: [2023, 2024] },
  "HR-5376-117": { match: rx(near(IRA, ENERGY, 200)), years: [2023, null] },
  "118-s-4753-permitting-reform": { match: rx(near(SB(4753), String.raw`permitting|energy|transmission|\bnepa\b|pipelines?|infrastructure`, 150)
    + String.raw`|energy permitting reform act`), years: [2024, null] },
  // The repeal is the 2025 Congressional Review Act vote; methane lobbying before it is not.
  "119-cra-epa-methane": { match: rx(near(String.raw`congressional review act|\bcra\b|disapprov`, String.raw`methane|waste emissions? charge`, 150)
    + String.raw`|waste emissions? charge`), years: [2025, null] },
  // DOE paused LNG export approvals in January 2024 and lifted the pause in January 2025.
  "DOE-LNG-PAUSE-2024": { match: rx(near(String.raw`\blng\b|liquefied natural gas`, String.raw`export|pause|permit|approv|public interest|\bdoe\b|department of energy`, 120)), years: [2024, 2025] },
  // Pharmaceuticals
  "HR-5376-117-DRUGS": { match: rx(near(IRA, DRUGS, 200)), years: [2023, null] },
  "118-pbm-reform": { match: rx(String.raw`\bpbms?\b|pharmacy benefits? manag`), years: [2023, null] },
  "NIH-MARCH-IN-2023": { match: rx(String.raw`\bmarch-in\b|\bmarch in rights?\b`), years: [2023, null] },
  "HR-8333-118": { match: rx(near(`${HR(8333)}|${SB(3558)}`, String.raw`biosecure|biotech|genomic|wuxi|\bbgi\b|foreign adversar|china|chinese`, 150)
    + String.raw`|\bbiosecure\b`), years: [2024, 2025] },
  "STATE-INSULIN-CAPS-2023": { match: rx(near(String.raw`insulin`, String.raw`\bcaps?\b|capped|capping|price|pricing|costs?\b|copay|co-pay|out-of-pocket|afford`, 80)
    + String.raw`|\binsulin act\b`), years: [2023, null] },
  // Defense
  // "NDAA" alone in a 2024 filing is the FY2025 bill, unless the filing
  // names another fiscal year. In 2023 it is FY2024; in 2025, FY2026.
  "118-ndaa-fy2025": { match: rx(near(NDAA, String.raw`\bfy ?2025\b|\bfy ?25\b|fiscal year 2025`, 40) + "|" + near(`${HR(8070)}|${SB(4638)}`, DEFENSE, 150)), years: [2024, 2025],
    also: [{ match: rx(String.raw`^(?!.*(?:\bfy ?(?:20)?2[2346]\b|fiscal years? 202[2346]|\b202[234] ndaa)).*(?:${NDAA})`), years: [2024, 2024] }] },
  "HR-2670-118": { match: rx(near(NDAA, String.raw`\bfy ?2024\b|\bfy ?24\b|fiscal year 2024`, 40) + "|" + near(`${HR(2670)}|${SB(2226)}`, DEFENSE, 150)), years: [2023, 2024] },
  "118-aukus-implementation": { match: rx(String.raw`\baukus\b`), years: [2023, null] },
  "118-ukraine-supplemental-2024": { match: rx(near(String.raw`ukrain`, String.raw`supplemental|security assistance|aid package`, 80) + "|"
    + near(`${HR(815)}|${HR(8035)}`, String.raw`ukrain|israel|taiwan|indo-pacific|supplemental|national security|security assistance|foreign aid`, 150)), years: [2023, 2024] },
  // Tech / AI
  "AICOA-S2992-117": { match: rx(String.raw`american (?:innovations?|choice) and (?:choice|innovations?)(?: online)?|\baicoa\b|`
    + near(SB(2992), String.raw`antitrust|competition|online|platforms?|self-preferenc`, 150)), years: [2023, null] },
  "APRA-HR8818-118": { match: rx(near(HR(8818), String.raw`privacy|data|consumer`, 150) + String.raw`|american privacy rights act`), years: [2024, null] },
  "TIKTOK-BAN-2024": { match: rx(String.raw`protecting americans from foreign adversary controlled applications|\bpafaca\b|`
    + near(String.raw`tiktok`, String.raw`\bban\b|banning|divest|foreign adversary|bytedance|restrict|prohibit|\bsale\b|ownership`, 100)), years: [2024, 2025] },
  "KOSA-S1409-118": { match: rx(String.raw`kids online safety act|\bkosa\b|` + near(SB(1409), String.raw`kids|online|children|minors|social media|teens?\b|youth`, 150)), years: [2023, 2024] },
  // "CHIP" is also the Children's Health Insurance Program.
  "117-chips-science-act": { match: rx(String.raw`\bchips ?(?:and|&|\+) ?sciences?\b|\bchips (?:for america )?act\b|\bchips (?:programs?|funding|grants?|incentives?|implementation|office|initiatives?)\b|`
    + near(String.raw`\bchips\b`, String.raw`semiconductor`, 60) + "|" + near(HR(4346), String.raw`chips|science|semiconductor`, 150)), years: [2023, null] },
  // Finance / Banking
  "115-s-2155-dodd-frank-rollback": { match: rx(String.raw`economic growth, regulatory relief|\begrrcpa\b|`
    + near(SB(2155), String.raw`economic growth|regulatory relief|tailoring|2018|dodd|hvcre|basel|volc?ker`, 120)), years: [2023, null] },
  // "Basel" alone also names the Basel Convention on hazardous waste.
  "BASEL-III-ENDGAME-2023": { match: rx(String.raw`\bbasel ?(?:iii|3|iv)\b|\bbasel (?:end ?game|capital)|capital.{0,40}\bend ?game\b`), years: [2023, null] },
  "CFPB-LATE-FEE-2024": { match: rx(near(String.raw`\blate[- ]fees?\b`, String.raw`credit cards?|\bcfpb\b|consumer financial protection|regulation z|card issuers?`, 100)), years: [2023, null] },
  "CFPB-OVERDRAFT-2024": { match: rx(String.raw`\boverdrafts?\b|non-?sufficient funds|\bnsf fees?\b`), years: [2023, null] },
  // Section 1071 of Dodd-Frank, not a bill numbered 1071.
  "CFPB-1071-LENDING-2023": { match: rx(String.raw`\b(?:section|sec\.?|rule|dodd[- ]?frank(?: act)?|dfa|cfpb|implementing|implementation of|consideration of|repeal of)\s*(?:of\s*)?1071\b`
    + String.raw`|\b1071\s*(?:rule|final rule|rulemaking|small business|repeal|of (?:the )?dodd|regulations?|data collection|lending)\b|\b1071\b.{0,40}dodd[- ]?frank|small business lending (?:data|rule)`), years: [2023, null] },
  // Insurance / Health Plans
  "ACA-SUBSIDIES-IRA-2022": { match: rx(String.raw`enhanced (?:premium )?(?:tax credits?|subsidies)|premium tax credits?|`
    + near(String.raw`\baca\b|affordable care act|marketplace|exchange`, String.raw`subsid`, 80)), years: [2023, null] },
  "CMS-MA-STAR-RATINGS-2024": { match: rx(near(String.raw`star ratings?`, String.raw`medicare|\bma\b|part [cd]\b|\bcms\b|health plans?|advantage|quality bonus`, 120)
    + String.raw`|quality bonus payments?`), years: [2023, null] },
  // H.R. 8702 / S. 4532 in the 118th; H.R. 3173 was the 117th bill.
  "118-prior-auth-reform": { match: rx(String.raw`improving seniors.? timely access|` + near(String.raw`prior authori[sz]ation`, String.raw`medicare advantage|\bma\b`, 100) + "|"
    + near(`${HR(3173)}|${HR(8702)}|${SB(4532)}`, String.raw`prior authori[sz]ation|seniors|timely access|medicare advantage`, 150)), years: [2023, null] },
  // The post-pandemic unwinding ran from April 2023 into 2024. Later
  // "redetermination" filings are about the 2025 reconciliation law.
  "MEDICAID-UNWINDING-2023": { match: rx(near(String.raw`medicaid`, String.raw`redetermination|unwinding|continuous (?:enrollment|coverage)|disenroll`, 100)), years: [2023, 2024] },
  // Sugar
  "SUGAR-PROGRAM-FARM-BILL-2018": { match: rx(String.raw`\bsugar (?:program|policy)\b|`
    + near(String.raw`\bsugar\b`, String.raw`marketing allotments?|nonrecourse loans?|loan rates?|price support|title i\b`, 60)), years: [2023, null] },
  "SUGAR-REFORM-ACT-118": { match: rx(String.raw`sugar reform act|` + near(SB(832), String.raw`sugar`, 150)), years: [2023, 2024] },
  "FARM-BILL-2023-SUGAR": { match: rx(near(String.raw`farm bill`, String.raw`\bsugar\b`, 150) + String.raw`|\bsugar (?:program|policy|provisions?)\b`), years: [2023, null] },
  "MEXICO-SUGAR-AGREEMENT-2017": { match: rx(near(String.raw`suspension agreements?`, String.raw`\bsugar\b`, 100) + String.raw`|mexican sugar|sugar (?:imports? )?from mexico`), years: [2023, null] },
  // Corn / Ethanol
  "FARM-BILL-2023-CORN": { match: rx(near(String.raw`farm bill`, String.raw`\bcorn\b`, 150) + String.raw`|\bcorn (?:growers?|farmers?|producers?|prices?|programs?|base acres)\b`), years: [2023, null] },
  "E15-YEAR-ROUND-2024": { match: rx(String.raw`\be-?15\b|year[- ]round (?:sales? of )?(?:e15|ethanol|higher)|higher ethanol blends?`), years: [2023, null] },
  "RFS-MANDATE-2007": { match: rx(String.raw`renewable (?:fuels? standards?|standard fuels?)|\brfs\b|renewable volume obligations?|\brvos?\b|small refinery exemptions?|renewable identification numbers?`), years: [2023, null] },
  "118-farm-bill-2024": { match: rx(String.raw`farm bill|agriculture improvement act|farm,? food,? and national security act|` + near(HR(8467), String.raw`farm|agricultur|food|nutrition`, 150)), years: [2023, null] },
  // Electric Utilities. FERC issued Order 1920 in May 2024.
  "FERC-ORDER-1920-2024": { match: rx(String.raw`\borders? (?:no\.? ?)?(?:[0-9]{4}[, and]+)*1920\b|\b1920\b.{0,40}(?:ferc|transmission)|transmission planning (?:and cost allocation )?rule`), years: [2024, null] },
  "GRID-RELIABILITY-ACT-118": { match: rx(String.raw`grid reliability and resilience act`), years: [2023, 2024] },
  "117-iija-grid": { match: rx(near(String.raw`infrastructure investment and jobs act|\biija\b|bipartisan infrastructure law|${HR(3684)}`, String.raw`grid|transmission|electric`, 200)
    + String.raw`|grid resilience (?:grants?|formula|utility|program)|section 40101|grid resilience and innovation partnership`), years: [2023, null] },
  "VOGTLE-NUCLEAR-2023": { match: rx(String.raw`\bvogtle\b`), years: [2023, null] },
  "IRA-CLEAN-ENERGY-CREDITS-2022": { match: rx(String.raw`clean (?:energy|electricity) (?:production |investment )?(?:tax )?credits?|(?:production|investment) tax credits?`
    + String.raw`|section 4[58][a-z]?\b|\b45[xyzuvq]\b|\b48e\b|technology[- ]neutral (?:tax )?credits?|energy tax credits?`
    + String.raw`|tax credits? for clean (?:energy|electricity)|advanced manufacturing production (?:tax )?credit|clean hydrogen (?:production )?(?:tax )?credit`), years: [2023, null] },
};

// The filing's lobbying-issue text, as stored in lobbying_filings.specific_issues.
function filingIssueText(filing) {
  return (filing.lobbying_activities || [])
    .map((a) => a.description).filter(Boolean).join("; ");
}

// True when a filing's issue text supports a link to the bill's outcome.
function filingMatchesBill(slug, text, filingYear) {
  const test = BILL_TESTS[slug];
  if (!test || !text) return false;
  const year = Number(filingYear);
  const passes = ({ match, years: [first, last] }) =>
    year >= first && (last == null || year <= last) && match.test(text);
  return [test, ...(test.also || [])].some(passes);
}

// The bill's tests in Postgres syntax, for checking stored rows in SQL:
// one { match, years } per test, any of which links the filing.
function billTestSql(slug) {
  const test = BILL_TESTS[slug];
  if (!test) return null;
  const pg = (r) => r.source.replace(/\\b/g, "\\y");
  return [test, ...(test.also || [])].map((t) => ({ match: pg(t.match), years: t.years }));
}


// ---------------------------------------------------------------------------
// Sector configurations: bills and general issue keywords to search for
// ---------------------------------------------------------------------------
const SECTORS = {
  crypto: {
    label: "Crypto / Digital Assets",
    bills: [
      { slug: "hr4763-118",   query: "H.R. 4763",    name: "FIT21" },
      { slug: "hr5403-118",   query: "H.R. 5403",    name: "CBDC Anti-Surveillance State Act" },
      { slug: "hjres109-118", query: "H.J.Res. 109", name: "SAB 121 disapproval" },
      { slug: "s4356-118",    query: "S. 4356",       name: "Lummis-Gillibrand RFIA" },
      { slug: "s1582-119",    query: "S. 1582",       name: "GENIUS Act" },
      { slug: "hr3633-119",   query: "H.R. 3633",     name: "CLARITY Act" },
      { slug: "hr1919-119",   query: "H.R. 1919",     name: "Anti-CBDC 119th" },
    ],
    issueKeywords: ["cryptocurrency", "digital assets", "blockchain", "stablecoin"],
    issueCodes: ["FIN", "BAN"],  // LDA issue area codes
    sectors: ["crypto"],
  },
  energy_fossil_fuels: {
    label: "Energy / Fossil Fuels",
    bills: [
      { slug: "HR-1-118",                   query: "H.R. 1",       name: "Lower Energy Costs Act" },
      { slug: "HR-5376-117",                query: "H.R. 5376",    name: "Inflation Reduction Act - Energy" },
      { slug: "118-s-4753-permitting-reform", query: "S. 4753",    name: "Energy Permitting Reform Act" },
      { slug: "119-cra-epa-methane",         query: "methane rule", name: "Repeal of EPA Methane Rule (CRA)" },
      { slug: "DOE-LNG-PAUSE-2024",          query: "LNG export",  name: "LNG Export Pause" },
    ],
    issueKeywords: ["fossil fuel", "methane", "LNG export", "oil and gas leasing", "emissions rule"],
    issueCodes: ["ENG", "ENV", "FUE"],
    sectors: ["energy_fossil_fuels"],
  },
  pharmaceuticals: {
    label: "Pharmaceuticals",
    bills: [
      { slug: "HR-5376-117-DRUGS",    query: "H.R. 5376",    name: "IRA Drug Pricing Provisions" },
      { slug: "118-pbm-reform",       query: "PBM",           name: "PBM Reform Act" },
      { slug: "NIH-MARCH-IN-2023",    query: "march-in",      name: "NIH March-In Rights" },
      { slug: "HR-8333-118",          query: "H.R. 8333",     name: "BIOSECURE Act" },
      { slug: "STATE-INSULIN-CAPS-2023", query: "insulin",    name: "Insulin Price Caps" },
    ],
    issueKeywords: ["drug pricing", "Medicare Part D", "pharmaceutical", "FDA approval", "PBM reform"],
    issueCodes: ["HCR", "DRG", "PHA"],
    sectors: ["pharmaceuticals"],
  },
  defense: {
    label: "Defense / Military-Industrial",
    bills: [
      { slug: "118-ndaa-fy2025",              query: "NDAA",       name: "NDAA FY2025" },
      { slug: "HR-2670-118",                  query: "H.R. 2670",  name: "NDAA FY2024" },
      { slug: "118-aukus-implementation",      query: "AUKUS",      name: "AUKUS Implementation" },
      { slug: "118-ukraine-supplemental-2024", query: "Ukraine supplemental", name: "Ukraine Security Supplemental" },
    ],
    issueKeywords: ["defense appropriations", "NDAA", "defense acquisition", "arms sales"],
    issueCodes: ["DEF"],
    sectors: ["defense"],
  },
  tech_ai: {
    label: "Tech / AI",
    bills: [
      { slug: "AICOA-S2992-117",    query: "S. 2992",    name: "American Innovation and Choice Online Act" },
      { slug: "APRA-HR8818-118",    query: "H.R. 8818",  name: "American Privacy Rights Act" },
      { slug: "TIKTOK-BAN-2024",    query: "TikTok",     name: "TikTok Divest-or-Ban" },
      { slug: "KOSA-S1409-118",     query: "S. 1409",    name: "Kids Online Safety Act" },
      { slug: "117-chips-science-act", query: "CHIPS",    name: "CHIPS and Science Act" },
    ],
    issueKeywords: ["artificial intelligence", "data privacy", "Section 230", "antitrust tech"],
    issueCodes: ["CPT", "TEC", "SCI"],
    sectors: ["tech_ai"],
  },
  finance_banking: {
    label: "Finance / Banking",
    bills: [
      { slug: "115-s-2155-dodd-frank-rollback", query: "S. 2155",      name: "Dodd-Frank Rollback" },
      { slug: "BASEL-III-ENDGAME-2023",          query: "Basel III",    name: "Basel III Endgame" },
      { slug: "CFPB-LATE-FEE-2024",             query: "late fee",     name: "CFPB Late Fee Rule" },
      { slug: "CFPB-OVERDRAFT-2024",            query: "overdraft",    name: "CFPB Overdraft Reform" },
      { slug: "CFPB-1071-LENDING-2023",         query: "1071",         name: "CFPB Small Business Lending Rule" },
    ],
    issueKeywords: ["Basel III", "capital requirements", "credit card fee", "overdraft"],
    issueCodes: ["FIN", "BAN"],
    sectors: ["finance_banking"],
  },
  insurance: {
    label: "Insurance / Health Plans",
    bills: [
      { slug: "ACA-SUBSIDIES-IRA-2022",         query: "ACA subsid",         name: "ACA Enhanced Subsidies" },
      { slug: "CMS-MA-STAR-RATINGS-2024",       query: "star rating",        name: "Medicare Advantage Star Ratings" },
      { slug: "118-prior-auth-reform",           query: "prior authorization", name: "Prior Authorization Reform" },
      { slug: "MEDICAID-UNWINDING-2023",         query: "Medicaid redetermination", name: "Medicaid Unwinding" },
    ],
    issueKeywords: ["health insurance", "Medicare Advantage", "managed care", "ACA marketplace"],
    issueCodes: ["HCR", "INS"],
    sectors: ["insurance"],
  },
  sugar: {
    label: "Sugar",
    bills: [
      { slug: "SUGAR-PROGRAM-FARM-BILL-2018",  query: "sugar program",  name: "Sugar Program (Farm Bill)" },
      { slug: "SUGAR-REFORM-ACT-118",          query: "S. 832",         name: "Sugar Reform Act" },
      { slug: "FARM-BILL-2023-SUGAR",           query: "sugar",          name: "Farm Bill Sugar Provisions" },
      { slug: "MEXICO-SUGAR-AGREEMENT-2017",    query: "sugar import",   name: "Mexico Sugar Agreement" },
    ],
    issueKeywords: ["sugar program", "sugar import quota", "sugar tariff"],
    issueCodes: ["AGR", "TRD"],
    sectors: ["sugar"],
  },
  corn: {
    label: "Corn / Ethanol",
    bills: [
      { slug: "FARM-BILL-2023-CORN",      query: "corn",                   name: "Farm Bill Corn Provisions" },
      { slug: "E15-YEAR-ROUND-2024",      query: "E15",                    name: "E15 Year-Round Sales" },
      { slug: "RFS-MANDATE-2007",         query: "renewable fuel standard", name: "Renewable Fuel Standard" },
      { slug: "118-farm-bill-2024",        query: "Farm Bill",              name: "Farm Bill Reauthorization 2024" },
    ],
    issueKeywords: ["ethanol", "renewable fuel standard", "E15", "corn subsidy"],
    issueCodes: ["AGR", "ENG", "FUE"],
    sectors: ["corn"],
  },
  utilities: {
    label: "Electric Utilities",
    bills: [
      { slug: "FERC-ORDER-1920-2024",        query: "Order 1920",      name: "FERC Transmission Planning Rule" },
      { slug: "GRID-RELIABILITY-ACT-118",     query: "grid reliability", name: "Grid Reliability Act" },
      { slug: "117-iija-grid",                query: "grid modernization", name: "IIJA Grid Modernization" },
      { slug: "VOGTLE-NUCLEAR-2023",          query: "Vogtle",          name: "Vogtle Nuclear Plant" },
      { slug: "IRA-CLEAN-ENERGY-CREDITS-2022", query: "clean energy credit", name: "IRA Clean Energy Tax Credits" },
    ],
    issueKeywords: ["electric utility", "grid reliability", "transmission planning", "FERC"],
    issueCodes: ["ENG", "UTI"],
    sectors: ["utilities"],
  },
};

// ---------------------------------------------------------------------------
// LDA API helper
// ---------------------------------------------------------------------------
async function lda(pathname, params = {}, retries = 3) {
  const url = new URL(`${BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  let r;
  try {
    r = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(30000), // 30s timeout
    });
  } catch (fetchErr) {
    // ConnectTimeoutError, network failures — retry with backoff
    if (retries > 0) {
      const wait = (4 - retries) * 15000; // 15s, 30s, 45s
      console.log(`  Fetch error (${fetchErr.cause?.code || fetchErr.message}), retrying in ${wait / 1000}s...`);
      await sleep(wait);
      return lda(pathname, params, retries - 1);
    }
    throw fetchErr;
  }

  if (r.status === 429) {
    console.log("  Rate limited, waiting 60s...");
    await sleep(60000);
    return lda(pathname, params, retries);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`LDA ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(800); // polite delay (slightly longer to avoid rate limits)
  return r.json();
}

// Search filings by specific bill number in lobbying issues text
async function searchByBill(billNumber, years = LDA_YEARS, maxPages = 3) {
  const all = [];
  for (const year of years) {
    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await lda("/filings/", {
          filing_specific_lobbying_issues: billNumber,
          filing_year: year,
          page_size: 25,
          page,
        });
        const results = data.results || [];
        all.push(...results);
        if (results.length < 25) break;
      } catch (e) {
        if (!e.message.includes("404")) {
          console.warn(`    Search error: ${e.message.slice(0, 100)}`);
        }
        break;
      }
    }
  }
  return all;
}

// Search filings by general issue keyword
async function searchByKeyword(keyword, years = LDA_YEARS, maxPages = 2) {
  const all = [];
  for (const year of years) {
    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await lda("/filings/", {
          filing_specific_lobbying_issues: keyword,
          filing_year: year,
          page_size: 25,
          page,
        });
        const results = data.results || [];
        all.push(...results);
        if (results.length < 25) break;
      } catch (e) {
        if (!e.message.includes("404")) {
          console.warn(`    Search error: ${e.message.slice(0, 100)}`);
        }
        break;
      }
    }
  }
  return all;
}

// ---------------------------------------------------------------------------
// Process a single filing: create entities, relationships, sources
// ---------------------------------------------------------------------------
// `bills` holds the sector's bills whose test this filing passed, each with
// its outcomeId. It is empty for filings found only by issue keyword.
async function processFiling(filing, sectorConfig, bills) {
  const client = filing.client?.name;
  const registrant = filing.registrant?.name;
  if (!client) return null;

  // Create/update the client entity. Sector tag is gated by the per-sector
  // whitelist defined at the top of the file. Clients whose names don't
  // match the sector keywords (e.g. AARP showing up in a crypto filing)
  // still get an entity row, but without the misleading sector tag. The
  // lobbying activity itself is preserved in the lobbying_filings table
  // and via the lobbied_for relationship to the policy outcome.
  const sectorKey = sectorConfig.sectors[0];
  const clientId = await upsertEntity({
    name: client,
    type: "organization",
    description: filing.client?.general_description || null,
    internal_key: `lda_client:${client.toUpperCase().replace(/\s+/g, "_")}`,
    sectors: sectorTagsForClient(client, sectorKey),
    metadata: {
      country: filing.client?.country,
      state: filing.client?.state,
      source: "lda_senate",
    },
  });

  // Create/update the registrant (lobbying firm) entity. Lobbying firms
  // act on behalf of clients across many sectors — they should NEVER carry
  // a sector tag themselves. Their cross-sector relationships are captured
  // by the employed_by relationship to each client.
  let registrantId = null;
  if (registrant && registrant !== client) {
    registrantId = await upsertEntity({
      name: registrant,
      type: "organization",
      description: "Lobbying firm or registrant",
      internal_key: `lda_registrant:${registrant.toUpperCase().replace(/\s+/g, "_")}`,
      sectors: [],
      metadata: { lobbying_firm: true, source: "lda_senate" },
    });
  }

  // Source citation
  const sourceUrl = filing.filing_document_url || filing.url
    || `https://lda.senate.gov/filings/public/filing/${filing.filing_uuid}/`;

  // One source row per filing URL, shared by every bill the filing names,
  // so its title names the filing rather than one bill.
  const sourceId = await upsertSource({
    title: `LDA filing: ${client} (${filing.filing_period_display || ""} ${filing.filing_year || ""})`,
    url: sourceUrl,
    publication: "Senate Office of Public Records",
    date: filing.dt_posted?.slice(0, 10) || null,
    type: "filing",
  });

  // Amount info
  const amount = filing.income || filing.expenses || null;
  const amountStr = amount ? `, reported amount $${Number(amount).toLocaleString()}` : "";

  // Client lobbied on each bill or regulation the filing passed the test for
  for (const bill of bills) {
    const lobbyRelId = await upsertRelationship({
      source_entity_id: clientId,
      target_outcome_id: bill.outcomeId,
      relationship_type: "lobbied_for",
      description: `LDA filing: lobbied on ${bill.name}, period ${filing.filing_period_display || filing.filing_period || ""}${amountStr}`,
      date: filing.dt_posted?.slice(0, 10) || null,
      source_url: sourceUrl,
      evidence_type: "lobbying_disclosure",
    });

    // Link source to relationship
    if (lobbyRelId && sourceId) {
      await supabase.from("entity_source_links")
        .insert({ relationship_id: lobbyRelId, source_id: sourceId })
        .select("id")
        .maybeSingle();
    }
  }

  // Client hired registrant
  const billLabel = bills.length ? bills.map((b) => b.name).join(", ") : sectorConfig.label;
  if (registrantId) {
    await upsertRelationship({
      source_entity_id: clientId,
      target_entity_id: registrantId,
      relationship_type: "employed_by",
      description: `Hired ${registrant} to lobby on ${billLabel}`,
      source_url: sourceUrl,
      evidence_type: "lobbying_disclosure",
    });
  }

  // Populate the lobbying_filings table for structured filing data. The API
  // gives each lobbyist as {lobbyist: {id, first_name, last_name, ...},
  // covered_position}; the covered position is the revolving-door disclosure
  // (2 U.S.C. 1603(b)(6)). One object per lobbyist, positions merged across
  // the filing's activities.
  const lobbyistMap = new Map();
  for (const a of filing.lobbying_activities || []) {
    for (const l of a.lobbyists || []) {
      const p = l.lobbyist || {};
      const name = [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(" ").trim();
      if (!name) continue;
      const key = p.id || name.toUpperCase();
      const cur = lobbyistMap.get(key) || { id: p.id || null, name, covered_position: null };
      const cp = (l.covered_position || "").trim();
      if (cp && !/^(n\/?a|none|no)$/i.test(cp)) {
        cur.covered_position = cur.covered_position && !cur.covered_position.includes(cp)
          ? `${cur.covered_position}; ${cp}`
          : cur.covered_position || cp;
      }
      lobbyistMap.set(key, cur);
    }
  }
  const lobbyistEntries = Array.from(lobbyistMap.values()).map((l) => ({
    ...l,
    is_former_official: Boolean(l.covered_position),
  }));
  const issueCodes = (filing.lobbying_activities || [])
    .map((a) => a.general_issue_code).filter(Boolean);
  const specificIssues = filingIssueText(filing);
  const billsReferenced = bills.map((b) => b.query);

  await upsertLobbyingFiling({
    registrant_entity_id: registrantId || clientId,
    client_entity_id: clientId,
    filing_type: filing.filing_type_display || filing.filing_type || "lobbying",
    filing_year: filing.filing_year || null,
    filing_period: filing.filing_period_display || filing.filing_period || null,
    amount: amount ? Number(amount) : null,
    issue_area_codes: [...new Set(issueCodes)],
    specific_issues: specificIssues || null,
    bills_referenced: billsReferenced,
    lobbyists: lobbyistEntries,
    source_url: sourceUrl,
    filing_uuid: filing.filing_uuid || null,
    metadata: {
      sector: sectorConfig.sectors[0],
      dt_posted: filing.dt_posted,
      client_country: filing.client?.country,
    },
  });

  return { client, registrant, amount };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const targetSector = process.argv[2]; // optional: run just one sector
  const sectorsToRun = targetSector
    ? { [targetSector]: SECTORS[targetSector] }
    : SECTORS;

  if (targetSector && !SECTORS[targetSector]) {
    console.error(`Unknown sector: ${targetSector}`);
    console.log(`Available: ${Object.keys(SECTORS).join(", ")}`);
    process.exit(1);
  }

  console.log("=== LDA All-Sectors Ingestion ===\n");

  const report = {
    totalFilings: 0,
    totalClients: new Set(),
    totalRelationships: 0,
    sectors: [],
  };

  for (const [sectorKey, config] of Object.entries(sectorsToRun)) {
    console.log(`\n--- ${config.label} ---`);
    const sectorReport = { sector: sectorKey, filings: 0, clients: new Set() };
    try {  // Wrap entire sector so one failure doesn't kill the run

    // One entry per filing UUID, with every bill whose test the filing
    // passed. A filing that fails a bill's test is still stored, unlinked.
    const byUuid = new Map();

    // Search by specific bill numbers
    for (const bill of config.bills) {
      console.log(`  Searching for ${bill.query} (${bill.name})...`);
      if (!BILL_TESTS[bill.slug]) {
        console.warn(`    No filing test for slug: ${bill.slug}; skipping`);
        continue;
      }
      const outcomeId = await findOutcomeIdBySlug(bill.slug);
      if (!outcomeId) {
        console.warn(`    Outcome not found for slug: ${bill.slug}`);
        continue;
      }

      try {
        const filings = await searchByBill(bill.query);
        let passed = 0;
        for (const f of filings) {
          const entry = byUuid.get(f.filing_uuid) || { filing: f, bills: [] };
          if (filingMatchesBill(bill.slug, filingIssueText(f), f.filing_year)
              && !entry.bills.some((b) => b.slug === bill.slug)) {
            entry.bills.push({ ...bill, outcomeId });
            passed++;
          }
          byUuid.set(f.filing_uuid, entry);
        }
        console.log(`    ${filings.length} filings found, ${passed} pass the filing test`);
      } catch (e) {
        console.warn(`    Error: ${e.message.slice(0, 100)}`);
      }
    }

    // Search by issue keywords (these won't have a specific outcome to link to,
    // but we'll try to match to regulations in the sector)
    for (const keyword of config.issueKeywords) {
      console.log(`  Searching for keyword "${keyword}"...`);
      try {
        const filings = await searchByKeyword(keyword);
        console.log(`    ${filings.length} filings found`);

        for (const f of filings) {
          // No specific outcome; the filing is stored, not linked
          if (!byUuid.has(f.filing_uuid)) byUuid.set(f.filing_uuid, { filing: f, bills: [] });
        }
      } catch (e) {
        console.warn(`    Error: ${e.message.slice(0, 100)}`);
      }
    }

    console.log(`  Total unique filings for ${config.label}: ${byUuid.size}`);

    // Process filings
    for (const { filing, bills } of byUuid.values()) {
      try {
        const result = await processFiling(filing, config, bills);
        if (result) {
          sectorReport.filings++;
          sectorReport.clients.add(result.client);
          report.totalClients.add(result.client);
          report.totalRelationships += bills.length;
        }
      } catch (e) {
        console.warn(`    Error processing filing: ${e.message.slice(0, 100)}`);
      }
    }

    console.log(`  Processed: ${sectorReport.filings} filings, ${sectorReport.clients.size} unique clients`);
    report.totalFilings += sectorReport.filings;
    report.sectors.push({
      sector: sectorKey,
      label: config.label,
      filings: sectorReport.filings,
      uniqueClients: sectorReport.clients.size,
    });
    } catch (sectorErr) {
      console.error(`  SECTOR ERROR (${config.label}): ${sectorErr.message.slice(0, 150)}`);
      console.log(`  Skipping rest of ${config.label}, continuing to next sector...`);
      report.sectors.push({ sector: sectorKey, label: config.label, filings: 0, uniqueClients: 0, error: true });
    }
  }

  // Summary
  console.log("\n\n=== SUMMARY ===");
  console.log(`Total filings processed: ${report.totalFilings}`);
  console.log(`Total unique clients: ${report.totalClients.size}`);
  console.log(`Relationships to outcomes: ${report.totalRelationships}`);
  for (const s of report.sectors) {
    console.log(`  ${s.label}: ${s.filings} filings, ${s.uniqueClients} clients`);
  }
}

module.exports = { SECTORS, BILL_TESTS, filingIssueText, filingMatchesBill, billTestSql };

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
}
