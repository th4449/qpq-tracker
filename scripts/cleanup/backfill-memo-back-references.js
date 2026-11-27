#!/usr/bin/env node

// scripts/cleanup/backfill-memo-back-references.js
//
// A memo line on Schedule A usually carries a back reference: the
// transaction id of the line it explains (a partner's share of a firm's
// gift points at the firm's line; a donor's share of a joint fundraising
// transfer points at the transfer). The early loaders did not keep that
// field, so the tracker could not tell which stored line a memo line
// belongs to.
//
// This script reads the back reference for the memo lines listed in
// qpq_memo_backref_stage (filled by
// qpq_stage_memo_lines_without_back_reference(), migration 356) from the FEC
// API and writes what it finds back to the staging table. It changes no
// donation row. Migration 356's qpq_apply_memo_back_references() copies the
// staged values onto the rows.
//
// The API's Schedule A endpoint does not filter by line id (sub_id), so the
// lines are asked for by filing committee and page image number, several
// pages a call, and matched to the stored rows by sub_id. One call may name
// several committees (--pack): a page image number belongs to one filing, so
// the pages of different committees do not mix.
//
// With --purpose memo_code it reads the rows staged by
// qpq_stage_committee_lines_without_memo_code() (migration 357): lines one
// committee reports receiving from another, loaded before the loader kept
// the memo code. It stages the memo code, receipt type, line number and memo
// text the FEC holds for each line; qpq_apply_staged_memo_codes() writes
// them onto the rows the FEC marks as memo lines.
//
// With --by-date the unchecked rows are looked up one at a time by filing
// committee, receipt date and amount, and matched by transaction id. This is
// for lines whose page image the API no longer returns: when a report is
// amended the API serves the new version under new page numbers and line
// ids, and the stored row still carries the old ones.
//
// Restartable: only rows with no checked_at are read.
//
// Usage:
//   node scripts/cleanup/backfill-memo-back-references.js [--purpose back_reference|memo_code]
//        [--min-amount N] [--limit N] [--batch 25] [--pack 8] [--sleep 1100] [--by-date]
//
// Requires FEC_API_KEY, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const args = process.argv.slice(2);
const argVal = (flag, dflt) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : dflt;
};
const LIMIT = parseInt(argVal("--limit", "0"), 10);
const BATCH = parseInt(argVal("--batch", "25"), 10);
const SLEEP = parseInt(argVal("--sleep", "1100"), 10);
// The most committees one call may name.
const PACK = Math.max(1, parseInt(argVal("--pack", "8"), 10));
const PURPOSE = argVal("--purpose", "back_reference");
const MIN_AMOUNT = parseFloat(argVal("--min-amount", "0"));
const BY_DATE = args.includes("--by-date");
const FEC_BASE = "https://api.open.fec.gov/v1";

async function fecGet(url) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(90000) });
    } catch (e) {
      if (attempt >= 6) throw new Error(`FEC fetch failed: ${e.message}`);
      await sleep(10000 * attempt);
      continue;
    }
    if (res.ok) return res.json();
    if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 6) {
      await sleep(20000 * attempt);
      continue;
    }
    throw new Error(`FEC ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

// Every Schedule A line on the given page images of the committees' filings.
async function fecLines(apiKey, committeeIds, images, counter) {
  const out = [];
  let last = null;
  for (;;) {
    const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
    url.searchParams.set("api_key", apiKey);
    for (const c of committeeIds) url.searchParams.append("committee_id", c);
    url.searchParams.set("per_page", "100");
    for (const i of images) url.searchParams.append("image_number", i);
    if (last) for (const [k, v] of Object.entries(last)) if (v !== null && v !== undefined) url.searchParams.set(k, String(v));
    const j = await fecGet(url);
    counter.calls++;
    const results = j.results || [];
    out.push(...results);
    const count = (j.pagination && j.pagination.count) || 0;
    last = j.pagination && j.pagination.last_indexes;
    if (!results.length || out.length >= count || !last) break;
    await sleep(SLEEP);
  }
  return out;
}

// The calls to make: each names at most PACK committees and BATCH page images.
function packCalls(byCommittee) {
  const calls = [];
  let cur = { committees: new Set(), images: new Set(), rows: [] };
  const flush = () => {
    if (cur.rows.length) calls.push(cur);
    cur = { committees: new Set(), images: new Set(), rows: [] };
  };
  for (const [committeeId, list] of byCommittee) {
    const byImage = new Map();
    for (const r of list) {
      if (!byImage.has(r.img)) byImage.set(r.img, []);
      byImage.get(r.img).push(r);
    }
    for (const [img, rows] of byImage) {
      if (cur.images.size >= BATCH || (!cur.committees.has(committeeId) && cur.committees.size >= PACK)) flush();
      cur.committees.add(committeeId);
      cur.images.add(img);
      cur.rows.push(...rows);
    }
  }
  flush();
  return calls;
}

async function main() {
  const apiKey = requireEnv("FEC_API_KEY");
  // Read every unchecked staged row.
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase
      .from("qpq_memo_backref_stage")
      .select("donation_id,sub_id,committee_id,cycle,txn,amount")
      .is("checked_at", null)
      .eq("purpose", PURPOSE);
    if (MIN_AMOUNT > 0) q = q.gte("amount", MIN_AMOUNT);
    const { data, error } = await q.order("donation_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const todo = LIMIT > 0 ? rows.slice(0, LIMIT) : rows;

  // The page image each staged row was read from, and its receipt date.
  const image = new Map();
  const dateOf = new Map();
  for (let i = 0; i < todo.length; i += 200) {
    const ids = todo.slice(i, i + 200).map((r) => r.donation_id);
    const { data, error } = await supabase.from("donations").select("id, date, img:metadata->>fec_image_number").in("id", ids);
    if (error) throw new Error(`donations: ${error.message}`);
    for (const d of data) {
      if (d.img) image.set(d.id, String(d.img));
      if (d.date) dateOf.set(d.id, String(d.date).slice(0, 10));
    }
  }

  if (BY_DATE) {
    // One call a row: the filing committee's lines of that day for that amount.
    const counter = { calls: 0 };
    let found = 0, missing = 0, memo = 0;
    console.log(`purpose ${PURPOSE}, by date and amount: staged rows to read ${todo.length}`);
    for (const r of todo) {
      const date = dateOf.get(r.donation_id);
      let x = null;
      if (r.committee_id && date && r.txn) {
        const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
        url.searchParams.set("api_key", apiKey);
        url.searchParams.set("committee_id", r.committee_id);
        url.searchParams.set("per_page", "100");
        url.searchParams.set("min_date", date);
        url.searchParams.set("max_date", date);
        url.searchParams.set("min_amount", String(Number(r.amount) - 0.005));
        url.searchParams.set("max_amount", String(Number(r.amount) + 0.005));
        const j = await fecGet(url);
        counter.calls++;
        // The transaction id and the amount must both match.
        x = (j.results || []).find((y) => String(y.transaction_id) === String(r.txn)
          && Math.abs(Number(y.contribution_receipt_amount) - Number(r.amount)) < 0.005) || null;
        await sleep(SLEEP);
      }
      if (x) found++; else missing++;
      if (x && x.memo_code === "X") memo++;
      const ref = x && x.back_reference_transaction_id ? String(x.back_reference_transaction_id) : null;
      const { error } = await supabase.from("qpq_memo_backref_stage").upsert([{
        donation_id: r.donation_id, sub_id: r.sub_id, committee_id: r.committee_id, cycle: r.cycle, txn: r.txn, amount: r.amount,
        back_reference: ref,
        back_reference_schedule: x && x.back_reference_schedule_name ? String(x.back_reference_schedule_name) : null,
        memo_code: x ? (x.memo_code ? String(x.memo_code) : "") : null,
        receipt_type: x && x.receipt_type ? String(x.receipt_type) : null,
        line_number: x && x.line_number ? String(x.line_number) : null,
        memo_text: x && x.memo_text ? String(x.memo_text).slice(0, 300) : null,
        purpose: PURPOSE,
        found: !!x, checked_at: new Date().toISOString(),
      }], { onConflict: "donation_id" });
      if (error) throw new Error(`stage upsert: ${error.message}`);
      if (counter.calls % 25 === 0) console.log(`  calls ${counter.calls}, lines found ${found}, memo lines ${memo}, not returned ${missing}`);
    }
    console.log(`done: calls ${counter.calls}, lines found ${found}, memo lines ${memo}, not returned ${missing}`);
    return;
  }

  const byCommittee = new Map();
  let skipped = 0;
  for (const r of todo) {
    r.img = image.get(r.donation_id) || null;
    if (!r.committee_id || !r.img) { skipped++; continue; }
    if (!byCommittee.has(r.committee_id)) byCommittee.set(r.committee_id, []);
    byCommittee.get(r.committee_id).push(r);
  }
  console.log(`purpose ${PURPOSE}: staged rows to read ${todo.length}, committees ${byCommittee.size}, rows with no filing committee or page image ${skipped}`);

  const counter = { calls: 0 };
  let found = 0, withRef = 0, missing = 0, memo = 0;
  const now = () => new Date().toISOString();
  for (const call of packCalls(byCommittee)) {
    {
      const chunk = call.rows;
      const results = await fecLines(apiKey, [...call.committees], [...call.images], counter);
      const bySub = new Map(results.map((x) => [String(x.sub_id), x]));
      const out = chunk.map((r) => {
        const x = bySub.get(String(r.sub_id));
        if (x) found++; else missing++;
        const ref = x && x.back_reference_transaction_id ? String(x.back_reference_transaction_id) : null;
        if (ref) withRef++;
        if (x && x.memo_code === "X") memo++;
        return {
          donation_id: r.donation_id, sub_id: r.sub_id, committee_id: r.committee_id, cycle: r.cycle, txn: r.txn, amount: r.amount,
          back_reference: ref,
          back_reference_schedule: x && x.back_reference_schedule_name ? String(x.back_reference_schedule_name) : null,
          memo_code: x ? (x.memo_code ? String(x.memo_code) : "") : null,
          receipt_type: x && x.receipt_type ? String(x.receipt_type) : null,
          line_number: x && x.line_number ? String(x.line_number) : null,
          memo_text: x && x.memo_text ? String(x.memo_text).slice(0, 300) : null,
          purpose: PURPOSE,
          found: !!x, checked_at: now(),
        };
      });
      const { error } = await supabase.from("qpq_memo_backref_stage").upsert(out, { onConflict: "donation_id" });
      if (error) throw new Error(`stage upsert: ${error.message}`);
      if (counter.calls % 25 === 0) console.log(`  calls ${counter.calls}, lines found ${found}, with a back reference ${withRef}, memo lines ${memo}, not returned ${missing}`);
      await sleep(SLEEP);
    }
  }
  console.log(`done: calls ${counter.calls}, lines found ${found}, with a back reference ${withRef}, memo lines ${memo}, not returned ${missing}`);
}

main().catch((e) => { console.error("Fatal:", e.message); process.exit(1); });
