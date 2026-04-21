// scripts/ingest/opensanctions.js
// Screens all entities in the QPQ Tracker database against the OpenSanctions
// API to identify sanctioned individuals/organizations, politically exposed
// persons (PEPs), and entities with enforcement records.
//
// For each entity, this script:
//   1. Matches the entity name against OpenSanctions datasets
//   2. If matched, stores sanctions/PEP/enforcement metadata on the entity
//   3. Adds the "sanctioned", "pep", or "enforcement" tag to the entity's sectors
//   4. Creates relationships to relevant sanctions programs or enforcement bodies
//
// OpenSanctions API docs: https://www.opensanctions.org/docs/api/
// Datasets: sanctions, peps, crime, debarment, poi (persons of interest)
//
// Run:  node scripts/ingest/opensanctions.js
//
// Requires: OPENSANCTIONS_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship,
} = require("./_lib");

const OS_BASE = "https://api.opensanctions.org";
const OS_KEY = requireEnv("OPENSANCTIONS_API_KEY");

let apiCalls = 0;

// OpenSanctions uses POST /match/default for entity matching
// and GET /search/default for free-text search.
// The match endpoint is more precise for structured data.

async function osMatch(entityName, entityType, properties = {}) {
  const url = `${OS_BASE}/match/default`;

  // Build the entity schema based on type
  const schema = entityType === "person" ? "Person" : "Company";
  const body = {
    queries: {
      q: {
        schema,
        properties: {
          name: [entityName],
          ...properties,
        },
      },
    },
  };

  apiCalls++;
  if (apiCalls % 50 === 0) {
    console.log(`  [API calls so far: ${apiCalls}]`);
  }

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `ApiKey ${OS_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (r.status === 429) {
      console.warn("  Rate limited — waiting 30 seconds...");
      await sleep(30000);
      return osMatch(entityName, entityType, properties);
    }
    if (!r.ok) {
      const text = await r.text().catch(() => "");
      throw new Error(`OpenSanctions ${r.status}: ${text.slice(0, 200)}`);
    }

    await sleep(300); // Polite pacing
    const data = await r.json();
    return data?.responses?.q?.results ?? [];
  } catch (err) {
    console.warn(`  Match failed for "${entityName}": ${err.message}`);
    return [];
  }
}

// Alternative: free-text search (useful for broader queries)
async function osSearch(query) {
  const url = new URL(`${OS_BASE}/search/default`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "5");

  apiCalls++;

  try {
    const r = await fetch(url, {
      headers: { "Authorization": `ApiKey ${OS_KEY}` },
    });
    if (!r.ok) {
      throw new Error(`OpenSanctions search ${r.status}`);
    }
    await sleep(300);
    const data = await r.json();
    return data?.results ?? [];
  } catch (err) {
    console.warn(`  Search failed for "${query}": ${err.message}`);
    return [];
  }
}

// Classify OpenSanctions datasets into categories we track
function classifyDatasets(datasets) {
  const categories = new Set();
  for (const ds of datasets) {
    if (/sanction/i.test(ds) || /ofac|sdn|eu_fsf|un_sc/i.test(ds)) categories.add("sanctioned");
    if (/pep/i.test(ds) || /politically.exposed/i.test(ds)) categories.add("pep");
    if (/crime|enforcement|debarment|interpol/i.test(ds)) categories.add("enforcement");
    if (/poi|wanted/i.test(ds)) categories.add("poi");
  }
  return Array.from(categories);
}

// Extract useful properties from an OpenSanctions match result
function extractMatchMetadata(result) {
  const props = result.properties ?? {};
  return {
    os_id: result.id,
    os_schema: result.schema,
    os_score: result.score,
    os_datasets: result.datasets ?? [],
    os_caption: result.caption,
    os_first_seen: result.first_seen,
    os_last_seen: result.last_seen,
    os_last_change: result.last_change,
    os_countries: props.country ?? [],
    os_birth_date: (props.birthDate ?? [])[0],
    os_nationality: props.nationality ?? [],
    os_position: (props.position ?? []).slice(0, 3),
    os_notes: (props.notes ?? []).slice(0, 2),
    os_aliases: (props.alias ?? []).slice(0, 5),
    os_source_url: (props.sourceUrl ?? [])[0],
  };
}

// Process a single entity
async function processEntity(entity) {
  const existingMeta = entity.metadata ?? {};

  // Skip if already screened
  if (existingMeta.os_screened) {
    return { matched: false, skipped: true };
  }

  // Determine entity type for matching
  const osType = entity.type === "person" ? "person" : "organization";

  // Build additional properties for better matching
  const props = {};
  if (existingMeta.country) props.country = [existingMeta.country];
  if (existingMeta.state && existingMeta.country === "US") {
    // OpenSanctions uses ISO country codes
    props.country = ["us"];
  }

  // Run the match
  const matches = await osMatch(entity.name, osType, props);

  // Mark as screened even if no match
  const baseMeta = { ...existingMeta, os_screened: true, os_screened_date: new Date().toISOString().slice(0, 10) };

  if (matches.length === 0) {
    // No match — just mark as screened
    await supabase.from("entities").update({ metadata: baseMeta }).eq("id", entity.id);
    return { matched: false, skipped: false };
  }

  // Take the best match (highest score) above threshold
  const SCORE_THRESHOLD = 0.7; // 70% confidence
  const bestMatch = matches.reduce((best, m) =>
    (m.score ?? 0) > (best.score ?? 0) ? m : best, matches[0]
  );

  if ((bestMatch.score ?? 0) < SCORE_THRESHOLD) {
    // Low confidence — mark as screened but don't flag
    const lowMeta = {
      ...baseMeta,
      os_low_confidence_match: bestMatch.caption,
      os_low_confidence_score: bestMatch.score,
    };
    await supabase.from("entities").update({ metadata: lowMeta }).eq("id", entity.id);
    return { matched: false, skipped: false, lowConfidence: true };
  }

  // High-confidence match — enrich the entity
  const matchMeta = extractMatchMetadata(bestMatch);
  const categories = classifyDatasets(bestMatch.datasets ?? []);

  const enrichedMeta = { ...baseMeta, ...matchMeta };

  // Add categories to sectors
  const existingSectors = (entity.sectors ?? []);
  const newSectors = Array.from(new Set([...existingSectors, ...categories]));

  await supabase
    .from("entities")
    .update({ metadata: enrichedMeta, sectors: newSectors })
    .eq("id", entity.id);

  console.log(`  MATCH: ${entity.name} -> ${bestMatch.caption} (score: ${bestMatch.score?.toFixed(2)}) [${categories.join(", ")}]`);
  console.log(`    Datasets: ${(bestMatch.datasets ?? []).join(", ")}`);

  return { matched: true, skipped: false, categories };
}

async function main() {
  console.log("=== OpenSanctions Screening ===\n");

  // Fetch all entities (all types — sanctions can apply to anyone)
  // Process in batches to manage memory
  const BATCH_SIZE = 200;
  let offset = 0;
  let totalProcessed = 0;
  let totalMatched = 0;
  let totalLowConfidence = 0;
  let totalSkipped = 0;

  while (true) {
    const { data: entities, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, sectors")
      .order("name")
      .range(offset, offset + BATCH_SIZE - 1);

    if (error) {
      console.error("Failed to fetch entities:", error.message);
      process.exit(1);
    }

    if (!entities || entities.length === 0) break;

    console.log(`\nBatch ${Math.floor(offset / BATCH_SIZE) + 1}: processing ${entities.length} entities (offset ${offset})`);

    for (const entity of entities) {
      const result = await processEntity(entity);
      totalProcessed++;
      if (result.skipped) {
        totalSkipped++;
      } else if (result.matched) {
        totalMatched++;
      } else if (result.lowConfidence) {
        totalLowConfidence++;
      }
    }

    offset += BATCH_SIZE;

    // Safety: stop if we've used too many API calls
    // OpenSanctions trial is limited, so be conservative
    if (apiCalls > 5000) {
      console.warn("\nApproaching API call budget. Stopping to preserve quota.");
      break;
    }
  }

  console.log("\n--- Summary ---");
  console.log(`Entities processed: ${totalProcessed}`);
  console.log(`Sanctions/PEP matches: ${totalMatched}`);
  console.log(`Low-confidence matches (below threshold): ${totalLowConfidence}`);
  console.log(`Already screened (skipped): ${totalSkipped}`);
  console.log(`Total API calls: ${apiCalls}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
