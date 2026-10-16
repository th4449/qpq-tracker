#!/usr/bin/env node

// scripts/cleanup/reconcile-schedule-e.js
//
// Brings a closed cycle's stored Schedule E (independent expenditure) rows in
// line with the loader's notice rule, line by line, without reloading rows
// that are already right.
//
// The FEC publishes one expenditure up to three times: as a 24/48-hour notice,
// as a line on the committee's periodic report, and sometimes as a memo line.
// Its own independent-expenditure total counts report lines only. Rows stored
// before fec-pac-outflows.js learned that rule (DC-3, 2026-10-14) hold the
// notice and the report line for the same spending (docs/reports/
// DC1-Dedupe-Rule-Audit.md).
//
// For each committee with stored Schedule E rows in the cycle:
//   1. Fetch every Schedule E line for the cycle (fail closed: a page error
//      skips the committee and changes nothing) and the FEC's IE total.
//   2. Keep the lines dedupeScheduleE keeps (no memo lines; notices dated on
//      or before the coverage end are superseded by report lines).
//   3. Stored rows whose fec_sub_id is not a kept line (notices, memo lines,
//      lines the FEC has since dropped) are copied to donations_superseded and
//      deleted. Kept lines missing from storage are inserted.
//   4. Guard: a committee is changed only if the kept lines land within 10% of
//      the FEC IE total, or if the change moves storage closer to it.
//
// Usage:
//   node scripts/cleanup/reconcile-schedule-e.js --cycle 2024 --dry-run
//   node scripts/cleanup/reconcile-schedule-e.js --cycle 2024 [--committees C001,C002] [--report-out file]

const fs = require("fs");
const path = require("path");

// Every network call in this process (Supabase and FEC) gets a two-minute
// timeout. A dropped Supabase connection otherwise waits forever: two runs on
// 2026-10-15 hung mid-committee with no query active on the server.
const _fetch = globalThis.fetch;
globalThis.fetch = (url, opts = {}) => _fetch(url, opts.signal ? opts : { ...opts, signal: AbortSignal.timeout(120000) });

const { supabase, sleep, requireEnv } = require("../ingest/_lib");
const outflows = require("../ingest/fec-pac-outflows");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CYCLE = parseInt(argVal("--cycle", "2024"), 10);
const DRY = args.includes("--dry-run");
const ONLY = (argVal("--committees", "")).split(",").map((s) => s.trim()).filter(Boolean);
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", `FEC-ScheduleE-Reconcile-${CYCLE}${DRY ? "-dry-run" : ""}.md`));
const MIN_AMOUNT = 200; // the loader's floor
const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
const pct = (a, b) => (b ? (Math.abs(a - b) / b) * 100 : null);
const ZERO = "00000000-0000-0000-0000-000000000000";

async function fecTotals(committeeId) {
  const url = new URL(`https://api.open.fec.gov/v1/committee/${committeeId}/totals/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("cycle", String(CYCLE));
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(60000) }); }
    catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { console.warn("  FEC rate limit, waiting 120s"); await sleep(120000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status} totals ${committeeId}`);
    await sleep(1500);
    const t = ((await r.json()).results || [])[0];
    if (!t) return null;
    return { ie: Number(t.independent_expenditures || 0), coverage: (t.coverage_end_date || "").slice(0, 10) || null };
  }
}

async function withRetry(fn, tries = 5) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= tries - 1) throw e; await sleep(5000 * (i + 1)); }
  }
}

async function storedRows(donorId) {
  const rows = []; let from = ZERO;
  for (;;) {
    const { data, error } = await supabase.from("donations").select("id, amount, metadata->>fec_sub_id")
      .eq("donor_id", donorId).eq("cycle", CYCLE).eq("type", "independent_expenditure")
      .filter("metadata->>source", "eq", "fec_pac_outflows").gt("id", from).order("donor_id").order("id").limit(1000);
    // Ordering by donor_id first keeps the planner on the donor_id index; ordering by id
    // alone made it walk the whole table in primary-key order (minutes per committee).
    if (error) throw error;
    if (!data || !data.length) break;
    rows.push(...data); from = data[data.length - 1].id;
  }
  return rows;
}

async function archive(ids, reason) {
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data, error } = await supabase.from("donations").select("*").in("id", chunk);
    if (error) throw error;
    const now = new Date().toISOString();
    const { error: e2 } = await supabase.from("donations_superseded").upsert(
      data.map((r) => ({ ...r, superseded_at: now, superseded_reason: reason })), { onConflict: "id", ignoreDuplicates: true });
    if (e2) throw e2;
    const { error: e3 } = await supabase.from("donations").delete().in("id", data.map((r) => r.id));
    if (e3) throw e3;
  }
}

async function committees() {
  if (ONLY.length) {
    // Named committees: look them up directly instead of scanning every stored row.
    const { data, error } = await supabase.from("entities").select("id, name, external_ids")
      .in("external_ids->>fec_committee_id", ONLY);
    if (error) throw error;
    return (data || []).map((e) => ({ id: e.id, name: e.name, fec_id: e.external_ids?.fec_committee_id || null }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }
  const donors = new Set(); let from = ZERO;
  for (;;) {
    const { data, error } = await supabase.from("donations").select("id, donor_id").eq("cycle", CYCLE)
      .eq("type", "independent_expenditure").filter("metadata->>source", "eq", "fec_pac_outflows").gt("id", from).order("id").limit(1000);
    if (error) throw error;
    if (!data || !data.length) break;
    for (const r of data) donors.add(r.donor_id);
    from = data[data.length - 1].id;
  }
  const ids = [...donors]; const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("entities").select("id, name, external_ids").in("id", ids.slice(i, i + 100));
    if (error) throw error;
    for (const e of data) out.push({ id: e.id, name: e.name, fec_id: e.external_ids?.fec_committee_id || null });
  }
  return out.filter((c) => !ONLY.length || ONLY.includes(c.fec_id)).sort((a, b) => a.name.localeCompare(b.name));
}

async function main() {
  console.log(`=== Schedule E reconcile, cycle ${CYCLE}${DRY ? " (dry run)" : ""} ===`);
  const list = await withRetry(() => committees());
  console.log(`  ${list.length} committees with stored Schedule E rows`);
  const report = [];
  let i = 0;
  for (const c of list) {
    i++;
    console.log(`\n[${i}/${list.length}] ${c.name} (${c.fec_id || "no FEC id"})`);
    let stored;
    try { stored = await withRetry(() => storedRows(c.id)); }
    catch (e) { report.push({ name: c.name, fec: c.fec_id, storedN: 0, storedSum: 0, status: `skipped: stored-row read failed (${String(e.message || e).slice(0, 60)})` }); console.log("  skipped: stored-row read failed"); continue; }
    const storedSum = stored.reduce((s, r) => s + Number(r.amount || 0), 0);
    const row = { name: c.name, fec: c.fec_id, storedN: stored.length, storedSum };
    if (!c.fec_id) { row.status = "skipped: no FEC committee id"; report.push(row); console.log(`  ${row.status}`); continue; }
    let fetched; let totals;
    try {
      fetched = await outflows.fetchAllScheduleE(c.fec_id, CYCLE, 1000);
      totals = await fecTotals(c.fec_id);
    } catch (e) { row.status = `skipped: ${e.message.slice(0, 80)}`; report.push(row); console.log(`  ${row.status}`); continue; }
    const coverage = totals?.coverage && totals.coverage >= `${CYCLE}-12-31` ? `${CYCLE}-12-31` : totals?.coverage || null;
    const { kept, dropped } = outflows.dedupeScheduleE(fetched.rows, coverage);
    const keptBig = kept.filter((r) => Math.abs(Number(r.expenditure_amount || 0)) >= MIN_AMOUNT);
    const keptIds = new Set(keptBig.map((r) => String(r.sub_id)));
    const keptSum = kept.reduce((s, r) => s + Math.abs(Number(r.expenditure_amount || 0)), 0);
    const storedIds = new Set(stored.map((r) => String(r.fec_sub_id)));
    const toArchive = stored.filter((r) => !keptIds.has(String(r.fec_sub_id)));
    const toInsert = keptBig.filter((r) => !storedIds.has(String(r.sub_id)));
    const afterSum = storedSum - toArchive.reduce((s, r) => s + Number(r.amount || 0), 0) + toInsert.reduce((s, r) => s + Math.abs(Number(r.expenditure_amount || 0)), 0);
    Object.assign(row, { fecIe: totals?.ie ?? null, lines: fetched.rows.length, keptN: kept.length, keptSum, droppedNotices: dropped.noticeCovered + dropped.noticeMatched, droppedMemo: dropped.memo,
      archiveN: toArchive.length, archiveSum: toArchive.reduce((s, r) => s + Number(r.amount || 0), 0), insertN: toInsert.length, insertSum: toInsert.reduce((s, r) => s + Math.abs(Number(r.expenditure_amount || 0)), 0), afterSum });
    const before = pct(storedSum, row.fecIe); const after = pct(afterSum, row.fecIe);
    const ok = row.fecIe && (after <= 10 || after < before);
    if (fetched.rows.length === 0 && stored.length > 0) row.status = "held: FEC returned no lines";
    else if (!ok) row.status = "held: change would not move storage toward the FEC total";
    else if (!toArchive.length && !toInsert.length) row.status = "already reconciled";
    else if (DRY) row.status = "would change";
    else {
      await withRetry(() => archive(toArchive.map((r) => r.id), `reconcile-schedule-e ${CYCLE}: stored line is not a kept periodic-report line (24/48-hour notice, memo line, or a line the FEC no longer carries)`));
      let ins = 0;
      for (const l of toInsert) {
        const rid = await outflows.findOrCreateRecipient({ fec_committee_id: null, fec_candidate_id: l.candidate_id || null, recipient_name: l.candidate_name || null, type_hint: "person" });
        if (rid && await outflows.insertIndependentExpenditure(l, c.id, rid, CYCLE)) ins++;
      }
      row.inserted = ins;
      row.status = "changed";
    }
    report.push(row);
    console.log(`  stored ${stored.length} (${fmt(storedSum)}); FEC IE ${fmt(row.fecIe)}; kept ${kept.length} (${fmt(keptSum)}); archive ${row.archiveN} (${fmt(row.archiveSum)}), insert ${row.insertN} (${fmt(row.insertSum)}); after ${fmt(afterSum)} (${after == null ? "—" : after.toFixed(1)}% vs FEC) -> ${row.status}`);
  }
  const sum = (k, f = () => true) => report.filter(f).reduce((s, r) => s + (r[k] || 0), 0);
  const acted = (r) => r.status === "changed" || r.status === "would change";
  const md = [
    `# Schedule E reconcile, ${CYCLE} cycle (${new Date().toISOString().slice(0, 10)})${DRY ? " — dry run" : ""}`, "",
    "Generated by `scripts/cleanup/reconcile-schedule-e.js`. For each committee with stored Schedule E rows, every FEC line for the cycle was fetched; memo lines and 24/48-hour notices superseded by a periodic report line were dropped (the FEC's own rule for its IE total). Stored rows that are not a kept report line were archived to `donations_superseded`; kept lines missing from storage were inserted. Lines under $200 are not stored by the loader. Every figure is *independent expenditures (FEC Schedule E, " + CYCLE + " cycle)*.", "",
    "| Committee | FEC id | FEC IE total | Stored before (rows) | Δ% before | Archived (rows) | Inserted (rows) | Stored after | Δ% after | Status |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...report.map((r) => `| ${r.name} | ${r.fec || "—"} | ${r.fecIe == null ? "—" : fmt(r.fecIe)} | ${fmt(r.storedSum)} (${r.storedN}) | ${pct(r.storedSum, r.fecIe)?.toFixed(1) ?? "—"} | ${r.archiveN == null ? "—" : `${fmt(r.archiveSum)} (${r.archiveN})`} | ${r.insertN == null ? "—" : `${fmt(r.insertSum)} (${r.insertN})`} | ${r.afterSum == null ? "—" : fmt(r.afterSum)} | ${r.afterSum == null ? "—" : pct(r.afterSum, r.fecIe)?.toFixed(1) ?? "—"} | ${r.status} |`),
    "",
    `Totals: ${report.length} committees; stored before ${fmt(sum("storedSum"))}; ${DRY ? "would archive" : "archived"} ${sum("archiveN", acted)} rows (${fmt(sum("archiveSum", acted))}) and ${DRY ? "would insert" : "inserted"} ${sum("insertN", acted)} (${fmt(sum("insertSum", acted))}) across ${report.filter(acted).length} committees; ${report.filter((r) => r.status.startsWith("held") || r.status.startsWith("skipped")).length} held or skipped.`,
  ];
  fs.writeFileSync(REPORT_OUT, md.join("\n") + "\n");
  console.log(`\nReport: ${REPORT_OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
