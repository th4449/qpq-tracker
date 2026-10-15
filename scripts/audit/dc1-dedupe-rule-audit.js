#!/usr/bin/env node

// scripts/audit/dc1-dedupe-rule-audit.js
//
// Estimates what migration 209's type-only dedupe step removed (2026-10-15).
// 209 merged person twins and, in Block 3, deleted any twin-side donation that
// shared (donor, recipient, amount, date, type) with another row in the merge
// family, line ids notwithstanding. 209 kept no deletion log, so the loss is
// reconstructed against the FEC: for a random sample of 2024 Schedule E rows
// now on 209's canonical persons, count the FEC's periodic-report lines with
// the same committee, candidate, date and amount, and compare with what is
// stored for that tuple. A shortfall at a tuple that still has a surviving row
// is attributable to the merge (the loader stored every line it fetched, and a
// page cap cannot cut between two lines of identical amount). With --restore,
// missing report lines are stored again (insertDonationDeduped, so an existing
// notice row for the same tuple is updated rather than duplicated).
//
// Usage:
//   node scripts/audit/dc1-dedupe-rule-audit.js --sample 150 [--restore] [--all]

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv, insertDonationDeduped } = require("../ingest/_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const SAMPLE = parseInt(argVal("--sample", "150"), 10);
const ALL = args.includes("--all");
const RESTORE = args.includes("--restore");
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", "DC1-Dedupe-Rule-Audit.md"));
const fmt = (n) => "$" + Math.round(n || 0).toLocaleString("en-US");

async function fec(params) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_e/");
  u.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(u, { signal: AbortSignal.timeout(90000) }); } catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { await sleep(120000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status}`);
    await sleep(1300);
    return r.json();
  }
}

(async () => {
  // Distinct (donor, recipient, date, amount, committee id, candidate id) tuples, 2024 IE on 209 canonicals.
  const { data: canon } = await supabase.from("dc1_merge_pairs").select("canon_id, reason").limit(5000);
  const canonIds = [...new Set((canon || []).filter((c) => !/migration 202/.test(c.reason)).map((c) => c.canon_id))];
  const tuples = new Map();
  for (let i = 0; i < canonIds.length; i += 100) {
    let from = "00000000-0000-0000-0000-000000000000";
    for (;;) {
      const { data, error } = await supabase.from("donations").select("id, donor_id, recipient_id, amount, date, metadata")
        .in("recipient_id", canonIds.slice(i, i + 100)).eq("type", "independent_expenditure").eq("cycle", 2024)
        .filter("metadata->>source", "eq", "fec_pac_outflows").gt("id", from).order("id").limit(1000);
      if (error) throw error;
      if (!data || !data.length) break;
      for (const d of data) {
        const cand = d.metadata?.fec_candidate_id; if (!cand) continue;
        const k = `${d.donor_id}|${d.recipient_id}|${d.date}|${Number(d.amount).toFixed(2)}`;
        const t = tuples.get(k) || { donor_id: d.donor_id, recipient_id: d.recipient_id, date: d.date, amount: Number(d.amount), cand, stored: 0, subs: new Set() };
        t.stored++; if (d.metadata?.fec_sub_id) t.subs.add(String(d.metadata.fec_sub_id));
        tuples.set(k, t);
      }
      from = data[data.length - 1].id;
    }
  }
  const donorIds = [...new Set([...tuples.values()].map((t) => t.donor_id))];
  const cid = new Map();
  for (let i = 0; i < donorIds.length; i += 100) {
    const { data } = await supabase.from("entities").select("id, name, external_ids").in("id", donorIds.slice(i, i + 100));
    for (const e of data || []) cid.set(e.id, { cid: e.external_ids?.fec_committee_id, name: e.name });
  }
  let pool = [...tuples.values()].filter((t) => cid.get(t.donor_id)?.cid);
  const population = pool.length;
  if (!ALL) { for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; } pool = pool.slice(0, SAMPLE); }
  console.log(`${population} tuples in scope; checking ${pool.length}`);

  const results = [];
  for (const t of pool) {
    const c = cid.get(t.donor_id);
    const d = await fec({ committee_id: c.cid, candidate_id: t.cand, min_date: t.date, max_date: t.date, min_amount: t.amount, max_amount: t.amount, per_page: 100 });
    const lines = (d.results || []).filter((r) => Math.abs(Number(r.expenditure_amount) - t.amount) < 0.005 && String(r.expenditure_date || "").slice(0, 10) === t.date);
    const reportLines = lines.filter((r) => !r.is_notice && String(r.memo_code || "").toUpperCase() !== "X");
    const missing = reportLines.filter((r) => !t.subs.has(String(r.sub_id)));
    const shortfall = Math.max(0, reportLines.length - t.stored);
    const noticeSubs = new Set(lines.filter((r) => r.is_notice).map((r) => String(r.sub_id)));
    const reportSubs = new Set(reportLines.map((r) => String(r.sub_id)));
    const storedKinds = [...t.subs].map((sid) => (reportSubs.has(sid) ? "report" : noticeSubs.has(sid) ? "notice" : "absent"));
    results.push({ ...t, pac: c.name, cid: c.cid, fecReport: reportLines.length, fecNotice: lines.length - reportLines.length, shortfall, missing, storedKinds });
    if (RESTORE && shortfall > 0) {
      for (const r of missing.slice(0, shortfall)) {
        const res = await insertDonationDeduped({
          donor_id: t.donor_id, recipient_id: t.recipient_id, amount: t.amount, date: t.date, cycle: 2024, type: "independent_expenditure",
          source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${c.cid}&candidate_id=${t.cand}`,
          metadata: { source: "fec_pac_outflows", schedule: "E", fec_sub_id: r.sub_id || null, fec_image_number: r.image_number || null, fec_transaction_id: r.transaction_id || null,
            support_oppose: r.support_oppose_indicator || null, fec_is_notice: false, fec_filing_form: r.filing_form || null, fec_report_type: r.report_type || null,
            fec_candidate_id: t.cand, fec_candidate_name: r.candidate_name || null, fec_expenditure_date: r.expenditure_date || null, restored_by: "dc1-dedupe-rule-audit (209 type-only dedupe)" },
        });
        console.log(`  restored ${c.cid} -> ${t.cand} ${t.date} ${fmt(t.amount)}: ${res}`);
      }
    }
  }
  const short = results.filter((r) => r.shortfall > 0);
  const lostRows = short.reduce((s, r) => s + r.shortfall, 0);
  const lostAmt = short.reduce((s, r) => s + r.shortfall * r.amount, 0);
  const over = results.filter((r) => r.stored > r.fecReport);
  const scale = ALL ? 1 : population / pool.length;
  const kinds = over.flatMap((r) => r.storedKinds).reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
  const lines = [
    `# Audit of the type-only dedupe in migration 209 (${new Date().toISOString().slice(0, 10)})`, "",
    "Generated by `scripts/audit/dc1-dedupe-rule-audit.js`. 209 kept no deletion log, so its losses are reconstructed against the FEC. " + (ALL ? "Every" : `A random sample of ${pool.length} of the ${population}`) + " (committee, candidate, date, amount) tuples among 2024 Schedule E rows now on 209's canonical persons was checked against the FEC's periodic-report lines (24/48-hour notices and memo lines excluded).", "",
    "| | Count |", "|---|---|",
    `| Tuples checked | ${results.length} |`,
    `| Tuples where the FEC has more report lines than are stored (shortfall) | ${short.length} |`,
    `| Missing lines / dollars in the checked tuples | ${lostRows} / ${fmt(lostAmt)} |`,
    ALL ? "" : `| Projected over all ${population} tuples | about ${Math.round(lostRows * scale)} lines, ${fmt(lostAmt * scale)} |`,
    `| Tuples where more rows are stored than FEC report lines (notice + report pairs still both stored) | ${over.length} (${over.reduce((s, r) => s + r.stored - r.fecReport, 0)} extra rows, ${fmt(over.reduce((s, r) => s + (r.stored - r.fecReport) * r.amount, 0))}) |`,
    `| Stored line kinds in the over-stored tuples (FEC sub_id lookup) | ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(", ")} |`,
    ALL ? "" : `| Projected extra rows over all ${population} tuples | about ${Math.round(over.reduce((s, r) => s + r.stored - r.fecReport, 0) * scale)} rows, ${fmt(over.reduce((s, r) => s + (r.stored - r.fecReport) * r.amount, 0) * scale)} |`,
    RESTORE ? `| Restored in this run | ${lostRows} lines |` : "",
    "",
    "## Shortfalls", "", "| PAC | Candidate id | Date | Amount | FEC report lines | Stored | Missing |", "|---|---|---|---|---|---|---|",
    ...short.map((r) => `| ${r.pac} | ${r.cand} | ${r.date} | ${fmt(r.amount)} | ${r.fecReport} | ${r.stored} | ${r.shortfall} |`),
    "",
  ].filter((l) => l !== "");
  fs.writeFileSync(REPORT_OUT, lines.join("\n") + "\n");
  console.log(JSON.stringify({ checked: results.length, population, shortTuples: short.length, lostRows, lostAmt: Math.round(lostAmt), projectedRows: Math.round(lostRows * scale), projectedAmt: Math.round(lostAmt * scale), overTuples: over.length, kinds }));
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
