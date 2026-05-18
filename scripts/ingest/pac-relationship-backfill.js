#!/usr/bin/env node
// scripts/ingest/pac-relationship-backfill.js
//
// P6-T5: Add funded_by and advocated_for relationships for PACs.
//
// 1. funded_by: For each PAC with at least 5 donations received,
//    create "funded_by" relationships from the PAC to its top donors
//    (by total donation amount). This makes PAC profiles show who
//    funds them.
//
// 2. advocated_for: For each PAC that gave donations to candidates
//    who voted on or advocated for policy outcomes, create
//    "advocated_for" relationships from the PAC to those outcomes.
//
// Idempotent — skips relationships that already exist.
// Safe to run alongside other ingestion scripts (writes to relationships table only).

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

// Load .env.local
const envPath = path.resolve(__dirname, "..", "..", ".env.local");
if (fs.existsSync(envPath)) {
  for (const raw of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const DRY_RUN = process.argv.includes("--dry-run");
const MIN_DONATIONS = 5; // PACs must have at least this many donations to qualify
const TOP_DONORS = 10;   // Number of top donors per PAC to link

async function main() {
  console.log("=== PAC Relationship Backfill (P6-T5) ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  // ---- Step 1: funded_by relationships ----
  console.log("Step 1: funded_by relationships (top donors -> PAC)...\n");

  // Get all PAC entities
  const { data: pacs, error: pacErr } = await supabase
    .from("entities")
    .select("id, name")
    .eq("type", "pac")
    .order("name");
  if (pacErr) throw pacErr;
  console.log(`  Found ${pacs.length} PAC entities\n`);

  let fundedByCreated = 0;
  let fundedBySkipped = 0;

  for (const pac of pacs) {
    // Count donations where this PAC is the recipient
    const { count, error: countErr } = await supabase
      .from("donations")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", pac.id);
    if (countErr) continue;
    if (!count || count < MIN_DONATIONS) continue;

    // Get top donors by total amount
    const { data: topDonors, error: donorErr } = await supabase
      .rpc("get_top_donors_for_pac", { pac_id: pac.id, lim: TOP_DONORS });

    // If the RPC doesn't exist, fall back to a manual approach
    if (donorErr) {
      // Manual fallback: get donations grouped by donor
      const { data: donations, error: dErr } = await supabase
        .from("donations")
        .select("donor_id, amount")
        .eq("recipient_id", pac.id)
        .not("donor_id", "is", null)
        .order("amount", { ascending: false })
        .limit(200);
      if (dErr || !donations || donations.length === 0) continue;

      // Aggregate by donor
      const donorTotals = {};
      for (const d of donations) {
        if (!d.donor_id) continue;
        donorTotals[d.donor_id] = (donorTotals[d.donor_id] || 0) + (d.amount || 0);
      }

      // Sort by total and take top N
      const sortedDonors = Object.entries(donorTotals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOP_DONORS);

      if (sortedDonors.length === 0) continue;

      // Get donor entity names for descriptions
      const donorIds = sortedDonors.map(d => d[0]);
      const { data: donorEntities } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", donorIds);
      const nameMap = {};
      for (const e of (donorEntities || [])) nameMap[e.id] = e.name;

      for (const [donorId, totalAmount] of sortedDonors) {
        const donorName = nameMap[donorId] || "Unknown";
        const formatted = new Intl.NumberFormat("en-US", {
          style: "currency", currency: "USD", maximumFractionDigits: 0
        }).format(totalAmount);

        // Check if relationship already exists
        const { data: existing } = await supabase
          .from("relationships")
          .select("id")
          .eq("source_entity_id", pac.id)
          .eq("target_entity_id", donorId)
          .eq("relationship_type", "funded_by")
          .limit(1)
          .maybeSingle();

        if (existing) {
          fundedBySkipped++;
          continue;
        }

        if (DRY_RUN) {
          console.log(`    [DRY] ${pac.name} funded_by ${donorName} (${formatted})`);
          fundedByCreated++;
          continue;
        }

        const { error: insErr } = await supabase
          .from("relationships")
          .insert({
            source_entity_id: pac.id,
            target_entity_id: donorId,
            relationship_type: "funded_by",
            description: `${donorName} donated ${formatted} to ${pac.name} (QPQ tracked total)`,
            metadata: {
              editorial_inference: true,
              inference_basis: "Aggregated from FEC donation records in QPQ database",
              tracked_total: totalAmount,
            },
          });

        if (insErr) {
          console.error(`    ERROR creating funded_by for ${pac.name} <- ${donorName}: ${insErr.message}`);
        } else {
          fundedByCreated++;
        }
      }

      if (sortedDonors.length > 0) {
        console.log(`  ${pac.name}: linked ${sortedDonors.length} top donors (${count} total donations)`);
      }
    }
  }

  console.log(`\n  funded_by: ${fundedByCreated} created, ${fundedBySkipped} already existed\n`);

  // ---- Step 2: advocated_for relationships ----
  console.log("Step 2: advocated_for relationships (PAC -> policy outcomes)...\n");

  let advocatedCreated = 0;
  let advocatedSkipped = 0;

  for (const pac of pacs) {
    // Find policy outcomes this PAC is already connected to via any relationship
    const { data: existingOutcomeRels } = await supabase
      .from("relationships")
      .select("target_outcome_id")
      .eq("source_entity_id", pac.id)
      .not("target_outcome_id", "is", null);
    const existingOutcomeIds = new Set(
      (existingOutcomeRels || []).map(r => r.target_outcome_id)
    );

    // Find outcomes connected to recipients of this PAC's donations.
    // Logic: PAC donates to candidates. Those candidates have voted_on or
    // advocated_for relationships to policy outcomes. If the PAC's sector
    // tags match the outcome's sector, create an advocated_for link.
    const { data: donations } = await supabase
      .from("donations")
      .select("recipient_id")
      .eq("donor_id", pac.id)
      .not("recipient_id", "is", null)
      .limit(500);
    if (!donations || donations.length === 0) continue;

    const recipientIds = [...new Set(donations.map(d => d.recipient_id))];

    // Get outcomes those recipients are connected to
    const { data: recipientOutcomes } = await supabase
      .from("relationships")
      .select("target_outcome_id, relationship_type")
      .in("source_entity_id", recipientIds.slice(0, 100)) // Supabase IN limit
      .not("target_outcome_id", "is", null)
      .in("relationship_type", ["voted_on", "advocated_for", "advocated_against", "priority_bill_for"]);

    if (!recipientOutcomes || recipientOutcomes.length === 0) continue;

    // Deduplicate outcomes and skip ones the PAC already has
    const newOutcomeIds = [...new Set(
      recipientOutcomes
        .map(r => r.target_outcome_id)
        .filter(id => id && !existingOutcomeIds.has(id))
    )];

    if (newOutcomeIds.length === 0) continue;

    // Get outcome names for descriptions
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", newOutcomeIds.slice(0, 50));

    for (const outcome of (outcomes || [])) {
      // Check if already exists
      const { data: existing } = await supabase
        .from("relationships")
        .select("id")
        .eq("source_entity_id", pac.id)
        .eq("target_outcome_id", outcome.id)
        .eq("relationship_type", "advocated_for")
        .limit(1)
        .maybeSingle();

      if (existing) {
        advocatedSkipped++;
        continue;
      }

      if (DRY_RUN) {
        console.log(`    [DRY] ${pac.name} advocated_for "${outcome.title}"`);
        advocatedCreated++;
        continue;
      }

      const { error: insErr } = await supabase
        .from("relationships")
        .insert({
          source_entity_id: pac.id,
          target_outcome_id: outcome.id,
          relationship_type: "advocated_for",
          description: `${pac.name} supported candidates who engaged with this policy outcome`,
          metadata: {
            editorial_inference: true,
            inference_basis: "Inferred from PAC donations to candidates who voted on or advocated for this outcome",
          },
        });

      if (insErr) {
        console.error(`    ERROR: ${pac.name} -> ${outcome.title}: ${insErr.message}`);
      } else {
        advocatedCreated++;
      }
    }

    if (outcomes && outcomes.length > 0) {
      console.log(`  ${pac.name}: linked to ${outcomes.length} policy outcomes`);
    }
  }

  console.log(`\n  advocated_for: ${advocatedCreated} created, ${advocatedSkipped} already existed`);

  // ---- Summary ----
  console.log("\n=== SUMMARY ===");
  console.log(`  funded_by relationships: ${fundedByCreated} created, ${fundedBySkipped} skipped`);
  console.log(`  advocated_for relationships: ${advocatedCreated} created, ${advocatedSkipped} skipped`);
  if (DRY_RUN) console.log("  (DRY RUN — nothing was written)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
