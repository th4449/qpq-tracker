// scripts/ingest/dc-map/state-chains.js
//
// The study's Virginia state chains for the money view (PLAN.md section 10):
// every substantive recorded vote on the Virginia data center bills the study
// tracks, each with its question, and the gifts from the payers the study
// names. It only reads production (select queries) and writes pending leads to
// local staging.
//
//   decisions  each bill, from the General Assembly's own files (LIS data files
//              on lis.blob.core.windows.net/lisfiles/<session>/: VOTE.CSV,
//              HISTORY.CSV, Members.csv, BILLS.CSV, saved under
//              data/dc-map/raw/lis/<session>/): every committee, subcommittee
//              and floor roll with a history line on the bill, each member's
//              position on it, and the governor's veto or signature from the
//              same history. Rolls that only move a bill along (reading
//              dispensed, passed by for the day, a chamber insisting or acceding
//              before a conference) are left out and counted in the log.
//   members    LIS member numbers to database records, by the va_lis key.
//   money      the payers' gifts to those legislators, and to the governors'
//              committees: Spirit of Virginia (Youngkin's PAC) and the
//              Spanberger Inaugural Committee 2026. The rows are VPAP's, as
//              loaded for the study; VPAP republishes the ELECT filings.
//
// The two utility commission orders carry no member votes and are left out.
//
//   node scripts/ingest/dc-map/state-chains.js [--dry-run]

const fs = require("fs");
const path = require("path");
const { csvParse, csvParseRows } = require("d3");
const { supabase } = require("../_lib");
const { queueSql, runSql } = require("./staging");
const { FLOOR_ROLL } = require("../va-ga-votes");

const LIS_DIR = path.resolve(__dirname, "..", "..", "..", "data/dc-map/raw/lis");
// Bills the study names that have no outcome row in the database. Each was
// laid on the table in subcommittee.
const EXTRA_BILLS = [
  { bill: "HB2578", session: "20251", status: "tabled" },
  { bill: "HB155", session: "20261", status: "tabled" },
];
const LIS_POSITION = { Y: "yes", N: "no", A: "abstain", X: "not_voting" };

// VOTE.CSV marks a full committee's chair X on its House subcommittee rolls. The
// General Assembly's vote page for each of these rolls lists no such non-voter,
// because the chair is not on the subcommittee's roll. Each page was read on
// 2026-11-03. The other X rows on these bills match their House pages. Senate
// committee pages print no not-voting line, so the file is the only record there.
const NOT_ON_ROLL = new Map([
  ["H0703V0005", "H0330"], // HB 338, Counties, Cities and Towns: Mundon King
  ["H07002V2510157", "H0330"], // HB 1601
  ["H07002V2512297", "H0330"], // SB 1449
  ["H14003V2512637", "H0173"], // SB 960, Labor and Commerce: Ward
  ["H14004V2512007", "H0173"], // HB 2578
  ["H02001V2613222", "H0227"], // HB 1393, Appropriations: Torian
]);
const POSITION = { yea: "yes", nay: "no", present: "abstain", not_voting: "not_voting" };

// Recorded votes that only move a bill along.
const PROCEDURAL = /reading dispensed|reading waived|passed by for the day|voice vote|insisted on|acceded to request|requested (?:second )?conference/i;

// Donor entity name in production → the payer as the map names it.
const PAYERS = {
  "Dominion Energy": "Dominion Energy",
  "Amazon.com Inc": "Amazon",
  "Alphabet/Google": "Google",
  "Data Center Coalition PAC": "Data Center Coalition",
  "Cloud HQ": "CloudHQ",
};

const GOVERNORS = {
  youngkin: { key: "Virginia:governor:youngkin", name: "Glenn Youngkin" },
  spanberger: { key: "Virginia:governor:spanberger", name: "Abigail Spanberger" },
};
// Spanberger took office on Jan. 17, 2026.
const governorOn = (date) => (date < "2026-01-17" ? GOVERNORS.youngkin : GOVERNORS.spanberger);

// "Kannan Srinivasan (Virginia legislator)" reads as the person's name.
const personName = (name) => name.replace(/\s+\(Virginia (?:candidate|legislator)\)$/, "");

// A governor's committees count as the governor's (PLAN.md section 3, "An
// official's committees").
const COMMITTEES = {
  "a1a17105-faa7-4f86-9f3b-91fa140125fa": { governor: "youngkin", basis: "Spirit of Virginia, Youngkin's PAC" },
  "ec739b62-b536-4c4c-a79d-ed2f47d4c8e6": { governor: "spanberger", basis: "the committee for Spanberger's inauguration" },
};

// What the two cost-allocation bills are: their titles name the pilot
// program first and the data center cost allocation in the second sentence.
const SUBJECT = {
  SB253: "data center cost allocation (Acts of Assembly, Chapter 1124)",
  HB1393: "data center cost allocation, House companion (Chapter 1123)",
};

const STATUS = {
  tabled: ["Tabled in subcommittee", "Would have applied to data centers across Virginia; left in committee."],
  enacted: ["Enacted", "Statewide law: applies to data centers across Virginia."],
  vetoed: ["Vetoed", "Would have applied to data centers across Virginia; did not become law."],
  failed: ["Failed", "Would have applied to data centers across Virginia; did not become law."],
  continued: ["Continued", "Not law. Held in a committee for the next session."],
};

async function all(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

function billOf(title) {
  return title.match(/^([HS]B\d+)/)?.[1] ?? title;
}

// "HB1601 (Virginia): Siting of data centers; site assessment; high energy use facility."
function subjectOf(title) {
  const bill = billOf(title);
  return SUBJECT[bill] ?? (title.split("): ")[1] ?? title).split(/\.\s/)[0].replace(/\.$/, "");
}

// "1/30/2025" or "2024-02-13T00:00:00" (the 2024 files) to "2025-01-30".
const usDate = (s) => {
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const [m, d, y] = s.split("/");
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
};

// VOTE.CSV rows by roll id. The 2024 file pads its ids with spaces.
const parseVotes = (text) => new Map(csvParseRows(text).filter((r) => r[0]).map((r) => [r[0].trim(), r.slice(1)]));

// HISTORY.CSV by position: the 2024 file's header has stray spaces, and it
// pads its refids.
const parseHistory = (text) => csvParseRows(text).slice(1).filter((r) => r[0])
  .map((r) => ({ Bill_id: r[0].trim(), History_date: (r[1] ?? "").trim(), History_description: (r[2] ?? "").trim(), History_refid: (r[3] ?? "").trim() }));

// One session's LIS files, parsed.
function readLis(session) {
  const read = (f) => {
    const file = path.join(LIS_DIR, session, f);
    return fs.existsSync(file) ? fs.readFileSync(file, "latin1") : "";
  };
  return {
    history: parseHistory(read("HISTORY.CSV")),
    votes: parseVotes(read("VOTE.CSV")),
    members: new Map(csvParse(read("Members.csv")).map((m) => [m.MBR_MBRNO, m.MBR_NAME.trim()])),
    bills: new Map(csvParse(read("BILLS.CSV")).map((b) => [b.Bill_id, b])),
  };
}

// Who cast a roll: "House", "Senate", "House committee", "House subcommittee".
function bodyOf(refid, description) {
  const chamber = description.startsWith("S ") ? "Senate" : "House";
  if (/subcommittee/i.test(description)) return `${chamber} subcommittee`;
  if (!FLOOR_ROLL.test(refid) || /^[HS]\s+(?:Reported from|Continued to|Rereferred)/.test(description)) return `${chamber} committee`;
  return chamber;
}

// "H Read third time and passed House (57-Y 40-N)" to the question as LIS words
// it, without the chamber letter.
const questionOf = (description) => description.replace(/^[HS]\s+(?:VOTE:\s*)?/, "").replace(/\s{2,}/g, " ").trim();

// Every roll with a history line on the bill and a roster, oldest first, each
// member keyed to a database record where one carries the number.
function billRolls(spec, lis, entityByMember) {
  const url = `https://lis.virginia.gov/bill-details/${spec.session}/${spec.bill}`;
  const seen = new Map();
  for (const h of lis.history) {
    if (h.Bill_id === spec.bill && h.History_refid && lis.votes.has(h.History_refid)) seen.set(h.History_refid, h);
  }
  const rolls = [...seen.values()].map((h) => {
    const v = lis.votes.get(h.History_refid);
    const members = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const no = v[i]?.trim();
      const position = LIS_POSITION[v[i + 1]?.trim()];
      if (!no || !position) continue;
      if (position === "not_voting" && NOT_ON_ROLL.get(h.History_refid) === no) continue;
      const e = entityByMember.get(no);
      members.push({ id: e?.id ?? `lis:${no}`, no, name: e?.name ?? lis.members.get(no) ?? no, position });
    }
    return {
      roll: h.History_refid, date: usDate(h.History_date), chamber: bodyOf(h.History_refid, h.History_description),
      question: questionOf(h.History_description), url, members, procedural: PROCEDURAL.test(h.History_description),
    };
  });
  return rolls.sort((a, b) => a.date.localeCompare(b.date));
}

// The governor's veto or signature, from the bill's history.
function governorAction(spec, lis) {
  const h = [...lis.history].reverse().find((r) => r.Bill_id === spec.bill && /^(?:Vetoed by Governor|Approved by Governor)/.test(r.History_description));
  if (!h) return null;
  const date = usDate(h.History_date);
  return { ...governorOn(date), position: /^Vetoed/.test(h.History_description) ? "vetoed" : "signed", date, question: h.History_description.replace(/\s{2,}/g, " ").trim() };
}

// The bill's last history line outranks its database status. SB 336 reads
// "passed" in policy_outcomes; the Senate passed it and the House continued it
// in Rules by voice vote on March 6, 2026.
function statusFrom(spec, lis) {
  const last = [...lis.history].reverse().find((r) => r.Bill_id === spec.bill);
  return /Continued to next session/.test(last?.History_description ?? "") ? "continued" : spec.status;
}

function decisionFrom(spec, rolls, governor) {
  const year = spec.session.slice(0, 4);
  const substantive = rolls.filter((r) => !r.procedural);
  const actions = substantive.flatMap((r) => r.members.map((m) => ({
    official_key: `Virginia:${m.id}`, name: m.name, position: m.position, date: r.date, body: r.chamber, roll: r.roll, member: m.no,
  })));
  if (governor) actions.push({ official_key: governor.key, name: governor.name, position: governor.position, date: governor.date, body: "Governor", roll: null, member: null, question: governor.question });
  const [status, reach] = STATUS[spec.status] ?? [spec.status, "Statewide measure on data centers."];
  const last = substantive[substantive.length - 1];
  return {
    record_key: `va:${spec.bill}:${year}`,
    county: "Virginia",
    bill: spec.bill,
    title: `${spec.bill.replace(/^([HS]B)/, "$1 ")} (${year}): ${subjectOf(spec.title)}`,
    status,
    reach,
    date: governor?.date ?? last?.date ?? null,
    url: `https://lis.virginia.gov/bill-details/${spec.session}/${spec.bill}`,
    rolls: substantive.map((r) => ({ roll: r.roll, chamber: r.chamber, date: r.date, question: r.question, url: r.url })),
    actions,
    source_note: "General Assembly LIS files: HISTORY.CSV and VOTE.CSV",
    source_url: `https://lis.virginia.gov/bill-details/${spec.session}/${spec.bill}`,
    evidence_label: "lead",
  };
}

function linesFrom(donations, payerNames, recipients) {
  return donations
    .filter((d) => !d.metadata?.self_transfer)
    .map((d) => {
      const c = COMMITTEES[d.recipient_id];
      const official = c ? GOVERNORS[c.governor] : { key: `Virginia:${d.recipient_id}`, name: recipients.get(d.recipient_id) ?? d.recipient_id };
      const payer = payerNames.get(d.donor_id);
      return {
        record_key: `vpap:${d.metadata?.vpap_row_key ?? d.id}`,
        county: "Virginia",
        payer,
        payer_group: PAYERS[payer],
        contributor_class: d.type === "pac" ? "pac" : "organization",
        official_key: official.key,
        official_name: official.name,
        committee: d.metadata?.vpap_recipient_name ?? null,
        committee_code: d.metadata?.vpap_recipient_committee_id ? `VPAP committee ${d.metadata.vpap_recipient_committee_id}` : null,
        committee_basis: c?.basis ?? null,
        report_id: d.metadata?.vpap_row_key ?? d.id,
        amended_by: null,
        schedule: d.metadata?.in_kind ? "B" : "A",
        line_id: null,
        date: d.date,
        amount: Number(d.amount),
        form: d.metadata?.in_kind ? "in_kind" : "cash",
        description: null,
        source: `VPAP${d.metadata?.reported_by ? `, reported by the ${d.metadata.reported_by}` : ""}; VPAP republishes the ELECT filings; row ${d.metadata?.vpap_row_key ?? d.id}`,
        source_url: d.source_url,
        evidence_label: "lead",
      };
    })
    .filter((l) => l.payer_group);
}

// LIS member numbers to the records that hold them.
async function memberEntities() {
  const rows = await all(() => supabase.from("entities").select("id,name,external_ids")
    .or("external_ids->>internal_key.like.va_lis:*,external_ids->>va_lis_member.not.is.null"));
  const byMember = new Map();
  for (const e of rows) {
    const ext = e.external_ids ?? {};
    const keys = [ext.internal_key, ...(ext.internal_key_aliases ?? [])].filter((k) => /^va_lis:/.test(k ?? "")).map((k) => k.slice(7));
    if (ext.va_lis_member) keys.push(ext.va_lis_member);
    for (const no of keys) byMember.set(no, { id: e.id, name: personName(e.name) });
  }
  return byMember;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const outcomes = (await all(() => supabase.from("policy_outcomes").select("id,title,status,date,official_url,metadata")
    .filter("metadata->>state", "eq", "VA").filter("metadata->>data_center_study", "eq", "true")))
    .filter((o) => /^[HS]B\d+/.test(o.title));
  const specs = outcomes.map((o) => ({ bill: billOf(o.title), session: o.official_url.match(/\/(\d{5})\//)?.[1], status: o.status, title: o.title }));
  const lisFiles = new Map();
  const lisOf = (session) => {
    if (!lisFiles.has(session)) lisFiles.set(session, readLis(session));
    return lisFiles.get(session);
  };
  for (const x of EXTRA_BILLS) {
    if (specs.some((s) => s.bill === x.bill && s.session === x.session)) continue;
    const b = lisOf(x.session).bills.get(x.bill);
    specs.push({ ...x, title: `${x.bill} (Virginia): ${(b?.Bill_description ?? x.bill).trim()}` });
  }
  const entityByMember = await memberEntities();

  const decisions = [];
  const log = [];
  const unmatched = new Map();
  for (const spec of specs.sort((a, b) => `${a.session}${a.bill}`.localeCompare(`${b.session}${b.bill}`))) {
    const lis = lisOf(spec.session);
    const rolls = billRolls(spec, lis, entityByMember);
    for (const r of rolls) for (const m of r.members) if (m.id.startsWith("lis:")) unmatched.set(m.no, m.name);
    const governor = governorAction(spec, lis);
    const d = decisionFrom({ ...spec, status: statusFrom(spec, lis) }, rolls, governor);
    decisions.push(d);
    log.push(`${d.bill}: ${d.rolls.length} substantive, ${rolls.length - d.rolls.length} procedural left out${governor ? `, ${governor.name} ${governor.position} ${governor.date}` : ""}`);
  }

  const { data: payerRows, error } = await supabase.from("entities").select("id,name").in("name", Object.keys(PAYERS));
  if (error) throw new Error(error.message);
  const payerNames = new Map(payerRows.map((p) => [p.id, p.name]));
  const recipients = new Map([...entityByMember.values()].map((e) => [e.id, e.name]));
  const donations = (await all(() => supabase.from("donations").select("id,donor_id,recipient_id,amount,date,type,source_url,metadata")
    .in("donor_id", [...payerNames.keys()]).gte("date", "2021-01-01")))
    .filter((d) => recipients.has(d.recipient_id) || COMMITTEES[d.recipient_id]);
  const lines = linesFrom(donations, payerNames, recipients);

  console.log(JSON.stringify({
    bills: decisions.length,
    votes: decisions.reduce((n, d) => n + d.actions.length, 0),
    rolls_by_bill: log,
    members_with_no_record: [...unmatched].map(([no, name]) => `${no} ${name}`),
    money_lines: lines.length,
    by_payer: Object.fromEntries(Object.values(PAYERS).map((p) => [p, lines.filter((l) => l.payer_group === p).length])),
    to_governors: lines.filter((l) => l.official_key.includes("governor")).map((l) => `${l.payer_group} $${l.amount} ${l.date} ${l.committee}`),
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_state_decision", extractedBy: "state-chains.js", keyField: "record_key", candidates: decisions }));
  runSql(queueSql({ kind: "dc_money_line", extractedBy: "state-chains.js", keyField: "record_key", candidates: lines }));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { billRolls, governorAction, statusFrom, decisionFrom, linesFrom, readLis, parseVotes, parseHistory, usDate, questionOf, bodyOf, subjectOf, billOf, memberEntities, personName, LIS_POSITION, POSITION, PAYERS, COMMITTEES, PROCEDURAL };
