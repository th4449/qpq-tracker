// scripts/ingest/littlesis-review.js
//
// Admin CLI for reviewing unconfirmed LittleSis → QPQ crosswalk matches.
//
// Two modes:
//   1. EXPORT — dump pending matches to a JSON file for human review
//   2. IMPORT — read a reviewed JSON file and apply confirm/reject decisions
//
// Usage:
//   node scripts/ingest/littlesis-review.js --export           # writes pending matches to data/littlesis/review-queue.json
//   node scripts/ingest/littlesis-review.js --export --limit 100
//   node scripts/ingest/littlesis-review.js --import           # reads decisions from data/littlesis/review-queue.json
//   node scripts/ingest/littlesis-review.js --stats            # print crosswalk statistics
//   node scripts/ingest/littlesis-review.js --auto-confirm 0.85  # auto-confirm all pending matches above this threshold
//
// The exported JSON is an array of objects, one per match:
//   {
//     "littlesis_id": 12345,
//     "littlesis_name": "Koch Industries",
//     "littlesis_type": "Org",
//     "littlesis_blurb": "...",
//     "entity_id": "uuid-...",
//     "entity_name": "Koch Industries Inc",
//     "entity_type": "organization",
//     "similarity": 0.72,
//     "decision": null          ← reviewer fills in "confirm" or "reject"
//   }
//
// The reviewer opens the file, sets "decision" to "confirm" or "reject"
// for each row, then runs --import to apply.

const fs = require("fs");
const path = require("path");
const { supabase, sleep } = require("./_lib");

const DATA_DIR = path.resolve(__dirname, "..", "..", "data", "littlesis");
const REVIEW_FILE = path.join(DATA_DIR, "review-queue.json");

const args = process.argv.slice(2);
const MODE_EXPORT = args.includes("--export");
const MODE_IMPORT = args.includes("--import");
const MODE_STATS = args.includes("--stats");
const autoConfirmIdx = args.indexOf("--auto-confirm");
const AUTO_CONFIRM_THRESHOLD = autoConfirmIdx >= 0
  ? parseFloat(args[autoConfirmIdx + 1])
  : null;
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : 500;

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

// ---------------------------------------------------------------------------
// STATS — print crosswalk summary
// ---------------------------------------------------------------------------
async function printStats() {
  log("=== Crosswalk Statistics ===");

  // Total LittleSis entities loaded
  const { count: totalLS } = await supabase
    .from("littlesis_entities")
    .select("*", { count: "exact", head: true });
  log(`  LittleSis entities in staging: ${(totalLS || 0).toLocaleString()}`);

  // Total LittleSis relationships loaded
  const { count: totalRels } = await supabase
    .from("littlesis_relationships")
    .select("*", { count: "exact", head: true });
  log(`  LittleSis relationships in staging: ${(totalRels || 0).toLocaleString()}`);

  // QPQ entities with littlesis_id (confirmed matches)
  const { count: confirmed } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true })
    .not("external_ids->>littlesis_id", "is", null);
  log(`  QPQ entities with confirmed LittleSis match: ${(confirmed || 0).toLocaleString()}`);

  // Crosswalk overrides breakdown
  const { count: pendingCount } = await supabase
    .from("littlesis_crosswalk_overrides")
    .select("*", { count: "exact", head: true })
    .is("confirmed", null);
  log(`  Pending review (crosswalk_overrides): ${(pendingCount || 0).toLocaleString()}`);

  const { count: confirmedOverrides } = await supabase
    .from("littlesis_crosswalk_overrides")
    .select("*", { count: "exact", head: true })
    .eq("confirmed", true);
  log(`  Confirmed (crosswalk_overrides): ${(confirmedOverrides || 0).toLocaleString()}`);

  const { count: rejectedOverrides } = await supabase
    .from("littlesis_crosswalk_overrides")
    .select("*", { count: "exact", head: true })
    .eq("confirmed", false);
  log(`  Rejected (crosswalk_overrides): ${(rejectedOverrides || 0).toLocaleString()}`);

  // Similarity distribution for pending
  if (pendingCount > 0) {
    const { data: pendingRows } = await supabase
      .from("littlesis_crosswalk_overrides")
      .select("similarity")
      .is("confirmed", null)
      .order("similarity", { ascending: false })
      .limit(1000);

    if (pendingRows && pendingRows.length > 0) {
      const sims = pendingRows.map((r) => r.similarity).filter(Boolean);
      const above80 = sims.filter((s) => s > 0.8).length;
      const between70_80 = sims.filter((s) => s > 0.7 && s <= 0.8).length;
      const between60_70 = sims.filter((s) => s >= 0.6 && s <= 0.7).length;
      log(`  Similarity distribution (pending, sampled ${sims.length}):`);
      log(`    > 0.80: ${above80}`);
      log(`    0.70-0.80: ${between70_80}`);
      log(`    0.60-0.70: ${between60_70}`);
    }
  }
}

// ---------------------------------------------------------------------------
// EXPORT — dump pending matches for review
// ---------------------------------------------------------------------------
async function exportQueue() {
  log("=== Exporting pending matches ===");

  // Get pending crosswalk overrides with both LittleSis and QPQ entity data
  const queue = [];
  let offset = 0;
  const PAGE = 200;

  while (queue.length < LIMIT) {
    const remaining = LIMIT - queue.length;
    const pageSize = Math.min(PAGE, remaining);

    const { data: overrides, error } = await supabase
      .from("littlesis_crosswalk_overrides")
      .select("littlesis_id, entity_id, similarity")
      .is("confirmed", null)
      .order("similarity", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: override page failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }
    if (!overrides || overrides.length === 0) break;

    // Batch-fetch LittleSis entities
    const lsIds = overrides.map((o) => o.littlesis_id);
    const { data: lsEntities } = await supabase
      .from("littlesis_entities")
      .select("littlesis_id, name, primary_ext, blurb, website")
      .in("littlesis_id", lsIds);

    const lsMap = new Map();
    if (lsEntities) {
      for (const ls of lsEntities) lsMap.set(ls.littlesis_id, ls);
    }

    // Batch-fetch QPQ entities
    const qpqIds = overrides.map((o) => o.entity_id).filter(Boolean);
    const { data: qpqEntities } = await supabase
      .from("entities")
      .select("id, name, type, description")
      .in("id", qpqIds);

    const qpqMap = new Map();
    if (qpqEntities) {
      for (const e of qpqEntities) qpqMap.set(e.id, e);
    }

    for (const override of overrides) {
      const ls = lsMap.get(override.littlesis_id);
      const qpq = qpqMap.get(override.entity_id);

      queue.push({
        littlesis_id: override.littlesis_id,
        littlesis_name: ls?.name || "(unknown)",
        littlesis_type: ls?.primary_ext || null,
        littlesis_blurb: ls?.blurb || null,
        littlesis_url: `https://littlesis.org/entities/${override.littlesis_id}`,
        littlesis_website: ls?.website || null,
        entity_id: override.entity_id,
        entity_name: qpq?.name || "(unknown)",
        entity_type: qpq?.type || null,
        entity_description: qpq?.description || null,
        entity_url: `https://quidproquotracker.org/entity/${override.entity_id}`,
        similarity: override.similarity,
        decision: null,
      });
    }

    offset += pageSize;
    if (overrides.length < pageSize) break;
    await sleep(100);
  }

  // Ensure data directory exists
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  fs.writeFileSync(REVIEW_FILE, JSON.stringify(queue, null, 2));
  log(`  Exported ${queue.length} pending matches to ${REVIEW_FILE}`);
  log(`  Edit the file: set "decision" to "confirm" or "reject" for each row.`);
  log(`  Then run: node scripts/ingest/littlesis-review.js --import`);
}

// ---------------------------------------------------------------------------
// IMPORT — apply review decisions
// ---------------------------------------------------------------------------
async function importDecisions() {
  log("=== Importing review decisions ===");

  if (!fs.existsSync(REVIEW_FILE)) {
    log(`  ERROR: ${REVIEW_FILE} not found. Run --export first.`);
    process.exit(1);
  }

  const raw = fs.readFileSync(REVIEW_FILE, "utf-8");
  let rows;
  try {
    rows = JSON.parse(raw);
  } catch (err) {
    log(`  ERROR: could not parse ${REVIEW_FILE}: ${err.message}`);
    process.exit(1);
  }

  if (!Array.isArray(rows)) {
    log("  ERROR: expected a JSON array.");
    process.exit(1);
  }

  let confirmed = 0;
  let rejected = 0;
  let skipped = 0;
  let errors = 0;

  for (const row of rows) {
    if (!row.decision) {
      skipped++;
      continue;
    }

    const decision = row.decision.toLowerCase().trim();
    if (decision !== "confirm" && decision !== "reject") {
      log(`  Skipping row ${row.littlesis_id}: unknown decision "${row.decision}"`);
      skipped++;
      continue;
    }

    const isConfirm = decision === "confirm";

    // Update crosswalk override
    const { error: overrideErr } = await supabase
      .from("littlesis_crosswalk_overrides")
      .update({
        confirmed: isConfirm,
        reviewed_at: new Date().toISOString(),
        reviewed_by: "human_review",
      })
      .eq("littlesis_id", row.littlesis_id)
      .eq("entity_id", row.entity_id);

    if (overrideErr) {
      log(`  Error updating override for ${row.littlesis_id}: ${overrideErr.message}`);
      errors++;
      continue;
    }

    // If confirmed, write littlesis_id into QPQ entity external_ids
    if (isConfirm && row.entity_id) {
      const { data: ent } = await supabase
        .from("entities")
        .select("external_ids")
        .eq("id", row.entity_id)
        .single();

      if (ent) {
        const extIds = ent.external_ids || {};
        extIds.littlesis_id = row.littlesis_id;
        const { error: updateErr } = await supabase
          .from("entities")
          .update({ external_ids: extIds })
          .eq("id", row.entity_id);

        if (updateErr) {
          log(`  Error writing littlesis_id to entity ${row.entity_id}: ${updateErr.message}`);
          errors++;
          continue;
        }
      }
      confirmed++;
    } else {
      rejected++;
    }

    // Polite delay
    if ((confirmed + rejected) % 50 === 0) {
      await sleep(100);
    }
  }

  log(`  Results: ${confirmed} confirmed, ${rejected} rejected, ${skipped} skipped, ${errors} errors`);
}

// ---------------------------------------------------------------------------
// AUTO-CONFIRM — bulk-confirm all pending above threshold
// ---------------------------------------------------------------------------
async function autoConfirm(threshold) {
  log(`=== Auto-confirming pending matches with similarity > ${threshold} ===`);

  let total = 0;
  let offset = 0;
  const PAGE = 200;

  while (true) {
    const { data: overrides, error } = await supabase
      .from("littlesis_crosswalk_overrides")
      .select("id, littlesis_id, entity_id, similarity")
      .is("confirmed", null)
      .gt("similarity", threshold)
      .range(offset, offset + PAGE - 1);

    if (error) {
      // Silent truncation here looks like a smaller LittleSis corpus, not a
      // failure, so the run stops rather than continuing on a partial read.
      log(`  FATAL: override page failed at offset ${offset} — ${error.message}`);
      log("  Refusing to continue from a partial read.");
      process.exit(1);
    }
    if (!overrides || overrides.length === 0) break;

    for (const override of overrides) {
      // Mark as confirmed
      await supabase
        .from("littlesis_crosswalk_overrides")
        .update({
          confirmed: true,
          reviewed_at: new Date().toISOString(),
          reviewed_by: `auto_threshold_${threshold}`,
        })
        .eq("id", override.id);

      // Write littlesis_id into QPQ entity
      if (override.entity_id) {
        const { data: ent } = await supabase
          .from("entities")
          .select("external_ids")
          .eq("id", override.entity_id)
          .single();

        if (ent) {
          const extIds = ent.external_ids || {};
          if (!extIds.littlesis_id) {
            extIds.littlesis_id = override.littlesis_id;
            await supabase
              .from("entities")
              .update({ external_ids: extIds })
              .eq("id", override.entity_id);
          }
        }
      }

      total++;
    }

    log(`  ${total} confirmed so far...`);
    offset += PAGE;
    if (overrides.length < PAGE) break;
    await sleep(200);
  }

  log(`  Auto-confirmed ${total} matches above threshold ${threshold}.`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  if (MODE_STATS) {
    await printStats();
  } else if (MODE_EXPORT) {
    await exportQueue();
  } else if (MODE_IMPORT) {
    await importDecisions();
  } else if (AUTO_CONFIRM_THRESHOLD !== null) {
    await autoConfirm(AUTO_CONFIRM_THRESHOLD);
  } else {
    console.log("Usage:");
    console.log("  --stats              Print crosswalk statistics");
    console.log("  --export             Export pending matches to JSON for review");
    console.log("  --export --limit N   Export at most N matches (default 500)");
    console.log("  --import             Apply confirm/reject decisions from JSON");
    console.log("  --auto-confirm 0.85  Auto-confirm all pending above threshold");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
