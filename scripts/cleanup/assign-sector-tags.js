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
// Sector matching.
//
// This started as one flat keyword list per sector tested against the entity
// name, mirroring migration 014. On 104,574 organizations, PACs and industry
// rows that produced 621 proposed tags, most of them wrong: WHITNEY MUSEUM OF
// AMERICAN ART as defense (Pratt & Whitney), EMMA GOLDMAN CLINIC as finance,
// CIRCLE OF LIFE HOSPICE as crypto, MAIZE MANOR UNITED METHODIST CHURCH as
// corn, THERAPEUTIC RIDING OF TRI-CITIES as pharmaceuticals. Sector pollution
// of exactly the kind credibility invariant 1 exists to prevent, written into
// a column the sector pages read.
//
// The replacement grades the evidence — see the tier comments below. Measured
// against the same 104,574 names it proposes 343 tags and rejects every
// false positive catalogued above.
// ============================================================================
const EXCLUDE = new RegExp([
  // faith
  "church|chapel|parish|\\bministr\\w*|synagogue|temple|mosque|diocese|congregation|catholic|baptist|methodist|lutheran|presbyterian|episcopal|covenant|bible|gospel|christian|jewish|torah|islamic|\\bgod\\b|faith",
  // education
  "school|academy|universit\\w*|college|elementary|montessori|\\bpta\\b|\\bpto\\b|scholarship|mentor|student|alumni|head start|day care|child care|childcare|preschool",
  // arts, heritage, recreation
  "museum|librar\\w*|historical society|heritage|theater|theatre|orchestra|choir|arts council|hall of fame|garden club|\\bzoo\\b|wildlife|nature center|park district",
  // charity and mutual aid
  "food pantry|food bank|soup kitchen|humane society|animal|rescue mission|shelter|habitat for humanity|goodwill|salvation army|red cross|boy scouts|girl scouts|scouting|ymca|ywca|rotary|kiwanis|lions club|elks|booster|little league|youth|charit\\w*|community center|community action|volunteer|hospice|free clinic|meals on wheels",
  // civic and government
  "city of|town of|village of|township|county of|borough|municipal|school district|fire district|water district|library district|tribal|housing authority",
  // food service
  "\\bgrill\\b|restaurant|\\bcafe\\b|\\bdiner\\b|bakery",
  // a "bank" that holds diapers, food or books is not a bank
  "diaper bank|clothing bank|toy bank|book bank|milk bank|seed bank|blood bank|time bank|organ bank|record bank|data bank|furniture bank|beef bank|bank note|bank error",
].join("|"), "i");

// How each sector's brand and generic terms get borrowed by something else.
const SECTOR_VETO = {
  defense: /\b(legal|immigrant|workers?|tenant|eviction|civil rights|criminal|environmental|natural resources|democrac\w*|equity|self[\s-]?defense|victim|judge)\b/i,
  insurance: /\b(democrat\w*|republican|party|unionist|leadership|pharmac\w*|angels|community health|alliance for)\b/i,
  utilities: /\b(credit union|citizens?|consumer|reform|alumni|mentor|emergency services)\b/i,
  sugar: /\b(grove|creek|hill|valley|realty|land|bakery)\b/i,
  energy_fossil_fuels: /\b(safe|safety|watch|accountability|communications)\b/i,
  finance_banking: /\b(endowment|microsystems|construction|community development|central bank|national bank of|development bank|bank for foreign|reserve bank|export[\s-]import bank|banks? (for|victory|pac)\b|for (senate|congress|governor|president))\b/i,
};

// Companies whose entire name is an ordinary word. Matching them as a
// substring tags PROGRESSIVE CHANGE CAMPAIGN COMMITTEE as insurance; matching
// them as the whole name does not.
const EXACT_NAME = {
  "PROGRESSIVE": "insurance",
  "CIRCLE": "crypto",
  "PARADIGM": "crypto",
  "KRAKEN": "crypto",
  "SNAP": "tech_ai",
  "STRIPE": "tech_ai",
  "INTEL": "tech_ai",
  "APPLE": "tech_ai",
  "DELL": "tech_ai",
  "TRAVELERS": "insurance",
  "NATIONWIDE": "insurance",
  "GUARDIAN": "insurance",
  "ALPHABET": "tech_ai",
  "ORACLE": "tech_ai",
  "APOLLO": "finance_banking",
  "CARLYLE": "finance_banking",
  "VANGUARD": "finance_banking",
  "FIDELITY": "finance_banking",
};

const normalizeName = (name) => String(name || "")
  .toUpperCase()
  .replace(/[.,]/g, " ")
  .replace(/\b(INC|LLC|CORP|CORPORATION|COMPANY|CO|GROUP|HOLDINGS|THE|PAC|POLITICAL ACTION COMMITTEE)\b/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const SECTOR_RULES = [
  {
    sector: "crypto",
    industry: /\b(crypto\w*|bitcoin|blockchain|stablecoin|web3|defi|digital asset\w*)\b/i,
    brand: /\b(coinbase|binance|uniswap|consensys|bitfury|chainalysis|coin center|chamber of digital commerce|polymarket|solana|ethereum|tether|ripple labs|kraken digital|kraken pac|payward|gemini trust|circle internet|galaxy digital|marathon digital|riot blockchain|pantera capital|paradigm operations|jump crypto|polygon labs|a16z|ah capital|andreessen horowitz|world liberty financial|HDR Global)\b/i,
    generic: null,
  },
  {
    sector: "defense",
    industry: /\b(missile\w*|munition\w*|armament\w*|warship\w*|weapons system\w*|defense contractor\w*|aerospace)\b/i,
    brand: /\b(lockheed|raytheon|northrop|grumman|boeing|general dynamics|L3harris|RTX\b|huntington ingalls|booz allen|leidos|palantir|anduril|kratos|sikorsky|BAE systems|pratt\s*(&|and)\s*whitney|meggitt|ensign[\s-]bickford)\b/i,
    generic: /\b(defense|military)\b.{0,40}\b(inc\b|llc\b|corp\w*|company|systems|technolog\w*|industr\w*|holdings|group|partners|associat\w*|council|institute|\bPAC\b|committee)/i,
  },
  {
    sector: "pharmaceuticals",
    industry: /\b(pharmaceutic\w*|pharma\b|biopharm\w*|biotech\w*|therapeutics)\b/i,
    brand: /\b(pfizer|merck|eli lilly|lilly (usa|and company)|novartis|abbvie|johnson & johnson|glaxosmithkline|astrazeneca|bristol[\s-]myers|sanofi|moderna|biontech|amgen|gilead sciences|regeneron|vertex pharmaceutical\w*|biogen|celgene|alnylam|takeda|teva|mallinckrodt|allergan|novo nordisk|PhRMA)\b/i,
    generic: null,
  },
  {
    sector: "energy_fossil_fuels",
    industry: /\b(petroleum|oilfield|refiner\w*|refining|fracking|natural gas|crude oil)\b/i,
    brand: /\b(exxon|chevron|conocophillips|marathon petroleum|phillips 66|occidental petroleum|halliburton|schlumberger|baker hughes|kinder morgan|enbridge|american petroleum institute|peabody energy|arch coal|continental resources|cheniere|shell (oil|usa|chemical|plc)|valero energy|valero services|valero\b|bp (corporation|america|plc)|british petroleum|warrior met coal)\b/i,
    generic: /\b(oil|gas|coal|fossil fuel|pipeline|drilling)\b/i,
  },
  {
    sector: "tech_ai",
    industry: /\b(semiconductor\w*|software)\b/i,
    brand: /\b(google|alphabet inc|apple inc|meta platforms|facebook|microsoft|amazon\b|adobe|nvidia|intel corp\w*|oracle|salesforce|cisco systems|qualcomm|broadcom|netflix|tesla|spacex|openai|anthropic|deepmind|tiktok|bytedance|uber|lyft|airbnb|stripe inc|paypal|twitter|X corp|linkedin|reddit|pinterest|spotify|yelp|ebay|samsung|sony|IBM\b|snap inc\b|dell (inc|pac|technologies)|advanced micro devices|\bAMD\b|stripe (inc|services)|intel corp\w*|hp inc\b)\b/i,
    generic: null,
  },
  {
    sector: "finance_banking",
    industry: /\b(bancorp\w*|bancshares|credit union|investment bank\w*|hedge fund|private equity|asset management|capital markets|brokerage|securities|financial services)\b/i,
    brand: /\b(goldman sachs|JPMorgan|JP morgan|chase bank|citigroup|bank of america|wells fargo|morgan stanley|barclays|credit suisse|UBS\b|deutsche bank|HSBC|state street|northern trust|BNY mellon|capital one|truist|\bPNC\b|charles schwab|fidelity|vanguard|blackrock|carlyle|\bKKR\b|blackstone|apollo global|bain capital|american bankers)\b/i,
    // "bank" is generic, not an industry noun: industry nouns bypass the
    // charity exclusion, and that tagged every food bank and furniture bank
    // in the table as finance.
    generic: /\b(bank|banks|banking)\b/i,
  },
  {
    sector: "insurance",
    industry: /\b(insurance|insurer\w*|reinsurance|underwrit\w*)\b/i,
    brand: /\b(AIG\b|allstate|GEICO|metlife|state farm|aflac|prudential (financial|insurance)|the hartford|liberty mutual|USAA|mass mutual|new york life|northwestern mutual|principal financial|lincoln financial|unum|CNA financial|zurich|allianz|\baxa\b|swiss re|AHIP|chubb|travelers (insurance|companies|cos\b|indemnity)|progressive (insurance|casualty|corp\w*)|nationwide (insurance|mutual))\b/i,
    generic: null,
  },
  {
    sector: "utilities",
    industry: /\b(electric power|water utility|nuclear power|natural gas distribution)\b/i,
    brand: /\b(nextera|dominion energy|duke energy|southern company|\bNRG\b|exelon|american electric power|xcel energy|consolidated edison|sempra|PG&E|edison electric|entergy|firstenergy|alliant energy|ameren|centerpoint energy|tennessee valley authority)\b/i,
    generic: /\b(utility|utilities)\b/i,
  },
  {
    sector: "sugar",
    industry: /\b(sweetener\w*|high fructose|HFCS|beet sugar|cane growers|sugar cane)\b/i,
    brand: /\b(florida crystals|american sugar|domino sugar|imperial sugar|C&H sugar|US sugar|united states sugar|american sugar alliance|fanjul)\b/i,
    generic: /\b(sugar|confection\w*)\b/i,
  },
  {
    sector: "corn",
    industry: /\b(ethanol|corn grower\w*|biofuel\w*|renewable fuels|corn sweetener|\bE15\b|\bE85\b)\b/i,
    brand: /\b(archer[\s-]daniels|\bADM\b|cargill|bunge|green plains|valero renewable|VeraSun|\bPOET\b|\bNCGA\b|american coalition for ethanol|growth energy)\b/i,
    generic: /\b(corn)\b/i,
  },
];

function sectorsFor(name) {
  const excluded = EXCLUDE.test(name);
  const exact = EXACT_NAME[normalizeName(name)];
  const out = exact ? [exact] : [];
  for (const { sector, industry, brand, generic } of SECTOR_RULES) {
    if (out.includes(sector)) continue;
    const vetoed = SECTOR_VETO[sector] && SECTOR_VETO[sector].test(name);
    // An industry noun is decisive: it describes what the organisation does,
    // so neither the charity context nor the borrowed-word veto applies.
    if (industry && industry.test(name)) { out.push(sector); continue; }
    if (excluded || vetoed) continue;
    if (brand && brand.test(name)) { out.push(sector); continue; }
    if (generic && generic.test(name)) out.push(sector);
  }
  return out;
}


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
      .select("id, name, type, sectors, metadata")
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

      for (const sector of sectorsFor(entity.name)) {
        if (currentSectors.includes(sector)) continue;
        newSectors.push(sector);
        stats[sector]++;
        changed = true;
      }

      if (!changed) continue;

      // Record which tags this script decided from the name alone. Without
      // it, a name-matched tag is indistinguishable from a curated one and a
      // later correction has to guess — which is why cleaning up the first
      // version of these rules needed a hand-checked list.
      const addedBySector = newSectors.filter((s) => !currentSectors.includes(s));
      const metadata = {
        ...(entity.metadata || {}),
        sector_source: {
          ...((entity.metadata || {}).sector_source || {}),
          name_match: Array.from(new Set([
            ...(((entity.metadata || {}).sector_source || {}).name_match || []),
            ...addedBySector,
          ])),
        },
      };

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
          metadata,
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
