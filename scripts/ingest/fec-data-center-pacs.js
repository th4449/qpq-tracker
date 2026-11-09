#!/usr/bin/env node
// scripts/ingest/fec-data-center-pacs.js
//
// The federal side of the data center study's front page (PLAN.md section
// 15.3): what the study's payer families' federal PACs gave to federal
// candidates and committees, 2023 to the latest filing, from the FEC's own
// bulk files, saved by hand under data/fec-bulk/ after approval:
//
//   cm24.zip, cm26.zip        committee master: each PAC's connected organization
//   webk24.zip, webk26.zip    PAC summary: line 23, contributions to other
//                             federal committees (candidates, parties, PACs)
//   pas224.zip, pas226.zip    itemized contributions from committees to
//                             candidates: a candidates-only figure and the
//                             count of candidates reached
//
// Federal law bars a company treasury from giving to a candidate, so every
// dollar here is employee-PAC money. The state figure the page sets beside
// it is mostly treasury money. Nothing here is added to anything else.
//
//   node scripts/ingest/fec-data-center-pacs.js --dry-run   # list the matched PACs
//   node scripts/ingest/fec-data-center-pacs.js             # write data/data-centers/federal-pac-giving.json

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const BULK = path.join(ROOT, "data/fec-bulk");
const OUT = path.join(ROOT, "data/data-centers/federal-pac-giving.json");
const CYCLES = [2024, 2026];
const SINCE = "2023-01-01";

const CM_HEADER = "CMTE_ID,CMTE_NM,TRES_NM,CMTE_ST1,CMTE_ST2,CMTE_CITY,CMTE_ST,CMTE_ZIP,CMTE_DSGN,CMTE_TP,CMTE_PTY_AFFILIATION,CMTE_FILING_FREQ,ORG_TP,CONNECTED_ORG_NM,CAND_ID".split(",");
// 27 fields, as the file is laid out (checked against the Microsoft PAC's
// 2024 row on 2026-11-09: field 23 is 1,665,500, the FEC's line 23 figure).
const WEBK_HEADER = "CMTE_ID,CMTE_NM,CMTE_TP,CMTE_DSGN,CMTE_FILING_FREQ,TTL_RECEIPTS,TRANS_FROM_AFF,INDV_CONTRIB,OTHER_POL_CMTE_CONTRIB,CAND_CONTRIB,CAND_LOANS,TTL_LOANS_RECEIVED,TTL_DISB,TRANF_TO_AFF,INDV_REFUNDS,OTHER_POL_CMTE_REFUNDS,CAND_LOAN_REPAY,LOAN_REPAY,COH_BOP,COH_COP,DEBTS_OWED_BY,NONFED_TRANS_RECEIVED,CONTRIB_TO_OTHER_CMTE,IND_EXP,PTY_COORD_EXP,NONFED_SHARE_EXP,CVG_END_DT".split(",");
const PAS2_HEADER = "CMTE_ID,AMNDT_IND,RPT_TP,TRANSACTION_PGI,IMAGE_NUM,TRANSACTION_TP,ENTITY_TP,NAME,CITY,STATE,ZIP_CODE,EMPLOYER,OCCUPATION,TRANSACTION_DT,TRANSACTION_AMT,OTHER_ID,CAND_ID,TRAN_ID,FILE_NUM,MEMO_CD,MEMO_TEXT,SUB_ID".split(",");

// The study's payer families (data_center_payer_family in the database) and
// the connected-organization or committee names their federal PACs file
// under. A family with no federal PAC matches nothing and shows as such.
// Committee types Q and N are PACs; O is a super PAC and is never counted.
// Berkshire Hathaway Energy's PAC is the parent of MidAmerican and
// PacifiCorp; it is counted once, under MidAmerican Energy.
const FAMILIES = [
  ["Dominion Energy", /dominion energy/i],
  ["PG&E", /pg&e|pacific gas/i],
  ["Google", /google|alphabet/i],
  ["Meta", /meta platforms|facebook/i],
  ["Edison International", /edison international|southern california edison/i],
  ["Sempra", /sempra/i],
  ["Amazon", /amazon/i],
  ["Ameren", /ameren/i],
  ["Southern Company / Georgia Power", /southern company|southern co\b|georgia power|alabama power|mississippi power|southern nuclear/i],
  ["Energy Transfer", /energy transfer/i],
  ["CenterPoint Energy", /centerpoint/i],
  ["Oncor", /\boncor\b/i],
  ["Vistra", /vistra/i],
  ["APS / Pinnacle West", /pinnacle west|arizona public service/i],
  ["DTE Energy", /dte energy/i],
  ["Duke Energy", /duke energy/i],
  ["Exelon (ComEd, PECO)", /exelon|commonwealth edison|\bpeco\b/i],
  ["CMS / Consumers Energy", /cms energy|consumers energy/i],
  ["NRG Energy", /nrg energy/i],
  ["Entergy", /entergy/i],
  ["Portland General Electric", /portland general/i],
  ["AEP", /american electric power/i],
  ["Cozen O'Connor", /cozen/i],
  ["Constellation Energy", /constellation energy/i],
  ["Black Mountain Power", /black mountain power/i],
  ["Cleco", /cleco/i],
  ["Troutman Pepper Locke", /troutman/i],
  ["PacifiCorp", /pacificorp|pacific power|rocky mountain power/i],
  ["Data Center Coalition", /data center coalition/i],
  ["NiSource / NIPSCO", /nisource|northern indiana public service/i],
  // SRP's employee PAC files under the Salt River Valley Water Users'
  // Association, the project's agricultural arm.
  ["Salt River Project", /salt river project|salt river valley water users/i],
  ["El Paso Electric", /el paso electric/i],
  ["WEC Energy Group", /wec energy|wisconsin energy|wisconsin electric/i],
  ["CloudHQ", /cloud ?hq/i],
  ["Alliant Energy", /alliant energy/i],
  ["Switch", /^switch,? (inc|ltd)/i],
  ["Microsoft", /microsoft/i],
  ["ITC Holdings", /itc holdings/i],
  ["PPL", /\bppl\b/i],
  ["MidAmerican Energy", /midamerican|berkshire hathaway energy/i],
  ["Gas South", /gas south/i],
  ["Georgia Utility Contractors Association", /georgia utility contractors/i],
  ["Oracle", /oracle/i],
  ["Xcel Energy", /xcel energy/i],
  ["Vantage Data Centers", /vantage data/i],
  ["Crow Holdings", /crow holdings/i],
  ["Great River Energy", /great river energy/i],
  ["ALLETE (Minnesota Power)", /allete|minnesota power/i],
  ["Skybox Datacenters", /skybox/i],
  ["Umatilla Electric Cooperative", /umatilla electric/i],
  ["Bernhard Capital Partners", /bernhard capital/i],
  ["Regulators Roundtable PAC", /regulators roundtable/i],
  ["3E, LLC", /^3e,? llc/i],
  ["Otter Tail Power", /otter tail/i],
  ["Lifeline Data Centers", /lifeline data/i],
  ["Burns & McDonnell", /burns (&|and) mcdonnell/i],
  ["Kiewit", /kiewit/i],
  ["Digital Realty", /digital realty/i],
  ["QTS Data Centers", /\bqts\b/i],
  ["Tesla", /^tesla/i],
  ["Walbridge", /walbridge/i],
];

// Committees the name rules catch but that are not the family's PAC, by id,
// as the dry run of 2026-11-09 showed them: Acme Brick's PAC names
// Berkshire Hathaway Energy as its connected organization but is a brick
// company's; Concordia and Concorde Career Colleges matched "Oncor" before
// the rule took word boundaries.
const EXCLUDE = new Set(["C00424010", "C00450866", "C00497545"]);

const PAC_TYPES = new Set(["Q", "N"]);
const CONTRIBUTION_TYPES = new Set(["24K", "24Z"]);

function parseRows(text, header) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const cells = line.split("|");
    if (cells.length < header.length) continue;
    const row = {};
    header.forEach((h, i) => { row[h] = cells[i]; });
    out.push(row);
  }
  return out;
}

// MMDDYYYY (itemized files) or MM/DD/YYYY (summary files) to YYYY-MM-DD;
// null when blank or malformed.
function isoDate(d) {
  const m = /^(\d{2})\/?(\d{2})\/?(\d{4})$/.exec((d ?? "").trim());
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
}

// Each family's PACs in the committee master: connected organization or
// committee name matches, type Q or N, not excluded. One row per committee.
function matchCommittees(cmRows, families = FAMILIES, exclude = EXCLUDE) {
  const byId = new Map();
  for (const r of cmRows) {
    if (!PAC_TYPES.has(r.CMTE_TP) || exclude.has(r.CMTE_ID)) continue;
    const hay = `${r.CONNECTED_ORG_NM ?? ""} || ${r.CMTE_NM ?? ""}`;
    const hit = families.find(([, re]) => re.test(r.CONNECTED_ORG_NM ?? "") || re.test(r.CMTE_NM ?? ""));
    if (!hit) continue;
    if (!byId.has(r.CMTE_ID)) byId.set(r.CMTE_ID, { id: r.CMTE_ID, name: r.CMTE_NM, connected_org: r.CONNECTED_ORG_NM || null, type: r.CMTE_TP, designation: r.CMTE_DSGN, org_type: r.ORG_TP || null, family: hit[0], matched: hay });
  }
  return [...byId.values()];
}

// Line 23 per committee per cycle, with the coverage end date.
function line23(webkByCycle, committees) {
  const ids = new Set(committees.map((c) => c.id));
  const out = new Map();
  for (const [cycle, rows] of Object.entries(webkByCycle)) {
    for (const r of rows) {
      if (!ids.has(r.CMTE_ID)) continue;
      const cur = out.get(r.CMTE_ID) ?? {};
      cur[cycle] = { contributions_to_committees: Number(r.CONTRIB_TO_OTHER_CMTE || 0), coverage_end: isoDate(r.CVG_END_DT) };
      out.set(r.CMTE_ID, cur);
    }
  }
  return out;
}

// Itemized contributions to candidates (24K cash, 24Z in kind) dated on or
// after `since`, memo lines left out, per committee: amount, candidates, by
// office (H, S, P from the candidate id).
function candidateGiving(pas2Rows, committees, since = SINCE) {
  const ids = new Set(committees.map((c) => c.id));
  const out = new Map();
  for (const r of pas2Rows) {
    if (!ids.has(r.CMTE_ID) || !CONTRIBUTION_TYPES.has(r.TRANSACTION_TP) || r.MEMO_CD === "X") continue;
    const date = isoDate(r.TRANSACTION_DT);
    if (!date || date < since) continue;
    const amount = Number(r.TRANSACTION_AMT || 0);
    if (!amount) continue;
    const cur = out.get(r.CMTE_ID) ?? { amount: 0, rows: 0, candidates: new Set(), by_office: { H: 0, S: 0, P: 0 }, first: date, last: date };
    cur.amount += amount;
    cur.rows += 1;
    if (r.CAND_ID) { cur.candidates.add(r.CAND_ID); const o = r.CAND_ID[0]; if (o in cur.by_office) cur.by_office[o] += amount; }
    if (date < cur.first) cur.first = date;
    if (date > cur.last) cur.last = date;
    out.set(r.CMTE_ID, cur);
  }
  return out;
}

function summarize(committees, line23ByCmte, givingByCmte) {
  const families = new Map();
  const allCandidates = new Set();
  for (const c of committees) {
    const l23 = line23ByCmte.get(c.id) ?? {};
    const g = givingByCmte.get(c.id);
    const row = {
      id: c.id, name: c.name, connected_org: c.connected_org, type: c.type, designation: c.designation,
      contributions_to_committees: Object.fromEntries(CYCLES.map((cy) => [cy, l23[cy]?.contributions_to_committees ?? 0])),
      coverage_end: Object.fromEntries(CYCLES.map((cy) => [cy, l23[cy]?.coverage_end ?? null])),
      to_candidates: g ? Math.round(g.amount) : 0, candidate_rows: g?.rows ?? 0, candidates: g?.candidates.size ?? 0,
      by_office: g ? g.by_office : { H: 0, S: 0, P: 0 }, first: g?.first ?? null, last: g?.last ?? null,
    };
    row.contributions_to_committees.all = CYCLES.reduce((n, cy) => n + row.contributions_to_committees[cy], 0);
    if (g) for (const id of g.candidates) allCandidates.add(id);
    const fam = families.get(c.family) ?? { family: c.family, committees: [], contributions_to_committees: 0, to_candidates: 0 };
    fam.committees.push(row);
    fam.contributions_to_committees += row.contributions_to_committees.all;
    fam.to_candidates += row.to_candidates;
    families.set(c.family, fam);
  }
  const rows = [...families.values()].sort((a, b) => b.contributions_to_committees - a.contributions_to_committees);
  const totals = {
    families_with_a_pac: rows.length,
    committees: committees.length,
    contributions_to_committees: Object.fromEntries(CYCLES.map((cy) => [cy, rows.reduce((n, f) => n + f.committees.reduce((m, c) => m + c.contributions_to_committees[cy], 0), 0)])),
    to_candidates: rows.reduce((n, f) => n + f.to_candidates, 0),
    candidates: allCandidates.size,
    by_office: ["H", "S", "P"].reduce((o, k) => ({ ...o, [k]: rows.reduce((n, f) => n + f.committees.reduce((m, c) => m + c.by_office[k], 0), 0) }), {}),
  };
  totals.contributions_to_committees.all = CYCLES.reduce((n, cy) => n + totals.contributions_to_committees[cy], 0);
  return { families: rows, totals };
}

function readZip(name) {
  const file = path.join(BULK, name);
  if (!fs.existsSync(file)) throw new Error(`${file} is missing: save it by hand from https://www.fec.gov/data/browse-data/?tab=bulk-data`);
  const text = execFileSync("unzip", ["-p", file], { maxBuffer: 1 << 30 }).toString("latin1");
  return { text, size: fs.statSync(file).size, mtime: fs.statSync(file).mtime.toISOString().slice(0, 10) };
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const files = {};
  const cm = [];
  const webk = {};
  const pas2 = [];
  for (const cy of CYCLES) {
    const yy = String(cy).slice(2);
    for (const [kind, name] of [["cm", `cm${yy}.zip`], ["webk", `webk${yy}.zip`], ["pas2", `pas2${yy}.zip`]]) {
      const z = readZip(name);
      files[name] = { bytes: z.size, saved: z.mtime };
      // A loop, not a spread: the itemized file runs to a million rows.
      if (kind === "cm") for (const r of parseRows(z.text, CM_HEADER)) cm.push(r);
      else if (kind === "webk") webk[cy] = parseRows(z.text, WEBK_HEADER);
      else for (const r of parseRows(z.text, PAS2_HEADER)) pas2.push(r);
    }
  }
  const committees = matchCommittees(cm);
  if (dryRun) {
    for (const c of committees.sort((a, b) => a.family.localeCompare(b.family) || a.id.localeCompare(b.id))) console.log(`${c.family} | ${c.id} | ${c.name} | ${c.connected_org ?? "-"} | ${c.type}/${c.designation}/${c.org_type ?? "-"}`);
    const matchedFamilies = new Set(committees.map((c) => c.family));
    console.log("\nno PAC matched:", FAMILIES.map(([f]) => f).filter((f) => !matchedFamilies.has(f)).join("; "));
    console.log("dry run: nothing written");
    return;
  }
  const summary = summarize(committees, line23(webk, committees), candidateGiving(pas2, committees));
  const out = {
    generated_at: new Date().toISOString(),
    since: SINCE,
    cycles: CYCLES,
    source: { url: "https://www.fec.gov/data/browse-data/?tab=bulk-data", files, method: "committee master for each family's PAC by connected organization; PAC summary line 23 (contributions to other federal committees) per cycle; itemized committee-to-candidate contributions (24K, 24Z; memo lines left out) dated on or after 2023-01-01 for candidates" },
    ...summary,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ out: path.relative(ROOT, OUT), totals: out.totals, families: out.families.map((f) => `${f.family}: ${f.contributions_to_committees} to committees, ${f.to_candidates} to candidates (${f.committees.length} PAC${f.committees.length === 1 ? "" : "s"})`) }, null, 2));
}

if (require.main === module) main();

module.exports = { FAMILIES, EXCLUDE, CM_HEADER, WEBK_HEADER, PAS2_HEADER, parseRows, isoDate, matchCommittees, line23, candidateGiving, summarize };
