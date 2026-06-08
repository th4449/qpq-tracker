#!/usr/bin/env node

// scripts/ingest/enrich-dark-money-eins.js
//
// Enriches dark money filers with IRS EINs by searching ProPublica
// Nonprofit Explorer. This is a prerequisite for propublica-schedule-i.js
// which needs EINs to look up 990 filings and trace grant chains.
//
// Dark money filers come from FEC Form 5/Form 9 ingestion with committee
// IDs (like C90012345) but no IRS Employer Identification Numbers (EINs).
// This script searches ProPublica by organization name and stores the
// discovered EIN in entity metadata and external_ids.
//
// Usage:
//   node scripts/ingest/enrich-dark-money-eins.js              # enrich all dark money filers missing EINs
//   node scripts/ingest/enrich-dark-money-eins.js --dry-run     # preview without writing
//   node scripts/ingest/enrich-dark-money-eins.js --force       # re-search even if EIN already set
//   node scripts/ingest/enrich-dark-money-eins.js --limit 5     # process only first N
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local.

const { supabase, sleep } = require("./_lib");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";

async function ppFetch(path) {
  const url = `${PP_BASE}${path}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
  });
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  Rate limited by ProPublica — waiting 30 seconds...");
      await sleep(30000);
      return ppFetch(path);
    }
    throw new Error(`ProPublica ${r.status} for ${path}`);
  }
  await sleep(500); // polite pacing
  return r.json();
}

// Clean a name for comparison — strip suffixes like "Inc", "LLC", punctuation
function normalizeName(name) {
  return (name || "")
    .toLowerCase()
    .replace(/\b(inc|llc|corp|ltd|co|the|of|for|and|in|on|to)\b/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Search ProPublica by name to discover an EIN
async function searchProPublica(name) {
  try {
    // Try the full name first
    const data = await ppFetch(`/search.json?q=${encodeURIComponent(name)}`);
    const results = data.organizations || [];
    if (results.length === 0) return null;

    const nameNorm = normalizeName(name);

    // Score results by name similarity
    let bestMatch = null;
    let bestScore = 0;

    for (const r of results) {
      const rNorm = normalizeName(r.name);

      // Exact match (after normalization)
      if (rNorm === nameNorm) {
        return {
          ein: String(r.ein),
          name: r.name,
          city: r.city,
          state: r.state,
          ntee_code: r.ntee_code,
          score: "exact",
        };
      }

      // Substring match (either direction)
      let score = 0;
      if (rNorm.includes(nameNorm) || nameNorm.includes(rNorm)) {
        score = 3;
      }
      // Word overlap scoring
      const nameWords = nameNorm.split(" ").filter(w => w.length > 2);
      const rWords = rNorm.split(" ").filter(w => w.length > 2);
      const overlap = nameWords.filter(w => rWords.includes(w)).length;
      const overlapRatio = nameWords.length > 0 ? overlap / nameWords.length : 0;

      if (overlapRatio > 0.6) score = Math.max(score, 2);
      if (overlapRatio > 0.4) score = Math.max(score, 1);

      if (score > bestScore) {
        bestScore = score;
        bestMatch = r;
      }
    }

    // Only return matches with reasonable confidence
    if (bestMatch && bestScore >= 2) {
      return {
        ein: String(bestMatch.ein),
        name: bestMatch.name,
        city: bestMatch.city,
        state: bestMatch.state,
        ntee_code: bestMatch.ntee_code,
        score: bestScore === 3 ? "substring" : "word_overlap",
      };
    }

    return null;
  } catch (err) {
    console.warn(`  Search failed for "${name}": ${err.message}`);
    return null;
  }
}

// Strip common FEC suffixes from committee names to improve search
function cleanNameForSearch(name) {
  return name
    .replace(/\s*-\s*(federal|non-federal|nonfederal)\s*/i, "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/\bINC\b\.?/i, "")
    .replace(/\bPAC\b/i, "")
    .replace(/\bISSUE ADS?\b/i, "")
    .replace(/\bPOLITICAL FUND\b/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  console.log("╔════════════════════════════════════════════════════════════════╗");
  console.log("║   Dark Money Filer — EIN Enrichment via ProPublica           ║");
  console.log("╠════════════════════════════════════════════════════════════════╣");
  console.log(`║   Started: ${new Date().toISOString().padEnd(50)}║`);
  if (DRY_RUN) console.log("║   Mode: --dry-run (preview only)                              ║");
  if (FORCE) console.log("║   Mode: --force (re-search all)                               ║");
  if (LIMIT) console.log(`║   Limit: ${String(LIMIT).padEnd(52)}║`);
  console.log("╚════════════════════════════════════════════════════════════════╝\n");

  // Fetch all dark money filers
  const { data: filers, error } = await supabase
    .from("entities")
    .select("id, name, type, metadata, external_ids")
    .eq("metadata->>dark_money_filer", "true")
    .order("name");

  if (error) {
    console.error("DB error:", error.message);
    process.exit(1);
  }

  // Filter to those missing EINs (unless --force)
  let entities = filers || [];
  if (!FORCE) {
    entities = entities.filter(e => {
      const m = e.metadata || {};
      const ext = e.external_ids || {};
      return !m.ein && !ext.ein;
    });
  }

  if (LIMIT) entities = entities.slice(0, LIMIT);

  console.log(`Total dark money filers: ${(filers || []).length}`);
  console.log(`Filers needing EINs: ${entities.length}\n`);

  if (entities.length === 0) {
    console.log("Nothing to do — all filers already have EINs.");
    return;
  }

  let found = 0;
  let notFound = 0;
  let updated = 0;
  const results = [];

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    const meta = entity.metadata || {};
    const ext = entity.external_ids || {};
    const committeeId = ext.fec_committee_id || meta.committee_id || "";

    console.log(`[${i + 1}/${entities.length}] ${entity.name}`);
    if (committeeId) console.log(`  FEC Committee: ${committeeId}`);

    // Clean the name for better search results
    const searchName = cleanNameForSearch(entity.name);
    if (searchName !== entity.name) {
      console.log(`  Search name: "${searchName}"`);
    }

    const result = await searchProPublica(searchName);

    if (!result) {
      console.log("  No ProPublica match found");
      notFound++;
      results.push({ name: entity.name, status: "not_found" });
      continue;
    }

    console.log(`  Found: ${result.name} (EIN ${result.ein}, ${result.city || "?"} ${result.state || "?"}) [${result.score}]`);
    found++;

    if (DRY_RUN) {
      results.push({ name: entity.name, ein: result.ein, ppName: result.name, status: "would_update" });
      continue;
    }

    // Update the entity with the discovered EIN
    const { error: updateError } = await supabase
      .from("entities")
      .update({
        metadata: {
          ...meta,
          ein: result.ein,
          ein_source: "propublica_search",
          ein_match_score: result.score,
          pp_name: result.name,
          pp_ntee_code: result.ntee_code,
          pp_state: result.state,
        },
        external_ids: {
          ...ext,
          ein: result.ein,
        },
      })
      .eq("id", entity.id);

    if (updateError) {
      console.warn(`  Update failed: ${updateError.message}`);
    } else {
      console.log("  Entity updated with EIN");
      updated++;
      results.push({ name: entity.name, ein: result.ein, ppName: result.name, status: "updated" });
    }
  }

  // Summary
  console.log("\n════════════════════════════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("════════════════════════════════════════════════════════════════");
  console.log(`  Total searched: ${entities.length}`);
  console.log(`  EINs found: ${found}`);
  console.log(`  Not found: ${notFound}`);
  if (!DRY_RUN) console.log(`  Entities updated: ${updated}`);
  console.log(`  Finished: ${new Date().toISOString()}`);
  console.log("════════════════════════════════════════════════════════════════\n");

  // Print found matches for review
  if (found > 0) {
    console.log("Matches found:");
    for (const r of results.filter(r => r.ein)) {
      console.log(`  ${r.name} → EIN ${r.ein} (${r.ppName}) [${r.status}]`);
    }
    console.log();
  }

  // Print not-found for manual review
  if (notFound > 0) {
    console.log("Not found (may need manual lookup):");
    for (const r of results.filter(r => r.status === "not_found")) {
      console.log(`  ${r.name}`);
    }
    console.log();
  }

  if (DRY_RUN) {
    console.log("Dry run — no changes written. Re-run without --dry-run to update.");
  } else if (updated > 0) {
    console.log(`Next step: run propublica-schedule-i.js to trace grant chains for ${updated} enriched entities.`);
    console.log("  node scripts/ingest/propublica-schedule-i.js");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
