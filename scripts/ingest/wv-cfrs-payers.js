// scripts/ingest/wv-cfrs-payers.js
//
// The West Virginia payer set for wv-cfrs-contributions.js. Every entry is
// matched on the upper-cased, punctuation-stripped contributor name (`test`)
// and, for individuals giving to the politician set, on the employer field
// (`employer`, defaulting to `test`). The CFRS data download files
// contributors as "Individual", "Self", "Business or Organization", "State
// Political Action Committee", "State Candidate" or "Political Party
// Committee / Caucus Campaign Committee"; federal PACs such as AEP's Committee
// for Responsible Government are filed as "Business or Organization", so a
// PAC is told from its sponsor company by name (`pac_re`), never by type.
// Names as filed were read from the 2023-2026 contribution files on
// 2026-12-07. Sources for who belongs here:
// docs/reports/data-center-study/dc7-wv-notes.md.
//
// Two classes:
//   payer      the study's payer set (utilities serving the data center loads,
//              data center developers, hyperscalers, the Data Center
//              Coalition, and Energy Transfer, a study family since Texas).
//              Rows carry selection 'payer' and count in the study figures.
//   fuel       gas producers and pipelines, coal producers and their trade
//              groups. HB 2014 (2025) set up the microgrid program to burn
//              West Virginia coal and gas; these companies sell that fuel.
//              Rows carry selection 'fuel_supplier'. They are stored for the
//              entity pages and the West Virginia notes and are never added
//              to payer money (the study function counts selection 'payer'
//              and study-role payer donors only).
//
// entity_id points a key at an existing row (the FEC committee rows the FEC
// loaders made), so West Virginia gifts land on the same PAC the federal
// filings use.

const PAC_RE = /\b(PAC|POLITICAL|COMMITTEE|COMM|COMMITTE|GOVT|GOVERNMENT|EMPLOYEES?)\b/;

module.exports = [
  // ── Utilities serving the West Virginia data center loads ──────────────
  // AEP: Appalachian Power and Wheeling Power, West Virginia's largest
  // electric utilities. AEP's federal PAC files here under a dozen spellings.
  { key: "aep_pac", class: "payer",
    test: (n) => /^(THE )?(AMERICAN ELECTRIC POWER|AEP)\b/.test(n) && PAC_RE.test(n),
    name: "AMERICAN ELECTRIC POWER COMMITTEE FOR RESPONSIBLE GOVERNMENT", type: "pac", sectors: ["utilities"],
    entity_id: "c88b09c4-92e2-4f9f-831a-9280cd117e99" },
  { key: "aep_corp", class: "payer",
    test: (n) => /^(AMERICAN ELECTRIC POWER|AEP|APPALACHIAN (ELECTRIC )?POWER|WHEELING POWER)\b/.test(n) && !PAC_RE.test(n),
    employer: (n) => /^(AMERICAN ELECTRIC POWER|AEP|APPALACHIAN POWER|WHEELING POWER)\b/.test(n),
    name: "American Electric Power (West Virginia filings)", type: "organization", sectors: ["utilities"],
    description: "American Electric Power and its West Virginia utilities, Appalachian Power and Wheeling Power, as named by recipients in West Virginia Secretary of State campaign finance filings." },
  // FirstEnergy: Mon Power and Potomac Edison. Proposed a 1,200 MW gas plant
  // in Monongalia County for an expected 1,012 MW data center load (2026).
  { key: "firstenergy_pac", class: "payer",
    test: (n) => /^FIRST ?ENERGY\b/.test(n) && /\b(PAC|POL|POLI|COMMITTEE|COMM)/.test(n),
    name: "FIRSTENERGY CORP POLITICAL ACTION COMMITTEE", type: "pac", sectors: ["utilities"],
    entity_id: "158b5319-d68a-4de2-b8da-6183d7187f07" },
  { key: "firstenergy_corp", class: "payer",
    test: (n) => (/^FIRST ?ENERGY( CORP| SERVICE CO(MPANY)?)?$/.test(n) || /^(MON ?POWER|MONONGAHELA POWER|POTOMAC EDISON)\b/.test(n)),
    employer: (n) => /^(FIRST ?ENERGY|MON ?POWER|MONONGAHELA POWER|POTOMAC EDISON)\b/.test(n) && !/SOLUTIONS/.test(n),
    name: "FirstEnergy (West Virginia filings)", type: "organization", sectors: ["utilities"],
    description: "FirstEnergy and its West Virginia utilities, Mon Power (Monongahela Power) and Potomac Edison, as named by recipients in West Virginia Secretary of State campaign finance filings." },
  // Dominion: Mount Storm Power Station in Grant County, beside the Tucker
  // and Grant County site of Fundamental Data's Ridgeline project; Virginia's
  // data center utility. "The New Dominion PAC" is a West Virginia PAC with
  // no tie to the company and is not matched.
  { key: "dominion_pac", class: "payer",
    test: (n) => /^DOMINION (ENERGY |PAC|POLITICAL)/.test(n) && /\b(PAC|POLITICAL)\b/.test(n),
    name: "DOMINION ENERGY, INC. POLITICAL ACTION COMMITTEE - DOMINION PAC", type: "pac", sectors: ["utilities"],
    entity_id: "5c5bb1f1-bb8f-4ea2-a783-34cd20835020" },
  { key: "dominion_corp", class: "payer",
    test: (n) => /^DOMINION ENERGY( INC| SERVICES( INC)?)?$/.test(n),
    employer: (n) => /^DOMINION ENERGY\b/.test(n),
    name: "Dominion Energy", type: "organization", sectors: ["utilities"],
    entity_id: "d16a74ba-38f5-4791-bed7-8584adf8590b" },
  // Generators and transmission developers already in the study's families.
  // NextEra's MidAtlantic Resiliency Link crosses West Virginia to serve the
  // PJM data center load.
  { key: "nextera", class: "payer",
    test: (n) => /^NEXTERA\b/.test(n),
    name: "NextEra Energy (West Virginia filings)", type: "organization", sectors: ["utilities"],
    description: "NextEra Energy, its PAC and NextEra Energy Transmission MidAtlantic, as named by recipients in West Virginia Secretary of State campaign finance filings." },
  { key: "vistra", class: "payer",
    test: (n) => /^VISTRA\b/.test(n),
    name: "Vistra (West Virginia filings)", type: "organization", sectors: ["utilities"] },
  { key: "energy_transfer", class: "payer",
    test: (n) => /^ENERGY TRANSFER\b/.test(n),
    name: "Energy Transfer (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "Energy Transfer LP and its employee PAC, as named by recipients in West Virginia Secretary of State campaign finance filings. In the study's families since the Texas load." },

  // ── Data center developers with West Virginia projects ─────────────────
  { key: "fundamental_data", class: "payer",
    test: (n) => /^FUNDAMENTAL DATA\b/.test(n),
    name: "Fundamental Data LLC", type: "organization", sectors: ["tech_ai"],
    description: "Fundamental Data LLC, Purcellville, Virginia; developer of the Ridgeline data center and 1,656 MW gas-fired power plant planned for Tucker and Grant counties, West Virginia." },
  { key: "fidelis", class: "payer",
    test: (n) => /^FIDELIS (NEW ENERGY|MONROE)\b/.test(n),
    name: "Fidelis New Energy", type: "organization", sectors: ["tech_ai"],
    description: "Fidelis New Energy, Houston; developer of the Monarch AI data center campus planned for Mason County, West Virginia, where Gov. Morrisey signed HB 2014." },

  // ── Hyperscalers and the trade group ───────────────────────────────────
  { key: "microsoft", class: "payer",
    test: (n) => /^MICROSOFT\b/.test(n),
    employer: (n) => /^MICROSOFT\b/.test(n),
    name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"],
    entity_id: "a395e443-a84b-470c-95c6-15f61defcced" },
  // Google, Amazon, Meta and Oracle: PAC names only. Every West Virginia row
  // filed under the bare company name from 2023 on is a refund or credit from a
  // purchase (Facebook ad credits, Amazon returns), filed as Other Income or,
  // once, as a $123.80 Monetary line. None is a gift.
  { key: "google", class: "payer",
    test: (n) => /^(GOOGLE|ALPHABET)\b.*\b(PAC|NETPAC|POLITICAL ACTION)\b/.test(n),
    employer: (n) => /^GOOGLE\b/.test(n),
    name: "Google (West Virginia filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "amazon", class: "payer",
    test: (n) => /^AMAZON\b.*\b(PAC|POLITICAL ACTION)\b/.test(n),
    employer: (n) => /^AMAZON( COM| WEB SERVICES)?( INC| LLC)?$/.test(n),
    name: "Amazon (West Virginia filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "meta", class: "payer",
    test: (n) => /^(META PLATFORMS|FACEBOOK)\b.*\b(PAC|POLITICAL ACTION)\b/.test(n),
    employer: (n) => /^(META PLATFORMS|FACEBOOK)\b/.test(n),
    name: "Meta Platforms (West Virginia filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "oracle", class: "payer",
    test: (n) => /^ORACLE\b.*\b(PAC|POLITICAL ACTION)\b/.test(n),
    employer: (n) => /^ORACLE\b/.test(n),
    name: "Oracle (West Virginia filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "nvidia", class: "payer",
    test: (n) => /^NVIDIA\b/.test(n),
    name: "Nvidia (West Virginia filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "dcc", class: "payer",
    test: (n) => /DATA CENTER COALITION/.test(n),
    name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"],
    entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },

  // ── Fuel suppliers (context class, never counted as payer money) ───────
  { key: "eqt", class: "fuel",
    test: (n) => /^EQT\b/.test(n),
    name: "EQT Corporation (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "EQT Corporation, its PAC and EQT Operations Holdco, as named by recipients in West Virginia Secretary of State campaign finance filings; Appalachian natural gas producer." },
  { key: "equitrans", class: "fuel",
    test: (n) => /^EQUITRANS\b/.test(n),
    name: "Equitrans Midstream (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "Equitrans Midstream and its PAC (Mountain Valley Pipeline operator; acquired by EQT in July 2024), as named in West Virginia filings." },
  { key: "antero", class: "fuel",
    test: (n) => /^ANTERO\b/.test(n),
    name: "Antero Resources (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "cnx", class: "fuel",
    test: (n) => /^CNX\b/.test(n),
    name: "CNX Resources (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "diversified", class: "fuel",
    test: (n) => /^DIVERSIFIED (GAS|OIL|ENERGY)\b/.test(n),
    name: "Diversified Energy (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "Diversified Energy (formerly Diversified Gas & Oil) and its PAC, as named in West Virginia filings." },
  { key: "expand_energy", class: "fuel",
    test: (n) => /^EXPAND ENERGY\b/.test(n),
    name: "Expand Energy (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "bhe_gas", class: "fuel",
    test: (n) => /^BERKSHIRE HATHAWAY ENERGY\b/.test(n),
    name: "Berkshire Hathaway Energy (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "Berkshire Hathaway Energy, its PAC and BHE GT&S (the Eastern Gas Transmission pipelines through West Virginia, bought from Dominion in 2020), as named in West Virginia filings." },
  { key: "gas_oil_assn", class: "fuel",
    // GOPAC Inc. of Arlington, Virginia (the national Republican group, and its
    // GOPAC Election Fund) shares the name: Charleston addresses only.
    test: (n, addr = "") => (/^GOPAC\b|^(THE )?GAS (AND|&) OIL (POLITICAL|ASSOCIATION|PAC)|INDEPENDENT OIL & GAS ASSOCIATION/.test(n))
      && !/ELECTION FUND/.test(n) && !/ARLINGTON,? VA/.test(addr),
    name: "Gas and Oil Association of West Virginia (GO-PAC)", type: "pac", sectors: ["energy_fossil_fuels"],
    description: "GOpac, the Gas and Oil Political Action Committee (West Virginia registration 1020001408), and the Gas and Oil Association of WV, as named in West Virginia filings." },
  { key: "core_natural", class: "fuel",
    test: (n) => /^CORE NATURAL RESOURCES\b|^CONSOL (ENERGY|MINING)\b|^ARCH ?(PAC|COAL|RESOURCES)\b|^ARCHPAC$|^ARCHCOAL$|^WV ARCHIPAC$/.test(n),
    name: "Core Natural Resources (Arch and CONSOL, West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"],
    description: "Core Natural Resources, formed by the January 2025 merger of Arch Resources and CONSOL Energy, with Arch's and CONSOL's PACs and companies as named in West Virginia filings (ARCH PAC files from Arch's St. Louis headquarters)." },
  { key: "alliance_coal", class: "fuel",
    test: (n) => /^ALLIANCE COAL\b/.test(n),
    name: "Alliance Coal (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "wv_coal_assn", class: "fuel",
    test: (n) => /COAL ASSOCIATION\b(?!.*OHIO)|^W ?V ?S? FOR COAL|^WEST VIRGINIANS? (COAL|FOR COAL)|^WEST VIRGINIAS FOR COAL|^WVS FOR COAL/.test(n) && !/^OHIO/.test(n),
    name: "West Virginia Coal Association (West Virginians for Coal)", type: "pac", sectors: ["energy_fossil_fuels"],
    description: "The West Virginia Coal Association and its PAC, West Virginians for Coal, as named in West Virginia filings." },
  { key: "met_coal", class: "fuel",
    test: (n) => /^MET(ALLURGICAL)? COAL PRODUCERS/.test(n),
    name: "Metallurgical Coal Producers Association", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "acnr", class: "fuel",
    test: (n) => /^AMERICAN CONSOLIDATED NATURAL RESOURCES\b/.test(n),
    name: "American Consolidated Natural Resources (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "united_coal", class: "fuel",
    test: (n) => /^UNITED COAL\b/.test(n),
    name: "United Coal Company (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "hope_gas", class: "fuel",
    test: (n) => /^HOPE GAS\b/.test(n),
    name: "Hope Gas (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
  { key: "mountaineer_gas", class: "fuel",
    test: (n) => /^MOUNTAINEER GAS\b/.test(n),
    name: "Mountaineer Gas (West Virginia filings)", type: "organization", sectors: ["energy_fossil_fuels"] },
];
