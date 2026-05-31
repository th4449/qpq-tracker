#!/usr/bin/env node

// scripts/ingest/lda-regulation-matcher.js
//
// Phase 2 of the Regulation Cost Tracker. Matches LDA lobbying filings
// to specific policy outcomes (legislation and regulations) using:
//
//   1. Bill numbers from the bills_referenced array (e.g. "H.R. 1",
//      "S. 4753", "H.J.Res. 109"). Matched against policy_outcomes
//      titles that contain the bill number in parentheses.
//
//   2. RIN numbers parsed from specific_issues text (e.g.
//      "RIN 2060-AU91"). Matched against policy_outcomes with the
//      same RIN in metadata.
//
//   3. Keyword matching for informal bill references (e.g.
//      "methane rule", "GENIUS Act") against policy_outcomes titles.
//
// For each match, creates a lobbied_for relationship from the
// lobbying client entity to the matched policy outcome, with the
// lobbying filing as the source citation.
//
// Usage:
//   node scripts/ingest/lda-regulation-matcher.js
//   node scripts/ingest/lda-regulation-matcher.js --dry-run
//   node scripts/ingest/lda-regulation-matcher.js --limit 500

const { supabase, sleep, upsertRelationship } = require("./_lib");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : 10000;

// Normalize a bill reference string to a canonical form for matching.
// "H.R. 1" -> "H.R.1", "S. 4753" -> "S.4753", "H.J.Res. 109" -> "H.J.Res.109"
function normalizeBillRef(ref) {
  if (!ref) return null;
  const s = ref.trim();
  // Match standard bill patterns
  const m = s.match(/^(H\.R\.|S\.|H\.J\.Res\.|S\.J\.Res\.|H\.Res\.|S\.Res\.|H\.Con\.Res\.|S\.Con\.Res\.)\s*(\d+)/i);
  if (m) return `${m[1]}${m[2]}`;
  // Also try without periods: "HR 1234" -> "H.R.1234"
  const m2 = s.match(/^(HR|S|HJRes|SJRes|HRes|SRes)\s*(\d+)/i);
  if (m2) {
    const prefix = {
      "HR": "H.R.", "S": "S.", "HJRes": "H.J.Res.",
      "SJRes": "S.J.Res.", "HRes": "H.Res.", "SRes": "S.Res.",
    }[m2[1].toUpperCase()] || m2[1];
    return `${prefix}${m2[2]}`;
  }
  return null;
}

// Extract RIN numbers from text. RINs look like "2060-AU91" (4 digits, dash, 2 letters + 2 digits).
function extractRINs(text) {
  if (!text) return [];
  const rins = [];
  const pattern = /\b(\d{4}-[A-Z]{2}\d{2})\b/gi;
  let m;
  while ((m = pattern.exec(text)) !== null) {
    rins.push(m[1].toUpperCase());
  }
  return [...new Set(rins)];
}

// Extract informal bill/regulation names from bills_referenced that
// aren't standard bill numbers (e.g. "methane rule", "GENIUS Act").
function extractInformalRefs(refs) {
  const informal = [];
  for (const ref of refs) {
    const norm = normalizeBillRef(ref);
    if (!norm && ref.length > 4 && ref.length < 100) {
      // Not a standard bill number — it's an informal name
      informal.push(ref.trim());
    }
  }
  return informal;
}

async function main() {
  console.log("=== LDA-to-Regulation Matcher ===");
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Limit: ${LIMIT}`);
  console.log();

  // Step 1: Build lookup indexes for policy_outcomes.
  console.log("Building policy outcome indexes...");

  // Index by bill number in title (e.g. "(S.394)" or "(H.R.4763)")
  const { data: outcomes } = await supabase
    .from("policy_outcomes")
    .select("id, title, type, metadata")
    .limit(25000);

  const billNumberIndex = new Map(); // "S.394" -> outcome id
  const rinIndex = new Map();        // "2060-AU91" -> outcome id
  const titleIndex = new Map();      // lowercase title -> outcome id

  for (const o of outcomes ?? []) {
    // Extract bill numbers from title parentheses: "(S.394)", "(H.R.4763)"
    const billMatches = o.title.match(/\(([HS]\.(?:J\.Res\.|Res\.|Con\.Res\.)?\.?\s*\d+)\)/gi);
    if (billMatches) {
      for (const bm of billMatches) {
        const inner = bm.replace(/[()]/g, "");
        const norm = normalizeBillRef(inner);
        if (norm) billNumberIndex.set(norm, o.id);
      }
    }

    // Also try matching bill numbers that appear at the start of the title
    const titleBill = normalizeBillRef(o.title);
    if (titleBill) billNumberIndex.set(titleBill, o.id);

    // Index by RIN from metadata
    if (o.metadata?.rin) {
      rinIndex.set(o.metadata.rin.toUpperCase(), o.id);
    }

    // Index by lowercase title for informal matching
    titleIndex.set(o.title.toLowerCase(), o.id);
  }

  console.log(`  ${billNumberIndex.size} bill numbers indexed`);
  console.log(`  ${rinIndex.size} RINs indexed`);
  console.log(`  ${titleIndex.size} titles indexed`);

  // Step 2: Process lobbying filings.
  console.log("\nProcessing lobbying filings...");

  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("id, client_entity_id, bills_referenced, specific_issues, source_url, amount")
    .not("client_entity_id", "is", null)
    .limit(LIMIT);

  let matchedByBill = 0;
  let matchedByRin = 0;
  let matchedByTitle = 0;
  let relsCreated = 0;
  let relsExisted = 0;
  const matchedPairs = new Set(); // Dedup: "clientId:outcomeId"

  for (const filing of filings ?? []) {
    // Match by bill number
    if (filing.bills_referenced && filing.bills_referenced.length > 0) {
      for (const ref of filing.bills_referenced) {
        const norm = normalizeBillRef(ref);
        if (norm && billNumberIndex.has(norm)) {
          const outcomeId = billNumberIndex.get(norm);
          const pairKey = `${filing.client_entity_id}:${outcomeId}`;
          if (!matchedPairs.has(pairKey)) {
            matchedPairs.add(pairKey);
            matchedByBill++;
            if (!DRY_RUN) {
              const created = await createLobbiedForRel(
                filing.client_entity_id, outcomeId, filing.source_url,
                `Lobbied on ${ref} (LDA filing)`
              );
              if (created) relsCreated++; else relsExisted++;
            }
          }
        }

        // Try informal name matching for non-bill references
        const informal = extractInformalRefs([ref]);
        for (const name of informal) {
          // Search for this name in outcome titles
          const lower = name.toLowerCase();
          for (const [title, oid] of titleIndex) {
            if (title.includes(lower) || lower.includes(title.split("(")[0].trim().toLowerCase())) {
              const pairKey = `${filing.client_entity_id}:${oid}`;
              if (!matchedPairs.has(pairKey)) {
                matchedPairs.add(pairKey);
                matchedByTitle++;
                if (!DRY_RUN) {
                  const created = await createLobbiedForRel(
                    filing.client_entity_id, oid, filing.source_url,
                    `Lobbied on "${name}" (LDA filing)`
                  );
                  if (created) relsCreated++; else relsExisted++;
                }
              }
              break; // Take first match
            }
          }
        }
      }
    }

    // Match by RIN in specific_issues
    if (filing.specific_issues) {
      const rins = extractRINs(filing.specific_issues);
      for (const rin of rins) {
        if (rinIndex.has(rin)) {
          const outcomeId = rinIndex.get(rin);
          const pairKey = `${filing.client_entity_id}:${outcomeId}`;
          if (!matchedPairs.has(pairKey)) {
            matchedPairs.add(pairKey);
            matchedByRin++;
            if (!DRY_RUN) {
              const created = await createLobbiedForRel(
                filing.client_entity_id, outcomeId, filing.source_url,
                `Lobbied on RIN ${rin} (LDA filing)`
              );
              if (created) relsCreated++; else relsExisted++;
            }
          }
        }
      }
    }
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  Filings processed: ${filings?.length ?? 0}`);
  console.log(`  Matched by bill number: ${matchedByBill}`);
  console.log(`  Matched by RIN: ${matchedByRin}`);
  console.log(`  Matched by title keyword: ${matchedByTitle}`);
  console.log(`  Total unique client-outcome pairs: ${matchedPairs.size}`);
  if (!DRY_RUN) {
    console.log(`  Relationships created: ${relsCreated}`);
    console.log(`  Relationships already existed: ${relsExisted}`);
  } else {
    console.log("  (DRY RUN — no changes written)");
  }
  console.log("\nDone.");
}

// Create a lobbied_for relationship from a client entity to a policy outcome.
// Returns true if created, false if already existed.
async function createLobbiedForRel(clientEntityId, outcomeId, sourceUrl, description) {
  // Check if relationship already exists
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", clientEntityId)
    .eq("target_outcome_id", outcomeId)
    .eq("relationship_type", "lobbied_for")
    .limit(1);

  if (existing && existing.length > 0) return false;

  const { error } = await supabase
    .from("relationships")
    .insert({
      source_entity_id: clientEntityId,
      target_outcome_id: outcomeId,
      relationship_type: "lobbied_for",
      description,
      source_url: sourceUrl || "https://lda.senate.gov/",
    });

  if (error) {
    if (/duplicate|unique/i.test(error.message)) return false;
    console.warn(`  Insert error: ${error.message.slice(0, 100)}`);
    return false;
  }
  return true;
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
