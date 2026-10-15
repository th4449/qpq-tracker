#!/usr/bin/env node

// scripts/audit/dc-payer-pacs-cycle.js
//
// DC-2 reconciliation: the data center study's payer PACs (hyperscalers,
// Anthropic, the utilities) for one cycle, QPQ `donations` rows against the
// FEC committee totals endpoint. Writes docs/reports/DC2-Payer-PAC-<cycle>-
// Reconciliation.md and stamps metadata.fec_cycle_totals / fec_divergence_pct
// (the same keys scripts/audit/fec-reconciliation.js uses) on each PAC.
//
// Comparators (FEC Form 3X totals, /v1/committee/<id>/totals/?cycle=):
//   giving   QPQ Schedule B rows (type pac/party) vs fed_candidate_committee_contributions
//            + political_party_committee_contributions + other_political_committee_contributions
//            (the three lines Schedule B "CONTRIBUTIONS" disbursements roll up to)
//   receipts QPQ rows received vs receipts (itemized Schedule A only, so a
//            payroll-deduction PAC with thousands of sub-$200 donors will show a
//            gap on the receipts side that is not an ingest error; the receipts
//            comparison is reported, not enforced, for DC-2)
//
// Usage:
//   node scripts/audit/dc-payer-pacs-cycle.js --cycle 2026
//   node scripts/audit/dc-payer-pacs-cycle.js --cycle 2026 --committees C00227546,C00428623
//   node scripts/audit/dc-payer-pacs-cycle.js --cycle 2026 --dry-run   # no metadata stamps
//   node scripts/audit/dc-payer-pacs-cycle.js --cycle 2024 --no-stamp  # report only, keep the 2026 stamps

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CYCLE = parseInt(argVal("--cycle", "2026"), 10);
const DRY_RUN = args.includes("--dry-run");
// --no-stamp: write the report but leave metadata.fec_cycle_totals alone, for
// a cycle other than the one the entity's profile is reconciled on.
const NO_STAMP = DRY_RUN || args.includes("--no-stamp");
const DEFAULT_PAYERS = [
  "C00227546", // Microsoft MSVPAC
  "C00428623", // Google NetPAC
  "C00360354", // Amazon PAC
  "C00502906", // Meta Platforms PAC
  "C00323048", // Oracle PAC
  "C00946111", // Anthropic PBC PAC
  "C00960070", // NVIDIA NVPAC (registered Aug 2026, no report yet)
  "C00108209", // Dominion Energy PAC
  "C00096842", // AEP Committee for Responsible Government
  "C00083535", // Duke Energy PAC
  "C00363879", // Entergy ENPAC
  "C00144774", // Southern Company PAC
  "C00226548", // Vistra Employee PAC
  "C00793711", // Constellation Energy CEPAC (filed under its Exelon-era name)
  "C00064774", // NextEra Energy PAC
];
const COMMITTEES = (argVal("--committees", DEFAULT_PAYERS.join(","))).split(",").map((s) => s.trim()).filter(Boolean);
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", `DC2-Payer-PAC-${CYCLE}-Reconciliation.md`));
const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

async function fecTotals(committeeId) {
  const url = new URL(`${FEC_BASE}/committee/${committeeId}/totals/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("cycle", String(CYCLE));
  url.searchParams.set("per_page", "1");
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" }, signal: AbortSignal.timeout(60000) });
  await sleep(1000);
  if (!r.ok) return null;
  return ((await r.json()).results || [])[0] || null;
}

async function sumRows(filter) {
  let total = 0; let n = 0; let from = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    let q = supabase.from("donations").select("id, amount").gt("id", from).order("id").limit(1000);
    q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || !data.length) break;
    for (const r of data) { total += Number(r.amount || 0); n++; }
    from = data[data.length - 1].id;
  }
  return { total, n };
}

async function main() {
  console.log(`=== DC-2 payer PAC reconciliation, cycle ${CYCLE} ===`);
  const { data: pacs, error } = await supabase.from("entities").select("id, name, external_ids, metadata").eq("type", "pac").in("external_ids->>fec_committee_id", COMMITTEES);
  if (error) throw error;
  const byId = new Map((pacs || []).map((p) => [p.external_ids.fec_committee_id, p]));
  const rows = [];
  for (const cid of COMMITTEES) {
    const pac = byId.get(cid);
    if (!pac) { console.warn(`  ${cid}: no entity`); rows.push({ cid, name: "(no entity)", missing: true }); continue; }
    const t = await fecTotals(cid);
    const given = await sumRows((q) => q.eq("donor_id", pac.id).eq("cycle", CYCLE).neq("type", "independent_expenditure"));
    const ie = await sumRows((q) => q.eq("donor_id", pac.id).eq("cycle", CYCLE).eq("type", "independent_expenditure"));
    const recv = await sumRows((q) => q.eq("recipient_id", pac.id).eq("cycle", CYCLE));
    const fecGiving = t ? Number(t.fed_candidate_committee_contributions || 0) + Number(t.political_party_committee_contributions || 0) + Number(t.other_political_committee_contributions || 0) : null;
    const fecReceipts = t ? Number(t.receipts || 0) : null;
    const fecIe = t ? Number(t.independent_expenditures || 0) : null;
    const pct = (a, b) => (b ? Math.abs(a - b) / b * 100 : null);
    const row = {
      cid, name: pac.name, coverage: t?.coverage_end_date?.slice(0, 10) || null,
      fecGiving, fecReceipts, fecIe, fecDisb: t ? Number(t.disbursements || 0) : null,
      given: given.total, givenRows: given.n, ie: ie.total, ieRows: ie.n, recv: recv.total, recvRows: recv.n,
      givingDiv: pct(given.total, fecGiving), receiptsDiv: pct(recv.total, fecReceipts),
    };
    row.verified = row.givingDiv != null && row.givingDiv <= 10;
    rows.push(row);
    console.log(`  ${pac.name}: giving QPQ ${fmt(row.given)} (${row.givenRows}) vs FEC ${row.fecGiving == null ? "n/a" : fmt(row.fecGiving)} ${row.givingDiv == null ? "" : `(${row.givingDiv.toFixed(1)}%)`} ${row.verified ? "ok" : "FLAG"}; receipts QPQ ${fmt(row.recv)} vs FEC ${row.fecReceipts == null ? "n/a" : fmt(row.fecReceipts)}`);
    if (!NO_STAMP && t) {
      await supabase.from("entities").update({
        metadata: {
          ...(pac.metadata || {}),
          fec_verified: row.verified,
          fec_cycle_totals: { cycle: CYCLE, receipts: fecReceipts, disbursements: row.fecDisb, contributions_to_committees: fecGiving, independent_expenditures: fecIe, coverage_end_date: row.coverage, source_url: `https://www.fec.gov/data/committee/${cid}/?cycle=${CYCLE}`, fetched_at: new Date().toISOString() },
          fec_divergence_pct: { cycle: CYCLE, inflow: row.receiptsDiv, outflow: row.givingDiv, audited_at: new Date().toISOString(), basis: "Schedule B contributions vs FEC contributions to candidates/parties/committees; itemized Schedule A vs FEC receipts" },
          methodology: { ...((pac.metadata || {}).methodology || {}), given_label: `corporate PAC contributions to candidates and committees (FEC Schedule B, ${CYCLE} cycle)`, received_label: `PAC receipts (FEC Schedule A itemized, ${CYCLE} cycle)` },
        },
      }).eq("id", pac.id);
    }
  }
  const lines = [
    `# DC-2 payer PAC reconciliation, ${CYCLE} cycle (${new Date().toISOString().slice(0, 10)})`, "",
    "Generated by `scripts/audit/dc-payer-pacs-cycle.js`. QPQ giving is the sum of `donations` rows with `cycle = " + CYCLE + "` written from FEC Schedule B contribution disbursements (`fec-pac-outflows.js --cycle " + CYCLE + "`); the FEC comparator is the committee's cycle total of contributions to federal candidates, party committees and other political committees. Receipts are itemized Schedule A against FEC total receipts and are reported for context: these are payroll-deduction PACs whose small-dollar receipts are unitemized.", "",
    "| PAC | FEC id | Coverage to | QPQ giving (rows) | FEC contributions to committees | Δ% | Within 10% | QPQ receipts (rows) | FEC receipts | Δ% |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => r.missing ? `| ${r.name} | ${r.cid} | | | | | | | | |` :
      `| ${r.name} | ${r.cid} | ${r.coverage || "no report"} | ${fmt(r.given)} (${r.givenRows}) | ${r.fecGiving == null ? "—" : fmt(r.fecGiving)} | ${r.givingDiv == null ? "—" : r.givingDiv.toFixed(1)} | ${r.fecGiving == null ? "no report" : r.verified ? "yes" : "NO"} | ${fmt(r.recv)} (${r.recvRows}) | ${r.fecReceipts == null ? "—" : fmt(r.fecReceipts)} | ${r.receiptsDiv == null ? "—" : r.receiptsDiv.toFixed(1)} |`),
    "", "Label on every rendered giving figure: *corporate PAC contributions to candidates and committees (FEC Schedule B, " + CYCLE + " cycle)*.", "",
  ];
  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, lines.join("\n"));
  console.log(`\nReport: ${REPORT_OUT}`);
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
