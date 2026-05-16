#!/usr/bin/env node

// scripts/ingest/priority-inflows.js
//
// Wrapper that runs the FEC Schedule A inflow ingest against the PACs
// with the largest absolute missing dollars per the P7-T1
// reconciliation audit. Targets the highest-leverage closings first.
//
// Each PAC's `metadata.fec_divergence_pct.inflow` and
// `metadata.fec_cycle_totals.receipts` were stamped by
// scripts/audit/fec-reconciliation.js. Missing dollars =
// fec_receipts * inflow_divergence_pct / 100.
//
// This script does not duplicate the ingest logic — it shells out to
// fec-pac-inflows.js for each priority PAC, one at a time, with the
// FEC committee ID and cycle. fec-pac-inflows.js handles its own
// pagination, idempotency, and rate-limiting.
//
// Usage:
//   node scripts/ingest/priority-inflows.js               # top 25, cycle 2024
//   node scripts/ingest/priority-inflows.js --top 50      # top 50
//   node scripts/ingest/priority-inflows.js --cycle 2022  # different cycle
//   node scripts/ingest/priority-inflows.js --dry-run     # print only, no shell out

const { spawn } = require("child_process");
const path = require("path");
const { supabase } = require("./_lib");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const TOP = parseInt(argVal("--top") || "25", 10);
const CYCLE = parseInt(argVal("--cycle") || "2024", 10);
const DRY_RUN = args.includes("--dry-run");


async function loadPriorityPacs(limit) {
  const { data, error } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "pac")
    .not("metadata->fec_divergence_pct->inflow", "is", null)
    .limit(2000);
  if (error) {
    console.error("Select error:", error.message);
    return [];
  }
  const scored = (data || [])
    .map((e) => {
      const fec_id = e.external_ids?.fec_committee_id;
      const inflow_div =
        Number(e.metadata?.fec_divergence_pct?.inflow ?? 0);
      const fec_receipts =
        Number(e.metadata?.fec_cycle_totals?.receipts ?? 0);
      const missing = (fec_receipts * inflow_div) / 100;
      return { id: e.id, name: e.name, fec_id, inflow_div, fec_receipts, missing };
    })
    .filter((p) => p.fec_id && p.inflow_div > 50 && p.missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .slice(0, limit);
  return scored;
}


function runOne(fec_id, cycle) {
  return new Promise((resolve) => {
    const script = path.resolve(__dirname, "fec-pac-inflows.js");
    const child = spawn("node", [script, "--committee", fec_id, "--cycle", String(cycle)], {
      stdio: "inherit",
    });
    child.on("exit", (code) => resolve(code === 0));
    child.on("error", (err) => {
      console.error("spawn error:", err.message);
      resolve(false);
    });
  });
}


function fmtUsd(n) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}


async function main() {
  console.log("=== Priority FEC inflow ingest ===");
  console.log(`  Cycle: ${CYCLE}`);
  console.log(`  Top: ${TOP}`);
  console.log(`  Dry run: ${DRY_RUN}\n`);

  const pacs = await loadPriorityPacs(TOP);
  if (pacs.length === 0) {
    console.log("No PACs with inflow divergence > 50% found.");
    return;
  }

  console.log("Target PACs by missing-dollar leverage:");
  pacs.forEach((p, i) => {
    console.log(
      `  ${String(i + 1).padStart(2)}. ${p.name} (${p.fec_id})` +
      ` — missing ${fmtUsd(p.missing)} of ${fmtUsd(p.fec_receipts)}`
    );
  });

  if (DRY_RUN) {
    console.log("\nDry run. No ingest performed.");
    return;
  }

  console.log("");
  let successes = 0;
  let failures = 0;
  for (let i = 0; i < pacs.length; i++) {
    const p = pacs[i];
    console.log(`\n[${i + 1}/${pacs.length}] ${p.name} (${p.fec_id})`);
    const ok = await runOne(p.fec_id, CYCLE);
    if (ok) successes++;
    else failures++;
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  PACs run: ${pacs.length}`);
  console.log(`  Succeeded: ${successes}`);
  console.log(`  Failed: ${failures}`);
  console.log("\nRe-run scripts/audit/fec-reconciliation.js to refresh divergence flags.");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
