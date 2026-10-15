#!/usr/bin/env node

// scripts/cleanup/reingest-schedule-b-voids.js
//
// Follow-up to DC-2 (2026-10-14). fec-pac-outflows.js used to store a
// voided or uncashed check — filed by the FEC as a NEGATIVE Schedule B line
// beside the re-issued positive one — as a positive row, so one gift could
// count three times. The loader now cancels each negative line against its
// earlier original (cancelVoids). This brings the stored rows of an earlier
// cycle into line with that rule, exactly rather than by description pattern:
//
//   1. For every PAC with payer-side rows in the cycle, ask the FEC whether
//      it filed any negative contribution line (one cheap call per PAC,
//      max_amount=-0.01). PACs that did, plus any passed with --committees,
//      are the affected set.
//   2. For each affected PAC, delete its payer-side Schedule B rows for the
//      cycle (source fec_pac_outflows, type != independent_expenditure) and
//      re-run processScheduleB, which re-fetches the committee's lines and
//      stores only the ones that survive void cancellation. Recipient-side
//      rows within two weeks still win the cross-filer dedup, so nothing is
//      counted twice.
//   3. Write a markdown report with per-PAC row counts before/after and a
//      reconciliation against the FEC's contributions-to-committees total.
//
// Usage:
//   node scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --detect-only
//   node scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024
//   node scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --committees C00096842,C00227546
//   node scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --committees C00428623 --only --report-out <file>
//
// Requires FEC_API_KEY in .env.local. Detection paces at ~1.5 s/call; the
// re-ingest inherits fec-pac-outflows.js's 4 s/call.

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");
const outflows = require("../ingest/fec-pac-outflows");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CYCLE = parseInt(argVal("--cycle", "2024"), 10);
const DETECT_ONLY = args.includes("--detect-only");
const EXTRA = (argVal("--committees", "")).split(",").map((s) => s.trim()).filter(Boolean);
// --only: process just the --committees list (no probe of every other PAC).
const ONLY = args.includes("--only") && EXTRA.length > 0;
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", `FEC-ScheduleB-Void-Reingest-${CYCLE}.md`));
const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

async function fec(pathname, params) {
  const url = new URL(`${FEC_BASE}${pathname}`);
  url.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" }, signal: AbortSignal.timeout(60000) });
    } catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { console.warn("  FEC rate limit — waiting 120s"); await sleep(120000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status} ${pathname}`);
    await sleep(1500);
    return r.json();
  }
}

async function negativeLines(committeeId, cycle) {
  const d = await fec("/schedules/schedule_b/", {
    committee_id: committeeId, two_year_transaction_period: cycle, disbursement_purpose_category: "CONTRIBUTIONS",
    max_amount: -0.01, per_page: 100, sort: "disbursement_amount",
  });
  const rows = d.results || [];
  return { count: d.pagination?.count ?? rows.length, total: rows.reduce((s, r) => s + Number(r.disbursement_amount || 0), 0) };
}

async function payerRows(pacId, cycle) {
  let n = 0; let total = 0; let from = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const { data, error } = await supabase.from("donations").select("id, amount").gt("id", from).order("id").limit(1000)
      .eq("donor_id", pacId).eq("cycle", cycle).neq("type", "independent_expenditure").filter("metadata->>source", "eq", "fec_pac_outflows");
    if (error) throw error;
    if (!data || !data.length) break;
    for (const r of data) { n++; total += Number(r.amount || 0); }
    from = data[data.length - 1].id;
  }
  return { n, total };
}

async function allGiving(pacId, cycle) {
  let total = 0; let from = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const { data, error } = await supabase.from("donations").select("id, amount").gt("id", from).order("id").limit(1000)
      .eq("donor_id", pacId).eq("cycle", cycle).neq("type", "independent_expenditure");
    if (error) throw error;
    if (!data || !data.length) break;
    for (const r of data) total += Number(r.amount || 0);
    from = data[data.length - 1].id;
  }
  return total;
}

async function fecGivingTotal(committeeId, cycle) {
  const d = await fec(`/committee/${committeeId}/totals/`, { cycle, per_page: 1 });
  const t = (d.results || [])[0];
  if (!t) return null;
  return { giving: Number(t.fed_candidate_committee_contributions || 0) + Number(t.political_party_committee_contributions || 0) + Number(t.other_political_committee_contributions || 0), coverage: t.coverage_end_date?.slice(0, 10) || null };
}

async function main() {
  console.log(`=== Schedule B void re-ingest, cycle ${CYCLE}${DETECT_ONLY ? " (detect only)" : ""} ===`);
  // PACs with payer-side rows in the cycle.
  const donors = new Map();
  let from = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const { data, error } = await supabase.from("donations").select("id, donor_id").gt("id", from).order("id").limit(1000)
      .eq("cycle", CYCLE).neq("type", "independent_expenditure").filter("metadata->>source", "eq", "fec_pac_outflows");
    if (error) throw error;
    if (!data || !data.length) break;
    for (const r of data) donors.set(r.donor_id, (donors.get(r.donor_id) || 0) + 1);
    from = data[data.length - 1].id;
  }
  const ids = [...donors.keys()];
  const pacs = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("entities").select("id, name, external_ids").in("id", ids.slice(i, i + 100));
    if (error) throw error;
    for (const e of data || []) if (e.external_ids?.fec_committee_id) pacs.push({ id: e.id, name: e.name, fec_id: e.external_ids.fec_committee_id });
  }
  if (ONLY) {
    const keep = pacs.filter((p) => EXTRA.includes(p.fec_id));
    pacs.length = 0; pacs.push(...keep);
  }
  console.log(`  ${pacs.length} PACs with payer-side rows in ${CYCLE}; probing the FEC for negative lines ...`);

  const affected = [];
  for (let i = 0; i < pacs.length; i++) {
    const p = pacs[i];
    let neg;
    try { neg = await negativeLines(p.fec_id, CYCLE); } catch (e) { console.warn(`  ${p.fec_id}: probe failed (${e.message})`); continue; }
    if (neg.count > 0 || EXTRA.includes(p.fec_id)) { affected.push({ ...p, negLines: neg.count, negTotal: neg.total }); }
    if ((i + 1) % 50 === 0) console.log(`  probed ${i + 1}/${pacs.length}, ${affected.length} affected so far`);
  }
  for (const cid of EXTRA) if (!affected.some((a) => a.fec_id === cid)) {
    const { data } = await supabase.from("entities").select("id, name").eq("type", "pac").filter("external_ids->>fec_committee_id", "eq", cid).limit(1).maybeSingle();
    if (data) affected.push({ id: data.id, name: data.name, fec_id: cid, negLines: 0, negTotal: 0 });
  }
  console.log(`  ${affected.length} PACs filed negative contribution lines in ${CYCLE} (${fmt(affected.reduce((s, a) => s + a.negTotal, 0))})`);
  if (DETECT_ONLY) { for (const a of affected) console.log(`    ${a.fec_id} ${a.name}: ${a.negLines} lines, ${fmt(a.negTotal)}`); return; }

  const rows = [];
  for (let i = 0; i < affected.length; i++) {
    const p = affected[i];
    console.log(`\n[${i + 1}/${affected.length}] ${p.name} (${p.fec_id}): ${p.negLines} negative lines`);
    const before = await payerRows(p.id, CYCLE);
    // Fetch every page BEFORE deleting anything. A failed page leaves the
    // PAC's stored rows untouched; it is listed in the report as skipped.
    const pacRef = { id: p.id, name: p.name, fec_id: p.fec_id };
    let fetched;
    try {
      fetched = await outflows.fetchScheduleBRows(pacRef, { cycle: CYCLE, maxPages: 80 });
    } catch (e) {
      console.error(`  ${e.message}; skipped, stored rows left as they were`);
      rows.push({ ...p, before, after: before, inserted: 0, giving: null, fecGiving: null, coverage: null, div: null, skipped: e.message });
      continue;
    }
    const { error: delErr } = await supabase.from("donations").delete()
      .eq("donor_id", p.id).eq("cycle", CYCLE).neq("type", "independent_expenditure").filter("metadata->>source", "eq", "fec_pac_outflows");
    if (delErr) { console.error(`  delete failed: ${delErr.message}`); continue; }
    outflows.takeRowErrors();
    const inserted = await outflows.storeScheduleBRows(pacRef, fetched.rows, fetched.pages, { cycle: CYCLE });
    const rowErrors = outflows.takeRowErrors();
    if (rowErrors) console.error(`  ${rowErrors} rows could not be stored after retries; re-run this PAC with --committees ${p.fec_id} --only`);
    const after = await payerRows(p.id, CYCLE);
    const giving = await allGiving(p.id, CYCLE);
    const fecT = await fecGivingTotal(p.fec_id, CYCLE);
    const div = fecT && fecT.giving ? Math.abs(giving - fecT.giving) / fecT.giving * 100 : null;
    const payerDiv = fecT && fecT.giving ? Math.abs(after.total - fecT.giving) / fecT.giving * 100 : null;
    rows.push({ ...p, before, after, inserted, rowErrors, giving, fecGiving: fecT?.giving ?? null, coverage: fecT?.coverage ?? null, div, payerDiv });
    console.log(`  payer rows ${before.n} (${fmt(before.total)}) -> ${after.n} (${fmt(after.total)}); all giving ${fmt(giving)} vs FEC ${fecT ? fmt(fecT.giving) : "n/a"} ${div == null ? "" : `(${div.toFixed(1)}%)`}`);
  }

  const lines = [
    `# Schedule B void re-ingest, ${CYCLE} cycle (${new Date().toISOString().slice(0, 10)})`, "",
    "Generated by `scripts/cleanup/reingest-schedule-b-voids.js`. PACs whose " + CYCLE + "-cycle Schedule B carries negative (voided / uncashed / returned) contribution lines had their payer-side rows deleted and re-ingested with `fec-pac-outflows.js`, which now cancels each negative line against its earlier original instead of storing both as positives. \"All giving\" is every non-IE row the PAC gave in the cycle (payer-side plus any recipient-side rows that survived the ±14-day cross-filer dedup); the FEC comparator is the committee's cycle total of contributions to federal candidates, party committees and other political committees.", "",
    "| PAC | FEC id | Negative lines (FEC) | Payer rows before | Payer rows after | FEC contributions to committees | Payer-side Δ% | All giving (QPQ) | All-giving Δ% | Coverage to |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.name} | ${r.fec_id} | ${r.negLines} (${fmt(r.negTotal)}) | ${r.before.n} (${fmt(r.before.total)}) | ${r.after.n} (${fmt(r.after.total)})${r.rowErrors ? ` ⚠ ${r.rowErrors} rows failed` : ""} | ${r.fecGiving == null ? "—" : fmt(r.fecGiving)} | ${r.payerDiv == null ? "—" : r.payerDiv.toFixed(1)} | ${r.giving == null ? "—" : fmt(r.giving)} | ${r.div == null ? "—" : r.div.toFixed(1)} | ${r.skipped ? "skipped: " + r.skipped : (r.coverage || "—")} |`),
    "",
    `Totals: ${rows.length} PACs; payer-side rows ${rows.reduce((s, r) => s + r.before.n, 0)} → ${rows.reduce((s, r) => s + r.after.n, 0)}; payer-side dollars ${fmt(rows.reduce((s, r) => s + r.before.total, 0))} → ${fmt(rows.reduce((s, r) => s + r.after.total, 0))}; ${rows.filter((r) => r.div != null && r.div <= 10).length} of ${rows.filter((r) => r.div != null).length} with an FEC total land within 10%.`, "",
  ];
  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, lines.join("\n"));
  console.log(`\nReport: ${REPORT_OUT}`);
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
