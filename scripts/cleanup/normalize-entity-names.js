#!/usr/bin/env node
// scripts/cleanup/normalize-entity-names.js
//
// P6 data cleanup: Normalize inconsistent entity names.
// Standardizes corporate suffixes, punctuation, and known variations
// to a single canonical form per entity.
//
// Idempotent — only updates names that differ from the canonical form.
// Dry run shows what would change without writing.
//
// Run: node scripts/cleanup/normalize-entity-names.js [--dry-run]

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
// 1. EXPLICIT CANONICAL NAME MAPPINGS
//    Each entry: [pattern (case-insensitive substring), canonical name]
//    When multiple entities match, only exact matches or strongest
//    substring matches are updated.
// ============================================================================
const CANONICAL_NAMES = [
  // Defense
  ["RTX Corporation", "RTX Corporation"],
  ["Raytheon Technologies", "RTX Corporation"],
  ["Lockheed Martin Corporation", "Lockheed Martin"],
  ["Lockheed Martin Corp", "Lockheed Martin"],
  ["General Dynamics Corporation", "General Dynamics"],
  ["General Dynamics Corp", "General Dynamics"],
  ["Northrop Grumman Corporation", "Northrop Grumman"],
  ["Northrop Grumman Corp", "Northrop Grumman"],
  ["L3Harris Technologies", "L3Harris Technologies"],
  ["L3 Harris Technologies", "L3Harris Technologies"],
  ["The Boeing Company", "Boeing"],
  ["Boeing Co", "Boeing"],

  // Tech
  ["Alphabet Inc.", "Alphabet"],
  ["Alphabet Inc", "Alphabet"],
  ["Meta Platforms, Inc.", "Meta Platforms"],
  ["Meta Platforms Inc", "Meta Platforms"],
  ["Facebook, Inc.", "Meta Platforms"],
  ["Facebook Inc", "Meta Platforms"],
  ["Amazon.com, Inc.", "Amazon"],
  ["Amazon.com Inc", "Amazon"],
  ["Amazon.com Services", "Amazon"],
  ["Microsoft Corporation", "Microsoft"],
  ["Microsoft Corp", "Microsoft"],
  ["Apple Inc.", "Apple"],
  ["Apple Inc", "Apple"],
  ["NVIDIA Corporation", "NVIDIA"],
  ["NVIDIA Corp", "NVIDIA"],

  // Finance
  ["JPMorgan Chase & Co.", "JPMorgan Chase"],
  ["JPMorgan Chase & Co", "JPMorgan Chase"],
  ["JP Morgan Chase", "JPMorgan Chase"],
  ["Goldman Sachs Group, Inc.", "Goldman Sachs"],
  ["Goldman Sachs Group Inc", "Goldman Sachs"],
  ["The Goldman Sachs Group", "Goldman Sachs"],
  ["Bank of America Corporation", "Bank of America"],
  ["Bank of America Corp", "Bank of America"],
  ["Citigroup, Inc.", "Citigroup"],
  ["Citigroup Inc", "Citigroup"],
  ["Morgan Stanley & Co.", "Morgan Stanley"],
  ["Wells Fargo & Company", "Wells Fargo"],
  ["Wells Fargo & Co", "Wells Fargo"],
  ["Berkshire Hathaway Inc.", "Berkshire Hathaway"],
  ["Berkshire Hathaway Inc", "Berkshire Hathaway"],

  // Pharma
  ["Johnson & Johnson Inc", "Johnson & Johnson"],
  ["Johnson & Johnson Services", "Johnson & Johnson"],
  ["Pfizer, Inc.", "Pfizer"],
  ["Pfizer Inc", "Pfizer"],
  ["AbbVie, Inc.", "AbbVie"],
  ["AbbVie Inc", "AbbVie"],
  ["Merck & Co., Inc.", "Merck"],
  ["Merck & Co. Inc", "Merck"],
  ["Merck & Co Inc", "Merck"],
  ["Eli Lilly and Company", "Eli Lilly"],
  ["Eli Lilly & Company", "Eli Lilly"],
  ["Bristol-Myers Squibb Company", "Bristol-Myers Squibb"],
  ["Bristol Myers Squibb", "Bristol-Myers Squibb"],

  // Energy
  ["Exxon Mobil Corporation", "ExxonMobil"],
  ["Exxon Mobil Corp", "ExxonMobil"],
  ["ExxonMobil Corporation", "ExxonMobil"],
  ["Chevron Corporation", "Chevron"],
  ["Chevron Corp", "Chevron"],
  ["ConocoPhillips Company", "ConocoPhillips"],
  ["Phillips 66 Company", "Phillips 66"],
  ["Duke Energy Corporation", "Duke Energy"],
  ["Duke Energy Corp", "Duke Energy"],
  ["Southern Company, The", "Southern Company"],
  ["The Southern Company", "Southern Company"],

  // Insurance
  ["UnitedHealth Group Incorporated", "UnitedHealth Group"],
  ["UnitedHealth Group Inc", "UnitedHealth Group"],
  ["CVS Health Corporation", "CVS Health"],
  ["CVS Health Corp", "CVS Health"],
  ["The Cigna Group", "Cigna"],
  ["Cigna Corporation", "Cigna"],
  ["Cigna Corp", "Cigna"],
  ["Anthem, Inc.", "Elevance Health"],
  ["Anthem Inc", "Elevance Health"],

  // Telecom
  ["Comcast Corporation", "Comcast"],
  ["Comcast Corp", "Comcast"],
  ["AT&T Inc.", "AT&T"],
  ["AT&T Inc", "AT&T"],
  ["Verizon Communications Inc.", "Verizon"],
  ["Verizon Communications Inc", "Verizon"],
  ["T-Mobile US, Inc.", "T-Mobile"],
  ["T-Mobile US Inc", "T-Mobile"],

  // Retail
  ["Walmart Inc.", "Walmart"],
  ["Walmart Inc", "Walmart"],
  ["Wal-Mart Stores", "Walmart"],
  ["The Home Depot, Inc.", "Home Depot"],
  ["Home Depot Inc", "Home Depot"],
  ["Costco Wholesale Corporation", "Costco"],
  ["Costco Wholesale Corp", "Costco"],
];

// ============================================================================
// 2. SUFFIX NORMALIZATION RULES
//    Applied to all entities of type "organization" after canonical mapping.
//    Strips trailing legal suffixes that add noise without information.
// ============================================================================
const SUFFIX_PATTERNS = [
  /,?\s+Inc\.?$/i,
  /,?\s+Incorporated$/i,
  /,?\s+Corp\.?$/i,
  /,?\s+Corporation$/i,
  /,?\s+LLC$/i,
  /,?\s+L\.L\.C\.$/i,
  /,?\s+LLP$/i,
  /,?\s+L\.L\.P\.$/i,
  /,?\s+LP$/i,
  /,?\s+L\.P\.$/i,
  /,?\s+Ltd\.?$/i,
  /,?\s+Limited$/i,
  /,?\s+PLC$/i,
  /,?\s+P\.L\.C\.$/i,
  /,?\s+Co\.?$/i,
  /,?\s+Company$/i,
  /,?\s+& Co\.?$/i,
  /,?\s+Group$/i,
  /,?\s+Holdings$/i,
  /,?\s+Holding Co\.?$/i,
  /,?\s+International$/i,
  /,?\s+Intl\.?$/i,
];

// Entities where the suffix is part of the brand name — do not strip
const SUFFIX_EXCEPTIONS = new Set([
  "Wells Fargo",          // "Wells Fargo & Company" -> keep as "Wells Fargo" (canonical)
  "Southern Company",     // "Southern Company" is the brand
  "Johnson & Johnson",    // ampersand is brand, not legal suffix
  "Bristol-Myers Squibb", // "Company" suffix already stripped by canonical
  "Home Depot",
]);

function normalizeSuffix(name) {
  let result = name;
  for (const pattern of SUFFIX_PATTERNS) {
    result = result.replace(pattern, "");
  }
  // Trim trailing periods and whitespace
  result = result.replace(/[\s.]+$/, "").trim();
  return result;
}

// ============================================================================
// 3. MAIN
// ============================================================================
async function main() {
  console.log("=== Entity Name Normalization ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  let canonicalUpdated = 0;
  let suffixUpdated = 0;
  let errors = 0;
  let skipped = 0;

  // --- Pass 1: Canonical name mappings ---
  console.log("Pass 1: Canonical name mappings...\n");

  for (const [pattern, canonical] of CANONICAL_NAMES) {
    // Find entities matching this pattern whose name is NOT already canonical
    const { data: matches, error: err } = await supabase
      .from("entities")
      .select("id, name, type")
      .ilike("name", pattern)
      .neq("name", canonical)
      .limit(10);

    if (err) {
      console.error(`  ERROR querying "${pattern}": ${err.message}`);
      errors++;
      continue;
    }
    if (!matches || matches.length === 0) continue;

    for (const entity of matches) {
      // Only rename if the current name is an exact (case-insensitive) match
      // to the pattern — avoid renaming "JPMorgan Chase Foundation" when we
      // target "JPMorgan Chase & Co."
      if (entity.name.toLowerCase() !== pattern.toLowerCase()) continue;

      if (DRY_RUN) {
        console.log(`  [DRY] "${entity.name}" -> "${canonical}" (${entity.type})`);
        canonicalUpdated++;
        continue;
      }

      const { error: upErr } = await supabase
        .from("entities")
        .update({ name: canonical, updated_at: new Date().toISOString() })
        .eq("id", entity.id);

      if (upErr) {
        console.error(`  ERROR updating "${entity.name}": ${upErr.message}`);
        errors++;
      } else {
        console.log(`  "${entity.name}" -> "${canonical}"`);
        canonicalUpdated++;
      }
    }
  }

  console.log(`\n  Canonical renames: ${canonicalUpdated}\n`);

  // --- Pass 2: Suffix stripping for organizations ---
  console.log("Pass 2: Suffix normalization for organizations...\n");

  // Fetch organizations in batches of 500
  // Keyset cursor, not an offset: .range() re-walks every preceding row,
  // so deep pages slow until they hit the statement timeout.
  let lastId = "00000000-0000-0000-0000-000000000000";
  let processed = 0;
  const batchSize = 500;

  for (;;) {
    const { data: orgs, error: batchErr } = await supabase
      .from("entities")
      .select("id, name")
      .eq("type", "organization")
      .gt("id", lastId)
      .order("id", { ascending: true })
      .limit(batchSize);

    if (batchErr) {
      // A partial scan silently leaves rows unprocessed, and in scripts that
      // report totals it publishes a figure computed from part of the table.
      console.error(`  FATAL: page after id ${lastId} failed — ${batchErr.message}`);
      console.error(`  Read ${processed} organizations before the failure. Refusing to continue from a partial scan.`);
      process.exit(1);
    }
    if (!orgs || orgs.length === 0) break;
    lastId = orgs[orgs.length - 1].id;
    processed += orgs.length;

    for (const org of orgs) {
      const normalized = normalizeSuffix(org.name);
      if (normalized === org.name) continue; // no change needed
      if (normalized.length < 3) continue; // safety: don't strip to nothing
      if (SUFFIX_EXCEPTIONS.has(normalized)) continue;

      // Check for name collision — don't rename if another entity already has the target name
      const { data: collision } = await supabase
        .from("entities")
        .select("id")
        .eq("name", normalized)
        .neq("id", org.id)
        .limit(1)
        .maybeSingle();

      if (collision) {
        // Another entity already has this name — this is a potential
        // dedup candidate, not a rename target
        skipped++;
        continue;
      }

      if (DRY_RUN) {
        console.log(`  [DRY] "${org.name}" -> "${normalized}"`);
        suffixUpdated++;
        continue;
      }

      const { error: upErr } = await supabase
        .from("entities")
        .update({ name: normalized, updated_at: new Date().toISOString() })
        .eq("id", org.id);

      if (upErr) {
        console.error(`  ERROR updating "${org.name}": ${upErr.message}`);
        errors++;
      } else {
        suffixUpdated++;
      }
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`  Canonical renames: ${canonicalUpdated}`);
  console.log(`  Suffix normalizations: ${suffixUpdated}`);
  console.log(`  Skipped (collision): ${skipped}`);
  console.log(`  Errors: ${errors}`);
  if (DRY_RUN) console.log("  (DRY RUN — nothing was written)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
