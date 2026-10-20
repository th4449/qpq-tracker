#!/usr/bin/env node

// scripts/ingest/fec-jfc-transfers.js
//
// Migration 256, rule B support (2026-10-19). Loads the transfers a joint
// fundraising committee (JFC) made to each participant, as the participant
// filed them on Schedule A (receipt type 18G, or 30G-32G into a party's
// special accounts), for the JFC-participant-cycle pairs in jfc256_b_pairs.
//
// Why: the individual-donor loader stored each donor's memo share of a JFC
// transfer at the participant, next to the donor's own gift to the JFC. Rule B
// archives those shares, but for most participants the JFC's transfer itself
// was never loaded, so the money would vanish from the participant's receipts.
// Loading the transfers first keeps the participant whole: the FEC counts the
// transfer, not the shares.
//
// Rows go through fec-pac-inflows.js's own committee lookup and insertReceipt
// (source fec_pac_inflows, deduped on sub_id and against the JFC's Schedule B
// copy by insertDonationDeduped). Memo lines are skipped by
// _lib.nonContributionReason. Each pair records what the FEC filed
// (fec_lines_amt) and what was stored (loaded_amt).
//
// Usage: node scripts/ingest/fec-jfc-transfers.js [--limit N] [--shard i/n] [--dry-run]

const _fetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _fetch(url, opts.signal ? opts : { ...opts, signal: AbortSignal.timeout(120000) });

const { supabase, sleep, requireEnv, nonContributionReason } = require("./_lib");
const { findOrCreateCommittee, insertReceipt } = require("./fec-pac-inflows");
const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;
const [SHARD, SHARDS] = args.includes("--shard") ? args[args.indexOf("--shard") + 1].split("/").map(Number) : [0, 1];
const DRY_RUN = args.includes("--dry-run");
// Where participants file JFC transfers: transfers from affiliated/authorized
// committees (F3X-12, F3-12, F3P-18) and party special accounts (F3X-17).
const TRANSFER_LINES = ["F3X-12", "F3-12", "F3P-18", "F3X-17"];

async function fecPage(rcid, jcid, cycle, page, line = null) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  u.searchParams.set("api_key", FEC_API_KEY);
  u.searchParams.set("committee_id", rcid);
  u.searchParams.set("contributor_id", jcid);
  u.searchParams.set("two_year_transaction_period", String(cycle));
  u.searchParams.set("per_page", "100");
  if (line) u.searchParams.set("line_number", line);
  if (page) { u.searchParams.set("last_index", page.last_index); if (page.last_contribution_receipt_date) u.searchParams.set("last_contribution_receipt_date", page.last_contribution_receipt_date); }
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(u, { headers: { Accept: "application/json" } }); }
    catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { await sleep(60000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status}`);
    await sleep(1100);
    return r.json();
  }
}

async function main() {
  const { data: pairs, error } = await supabase.from("jfc256_b_pairs")
    .select("jfc_cid, recipient_cid, cycle, recipient_id, fec_total").eq("done", false).order("fec_total", { ascending: false }).limit(5000);
  if (error) throw error;
  const todo = pairs.filter((_, k) => k % SHARDS === SHARD).slice(0, LIMIT || undefined);
  console.log(`${todo.length} JFC-participant-cycles${DRY_RUN ? " (dry run)" : ""}`);
  let i = 0; let total = 0;
  for (const p of todo) {
    i++;
    // The whole-committee query times out at the FEC on the largest filers
    // (Harris for President, Trump for President); asked one transfer line at
    // a time it answers.
    const fetchAll = async (line) => {
      const out = []; let last = null;
      for (let k = 0; k < 200; k++) {
        const j = await fecPage(p.recipient_cid, p.jfc_cid, p.cycle, last, line);
        out.push(...(j.results || []));
        if ((j.results || []).length < 100) break;
        last = j.pagination?.last_indexes; if (!last) break;
      }
      return out;
    };
    let rows;
    try { rows = await fetchAll(null); }
    catch (e) {
      try {
        rows = [];
        for (const line of TRANSFER_LINES) rows.push(...await fetchAll(line));
      } catch (e2) { console.log(`[${i}/${todo.length}] ${p.jfc_cid} -> ${p.recipient_cid} ${p.cycle}: skipped (${e2.message.slice(0, 60)})`); continue; }
    }
    const transfers = rows.filter((r) => !nonContributionReason(r) && String(r.memo_code || "").toUpperCase() !== "X");
    const fecAmt = transfers.reduce((s, r) => s + Number(r.contribution_receipt_amount || 0), 0);
    let n = 0; let amt = 0;
    if (transfers.length) {
      const donorId = DRY_RUN ? null : await findOrCreateCommittee(transfers[0]);
      if (!DRY_RUN && !donorId) { console.log(`[${i}/${todo.length}] ${p.jfc_cid}: no donor entity`); continue; }
      for (const r of transfers) {
        const ok = await insertReceipt(r, donorId, p.recipient_id, DRY_RUN, p.cycle);
        if (ok) { n++; amt += Math.abs(Number(r.contribution_receipt_amount || 0)); }
      }
    }
    if (!DRY_RUN) {
      const { error: upErr } = await supabase.from("jfc256_b_pairs").update({ done: true, loaded_n: n, loaded_amt: amt, fec_lines_amt: fecAmt })
        .eq("jfc_cid", p.jfc_cid).eq("recipient_cid", p.recipient_cid).eq("cycle", p.cycle);
      if (upErr) throw upErr;
    }
    total += amt;
    console.log(`[${i}/${todo.length}] ${p.jfc_cid} -> ${p.recipient_cid} ${p.cycle}: ${transfers.length} transfers $${Math.round(fecAmt)} (FEC Schedule B total $${Math.round(p.fec_total)}), ${n} stored or already present`);
  }
  console.log(`done: $${Math.round(total)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
