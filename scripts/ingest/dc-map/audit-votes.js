// scripts/ingest/dc-map/audit-votes.js
//
// Read-only proof that production holds every floor vote the General
// Assembly recorded, on the right person. For each session it reads the LIS
// files saved under data/dc-map/raw/lis/<session>/ and, bill by bill, every
// roll with a history line on that bill, every member on it:
//
//   roll_missing      production holds no row for this roll on this bill
//   member_missing    the roll is there; this member's row is not
//   position_differs  the member's row has another position
//   no_record         the member number maps to no entity
//   extra_row         a row for a member the roll does not list
//   bill_missing      no outcome for a bill with floor rolls
//
// Any of these fails the run: exit code 1. Rows on a roll the files do not
// list are named too. Committee rolls are not in the votes table, by design;
// the money view reads those from the files directly.
//
//   node scripts/ingest/dc-map/audit-votes.js [--sessions 20241,20242,...]

const fs = require("fs");
const path = require("path");
const { supabase } = require("../_lib");
const { readLis, LIS_POSITION, POSITION } = require("./state-chains");
const { FLOOR_ROLL } = require("../va-ga-votes");

const DEFAULT_SESSIONS = ["20241", "20242", "20251", "20261", "20262"];
const OUT = path.resolve(__dirname, "..", "..", "..", "logs", `audit-votes-${new Date().toISOString().slice(0, 10)}.json`);
const AT_ONCE = 8;

function argVal(flag, dflt) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

async function allRows(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

// va_lis:<number> keys and aliases to the entity holding them, by keyset.
function memberKeys(external) {
  const keys = [external?.internal_key, ...(external?.internal_key_aliases ?? [])].filter((k) => /^va_lis:/.test(k ?? "")).map((k) => k.slice(7));
  if (external?.va_lis_member) keys.push(external.va_lis_member);
  return [...new Set(keys)];
}

// A bill's expected rows against the rows production holds. Pure, for tests.
// `rolls` is [{ id, chamber, number, roster: [{ no, position }] }]; `rows` is
// [{ member_entity_id, chamber, roll_number, position }]. A roll is its chamber
// and number: HV1163 and SV1163 can sit on one bill.
function compareBill(rolls, rows, entityOf, bill) {
  const problems = [];
  const held = new Map();
  for (const r of rows) {
    const k = `${r.chamber}|${r.roll_number}`;
    if (!held.has(k)) held.set(k, new Map());
    held.get(k).set(r.member_entity_id, r.position);
  }
  let matched = 0;
  for (const roll of rolls) {
    const here = held.get(`${roll.chamber}|${roll.number}`);
    if (!here) { problems.push({ status: "roll_missing", bill, roll: roll.id, members: roll.roster.length }); continue; }
    const seen = new Set();
    for (const m of roll.roster) {
      const id = entityOf.get(m.no);
      if (!id) { problems.push({ status: "no_record", bill, roll: roll.id, member: m.no }); continue; }
      seen.add(id);
      if (!here.has(id)) problems.push({ status: "member_missing", bill, roll: roll.id, member: m.no, entity: id });
      else if (here.get(id) !== m.position) problems.push({ status: "position_differs", bill, roll: roll.id, member: m.no, entity: id, held: here.get(id), recorded: m.position });
      else matched++;
    }
    for (const id of here.keys()) if (!seen.has(id)) problems.push({ status: "extra_row", bill, roll: roll.id, entity: id });
  }
  const listed = new Set(rolls.map((r) => `${r.chamber}|${r.number}`));
  for (const k of held.keys()) if (!listed.has(k)) problems.push({ status: "row_on_unlisted_roll", bill, roll: k, members: held.get(k).size });
  return { matched, problems };
}

async function main() {
  const sessions = argVal("--sessions", DEFAULT_SESSIONS.join(",")).split(",").map((s) => s.trim());
  const entities = await allRows(() => supabase.from("entities").select("id,external_ids").or("external_ids->>internal_key.like.va_lis:*,external_ids->>va_lis_member.not.is.null"));
  const entityOf = new Map();
  for (const e of entities) for (const no of memberKeys(e.external_ids)) entityOf.set(no, e.id);
  const outcomes = new Map((await allRows(() => supabase.from("policy_outcomes").select("id, metadata->>bill_slug").like("metadata->>bill_slug", "va-%"))).map((o) => [o.bill_slug, o.id]));

  const report = { run_at: new Date().toISOString(), sessions: {}, problems: [] };
  for (const session of sessions) {
    const l = readLis(session);
    const byBill = new Map();
    for (const h of l.history) {
      if (!FLOOR_ROLL.test(h.History_refid) || !l.votes.has(h.History_refid)) continue;
      if (!byBill.has(h.Bill_id)) byBill.set(h.Bill_id, new Map());
      byBill.get(h.Bill_id).set(h.History_refid, h);
    }
    const stats = { bills: byBill.size, rolls_on_bills: 0, member_votes_recorded: 0, member_votes_matched: 0 };
    const floorIds = [...l.votes.keys()].filter((id) => FLOOR_ROLL.test(id));
    stats.rolls_with_no_bill = floorIds.filter((id) => !l.history.some((h) => h.History_refid === id)).length;
    await pool([...byBill], AT_ONCE, async ([bill, rolls]) => {
      const list = [...rolls.entries()].map(([id, h]) => {
        const v = l.votes.get(id);
        const chamber = /^[HS]V/.test(id) ? (id[0] === "S" ? "senate" : "house") : (h.History_description.startsWith("S ") ? "senate" : "house");
        const roster = [];
        for (let i = 0; i + 1 < v.length; i += 2) if (v[i]) roster.push({ no: v[i].trim(), position: LIS_POSITION[v[i + 1]?.trim()] ?? "not_voting" });
        return { id, chamber, number: Number(id.replace(/^[HS]V/, "")), roster };
      });
      stats.rolls_on_bills += list.length;
      stats.member_votes_recorded += list.reduce((n, r) => n + r.roster.length, 0);
      const outcome = outcomes.get(`va-${bill.toLowerCase()}-${session}`);
      if (!outcome) { report.problems.push({ session, status: "bill_missing", bill, rolls: list.length }); return; }
      const rows = (await allRows(() => supabase.from("votes").select("member_entity_id,chamber,roll_number,vote_position").eq("outcome_id", outcome)))
        .map((r) => ({ ...r, position: POSITION[r.vote_position] }));
      const { matched, problems } = compareBill(list, rows, entityOf, bill);
      stats.member_votes_matched += matched;
      report.problems.push(...problems.map((p) => ({ session, ...p })));
    });
    report.sessions[session] = stats;
    console.log(session, JSON.stringify(stats));
  }
  const counts = report.problems.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] ?? 0) + 1 }), {});
  report.problem_counts = counts;
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ problem_counts: counts }, null, 1));
  console.log(`report: ${OUT}`);
  if (report.problems.length) {
    console.error(`FAILED: ${report.problems.length} problems.`);
    process.exitCode = 1;
  } else {
    console.log("PASSED: every floor vote on record is in production, on the right person.");
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { compareBill, memberKeys };
