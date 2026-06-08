#!/usr/bin/env node

// scripts/ingest/fix-dark-money-reconciliation.js
//
// Overnight fix script for Phase 10 reconciliation issues.
// Run this from the qpq-tracker directory:
//
//   node scripts/ingest/fix-dark-money-reconciliation.js
//
// What it does (in order):
//
//   Fix 1 — Delete Food and Water Action's 9 bad records.
//           These are the $114M-per-line-item FEC API data artifacts
//           (committee C90019357, 9 records totaling $1.026B).
//
//   Fix 2 — Delete non-2024 Form 9 electioneering communications.
//           The original ingestion missed the cycle filter — 42 of 45
//           records span 2007-2020 and don't belong in the 2024 dataset.
//
//   Fix 3 — Re-ingest Form 9 for the 2024 cycle with proper date filtering.
//           Uses the patched fec-dark-money.js which now passes min_date
//           and max_date instead of relying on the unreliable cycle param.
//
//   Fix 4 — Print corrected totals for manual verification against the
//           reconciliation report.
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and FEC_API_KEY in .env.local.

const { supabase } = require("./_lib");
const { execSync } = require("child_process");

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

const DIVIDER = "─".repeat(60);

async function main() {
  const startTime = Date.now();
  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  QPQ Dark Money Reconciliation Fix Script               ║");
  console.log("║  Phase 10-T1 data quality corrections                   ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log(`  Started: ${new Date().toISOString()}\n`);

  // -----------------------------------------------------------------------
  // Pre-flight: show current state
  // -----------------------------------------------------------------------
  console.log(DIVIDER);
  console.log("PRE-FIX STATE");
  console.log(DIVIDER);

  const { data: preFWA } = await supabase.rpc("exec_sql", {
    query: `SELECT count(*) as cnt, sum(amount) as total
            FROM donations d JOIN entities e ON d.donor_id = e.id
            WHERE e.external_ids->>'fec_committee_id' = 'C90019357'
              AND d.type = 'independent_expenditure'`,
  }).single();

  // Use a direct query instead of RPC for simpler access
  const { data: fwaRows } = await supabase
    .from("donations")
    .select("id, amount, date, metadata")
    .eq("type", "independent_expenditure")
    .order("amount", { ascending: false })
    .limit(200);

  // Find FWA entity
  const { data: fwaEntity } = await supabase
    .from("entities")
    .select("id, name")
    .filter("external_ids->>fec_committee_id", "eq", "C90019357")
    .limit(1);

  let fwaId = null;
  let fwaDeleteCount = 0;
  let fwaDeleteTotal = 0;

  if (fwaEntity && fwaEntity.length > 0) {
    fwaId = fwaEntity[0].id;
    console.log(`  Food and Water Action entity ID: ${fwaId}`);

    const { data: fwaDonations } = await supabase
      .from("donations")
      .select("id, amount, date")
      .eq("donor_id", fwaId)
      .eq("type", "independent_expenditure");

    if (fwaDonations) {
      fwaDeleteCount = fwaDonations.length;
      fwaDeleteTotal = fwaDonations.reduce((s, r) => s + Number(r.amount), 0);
      console.log(`  FWA IE records found: ${fwaDeleteCount}`);
      console.log(`  FWA IE total: ${fmt(fwaDeleteTotal)}`);
    }
  } else {
    console.log("  Food and Water Action entity not found — skipping Fix 1");
  }

  // Count pre-fix Form 9 records
  const { data: preF9 } = await supabase
    .from("donations")
    .select("id, date")
    .eq("type", "electioneering_communication");

  const preF9Total = preF9 ? preF9.length : 0;
  const preF9Non2024 = preF9 ? preF9.filter(r => {
    if (!r.date) return true;
    const yr = new Date(r.date).getFullYear();
    return yr < 2023;
  }).length : 0;

  console.log(`  Form 9 EC records (all): ${preF9Total}`);
  console.log(`  Form 9 EC records (non-2024): ${preF9Non2024}`);
  console.log("");

  // -----------------------------------------------------------------------
  // Fix 1: Delete Food and Water Action bad records
  // -----------------------------------------------------------------------
  console.log(DIVIDER);
  console.log("FIX 1: Delete Food and Water Action bad records");
  console.log(DIVIDER);

  if (fwaId) {
    const { data: deleted, error: delErr } = await supabase
      .from("donations")
      .delete()
      .eq("donor_id", fwaId)
      .eq("type", "independent_expenditure")
      .select("id");

    if (delErr) {
      console.error(`  ERROR: ${delErr.message}`);
    } else {
      const count = deleted ? deleted.length : 0;
      console.log(`  Deleted ${count} FWA independent_expenditure records (${fmt(fwaDeleteTotal)})`);
    }
  } else {
    console.log("  Skipped — no FWA entity found");
  }
  console.log("");

  // -----------------------------------------------------------------------
  // Fix 2: Delete all Form 9 electioneering_communication records.
  // We delete ALL of them (not just non-2024) because the entire ingestion
  // was bad — then re-ingest fresh with proper date filtering in Fix 3.
  // -----------------------------------------------------------------------
  console.log(DIVIDER);
  console.log("FIX 2: Delete ALL existing Form 9 electioneering communications");
  console.log(DIVIDER);

  const { data: delEC, error: delECErr } = await supabase
    .from("donations")
    .delete()
    .eq("type", "electioneering_communication")
    .select("id");

  if (delECErr) {
    console.error(`  ERROR: ${delECErr.message}`);
  } else {
    const count = delEC ? delEC.length : 0;
    console.log(`  Deleted ${count} electioneering_communication records`);
  }
  console.log("");

  // -----------------------------------------------------------------------
  // Fix 3: Re-ingest Form 9 with patched script (date-filtered)
  // -----------------------------------------------------------------------
  console.log(DIVIDER);
  console.log("FIX 3: Re-ingest Form 9 for 2024 cycle (date-filtered)");
  console.log(DIVIDER);

  try {
    execSync(
      "node scripts/ingest/fec-dark-money.js --form 9 --cycle 2024 --min-amount 10000",
      { stdio: "inherit", cwd: process.cwd(), timeout: 600000 },
    );
    console.log("  Form 9 re-ingestion complete");
  } catch (err) {
    console.error(`  Form 9 re-ingestion error: ${err.message}`);
  }
  console.log("");

  // -----------------------------------------------------------------------
  // Fix 4: Print corrected totals
  // -----------------------------------------------------------------------
  console.log(DIVIDER);
  console.log("POST-FIX VERIFICATION");
  console.log(DIVIDER);

  // Form 5 totals
  const { data: postF5 } = await supabase
    .from("donations")
    .select("amount")
    .eq("type", "independent_expenditure");

  const f5Count = postF5 ? postF5.length : 0;
  const f5Total = postF5 ? postF5.reduce((s, r) => s + Number(r.amount), 0) : 0;

  // Form 9 totals
  const { data: postF9 } = await supabase
    .from("donations")
    .select("amount, date")
    .eq("type", "electioneering_communication");

  const f9Count = postF9 ? postF9.length : 0;
  const f9Total = postF9 ? postF9.reduce((s, r) => s + Number(r.amount), 0) : 0;

  // Verify all F9 records are in the 2024 cycle window
  const f9OutOfRange = postF9 ? postF9.filter(r => {
    if (!r.date) return false;
    const yr = new Date(r.date).getFullYear();
    return yr < 2023 || yr > 2024;
  }).length : 0;

  console.log("");
  console.log("  Corrected totals:");
  console.log(`    Form 5 IEs:  ${f5Count} records, ${fmt(f5Total)}`);
  console.log(`    Form 9 ECs:  ${f9Count} records, ${fmt(f9Total)}`);
  console.log(`    Combined:    ${f5Count + f9Count} records, ${fmt(f5Total + f9Total)}`);
  console.log("");

  if (f9OutOfRange > 0) {
    console.log(`  *** WARNING: ${f9OutOfRange} Form 9 records are outside the 2023-2024 window ***`);
  } else {
    console.log("  All Form 9 records are within the 2024 cycle window");
  }

  // Benchmark comparison
  const brennanDirect = 43_000_000;
  const ratio = f5Total / brennanDirect;
  console.log("");
  console.log("  Benchmark comparison:");
  console.log(`    QPQ Form 5 total:         ${fmt(f5Total)}`);
  console.log(`    Brennan Center direct:     ${fmt(brennanDirect)}`);
  console.log(`    Ratio:                     ${ratio.toFixed(2)}x`);
  console.log(`    Gap is definitional (QPQ includes all Form 5 filers; Brennan counts non-disclosing only)`);

  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log("");
  console.log(DIVIDER);
  console.log(`  Script completed in ${elapsed} minutes`);
  console.log(`  Finished: ${new Date().toISOString()}`);
  console.log(DIVIDER);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
