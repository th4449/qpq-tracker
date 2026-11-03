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
//   node scripts/ingest/dc-map/state-chains.js [--dry-run]

const { supabase } = require("../_lib");
const { queueSql, runSql } = require("./staging");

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

function decisionsFrom(outcomes, rolls) {
  return outcomes.map((o) => {
    const bill = billOf(o.title);
    const mine = rolls.filter((r) => r.outcome_id === o.id).sort((a, b) => a.date.localeCompare(b.date));
    const actions = new Map();
    // A member on two rolls of one bill keeps the later one.
    for (const r of mine) for (const m of r.members) actions.set(`Virginia:${m.id}`, {
      official_key: `Virginia:${m.id}`, name: m.name, position: m.position, date: r.date, body: r.chamber, roll: r.roll,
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
      rolls: mine.map((r) => ({ roll: r.roll, chamber: r.chamber, date: r.date, question: r.question, url: r.url })),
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
  const rels = await all(() => supabase.from("relationships").select("source_entity_id,target_outcome_id,date,description,source_url")
    .in("target_outcome_id", outcomes.map((o) => o.id)).eq("relationship_type", "voted_on"));
  const memberIds = [...new Set(rels.map((r) => r.source_entity_id))];
  const names = new Map();
  for (let i = 0; i < memberIds.length; i += 200) {
    const { data, error } = await supabase.from("entities").select("id,name").in("id", memberIds.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const e of data) names.set(e.id, e.name);
  }
  const rolls = rollsFrom(rels, names);
  const decisions = decisionsFrom(outcomes, rolls);

  const { data: payerRows, error } = await supabase.from("entities").select("id,name").in("name", Object.keys(PAYERS));
  if (error) throw new Error(error.message);
  const payerNames = new Map(payerRows.map((p) => [p.id, p.name]));
  const recipientIds = [...memberIds, ...Object.keys(COMMITTEES)];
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
    money_lines: lines.length,
    by_payer: Object.fromEntries(Object.values(PAYERS).map((p) => [p, lines.filter((l) => l.payer_group === p).length])),
    to_governors: lines.filter((l) => l.official_key.includes("governor")).map((l) => `${l.payer_group} $${l.amount} ${l.date} ${l.committee}`),
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_state_decision", extractedBy: "state-chains.js", keyField: "record_key", candidates: decisions }));
  runSql(queueSql({ kind: "dc_money_line", extractedBy: "state-chains.js", keyField: "record_key", candidates: lines }));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { rollsFrom, decisionsFrom, linesFrom, subjectOf, billOf, ROLL };
