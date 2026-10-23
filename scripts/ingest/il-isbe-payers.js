// scripts/ingest/il-isbe-payers.js
//
// The Illinois payer set for il-isbe-contributions.js. `test` runs on the
// upper-cased, punctuation-stripped contributor name (or employer). Sources
// for who belongs here: docs/reports/data-center-study/dc7-il-mi-notes.md
// (ISBE committee files; DCEO Data Center Investment Program 2025 report).
// Bare names ("AMAZON", "GOOGLE", "CONSTELLATION") are kept: in Illinois their
// refunds are filed on Part 4A, which the loader skips, and their Part 1A/2A
// lines are gifts (Constellation's from Baltimore, Google's from Mountain View).

module.exports = [
  // Utilities and generators.
  { key: "comed", test: (n) => /^COMMONWEALTH EDISON|^COMED( PAC)?$|COMED PAC/.test(n), name: "ComEd PAC (Illinois)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Commonwealth Edison Company, an Affiliate of Exelon Corporation (ComEd PAC), ISBE committee 19752; Illinois state PAC distinct from Exelon's federal PAC.",
    org: { key: "comed_corp", name: "Commonwealth Edison (ComEd)", type: "organization", sectors: ["utilities"] } },
  { key: "exelon", test: (n) => /^EXELON\b/.test(n), name: "Exelon", type: "organization", sectors: ["utilities"], entity_id: "02a806d4-9ebc-47a2-9b75-9f31fa237366" },
  // Ameren's federal PAC also gives to Illinois committees; kept apart from the state PAC.
  { key: "ameren_fed", test: (n) => /^AMEREN FED(ERAL)? PAC/.test(n), name: "Ameren federal PAC (Illinois filings)", type: "pac", sectors: ["utilities"],
    description: "Ameren Corporation's federal PAC as named in Illinois filings (\"AMEREN FED PAC\")." },
  { key: "ameren", test: (n) => /^AMEREN\b/.test(n) && !/^AMEREN FED/.test(n), name: "Ameren IL PAC (Illinois)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Ameren Illinois's state PAC, ISBE committee 1033.",
    org: { key: "ameren_corp", name: "Ameren", type: "organization", sectors: ["utilities"] } },
  { key: "constellation", test: (n) => /^CONSTELLATION( ENERGY| NEW ENERGY| NUCLEAR| POWER| GENERATION|$)/.test(n), name: "Constellation Energy", type: "organization", sectors: ["utilities"], entity_id: "e391b714-c686-4930-aeac-e348693edb88" },
  { key: "vistra", test: (n) => /^VISTRA\b|^DYNEGY\b|^LUMINANT\b/.test(n), name: "Vistra (Illinois filings)", type: "organization", sectors: ["utilities"] },
  { key: "nrg", test: (n) => /^NRG (ENERGY|POWER|PAC)/.test(n), name: "NRG Energy (Illinois filings)", type: "organization", sectors: ["utilities"] },
  { key: "midamerican", test: (n) => /^MIDAMERICAN ENERGY/.test(n), name: "MidAmerican Energy (Illinois filings)", type: "organization", sectors: ["utilities"] },
  // Data center operators with Illinois campuses (DCEO program) and the hyperscalers.
  { key: "microsoft", test: (n) => /^MICROSOFT( CORP| CORPORATION)?( PAC| STAKEHOLDERS|$)/.test(n), name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], entity_id: "a395e443-a84b-470c-95c6-15f61defcced", pac_only: true,
    org: { key: "microsoft_corp", name: "Microsoft", type: "organization", sectors: ["tech_ai"] } },
  { key: "google", test: (n) => /GOOGLE (LLC |INC )?NETPAC|^GOOGLE( CLIENT SERVICES)?( LLC| INC)?$|^ALPHABET( INC)?$/.test(n), name: "Google/Alphabet NetPAC", type: "pac", sectors: ["tech_ai"], entity_id: "89b29b77-edc3-480a-a40d-339d73fc01fc", pac_only: true,
    org: { key: "google_corp", name: "Google", type: "organization", sectors: ["tech_ai"] } },
  { key: "amazon", test: (n) => /^AMAZON( COM)?( SERVICES| INC| LLC| HOLDINGS| PAC| WEB SERVICES| CORP|$)|AMAZON PAC/.test(n) && !/MKTPLACE|MARKETPLACE|PMTS|PAYMENTS|REFUND/.test(n), name: "Amazon PAC", type: "pac", sectors: ["tech_ai"], entity_id: "19ea4376-e88d-4cc7-b82b-7da2c3825082", pac_only: true,
    org: { key: "amazon_corp", name: "Amazon", type: "organization", sectors: ["tech_ai"] } },
  { key: "meta", test: (n) => /^META PLATFORMS|^FACEBOOK( INC| LLC|$)|^META( INC)?$|^GOLDFRAME\b/.test(n), name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], entity_id: "304caed0-3d1a-41b1-a0d1-902fcd2b6cad", pac_only: true,
    org: { key: "meta_corp", name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999" } },
  { key: "oracle", test: (n) => /^ORACLE (AMERICA|CORP|CORPORATION|PAC)|^ORACLE$/.test(n), name: "Oracle", type: "organization", sectors: ["tech_ai"] },
  { key: "digital_realty", test: (n) => /^DIGITAL REALTY/.test(n), name: "Digital Realty", type: "organization", sectors: ["tech_ai"] },
  { key: "equinix", test: (n) => /^EQUINIX/.test(n), name: "Equinix", type: "organization", sectors: ["tech_ai"] },
  { key: "ntt", test: (n) => /^NTT (GLOBAL )?DATA CENTERS?|^RAGINGWIRE/.test(n), name: "NTT Global Data Centers", type: "organization", sectors: ["tech_ai"] },
  { key: "qts", test: (n) => /^QTS (REALTY|DATA|INVESTMENT)/.test(n), name: "QTS Data Centers", type: "organization", sectors: ["tech_ai"] },
  { key: "aligned", test: (n) => /^ALIGNED (DATA CENTERS|ENERGY)/.test(n), name: "Aligned Data Centers", type: "organization", sectors: ["tech_ai"] },
  { key: "cyrusone", test: (n) => /^CYRUSONE|^CYRUS ONE/.test(n), name: "CyrusOne", type: "organization", sectors: ["tech_ai"] },
  { key: "edgeconnex", test: (n) => /^EDGECONNEX|^EDGE CONNEX/.test(n), name: "EdgeConneX", type: "organization", sectors: ["tech_ai"] },
  { key: "stack", test: (n) => /^STACK INFRASTRUCTURE/.test(n), name: "STACK Infrastructure", type: "organization", sectors: ["tech_ai"] },
  { key: "coresite", test: (n) => /^CORESITE/.test(n), name: "CoreSite", type: "organization", sectors: ["tech_ai"] },
  { key: "iron_mountain", test: (n) => /^IRON MOUNTAIN DATA CENTERS/.test(n), name: "Iron Mountain Data Centers", type: "organization", sectors: ["tech_ai"] },
  { key: "stream", test: (n) => /^STREAM DATA CENTERS/.test(n), name: "Stream Data Centers", type: "organization", sectors: ["tech_ai"] },
  { key: "dcc", test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  // Counterweight class: local committees formed to oppose a data center.
  { key: "local_opposition", test: (n) => /\bNO DATA CENTERS?\b|\bSTOP (THE )?DATA CENTER|\bAGAINST (THE )?DATA CENTER/.test(n), name: null, type: "pac", sectors: [], counterweight: true },
];
