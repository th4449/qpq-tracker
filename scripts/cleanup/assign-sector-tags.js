#!/usr/bin/env node
// scripts/cleanup/assign-sector-tags.js
//
// P6 data cleanup: Assign sector tags to entities that are missing them.
//
// Many entities ingested from FEC, LDA, or regulations.gov have no sector
// tags even though their names clearly identify them as belonging to a
// specific industry. This script uses the same keyword patterns from
// migration 014 (sector scrub) to ADD tags to untagged entities — the
// inverse of the scrub, which REMOVED incorrect tags.
//
// Only processes entities of type organization, pac, or industry.
// Never touches government_body or legislative_body (per migration 014 rules).
// Does not remove existing tags — only adds missing ones.
//
// Idempotent — skips entities that already have the target sector tag.
// Run: node scripts/cleanup/assign-sector-tags.js [--dry-run]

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
// Sector keyword patterns — mirrors migration 014 sector_scrub.sql
// Each sector has a regex tested against entity.name (case-insensitive).
// Only applied to organization, pac, or industry entity types.
// ============================================================================
const SECTOR_RULES = [
  {
    sector: "crypto",
    pattern: /\b(crypto|bitcoin|blockchain|coinbase|binance|kraken|gemini|circle|ripple|tether|polygon|polymarket|solana|ethereum|FTX|paradigm|pantera|galaxy digital|marathon digital|riot blockchain|coin center|chainalysis|chamber of digital commerce|digital asset|web3|stablecoin|defi|uniswap|consensys|bitfury|HDR Global|world liberty|craft ventures|andreessen|a16z|ah capital)\b/i,
  },
  {
    sector: "defense",
    pattern: /\b(lockheed|raytheon|northrop|boeing|general dynamics|RTX|L3harris|huntington ingalls|booz allen|leidos|palantir|anduril|kratos|aerospace|defense|military|missile|fighter|nuclear weapons|weapons|munition|drone|tank|warship|submarine|stealth|combat|armament|grumman|sikorsky|pratt|whitney|BAE systems)\b/i,
  },
  {
    sector: "pharmaceuticals",
    pattern: /\b(pfizer|merck|lilly|novartis|pharma|drug|biotech|abbvie|johnson & johnson|J&J|GSK|glaxosmithkline|astrazeneca|bristol[\s-]myers|sanofi|roche|moderna|biontech|amgen|gilead|regeneron|vertex|biogen|celgene|alnylam|takeda|teva|mallinckrodt|allergan|bayer|novo nordisk|eli lilly|PhRMA|biopharm|vaccine|medicines|therapeutic)\b/i,
  },
  {
    sector: "energy_fossil_fuels",
    pattern: /\b(exxon|chevron|BP|shell|oil|gas|petroleum|coal|fossil|fracking|pipeline|refinery|drilling|conocophillips|marathon petroleum|valero|phillips 66|occidental|hess|halliburton|schlumberger|baker hughes|kinder morgan|williams cos|enbridge|american petroleum|peabody|arch coal|continental resources|cheniere|LNG|refining)\b/i,
  },
  {
    sector: "tech_ai",
    pattern: /\b(google|alphabet|apple|meta|facebook|microsoft|amazon|adobe|nvidia|intel|AMD|oracle|salesforce|cisco|IBM|HP|dell|qualcomm|broadcom|netflix|tesla|spacex|openai|anthropic|deepmind|tiktok|bytedance|uber|lyft|airbnb|stripe|paypal|twitter|X corp|linkedin|reddit|snap|pinterest|spotify|yelp|ebay|samsung|sony|software|semiconductor|tech industry)\b/i,
  },
  {
    sector: "finance_banking",
    pattern: /\b(goldman|JPMorgan|JP morgan|chase bank|citigroup|bank of america|wells fargo|morgan stanley|barclays|credit suisse|UBS|deutsche bank|HSBC|state street|northern trust|BNY mellon|capital one|US bancorp|truist|PNC|charles schwab|fidelity|vanguard|blackrock|carlyle|KKR|blackstone|apollo|bain capital|hedge fund|private equity|investment bank|securities|asset management|capital markets|brokerage|financial services|wall street|american bankers|credit union)\b/i,
  },
  {
    sector: "insurance",
    pattern: /\b(insurance|insurer|AIG|allstate|progressive|GEICO|metlife|state farm|aflac|travelers|prudential|chubb|hartford|liberty mutual|nationwide|USAA|guardian|mass mutual|new york life|northwestern mutual|principal financial|lincoln financial|unum|CNA financial|zurich|allianz|axa|swiss re|reinsurance|underwriter|AHIP|americas health insurance)\b/i,
  },
  {
    sector: "utilities",
    pattern: /\b(utility|utilities|electric power|nextera|dominion energy|duke energy|southern company|NRG|exelon|american electric|AEP|xcel|consolidated edison|sempra|PG&E|edison electric|entergy|firstenergy|alliant|ameren|centerpoint|TVA|tennessee valley|natural gas distribution|pipeline operator|water utility|nuclear power)\b/i,
  },
  {
    sector: "sugar",
    pattern: /\b(sugar|sweetener|confection|candy|fanjul|florida crystals|american sugar|domino sugar|imperial sugar|C&H sugar|US sugar|cane growers|beet sugar|corn sweetener|high fructose|HFCS|ASA|American Sugar Alliance)\b/i,
  },
  {
    sector: "corn",
    pattern: /\b(corn|ethanol|ADM|archer daniels|cargill|bunge|POET|green plains|valero renewable|VeraSun|rex energy|ethanol plant|corn grower|national corn|NCGA|RFA|renewable fuels|american coalition for ethanol|ACE|growth energy|maize|biofuel|E15|E85)\b/i,
  },
];

// ============================================================================
// Main
// ============================================================================
async function main() {
  console.log("=== Sector Tag Assignment ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  const stats = {};
  for (const { sector } of SECTOR_RULES) {
    stats[sector] = 0;
  }
  let totalUpdated = 0;
  let errors = 0;

  // Process entities in batches
  // Keyset cursor, not an offset: .range() re-walks every preceding row,
  // so deep pages slow until they hit the statement timeout.
  let lastId = "00000000-0000-0000-0000-000000000000";
  let processed = 0;
  const batchSize = 500;

  for (;;) {
    const { data: batch, error: batchErr } = await supabase
      .from("entities")
      .select("id, name, type, sectors")
      .in("type", ["organization", "pac", "industry"])
      .gt("id", lastId)
      .order("id", { ascending: true })
      .limit(batchSize);

    if (batchErr) {
      // A partial scan silently leaves rows unprocessed, and in scripts that
      // report totals it publishes a figure computed from part of the table.
      console.error(`  FATAL: page after id ${lastId} failed — ${batchErr.message}`);
      console.error(`  Read ${processed} entities before the failure. Refusing to continue from a partial scan.`);
      process.exit(1);
    }
    if (!batch || batch.length === 0) break;
    lastId = batch[batch.length - 1].id;
    processed += batch.length;

    for (const entity of batch) {
      const currentSectors = entity.sectors || [];
      const newSectors = [...currentSectors];
      let changed = false;

      for (const { sector, pattern } of SECTOR_RULES) {
        // Skip if entity already has this sector tag
        if (currentSectors.includes(sector)) continue;

        // Test name against sector keyword pattern
        if (pattern.test(entity.name)) {
          newSectors.push(sector);
          stats[sector]++;
          changed = true;
        }
      }

      if (!changed) continue;

      if (DRY_RUN) {
        const added = newSectors.filter(s => !currentSectors.includes(s));
        console.log(`  [DRY] ${entity.name} += [${added.join(", ")}]`);
        totalUpdated++;
        continue;
      }

      const { error: upErr } = await supabase
        .from("entities")
        .update({
          sectors: newSectors,
          updated_at: new Date().toISOString(),
        })
        .eq("id", entity.id);

      if (upErr) {
        console.error(`  ERROR updating ${entity.name}: ${upErr.message}`);
        errors++;
      } else {
        totalUpdated++;
      }
    }

    // Progress indicator
    if (processed % 5000 === 0 && processed > 0) {
      console.log(`  ... processed ${processed} entities (${totalUpdated} updated so far)`);
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`  Total entities processed: ${processed}`);
  console.log(`  Entities updated: ${totalUpdated}`);
  console.log(`  Errors: ${errors}`);
  console.log(`\n  Tags added by sector:`);
  for (const [sector, count] of Object.entries(stats)) {
    if (count > 0) console.log(`    ${sector}: ${count}`);
  }
  if (DRY_RUN) console.log("\n  (DRY RUN — nothing was written)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
