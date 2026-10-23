// scripts/ingest/ca-calaccess-payers.js
//
// The California payer set for ca-calaccess-contributions.js. California lets
// corporations give, so the payers give mostly from their treasuries, filing
// as "major donor" committees; their PACs and ballot committees file as
// recipient committees. `committees` lists every Cal-Access filer id that is
// the payer itself (gifts into them from the payer are internal transfers and
// skipped; gifts out of them count as the payer's); `test` runs on the
// upper-cased, punctuation-stripped contributor name or employer. Ids are
// the public filer ids (FILERNAME_CD's XREF_FILER_ID: the id on cover pages
// and in contributors' CMTE_ID; older committees also carry a different
// internal FILER_ID). `corporate_ids` are the corporation's own major-donor
// filer ids: recipients often enter one as the contributor's committee id,
// but the money is corporate. `pacs` maps the payer's PACs' committee ids to
// an FEC id (a federal PAC giving in California) or null (a state PAC, keyed
// ca_calaccess_committee:<id>), so PAC money lands on the PAC rather than the
// corporation. Ids and names were checked against FILERNAME_CD and
// RCPT_CD in the 2026-10-21 export: Equinix, Digital Realty, CoreSite, Vantage, NTT, Aligned
// and the Data Center Coalition have no contributor rows since 2023. Sources:
// docs/reports/data-center-study/dc7-ca-notes.md.

module.exports = [
  // Utilities serving the data center loads.
  { key: "pge", committees: ["478163", "840409", "1490585", "1492786"], corporate_ids: ["478163"], pacs: { "840409": null, C00177469: "C00177469" },
    test: (n) => /^PG ?& ?E\b|^PACIFIC GAS (AND|&)? ?ELECTRIC|^PGE CORP|^WE POWER CALIFORNIA|^BUILDING RESILIENT INFRASTRUCTURE FOR A DECARBONI[ZS]ED GREEN ECONOMY/.test(n) && !/NATIONAL ENERGY GROUP/.test(n),
    name: "PG&E (California filings)", type: "organization", sectors: ["utilities"],
    description: "PG&E Corporation and Pacific Gas and Electric Company as named in Cal-Access filings: the corporation (major donor 478163), its employees' state PAC (We Power California, 840409) and its BRIDGE committees (1490585, 1492786)." },
  { key: "edison", committees: ["478008", "742227", "1413944"], corporate_ids: ["478008"], pacs: { "742227": null, C00019653: "C00019653" },
    test: (n) => /^EDISON INTERNATIONAL|^SOUTHERN CA(LIFORNIA)? EDISON|^SO CAL EDISON|^POWERING CALIFORNIA S FUTURE/.test(n),
    name: "Edison International / SCE (California filings)", type: "organization", sectors: ["utilities"],
    description: "Edison International and Southern California Edison as named in Cal-Access filings: the corporation (major donor 478008), the Edison International Civic Action Committee (742227) and Powering California's Future (1413944)." },
  { key: "sempra", committees: ["488235", "478159", "842008"], corporate_ids: ["488235", "478159"], pacs: { "842008": null, C00008748: "C00008748" },
    test: (n) => /^SEMPRA|^SAN DIEGO GAS (AND|&)? ?ELECTRIC|^SDG ?& ?E\b|^SOUTHERN CALIFORNIA GAS|^SOCALGAS/.test(n),
    name: "Sempra / SDG&E (California filings)", type: "organization", sectors: ["utilities"],
    description: "Sempra and its utilities San Diego Gas & Electric and Southern California Gas as named in Cal-Access filings (major donors 488235 and 478159; employees' state PAC 842008)." },
  // Hyperscalers with California data centers.
  { key: "google", committees: ["1278416"], corporate_ids: ["1278416"], pacs: { C00428623: "C00428623" }, test: (n) => /^GOOGLE( LLC| INC)?\b|^ALPHABET( INC)?$/.test(n) && !/DEEPMIND/.test(n),
    name: "Google (California filings)", type: "organization", sectors: ["tech_ai"],
    description: "Google LLC and affiliated entities as named in Cal-Access filings (major donor 1278416)." },
  { key: "meta", committees: ["1333198", "1483390"], corporate_ids: ["1333198"], pacs: { C00502906: "C00502906" }, test: (n) => /^META PLATFORMS|^FACEBOOK( INC| LLC)?\b|^MOBILIZING ECONOMIC TRANSFORMATION ACROSS/.test(n),
    name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999",
    description: "Meta Platforms (major donor 1333198) and its California committee, Mobilizing Economic Transformation Across (Meta) California (1483390), whose own receipts and spending were loaded by cal-access-committee.js." },
  { key: "amazon", committees: ["1344499", "1260882", "1339939"], corporate_ids: ["1344499"], pacs: { "1260882": null }, test: (n) => (/^AMAZON( COM)?( SERVICES| WEB SERVICES| INC| LLC| CORPORATE| HOLDINGS|$)|AMAZON COM SERVICES/.test(n)) && !/MARKETPLACE|MKTPLACE|PAYMENTS|REFUND/.test(n),
    name: "Amazon (California filings)", type: "organization", sectors: ["tech_ai"],
    description: "Amazon.com Services LLC and Amazon Corporate LLC as named in Cal-Access filings (major donor 1344499)." },
  { key: "microsoft", committees: ["496492"], corporate_ids: ["496492"], pacs: { "1263106": "C00227546", C00227546: "C00227546" }, test: (n) => /^MICROSOFT( CORP| CORPORATION)?\b/.test(n),
    name: "Microsoft (California filings)", type: "organization", sectors: ["tech_ai"],
    description: "Microsoft Corporation as named in Cal-Access filings (major donor 496492)." },
  { key: "oracle", committees: ["496171"], corporate_ids: ["496171"], test: (n) => /^ORACLE( AMERICA| CORP| CORPORATION| USA|$)/.test(n),
    name: "Oracle (California filings)", type: "organization", sectors: ["tech_ai"],
    description: "Oracle America and Oracle Corporation as named in Cal-Access filings (major donor 496171)." },
  { key: "dcc", committees: [], test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  // Counterweight class: local committees formed to oppose a data center.
  { key: "local_opposition", committees: [], test: (n) => /\bNO DATA CENTERS?\b|\bSTOP (THE )?DATA CENTER|\bAGAINST (THE )?DATA CENTER/.test(n), name: null, type: "pac", sectors: [], counterweight: true },
];
