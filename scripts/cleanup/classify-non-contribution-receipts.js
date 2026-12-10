#!/usr/bin/env node

// scripts/cleanup/classify-non-contribution-receipts.js
//
// Migration 255 support (2026-10-17). Receipt rows loaded before the loaders
// stored each row's FEC line number cannot tell a gift from a loan, a refund,
// an offset or bank interest. This asks the FEC, committee by committee, for
// the Schedule A lines that are not contributions and records each line's
// sub_id and class in nc255_lines. It deletes nothing; migration 255 archives
// the stored rows whose fec_sub_id is classed "out".
//
// Lines fetched (form-line, as the FEC's line_number filter takes them):
//   always out: loans received (F3X-13, F3-13A, F3-13B, F3P-19A, F3P-19B),
//               loan repayments received (F3X-14), offsets to operating
//               expenditures (F3X-15, F3-14, F3P-20A, F3P-20B, F3P-20C),
//               refunds of contributions made (F3X-16);
//   by text:    other receipts (F3X-17, F3-15, F3P-21). Out when the receipt
//               text names interest, dividends, a refund, rebate,
//               reimbursement, return, offset, loan or sale proceeds. Kept
//               otherwise: on hybrid PACs line 17 carries real gifts to the
//               non-contribution account ("NON-FEDERAL RECEIPT FROM PERSONS").
//
// Usage: node scripts/cleanup/classify-non-contribution-receipts.js [--limit N]
//        node scripts/cleanup/classify-non-contribution-receipts.js --by-image
//          (rows in nc255_retry: look each stored row up by its filing page,
//           for committees whose whole-line queries time out at the FEC)

const _fetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _fetch(url, opts.signal ? opts : { ...opts, signal: AbortSignal.timeout(120000) });

const { supabase, sleep, requireEnv } = require("../ingest/_lib");
const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;

const ALWAYS_OUT = ["F3X-13", "F3X-14", "F3X-15", "F3X-16", "F3-13A", "F3-13B", "F3-14", "F3P-19A", "F3P-19B", "F3P-20A", "F3P-20B", "F3P-20C"];
const BY_TEXT = ["F3X-17", "F3-15", "F3P-21"];
const NON_GIFT_RE = /\b(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS|LIST SALE|LIST RENTAL|RENTAL INCOME|GAIN ON INVESTMENT|INVESTMENT ACCOUNT GAIN|INVESTMENT GAIN|UNREALIZED|CHANGE IN MARKET VALUE|INSURANCE CLAIM)/i;

function classify(r) {
  const form = String(r.filing_form || "").toUpperCase();
  const line = String(r.line_number || "").toUpperCase();
  const key = `${form}-${line}`;
  const text = `${r.receipt_type_full || ""} ${r.receipt_type_desc || ""} ${r.memo_text || ""}`.trim();
  if (ALWAYS_OUT.includes(key)) return { decision: "out", text };
  if (BY_TEXT.includes(key)) return { decision: NON_GIFT_RE.test(text) && !/JOINT FUNDRAISING|TRANSFER IN/i.test(text) ? "out" : "keep", text };
  return { decision: "keep", text };
}

// The FEC's line_number filter returns nothing when given several values, so
// each form-line is asked for on its own (nc255_jobs: one row per committee,
// cycle and line the stored rows point to).
async function fecPage(cid, cycle, line, last) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  u.searchParams.set("api_key", FEC_API_KEY);
  u.searchParams.set("committee_id", cid);
  u.searchParams.set("two_year_transaction_period", String(cycle));
  u.searchParams.set("per_page", "100");
  u.searchParams.set("line_number", line);
  if (last) { u.searchParams.set("last_index", last.last_index); if (last.last_contribution_receipt_date) u.searchParams.set("last_contribution_receipt_date", last.last_contribution_receipt_date); }
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(u, { headers: { Accept: "application/json" } }); }
    catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { console.warn("  FEC rate limit, waiting 120s"); await sleep(120000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status}`);
    await sleep(4000);
    return r.json();
  }
}

async function withRetry(fn, tries = 5) {
  for (let i = 0; ; i++) {
    try { const r = await fn(); if (r && r.error) throw r.error; return r; }
    catch (e) { if (i >= tries - 1) throw e; await sleep(5000 * (i + 1)); }
  }
}

async function byImage() {
  const { data: rows, error } = await supabase.from("nc255_retry").select("id, sub_id, image_number, cid, cycle").eq("done", false).limit(5000);
  if (error) throw error;
  const images = new Map();
  for (const r of rows) { const k = `${r.cid}|${r.cycle}|${r.image_number}`; if (!images.has(k)) images.set(k, []); images.get(k).push(r); }
  console.log(`${rows.length} rows on ${images.size} filing pages`);
  let i = 0; let outN = 0;
  for (const [k, list] of images) {
    i++;
    const [cid, cycle, image] = k.split("|");
    const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
    u.searchParams.set("api_key", FEC_API_KEY); u.searchParams.set("committee_id", cid);
    u.searchParams.set("two_year_transaction_period", cycle); u.searchParams.set("image_number", image); u.searchParams.set("per_page", "100");
    let j;
    try {
      for (let attempt = 0; ; attempt++) {
        let r;
        try { r = await fetch(u, { headers: { Accept: "application/json" } }); }
        catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
        if (r.status === 429 && attempt < 10) { await sleep(120000); continue; }
        if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
        if (!r.ok) throw new Error(`FEC ${r.status}`);
        j = await r.json(); await sleep(4000); break;
      }
    } catch (e) { console.log(`[${i}/${images.size}] ${image}: skipped (${e.message.slice(0, 60)})`); continue; }
    const bySub = new Map((j.results || []).map((r) => [String(r.sub_id), r]));
    for (const row of list) {
      const f = bySub.get(String(row.sub_id));
      if (!f) { console.log(`  ${row.sub_id}: not on page ${image}`); continue; }
      const c = classify(f);
      await withRetry(() => supabase.from("nc255_lines").upsert({ sub_id: String(f.sub_id), cid, cycle: Number(cycle), form: f.filing_form || null, line: f.line_number || null,
        receipt_type: f.receipt_type || null, receipt_text: c.text.slice(0, 300) || null, amount: Number(f.contribution_receipt_amount || 0), decision: c.decision }, { onConflict: "sub_id" }));
      await withRetry(() => supabase.from("nc255_retry").update({ done: true }).eq("id", row.id));
      if (c.decision === "out") outN++;
      console.log(`[${i}/${images.size}] ${row.sub_id}: ${f.filing_form}-${f.line_number} ${c.decision} | ${c.text.slice(0, 60)}`);
    }
  }
  console.log(`done: ${outN} out`);
}

async function main() {
  if (args.includes("--by-image")) return byImage();
  const jobs = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("nc255_jobs").select("cid, cycle, line").eq("done", false).order("cid").order("cycle").order("line").range(from, from + 999);
    if (error) throw error;
    jobs.push(...data);
    if (data.length < 1000) break;
  }
  const todo = jobs.slice(0, LIMIT || undefined);
  console.log(`${todo.length} committee-cycle-lines to fetch`);
  let i = 0; let outN = 0; let keepN = 0;
  for (const p of todo) {
    i++;
    const rows = []; let last = null; let failed = null;
    try {
      for (let page = 0; page < 1000; page++) {
        const j = await fecPage(p.cid, p.cycle, p.line, last);
        const res = j.results || [];
        rows.push(...res);
        if (res.length < 100) break;
        last = j.pagination?.last_indexes;
        if (!last) break;
      }
    } catch (e) { failed = e.message; }
    if (failed) { console.log(`[${i}/${todo.length}] ${p.cid} ${p.cycle} ${p.line}: skipped (${failed.slice(0, 80)})`); continue; }
    const recs = rows.map((r) => { const c = classify(r); return {
      sub_id: String(r.sub_id), cid: p.cid, cycle: p.cycle, form: r.filing_form || null, line: r.line_number || null,
      receipt_type: r.receipt_type || null, receipt_text: c.text.slice(0, 300) || null,
      amount: Number(r.contribution_receipt_amount || 0), decision: c.decision }; });
    for (let k = 0; k < recs.length; k += 500) {
      await withRetry(() => supabase.from("nc255_lines").upsert(recs.slice(k, k + 500), { onConflict: "sub_id" }));
    }
    await withRetry(() => supabase.from("nc255_jobs").update({ done: true }).eq("cid", p.cid).eq("cycle", p.cycle).eq("line", p.line));
    const o = recs.filter((r) => r.decision === "out").length; outN += o; keepN += recs.length - o;
    console.log(`[${i}/${todo.length}] ${p.cid} ${p.cycle} ${p.line}: ${rows.length} lines, ${o} out`);
  }
  console.log(`done: ${outN} out, ${keepN} kept`);
}

main().catch((e) => { console.error(e); process.exit(1); });
