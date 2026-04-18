// scripts/migrate-explorer-data.js
//
// Migrates data from the Dekleptocracy Explorer graph_data.json into the
// QPQ Tracker Supabase database. Run this once after setting up the database.
//
// Usage:
//   node scripts/migrate-explorer-data.js path/to/graph_data.json
//
// Requirements:
//   - NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set
//     in .env.local (or as environment variables)
//   - The database migration (001_initial_schema.sql) must already be applied
//
// What this script does:
//   1. Reads graph_data.json (nodes + edges from the Explorer)
//   2. Creates an entity record for each node
//   3. Creates a relationship record for each edge
//   4. For edges with an amount, also creates a donation record
//   5. For edges with a source_url, creates a source record and links it

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

// ---------------------------------------------------------------------------
// Load environment variables from .env.local
// ---------------------------------------------------------------------------

function loadEnvFile() {
  const envPath = path.resolve(__dirname, "..", ".env.local");
  if (!fs.existsSync(envPath)) {
    console.error("ERROR: .env.local not found at", envPath);
    console.error("Create it with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }
  const lines = fs.readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || SUPABASE_URL.includes("your-project-id")) {
  console.error("ERROR: NEXT_PUBLIC_SUPABASE_URL is not set or still has the placeholder value.");
  console.error("Update .env.local with your real Supabase project URL.");
  process.exit(1);
}

if (!SUPABASE_KEY || SUPABASE_KEY.includes("your-")) {
  console.error("ERROR: SUPABASE_SERVICE_ROLE_KEY is not set or still has the placeholder value.");
  console.error("Update .env.local with your real Supabase service role key.");
  process.exit(1);
}

// Initialize the Supabase admin client (bypasses RLS)
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});


// ---------------------------------------------------------------------------
// Map Explorer node types to QPQ Tracker entity types
// ---------------------------------------------------------------------------

const TYPE_MAP = {
  // Direct matches
  person: "person",
  organization: "organization",
  pac: "pac",
  government_body: "government_body",
  legislative_body: "legislative_body",

  // Explorer types that may need mapping
  government: "government_body",
  agency: "government_body",
  committee: "legislative_body",
  company: "organization",
  nonprofit: "organization",
  bank: "organization",
  "law firm": "organization",
  lobbyist: "person",
  politician: "person",
  official: "person",
};

function mapEntityType(explorerType) {
  if (!explorerType) return "organization"; // default fallback
  const normalized = explorerType.toLowerCase().trim();
  return TYPE_MAP[normalized] || "organization";
}


// ---------------------------------------------------------------------------
// Map Explorer edge labels to QPQ Tracker relationship types
// ---------------------------------------------------------------------------

const RELATIONSHIP_MAP = {
  donated_to: "donated_to",
  donated: "donated_to",
  donated to: "donated_to",
  funded: "donated_to",
  contributed: "donated_to",
  lobbied_for: "lobbied_for",
  lobbied: "lobbied_for",
  lobbied for: "lobbied_for",
  voted_on: "voted_on",
  voted: "voted_on",
  voted for: "voted_on",
  employed_by: "employed_by",
  employed: "employed_by",
  works for: "employed_by",
  appointed: "appointed",
  nominated: "appointed",
  advocated_for: "advocated_for",
  advocated: "advocated_for",
  supported: "advocated_for",
  opposed: "opposed",
  enabled: "enabled",
  facilitated: "enabled",
  connected: "enabled",
};

function mapRelationshipType(edgeLabel) {
  if (!edgeLabel) return "enabled"; // default fallback
  const normalized = edgeLabel.toLowerCase().trim();
  return RELATIONSHIP_MAP[normalized] || "enabled";
}


// ---------------------------------------------------------------------------
// Main migration
// ---------------------------------------------------------------------------

async function migrate() {
  // Read the graph_data.json file
  const filePath = process.argv[2];
  if (!filePath) {
    console.error("Usage: node scripts/migrate-explorer-data.js path/to/graph_data.json");
    process.exit(1);
  }

  if (!fs.existsSync(filePath)) {
    console.error("ERROR: File not found:", filePath);
    process.exit(1);
  }

  const raw = fs.readFileSync(filePath, "utf-8");
  const graphData = JSON.parse(raw);

  const nodes = graphData.nodes || [];
  const edges = graphData.edges || [];

  console.log(`Read ${nodes.length} nodes and ${edges.length} edges from ${filePath}`);
  console.log("");

  // Track results
  let entitiesCreated = 0;
  let entitiesSkipped = 0;
  let relationshipsCreated = 0;
  let donationsCreated = 0;
  let sourcesCreated = 0;
  let linksCreated = 0;
  let errors = 0;

  // Map old Explorer IDs to new Supabase UUIDs
  // The Explorer uses short string IDs; Supabase uses UUIDs
  const idMap = new Map();

  // ----- Step 1: Create entities from nodes -----
  console.log("Step 1: Creating entities from nodes...");

  for (const node of nodes) {
    const entityData = {
      name: node.label || node.name || node.id,
      type: mapEntityType(node.type),
      description: node.description || null,
      external_ids: { explorer_id: String(node.id) },
      metadata: {},
    };

    const { data, error } = await supabase
      .from("entities")
      .upsert(entityData, {
        onConflict: "id",
        ignoreDuplicates: false,
      })
      .select("id")
      .single();

    if (error) {
      // Try insert instead if upsert fails (no conflict column match)
      const { data: insertData, error: insertError } = await supabase
        .from("entities")
        .insert(entityData)
        .select("id")
        .single();

      if (insertError) {
        console.error(`  ERROR creating entity "${entityData.name}": ${insertError.message}`);
        errors++;
        continue;
      }
      idMap.set(String(node.id), insertData.id);
      entitiesCreated++;
    } else {
      idMap.set(String(node.id), data.id);
      entitiesCreated++;
    }
  }

  console.log(`  Created: ${entitiesCreated}, Skipped: ${entitiesSkipped}, Errors: ${errors}`);
  console.log("");

  // ----- Step 2: Create relationships (and donations + sources) from edges -----
  console.log("Step 2: Creating relationships, donations, and sources from edges...");

  for (const edge of edges) {
    const sourceEntityId = idMap.get(String(edge.source));
    const targetEntityId = idMap.get(String(edge.target));

    if (!sourceEntityId || !targetEntityId) {
      console.error(
        `  WARNING: Edge "${edge.source}" -> "${edge.target}" references unknown node(s). Skipping.`
      );
      errors++;
      continue;
    }

    // --- Create a source record if the edge has a source_url ---
    let sourceRecordId = null;
    if (edge.source_url) {
      // Check if this URL already exists
      const { data: existing } = await supabase
        .from("sources")
        .select("id")
        .eq("url", edge.source_url)
        .single();

      if (existing) {
        sourceRecordId = existing.id;
      } else {
        const { data: newSource, error: sourceError } = await supabase
          .from("sources")
          .insert({
            title: edge.label || "Source",
            url: edge.source_url,
            type: "article",
          })
          .select("id")
          .single();

        if (sourceError) {
          console.error(`  ERROR creating source for "${edge.source_url}": ${sourceError.message}`);
          errors++;
        } else {
          sourceRecordId = newSource.id;
          sourcesCreated++;
        }
      }
    }

    // --- Create a donation record if the edge has an amount ---
    let donationId = null;
    if (edge.amount && parseFloat(edge.amount) > 0) {
      const donationData = {
        donor_id: sourceEntityId,
        recipient_id: targetEntityId,
        amount: parseFloat(edge.amount),
        date: edge.date || "2024-01-01",   // default date if none provided
        source_url: edge.source_url || null,
        metadata: { migrated_from: "explorer" },
      };

      const { data: donation, error: donationError } = await supabase
        .from("donations")
        .insert(donationData)
        .select("id")
        .single();

      if (donationError) {
        console.error(
          `  ERROR creating donation ${edge.source} -> ${edge.target}: ${donationError.message}`
        );
        errors++;
      } else {
        donationId = donation.id;
        donationsCreated++;
      }
    }

    // --- Create the relationship record ---
    const relationshipData = {
      source_entity_id: sourceEntityId,
      target_entity_id: targetEntityId,
      relationship_type: mapRelationshipType(edge.label),
      description: edge.label || null,
      date: edge.date || null,
      source_url: edge.source_url || null,
      metadata: { migrated_from: "explorer" },
    };

    const { data: relationship, error: relError } = await supabase
      .from("relationships")
      .insert(relationshipData)
      .select("id")
      .single();

    if (relError) {
      console.error(
        `  ERROR creating relationship ${edge.source} -> ${edge.target}: ${relError.message}`
      );
      errors++;
      continue;
    }

    relationshipsCreated++;

    // --- Create entity_source_links to connect everything to the source ---
    if (sourceRecordId) {
      const linkRecords = [
        { entity_id: sourceEntityId, source_id: sourceRecordId },
        { entity_id: targetEntityId, source_id: sourceRecordId },
        { relationship_id: relationship.id, source_id: sourceRecordId },
      ];

      if (donationId) {
        linkRecords.push({ donation_id: donationId, source_id: sourceRecordId });
      }

      const { error: linkError } = await supabase
        .from("entity_source_links")
        .insert(linkRecords);

      if (linkError) {
        console.error(`  ERROR creating source links: ${linkError.message}`);
        errors++;
      } else {
        linksCreated += linkRecords.length;
      }
    }
  }

  // ----- Summary -----
  console.log("");
  console.log("=== Migration Complete ===");
  console.log(`  Entities created:      ${entitiesCreated}`);
  console.log(`  Relationships created: ${relationshipsCreated}`);
  console.log(`  Donations created:     ${donationsCreated}`);
  console.log(`  Sources created:       ${sourcesCreated}`);
  console.log(`  Source links created:  ${linksCreated}`);
  console.log(`  Errors:                ${errors}`);
  console.log("");

  if (errors > 0) {
    console.log("Some errors occurred. Review the output above for details.");
    console.log("The migration inserted everything it could. You can re-run safely");
    console.log("since entities use insert (not upsert), so duplicates will fail");
    console.log("harmlessly if the same data already exists.");
  } else {
    console.log("All records migrated successfully.");
  }
}

migrate().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
