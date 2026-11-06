// scripts/ingest/dc-map/audit-officials.js
//
// Read-only check that the money view's gifts and legislators' records belong
// to the right people. Votes have their own audit (audit-votes.js). Reads
// production (select queries only); writes a report to logs/. Any problem
// fails the run: exit code 1.
//
//   records    a record holding a legislator's member number must show no sign
//              of another person (an FEC donor record from another state).
//   gifts      every gift from the study's payers since 2021: a gift to a
//              legislator must go to a committee carrying that member's
//              surname and first name (or a nickname or former name read
//              from the record, below); a gift to a record that holds no
//              member number, whose name or committee names a member, is a
//              split left unjoined.
//
//   node scripts/ingest/dc-map/audit-officials.js

const fs = require("fs");
const path = require("path");
const { supabase } = require("../_lib");
const { PAYERS, COMMITTEES } = require("./state-chains");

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
  const t = name.replace(/\s+\(Virginia (?:candidate|legislator)\)$/, "").replace(/"[^"]*"/g, " ").replace(/,?\s+(?:Jr|Sr|II|III|IV)\.?\s*$/i, "")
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
  const legislators = await all(() => supabase.from("entities").select("id,name,external_ids,metadata")
    .or("external_ids->>internal_key.like.va_lis:*,external_ids->>va_lis_member.not.is.null"));
  const voters = new Map(legislators.map((e) => [e.id, e]));
  const records = legislators.filter((e) => e.metadata?.fec_state && e.metadata.fec_state !== "VA")
    .map((e) => ({ id: e.id, name: e.name, flag: `FEC donor record from ${e.metadata.fec_city ?? "?"}, ${e.metadata.fec_state}` }));

  const { data: payerRows, error } = await supabase.from("entities").select("id,name").in("name", Object.keys(PAYERS));
  if (error) throw new Error(error.message);
  const gifts = await all(() => supabase.from("donations").select("id,donor_id,recipient_id,amount,date,metadata")
    .in("donor_id", payerRows.map((p) => p.id)).gte("date", "2021-01-01"));
  const recipients = new Map((await byIds("entities", "id,name", [...new Set(gifts.map((g) => g.recipient_id))])).map((e) => [e.id, e]));
  const rows = [];
  for (const g of gifts) {
    const committee = g.metadata?.vpap_recipient_name ?? null;
    const rec = recipients.get(g.recipient_id);
    const payer = PAYERS[payerRows.find((p) => p.id === g.donor_id)?.name];
    if (COMMITTEES[g.recipient_id]) { rows.push({ id: g.id, payer, recipient: rec?.name, committee, status: "governor_committee" }); continue; }
    const voter = voters.get(g.recipient_id);
    if (voter) {
      rows.push({ id: g.id, payer, date: g.date, amount: Number(g.amount), recipient: voter.name, committee, status: committee && committeeNames(committee, voter.name) ? "ok" : "committee_differs" });
      continue;
    }
    // A gift the chains do not use: does it name a legislator?
    const named = legislators.filter((v) => sameName(v.name, rec?.name ?? "") || (committee && plain(committee).includes(plain(nameParts(v.name).last)) && plain(committee).includes(plain(nameParts(v.name).first))));
    rows.push(named.length
      ? { id: g.id, payer, date: g.date, amount: Number(g.amount), recipient: `${g.recipient_id} ${rec?.name}`, committee, voters: named.map((v) => `${v.id} ${v.name}`), status: "unjoined_split" }
      : { id: g.id, status: "other_recipient" });
  }
  const counts = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});
  const problems = rows.filter((r) => r.status === "committee_differs" || r.status === "unjoined_split");
  const report = { run_at: new Date().toISOString(), legislators: legislators.length, records_flagged: records, gifts: { rows: gifts.length, by_status: counts, problems } };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ legislators: legislators.length, records_flagged: records, gifts: counts, gift_problems: problems.slice(0, 60) }, null, 1));
  console.log(`report: ${OUT}`);
  if (records.length || problems.length) {
    console.error(`FAILED: ${records.length} records, ${problems.length} gifts.`);
    process.exitCode = 1;
  } else {
    console.log("PASSED: every legislator's record and gift checks out.");
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { nameParts, sameName, committeeNames };
