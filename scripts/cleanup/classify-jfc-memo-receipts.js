#!/usr/bin/env node

// scripts/cleanup/classify-jfc-memo-receipts.js
//
// Migration 256 support (2026-10-19). A committee that takes part in a joint
// fundraising committee (JFC) files the JFC's transfer to it as one receipt
// (receipt type 18G, "TRANSFER IN AFFILIATED" / "JFC TRANSFER: ...") and then
// one memo line per donor attributing a share of that transfer (memo_code X,
// receipt type 15J for individuals, 18J for committees: "MEMO (FILER'S % OF
// CONTRIBUTION GIVEN TO JOINT FUNDRAISING COMMITTEE)"). The FEC's receipts
// total counts the transfer and not the memos. The receipt loaders stored
// both, and rows loaded before 2026-10-14 carry no memo_code, so the memo
// side can only be found by asking the FEC.
//
// This fetches, for every recipient committee and cycle that has a stored
// transfer from a designation-J committee (jfc256_jobs), the FEC's transfer
// line for each form (F3X-12, F3-12, F3P-18), and records in jfc256_lines
// every row whose sub_id a stored donation carries, plus every parent line a
// memo points back to. It deletes nothing; migration 256 archives stored rows
// the FEC codes as JFC memos whose parent transfer is also stored.
//
// Party committees file special-account JFC memos (30J/31J/32J, 30F/31F/32F)
// and the transfers they annotate (30G/31G/32G) on F3X line 17; some
// candidate committees put theirs on "other receipts" (F3-15, F3P-21). Those
// committee-cycle-lines are added to jfc256_jobs from nc255_lines, where the
// migration 255 run recorded the receipt type but not the memo code or the
// back reference.
//
// Usage: node scripts/cleanup/classify-jfc-memo-receipts.js [--limit N] [--shard i/n]
//        node scripts/cleanup/classify-jfc-memo-receipts.js --transfers [--shard i/n]
//        node scripts/cleanup/classify-jfc-memo-receipts.js --by-image CID CYCLE

const _fetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _fetch(url, opts.signal ? opts : { ...opts, signal: AbortSignal.timeout(120000) });

const { supabase, sleep, requireEnv } = require("../ingest/_lib");
const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;
// --shard i/n: take every n-th job, so several runs can share the FEC key.
const [SHARD, SHARDS] = args.includes("--shard") ? args[args.indexOf("--shard") + 1].split("/").map(Number) : [0, 1];

// Sorted largest first, as fec-pac-inflows.js loaded them: that loader kept
// the top 5,000 receipts per committee and cycle (or everything at or above
// its minimum), so no stored row on the line is smaller than the smallest
// stored row for that committee and cycle (jfc256_jobs.min_amount), and the
// walk stops there.
async function fecPage(cid, cycle, line, last) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  u.searchParams.set("api_key", FEC_API_KEY);
  u.searchParams.set("committee_id", cid);
  u.searchParams.set("two_year_transaction_period", String(cycle));
  u.searchParams.set("per_page", "100");
  u.searchParams.set("line_number", line);
  u.searchParams.set("sort", "-contribution_receipt_amount");
  u.searchParams.set("sort_hide_null", "false");
  if (last) { u.searchParams.set("last_index", last.last_index); if (last.last_contribution_receipt_amount != null) u.searchParams.set("last_contribution_receipt_amount", String(last.last_contribution_receipt_amount)); }
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(u, { headers: { Accept: "application/json" } }); }
    catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { console.warn("  FEC rate limit, waiting 60s"); await sleep(60000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status}`);
    await sleep(1100);
    return r.json();
  }
}

async function withRetry(fn, tries = 5) {
  for (let i = 0; ; i++) {
    try { const r = await fn(); if (r && r.error) throw r.error; return r; }
    catch (e) { if (i >= tries - 1) throw e; await sleep(5000 * (i + 1)); }
  }
}

async function loadJobs(filter) {
  const jobs = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from("jfc256_jobs").select("cid, cycle, line, min_amount").eq("done", false);
    q = filter(q);
    const { data, error } = await q.order("cid").order("cycle").order("line").range(from, from + 999);
    if (error) throw error;
    jobs.push(...data);
    if (data.length < 1000) break;
  }
  return jobs;
}

async function storedSubIds(subIds) {
  const found = new Set();
  for (let k = 0; k < subIds.length; k += 100) {
    const chunk = subIds.slice(k, k + 100);
    const { data } = await withRetry(() => supabase.from("donations").select("sub:metadata->>fec_sub_id").in("metadata->>fec_sub_id", chunk));
    for (const d of data) found.add(String(d.sub));
  }
  return found;
}

// --transfers: for each JFC a memo-holding donor gave to (jfc256_transfer_jobs),
// record which committees it transferred money to that cycle, from the FEC's
// Schedule B totals by recipient. This is what ties a donor's memo share at a
// participant to the donor's own stored gift to the JFC.
async function transfersPass() {
  const { data: jobs, error } = await supabase.from("jfc256_transfer_jobs").select("jfc_cid, cycle").eq("done", false).limit(5000);
  if (error) throw error;
  const todo = jobs.filter((_, k) => k % SHARDS === SHARD);
  console.log(`${todo.length} JFC-cycles to fetch`);
  let i = 0;
  for (const p of todo) {
    i++;
    const recs = [];
    try {
      for (let page = 1; page < 100; page++) {
        const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_b/by_recipient_id/");
        u.searchParams.set("api_key", FEC_API_KEY); u.searchParams.set("committee_id", p.jfc_cid);
        u.searchParams.set("cycle", String(p.cycle)); u.searchParams.set("per_page", "100"); u.searchParams.set("page", String(page));
        let j;
        for (let attempt = 0; ; attempt++) {
          const r = await fetch(u, { headers: { Accept: "application/json" } });
          if (r.status === 429 && attempt < 10) { await sleep(60000); continue; }
          if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
          if (!r.ok) throw new Error(`FEC ${r.status}`);
          j = await r.json(); await sleep(1100); break;
        }
        for (const r of j.results || []) if (r.recipient_id) recs.push({ jfc_cid: p.jfc_cid, cycle: p.cycle, recipient_cid: r.recipient_id, recipient_name: r.recipient_name || null, total: Number(r.total || 0) });
        if (page >= (j.pagination?.pages || 1)) break;
      }
    } catch (e) { console.log(`[${i}/${todo.length}] ${p.jfc_cid} ${p.cycle}: skipped (${e.message.slice(0, 60)})`); continue; }
    if (recs.length) await withRetry(() => supabase.from("jfc256_transfers").upsert(recs, { onConflict: "jfc_cid,cycle,recipient_cid" }));
    await withRetry(() => supabase.from("jfc256_transfer_jobs").update({ done: true }).eq("jfc_cid", p.jfc_cid).eq("cycle", p.cycle));
    console.log(`[${i}/${todo.length}] ${p.jfc_cid} ${p.cycle}: ${recs.length} recipients`);
  }
  console.log("done");
}

// --by-image CID CYCLE: for a committee whose whole-line query times out at the
// FEC (WinRed, 2024), look up filing pages one at a time instead, as migration
// 255 did: the pages holding its stored JFC transfers and every stored row on
// the 300 pages after one (memos follow the transfer they attribute).
async function byImage(cid, cycle) {
  const { data: pages, error } = await supabase.rpc("jfc256_pages", { p_cid: cid, p_cycle: cycle });
  if (error) throw error;
  console.log(`${pages.length} filing pages`);
  let i = 0;
  for (const { img } of pages) {
    i++;
    const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
    u.searchParams.set("api_key", FEC_API_KEY); u.searchParams.set("committee_id", cid);
    u.searchParams.set("two_year_transaction_period", String(cycle)); u.searchParams.set("image_number", img); u.searchParams.set("per_page", "100");
    let j;
    try {
      for (let attempt = 0; ; attempt++) {
        const r = await fetch(u, { headers: { Accept: "application/json" } });
        if (r.status === 429 && attempt < 10) { await sleep(60000); continue; }
        if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
        if (!r.ok) throw new Error(`FEC ${r.status}`);
        j = await r.json(); await sleep(1100); break;
      }
    } catch (e) { console.log(`[${i}/${pages.length}] ${img}: skipped (${e.message.slice(0, 60)})`); continue; }
    const rows = j.results || [];
    const stored = await storedSubIds(rows.map((r) => String(r.sub_id)));
    const recs = rows.filter((r) => stored.has(String(r.sub_id))).map((r) => ({
      sub_id: String(r.sub_id), cid, cycle, form: r.filing_form || null, line: r.line_number || null,
      receipt_type: r.receipt_type || null, receipt_text: `${r.receipt_type_full || ""} ${r.memo_text || ""}`.trim().slice(0, 300) || null,
      memo_code: r.memo_code || null, transaction_id: r.transaction_id || null,
      back_reference_transaction_id: r.back_reference_transaction_id || null, entity_type: r.entity_type || null,
      contributor_name: r.contributor_name || null, contributor_committee_id: r.contributor_id || null,
      amount: Number(r.contribution_receipt_amount || 0), image_number: r.image_number || null, stored: true }));
    if (recs.length) await withRetry(() => supabase.from("jfc256_lines").upsert(recs, { onConflict: "sub_id" }));
    console.log(`[${i}/${pages.length}] ${img}: ${rows.length} lines, ${recs.length} stored, ${recs.filter((r) => r.memo_code === "X").length} memos`);
  }
  console.log("done");
}

async function main() {
  if (args.includes("--transfers")) return transfersPass();
  if (args.includes("--by-image")) { const k = args.indexOf("--by-image"); return byImage(args[k + 1], Number(args[k + 2])); }
  const jobs = await loadJobs((q) => q.not("min_amount", "is", null));
  const todo = jobs.filter((_, k) => k % SHARDS === SHARD).slice(0, LIMIT || undefined);
  console.log(`${todo.length} committee-cycle-lines to fetch`);
  let i = 0; let memoStored = 0;
  for (const p of todo) {
    i++;
    const rows = []; let last = null; let failed = null;
    try {
      for (let page = 0; page < 20000; page++) {
        const j = await fecPage(p.cid, p.cycle, p.line, last);
        const res = j.results || [];
        rows.push(...res);
        if (res.length < 100) break;
        if (Number(res[res.length - 1].contribution_receipt_amount || 0) < Number(p.min_amount)) break;
        last = j.pagination?.last_indexes;
        if (!last) break;
      }
    } catch (e) { failed = e.message; }
    if (failed) { console.log(`[${i}/${todo.length}] ${p.cid} ${p.cycle} ${p.line}: skipped after ${rows.length} (${failed.slice(0, 80)})`); continue; }
    const stored = await storedSubIds(rows.map((r) => String(r.sub_id)));
    // Kept: every row a stored donation carries, and every parent line a
    // memo points back to (back_reference_transaction_id), stored or not.
    const parents = new Set(rows.filter((r) => r.back_reference_transaction_id).map((r) => r.back_reference_transaction_id));
    const keep = rows.filter((r) => stored.has(String(r.sub_id)) || (String(r.memo_code || "").toUpperCase() !== "X" && parents.has(r.transaction_id)));
    const recs = keep.map((r) => ({
      sub_id: String(r.sub_id), cid: p.cid, cycle: p.cycle, form: r.filing_form || null, line: r.line_number || null,
      receipt_type: r.receipt_type || null,
      receipt_text: `${r.receipt_type_full || ""} ${r.memo_text || ""}`.trim().slice(0, 300) || null,
      memo_code: r.memo_code || null, transaction_id: r.transaction_id || null,
      back_reference_transaction_id: r.back_reference_transaction_id || null, entity_type: r.entity_type || null,
      contributor_name: r.contributor_name || null, contributor_committee_id: r.contributor_id || null,
      amount: Number(r.contribution_receipt_amount || 0), image_number: r.image_number || null, stored: stored.has(String(r.sub_id)) }));
    for (let k = 0; k < recs.length; k += 500) {
      await withRetry(() => supabase.from("jfc256_lines").upsert(recs.slice(k, k + 500), { onConflict: "sub_id" }));
    }
    await withRetry(() => supabase.from("jfc256_jobs").update({ done: true, fec_count: rows.length }).eq("cid", p.cid).eq("cycle", p.cycle).eq("line", p.line));
    const m = recs.filter((r) => r.memo_code && r.stored).length; memoStored += m;
    console.log(`[${i}/${todo.length}] ${p.cid} ${p.cycle} ${p.line}: ${rows.length} lines, ${stored.size} stored, ${m} stored memos`);
  }
  console.log(`done: ${memoStored} stored memo rows found`);
}

main().catch((e) => { console.error(e); process.exit(1); });
