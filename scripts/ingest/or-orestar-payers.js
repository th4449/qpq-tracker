// scripts/ingest/or-orestar-payers.js
//
// The Oregon payer set for or-orestar-contributions.js. `test` runs on the
// upper-cased, punctuation-stripped contributor name (or employer); `search`
// lists the ORESTAR contributor-name searches that --fetch runs (the search
// matches anywhere in the name); `committees` lists the payer's own ORESTAR
// committees, whose expenditure side --fetch also pulls for the reconcile.
// Names as filed were checked against ORESTAR searches on 2026-10-20: Meta,
// Facebook, Apple, the Data Center Coalition, QTS, Digital Realty, Flexential,
// Aligned and NTT return no contributions since 2023; Berkshire Hathaway gives
// only as PacifiCorp. Sources for who belongs here:
// docs/reports/data-center-study/dc7-or-notes.md.

module.exports = [
  // Utilities serving the data center loads.
  { key: "pge", test: (n) => /^PORTLAND GENERAL ELECTRIC\b|^PGE\b/.test(n), search: ["Portland General"], committees: ["2480"],
    name: "Portland General Electric Employee Candidate Assistance Fund", type: "pac", sectors: ["utilities"], pac_only: true,
    description: "Portland General Electric's Oregon PAC, ORESTAR committee 2480 (Portland General Electric Employee Candidate Assistance Fund).",
    org: { key: "pge_corp", name: "Portland General Electric", type: "organization", sectors: ["utilities"] } },
  { key: "pacificorp", test: (n) => /^PACIFI ?C+ORP\b|^PACIFIC CORP\b|^PACIFIC POWER$|^PACIFIC POWER (PAC|ROCKY)/.test(n), search: ["PacifiCorp", "Pacific Power", "Pacific Corp", "PacificCorp"],
    name: "PacifiCorp (Pacific Power)", type: "organization", sectors: ["utilities"],
    description: "PacifiCorp, doing business in Oregon as Pacific Power; a Berkshire Hathaway Energy subsidiary. Gives in Oregon from its corporate treasury." },
  { key: "umatilla_electric", test: (n) => /^UMATILLA ELECTRIC/.test(n), search: ["Umatilla Electric"],
    name: "Umatilla Electric Cooperative", type: "organization", sectors: ["utilities"],
    description: "Electric cooperative serving Amazon's data centers in Umatilla and Morrow counties." },
  // Hyperscalers with Oregon campuses.
  { key: "amazon", test: (n) => /^AMAZON( COM)?( SERVICES| WEB SERVICES| INC| LLC|$)|AMAZON COM SERVICES|^ARISTOTLE INT.* AMAZON\b/.test(n) && !/MARKETPLACE|MKTPLACE|PAYMENTS|REFUND/.test(n), search: ["Amazon"],
    name: "Amazon (Oregon filings)", type: "organization", sectors: ["tech_ai"],
    description: "Amazon.com Services LLC and Amazon Web Services as named in Oregon filings, including gifts routed through Aristotle International \"FBO\" Amazon.com Services." },
  { key: "google", test: (n) => /^GOOGLE( CLIENT SERVICES)?( LLC| INC)?$/.test(n), search: ["Google"],
    name: "Google Client Services (Oregon filings)", type: "organization", sectors: ["tech_ai"],
    description: "Google Client Services LLC and Google LLC as named in Oregon filings." },
  { key: "microsoft", test: (n) => /^MICROSOFT( CORP| CORPORATION)?( STAKEHOLDERS?( VOLUNTARY)? PAC|$)/.test(n), search: ["Microsoft"],
    name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], entity_id: "a395e443-a84b-470c-95c6-15f61defcced", pac_only: true,
    org: { key: "microsoft_corp", name: "Microsoft", type: "organization", sectors: ["tech_ai"] } },
  // Counterweight class: local committees formed to oppose a data center.
  { key: "local_opposition", test: (n) => /\bNO DATA CENTERS?\b|\bSTOP (THE )?DATA CENTER|\bAGAINST (THE )?DATA CENTER/.test(n), search: [], name: null, type: "pac", sectors: [], counterweight: true },
];
