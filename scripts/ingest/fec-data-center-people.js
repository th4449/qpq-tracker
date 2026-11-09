#!/usr/bin/env node
// scripts/ingest/fec-data-center-people.js
//
// The other federal vehicles tied to the data center study's payer families
// (PLAN.md section 15.3, item 16 (b) to (d)), from the FEC's individual
// contribution files saved by hand under data/fec-bulk/ after approval:
//
//   indiv24.zip, indiv26.zip   every itemized contribution from a person or
//                              an organization to a federal committee
//
// Four vehicles come out, each its own figure, no kind added to another:
//
//   employees      people who reported a payer family as their employer,
//                  giving to federal candidates, parties and PACs
//                  (direct giving), less what they gave to the family's own
//                  PAC, which fec-data-center-pacs.js already counts once
//                  the PAC gives it on
//   owners         a short named list of founders, controlling shareholders
//                  and chief executives, matched on name and checked against
//                  the employer or occupation the filing reports, giving to
//                  candidates, parties and PACs
//   super_pacs     the same people's, and the companies' own (ENTITY_TP ORG),
//                  gifts to independent-expenditure-only committees and
//                  hybrid PACs: a different kind of money, shown beside
//   company_other  the companies' own gifts to other federal committees
//                  (party building funds, host committees), also beside
//
// Conduit receipts (ActBlue, WinRed) are left out so a gift is counted
// once, at the committee that received it; memo lines are left out; refunds
// (negative amounts) are kept so totals are net.
//
//   node scripts/ingest/fec-data-center-people.js --dry-run    # counts only
//   node scripts/ingest/fec-data-center-people.js              # writes data/data-centers/federal-people-giving.json

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawn } = require("child_process");
const { FAMILIES, CM_HEADER, parseRows, isoDate } = require("./fec-data-center-pacs");

const ROOT = path.resolve(__dirname, "..", "..");
const BULK = path.join(ROOT, "data/fec-bulk");
const OUT = path.join(ROOT, "data/data-centers/federal-people-giving.json");
const PACS = path.join(ROOT, "data/data-centers/federal-pac-giving.json");
const CYCLES = [2024, 2026];
const SINCE = "2023-01-01";

const INDIV_HEADER = "CMTE_ID,AMNDT_IND,RPT_TP,TRANSACTION_PGI,IMAGE_NUM,TRANSACTION_TP,ENTITY_TP,NAME,CITY,STATE,ZIP_CODE,EMPLOYER,OCCUPATION,TRANSACTION_DT,TRANSACTION_AMT,OTHER_ID,TRAN_ID,FILE_NUM,MEMO_CD,MEMO_TEXT,SUB_ID".split(",");

// Conduits: the gift is counted where it lands, not here.
const CONDUITS = new Set(["C00401224", "C00694323"]);

// Employer strings as donors write them. Where the connected-organization
// rule would miss or over-match an employer string, a tighter pattern.
const EMPLOYER_OVERRIDES = {
  Meta: /^meta(\s*platforms)?\b|facebook|instagram|whatsapp/i,
  Oracle: /^oracle\b/i,
  Switch: /^switch(,?\s*(inc|ltd))?\.?$/i,
  PPL: /^ppl\b/i,
  "APS / Pinnacle West": /pinnacle west|arizona public service/i,
  "Salt River Project": /salt river project/i,
  // "PECO" alone pulled in PECO Foods, a poultry company, on the first run;
  // "Constellation" alone pulled in Constellation Brands, Constellation Bio
  // and the Constellations Group. Both now need the energy company's words.
  "Exelon (ComEd, PECO)": /exelon|comed|commonwealth edison|peco energy|peco,? an exelon|\bbge\b|baltimore gas|pepco|delmarva|atlantic city electric/i,
  "Constellation Energy": /^constellation\s+(energy|nuclear|newenergy)/i,
  Microsoft: /^microsoft(?!\s*alumni)/i,
  "Southern Company / Georgia Power": /southern company|southern co\b|georgia power|alabama power|mississippi power|southern nuclear|southern power/i,
  Sempra: /sempra|sdg&e|san diego gas|socalgas|southern california gas/i,
  "Edison International": /edison international|southern california edison|\bsce\b/i,
  Vistra: /vistra|\btxu\b|luminant/i,
  "WEC Energy Group": /wec energy|we energies|wisconsin electric|wisconsin public service/i,
  Tesla: /^tesla\b/i,
  Dominion: /dominion energy|dominion power|virginia power|virginia electric/i,
};
const employerRules = FAMILIES.map(([family, re]) => [family, EMPLOYER_OVERRIDES[family] ?? EMPLOYER_OVERRIDES[family.split(" ")[0]] ?? re]);

// Owners and chief executives whose employer field may not name the company.
// Name as the FEC writes it (LAST, FIRST ...), with the employer or
// occupation words that confirm the person. Each match is listed in the
// output for a reviewer's eye.
const OWNERS = [
  { family: "Amazon", role: "founder and executive chair", name: /^BEZOS,\s*JEFF/i, confirm: /amazon|bezos|blue origin/i },
  { family: "Amazon", role: "chief executive", name: /^JASSY,\s*ANDR/i, confirm: /amazon/i },
  // "Self-employed" confirms no one but Musk, who files that way: a
  // self-employed dentist named Lawrence D. Page matched the Google
  // co-founder on the first run (2026-11-09).
  { family: "Google", role: "co-founder", name: /^BRIN,\s*SERGEY/i, confirm: /google|alphabet|bayshore/i },
  { family: "Google", role: "co-founder", name: /^PAGE,\s*(LAWRENCE|LARRY)/i, confirm: /google|alphabet/i },
  { family: "Google", role: "chief executive", name: /^PICHAI,\s*SUNDAR/i, confirm: /google|alphabet/i },
  { family: "Meta", role: "founder and chief executive", name: /^ZUCKERBERG,\s*MARK/i, confirm: /meta|facebook|chan zuckerberg/i },
  { family: "Microsoft", role: "chief executive", name: /^NADELLA,\s*SATYA/i, confirm: /microsoft/i },
  { family: "Microsoft", role: "co-founder", name: /^GATES,\s*(WILLIAM|BILL)/i, confirm: /microsoft|gates|cascade/i },
  { family: "Microsoft", role: "former chief executive and largest individual shareholder", name: /^BALLMER,\s*STEVE/i, confirm: /ballmer|clippers|microsoft/i },
  { family: "Oracle", role: "founder and chair", name: /^ELLISON,\s*(LAWRENCE|LARRY)/i, confirm: /oracle|ellison/i },
  { family: "Oracle", role: "chief executive", name: /^CATZ,\s*SAFRA/i, confirm: /oracle/i },
  { family: "Tesla", role: "chief executive and largest shareholder", name: /^MUSK,\s*ELON/i, confirm: /tesla|spacex|space exploration|x corp|xai|self|twitter/i },
];

function familyOfEmployer(employer) {
  const e = (employer ?? "").trim();
  if (!e) return null;
  const hit = employerRules.find(([, re]) => re.test(e));
  return hit ? hit[0] : null;
}
function familyOfOrgName(name) {
  const n = (name ?? "").trim();
  if (!n) return null;
  const hit = employerRules.find(([, re]) => re.test(n));
  return hit ? hit[0] : null;
}
function ownerOf(name, employer, occupation) {
  const n = (name ?? "").trim();
  return OWNERS.find((o) => o.name.test(n) && (o.confirm.test(employer ?? "") || o.confirm.test(occupation ?? ""))) ?? null;
}

// Which kind of committee received the gift, from the committee master:
// a candidate's (H, S, P), a party's (X, Y), a super PAC or hybrid (O, V,
// W), or another PAC (Q, N and the rest).
function recipientKind(cmte) {
  if (!cmte) return "unknown";
  if ("HSP".includes(cmte.CMTE_TP)) return "candidate";
  if ("XY".includes(cmte.CMTE_TP)) return "party";
  if ("OVW".includes(cmte.CMTE_TP)) return "super_pac";
  return "pac";
}

function newTally() { return { amount: 0, rows: 0, recipients: new Set(), donors: new Set(), by_recipient_kind: { candidate: 0, party: 0, pac: 0, super_pac: 0, unknown: 0 }, by_recipient: new Map(), by_employer: new Map() }; }
function add(t, row, amount) {
  t.amount += amount; t.rows += 1; t.recipients.add(row.CMTE_ID); t.donors.add(`${row.NAME}|${row.ZIP_CODE?.slice(0, 5)}`);
  // For the reviewer's eye: where the money went, and the employer strings
  // the rules matched, so a mis-sorted recipient or a look-alike employer
  // shows up in the output.
  t.by_recipient.set(row.CMTE_ID, (t.by_recipient.get(row.CMTE_ID) ?? 0) + amount);
  const emp = (row.EMPLOYER ?? "").trim().toUpperCase();
  if (emp) t.by_employer.set(emp, (t.by_employer.get(emp) ?? 0) + amount);
}
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);

// One row of the individual file against the rules. Returns null when it
// is not counted, else {vehicle, family, kind, owner?}.
function classify(row, committees, familyPacIds, since = SINCE) {
  if (row.MEMO_CD === "X") return null;
  // "* Earmarked contribution: see below" is the receiving committee's
  // own line for a gift that came through a conduit; the memo line below
  // it names the conduit and is left out by MEMO_CD. The conduits' own
  // receipts (ActBlue, WinRed) are left out by id. A pass over 2026-11-09
  // that dropped "see below" lines removed $22M of real receipts and was
  // reverted.
  const date = isoDate(row.TRANSACTION_DT);
  if (!date || date < since) return null;
  if (CONDUITS.has(row.CMTE_ID)) return null;
  const cmte = committees.get(row.CMTE_ID);
  const kind = recipientKind(cmte);
  if (row.ENTITY_TP === "ORG" || row.ENTITY_TP === "COM" || row.ENTITY_TP === "PAC") {
    // The company itself (or an affiliate), not a person.
    const family = row.ENTITY_TP === "ORG" ? familyOfOrgName(row.NAME) : null;
    if (!family) return null;
    return { vehicle: kind === "super_pac" ? "super_pacs" : "company_other", family, kind, who: "company" };
  }
  if (row.ENTITY_TP !== "IND") return null;
  const owner = ownerOf(row.NAME, row.EMPLOYER, row.OCCUPATION);
  const family = owner?.family ?? familyOfEmployer(row.EMPLOYER);
  if (!family) return null;
  if (familyPacIds.has(row.CMTE_ID)) return null; // to the company's own PAC: counted when the PAC gives it on
  if (kind === "super_pac") return { vehicle: "super_pacs", family, kind, who: owner ? "owner" : "employee", owner };
  return { vehicle: owner ? "owners" : "employees", family, kind, who: owner ? "owner" : "employee", owner };
}

function summarize(tallies, ownerRows, committees = new Map()) {
  const out = {};
  const nameOf = (id) => { const c = committees.get(id); return c ? `${c.CMTE_NM} [${c.CMTE_TP}/${c.CMTE_DSGN}]` : id; };
  for (const [vehicle, byFamily] of Object.entries(tallies)) {
    const families = Object.entries(byFamily).map(([family, t]) => ({
      family, amount: Math.round(t.amount), rows: t.rows, recipients: t.recipients.size, donors: t.donors.size,
      by_recipient_kind: Object.fromEntries(Object.entries(t.by_recipient_kind).map(([k, v]) => [k, Math.round(v)])),
      top_recipients: top(t.by_recipient, 8).map(([id, v]) => [id, nameOf(id), v]),
      top_employers: top(t.by_employer, 6),
    })).sort((a, b) => b.amount - a.amount);
    const allRecipients = new Map();
    for (const t of Object.values(byFamily)) for (const [id, v] of t.by_recipient) allRecipients.set(id, (allRecipients.get(id) ?? 0) + v);
    out[vehicle] = {
      amount: families.reduce((n, f) => n + f.amount, 0),
      rows: families.reduce((n, f) => n + f.rows, 0),
      families,
      by_recipient_kind: ["candidate", "party", "pac", "super_pac", "unknown"].reduce((o, k) => ({ ...o, [k]: families.reduce((n, f) => n + f.by_recipient_kind[k], 0) }), {}),
      top_recipients: top(allRecipients, 40).map(([id, v]) => [id, nameOf(id), v]),
    };
  }
  out.owner_rows = ownerRows.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

// Streams one member of a bulk zip line by line. The individual files hold
// itcont.txt and, beside it, the same rows split by date under by_date/, so
// the caller names the member it wants or every row would be read twice.
function streamZip(name, onLine, inner = null) {
  const file = path.join(BULK, name);
  if (!fs.existsSync(file)) throw new Error(`${file} is missing: save it by hand from https://www.fec.gov/data/browse-data/?tab=bulk-data`);
  return new Promise((resolve, reject) => {
    const child = spawn("unzip", inner ? ["-p", file, inner] : ["-p", file]);
    const rl = readline.createInterface({ input: child.stdout.setEncoding("latin1"), crlfDelay: Infinity });
    let n = 0;
    rl.on("line", (line) => { n++; onLine(line); });
    rl.on("close", () => resolve(n));
    child.on("error", reject);
    child.stderr.on("data", (d) => process.stderr.write(d));
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const pacs = JSON.parse(fs.readFileSync(PACS, "utf8"));
  const familyPacIds = new Set(pacs.families.flatMap((f) => f.committees.map((c) => c.id)));
  const committees = new Map();
  for (const cy of CYCLES) {
    const text = require("child_process").execFileSync("unzip", ["-p", path.join(BULK, `cm${String(cy).slice(2)}.zip`)], { maxBuffer: 1 << 28 }).toString("latin1");
    for (const r of parseRows(text, CM_HEADER)) committees.set(r.CMTE_ID, r);
  }
  const tallies = { employees: {}, owners: {}, super_pacs: {}, company_other: {} };
  const ownerRows = [];
  const files = {};
  let lines = 0;
  for (const cy of CYCLES) {
    const name = `indiv${String(cy).slice(2)}.zip`;
    const stat = fs.statSync(path.join(BULK, name));
    files[name] = { bytes: stat.size, saved: stat.mtime.toISOString().slice(0, 10) };
    const n = await streamZip(name, (line) => {
      const cells = line.split("|");
      if (cells.length < INDIV_HEADER.length) return;
      const row = {};
      INDIV_HEADER.forEach((h, i) => { row[h] = cells[i]; });
      const c = classify(row, committees, familyPacIds);
      if (!c) return;
      const amount = Number(row.TRANSACTION_AMT || 0);
      if (!amount) return;
      const t = (tallies[c.vehicle][c.family] ??= newTally());
      add(t, row, amount);
      t.by_recipient_kind[c.kind] += amount;
      if (c.owner) ownerRows.push({ family: c.family, role: c.owner.role, name: row.NAME, employer: row.EMPLOYER, occupation: row.OCCUPATION, date: isoDate(row.TRANSACTION_DT), amount, recipient: committees.get(row.CMTE_ID)?.CMTE_NM ?? row.CMTE_ID, recipient_id: row.CMTE_ID, recipient_kind: c.kind, vehicle: c.vehicle, cycle: cy });
    }, "itcont.txt");
    lines += n;
    console.error(`${name}: ${n} lines read`);
  }
  const summary = summarize(tallies, ownerRows, committees);
  const out = {
    generated_at: new Date().toISOString(), since: SINCE, cycles: CYCLES, lines_read: lines,
    source: { url: "https://www.fec.gov/data/browse-data/?tab=bulk-data", files, method: "itemized individual and organization contributions (indiv files) dated on or after 2023-01-01; memo lines and conduit receipts (ActBlue, WinRed) left out; refunds kept; employees by the employer the donor reported, matched to a payer family; owners by a named list confirmed against employer or occupation; gifts to the family's own PAC left out because the PAC's own giving is counted; recipient kind from the committee master" },
    ...summary,
  };
  if (dryRun) { console.log(JSON.stringify({ lines, vehicles: Object.fromEntries(Object.entries(summary).filter(([k]) => k !== "owner_rows").map(([k, v]) => [k, { amount: v.amount, rows: v.rows }])), owner_rows: ownerRows.length }, null, 2)); console.log("dry run: nothing written"); return; }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ out: path.relative(ROOT, OUT), lines, vehicles: Object.fromEntries(Object.entries(summary).filter(([k]) => k !== "owner_rows").map(([k, v]) => [k, { amount: v.amount, rows: v.rows, by_recipient_kind: v.by_recipient_kind }])), owner_rows: ownerRows.length }, null, 2));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { INDIV_HEADER, OWNERS, CONDUITS, classify, familyOfEmployer, familyOfOrgName, ownerOf, recipientKind, summarize, newTally, add, streamZip };
