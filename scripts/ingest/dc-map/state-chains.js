// scripts/ingest/dc-map/state-chains.js
//
// The study's Virginia state chains for the money view (PLAN.md section
// 10): gifts from the payers the study names, to the legislators and
// governors who acted on the 12 Virginia data center bills the study
// tracks, from records already in the production database. It only reads
// production (select queries) and writes pending leads to local staging.
//
//   decisions  each bill, with the roll calls the study linked to it
//              (relationships "voted_on", whose description gives the roll
//              id and its question, e.g. "H VOTE: Passage (55-Y 42-N 1-A)"),
//              each legislator's recorded position on them, and the
//              governor's veto or signature where the study records it.
//              Fragments of fewer than 20 members are left out.
//   money      the payers' gifts to those legislators, and to the governors'
//              committees: Spirit of Virginia (Youngkin's PAC) and the
//              Spanberger Inaugural Committee 2026. The rows are VPAP's, as
//              loaded for the study; VPAP republishes the ELECT filings.
//
// The two utility commission orders carry no member votes and are left out.
//
// Roll calls the database lacks come from the General Assembly's own bulk
// files (LIS data files on lis.blob.core.windows.net/lisfiles/<session>/:
// VOTE.CSV, HISTORY.CSV, Members.csv, BILLS.CSV), saved by hand under
// data/dc-map/raw/lis/<session>/ on 2026-11-03: the subcommittee votes that
// tabled HB 2578 (2025) and HB 155 (2026), and both chambers' votes of Apr
// 22, 2026 on the governor's amendments to SB 253 and HB 1393, the last
// legislative votes on them. A member on two rolls of one bill keeps the
// later one; the card lists only the rolls that hold someone's position.
//
//   node scripts/ingest/dc-map/state-chains.js [--dry-run]

const fs = require("fs");
const path = require("path");
const { csvParse, csvParseRows } = require("d3");
const { supabase } = require("../_lib");
const { queueSql, runSql } = require("./staging");

const LIS_DIR = path.resolve(__dirname, "..", "..", "..", "data/dc-map/raw/lis");
// Bills and rolls to add from the LIS files. `bill_outcome: false` marks a
// bill the study names that has no outcome row in the database.
const LIS_ROLLS = [
  { bill: "HB2578", session: "20251", rolls: ["H14004V2512007"], tabled: true },
  { bill: "HB155", session: "20261", rolls: ["H14003V2612610"], tabled: true },
  { bill: "SB253", session: "20261", rolls: ["26111420", "SV1527"] },
  { bill: "HB1393", session: "20261", rolls: ["26111391", "SV1663"] },
];
const LIS_POSITION = { Y: "yes", N: "no", A: "abstain", X: "not_voting" };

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

// Two legislators whose roll-call rows sit in production on an FEC donor of
// the same name (Chelmsford, Massachusetts; Atlanta, Georgia), while the
// gifts to their Virginia committees sit on the candidate entity VPAP's rows
// made. Production marks each pair as possible twins (migration 258 log);
// the name and the Virginia office agree ("Srinivasan for Senate - Kannan",
// "Phillips for Delegate - Eric"; PLAN.md section 7). Here their rolls key
// to the candidate entity. The production fix waits for approval.
const VOTE_ENTITY_FIX = {
  "7ee985ae-3cf7-4264-afc8-89441a0b7b46": "dac3168b-aa79-4760-bece-f34cddc7d42b", // Kannan Srinivasan
  "c322ec55-0cc6-48ba-b871-14653c0bc2cd": "4ab48ba1-c33b-446a-8483-76dd9a167f63", // Eric Phillips
};
const fixed = (id) => VOTE_ENTITY_FIX[id] ?? id;
// "Kannan Srinivasan (Virginia candidate)" reads as the person's name.
const personName = (name) => name.replace(/\s+\(Virginia candidate\)$/, "");

// A governor's committees count as the governor's (PLAN.md section 3, "An
// official's committees").
const COMMITTEES = {
  "a1a17105-faa7-4f86-9f3b-91fa140125fa": { governor: "youngkin", basis: "Spirit of Virginia, Youngkin's PAC" },
  "ec739b62-b536-4c4c-a79d-ed2f47d4c8e6": { governor: "spanberger", basis: "the committee for Spanberger's inauguration" },
};

// Governor actions the study records, by bill (evidence-virginia.md,
// section 7, chains 5 and 9; the outcome rows' status and date).
const GOVERNOR_ACTIONS = {
  HB1601: { governor: "youngkin", position: "vetoed", date: "2025-05-02" },
  SB1449: { governor: "youngkin", position: "vetoed", date: "2025-05-02" },
  SB253: { governor: "spanberger", position: "signed", date: "2026-05-14" },
  HB1393: { governor: "spanberger", position: "signed", date: "2026-05-14" },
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
  passed: ["Passed", "Passed the General Assembly; no enactment on record."],
};

const POSITION = { yea: "yes", nay: "no", present: "abstain", not_voting: "not_voting" };
const ROLL = /^Vote (yea|nay|present|not_voting) on VA GA roll (\S+) \((.*)\)$/;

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

// Rolls from the relationship rows, each with its question and members.
function rollsFrom(rels, names) {
  const rolls = new Map();
  for (const r of rels) {
    const m = (r.description ?? "").match(ROLL);
    if (!m) continue;
    const [, pos, roll, question] = m;
    const key = `${r.target_outcome_id}|${roll}`;
    if (!rolls.has(key)) {
      const q = question.trim();
      rolls.set(key, { outcome_id: r.target_outcome_id, roll, date: r.date, chamber: q.startsWith("S ") ? "Senate" : "House", question: q.replace(/^[HS]\s+(VOTE:\s*)?/, "").replace(/\s{2,}/g, " "), url: r.source_url, members: [] });
    }
    rolls.get(key).members.push({ id: r.source_entity_id, name: names.get(r.source_entity_id) ?? r.source_entity_id, position: POSITION[pos] });
  }
  return [...rolls.values()].filter((r) => r.members.length >= 20);
}

// "1/30/2025" to "2025-01-30".
const usDate = (s) => { const [m, d, y] = s.split("/"); return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; };

// One session's LIS files, parsed.
function readLis(session) {
  const read = (f) => fs.readFileSync(path.join(LIS_DIR, session, f), "latin1");
  return {
    history: csvParse(read("HISTORY.CSV")),
    votes: new Map(csvParseRows(read("VOTE.CSV")).filter((r) => r[0]).map((r) => [r[0], r.slice(1)])),
    members: new Map(csvParse(read("Members.csv")).map((m) => [m.MBR_MBRNO, m.MBR_NAME.trim()])),
    bills: new Map(csvParse(read("BILLS.CSV")).map((b) => [b.Bill_id, b])),
  };
}

// The rolls named in `spec`, from parsed LIS files, in the shape rollsFrom
// returns. Each member keys to their database entity when one carries
// their LIS member number. The question is the history line ("H
// Subcommittee recommends laying on the table (4-Y 1-N)").
function lisRolls(spec, lis, outcomeId, entityByMember) {
  return spec.rolls.map((id) => {
    const h = lis.history.find((r) => r.Bill_id === spec.bill && r.History_refid === id);
    const v = lis.votes.get(id);
    if (!h || !v) throw new Error(`${spec.bill} roll ${id} not in the ${spec.session} LIS files`);
    const q = h.History_description.trim();
    const house = q.startsWith("H ");
    const committee = /subcommittee/i.test(q) ? " subcommittee" : /^\S+\s+Reported from/i.test(q) ? " committee" : "";
    const members = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      if (!v[i] || !LIS_POSITION[v[i + 1]]) continue;
      const e = entityByMember.get(v[i]);
      members.push({ id: e?.id ?? `lis:${v[i]}`, name: e?.name ?? lis.members.get(v[i]) ?? v[i], position: LIS_POSITION[v[i + 1]] });
    }
    return {
      outcome_id: outcomeId, roll: id, date: usDate(h.History_date), chamber: house ? "House" : "Senate", body: `${house ? "House" : "Senate"}${committee}`,
      question: q.replace(/^[HS]\s+/, "").replace(/\s{2,}/g, " "),
      url: `https://lis.virginia.gov/bill-details/${spec.session}/${spec.bill}`, members,
    };
  });
}

// `memberOf` gives each entity its LIS member number, which places the
// member in a local seat (src/lib/dc-map/seats.ts).
function decisionsFrom(outcomes, rolls, memberOf = new Map()) {
  return outcomes.map((o) => {
    const bill = billOf(o.title);
    const mine = rolls.filter((r) => r.outcome_id === o.id).sort((a, b) => a.date.localeCompare(b.date));
    const actions = new Map();
    // A member on two rolls of one bill keeps the later one.
    for (const r of mine) for (const m of r.members) actions.set(`Virginia:${m.id}`, {
      official_key: `Virginia:${m.id}`, name: m.name, position: m.position, date: r.date, body: r.body ?? r.chamber, roll: r.roll,
      member: memberOf.get(m.id) ?? (m.id.startsWith("lis:") ? m.id.slice(4) : null),
    });
    const g = GOVERNOR_ACTIONS[bill];
    if (g) actions.set(GOVERNORS[g.governor].key, {
      official_key: GOVERNORS[g.governor].key, name: GOVERNORS[g.governor].name, position: g.position, date: g.date, body: "Governor", roll: null,
    });
    const [status, reach] = STATUS[o.status] ?? [o.status, "Statewide measure on data centers."];
    return {
      record_key: `va:${bill}:${o.date.slice(0, 4)}`,
      county: "Virginia",
      bill,
      title: `${bill.replace(/^([HS]B)/, "$1 ")} (${o.date.slice(0, 4)}): ${subjectOf(o.title)}`,
      status,
      reach,
      date: g?.date ?? o.date,
      url: o.official_url,
      // Only the rolls that hold someone's position.
      rolls: mine.filter((r) => [...actions.values()].some((a) => a.roll === r.roll))
        .map((r) => ({ roll: r.roll, chamber: r.body ?? r.chamber, date: r.date, question: r.question, url: r.url })),
      actions: [...actions.values()],
      source_note: "production policy_outcomes and relationships (voted_on), as loaded for the study; LIS roll calls",
      source_url: o.official_url,
      evidence_label: "lead",
    };
  }).filter((d) => d.actions.length);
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

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const outcomes = (await all(() => supabase.from("policy_outcomes").select("id,title,status,date,official_url,metadata")
    .filter("metadata->>state", "eq", "VA").filter("metadata->>data_center_study", "eq", "true")))
    .filter((o) => /^[HS]B\d+/.test(o.title));
  const rels = (await all(() => supabase.from("relationships").select("source_entity_id,target_outcome_id,date,description,source_url")
    .in("target_outcome_id", outcomes.map((o) => o.id)).eq("relationship_type", "voted_on")))
    .map((r) => ({ ...r, source_entity_id: fixed(r.source_entity_id) }));
  const memberIds = [...new Set(rels.map((r) => r.source_entity_id))];
  const names = new Map();
  for (let i = 0; i < memberIds.length; i += 200) {
    const { data, error } = await supabase.from("entities").select("id,name").in("id", memberIds.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const e of data) names.set(e.id, personName(e.name));
  }
  const rolls = rollsFrom(rels, names);

  // Rolls from the LIS files, with members keyed to database entities, and
  // the members who held a local seat.
  const { SEATS } = await import("../../../src/lib/dc-map/seats.ts");
  const lis = new Map([...new Set(LIS_ROLLS.map((x) => x.session))].map((sn) => [sn, readLis(sn)]));
  const memberNos = [...new Set([
    ...LIS_ROLLS.flatMap((x) => x.rolls.flatMap((id) => (lis.get(x.session).votes.get(id) ?? []).filter((_, i) => i % 2 === 0))),
    ...SEATS.map((s) => s.member),
  ])].filter(Boolean);
  const entityByMember = new Map();
  for (let i = 0; i < memberNos.length; i += 100) {
    const { data, error } = await supabase.from("entities").select("id,name,external_ids").in("external_ids->>va_lis_member", memberNos.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const e of data) entityByMember.set(e.external_ids.va_lis_member, { id: fixed(e.id), name: personName(e.name) });
  }
  // A delegate who moved to the Senate has a new member number; the
  // database keeps the others as "va_lis:<number>" keys or aliases.
  for (const no of memberNos.filter((n) => !entityByMember.has(n))) {
    const key = `va_lis:${no}`;
    const { data, error } = await supabase.from("entities").select("id,name").or(`external_ids->>internal_key.eq.${key},external_ids->internal_key_aliases.cs.["${key}"]`);
    if (error) throw new Error(error.message);
    if (data.length === 1) entityByMember.set(no, { id: fixed(data[0].id), name: personName(data[0].name) });
  }
  // Then a roll both sources record: the member whose name and recorded
  // vote on that same roll agree in both is the same person (two
  // identifiers, PLAN.md section 7). Name alone is not enough.
  const plain = (n) => n.toLowerCase().replace(/[^a-z]/g, "");
  for (const r of rolls) {
    const session = r.url?.match(/bill-details\/(\d{5})\//)?.[1];
    const v = session && lis.get(session)?.votes.get(r.roll);
    if (!v) continue;
    for (let i = 0; i + 1 < v.length; i += 2) {
      const no = v[i];
      if (!no || entityByMember.has(no) || !memberNos.includes(no)) continue;
      const name = lis.get(session).members.get(no) ?? "";
      const same = r.members.filter((m) => plain(m.name) === plain(name) && m.position === LIS_POSITION[v[i + 1]]);
      if (same.length === 1) entityByMember.set(no, { id: same[0].id, name: same[0].name });
    }
  }
  const unmatched = memberNos.filter((n) => !entityByMember.has(n));
  for (const spec of LIS_ROLLS) {
    let o = outcomes.find((x) => billOf(x.title) === spec.bill && x.official_url?.includes(`/${spec.session}/`));
    if (!o) {
      const b = lis.get(spec.session).bills.get(spec.bill);
      o = { id: `lis:${spec.session}:${spec.bill}`, title: `${spec.bill} (Virginia): ${b?.Bill_description ?? spec.bill}`, status: spec.tabled ? "tabled" : "failed",
        date: null, official_url: `https://lis.virginia.gov/bill-details/${spec.session}/${spec.bill}` };
      outcomes.push(o);
    }
    const added = lisRolls(spec, lis.get(spec.session), o.id, entityByMember);
    if (!o.date) o.date = added[added.length - 1].date;
    rolls.push(...added);
    for (const r of added) for (const m of r.members) if (!names.has(m.id)) names.set(m.id, m.name);
  }
  const memberOf = new Map([...entityByMember].map(([no, e]) => [e.id, no]));
  const decisions = decisionsFrom(outcomes, rolls, memberOf);
  const seated = SEATS.filter((s) => s.member);
  const unseated = seated.filter((s) => !entityByMember.has(s.member)).map((s) => `${s.member} ${s.name}`);

  const { data: payerRows, error } = await supabase.from("entities").select("id,name").in("name", Object.keys(PAYERS));
  if (error) throw new Error(error.message);
  const payerNames = new Map(payerRows.map((p) => [p.id, p.name]));
  const recipientIds = [...new Set([...memberIds, ...[...entityByMember.values()].map((e) => e.id), ...Object.keys(COMMITTEES)])];
  const donations = [];
  for (let i = 0; i < recipientIds.length; i += 150) {
    donations.push(...await all(() => supabase.from("donations").select("id,donor_id,recipient_id,amount,date,type,source_url,metadata")
      .in("donor_id", [...payerNames.keys()]).in("recipient_id", recipientIds.slice(i, i + 150)).gte("date", "2021-01-01")));
  }
  const lines = linesFrom(donations, payerNames, names);

  console.log(JSON.stringify({
    outcomes: outcomes.length,
    decisions: decisions.length,
    rolls: rolls.length,
    rolls_by_bill: decisions.map((d) => `${d.bill}: ${d.rolls.map((r) => `${r.chamber} ${r.date} ${r.question}`).join(" | ")}${d.actions.some((a) => a.body === "Governor") ? " | governor" : ""}`),
    lis_members_unmatched: unmatched,
    seat_members_unmatched: unseated,
    seat_members_matched: seated.filter((s) => entityByMember.has(s.member)).map((s) => `${s.district} ${s.name} → ${entityByMember.get(s.member).name} (${entityByMember.get(s.member).id.slice(0, 8)})`),
    money_lines: lines.length,
    by_payer: Object.fromEntries(Object.values(PAYERS).map((p) => [p, lines.filter((l) => l.payer_group === p).length])),
    to_governors: lines.filter((l) => l.official_key.includes("governor")).map((l) => `${l.payer_group} $${l.amount} ${l.date} ${l.committee}`),
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_state_decision", extractedBy: "state-chains.js", keyField: "record_key", candidates: decisions }));
  runSql(queueSql({ kind: "dc_money_line", extractedBy: "state-chains.js", keyField: "record_key", candidates: lines }));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { rollsFrom, decisionsFrom, linesFrom, lisRolls, readLis, subjectOf, billOf, ROLL, LIS_ROLLS, LIS_POSITION, POSITION, PAYERS, COMMITTEES, VOTE_ENTITY_FIX };
