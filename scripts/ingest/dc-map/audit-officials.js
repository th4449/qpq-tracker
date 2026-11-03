// scripts/ingest/dc-map/audit-officials.js
//
// Read-only check that every vote and gift the money view's state chains
// use sits on the right person. Reads production (select queries only) and
// the LIS bulk files under data/dc-map/raw/lis/; writes a report to logs/.
//
//   votes      each production roll-call row on the study's bills against
//              the same roll in the LIS VOTE.CSV (sessions 2024, 2025 and
//              2026): the member with that surname and first name or
//              initial, and the same position. Rolls missing from the files
//              are named in the report.
//   records    each voting entity: one LIS member only, one entity per
//              member, and no sign of another person (an FEC donor record
//              from another state).
//   gifts      every gift from the study's payers since 2021: a gift to a
//              voting entity must go to a committee carrying that member's
//              surname and first name (or a nickname or former name read
//              from the record, below); a gift to an entity that does not
//              vote, whose name or committee names a member, is a split
//              left unjoined.
//   table      the votes table, which the study pages and entity pages
//              read: every 10th roll of the 2024, 2025 and 2026 sessions,
//              each member's position against LIS.
//   moved      every votes row on the two records migration 316 corrected,
//              against LIS under each member's own number. The 2024 special
//              session (20242) has no saved files, so those rows are counted
//              apart.
//
//   node scripts/ingest/dc-map/audit-officials.js

const fs = require("fs");
const path = require("path");
const { supabase } = require("../_lib");
const { readLis, billOf, ROLL, LIS_POSITION, POSITION, PAYERS, COMMITTEES } = require("./state-chains");

const OUT = path.resolve(__dirname, "..", "..", "..", "logs", `audit-officials-${new Date().toISOString().slice(0, 10)}.json`);

async function all(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function byIds(table, cols, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from(table).select(cols).in("id", ids.slice(i, i + 150));
    if (error) throw new Error(error.message);
    out.push(...data);
  }
  return out;
}

// "Richard C. \"Rip\" Sullivan, Jr." to { first: "richard", last: "sullivan" }.
function nameParts(name) {
  const t = name.replace(/\s+\(Virginia candidate\)$/, "").replace(/"[^"]*"/g, " ").replace(/,?\s+(?:Jr|Sr|II|III|IV)\.?\s*$/i, "")
    .toLowerCase().replace(/'/g, "").replace(/[^a-z\s-]/g, " ").split(/\s+/).filter(Boolean);
  const words = t.filter((w) => w.length > 1);
  return { first: words[0] ?? "", initials: t.map((w) => w[0]), last: words[words.length - 1] ?? "", all: words };
}

// Same person by name: same surname, and the same first name, or one's first
// name is the other's initial or middle name.
function sameName(a, b) {
  const x = nameParts(a), y = nameParts(b);
  if (!x.last || x.last !== y.last) return false;
  return x.first === y.first || x.all.includes(y.first) || y.all.includes(x.first) || x.initials[0] === y.first[0] || y.initials[0] === x.first[0];
}

const plain = (s) => (s ?? "").toLowerCase().replace(/[^a-z]/g, "");

// The records migration 316 corrected, with each member's LIS numbers.
const MOVED = [
  { entity: "dac3168b-aa79-4760-bece-f34cddc7d42b", name: "Kannan Srinivasan", numbers: { house: "H0381", senate: "S0133" } },
  { entity: "4ab48ba1-c33b-446a-8483-76dd9a167f63", name: "Eric Phillips", numbers: { house: "H0384" } },
];

// The roll ids a votes row's chamber and number can have in VOTE.CSV.
const rollIds = (chamber, n) => (chamber === "senate" ? [`SV${n}`] : [`HV${String(n).padStart(4, "0")}`, String(n)]);

// The first names committees use for members whose records give another,
// read one by one on 2026-11-03, and one former surname: Emily M. Brewer
// (House 2018 to 2023) is Senator Emily M. Jordan, married to Andrew
// Jordan (House Clerk's history, member 9964; the Senate's member page,
// S116: born in Wyandot County, Ohio; House 2018 to 2024).
const NICKNAMES = { hyland: "buddy", daniel: "danny", william: "bill", james: ["will", "jay"], thomas: "tom", joseph: "joe", richard: "rip", michael: "mike", jonathan: "jed",
  christopher: "chris", robert: "rob", dan: "daniel", will: "william" };
const FORMER_SURNAMES = { "emily jordan": "brewer" };

// The committee "Surname for Office - First" names this member.
function committeeNames(committee, name) {
  const m = committee?.match(/^(.+?) for .+? - (.+)$/i);
  const p = nameParts(name);
  if (!m) return plain(committee).includes(plain(p.last));
  const sur = plain(m[1]), first = plain(m[2].replace(/,?\s+(?:Jr|Sr|II|III)\.?$/i, ""));
  const surOk = sur === plain(p.all.slice(1).join("")) || sur === plain(p.last) || plain(p.all.join("")).endsWith(sur) || FORMER_SURNAMES[`${p.first} ${p.last}`] === sur;
  const nick = [NICKNAMES[p.first]].flat().filter(Boolean);
  const quoted = (name.match(/"([^"]+)"/)?.[1] ?? "").toLowerCase();
  return surOk && (first === p.first || p.all.includes(first) || first === p.all.slice(0, 2).join("") || nick.includes(first) || plain(quoted) === first || first === plain(p.initials.slice(0, -1).join("")));
}

async function main() {
  const outcomes = (await all(() => supabase.from("policy_outcomes").select("id,title,official_url,metadata")
    .filter("metadata->>state", "eq", "VA").filter("metadata->>data_center_study", "eq", "true"))).filter((o) => /^[HS]B\d+/.test(o.title));
  const rels = await all(() => supabase.from("relationships").select("id,source_entity_id,target_outcome_id,date,description,source_url")
    .in("target_outcome_id", outcomes.map((o) => o.id)).eq("relationship_type", "voted_on"));
  const entities = new Map((await byIds("entities", "id,name,type,external_ids,metadata", [...new Set(rels.map((r) => r.source_entity_id))])).map((e) => [e.id, e]));
  const lis = new Map(["20241", "20251", "20261"].map((s) => [s, readLis(s)]));

  // Votes ------------------------------------------------------------------
  const rolls = new Map();
  for (const r of rels) {
    const m = (r.description ?? "").match(ROLL);
    if (!m) { (rolls.get("unparsed") ?? rolls.set("unparsed", []).get("unparsed")).push(r); continue; }
    const key = `${r.target_outcome_id}|${m[2]}`;
    if (!rolls.has(key)) rolls.set(key, []);
    rolls.get(key).push({ ...r, roll: m[2], position: POSITION[m[1]] });
  }
  const voteRows = [];
  const memberOfEntity = new Map();
  const notInFiles = [];
  for (const [key, rows] of rolls) {
    if (key === "unparsed") continue;
    const o = outcomes.find((x) => x.id === rows[0].target_outcome_id);
    const session = rows[0].source_url?.match(/bill-details\/(\d{5})\//)?.[1] ?? o?.official_url?.match(/\/(\d{5})\//)?.[1];
    const v = lis.get(session)?.votes.get(rows[0].roll);
    if (!v) { notInFiles.push({ bill: billOf(o?.title ?? ""), session, roll: rows[0].roll, rows: rows.length }); continue; }
    const members = [];
    for (let i = 0; i + 1 < v.length; i += 2) if (v[i] && LIS_POSITION[v[i + 1]]) members.push({ no: v[i], name: lis.get(session).members.get(v[i]) ?? v[i], position: LIS_POSITION[v[i + 1]] });
    const used = new Set();
    for (const r of rows) {
      const e = entities.get(r.source_entity_id);
      const byNumber = e?.external_ids?.va_lis_member ? members.filter((m) => m.no === e.external_ids.va_lis_member) : [];
      const byName = members.filter((m) => sameName(e?.name ?? "", m.name));
      const pick = byNumber.length === 1 ? byNumber : byName.length === 1 ? byName : byName.filter((m) => m.position === r.position);
      const m = pick.length === 1 ? pick[0] : null;
      if (m) used.add(m.no);
      if (m) memberOfEntity.set(r.source_entity_id, [...new Set([...(memberOfEntity.get(r.source_entity_id) ?? []), m.no])]);
      voteRows.push({
        bill: billOf(o.title), roll: r.roll, entity: r.source_entity_id, entity_name: e?.name, position: r.position,
        member: m?.no ?? null, member_name: m?.name ?? null, lis_position: m?.position ?? null,
        status: !m ? (pick.length ? "ambiguous" : "no_member") : m.position !== r.position ? "position_differs"
          : byNumber.length === 1 && !sameName(e.name, m.name) ? "number_name_differ" : "ok",
      });
    }
    for (const m of members) if (!used.has(m.no)) voteRows.push({ bill: billOf(o.title), roll: rows[0].roll, entity: null, member: m.no, member_name: m.name, lis_position: m.position, status: "missing_in_production" });
  }

  // Records ----------------------------------------------------------------
  const entityOfMember = new Map();
  for (const [id, nos] of memberOfEntity) for (const no of nos) entityOfMember.set(no, [...new Set([...(entityOfMember.get(no) ?? []), id])]);
  const records = [...entities.values()].map((e) => {
    const md = e.metadata ?? {};
    const flags = [];
    if ((memberOfEntity.get(e.id) ?? []).length > 1) flags.push(`two LIS members: ${memberOfEntity.get(e.id).join(", ")}`);
    if (md.fec_state && md.fec_state !== "VA") flags.push(`FEC donor record from ${md.fec_city ?? "?"}, ${md.fec_state}`);
    if (e.external_ids?.va_lis_member && memberOfEntity.get(e.id) && !memberOfEntity.get(e.id).includes(e.external_ids.va_lis_member)) flags.push(`va_lis_member ${e.external_ids.va_lis_member} differs from roll match`);
    return { id: e.id, name: e.name, members: memberOfEntity.get(e.id) ?? [], source: md.source ?? null, fec: md.fec_state ? `${md.fec_city}, ${md.fec_state}` : null, flags };
  });
  const memberSplits = [...entityOfMember].filter(([, ids]) => ids.length > 1).map(([no, ids]) => ({ member: no, entities: ids.map((id) => `${id} ${entities.get(id)?.name}`) }));

  // Gifts ------------------------------------------------------------------
  const { data: payerRows, error } = await supabase.from("entities").select("id,name").in("name", Object.keys(PAYERS));
  if (error) throw new Error(error.message);
  const gifts = await all(() => supabase.from("donations").select("id,donor_id,recipient_id,amount,date,metadata")
    .in("donor_id", payerRows.map((p) => p.id)).gte("date", "2021-01-01"));
  const recipients = new Map((await byIds("entities", "id,name,external_ids,metadata", [...new Set(gifts.map((g) => g.recipient_id))])).map((e) => [e.id, e]));
  const voters = new Map([...entities.values()].map((e) => [e.id, e]));
  const voterList = [...voters.values()];
  const giftRows = [];
  for (const g of gifts) {
    const committee = g.metadata?.vpap_recipient_name ?? null;
    const rec = recipients.get(g.recipient_id);
    const payer = PAYERS[payerRows.find((p) => p.id === g.donor_id)?.name];
    if (COMMITTEES[g.recipient_id]) { giftRows.push({ id: g.id, payer, recipient: rec?.name, committee, status: "governor_committee" }); continue; }
    const voter = voters.get(g.recipient_id);
    if (voter) {
      giftRows.push({ id: g.id, payer, date: g.date, amount: Number(g.amount), recipient: voter.name, committee, status: committee && committeeNames(committee, voter.name) ? "ok" : "committee_differs" });
      continue;
    }
    // A gift the chains do not use: does it name a voting member?
    const named = voterList.filter((v) => sameName(v.name, rec?.name ?? "") || (committee && plain(committee).includes(plain(nameParts(v.name).last)) && plain(committee).includes(plain(nameParts(v.name).first))));
    if (named.length) giftRows.push({ id: g.id, payer, date: g.date, amount: Number(g.amount), recipient: `${g.recipient_id} ${rec?.name}`, committee, voters: named.map((v) => `${v.id} ${v.name}`), status: "unjoined_split" });
  }

  // The votes table --------------------------------------------------------
  const tableRows = [];
  const names = new Map([...entities.values()].map((e) => [e.id, e]));
  for (const [session, l] of lis) {
    const floor = [...l.votes.keys()].filter((id) => /^[HS]V\d+$/.test(id) || /^\d+$/.test(id)).sort();
    for (const id of floor.filter((_, i) => i % 10 === 0)) {
      const chamber = id.startsWith("SV") ? "senate" : "house";
      const { data, error: e2 } = await supabase.from("votes").select("member_entity_id,vote_position")
        .eq("congress", Number(session)).eq("chamber", chamber).eq("roll_number", Number(id.replace(/^[HS]V/, ""))).limit(500);
      if (e2) throw new Error(e2.message);
      if (!data.length) continue;
      const missing = [...new Set(data.map((d) => d.member_entity_id))].filter((x) => !names.has(x));
      for (const e of await byIds("entities", "id,name,external_ids,metadata", missing)) names.set(e.id, e);
      const v = l.votes.get(id);
      const members = [];
      for (let i = 0; i + 1 < v.length; i += 2) if (v[i] && LIS_POSITION[v[i + 1]]) members.push({ no: v[i], name: l.members.get(v[i]) ?? v[i], position: LIS_POSITION[v[i + 1]] });
      const seen = new Map();
      for (const d of data) seen.set(d.member_entity_id, POSITION[{ yea: "yea", nay: "nay", present: "present", not_voting: "not_voting" }[d.vote_position]]);
      const used = new Set();
      for (const [eid, position] of seen) {
        const e = names.get(eid);
        const byNumber = e?.external_ids?.va_lis_member ? members.filter((m) => m.no === e.external_ids.va_lis_member) : [];
        const byName = members.filter((m) => sameName(e?.name ?? "", m.name));
        const m = byNumber.length === 1 ? byNumber[0] : byName.length === 1 ? byName[0] : null;
        if (m) used.add(m.no);
        const md = e?.metadata ?? {};
        tableRows.push({ session, roll: id, entity: eid, entity_name: e?.name, member: m?.no ?? null, member_name: m?.name ?? null, position, lis_position: m?.position ?? null,
          status: !m ? "no_member" : m.position !== position ? "position_differs" : md.fec_state && md.fec_state !== "VA" ? "out_of_state_record" : "ok" });
      }
      for (const m of members) if (!used.has(m.no)) tableRows.push({ session, roll: id, entity: null, member: m.no, member_name: m.name, lis_position: m.position, status: "missing_in_table" });
    }
  }

  // The moved records, row by row ------------------------------------------
  const moved = [];
  for (const m of MOVED) {
    const rows = await all(() => supabase.from("votes").select("id,congress,chamber,roll_number,vote_position").eq("member_entity_id", m.entity).order("id"));
    for (const r of rows) {
      const session = String(r.congress);
      const l = lis.get(session);
      const number = m.numbers[r.chamber];
      const v = l && rollIds(r.chamber, r.roll_number).map((id) => l.votes.get(id)).find(Boolean);
      const at = v ? v.findIndex((x, i) => i % 2 === 0 && x === number) : -1;
      const position = POSITION[r.vote_position];
      moved.push({ name: m.name, session, chamber: r.chamber, roll_number: r.roll_number, position, lis_position: at >= 0 ? LIS_POSITION[v[at + 1]] : null,
        status: !l ? "session_not_saved" : !v ? "roll_not_in_file" : at < 0 ? "member_not_on_roll" : LIS_POSITION[v[at + 1]] === position ? "ok" : "position_differs" });
    }
  }

  const count = (rows) => rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});
  const report = {
    run_at: new Date().toISOString(),
    votes: { rows: voteRows.length, by_status: count(voteRows), rolls_not_in_files: notInFiles, problems: voteRows.filter((r) => r.status !== "ok") },
    records: { entities: records.length, flagged: records.filter((r) => r.flags.length), member_splits: memberSplits },
    gifts: { rows: gifts.length, by_status: count(giftRows), problems: giftRows.filter((r) => r.status === "committee_differs" || r.status === "unjoined_split") },
    table: { rolls: new Set(tableRows.map((r) => `${r.session}|${r.roll}`)).size, rows: tableRows.length, by_status: count(tableRows),
      problems: tableRows.filter((r) => r.status !== "ok"), entities_checked: new Set(tableRows.filter((r) => r.entity).map((r) => r.entity)).size },
    moved: { rows: moved.length, by_member_session_status: moved.reduce((m, r) => { const k = `${r.name} | ${r.session} | ${r.status}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
      problems: moved.filter((r) => !["ok", "session_not_saved"].includes(r.status)) },
  };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    votes: report.votes.by_status, rolls_not_in_files: notInFiles, vote_problems: report.votes.problems.slice(0, 40),
    flagged_records: report.records.flagged, member_splits: memberSplits,
    gifts: report.gifts.by_status, gift_problems: report.gifts.problems.slice(0, 60),
    table: { rolls: report.table.rolls, rows: report.table.rows, entities: report.table.entities_checked, by_status: report.table.by_status },
    table_problems: Object.entries(report.table.problems.reduce((m, r) => { const k = `${r.status} | ${r.entity_name ?? ""} | ${r.member ?? ""} ${r.member_name ?? ""}`; m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 50),
  }, null, 1));
  console.log(`report: ${OUT}`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { nameParts, sameName, committeeNames, rollIds };
