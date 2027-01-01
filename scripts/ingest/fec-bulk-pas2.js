#!/usr/bin/env node

// scripts/ingest/fec-bulk-pas2.js
//
// Loads PAC-to-candidate contributions from the FEC bulk file "Contributions
// from committees to candidates" (pas2NN.zip, itpas2.txt) for a named set of
// PACs.
//
// Why this exists. fec-pac-outflows.js reads the same Schedule B lines from
// the API at about 1,000 calls an hour, and by 2026-11-20 had run for 77 of
// roughly 500 sector PACs. The rest showed only the gifts that happened to
// sit in a tracked recipient's Schedule A. American Crystal Sugar's PAC read
// $1.15M against $3.32M at the FEC. The bulk file holds every committee's
// lines for a cycle and loads in minutes.
//
// What it loads. Transaction types 24K (contribution to a candidate
// committee) and 24Z (in-kind). Independent expenditures (24A, 24E) come from
// Schedule E through fec-pac-outflows.js. Earmarked lines a conduit passes on
// (24I, 24T) are left out: that money is the original contributor's. Memo
// lines (MEMO_CD X) are left out, as in the FEC's own totals. A negative line
// cancels the matching earlier positive line, as in fec-pac-outflows.js.
//
// The pas2 file does not hold gifts to party committees, leadership PACs or
// other PACs. Those are in the "any transaction from one committee to
// another" file (othNN.zip, itoth.txt), which this script reads with
// --format oth (chosen by itself when the file is named itoth). That file
// repeats the pas2 lines under the same sub ids, so loading both is safe in
// either order. It is 2 to 4 GB unpacked: filter it to the PACs first, e.g.
//   unzip -p oth24.zip | LC_ALL=C grep -F -f ids.txt > itoth-sector.txt
//
// One gift, counted once. Three kinds of row may already hold a line:
//   1. the same Schedule B line read from the API: same fec_sub_id. Skipped.
//   2. the recipient's Schedule A copy (fec_pac_inflows), dated when the
//      check was deposited, up to two weeks after it was cut.
//   3. a legacy row against the candidate rather than the committee.
// For 2 and 3 a line is taken as already tracked when a counted row from the
// same PAC has the same amount, the candidate or the candidate's committee
// as recipient, and a date from 10 days before the line to 90 days after it.
// The recipient's date trails the payer's: the Machinists' $5,000 to Marie
// Gluesenkamp Perez is dated 2024-09-11 by the PAC and 2024-10-16 by the
// campaign. Each stored row answers for one line, nearest date first, so two
// $5,000 gifts against one stored copy load one new row. Nothing already
// stored is changed or moved.
//
// A fourth case, found in review on 2026-11-20. The API loader keeps memo
// lines. When a PAC redesignates a gift it files the gift again as a memo
// line in a later report, with a new sub id and transaction id, and the API
// loader's void rule can then drop the original line and keep the memo copy
// (General Dynamics to Blake Moore, 2023-06-06: the July line was dropped and
// the October memo line stored). The original line in this file then looked
// new and was loaded beside its memo copy: 12 lines, $18,000. So a line is
// also taken as already tracked when a counted payer-side row has the same
// recipient, amount and day and is not itself one of this file's counted
// lines, which means it is a memo line or comes from a superseded filing.
// Stored rows that are memo lines in this file are reported, not changed.
//
// Surplus rows (--set-aside-surplus). Once a PAC's own lines are all stored,
// a recipient-side or legacy row to the same recipient that no line answers
// for counts money twice: a copy dated outside the 90-day window, or one
// gift the two filers split differently ($5,000 against $2,500 twice). They
// ran 5 to 8% above the FEC's 2024 totals on 2026-11-21. The flag marks them
// quarantined (reversible). Lines that are not loaded still answer for their
// copies first: memo lines (a card-paid gift is itemized on one), transfers
// to affiliates (24G) and lines under the minimum. Only FEC-sourced rows to
// a recipient the PAC's filing names, dated inside the file's span, are
// touched, and only after the new lines are written: a PAC with a line that
// failed to write keeps its copies. Run it on the oth file, which holds
// every line. A PAC whose lines
// come to under 90% of the FEC's "contributions to committees" figure
// (--fec-totals webkNN.txt) is skipped: it gives in a way these lines do not
// show. AIPAC's PAC passes on earmarked gifts, $53.7M in 2024 against $3.3M
// of its own lines, and the recipients' rows for those are not copies.
//
// Rows are written as source fec_pac_outflows (loader fec_bulk_pas2) so the
// cross-filer rule in _lib.js insertDonationDeduped treats them as the
// payer's side when a recipient's Schedule A is loaded later.
//
// Cycle. Stamped from the transaction date, as the API's two-year transaction
// period does. A pas224 line dated December 2022 is cycle 2022.
//
// The committee list. One FEC committee id per line. For sector PACs:
//   select e.external_ids->>'fec_committee_id' from entities e
//   where e.sectors && array[...] and e.type = 'pac'
//     and e.external_ids ? 'fec_committee_id'
//     and not qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
//     and e.id not in (select entity_id from qpq_committee_exclusions);
//
// Usage:
//   node scripts/ingest/fec-bulk-pas2.js --file <dir>/itpas2.txt --committees-file ids.txt --dry-run
//   node scripts/ingest/fec-bulk-pas2.js --file <dir>/itpas2.txt --committees-file ids.txt
//   node scripts/ingest/fec-bulk-pas2.js --file <dir>/itpas2.txt --committees C00110338 --dry-run
//   --committee-master <dir>/cm.txt   registered names for recipient committees not yet entities
//   --window-before 10 --window-after 90   days a stored copy may sit from the PAC's date
//
// A recipient committee with no entity is created as a bare PAC row, as
// fec-pac-outflows.js does. Run fec-committee-candidate-map.js afterwards to
// attach its candidate.
//
// Idempotent: a second run finds every line by fec_sub_id and inserts nothing.

const fs = require("fs");
const readline = require("readline");
const { supabase, sleep, fetchAllByKeyset, refreshHomepageStatsCache } = require("./_lib");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const DRY_RUN = args.includes("--dry-run");
const FILE = argVal("--file");
const COMMITTEES_FILE = argVal("--committees-file");
const COMMITTEES_ARG = argVal("--committees");
const MIN_AMOUNT = parseFloat(argVal("--min-amount") || "200");
const LOG_FILE = argVal("--log");
const COMMITTEE_MASTER = argVal("--committee-master");   // cm.txt, for the registered names of new recipients
const WINDOW_BEFORE = parseInt(argVal("--window-before") || "10", 10);
const WINDOW_AFTER = parseInt(argVal("--window-after") || "90", 10);
const BATCH = 500;
const TYPES = new Set(["24K", "24Z"]);
const MATCH_ONLY_TYPES = new Set(["24G", "24I", "24T"]); // transfers to affiliates and earmarks passed on: answer for a stored copy, never loaded
const SET_ASIDE = args.includes("--set-aside-surplus");
const FEC_TOTALS = argVal("--fec-totals"); // webkNN.txt: field 23 is contributions to other committees
const PAYER_SOURCES = new Set(["fec_pac_outflows", "fec_pac_disbursements"]);

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const chunks = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

// MMDDYYYY -> YYYY-MM-DD, or null.
function isoDate(s) {
  if (!/^\d{8}$/.test(s || "")) return null;
  const iso = `${s.slice(4)}-${s.slice(0, 2)}-${s.slice(2, 4)}`;
  return Number.isNaN(Date.parse(iso + "T00:00:00Z")) ? null : iso;
}
const cycleOf = (iso) => {
  const y = parseInt(iso.slice(0, 4), 10);
  return y % 2 === 0 ? y : y + 1;
};
const dayNumber = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 86400000);
const cents = (n) => Math.round(Number(n) * 100);

// Mirrors qpq_donation_countable(metadata).
function countable(r) {
  return r.is_conduit_memo !== "true" && r.self_transfer !== "true"
    && r.unverified_name_match !== "true" && r.unverified_recipient_match !== "true"
    && r.quarantined !== "true" && r.superseded_filing == null
    && !["enforcement_fine", "federal_subsidy", "post_office_investment"].includes(r.mtype || "");
}

// itpas2.txt columns
// "oth" is the committee-to-committee file (itoth.txt): the same layout
// without the candidate id, so the last five columns sit one place left.
const FORMAT = (argVal("--format") || (/itoth/i.test(FILE || "") ? "oth" : "pas2")).toLowerCase();
const COL = FORMAT === "oth"
  ? { cmte: 0, amndt: 1, rpt: 2, pgi: 3, image: 4, tp: 5, entity: 6, name: 7, state: 9,
    date: 13, amt: 14, other: 15, cand: -1, tran: 16, memo: 18, sub: 20 }
  : { cmte: 0, amndt: 1, rpt: 2, pgi: 3, image: 4, tp: 5, entity: 6, name: 7, state: 9,
    date: 13, amt: 14, other: 15, cand: 16, tran: 17, memo: 19, sub: 21 };
const LOADER = FORMAT === "oth" ? "fec_bulk_oth" : "fec_bulk_pas2";

async function readLines(file, wanted) {
  const byPac = new Map();
  const skipped = { otherType: new Map(), memo: 0, memoAmt: 0, noDate: 0 };
  const memoSubs = new Set();    // memo lines: the FEC's totals leave these out
  const countedSubs = new Set(); // every line the FEC counts
  const matchOnly = [];          // memo lines and transfers to affiliates
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "latin1" }), crlfDelay: Infinity });
  for await (const line of rl) {
    const f = line.split("|");
    if (!wanted.has(f[COL.cmte])) continue;
    const tp = f[COL.tp];
    const matchOnlyType = MATCH_ONLY_TYPES.has(tp);
    if (!TYPES.has(tp) && !matchOnlyType) { skipped.otherType.set(tp, (skipped.otherType.get(tp) || 0) + 1); continue; }
    const amount = Number(f[COL.amt]);
    if (!Number.isFinite(amount) || amount === 0) continue;
    const isMemo = (f[COL.memo] || "").toUpperCase() === "X";
    if (isMemo || matchOnlyType) {
      if (isMemo && !matchOnlyType) {
        skipped.memo++; skipped.memoAmt += amount;
        if (f[COL.sub]) memoSubs.add(f[COL.sub]);
      } else if (!isMemo) skipped.otherType.set(tp, (skipped.otherType.get(tp) || 0) + 1);
      const d = isoDate(f[COL.date]);
      if (amount > 0 && d) {
        matchOnly.push({ cmte: f[COL.cmte], amount, date: d, name: f[COL.name], other: f[COL.other] || null,
          cand: (COL.cand >= 0 && f[COL.cand]) || null, tran: f[COL.tran] || null, sub: f[COL.sub] || null, matchOnly: true });
      }
      continue;
    }
    if (f[COL.sub]) countedSubs.add(f[COL.sub]);
    const date = isoDate(f[COL.date]);
    if (!date) { skipped.noDate++; continue; }
    const row = {
      cmte: f[COL.cmte], amount, date, name: f[COL.name], state: f[COL.state] || null,
      other: f[COL.other] || null, cand: (COL.cand >= 0 && f[COL.cand]) || null, entity: f[COL.entity] || null, tran: f[COL.tran] || null,
      sub: f[COL.sub] || null, image: f[COL.image] || null, tp, pgi: f[COL.pgi] || null,
      rpt: f[COL.rpt] || null, amndt: f[COL.amndt] || null,
    };
    if (!byPac.has(row.cmte)) byPac.set(row.cmte, []);
    byPac.get(row.cmte).push(row);
  }
  return { byPac, skipped, memoSubs, countedSubs, matchOnly };
}

// A negative line cancels the latest matching positive line on or before it.
function cancelVoids(rows) {
  const key = (r) => (r.other || r.cand || (r.name || "").toLowerCase()) + "|" + Math.abs(cents(r.amount));
  const positives = rows.filter((r) => r.amount > 0);
  const negatives = rows.filter((r) => r.amount < 0);
  const consumed = new Set();
  let cancelled = 0;
  for (const neg of negatives) {
    const k = key(neg);
    const match = positives
      .filter((p) => !consumed.has(p) && key(p) === k && p.date <= neg.date)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (match) { consumed.add(match); cancelled++; }
  }
  return { kept: positives.filter((p) => !consumed.has(p)), cancelled, unmatched: negatives.length - cancelled };
}

async function fetchIn(table, select, column, ids, extra = (q) => q) {
  const out = [];
  for (const part of chunks(ids, 80)) {
    let data = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4 && !data; attempt++) {
      const res = await extra(supabase.from(table).select(select).in(column, part)).limit(5000);
      if (res.error) { lastErr = res.error; await sleep(2000 * (attempt + 1)); } else data = res.data || [];
    }
    if (!data) throw new Error(`${table} read failed: ${lastErr && lastErr.message}`);
    out.push(...data);
  }
  return out;
}

async function main() {
  if (!FILE || !fs.existsSync(FILE)) { console.error("ERROR, --file <itpas2.txt> is required"); process.exit(1); }
  const ids = COMMITTEES_ARG
    ? COMMITTEES_ARG.split(",").map((s) => s.trim()).filter(Boolean)
    : COMMITTEES_FILE
      ? fs.readFileSync(COMMITTEES_FILE, "utf-8").split("\n").map((s) => s.trim()).filter(Boolean)
      : [];
  if (ids.length === 0) { console.error("ERROR, --committees or --committees-file is required"); process.exit(1); }

  console.log("FEC bulk committee-to-candidate load");
  console.log(`  File: ${FILE} (format ${FORMAT})`);
  console.log(`  Committees: ${ids.length}   Minimum amount: ${fmt(MIN_AMOUNT)}   Dry run: ${DRY_RUN}`);

  // Payer entities. Where two entities carry one committee id, the one with
  // a sector tag is the tracked PAC.
  const payerRows = await fetchIn("entities", "id, name, type, sectors, external_ids", "external_ids->>fec_committee_id", ids,
    (q) => q.eq("type", "pac"));
  const payers = new Map();
  for (const e of payerRows) {
    const id = e.external_ids.fec_committee_id;
    const prev = payers.get(id);
    if (!prev || ((e.sectors || []).length > 0 && (prev.sectors || []).length === 0)) payers.set(id, e);
  }
  const missingPayers = ids.filter((id) => !payers.has(id));
  if (missingPayers.length) console.log(`  No PAC entity for ${missingPayers.length} ids: ${missingPayers.slice(0, 10).join(", ")}`);

  const { byPac, skipped, memoSubs, countedSubs, matchOnly } = await readLines(FILE, new Set(payers.keys()));
  console.log(`  PACs with lines in the file: ${byPac.size}`);
  console.log(`  Left out: ${skipped.memo} memo lines (${fmt(skipped.memoAmt)}), ${skipped.noDate} undated, other types ${JSON.stringify(Object.fromEntries(skipped.otherType))}`);

  // Void cancellation and the minimum.
  const lines = [];
  const tally = { cancelled: 0, unmatchedNeg: 0, underMin: 0, underMinAmt: 0 };
  for (const rows of byPac.values()) {
    const { kept, cancelled, unmatched } = cancelVoids(rows);
    tally.cancelled += cancelled; tally.unmatchedNeg += unmatched;
    for (const r of kept) {
      if (r.amount < MIN_AMOUNT) { tally.underMin++; tally.underMinAmt += r.amount; matchOnly.push({ ...r, matchOnly: true }); continue; }
      lines.push(r);
    }
  }
  console.log(`  Lines kept: ${lines.length} (${fmt(lines.reduce((a, r) => a + r.amount, 0))}); ${tally.cancelled} voided lines cancelled, ${tally.unmatchedNeg} unmatched negatives skipped, ${tally.underMin} under the minimum (${fmt(tally.underMinAmt)})`);

  // Recipients: the committee first, then the candidate.
  const everyLine = lines.concat(matchOnly);
  const committeeIds = [...new Set(everyLine.map((r) => r.other).filter(Boolean))];
  const candidateIds = [...new Set(everyLine.map((r) => r.cand).filter(Boolean))];
  const committeeEntity = new Map();
  for (const e of await fetchIn("entities", "id, type, sectors, external_ids", "external_ids->>fec_committee_id", committeeIds)) {
    const id = e.external_ids.fec_committee_id;
    const prev = committeeEntity.get(id);
    if (!prev || (e.type === "pac" && prev.type !== "pac")) committeeEntity.set(id, e);
  }
  // Some campaign committees are keyed by internal_key only
  // ("fec_candidate_cmte:C00940593") and carry no fec_committee_id.
  const unkeyed = committeeIds.filter((c) => !committeeEntity.has(c));
  const keys = unkeyed.flatMap((c) => [`fec_candidate_cmte:${c}`, `fec_committee:${c}`]);
  for (const e of await fetchIn("entities", "id, type, sectors, external_ids", "external_ids->>internal_key", keys)) {
    const id = String(e.external_ids.internal_key).split(":")[1];
    if (!committeeEntity.has(id)) committeeEntity.set(id, e);
  }
  const candidateEntity = new Map();
  for (const e of await fetchIn("entities", "id, external_ids", "external_ids->>fec_candidate_id", candidateIds,
    (q) => q.eq("type", "person"))) {
    if (!candidateEntity.has(e.external_ids.fec_candidate_id)) candidateEntity.set(e.external_ids.fec_candidate_id, e);
  }
  // A member carries every candidate id they have filed under in a list.
  const unresolvedCands = candidateIds.filter((c) => !candidateEntity.has(c));
  for (const c of unresolvedCands) {
    const { data } = await supabase.from("entities").select("id, external_ids").eq("type", "person")
      .filter("external_ids->fec_candidate_ids", "cs", JSON.stringify([c])).limit(1).maybeSingle();
    if (data) candidateEntity.set(c, data);
  }
  console.log(`  Recipient committees: ${committeeIds.length} in the file, ${committeeEntity.size} already entities. Candidates: ${candidateIds.length}, ${candidateEntity.size} already entities.`);

  const stubs = new Map(); // committee id -> { name, cand }
  let noRecipient = 0;
  for (const r of everyLine) {
    const viaCommittee = r.other && committeeEntity.get(r.other);
    const viaCandidate = r.cand && candidateEntity.get(r.cand);
    r.committeeId = viaCommittee ? viaCommittee.id : null;
    r.personId = viaCandidate ? viaCandidate.id : null;
    r.recipientId = r.committeeId || r.personId;
    if (!r.recipientId && !r.matchOnly) {
      if (r.other) stubs.set(r.other, { name: r.name, cand: r.cand });
      else noRecipient++;
    }
  }
  const stubLines = lines.filter((r) => !r.recipientId && r.other);
  console.log(`  Recipients not yet entities: ${stubs.size} committees on ${stubLines.length} lines (${fmt(stubLines.reduce((a, r) => a + r.amount, 0))}); ${noRecipient} lines name no committee and are skipped.`);

  if (!DRY_RUN && stubs.size) {
    // A payer writes the recipient's name its own way; the committee master
    // file has the name the committee registered.
    const registered = new Map();
    if (COMMITTEE_MASTER && fs.existsSync(COMMITTEE_MASTER)) {
      for (const line of fs.readFileSync(COMMITTEE_MASTER, "latin1").split("\n")) {
        const f = line.split("|");
        if (stubs.has(f[0]) && f[1]) registered.set(f[0], f[1].trim());
      }
    }
    for (const [committee, info] of stubs) {
      info.name = registered.get(committee) || info.name;
      const stub = (name) => supabase.from("entities").insert({
        name,
        type: "pac",
        description: null,
        external_ids: { fec_committee_id: committee },
        metadata: { source: "fec_pac_outflows", created_via: `${LOADER.replace("fec_", "")}_recipient_stub`, ...(info.cand ? { fec_candidate_id: info.cand } : {}) },
      }).select("id").maybeSingle();
      let { data, error } = await stub(info.name || `FEC committee ${committee}`);
      // A candidate's new committee often takes the name of an old one
      // (Onder for Congress: C00446799, then C00870238).
      if (error && /entities_name_type_unique/.test(error.message)) ({ data, error } = await stub(`${info.name} (${committee})`));
      if (error || !data) { console.warn(`  stub failed for ${committee}: ${error && error.message.slice(0, 120)}`); continue; }
      committeeEntity.set(committee, { id: data.id, type: "pac" });
    }
    for (const r of stubLines) {
      const e = committeeEntity.get(r.other);
      if (e) { r.committeeId = e.id; r.recipientId = e.id; }
    }
  }

  // What is already stored for these payers.
  const payerIds = [...byPac.keys()].map((c) => payers.get(c).id);
  const stored = new Map(); // payer entity id -> rows
  const select = "id, donor_id, recipient_id, amount, date, type, src:metadata->>source, sub:metadata->>fec_sub_id, tran:metadata->>fec_transaction_id, "
    + "is_conduit_memo:metadata->>is_conduit_memo, self_transfer:metadata->>self_transfer, unverified_name_match:metadata->>unverified_name_match, "
    + "unverified_recipient_match:metadata->>unverified_recipient_match, quarantined:metadata->>quarantined, superseded_filing:metadata->>superseded_filing, mtype:metadata->>type";
  for (const part of chunks(payerIds, 10)) {
    const rows = await fetchAllByKeyset((sb) => sb.from("donations").select(select).in("donor_id", part), { label: "stored donations" });
    for (const r of rows) {
      if (!stored.has(r.donor_id)) stored.set(r.donor_id, []);
      stored.get(r.donor_id).push(r);
    }
  }
  console.log(`  Stored rows read for these PACs: ${[...stored.values()].reduce((a, v) => a + v.length, 0)}`);

  // Decide each line.
  const toInsert = [];
  const sum = { dupN: 0, dupAmt: 0, trackedN: 0, trackedAmt: 0, newN: 0, newAmt: 0, refiledN: 0, refiledAmt: 0 };
  const storedMemo = { n: 0, amt: 0 };
  const gaps = { "before": 0, "0-14": 0, "15-30": 0, "31-60": 0, "61-90": 0, "91+": 0 };
  const surplus = { n: 0, amt: 0 };
  const surplusRows = [];
  const unwritten = new Set(); // committees with a line whose recipient could not be resolved
  const fecContrib = new Map();
  if (FEC_TOTALS) {
    for (const line of fs.readFileSync(FEC_TOTALS, "latin1").split("\n")) {
      const f = line.split("|");
      if (f[0]) fecContrib.set(f[0], Number(f[22] || 0));
    }
  }
  const notWhole = [];
  const perPac = [];
  for (const cmte of byPac.keys()) {
    const payer = payers.get(cmte);
    const mine = lines.filter((r) => r.cmte === cmte);
    if (mine.length === 0) continue;
    const have = stored.get(payer.id) || [];
    const subIds = new Set(have.map((r) => r.sub).filter(Boolean));
    // Only FEC-sourced rows can be another filer's copy of a line. A state
    // filing's row to the same person is a different gift.
    const copies = have.filter((r) => countable(r) && r.date
      && !["independent_expenditure", "electioneering_communication"].includes(r.type || "")
      && !(PAYER_SOURCES.has(r.src) && r.sub)
      && ((r.src || "").startsWith("fec_") || (!r.src && r.tran)));
    // Payer-side rows this file does not count: memo lines and lines from a
    // filing since superseded. One of these can be standing in for a line.
    const uncounted = have.filter((r) => countable(r) && r.date && PAYER_SOURCES.has(r.src) && r.sub
      && !countedSubs.has(r.sub)
      && !["independent_expenditure", "electioneering_communication"].includes(r.type || ""));
    for (const r of uncounted) if (memoSubs.has(r.sub)) { storedMemo.n++; storedMemo.amt += Number(r.amount); }
    const consumed = new Set();
    const p = { cmte, name: payer.name, lines: mine.length, fileAmt: 0, dup: 0, tracked: 0, trackedAmt: 0, added: 0, addedAmt: 0 };
    mine.sort((a, b) => a.date.localeCompare(b.date));
    for (const r of mine) {
      p.fileAmt += r.amount;
      if (r.sub && subIds.has(r.sub)) { sum.dupN++; sum.dupAmt += r.amount; p.dup++; continue; }
      if (!r.recipientId && !DRY_RUN) { unwritten.add(cmte); continue; }
      const day = dayNumber(r.date);
      const c = cents(r.amount);
      const standIn = uncounted.find((e) => !consumed.has(e.id) && cents(e.amount) === c && e.date === r.date
        && (e.recipient_id === r.committeeId || e.recipient_id === r.personId));
      if (standIn) {
        consumed.add(standIn.id);
        sum.refiledN++; sum.refiledAmt += r.amount; p.tracked++; p.trackedAmt += r.amount;
        continue;
      }
      const match = copies
        .filter((e) => {
          if (consumed.has(e.id) || cents(e.amount) !== c) return false;
          const gap = dayNumber(e.date) - day;
          return gap >= -WINDOW_BEFORE && gap <= WINDOW_AFTER
            && (e.recipient_id === r.committeeId || e.recipient_id === r.personId || (e.tran && e.tran === r.tran && !e.sub));
        })
        .sort((a, b) => Math.abs(dayNumber(a.date) - day) - Math.abs(dayNumber(b.date) - day))[0];
      if (match) {
        consumed.add(match.id);
        const gap = dayNumber(match.date) - day;
        gaps[gap < 0 ? "before" : gap <= 14 ? "0-14" : gap <= 30 ? "15-30" : gap <= 60 ? "31-60" : gap <= 90 ? "61-90" : "91+"]++;
        sum.trackedN++; sum.trackedAmt += r.amount; p.tracked++; p.trackedAmt += r.amount;
        continue;
      }
      sum.newN++; sum.newAmt += r.amount; p.added++; p.addedAmt += r.amount;
      if (!r.recipientId) continue; // dry run, recipient would be a new stub
      toInsert.push({
        donor_id: payer.id,
        recipient_id: r.recipientId,
        amount: r.amount,
        date: r.date,
        cycle: cycleOf(r.date),
        type: r.entity === "PTY" ? "party" : "pac",
        source_url: `https://www.fec.gov/data/disbursements/?committee_id=${r.cmte}&recipient_name=${encodeURIComponent(r.name || "")}`,
        metadata: {
          source: "fec_pac_outflows",
          loader: LOADER,
          schedule: "B",
          fec_sub_id: r.sub,
          fec_image_number: r.image,
          fec_transaction_id: r.tran,
          fec_recipient_committee_id: r.other,
          fec_candidate_id: r.cand,
          fec_recipient_state: r.state,
          fec_transaction_type: r.tp,
          fec_report_type: r.rpt,
          fec_election: r.pgi,
          fec_amendment_indicator: r.amndt,
        },
      });
    }
    // Stored rows to the same candidates, inside the file's dates, that no
    // line of the PAC's own filing answers for.
    const recipients = new Set();
    for (const r of mine) { if (r.committeeId) recipients.add(r.committeeId); if (r.personId) recipients.add(r.personId); }
    const first = mine[0].date;
    const last = mine[mine.length - 1].date;
    p.surplus = 0; p.surplusAmt = 0;
    // Lines that are not loaded answer for their copies before anything is
    // called surplus.
    for (const r of matchOnly) {
      if (r.cmte !== cmte || (r.sub && subIds.has(r.sub))) continue;
      const day = dayNumber(r.date);
      const c = cents(r.amount);
      const match = copies
        .filter((e) => {
          if (consumed.has(e.id) || cents(e.amount) !== c) return false;
          const gap = dayNumber(e.date) - day;
          return gap >= -WINDOW_BEFORE && gap <= WINDOW_AFTER && (e.recipient_id === r.committeeId || e.recipient_id === r.personId);
        })
        .sort((a, b) => Math.abs(dayNumber(a.date) - day) - Math.abs(dayNumber(b.date) - day))[0];
      if (match) consumed.add(match.id);
    }
    const wholeRecord = !FEC_TOTALS || p.fileAmt >= 0.9 * (fecContrib.get(cmte) || 0);
    if (!wholeRecord) notWhole.push(`${cmte} ${payer.name.slice(0, 40)} (lines ${fmt(p.fileAmt)}, FEC ${fmt(fecContrib.get(cmte) || 0)})`);
    for (const e of copies) {
      if (!wholeRecord) break;
      if (consumed.has(e.id) || !recipients.has(e.recipient_id) || e.date < first || e.date > last) continue;
      p.surplus++; p.surplusAmt += Number(e.amount);
      surplusRows.push({ id: e.id, amount: Number(e.amount), cmte, src: e.src || "(none)" });
    }
    surplus.n += p.surplus; surplus.amt += p.surplusAmt;
    perPac.push(p);
  }

  // The unique index on fec_sub_id spans the table. A line can already sit
  // under another entity that carries the same committee id, and one refused
  // row fails a whole batch, so those are taken out before writing.
  const seenSub = new Set();
  const elsewhere = new Map(); // sub id -> donor entity holding it
  const subs = toInsert.map((r) => r.metadata.fec_sub_id).filter(Boolean);
  for (const e of await fetchIn("donations", "donor_id, sub:metadata->>fec_sub_id", "metadata->>fec_sub_id", subs)) elsewhere.set(e.sub, e.donor_id);
  const otherHolders = new Map();
  let heldElsewhere = 0; let heldAmt = 0; let repeatedInFile = 0;
  const writable = toInsert.filter((r) => {
    const sub = r.metadata.fec_sub_id;
    if (sub && elsewhere.has(sub)) {
      heldElsewhere++; heldAmt += r.amount;
      const k = `${r.donor_id} -> ${elsewhere.get(sub)}`;
      otherHolders.set(k, (otherHolders.get(k) || 0) + 1);
      return false;
    }
    if (sub && seenSub.has(sub)) { repeatedInFile++; return false; }
    if (sub) seenSub.add(sub);
    return true;
  });
  toInsert.length = 0;
  toInsert.push(...writable);

  console.log("\n=== DECISIONS ===");
  console.log(`  Stored under another entity (same fec_sub_id): ${heldElsewhere} lines, ${fmt(heldAmt)}; repeated in the file: ${repeatedInFile}`);
  for (const [k, n] of [...otherHolders].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`    ${k}: ${n}`);
  console.log(`  Already loaded (same fec_sub_id): ${sum.dupN} lines, ${fmt(sum.dupAmt)}`);
  console.log(`  Already tracked from the recipient's side or a legacy row: ${sum.trackedN} lines, ${fmt(sum.trackedAmt)}`);
  console.log(`    days from the PAC's date to the stored row's: ${JSON.stringify(gaps)}`);
  console.log(`  Already tracked as a memo line or a line from a superseded filing: ${sum.refiledN} lines, ${fmt(sum.refiledAmt)}`);
  console.log(`  New: ${sum.newN} lines, ${fmt(sum.newAmt)}`);
  console.log(`  Stored and counted rows that are memo lines in this file: ${storedMemo.n}, ${fmt(storedMemo.amt)}`);
  console.log(`  Stored rows to the same candidates that no line answers for: ${surplus.n}, ${fmt(surplus.amt)}`);
  const byCycle = {};
  for (const r of toInsert) byCycle[r.cycle] = (byCycle[r.cycle] || 0) + r.amount;
  console.log(`  New by cycle: ${Object.entries(byCycle).sort().map(([c, a]) => `${c} ${fmt(a)}`).join(", ")}`);
  console.log("  Largest additions:");
  for (const p of perPac.slice().sort((a, b) => b.addedAmt - a.addedAmt).slice(0, 12)) {
    console.log(`    ${p.cmte} ${p.name.slice(0, 48).padEnd(48)} file ${fmt(p.fileAmt).padStart(11)}  tracked ${fmt(p.trackedAmt).padStart(11)}  new ${fmt(p.addedAmt).padStart(11)}`);
  }
  if (LOG_FILE) fs.writeFileSync(LOG_FILE, perPac.map((p) => JSON.stringify(p)).join("\n") + "\n");

  if (notWhole.length) console.log(`  Skipped for surplus, lines are not the whole record: ${notWhole.join(" ; ")}`);
  const bySrc = {};
  for (const r of surplusRows) { bySrc[r.src] = bySrc[r.src] || { n: 0, amt: 0 }; bySrc[r.src].n++; bySrc[r.src].amt += r.amount; }
  console.log(`  Surplus rows by source: ${Object.entries(bySrc).map(([k, v]) => `${k} ${v.n} ${fmt(v.amt)}`).join(" ; ") || "none"}`);

  if (DRY_RUN) { console.log("\nDry run: nothing written."); return; }

  if (SET_ASIDE && !FEC_TOTALS) { console.error("ERROR, --set-aside-surplus needs --fec-totals"); process.exit(1); }
  let inserted = 0;
  let failed = 0;
  let refused = 0; // same PAC, recipient, amount, day and transaction id as a stored line (donations_txn_id_uniq)
  const cmteOfPayer = new Map([...payers].map(([cmte, e]) => [e.id, cmte]));
  const failedPayers = new Set(); // committees with a line that failed to write
  const batches = chunks(toInsert, BATCH);
  for (let i = 0; i < batches.length; i++) {
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const { error } = await supabase.from("donations").insert(batches[i]);
      if (!error) { done = true; inserted += batches[i].length; break; }
      if (/duplicate|unique/i.test(error.message)) break;
      console.warn(`  batch ${i + 1} error: ${error.message.slice(0, 160)}`);
      await sleep(3000 * (attempt + 1));
    }
    if (!done) {
      // Row by row, so one refused row does not hold back the other 499.
      for (const row of batches[i]) {
        const { error } = await supabase.from("donations").insert(row);
        if (!error) inserted++;
        else if (/duplicate|unique/i.test(error.message)) refused++;
        else { failed++; failedPayers.add(cmteOfPayer.get(row.donor_id)); console.warn(`  row ${row.metadata.fec_sub_id}: ${error.message.slice(0, 120)}`); }
      }
    }
    if ((i + 1) % 20 === 0 || i === batches.length - 1) console.log(`  batch ${i + 1}/${batches.length}: ${inserted} inserted`);
  }
  console.log(`\nInserted ${inserted} rows. ${failed} failed. ${refused} refused as repeats of a stored line (same transaction id).`);

  // Copies are set aside only after the lines that replace them are stored.
  // A PAC with a line that failed to write, or a line whose recipient could
  // not be resolved, keeps its copies: one of them may be the only record.
  if (SET_ASIDE) {
    let done = 0;
    let failedAside = 0;
    const today = new Date().toISOString().slice(0, 10);
    const blocked = new Set([...failedPayers, ...unwritten]);
    const work = surplusRows.filter((r) => !blocked.has(r.cmte));
    if (blocked.size) console.log(`\nSurplus rows kept for ${blocked.size} PACs with a line that was not written: ${[...blocked].slice(0, 12).join(", ")} (${surplusRows.length - work.length} rows)`);
    const worker = async () => {
      for (;;) {
        const r = work.pop();
        if (!r) return;
        const { data, error } = await supabase.from("donations").select("metadata").eq("id", r.id).maybeSingle();
        if (error || !data) { failedAside++; continue; }
        if (data.metadata.quarantined === "true") continue;
        const { error: updErr } = await supabase.from("donations").update({
          metadata: {
            ...data.metadata,
            quarantined: "true",
            quarantined_reason: `No line of the payer's own FEC filing answers for this row; the PAC's itemized lines to this recipient are all stored (${LOADER}, committee ${r.cmte})`,
            quarantined_in: "scripts/ingest/fec-bulk-pas2.js --set-aside-surplus",
            quarantined_on: today,
          },
        }).eq("id", r.id);
        if (updErr) failedAside++; else done++;
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    console.log(`\nSet aside ${done} surplus rows. ${failedAside} failed.`);
  }

  if (failed === 0) await refreshHomepageStatsCache();
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
