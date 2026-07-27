#!/usr/bin/env node
// scripts/cleanup/enrich-relationship-descriptions.js
//
// P6 data cleanup: Fill in human-readable descriptions for relationships
// that have null or generic descriptions.
//
// Many relationships created by ingestion scripts have either:
//   - NULL descriptions (just source/target/type with no prose)
//   - Generic descriptions ("Donated to", "Lobbied for") with no specifics
//
// This script generates meaningful descriptions using the entity names
// and relationship metadata (amounts, dates, context).
//
// Idempotent — only updates relationships with null or very short descriptions.
// Run: node scripts/cleanup/enrich-relationship-descriptions.js [--dry-run]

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

// ============================================================================
// Description templates by relationship type.
// {source} and {target} are replaced with entity names.
// {outcome} is replaced with policy_outcome title when applicable.
// ============================================================================
const TEMPLATES = {
  donated_to: "{source} donated to {target}",
  gave_money_to: "{source} gave money to {target}",
  funded_by: "{target} is a funder of {source}",
  lobbied_for: "{source} lobbied on behalf of {target}",
  employed_by: "{source} is employed by {target}",
  worked_for: "{source} worked for {target}",
  founded: "{source} founded {target}",
  member_of: "{source} is a member of {target}",
  appointed: "{source} was appointed by {target}",
  affiliated_with: "{source} is affiliated with {target}",
  subsidiary_of: "{source} is a subsidiary of {target}",
  parent_of: "{source} is the parent company of {target}",
  owned_by: "{source} is owned by {target}",
  invested_in: "{source} invested in {target}",
  oversees: "{source} oversees {target}",
  investigated_by: "{source} was investigated by {target}",
  defrauded: "{source} defrauded {target}",
  benefited: "{source} benefited from {target}",
  enabled: "{source} enabled {target}",
  opposed: "{source} opposed {target}",
  rebranded_as: "{source} rebranded as {target}",
  instrument_of: "{source} is an instrument of {target}",
  part_of_coalition_with: "{source} is part of a coalition with {target}",

  // Outcome-targeted relationships
  advocated_for: "{source} advocated for {outcome}",
  advocated_against: "{source} advocated against {outcome}",
  voted_on: "{source} voted on {outcome}",
  commented_on: "{source} commented on {outcome}",
  issued_rule: "{source} issued {outcome}",
  proposed_rule: "{source} proposed {outcome}",
  shaped_policy: "{source} shaped the policy behind {outcome}",
  priority_bill_for: "{outcome} is a priority bill for {source}",
  opposed_candidate_due_to_position_on: "{source} opposed a candidate due to their position on {outcome}",
  supported_candidate_due_to_position_on: "{source} supported a candidate due to their position on {outcome}",
  published_research_for: "{source} published research related to {outcome}",
  funded_research_at: "{source} funded research at {target}",
  is_target_of: "{source} is a target of {outcome}",
  held_office: "{source} held office in {target}",
};

// Minimum description length — anything shorter than this gets replaced
const MIN_DESCRIPTION_LENGTH = 15;

// ============================================================================
// Main
// ============================================================================
async function main() {
  console.log("=== Relationship Description Enrichment ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  let updated = 0;
  let skipped = 0;
  let errors = 0;
  let noTemplate = 0;

  // Process relationships in batches
  // Keyset cursor, not an offset: .range() re-walks every preceding row,
  // so deep pages slow until they hit the statement timeout.
  let lastId = "00000000-0000-0000-0000-000000000000";
  let processed = 0;
  const batchSize = 500;

  // Pre-cache entity names and outcome titles for batch lookups
  const entityNameCache = {};
  const outcomeCache = {};

  async function getEntityName(id) {
    if (!id) return null;
    if (entityNameCache[id]) return entityNameCache[id];
    const { data } = await supabase
      .from("entities")
      .select("name")
      .eq("id", id)
      .limit(1)
      .maybeSingle();
    if (data) entityNameCache[id] = data.name;
    return data?.name || null;
  }

  async function getOutcomeTitle(id) {
    if (!id) return null;
    if (outcomeCache[id]) return outcomeCache[id];
    const { data } = await supabase
      .from("policy_outcomes")
      .select("title")
      .eq("id", id)
      .limit(1)
      .maybeSingle();
    if (data) outcomeCache[id] = data.title;
    return data?.title || null;
  }

  for (;;) {
    // Fetch relationships with null or very short descriptions
    const { data: rels, error: batchErr } = await supabase
      .from("relationships")
      .select("id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .gt("id", lastId)
      .order("id", { ascending: true })
      .limit(batchSize);

    if (batchErr) {
      // A partial scan silently leaves rows unprocessed, and in scripts that
      // report totals it publishes a figure computed from part of the table.
      console.error(`  FATAL: page after id ${lastId} failed — ${batchErr.message}`);
      console.error(`  Read ${processed} relationships before the failure. Refusing to continue from a partial scan.`);
      process.exit(1);
    }
    if (!rels || rels.length === 0) break;
    lastId = rels[rels.length - 1].id;
    processed += rels.length;

    for (const rel of rels) {
      // Skip if description is already meaningful
      if (rel.description && rel.description.length >= MIN_DESCRIPTION_LENGTH) {
        skipped++;
        continue;
      }

      const template = TEMPLATES[rel.relationship_type];
      if (!template) {
        noTemplate++;
        continue;
      }

      // Look up names
      const sourceName = await getEntityName(rel.source_entity_id);
      const targetName = await getEntityName(rel.target_entity_id);
      const outcomeName = await getOutcomeTitle(rel.target_outcome_id);

      if (!sourceName) continue; // can't generate without source name

      // Generate description from template
      let description = template
        .replace("{source}", sourceName || "Unknown")
        .replace("{target}", targetName || outcomeName || "Unknown")
        .replace("{outcome}", outcomeName || targetName || "Unknown");

      // Don't update if the generated description is the same or shorter
      if (rel.description && description.length <= rel.description.length) {
        skipped++;
        continue;
      }

      if (DRY_RUN) {
        updated++;
        continue;
      }

      const { error: upErr } = await supabase
        .from("relationships")
        .update({ description })
        .eq("id", rel.id);

      if (upErr) {
        errors++;
      } else {
        updated++;
      }
    }

    // Progress indicator every 5000 rows
    if (processed % 5000 === 0 && processed > 0) {
      console.log(`  ... processed ${processed} relationships (${updated} updated so far)`);
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`  Total processed: ${processed}`);
  console.log(`  Descriptions enriched: ${updated}`);
  console.log(`  Already adequate: ${skipped}`);
  console.log(`  No template for type: ${noTemplate}`);
  console.log(`  Errors: ${errors}`);
  if (DRY_RUN) console.log("  (DRY RUN — nothing was written)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
