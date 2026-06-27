#!/usr/bin/env node

// scripts/audit/fec-reconciliation.js
//
// P7-T1. For every PAC with a FEC committee ID, fetch the FEC cycle
// totals via the FEC API and compare against the QPQ-tracked inflows
// and outflows in our database. Flag any PAC whose divergence exceeds
// 10 percent on either side. Emit a CSV and a markdown summary.
//
// Also updates each PAC's metadata.fec_verified flag (true when
// inflow and outflow divergence both under 10 percent), and stamps
// metadata.fec_divergence_pct and metadata.fec_cycle_totals so the
// entity profile can render the verification badge and methodology
// disclosure.
//
// Usage:
//   node scripts/audit/fec-reconciliation.js                      # all PACs, cycle 2024
//   node scripts/audit/fec-reconciliation.js --cycle 2024
//   node scripts/audit/fec-reconciliation.js --top 25             # top 25 by outflow only
//   node scripts/audit/fec-reconciliation.js --dry-run            # don't write DB
//
// Requires FEC_API_KEY in .env.local. Rate-limited at 800 calls per
// hour with API key, so we sleep 5 seconds between calls to stay
// under the cap. 698 PACs takes ~60 minutes.

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const SLEEP_MS = 5000;

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const cycle = parseInt(argVal("--cycle") || "2024", 10);
const top = argVal("--top") ? parseInt(argVal("--top"), 10) : null;
const dryRun = args.includes("--dry-run");

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);


// ---------------------------------------------------------------------------
// Fetch FEC cycle totals for a committee. Returns { receipts, disbursements }
// or null on failure.
// ---------------------------------------------------------------------------
async function fetchFecTotals(committeeId, cycle) {
  const url = new URL(`${FEC_BASE}/committee/${committeeId}/totals/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("cycle", String(cycle));
  url.searchParams.set("per_page", "1");
  try {
    const r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) return null;
    const payload = await r.json();
    const row = (payload.results || [])[0];
    if (!row) return null;
    return {
      receipts: Number(row.receipts || 0),
      disbursements: Number(row.disbursements || 0),
      contributions: Number(row.individual_contributions || 0),
      transfers_from_affiliated: Number(row.transfers_from_affiliated_party || 0),
      independent_expenditures: Number(row.independent_expenditures || 0),
    };
  } catch (e) {
    console.warn(`  fetch error for ${committeeId}: ${e.message?.slice(0, 100)}`);
    return null;
  } finally {
    await sleep(SLEEP_MS);
  }
}


// ---------------------------------------------------------------------------
// Compute divergence percent. Returns a positive number even if QPQ
// is over FEC (which can happen due to multi-cycle ingest accidentally
// counting prior-cycle donations).
// ---------------------------------------------------------------------------
function divergencePct(qpq, fec) {
  if (!fec) return null;
  return Math.abs(qpq - fec) / fec * 100;
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== FEC reconciliation audit ===");
  console.log(`  Cycle: ${cycle}`);
  console.log(`  Dry run: ${dryRun}`);
  console.log(`  Sleep between calls: ${SLEEP_MS}ms\n`);

  // Pull all PACs with FEC committee IDs (include metadata for merge)
  console.log("  Loading PACs from database...");
  const { data: pacs } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "pac")
    .filter("external_ids->>fec_committee_id", "neq", "")
    .limit(2000);
  if (!pacs) {
    console.error("Failed to load PACs");
    return;
  }

  // Filter to valid FEC committee IDs
  const validPacs = pacs.filter((p) => {
    const cid = p.external_ids?.fec_committee_id;
    return cid && /^C\d{8}$/.test(cid);
  });
  console.log(`  Found ${pacs.length} PACs, ${validPacs.length} with valid FEC IDs`);

  // Aggregate QPQ donation totals via RPC in batches of 100 to avoid
  // Supabase statement timeout. Uses aggregate_pac_donation_totals
  // (migration 095) which does two indexed scans of the donations
  // table with GROUP BY per batch.
  const pacIds = validPacs.map((p) => p.id);
  const BATCH_SIZE = 100;
  const aggMap = new Map();
  const totalBatches = Math.ceil(pacIds.length / BATCH_SIZE);
  console.log(`  Aggregating QPQ donation totals for cycle ${cycle} (${totalBatches} batches of ${BATCH_SIZE})...`);
  for (let b = 0; b < totalBatches; b++) {
    const batch = pacIds.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
    process.stdout.write(`    Batch ${b + 1}/${totalBatches} (${batch.length} PACs)...`);
    const { data: aggData, error: aggError } = await supabase.rpc(
      "aggregate_pac_donation_totals",
      { pac_ids: batch, p_cycle: cycle },
    );
    if (aggError) {
      console.error(` FAILED: ${aggError.message}`);
      continue;
    }
    for (const row of aggData || []) {
      aggMap.set(row.entity_id, {
        inflows: Number(row.total_inflows || 0),
        outflows: Number(row.total_outflows || 0),
      });
    }
    process.stdout.write(` done (${aggData?.length || 0} results)\n`);
  }
  console.log(`  Aggregated totals for ${aggMap.size} PACs`);

  // Build targets array
  const targets = validPacs.map((pac) => {
    const totals = aggMap.get(pac.id) || { inflows: 0, outflows: 0 };
    return {
      id: pac.id,
      name: pac.name,
      fec_id: pac.external_ids.fec_committee_id,
      qpq_inflows: totals.inflows,
      qpq_outflows: totals.outflows,
    };
  });

  // Optional --top filter by tracked outflow
  let queue = targets.sort((a, b) => b.qpq_outflows - a.qpq_outflows);
  if (top) queue = queue.slice(0, top);
  console.log(`  ${queue.length} PACs to reconcile\n`);

  // Build a lookup for original PAC metadata (for merge during update)
  const pacMetaMap = new Map();
  for (const p of pacs) {
    pacMetaMap.set(p.id, p.metadata || {});
  }

  // Fetch FEC totals and compare
  const rows = [];
  for (let i = 0; i < queue.length; i++) {
    const pac = queue[i];
    process.stdout.write(`[${i + 1}/${queue.length}] ${pac.name} (${pac.fec_id}) `);
    const totals = await fetchFecTotals(pac.fec_id, cycle);
    if (!totals) {
      process.stdout.write("(no FEC data)\n");
      rows.push({
        ...pac,
        fec_receipts: null,
        fec_disbursements: null,
        inflow_divergence_pct: null,
        outflow_divergence_pct: null,
        fec_verified: false,
        status: "no_fec_data",
      });
      continue;
    }
    const inflowDiv = divergencePct(pac.qpq_inflows, totals.receipts);
    const outflowDiv = divergencePct(pac.qpq_outflows, totals.disbursements);
    const verified =
      inflowDiv !== null && outflowDiv !== null &&
      inflowDiv < 10 && outflowDiv < 10;
    process.stdout.write(
      `qpq ${fmt(pac.qpq_inflows)}/${fmt(pac.qpq_outflows)} ` +
      `vs fec ${fmt(totals.receipts)}/${fmt(totals.disbursements)} ` +
      `div ${inflowDiv?.toFixed(0)}%/${outflowDiv?.toFixed(0)}% ` +
      `${verified ? "verified" : "FLAG"}\n`,
    );
    rows.push({
      ...pac,
      fec_receipts: totals.receipts,
      fec_disbursements: totals.disbursements,
      inflow_divergence_pct: inflowDiv,
      outflow_divergence_pct: outflowDiv,
      fec_verified: verified,
      status: verified ? "verified" : "divergent",
    });

    // Stamp DB — merge with existing metadata instead of replacing
    if (!dryRun) {
      const existingMeta = pacMetaMap.get(pac.id) || {};
      await supabase.from("entities")
        .update({
          metadata: {
            ...existingMeta,
            fec_verified: verified,
            fec_divergence_pct: {
              inflow: inflowDiv,
              outflow: outflowDiv,
              cycle: cycle,
              audited_at: new Date().toISOString(),
            },
            fec_cycle_totals: {
              cycle: cycle,
              receipts: totals.receipts,
              disbursements: totals.disbursements,
              source_url: `https://www.fec.gov/data/committee/${pac.fec_id}/`,
            },
          },
        })
        .eq("id", pac.id);
    }
  }

  // Write CSV + markdown
  const outDir = path.resolve(__dirname, "..", "..", "docs", "reports");
  fs.mkdirSync(outDir, { recursive: true });

  const csv = [
    "name,fec_id,qpq_inflows,fec_receipts,inflow_div_pct,qpq_outflows,fec_disbursements,outflow_div_pct,verified,status",
    ...rows.map((r) =>
      [
        JSON.stringify(r.name),
        r.fec_id,
        r.qpq_inflows.toFixed(0),
        r.fec_receipts?.toFixed(0) ?? "",
        r.inflow_divergence_pct?.toFixed(1) ?? "",
        r.qpq_outflows.toFixed(0),
        r.fec_disbursements?.toFixed(0) ?? "",
        r.outflow_divergence_pct?.toFixed(1) ?? "",
        r.fec_verified ? "true" : "false",
        r.status,
      ].join(","),
    ),
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "QPQ-FEC-Reconciliation.csv"), csv);

  // Build markdown summary
  const verified = rows.filter((r) => r.fec_verified);
  const divergent = rows.filter((r) => r.status === "divergent");
  const missing = rows.filter((r) => r.status === "no_fec_data");
  const worstInflow = [...divergent]
    .filter((r) => r.inflow_divergence_pct !== null)
    .sort((a, b) => (b.inflow_divergence_pct || 0) - (a.inflow_divergence_pct || 0))
    .slice(0, 15);
  const worstOutflow = [...divergent]
    .filter((r) => r.outflow_divergence_pct !== null)
    .sort((a, b) => (b.outflow_divergence_pct || 0) - (a.outflow_divergence_pct || 0))
    .slice(0, 15);

  const md = [
    "# QPQ-FEC reconciliation report",
    "",
    `Generated ${new Date().toISOString().slice(0, 10)} for cycle ${cycle}.`,
    "",
    "## Summary",
    "",
    `- PACs audited: ${rows.length}`,
    `- Verified (under 10% divergence on both sides): ${verified.length}`,
    `- Divergent (over 10% on either side): ${divergent.length}`,
    `- No FEC data available: ${missing.length}`,
    "",
    "## Top 15 inflow divergences",
    "",
    "| PAC | QPQ tracked | FEC cycle receipts | Divergence |",
    "|---|---:|---:|---:|",
    ...worstInflow.map((r) =>
      `| ${r.name} | ${fmt(r.qpq_inflows)} | ${fmt(r.fec_receipts)} | ${r.inflow_divergence_pct.toFixed(0)}% |`,
    ),
    "",
    "## Top 15 outflow divergences",
    "",
    "| PAC | QPQ tracked | FEC cycle disbursements | Divergence |",
    "|---|---:|---:|---:|",
    ...worstOutflow.map((r) =>
      `| ${r.name} | ${fmt(r.qpq_outflows)} | ${fmt(r.fec_disbursements)} | ${r.outflow_divergence_pct.toFixed(0)}% |`,
    ),
    "",
    "## Verified PACs",
    "",
    `${verified.length} PACs reconcile within 10% on both inflows and disbursements against their FEC cycle totals. These rows have metadata.fec_verified = true and render the verified badge on their entity profile.`,
    "",
    "## Methodology",
    "",
    "For each PAC with a FEC committee ID set on the entity row, the script:",
    "",
    `1. Sums QPQ-tracked inflow donations (recipient_id = PAC) for cycle ${cycle}.`,
    `2. Sums QPQ-tracked outflow donations (donor_id = PAC) for cycle ${cycle}.`,
    "3. Fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>.",
    "4. Computes divergence as `abs(qpq - fec) / fec * 100`.",
    "5. Flags as verified when both inflow and outflow divergence < 10%.",
    "",
    "Where divergence exceeds 10%, the entity profile shows a methodology callout: \"QPQ tracked $X · FEC cycle total $Y · divergence Z%\" linking to the FEC committee page.",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "QPQ-FEC-Reconciliation.md"), md);

  console.log("\n=== SUMMARY ===");
  console.log(`  PACs audited: ${rows.length}`);
  console.log(`  Verified: ${verified.length}`);
  console.log(`  Divergent: ${divergent.length}`);
  console.log(`  No FEC data: ${missing.length}`);
  console.log(`  CSV: docs/reports/QPQ-FEC-Reconciliation.csv`);
  console.log(`  MD:  docs/reports/QPQ-FEC-Reconciliation.md`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
