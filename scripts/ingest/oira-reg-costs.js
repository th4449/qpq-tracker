#!/usr/bin/env node

// scripts/ingest/oira-reg-costs.js
//
// Phase 1 of the Regulation Cost Tracker. Ingests regulation cost
// estimates from two sources:
//
//   1. Federal Register API — backfills RIN (Regulation Identifier
//      Number) onto existing policy_outcomes that were imported from
//      the Federal Register. Also captures EO 12866 significance
//      designation (economically significant = >$100M annual impact).
//
//   2. Federal Register document abstracts — parses dollar amounts
//      from abstracts of economically significant rules. These often
//      state the estimated annual cost or benefit of the rule.
//
// The RIN is the primary key for matching to OIRA's cost-benefit
// review database at reginfo.gov. Once RINs are populated, a
// Phase 2 script can pull detailed cost-benefit analyses from OIRA.
//
// Usage:
//   node scripts/ingest/oira-reg-costs.js                # process all regulations
//   node scripts/ingest/oira-reg-costs.js --max-pages 10 # limit API pagination
//   node scripts/ingest/oira-reg-costs.js --dry-run      # preview only
//   node scripts/ingest/oira-reg-costs.js --significant-only  # only EO 12866 significant rules

const { supabase, sleep } = require("./_lib");

const FR_BASE = "https://www.federalregister.gov/api/v1";
const SLEEP_MS = 500; // Federal Register has generous rate limits
const PER_PAGE = 100;

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SIGNIFICANT_ONLY = args.includes("--significant-only");
const maxPagesIdx = args.indexOf("--max-pages");
const MAX_PAGES = maxPagesIdx >= 0 ? parseInt(args[maxPagesIdx + 1], 10) : 100;

// Parse dollar amounts from abstract text. Looks for patterns like
// "$100 million", "$1.2 billion", "$500,000", etc.
function parseCostFromAbstract(abstract) {
  if (!abstract) return null;

  const costs = [];
  // Match patterns like "$X million/billion" or "$X,XXX,XXX"
  const patterns = [
    /\$(\d+(?:\.\d+)?)\s*billion/gi,
    /\$(\d+(?:\.\d+)?)\s*million/gi,
    /\$(\d{1,3}(?:,\d{3})+)/g,
  ];

  for (const pat of patterns) {
    let m;
    while ((m = pat.exec(abstract)) !== null) {
      let value;
      if (pat.source.includes("billion")) {
        value = parseFloat(m[1]) * 1_000_000_000;
      } else if (pat.source.includes("million")) {
        value = parseFloat(m[1]) * 1_000_000;
      } else {
        value = parseInt(m[1].replace(/,/g, ""), 10);
      }
      if (value > 0) costs.push(value);
    }
  }

  if (costs.length === 0) return null;
  // Return the largest dollar figure found — usually the total cost
  return Math.max(...costs);
}

// Classify whether a dollar figure from the abstract is likely a
// cost vs a benefit. Very rough heuristic based on surrounding text.
function classifyCostContext(abstract, amount) {
  if (!abstract) return "unknown";
  const lower = abstract.toLowerCase();
  // Look for cost-related keywords near dollar amounts
  if (/cost.*\$|burden.*\$|\$.*cost|\$.*burden|\$.*compliance/i.test(abstract)) return "cost";
  if (/benefit.*\$|saving.*\$|\$.*benefit|\$.*saving/i.test(abstract)) return "benefit";
  return "unknown";
}

async function main() {
  console.log("=== OIRA Regulation Cost Ingestion ===");
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Significant only: ${SIGNIFICANT_ONLY}`);
  console.log(`  Max pages: ${MAX_PAGES}`);
  console.log();

  // Step 1: Fetch regulations from our database that came from the
  // Federal Register (have fr_document_number) but lack a RIN.
  const { data: regsNeedingRin, error: dbErr } = await supabase
    .from("policy_outcomes")
    .select("id, title, metadata")
    .eq("type", "regulation")
    .not("metadata->fr_document_number", "is", null)
    .is("metadata->rin", null)
    .limit(5000);

  if (dbErr) {
    console.error("Database error:", dbErr.message);
    process.exit(1);
  }

  console.log(`Found ${regsNeedingRin?.length ?? 0} regulations needing RIN backfill`);

  // Build a map of FR document numbers to our regulation IDs
  const frDocToRegId = new Map();
  for (const reg of regsNeedingRin ?? []) {
    const frDoc = reg.metadata?.fr_document_number;
    if (frDoc) frDocToRegId.set(frDoc, reg.id);
  }

  // Step 2: Query the Federal Register API for documents with RIN data.
  // We fetch rules and proposed rules that have regulation_id_number_info.
  let totalUpdated = 0;
  let totalSignificant = 0;
  let totalWithCost = 0;
  let page = 1;

  const docTypes = SIGNIFICANT_ONLY ? ["RULE"] : ["RULE", "PRORULE"];

  for (const docType of docTypes) {
    console.log(`\nFetching ${docType} documents from Federal Register...`);
    page = 1;

    while (page <= MAX_PAGES) {
      const fields = [
        "document_number",
        "title",
        "regulation_id_number_info",
        "abstract",
        "action",
        "dates",
        "effective_on",
        "publication_date",
        "agencies",
        "significant",
        "executive_order_notes",
      ];
      const fieldsParam = fields.map(f => `fields[]=${f}`).join("&");

      const url = `${FR_BASE}/documents.json?conditions[type][]=${docType}&${fieldsParam}&per_page=${PER_PAGE}&page=${page}&order=newest`;

      let response;
      try {
        response = await fetch(url);
      } catch (e) {
        console.warn(`  Fetch error on page ${page}: ${e.message}`);
        break;
      }

      if (!response.ok) {
        console.warn(`  API returned ${response.status} on page ${page}`);
        break;
      }

      const json = await response.json();
      const results = json.results || [];

      if (results.length === 0) {
        console.log(`  Page ${page}: no more results`);
        break;
      }

      for (const doc of results) {
        const frDoc = doc.document_number;
        const regId = frDocToRegId.get(frDoc);

        // Extract RIN from regulation_id_number_info
        const rinInfo = doc.regulation_id_number_info || [];
        const rin = rinInfo.length > 0 ? rinInfo[0].regulation_id_number : null;

        // Check if economically significant
        const isSignificant = doc.significant === true ||
          (doc.executive_order_notes || "").toLowerCase().includes("significant");

        // Parse cost from abstract
        const abstractCost = parseCostFromAbstract(doc.abstract);
        const costContext = abstractCost ? classifyCostContext(doc.abstract, abstractCost) : null;

        if (SIGNIFICANT_ONLY && !isSignificant) continue;

        if (regId && (rin || isSignificant || abstractCost)) {
          const update = {};

          if (rin) update.rin = rin;
          if (isSignificant) update.eo12866_significant = true;
          if (abstractCost) {
            update.estimated_cost_from_abstract = abstractCost;
            update.cost_context = costContext;
          }

          if (!DRY_RUN) {
            // Read current metadata, merge new fields, write back
            const { data: current } = await supabase
              .from("policy_outcomes")
              .select("metadata")
              .eq("id", regId)
              .single();
            const merged = { ...(current?.metadata || {}), ...update };
            const { error: upErr } = await supabase
              .from("policy_outcomes")
              .update({ metadata: merged })
              .eq("id", regId);
            if (upErr) {
              console.warn(`  Update error for ${frDoc}: ${upErr.message}`);
            }
          }

          totalUpdated++;
          if (isSignificant) totalSignificant++;
          if (abstractCost) {
            totalWithCost++;
            if (totalWithCost <= 10) {
              console.log(`  Cost found: ${doc.title?.slice(0, 80)}...`);
              console.log(`    ${costContext}: $${abstractCost.toLocaleString()}, RIN: ${rin || "none"}`);
            }
          }
        }
      }

      if (page % 5 === 0) {
        console.log(`  ... page ${page}, ${totalUpdated} updated so far`);
      }

      page++;
      await sleep(SLEEP_MS);
    }
  }

  // Step 3: For regulations we couldn't match by FR document number,
  // try to find them in the Federal Register by title similarity.
  // (This is a future enhancement — skip for now.)

  console.log("\n=== SUMMARY ===");
  console.log(`  Regulations updated: ${totalUpdated}`);
  console.log(`  Economically significant: ${totalSignificant}`);
  console.log(`  With cost estimate from abstract: ${totalWithCost}`);
  if (DRY_RUN) console.log("  (DRY RUN — no changes written)");
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
