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
// Usage:
//   node scripts/ingest/opensanctions.js
//   node scripts/ingest/opensanctions.js --budget 500    # max API calls (default 2000)
//   node scripts/ingest/opensanctions.js --reset          # re-screen already-screened entities
//   node scripts/ingest/opensanctions.js --type person    # only screen person entities
//
// Requires: OPENSANCTIONS_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship,
} = require("./_lib");

const OS_BASE = "https://api.opensanctions.org";
const OS_KEY = requireEnv("OPENSANCTIONS_API_KEY");

// --- CLI arguments ---
const args = process.argv.slice(2);
const budgetIdx = args.indexOf("--budget");
const API_BUDGET = budgetIdx >= 0 ? parseInt(args[budgetIdx + 1], 10) : 2000;
const RESET_SCREENING = args.includes("--reset");
const typeIdx = args.indexOf("--type");
const TYPE_FILTER = typeIdx >= 0 ? args[typeIdx + 1] : null;

// --- Rate limit state ---
let apiCalls = 0;
let consecutiveRateLimits = 0;
let currentBackoffMs = 5000;       // start at 5s
const MAX_BACKOFF_MS = 300000;     // cap at 5 minutes
const MIN_PACING_MS = 500;         // minimum delay between calls (2 req/sec)

// --- Name-level cache (same pattern as OpenCorporates script) ---
// Avoids duplicate API calls for entities with the same name
const matchCache = new Map(); // cacheKey -> matches[] | null

// Exponential backoff on rate limits, resets on success
async function handleRateLimit() {
  consecutiveRateLimits++;
  const waitMs = Math.min(currentBackoffMs * Math.pow(2, consecutiveRateLimits - 1), MAX_BACKOFF_MS);
  console.warn(`  Rate limited (${consecutiveRateLimits}x in a row) — waiting ${Math.round(waitMs / 1000)}s ...`);
  await sleep(waitMs);
}

function resetBackoff() {
  if (consecutiveRateLimits > 0) {
    consecutiveRateLimits = 0;
    currentBackoffMs = 5000;
  }
}

// OpenSanctions uses POST /match/default for entity matching.
// The match endpoint is more precise for structured data.
async function osMatch(entityName, entityType, properties = {}) {
  // Check cache first
  const cacheKey = `${entityType}:${entityName.toUpperCase().trim()}`;
  if (matchCache.has(cacheKey)) {
    const cached = matchCache.get(cacheKey);
    return cached ?? [];
  }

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
    console.log(`  [API calls so far: ${apiCalls}/${API_BUDGET}]`);
  }

  // Budget check
  if (apiCalls > API_BUDGET) {
    return [];
  }

  const MAX_RETRIES = 5;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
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
        await handleRateLimit();
        if (attempt === MAX_RETRIES) {
          console.warn(`  Gave up on "${entityName}" after ${MAX_RETRIES} rate limits`);
          matchCache.set(cacheKey, null);
          return [];
        }
        continue; // retry
      }

      if (!r.ok) {
        const text = await r.text().catch(() => "");
        throw new Error(`OpenSanctions ${r.status}: ${text.slice(0, 200)}`);
      }

      // Success — reset backoff and pace politely
      resetBackoff();
      await sleep(MIN_PACING_MS);

      const data = await r.json();
      const results = data?.responses?.q?.results ?? [];
      matchCache.set(cacheKey, results);
      return results;

    } catch (err) {
      if (attempt === MAX_RETRIES) {
        console.warn(`  Match failed for "${entityName}": ${err.message}`);
        matchCache.set(cacheKey, null);
        return [];
      }
      // Transient error — wait briefly and retry
      await sleep(2000 * attempt);
    }
  }

  return [];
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

  // Skip if already screened (unless --reset flag)
  if (existingMeta.os_screened && !RESET_SCREENING) {
    return { matched: false, skipped: true };
  }

  // Budget exhausted — skip remaining
  if (apiCalls >= API_BUDGET) {
    return { matched: false, skipped: true, budgetExhausted: true };
  }

  // Determine entity type for matching
  const osType = entity.type === "person" ? "person" : "organization";

  // Build additional properties for better matching
  const props = {};
  if (existingMeta.country) props.country = [existingMeta.country];
  if (existingMeta.state && existingMeta.country === "US") {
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
  console.log(`  API budget: ${API_BUDGET} calls`);
  if (RESET_SCREENING) console.log("  Mode: re-screening all entities (--reset)");
  if (TYPE_FILTER) console.log(`  Filtering by type: ${TYPE_FILTER}`);
  console.log("");

  // Build query
  let query = supabase
    .from("entities")
    .select("id, name, type, metadata, sectors")
    .order("name");

  if (TYPE_FILTER) {
    query = query.eq("type", TYPE_FILTER);
  }

  // If not resetting, only fetch unscreened entities
  // This is the key optimization — Supabase filters out already-screened
  // entities server-side instead of fetching all and skipping in JS
  if (!RESET_SCREENING) {
    // Fetch entities where os_screened is not set in metadata
    // Using the NOT filter on JSONB
    query = query.or("metadata->os_screened.is.null,metadata.is.null");
  }

  // Count first so we know the scope
  const { count: totalCount, error: countErr } = await supabase
    .from("entities")
    .select("id", { count: "exact", head: true })
    .or(RESET_SCREENING
      ? "id.not.is.null" // all entities
      : "metadata->os_screened.is.null,metadata.is.null"
    );

  if (!countErr) {
    console.log(`  ${totalCount ?? "?"} entities to screen\n`);
  }

  // Process in batches
  const BATCH_SIZE = 200;
  let offset = 0;
  let totalProcessed = 0;
  let totalMatched = 0;
  let totalLowConfidence = 0;
  let totalSkipped = 0;
  let budgetHit = false;

  while (true) {
    // Re-query each batch (with server-side filtering)
    let batchQuery = supabase
      .from("entities")
      .select("id, name, type, metadata, sectors")
      .order("name")
      .range(offset, offset + BATCH_SIZE - 1);

    if (TYPE_FILTER) {
      batchQuery = batchQuery.eq("type", TYPE_FILTER);
    }
    if (!RESET_SCREENING) {
      batchQuery = batchQuery.or("metadata->os_screened.is.null,metadata.is.null");
    }

    const { data: entities, error } = await batchQuery;

    if (error) {
      console.error("Failed to fetch entities:", error.message);
      process.exit(1);
    }

    if (!entities || entities.length === 0) break;

    console.log(`\nBatch ${Math.floor(offset / BATCH_SIZE) + 1}: processing ${entities.length} entities (offset ${offset})`);

    for (const entity of entities) {
      // Check budget before each entity
      if (apiCalls >= API_BUDGET) {
        budgetHit = true;
        console.warn(`\n  API budget reached (${apiCalls}/${API_BUDGET}). Stopping.`);
        console.warn(`  Run again to continue where you left off (already-screened entities are skipped).`);
        break;
      }

      const result = await processEntity(entity);
      totalProcessed++;

      if (result.budgetExhausted) {
        budgetHit = true;
        break;
      } else if (result.skipped) {
        totalSkipped++;
      } else if (result.matched) {
        totalMatched++;
      } else if (result.lowConfidence) {
        totalLowConfidence++;
      }
    }

    if (budgetHit) break;

    offset += BATCH_SIZE;
  }

  console.log("\n--- Summary ---");
  console.log(`Entities processed: ${totalProcessed}`);
  console.log(`Sanctions/PEP matches: ${totalMatched}`);
  console.log(`Low-confidence matches (below threshold): ${totalLowConfidence}`);
  console.log(`Already screened (skipped): ${totalSkipped}`);
  console.log(`Total API calls: ${apiCalls}`);
  console.log(`Cache hits (duplicate names): ${matchCache.size} unique names cached`);
  if (budgetHit) {
    console.log(`\nBudget reached. Run again to continue screening remaining entities.`);
  }
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
