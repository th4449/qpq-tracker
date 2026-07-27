// scripts/ingest/littlesis-bulk.js
//
// Bulk ingestion of LittleSis entity and relationship data into QPQ Tracker.
//
// LittleSis (littlesis.org) is a free, open database of who-knows-who at the
// top of the power structure, maintained by the Public Accountability
// Initiative under CC BY-SA 4.0. The data deepens QPQ's relationship graph
// with board seats, family ties, ownership, lobbying, and social connections
// that FEC filings alone do not capture.
//
// Four sequential phases, each idempotent and restartable:
//   A — Bulk entity load from entities.json.gz
//   B — Bulk relationship load from relationships.json.gz
//   C — Crosswalk resolution (Tier 1 external ID + Tier 2 fuzzy name)
//   D — Relationship promotion to QPQ production tables
//
// Prerequisites:
//   - .env.local with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
//   - Migration 087_littlesis_tables.sql applied
//   - Bulk data files downloaded from https://littlesis.org/database/bulk_data
//     into data/littlesis/
//
// Usage:
//   node --max-old-space-size=4096 scripts/ingest/littlesis-bulk.js
//   node scripts/ingest/littlesis-bulk.js --phase A       # run only Phase A
//   node scripts/ingest/littlesis-bulk.js --phase B       # run only Phase B
//   node scripts/ingest/littlesis-bulk.js --phase C       # run only Phase C
//   node scripts/ingest/littlesis-bulk.js --phase D       # run only Phase D
//   node scripts/ingest/littlesis-bulk.js --dry-run       # preview without DB writes
//   node scripts/ingest/littlesis-bulk.js --api           # use API instead of bulk files
//   node scripts/ingest/littlesis-bulk.js --api --max-pages 10  # limit API pages

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const https = require("https");
const { supabase, sleep, upsertEntity, upsertSource, upsertRelationship } = require("./_lib");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const DATA_DIR = path.resolve(__dirname, "..", "..", "data", "littlesis");
const BATCH_SIZE = 200;       // rows per DB upsert chunk
const API_DELAY_MS = 1100;    // polite 1-second delay between API calls
const CROSSWALK_HIGH = 0.8;   // auto-confirm above this threshold
const CROSSWALK_LOW = 0.6;    // minimum threshold for review candidates

// LittleSis relationship category → QPQ relationship_type mapping
// (from Section 4 of the design doc)
const CATEGORY_MAP = {
  1:  "employed_by",    // Position (board, executive, officer)
  2:  null,             // Education (skip — low investigative value)
  3:  "employed_by",    // Membership (fellow, advisory board, club)
  4:  "enabled",        // Family (spouse, parent, child — bundling networks)
  5:  "donated_to",     // Donation (cross-reference with FEC for dedup)
  6:  "enabled",        // Transaction (business deals, contracts)
  7:  "lobbied_for",    // Lobbying (cross-reference with LobbyView for dedup)
  8:  "enabled",        // Social (co-attendees, social connections)
  9:  "employed_by",    // Professional (partner, co-founder, advisor)
  10: "enabled",        // Ownership (shareholder, subsidiary)
  11: "employed_by",    // Hierarchy (reports-to within org)
  12: "enabled",        // Generic (catch-all)
};

// LittleSis category names for logging and descriptions
const CATEGORY_NAMES = {
  1: "Position", 2: "Education", 3: "Membership", 4: "Family",
  5: "Donation", 6: "Transaction", 7: "Lobbying", 8: "Social",
  9: "Professional", 10: "Ownership", 11: "Hierarchy", 12: "Generic",
};

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const USE_API = args.includes("--api");
const phaseIdx = args.indexOf("--phase");
const PHASE_FILTER = phaseIdx >= 0 ? args[phaseIdx + 1]?.toUpperCase() : null;
const maxPagesIdx = args.indexOf("--max-pages");
const MAX_PAGES = maxPagesIdx >= 0 ? parseInt(args[maxPagesIdx + 1], 10) : Infinity;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

/** Fetch JSON from a URL with retry. */
async function fetchJSON(url, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const body = await new Promise((resolve, reject) => {
        https.get(url, (res) => {
          if (res.statusCode === 429) {
            reject(new Error("RATE_LIMITED"));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }
          let data = "";
          res.on("data", (chunk) => { data += chunk; });
          res.on("end", () => resolve(data));
          res.on("error", reject);
        }).on("error", reject);
      });
      return JSON.parse(body);
    } catch (err) {
      if (err.message === "RATE_LIMITED" && attempt < retries) {
        const wait = 5000 * Math.pow(2, attempt);
        log(`  Rate limited, waiting ${wait / 1000}s...`);
        await sleep(wait);
        continue;
      }
      if (attempt < retries) {
        await sleep(2000 * Math.pow(2, attempt));
        continue;
      }
      throw err;
    }
  }
}

/**
 * Stream a gzipped JSON file and call processBatch() when a batch fills up.
 * Uses chunk-based brace-counting instead of readline so it can handle
 * single-line JSON arrays of any size (e.g. LittleSis bulk exports where
 * the entire file is [{...},{...},...] with no newlines).
 */
async function streamGzippedJSON(filePath, batchSize, transformRow, processBatch) {
  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(filePath);
    const gunzip = zlib.createGunzip();
    const stream = input.pipe(gunzip);

    let batch = [];
    let totalRows = 0;
    let objBuffer = "";     // accumulates chars for the current JSON object
    let depth = 0;          // brace nesting depth
    let inString = false;   // whether we are inside a JSON string
    let escaped = false;    // whether the previous char was a backslash
    let started = false;    // whether we have entered the top-level array
    let paused = false;

    function extractObject(str) {
      try {
        return JSON.parse(str);
      } catch {
        return null;
      }
    }

    async function flushBatch() {
      if (batch.length === 0) return;
      paused = true;
      stream.pause();
      const toFlush = batch.splice(0, batch.length);
      try {
        await processBatch(toFlush, totalRows);
      } catch (err) {
        reject(err);
        return;
      }
      paused = false;
      stream.resume();
    }

    stream.on("data", (chunk) => {
      const text = chunk.toString("utf8");

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        // Handle string escaping
        if (inString) {
          objBuffer += ch;
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }

        // Outside a string
        if (ch === '"' && depth > 0) {
          inString = true;
          objBuffer += ch;
          continue;
        }

        if (ch === "{") {
          if (!started) started = true;
          if (depth === 0) {
            objBuffer = "{";
          } else {
            objBuffer += ch;
          }
          depth++;
          continue;
        }

        if (ch === "}") {
          depth--;
          objBuffer += ch;

          if (depth === 0 && objBuffer.length > 0) {
            const obj = extractObject(objBuffer);
            objBuffer = "";

            if (obj) {
              const transformed = transformRow(obj);
              if (transformed) {
                batch.push(transformed);
                totalRows++;
              }
            }

            if (batch.length >= batchSize && !paused) {
              // Process remaining chars in this chunk after flush
              const remaining = text.slice(i + 1);
              flushBatch().then(() => {
                // Re-feed remaining text if any
                if (remaining.length > 0) {
                  stream.unshift(Buffer.from(remaining, "utf8"));
                }
              });
              return; // stop processing this chunk
            }
          }
          continue;
        }

        // Skip top-level array brackets and commas between objects
        if (depth === 0 && (ch === "[" || ch === "]" || ch === "," || ch === " " || ch === "\n" || ch === "\r" || ch === "\t")) {
          if (ch === "[") started = true;
          continue;
        }

        if (depth > 0) {
          objBuffer += ch;
        }
      }
    });

    stream.on("end", () => {
      // Flush any remaining partial object
      if (objBuffer.length > 0 && depth === 0) {
        const obj = extractObject(objBuffer);
        if (obj) {
          const transformed = transformRow(obj);
          if (transformed) {
            batch.push(transformed);
            totalRows++;
          }
        }
      }

      if (batch.length > 0) {
        processBatch(batch, totalRows).then(() => resolve(totalRows)).catch(reject);
      } else {
        resolve(totalRows);
      }
    });

    stream.on("error", reject);
    gunzip.on("error", reject);
  });
}

/**
 * Batch upsert into a staging table using ON CONFLICT DO UPDATE.
 * Splits into sub-chunks to stay under Supabase payload limits.
 */
async function upsertStagingBatch(table, rows, conflictCol) {
  if (rows.length === 0 || DRY_RUN) return rows.length;
  const CHUNK = 50;
  let inserted = 0;

  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await supabase
        .from(table)
        .upsert(chunk, { onConflict: conflictCol, ignoreDuplicates: false });

      if (!error) {
        inserted += chunk.length;
        break;
      }

      if (attempt < 2) {
        log(`  Retry ${attempt + 1}/3 on ${table}: ${error.message}`);
        await sleep(2000 * Math.pow(2, attempt));
      } else {
        log(`  ERROR on ${table} after 3 attempts: ${error.message}`);
        log(`  First row in failing chunk: ${JSON.stringify(chunk[0]).slice(0, 200)}`);
      }
    }
  }
  return inserted;
}

// ======================================================================
// PHASE A — Bulk entity load
// ======================================================================
async function phaseA() {
  log("=== Phase A: Bulk entity load ===");

  const filePath = path.join(DATA_DIR, "entities.json.gz");

  if (USE_API) {
    log("Using API mode for entity loading...");
    return await phaseA_api();
  }

  if (!fs.existsSync(filePath)) {
    log(`ERROR: ${filePath} not found.`);
    log("Download from https://littlesis.org/database/bulk_data");
    log("Place entities.json.gz in data/littlesis/");
    process.exit(1);
  }

  log(`Reading ${filePath}...`);

  let total = 0;
  const count = await streamGzippedJSON(filePath, BATCH_SIZE, (obj) => {
    // Transform LittleSis entity JSON to our staging schema.
    // Bulk export format wraps data in {type, id, attributes: {...}}.
    const a = obj.attributes || obj;
    const id = obj.id || a.id;
    const name = a.name;
    if (!id || !name) return null;

    return {
      littlesis_id: id,
      name: name,
      primary_ext: a.primary_ext || a.primary_type || null,
      blurb: a.blurb || null,
      summary: a.summary || null,
      website: a.website || null,
      aliases: JSON.stringify(a.aliases || []),
      types: JSON.stringify(a.types || a.extensions || []),
      external_links: JSON.stringify(a.external_links || a.extensions || {}),
      raw_data: JSON.stringify(obj),
    };
  }, async (batch, rowsSoFar) => {
    total = rowsSoFar;
    const inserted = await upsertStagingBatch("littlesis_entities", batch, "littlesis_id");
    if (total % 10000 < BATCH_SIZE) {
      log(`  ${total.toLocaleString()} entities processed, ${inserted} in last batch`);
    }
  });

  log(`Phase A complete: ${total.toLocaleString()} entities loaded.`);
  return total;
}

/** Phase A via API (fallback when bulk files unavailable) */
async function phaseA_api() {
  log("Fetching entities via LittleSis API (slower than bulk)...");

  let page = 1;
  let total = 0;
  let hasMore = true;

  while (hasMore && page <= MAX_PAGES) {
    const url = `https://littlesis.org/api/entities?page=${page}&per_page=100`;
    log(`  Fetching page ${page}...`);

    try {
      const json = await fetchJSON(url);
      const entities = json.data || json.entities || [];

      if (entities.length === 0) {
        hasMore = false;
        break;
      }

      const rows = entities.map((e) => ({
        littlesis_id: e.id,
        name: e.attributes?.name || e.name,
        primary_ext: e.attributes?.primary_ext || e.primary_ext || null,
        blurb: e.attributes?.blurb || e.blurb || null,
        summary: e.attributes?.summary || e.summary || null,
        website: e.attributes?.website || e.website || null,
        aliases: JSON.stringify(e.attributes?.aliases || []),
        types: JSON.stringify(e.attributes?.types || []),
        external_links: JSON.stringify(e.attributes?.external_links || {}),
        raw_data: JSON.stringify(e),
      })).filter((r) => r.littlesis_id && r.name);

      await upsertStagingBatch("littlesis_entities", rows, "littlesis_id");
      total += rows.length;
      log(`  Page ${page}: ${rows.length} entities (${total} total)`);

      hasMore = entities.length === 100;
      page++;
      await sleep(API_DELAY_MS);
    } catch (err) {
      log(`  Error on page ${page}: ${err.message}`);
      if (page > 1) break; // partial success is fine
      throw err;
    }
  }

  log(`Phase A (API): ${total.toLocaleString()} entities loaded.`);
  return total;
}

// ======================================================================
// PHASE B — Bulk relationship load
// ======================================================================
async function phaseB() {
  log("=== Phase B: Bulk relationship load ===");

  const filePath = path.join(DATA_DIR, "relationships.json.gz");

  if (USE_API) {
    log("Skipping Phase B in API mode (relationships loaded per-entity in Phase C/D)");
    return 0;
  }

  if (!fs.existsSync(filePath)) {
    log(`ERROR: ${filePath} not found.`);
    log("Download from https://littlesis.org/database/bulk_data");
    log("Place relationships.json.gz in data/littlesis/");
    process.exit(1);
  }

  log(`Reading ${filePath}...`);

  let total = 0;
  const count = await streamGzippedJSON(filePath, BATCH_SIZE, (obj) => {
    // Bulk export format wraps data in {type, id, attributes: {...}}.
    const a = obj.attributes || obj;
    const id = obj.id || a.id;
    const entity1 = a.entity1_id;
    const entity2 = a.entity2_id;
    if (!id || !entity1 || !entity2) return null;
    const catId = parseInt(a.category_id, 10);
    if (isNaN(catId) || catId < 1 || catId > 12) return null;

    return {
      littlesis_rel_id: id,
      entity1_id: entity1,
      entity2_id: entity2,
      category_id: catId,
      description1: a.description1 || a.description || null,
      description2: a.description2 || null,
      amount: a.amount ? parseFloat(a.amount) : null,
      start_date: a.start_date || null,
      end_date: a.end_date || null,
      is_current: a.is_current === true || a.is_current === "1" || a.is_current === 1 ? true
                : a.is_current === false || a.is_current === "0" || a.is_current === 0 ? false
                : null,
      raw_data: JSON.stringify(obj),
    };
  }, async (batch, rowsSoFar) => {
    total = rowsSoFar;
    const inserted = await upsertStagingBatch("littlesis_relationships", batch, "littlesis_rel_id");
    if (total % 10000 < BATCH_SIZE) {
      log(`  ${total.toLocaleString()} relationships processed, ${inserted} in last batch`);
    }
  });

  log(`Phase B complete: ${total.toLocaleString()} relationships loaded.`);
  return total;
}

// ======================================================================
// PHASE C — Crosswalk resolution
// ======================================================================
async function phaseC() {
  log("=== Phase C: Crosswalk resolution ===");

  // Step 1: Count LittleSis entities loaded
  const { count: lsCount } = await supabase
    .from("littlesis_entities")
    .select("*", { count: "exact", head: true });
  log(`  ${(lsCount || 0).toLocaleString()} LittleSis entities in staging table.`);

  if (!lsCount || lsCount === 0) {
    log("  No entities to crosswalk. Run Phase A first.");
    return { tier1: 0, tier2High: 0, tier2Review: 0 };
  }

  // Step 2: Tier 1 — External ID matches
  // Find LittleSis entities that have FEC committee IDs or OpenSecrets CRP IDs
  // and match them to QPQ entities with the same IDs.
  log("  Tier 1: External ID matching...");

  let tier1Count = 0;

  // Match on FEC committee ID
  const { data: fecMatches } = await supabase.rpc("match_littlesis_fec_ids") || { data: null };

  // If the RPC doesn't exist, fall back to manual query
  if (!fecMatches) {
    // Fetch LittleSis entities that have FEC-like keys in external_links
    const { data: lsWithFec } = await supabase
      .from("littlesis_entities")
      .select("littlesis_id, name, external_links")
      .not("external_links", "eq", "{}")
      .limit(5000);

    if (lsWithFec) {
      for (const ls of lsWithFec) {
        let extLinks;
        try {
          extLinks = typeof ls.external_links === "string"
            ? JSON.parse(ls.external_links)
            : ls.external_links;
        } catch { continue; }

        // Try FEC committee ID match
        const fecId = extLinks?.fec_committee_id || extLinks?.fec;
        if (fecId) {
          const { data: qpqMatch } = await supabase
            .from("entities")
            .select("id, name")
            .filter("external_ids->>fec_committee_id", "eq", fecId)
            .limit(1);

          if (qpqMatch && qpqMatch.length > 0) {
            if (!DRY_RUN) {
              // Write littlesis_id into QPQ entity's external_ids
              const { data: ent } = await supabase
                .from("entities")
                .select("external_ids")
                .eq("id", qpqMatch[0].id)
                .single();

              if (ent) {
                const extIds = ent.external_ids || {};
                extIds.littlesis_id = ls.littlesis_id;
                await supabase
                  .from("entities")
                  .update({ external_ids: extIds })
                  .eq("id", qpqMatch[0].id);
              }
            }
            tier1Count++;
          }
        }

        // Try OpenSecrets CRP ID match
        const crpId = extLinks?.opensecrets_id || extLinks?.crp || extLinks?.opensecrets;
        if (crpId) {
          const { data: qpqMatch } = await supabase
            .from("entities")
            .select("id, name")
            .filter("external_ids->>opensecrets_id", "eq", crpId)
            .limit(1);

          if (qpqMatch && qpqMatch.length > 0) {
            if (!DRY_RUN) {
              const { data: ent } = await supabase
                .from("entities")
                .select("external_ids")
                .eq("id", qpqMatch[0].id)
                .single();

              if (ent) {
                const extIds = ent.external_ids || {};
                if (!extIds.littlesis_id) {
                  extIds.littlesis_id = ls.littlesis_id;
                  await supabase
                    .from("entities")
                    .update({ external_ids: extIds })
                    .eq("id", qpqMatch[0].id);
                }
              }
            }
            tier1Count++;
          }
        }

        // Polite delay every 100 lookups
        if (tier1Count > 0 && tier1Count % 100 === 0) {
          await sleep(200);
        }
      }
    }
  }

  log(`  Tier 1 complete: ${tier1Count} external ID matches.`);

  // Step 3: Tier 2 — Fuzzy name matching via the littlesis_entity_map view
  // The view already computes pg_trgm similarity. We just need to read it
  // and act on the results.
  log("  Tier 2: Fuzzy name matching...");

  let tier2High = 0;
  let tier2Review = 0;
  let offset = 0;
  const PAGE = 500;

  while (true) {
    // Query the crosswalk view for fuzzy matches not yet processed
    const { data: matches, error } = await supabase
      .from("littlesis_entity_map")
      .select("*")
      .eq("match_tier", "high_confidence")
      .is("confirmed", null)
      .range(offset, offset + PAGE - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: crosswalk view query failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }

    if (!matches || matches.length === 0) break;

    for (const match of matches) {
      if (!DRY_RUN) {
        // Auto-confirm high-confidence matches: write littlesis_id
        const { data: ent } = await supabase
          .from("entities")
          .select("external_ids")
          .eq("id", match.entity_id)
          .single();

        if (ent) {
          const extIds = ent.external_ids || {};
          if (!extIds.littlesis_id) {
            extIds.littlesis_id = match.littlesis_id;
            await supabase
              .from("entities")
              .update({ external_ids: extIds })
              .eq("id", match.entity_id);
          }
        }

        // Record in overrides table as confirmed
        await supabase
          .from("littlesis_crosswalk_overrides")
          .upsert({
            littlesis_id: match.littlesis_id,
            entity_id: match.entity_id,
            similarity: match.name_similarity,
            confirmed: true,
            reviewed_at: new Date().toISOString(),
            reviewed_by: "auto_high_confidence",
          }, { onConflict: "littlesis_id,entity_id" });
      }
      tier2High++;
    }

    offset += PAGE;
    if (matches.length < PAGE) break;
    await sleep(200);
  }

  log(`  Tier 2 high-confidence: ${tier2High} auto-confirmed.`);

  // Queue review-band matches (0.6-0.8) into crosswalk_overrides as pending
  offset = 0;
  while (true) {
    const { data: reviewMatches, error } = await supabase
      .from("littlesis_entity_map")
      .select("*")
      .eq("match_tier", "review_needed")
      .is("confirmed", null)
      .range(offset, offset + PAGE - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: review match query failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }

    if (!reviewMatches || reviewMatches.length === 0) break;

    if (!DRY_RUN) {
      const overrideRows = reviewMatches.map((m) => ({
        littlesis_id: m.littlesis_id,
        entity_id: m.entity_id,
        similarity: m.name_similarity,
        confirmed: null, // pending human review
        reviewed_by: "system",
      }));

      await upsertStagingBatch("littlesis_crosswalk_overrides", overrideRows, "littlesis_id,entity_id");
    }

    tier2Review += reviewMatches.length;
    offset += PAGE;
    if (reviewMatches.length < PAGE) break;
    await sleep(200);
  }

  log(`  Tier 2 review-needed: ${tier2Review} queued for manual review.`);
  log(`Phase C complete. Tier 1: ${tier1Count}, Tier 2 high: ${tier2High}, Tier 2 review: ${tier2Review}`);

  return { tier1: tier1Count, tier2High, tier2Review };
}

// ======================================================================
// PHASE D — Relationship promotion
// ======================================================================
async function phaseD() {
  log("=== Phase D: Relationship promotion ===");

  // Get all confirmed crosswalk mappings (littlesis_id → QPQ entity_id)
  // by scanning entities for external_ids.littlesis_id
  log("  Building crosswalk lookup...");

  const crosswalk = new Map(); // littlesis_id → QPQ entity UUID
  let cwOffset = 0;
  const CW_PAGE = 1000;

  while (true) {
    const { data: entities, error } = await supabase
      .from("entities")
      .select("id, external_ids")
      .not("external_ids->>littlesis_id", "is", null)
      .range(cwOffset, cwOffset + CW_PAGE - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: crosswalk entity fetch failed at offset ${cwOffset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }

    if (!entities || entities.length === 0) break;

    for (const e of entities) {
      const lsId = e.external_ids?.littlesis_id;
      if (lsId) crosswalk.set(parseInt(lsId, 10), e.id);
    }

    cwOffset += CW_PAGE;
    if (entities.length < CW_PAGE) break;
  }

  log(`  Crosswalk has ${crosswalk.size} confirmed matches.`);

  if (crosswalk.size === 0) {
    log("  No crosswalk matches found. Run Phase C first.");
    return { promoted: 0, skipped: 0 };
  }

  // Iterate LittleSis relationships where BOTH entities have crosswalk matches
  log("  Promoting relationships...");

  let promoted = 0;
  let skippedNoMatch = 0;
  let skippedCategory = 0;
  let skippedDuplicate = 0;
  let skippedDonationDedup = 0;
  let errors = 0;
  let offset = 0;
  const PAGE = 500;

  while (true) {
    const { data: rels, error } = await supabase
      .from("littlesis_relationships")
      .select("*")
      .range(offset, offset + PAGE - 1)
      .order("littlesis_rel_id");

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: relationship fetch failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }

    if (!rels || rels.length === 0) break;

    for (const rel of rels) {
      const sourceQpqId = crosswalk.get(rel.entity1_id);
      const targetQpqId = crosswalk.get(rel.entity2_id);

      // Both entities must be matched
      if (!sourceQpqId || !targetQpqId) {
        skippedNoMatch++;
        continue;
      }

      // Map category to QPQ relationship type
      const qpqType = CATEGORY_MAP[rel.category_id];
      if (qpqType === null) {
        // Category explicitly skipped (Education)
        skippedCategory++;
        continue;
      }
      if (!qpqType) {
        skippedCategory++;
        continue;
      }

      // Donation dedup (category 5): check for existing FEC-sourced donations
      if (rel.category_id === 5 && rel.amount) {
        const { data: existingDonations } = await supabase
          .from("donations")
          .select("id")
          .eq("donor_id", sourceQpqId)
          .eq("recipient_id", targetQpqId)
          .gte("amount", rel.amount * 0.95)
          .lte("amount", rel.amount * 1.05)
          .limit(1);

        if (existingDonations && existingDonations.length > 0) {
          skippedDonationDedup++;
          continue;
        }
      }

      // Lobbying dedup (category 7): check for existing lobbied_for
      if (rel.category_id === 7) {
        const { data: existingLobby } = await supabase
          .from("relationships")
          .select("id")
          .eq("source_entity_id", sourceQpqId)
          .eq("target_entity_id", targetQpqId)
          .eq("relationship_type", "lobbied_for")
          .limit(1);

        if (existingLobby && existingLobby.length > 0) {
          skippedDuplicate++;
          continue;
        }
      }

      // Build relationship description
      const catName = CATEGORY_NAMES[rel.category_id] || "Related";
      let desc = rel.description1 || rel.description2 || `${catName} relationship (LittleSis)`;
      if (desc.length > 500) desc = desc.slice(0, 497) + "...";

      const sourceUrl = `https://littlesis.org/relationships/${rel.littlesis_rel_id}`;

      if (DRY_RUN) {
        promoted++;
        continue;
      }

      try {
        await upsertRelationship({
          source_entity_id: sourceQpqId,
          target_entity_id: targetQpqId,
          relationship_type: qpqType,
          description: desc,
          date: rel.start_date || null,
          source_url: sourceUrl,
          evidence_type: "government_record",
        });

        promoted++;
      } catch (err) {
        // Don't crash on individual relationship failures
        if (errors < 10) {
          log(`  Error promoting rel ${rel.littlesis_rel_id}: ${err.message}`);
        }
        errors++;
      }

      // Polite delay every 100 promotions
      if (promoted > 0 && promoted % 100 === 0) {
        if (promoted % 1000 === 0) {
          log(`  ${promoted.toLocaleString()} promoted, ${skippedNoMatch} no-match, ${skippedDuplicate + skippedDonationDedup} deduped`);
        }
        await sleep(100);
      }
    }

    offset += PAGE;
    if (rels.length < PAGE) break;
  }

  log(`Phase D complete.`);
  log(`  Promoted: ${promoted}`);
  log(`  Skipped (no crosswalk match): ${skippedNoMatch}`);
  log(`  Skipped (category skipped): ${skippedCategory}`);
  log(`  Skipped (existing lobbying dedup): ${skippedDuplicate}`);
  log(`  Skipped (donation dedup): ${skippedDonationDedup}`);
  log(`  Errors: ${errors}`);

  return { promoted, skipped: skippedNoMatch + skippedCategory + skippedDuplicate + skippedDonationDedup };
}

// ======================================================================
// Entity enrichment — fill QPQ entity gaps from LittleSis data
// ======================================================================
async function enrichEntities() {
  log("=== Entity enrichment ===");

  // Find QPQ entities that have a littlesis_id crosswalk match
  let enriched = 0;
  let offset = 0;
  const PAGE = 200;

  while (true) {
    const { data: entities, error } = await supabase
      .from("entities")
      .select("id, name, description, metadata, external_ids")
      .not("external_ids->>littlesis_id", "is", null)
      .range(offset, offset + PAGE - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: entity fetch failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }

    if (!entities || entities.length === 0) break;

    for (const ent of entities) {
      const lsId = parseInt(ent.external_ids?.littlesis_id, 10);
      if (!lsId) continue;

      // Fetch LittleSis data from staging
      const { data: lsData } = await supabase
        .from("littlesis_entities")
        .select("*")
        .eq("littlesis_id", lsId)
        .single();

      if (!lsData) continue;

      const updates = {};
      const meta = ent.metadata || {};
      const extIds = ent.external_ids || {};
      let changed = false;

      // Fill blank description with LittleSis blurb
      if (!ent.description && lsData.blurb) {
        updates.description = lsData.blurb;
        changed = true;
      }

      // Always store the longer summary in metadata
      if (lsData.summary && !meta.littlesis_summary) {
        meta.littlesis_summary = lsData.summary;
        changed = true;
      }

      // Fill website if missing
      if (!meta.website && lsData.website) {
        meta.website = lsData.website;
        changed = true;
      }

      // Merge aliases
      let extLinks;
      try {
        extLinks = typeof lsData.external_links === "string"
          ? JSON.parse(lsData.external_links)
          : lsData.external_links;
      } catch { extLinks = {}; }

      // Fill OpenSecrets ID if available and not already set
      if (!extIds.opensecrets_id && extLinks?.opensecrets_id) {
        extIds.opensecrets_id = extLinks.opensecrets_id;
        changed = true;
      }

      // Fill SEC CIK if available
      if (!extIds.sec_cik && extLinks?.sec_cik) {
        extIds.sec_cik = extLinks.sec_cik;
        changed = true;
      }

      // Store LittleSis type classifications
      if (lsData.types && !meta.littlesis_types) {
        try {
          meta.littlesis_types = typeof lsData.types === "string"
            ? JSON.parse(lsData.types)
            : lsData.types;
          changed = true;
        } catch { /* skip */ }
      }

      if (changed && !DRY_RUN) {
        updates.metadata = meta;
        updates.external_ids = extIds;
        await supabase.from("entities").update(updates).eq("id", ent.id);
        enriched++;
      } else if (changed) {
        enriched++;
      }
    }

    offset += PAGE;
    if (entities.length < PAGE) break;
    await sleep(200);
  }

  log(`Entity enrichment complete: ${enriched} entities updated.`);
  return enriched;
}

// ======================================================================
// Main
// ======================================================================
async function main() {
  log("LittleSis bulk ingestion");
  log(`Mode: ${DRY_RUN ? "DRY RUN" : "LIVE"}`);
  log(`Source: ${USE_API ? "API" : "Bulk files"}`);
  if (PHASE_FILTER) log(`Phase filter: ${PHASE_FILTER}`);

  const results = {};

  if (!PHASE_FILTER || PHASE_FILTER === "A") {
    results.phaseA = await phaseA();
  }

  if (!PHASE_FILTER || PHASE_FILTER === "B") {
    results.phaseB = await phaseB();
  }

  if (!PHASE_FILTER || PHASE_FILTER === "C") {
    results.phaseC = await phaseC();
  }

  if (!PHASE_FILTER || PHASE_FILTER === "D") {
    results.phaseD = await phaseD();
    // Enrich entities after relationship promotion
    results.enrichment = await enrichEntities();
  }

  log("");
  log("=== Summary ===");
  log(JSON.stringify(results, null, 2));
  log("Done.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
