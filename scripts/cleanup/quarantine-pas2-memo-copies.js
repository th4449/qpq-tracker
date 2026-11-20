#!/usr/bin/env node

// scripts/cleanup/quarantine-pas2-memo-copies.js
//
// Finds stored PAC-to-candidate rows that are FEC memo lines and sorts them
// by whether the gift they describe is also stored on its itemized line.
//
// Why. fec-pac-outflows.js stores Schedule B lines without their memo code.
// A memo line (MEMO_CD X) is a note about money itemized elsewhere and is
// left out of the FEC's totals. The commonest kind on a contribution line is
// a redesignation: the PAC files the gift again in a later report, as a memo
// line, with a new sub id. Stored beside the original it counts the gift
// twice. On 2026-11-20 the bulk pas2 files showed 153 such rows still
// counted for the sector PACs ($310K), after 11 were set aside by hand.
//
// The test, per stored memo row. The bulk file gives the memo code for each
// sub id and every counted (non-memo) line of the same PAC to the same
// recipient committee.
//   repeat_same_day       a counted line with the same amount and day is
//                         stored: the memo row is a copy of it
//   repeat_redesignation  an earlier counted line with the same amount is
//                         stored, and the memo row is shown to be its
//                         redesignation: the same report carries a memo copy
//                         or a memo reversal of that line (I 7/30, M 7/30,
//                         M 8/31 in one report), or the text says so
//   same_amount_unproven  a counted line with the same amount is stored but
//                         nothing ties the memo row to it. Two gifts of one
//                         amount are common, so these stay
//   stand_in              a counted line with the same amount and day exists
//                         and is not stored: the memo row is the only record
//   itemized_differs      the pair has stored counted lines, none this amount
//   no_itemized_line      the PAC has no counted line to this recipient.
//                         Mostly gifts paid by credit card: the counted line
//                         is the card payment and the memo line is the only
//                         record of who got the money (89 rows, $189K)
// Only the first two are repeats. Where a pair has more counted lines of one
// amount and day than are stored, that many memo rows are kept as stand-ins.
//
// --apply marks the repeats quarantined (qpq_donation_countable then leaves
// them out) and stamps fec_memo_code X. Reversible: clear the four keys.
//
// Usage:
//   node scripts/cleanup/quarantine-pas2-memo-copies.js --files a/itpas2.txt,b/itpas2.txt --committees-file ids.txt --csv out.csv
//   ... --apply

const fs = require("fs");
const readline = require("readline");
const { supabase, sleep } = require("../ingest/_lib");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const APPLY = args.includes("--apply");
const FILES = (argVal("--files") || "").split(",").map((s) => s.trim()).filter(Boolean);
const COMMITTEES_FILE = argVal("--committees-file");
const CSV = argVal("--csv");
const CLASSES = (argVal("--classes") || "repeat_same_day,repeat_redesignation").split(",");
const TYPES = new Set(["24K", "24Z"]);

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const cents = (n) => Math.round(Number(n) * 100);
const chunks = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};
function isoDate(s) {
  return /^\d{8}$/.test(s || "") ? `${s.slice(4)}-${s.slice(0, 2)}-${s.slice(2, 4)}` : null;
}
function countable(r) {
  return r.is_conduit_memo !== "true" && r.self_transfer !== "true"
    && r.unverified_name_match !== "true" && r.unverified_recipient_match !== "true"
    && r.quarantined !== "true" && r.superseded_filing == null;
}

async function storedBySub(subs) {
  const select = "id, donor_id, recipient_id, amount, date, sub:metadata->>fec_sub_id, src:metadata->>source, "
    + "is_conduit_memo:metadata->>is_conduit_memo, self_transfer:metadata->>self_transfer, unverified_name_match:metadata->>unverified_name_match, "
    + "unverified_recipient_match:metadata->>unverified_recipient_match, quarantined:metadata->>quarantined, superseded_filing:metadata->>superseded_filing";
  const out = new Map();
  for (const part of chunks(subs, 80)) {
    let data = null;
    for (let attempt = 0; attempt < 4 && !data; attempt++) {
      const res = await supabase.from("donations").select(select).in("metadata->>fec_sub_id", part).limit(5000);
      if (res.error) await sleep(2000 * (attempt + 1)); else data = res.data || [];
    }
    if (!data) throw new Error("donations read failed");
    for (const r of data) out.set(r.sub, r);
  }
  return out;
}

async function main() {
  if (FILES.length === 0 || !COMMITTEES_FILE) { console.error("ERROR, --files and --committees-file are required"); process.exit(1); }
  const wanted = new Set(fs.readFileSync(COMMITTEES_FILE, "utf-8").split("\n").map((s) => s.trim()).filter(Boolean));

  const memo = [];              // memo lines
  const memoByPair = new Map();
  const counted = new Map();    // pair -> counted lines
  for (const file of FILES) {
    const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "latin1" }), crlfDelay: Infinity });
    for await (const line of rl) {
      const f = line.split("|");
      if (!wanted.has(f[0]) || !TYPES.has(f[5])) continue;
      const row = { cmte: f[0], name: f[7], date: isoDate(f[13]), amount: Number(f[14]), pair: `${f[0]}|${f[15] || f[16]}`,
        sub: f[21], text: (f[20] || "").trim(), rpt: f[2], image: f[4] };
      if (!row.sub || !Number.isFinite(row.amount)) continue;
      if ((f[19] || "").toUpperCase() === "X") {
        memo.push(row);
        if (!memoByPair.has(row.pair)) memoByPair.set(row.pair, []);
        memoByPair.get(row.pair).push(row);
      }
      else {
        if (!counted.has(row.pair)) counted.set(row.pair, []);
        counted.get(row.pair).push(row);
      }
    }
  }
  console.log(`Memo lines in the files for these PACs: ${memo.length}`);

  const storedMemo = await storedBySub(memo.map((m) => m.sub));
  const live = memo.filter((m) => { const r = storedMemo.get(m.sub); return r && countable(r); });
  console.log(`Of those, stored and counted: ${live.length} (${fmt(live.reduce((a, m) => a + Number(storedMemo.get(m.sub).amount), 0))})`);

  const pairSubs = [...new Set(live.flatMap((m) => (counted.get(m.pair) || []).map((c) => c.sub)))];
  const storedCounted = await storedBySub(pairSubs);
  const isStored = (c) => { const r = storedCounted.get(c.sub); return !!r && countable(r); };

  // Counted lines of one amount and day that are not stored may each have a
  // memo row standing in for them.
  const liveKeys = new Set(live.map((m) => `${m.pair}|${cents(storedMemo.get(m.sub).amount)}|${m.date}`));
  const standInsLeft = new Map();
  const verdicts = [];
  for (const m of live.sort((a, b) => a.sub.localeCompare(b.sub))) {
    const row = storedMemo.get(m.sub);
    const lines = (counted.get(m.pair) || []).filter((c) => c.amount > 0);
    const sameAmt = lines.filter((c) => cents(c.amount) === cents(row.amount));
    const sameDay = sameAmt.filter((c) => c.date === m.date);
    const key = `${m.pair}|${cents(row.amount)}|${m.date}`;
    if (!standInsLeft.has(key)) standInsLeft.set(key, sameDay.filter((c) => !isStored(c)).length);
    let verdict;
    // An earlier counted line of this amount that is on record: stored
    // itself, or stood in for by its own same-day memo copy.
    const earlier = sameAmt.some((c) => c.date < m.date
      && (isStored(c) || liveKeys.has(`${m.pair}|${cents(row.amount)}|${c.date}`)));
    const sameReport = (memoByPair.get(m.pair) || []).filter((x) => x.sub !== m.sub && x.rpt === m.rpt
      && String(x.image).slice(0, 8) === String(m.image).slice(0, 8) && Math.abs(cents(x.amount)) === cents(row.amount));
    const tied = sameReport.some((x) => x.amount < 0 || sameAmt.some((c) => c.date === x.date)) || /REDESIG|REATTRIB/i.test(m.text);
    if (sameDay.length > 0) {
      if (standInsLeft.get(key) > 0) { standInsLeft.set(key, standInsLeft.get(key) - 1); verdict = "stand_in"; }
      else verdict = "repeat_same_day";
    } else if (earlier && tied) verdict = "repeat_redesignation";
    else if (sameAmt.some(isStored)) verdict = "same_amount_unproven";
    else if (lines.some(isStored)) verdict = "itemized_differs";
    else verdict = lines.length ? "stand_in" : "no_itemized_line";
    verdicts.push({ verdict, id: row.id, sub: m.sub, cmte: m.cmte, recipient: m.name, amount: Number(row.amount), date: m.date, rpt: m.rpt,
      text: m.text, itemized: lines.length, itemized_stored: lines.filter(isStored).length,
      twin: (sameDay[0] || sameAmt.find(isStored) || {}).sub || "", twin_date: (sameDay[0] || sameAmt.find(isStored) || {}).date || "" });
  }

  const by = {};
  for (const v of verdicts) { by[v.verdict] = by[v.verdict] || { n: 0, amt: 0 }; by[v.verdict].n++; by[v.verdict].amt += v.amount; }
  console.log("\nVerdicts:");
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].n - a[1].n)) console.log(`  ${k.padEnd(20)} ${String(v.n).padStart(4)}  ${fmt(v.amt)}`);
  const texts = {};
  for (const v of verdicts) {
    const t = `${v.verdict} | ${v.text.replace(/[0-9]+/g, "#").slice(0, 44) || "(no text)"}`;
    texts[t] = (texts[t] || 0) + 1;
  }
  console.log("\nMemo text by verdict:");
  for (const [t, n] of Object.entries(texts).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${String(n).padStart(4)}  ${t}`);

  if (CSV) {
    const cols = ["verdict", "id", "sub", "cmte", "recipient", "amount", "date", "rpt", "text", "itemized", "itemized_stored", "twin", "twin_date"];
    const esc = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    fs.writeFileSync(CSV, [cols.join(","), ...verdicts.map((v) => cols.map((c) => esc(v[c])).join(","))].join("\n") + "\n");
    console.log(`\nWrote ${CSV}`);
  }

  const targets = verdicts.filter((v) => CLASSES.includes(v.verdict));
  console.log(`\nRepeats (${CLASSES.join(", ")}): ${targets.length} rows, ${fmt(targets.reduce((a, v) => a + v.amount, 0))}`);
  if (!APPLY) { console.log("Dry run: nothing written. Pass --apply to set the repeats aside."); return; }

  let done = 0;
  for (const v of targets) {
    const { data, error } = await supabase.from("donations").select("metadata").eq("id", v.id).maybeSingle();
    if (error || !data) { console.warn(`  read failed ${v.id}`); continue; }
    if (data.metadata.quarantined === "true") continue;
    const { error: updErr } = await supabase.from("donations").update({
      metadata: {
        ...data.metadata,
        quarantined: "true",
        quarantined_reason: `FEC memo line (memo code X in the pas2 bulk file) repeating an itemized Schedule B line that is stored and counted (${v.verdict}${v.twin ? `, fec_sub_id ${v.twin}` : ""})`,
        quarantined_in: "scripts/cleanup/quarantine-pas2-memo-copies.js",
        quarantined_on: new Date().toISOString().slice(0, 10),
        fec_memo_code: "X",
      },
    }).eq("id", v.id);
    if (updErr) console.warn(`  update failed ${v.id}: ${updErr.message.slice(0, 120)}`); else done++;
  }
  console.log(`Set aside ${done} rows.`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
