// scripts/ingest/mn-cfb-payers.js
//
// The Minnesota payer set for mn-cfb-contributions.js. Minnesota bars
// corporations from giving to candidates and parties (Minn. Stat. 211B.15), so
// the utilities give through registered PACs, matched first by the
// contributor's Campaign Finance Board registration number (`regs`) and then
// by name (`test`, on the upper-cased, punctuation-stripped contributor name or
// employer). Names as filed were checked against the CFB itemized
// contributions file on 2026-10-21: Meta, Google, Microsoft, Amazon, Apple,
// Tract, Cloverleaf, STACK, Aligned, QTS, Digital Realty, Edged and the Data
// Center Coalition have no contributor rows since 2023 (Amazon's few rows are
// under $600 in all); their employees appear by employer. Sources for who
// belongs here: docs/reports/data-center-study/dc7-mn-notes.md.

module.exports = [
  // Utilities serving the data center loads.
  { key: "xcel", regs: ["40877"], test: (n) => /^XCEL ENERGY\b|^NORTHERN STATES POWER/.test(n),
    name: "Xcel Energy Employees PAC (Minnesota)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Xcel Energy Employees PAC, Minnesota Campaign Finance Board registration 40877.",
    org: { key: "xcel_corp", name: "Xcel Energy", type: "organization", sectors: ["utilities"] } },
  { key: "allete", regs: ["40789"], test: (n) => /^ALLETE\b|^MINNESOTA POWER\b|^MINN POWER\b/.test(n),
    name: "ALLETE-MN PAC (Minnesota Power)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "ALLETE-MN PAC, formerly Minn Power PAC; Minnesota Campaign Finance Board registration 40789.",
    org: { key: "allete_corp", name: "ALLETE (Minnesota Power)", type: "organization", sectors: ["utilities"] } },
  { key: "great_river", regs: ["40825"], test: (n) => /^GREAT RIVER ENERGY\b/.test(n),
    name: "Great River Energy Action Team - Minnesota (GREAT-Minnesota)", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Great River Energy's PAC, Minnesota Campaign Finance Board registration 40825.",
    org: { key: "great_river_corp", name: "Great River Energy", type: "organization", sectors: ["utilities"] } },
  { key: "otter_tail", regs: ["40894"], test: (n) => /^OTTER ?TAIL (POWER|CORP)/.test(n),
    name: "Ottertail Power PAC", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Otter Tail Power's PAC (filed as Ottertail Power PAC), Minnesota Campaign Finance Board registration 40894.",
    org: { key: "otter_tail_corp", name: "Otter Tail Power", type: "organization", sectors: ["utilities"] } },
  // Hyperscalers and data center developers: no contributor rows in Minnesota;
  // kept so their employees are matched by employer for the politician set.
  { key: "meta", regs: [], test: (n) => /^META PLATFORMS|^FACEBOOK( INC| LLC|$)|^META( INC)?$/.test(n), name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], entity_id: "304caed0-3d1a-41b1-a0d1-902fcd2b6cad", pac_only: true,
    org: { key: "meta_corp", name: "Meta Platforms", type: "organization", sectors: ["tech_ai"], entity_id: "91d10a12-217a-4d57-a09a-841c02ab7999" } },
  { key: "google", regs: [], test: (n) => /^GOOGLE( LLC| INC| CLIENT SERVICES)?$|^ALPHABET( INC)?$/.test(n), name: "Google (Minnesota filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "microsoft", regs: [], test: (n) => /^MICROSOFT( CORP| CORPORATION)?$/.test(n), name: "Microsoft (Minnesota filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "amazon", regs: [], test: (n) => /^AMAZON( COM)?( SERVICES| WEB SERVICES| INC| LLC|$)/.test(n) && !/MARKETPLACE|MKTPLACE|PAYMENTS|REFUND/.test(n), name: "Amazon (Minnesota filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "tract", regs: [], test: (n) => /^TRACT( CAPITAL| DEVELOPMENT)?( LLC| INC)?$/.test(n), name: "Tract (Minnesota filings)", type: "organization", sectors: ["tech_ai"] },
  { key: "dcc", regs: [], test: (n) => /DATA CENTER COALITION/.test(n), name: "DATA CENTER COALITION", type: "organization", sectors: ["tech_ai"], entity_id: "5805802c-6ade-4964-b40a-1bce7c8b86b5" },
  // Counterweight class: local committees formed to oppose a data center.
  { key: "local_opposition", regs: [], test: (n) => /\bNO DATA CENTERS?\b|\bSTOP (THE )?DATA CENTER|\bAGAINST (THE )?DATA CENTER/.test(n), name: null, type: "pac", sectors: [], counterweight: true },
];
