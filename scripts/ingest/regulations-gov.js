// scripts/ingest/regulations-gov.js
// Pulls public comments from regulations.gov for proposed rules relevant to
// each QPQ sector, matches commenters to existing entities in the database,
// and creates "commented_on" relationships linking special interests to
// regulatory proceedings.
//
// Run from the qpq-tracker folder:
//   node scripts/ingest/regulations-gov.js
//   node scripts/ingest/regulations-gov.js --reset      (clear checkpoint, re-fetch all)
//   node scripts/ingest/regulations-gov.js --rematch    (skip API calls, re-run matching
//                                                        against current entity cache)
//
// Requires REGULATIONS_GOV_API_KEY in .env.local
// API docs: https://open.gsa.gov/api/regulationsgov/

const {
  supabase, sleep, requireEnv,
  upsertEntity, upsertRelationship, upsertSource,
} = require("./_lib");

const API_KEY = requireEnv("REGULATIONS_GOV_API_KEY");
const BASE = "https://api.regulations.gov/v4";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const cliArgs = process.argv.slice(2);
const RESET_MODE = cliArgs.includes("--reset");
const REMATCH_MODE = cliArgs.includes("--rematch");

if (RESET_MODE) console.log("*** --reset: clearing checkpoint, will re-fetch all comments ***\n");
if (REMATCH_MODE) console.log("*** --rematch: skipping API, re-matching cached comments against current entity DB ***\n");

// ---------------------------------------------------------------------------
// Sector whitelist patterns. Public commenters on regulations.gov
// frequently are random orgs with no relationship to the regulation's
// sector — environmental groups commenting on bank rules, citizen orgs
// commenting on FDA approvals, etc. Tag the entity with a sector only if
// its name actually matches the sector keyword pattern. Same playbook as
// migration 014_sector_scrub.sql and lda-all-sectors.js.
// ---------------------------------------------------------------------------
const SECTOR_WHITELIST = {
  crypto: /\b(crypto|bitcoin|blockchain|coinbase|binance|kraken|gemini|circle|ripple|tether|polygon|polymarket|solana|ethereum|FTX|paradigm|pantera|galaxy digital|marathon digital|riot blockchain|coin center|chainalysis|chamber of digital commerce|digital asset|web3|stablecoin|defi|uniswap|consensys|bitfury|HDR Global|world liberty|craft ventures|trump memecoin|defend american jobs|protect progress|andreessen|a16z|ah capital)\b/i,
  defense: /\b(lockheed|raytheon|northrop|boeing|general dynamics|RTX|L3harris|huntington ingalls|booz allen|leidos|palantir|anduril|kratos|aerospace|defense|military|missile|fighter|nuclear weapons|weapons|munition|drone|tank|warship|submarine|stealth|combat|armament|TRW|grumman|sikorsky|pratt|whitney|safran|thales|BAE systems)\b/i,
  pharmaceuticals: /\b(pfizer|merck|lilly|novartis|pharma|drug|biotech|abbvie|johnson \& johnson|J&J|GSK|glaxosmithkline|astrazeneca|bristol[ -]myers|sanofi|roche|moderna|biontech|amgen|gilead|regeneron|vertex|biogen|celgene|alnylam|takeda|teva|mallinckrodt|endo|allergan|bayer|novo nordisk|eli lilly|PhRMA|biopharm|vaccine|medicines|therapeutic)\b/i,
  energy_fossil_fuels: /\b(exxon|chevron|BP|shell|oil|gas|petroleum|coal|fossil|fracking|pipeline|refinery|drilling|conocophillips|marathon petroleum|valero|phillips 66|occidental|anadarko|hess|halliburton|schlumberger|baker hughes|kinder morgan|williams cos|enbridge|TC energy|API|american petroleum|edison electric|peabody|arch coal|murray energy|continental resources|EQT|antero|range resources|cabot oil|cheniere|LNG|refining)\b/i,
  tech_ai: /\b(google|alphabet|apple|meta|facebook|microsoft|amazon|adobe|nvidia|intel|AMD|oracle|salesforce|cisco|IBM|HP|dell|qualcomm|broadcom|netflix|tesla|spacex|openai|anthropic|deepmind|tiktok|bytedance|uber|lyft|airbnb|stripe|paypal|twitter|X corp|linkedin|reddit|snap|pinterest|spotify|yelp|ebay|samsung|sony|huawei|nokia|ericsson|VMware|softbank|paradigm|sequoia|kleiner|founders fund|techcrunch|software|semiconductor|tech industry|internet|chip)\b/i,
  finance_banking: /\b(goldman|JPMorgan|JP morgan|chase|citi|citigroup|bank of america|wells fargo|morgan stanley|barclays|credit suisse|UBS|deutsche bank|HSBC|state street|northern trust|BNY mellon|capital one|US bancorp|truist|PNC|TD bank|charles schwab|fidelity|vanguard|blackrock|black rock|carlyle|KKR|blackstone|apollo|bain capital|silver lake|TPG|ares|warburg|millennium|citadel|two sigma|bridgewater|elliott|paulson|lone pine|tiger global|coatue|D\.E\. shaw|renaissance technologies|hedge fund|private equity|investment bank|securities|asset management|capital markets|brokerage|financial services|wall street|sifma|ICI|ABA|american bankers|FSR|financial roundtable|NAFCU|MBA|mortgage bankers|credit union|broker[- ]dealer)\b/i,
  insurance: /\b(insurance|insurer|AIG|allstate|progressive|GEICO|metlife|state farm|aflac|travelers|prudential|chubb|hartford|farmers insurance|liberty mutual|nationwide|USAA|guardian|mass mutual|new york life|northwestern mutual|principal financial|lincoln financial|unum|CNA financial|berkshire|markel|cincinnati financial|american international|zurich|allianz|axa|swiss re|munich re|RGA|reinsurance|underwriter|actuarial|NAIC|americas health insurance|AHIP|NAIFA|IIABA)\b/i,
  utilities: /\b(utility|utilities|electric|power|nextera|dominion energy|duke energy|southern company|NRG|exelon|american electric|AEP|xcel|consolidated edison|ConEd|sempra|PG&E|edison|entergy|first ?energy|alliant|ameren|CenterPoint|ETP|williams|TVA|tennessee valley|EEI|edison electric|natural gas distribution|pipeline operator|water utility|sewer|wastewater|grid|transmission|generation|nuclear power)\b/i,
  sugar: /\b(sugar|cane|beet|fanjul|domino sugar|US sugar|florida crystals|imperial sugar|amalgamated sugar|western sugar|american sugar|sweetener|HFCS|corn syrup|ASCFA|sugar association|ASA|coca[- ]?cola|pepsico|nestle|hershey|mars inc|mondelez|general mills)\b/i,
  corn: /\b(corn|ethanol|ADM|archer daniels|cargill|bunge|NCGA|national corn|growth energy|RFA|renewable fuels|POET|valero renewable|green plains|biofuel|RFS|renewable fuel standard|grain|elevator|farm bureau|monsanto|bayer|syngenta|pioneer hi[- ]bred|dekalb|john deere|deere & co|case IH|AGCO|farm credit)\b/i,
};

// Returns the sector array for an org commenting on a regulations.gov
// proceeding. Returns [] when the name does not match the sector
// whitelist; the relationship to the docket is still recorded but the
// entity row stays clean.
function sectorTagsForOrg(orgName, sectorKey) {
  const pattern = SECTOR_WHITELIST[sectorKey];
  if (!pattern) return [sectorKey];
  return pattern.test(orgName || "") ? [sectorKey] : [];
}

// Polite delay between API calls (regulations.gov allows 1000/hr)
const DELAY_MS = 500;

// Max comment details to fetch per run (each is a separate API call).
// Set to 0 for unlimited.  Default 2000 ≈ ~17 min at 500ms/call.
const MAX_DETAIL_FETCHES = parseInt(process.env.MAX_DETAIL_FETCHES || "2000", 10);

// Checkpoint file so long runs can resume.
// Stores both processed IDs and the extracted org data so --rematch can
// re-run entity matching without hitting the API again.
const CHECKPOINT_PATH = require("path").resolve(__dirname, "../../docs/.regs-checkpoint.json");
const COMMENT_CACHE_PATH = require("path").resolve(__dirname, "../../docs/.regs-comment-cache.json");

function loadCheckpoint() {
  if (RESET_MODE) return { processedCommentIds: [] };
  try {
    return JSON.parse(require("fs").readFileSync(CHECKPOINT_PATH, "utf8"));
  } catch { return { processedCommentIds: [] }; }
}
function saveCheckpoint(cp) {
  require("fs").mkdirSync(require("path").dirname(CHECKPOINT_PATH), { recursive: true });
  require("fs").writeFileSync(CHECKPOINT_PATH, JSON.stringify(cp));
}

// Comment cache stores org names extracted from comment details so we
// can re-run matching without calling the API again.
function loadCommentCache() {
  try {
    return JSON.parse(require("fs").readFileSync(COMMENT_CACHE_PATH, "utf8"));
  } catch { return {}; }
}
function saveCommentCache(cache) {
  require("fs").mkdirSync(require("path").dirname(COMMENT_CACHE_PATH), { recursive: true });
  require("fs").writeFileSync(COMMENT_CACHE_PATH, JSON.stringify(cache));
}

// Retry wrapper for Supabase calls that may timeout
async function withRetry(fn, label = "operation", retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isTimeout = err.message && (
        err.message.includes("fetch failed") ||
        err.message.includes("Timeout") ||
        err.message.includes("ECONNREFUSED")
      );
      if (isTimeout && attempt < retries) {
        console.log(`    Retry ${attempt}/${retries} for ${label} (${err.message.slice(0, 60)})`);
        await sleep(5000 * attempt);
      } else if (isTimeout) {
        console.error(`    Failed after ${retries} retries: ${label}`);
        return null;
      } else {
        throw err;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Sector-to-search configuration
// Each sector maps to a set of agency acronyms and keyword searches that
// capture the proposed rules most relevant to that influence vertical.
// ---------------------------------------------------------------------------
const SECTOR_SEARCHES = [
  {
    sector: "crypto",
    label: "Crypto / Digital Assets",
    searches: [
      { agencyId: "SEC", searchTerm: "digital assets" },
      { agencyId: "SEC", searchTerm: "cryptocurrency" },
      { agencyId: "CFTC", searchTerm: "digital assets" },
      { agencyId: "CFTC", searchTerm: "cryptocurrency" },
      { agencyId: "TREAS", searchTerm: "cryptocurrency" },
      { agencyId: "TREAS", searchTerm: "digital assets" },
      { agencyId: "FINCEN", searchTerm: "cryptocurrency" },
    ],
  },
  {
    sector: "energy_fossil_fuels",
    label: "Energy / Fossil Fuels",
    searches: [
      { agencyId: "EPA", searchTerm: "emissions power plant" },
      { agencyId: "EPA", searchTerm: "methane oil gas" },
      { agencyId: "DOE", searchTerm: "fossil fuel" },
      { agencyId: "DOE", searchTerm: "LNG export" },
      { agencyId: "FERC", searchTerm: "natural gas pipeline" },
      { agencyId: "DOI", searchTerm: "oil gas lease" },
    ],
  },
  {
    sector: "pharmaceuticals",
    label: "Pharmaceuticals",
    searches: [
      { agencyId: "FDA", searchTerm: "drug approval" },
      { agencyId: "FDA", searchTerm: "generic drug" },
      { agencyId: "CMS", searchTerm: "drug pricing" },
      { agencyId: "CMS", searchTerm: "Medicare Part D" },
      { agencyId: "HHS", searchTerm: "pharmaceutical" },
    ],
  },
  {
    sector: "defense",
    label: "Defense / Military-Industrial",
    searches: [
      { agencyId: "DOD", searchTerm: "defense acquisition" },
      { agencyId: "DOD", searchTerm: "contractor" },
      { agencyId: "DOS", searchTerm: "arms export" },
    ],
  },
  {
    sector: "tech_ai",
    label: "Tech / AI",
    searches: [
      { agencyId: "FTC", searchTerm: "artificial intelligence" },
      { agencyId: "FCC", searchTerm: "broadband" },
      { agencyId: "FCC", searchTerm: "net neutrality" },
      { agencyId: "NIST", searchTerm: "artificial intelligence" },
      { agencyId: "FTC", searchTerm: "data privacy" },
    ],
  },
  {
    sector: "finance_banking",
    label: "Finance / Banking",
    searches: [
      { agencyId: "SEC", searchTerm: "market structure" },
      { agencyId: "FDIC", searchTerm: "bank regulation" },
      { agencyId: "OCC", searchTerm: "bank regulation" },
      { agencyId: "CFPB", searchTerm: "consumer financial" },
      { agencyId: "FRS", searchTerm: "capital requirements" },
    ],
  },
  {
    sector: "insurance",
    label: "Insurance / Health Plans",
    searches: [
      { agencyId: "CMS", searchTerm: "health insurance" },
      { agencyId: "CMS", searchTerm: "managed care" },
      { agencyId: "HHS", searchTerm: "insurance marketplace" },
    ],
  },
  {
    sector: "sugar",
    label: "Sugar",
    searches: [
      { agencyId: "USDA", searchTerm: "sugar program" },
      { agencyId: "USDA", searchTerm: "sugar import" },
    ],
  },
  {
    sector: "corn",
    label: "Corn / Ethanol",
    searches: [
      { agencyId: "EPA", searchTerm: "renewable fuel standard" },
      { agencyId: "EPA", searchTerm: "ethanol" },
      { agencyId: "USDA", searchTerm: "corn" },
    ],
  },
  {
    sector: "utilities",
    label: "Electric Utilities",
    searches: [
      { agencyId: "FERC", searchTerm: "electric utility" },
      { agencyId: "EPA", searchTerm: "power plant emissions" },
      { agencyId: "DOE", searchTerm: "grid reliability" },
    ],
  },
];

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------
async function regGov(path, params = {}) {
  const url = new URL(`${BASE}${path}`);
  url.searchParams.set("api_key", API_KEY);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const r = await fetch(url, {
    headers: { Accept: "application/vnd.api+json" },
  });
  if (r.status === 429) {
    console.log("  Rate limited, waiting 60s...");
    await sleep(60000);
    return regGov(path, params);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`regulations.gov ${r.status} for ${path}: ${body.slice(0, 300)}`);
  }
  await sleep(DELAY_MS);
  return r.json();
}

// Search for documents (proposed rules, final rules, notices)
async function searchDocuments(agencyId, searchTerm, maxPages = 2) {
  const allDocs = [];
  for (let page = 1; page <= maxPages; page++) {
    try {
      const data = await regGov("/documents", {
        "filter[agencyId]": agencyId,
        "filter[searchTerm]": searchTerm,
        "filter[documentType]": "Proposed Rule",
        "page[size]": 25,
        "page[number]": page,
        "sort": "-postedDate",
      });
      const docs = data.data || [];
      if (docs.length === 0) break;
      allDocs.push(...docs);
    } catch (err) {
      console.error(`  Error searching ${agencyId}/${searchTerm} page ${page}: ${err.message}`);
      break;
    }
  }
  return allDocs;
}

// Get comments for a specific docket
async function getComments(docketId, maxPages = 5) {
  const allComments = [];
  for (let page = 1; page <= maxPages; page++) {
    try {
      const data = await regGov("/comments", {
        "filter[docketId]": docketId,
        "page[size]": 25,
        "page[number]": page,
        "sort": "-postedDate",
      });
      const comments = data.data || [];
      if (comments.length === 0) break;
      allComments.push(...comments);
    } catch (err) {
      console.error(`  Error fetching comments for ${docketId} page ${page}: ${err.message}`);
      break;
    }
  }
  return allComments;
}

// Fetch full detail for a single comment (the list endpoint omits the
// organization, firstName, and lastName fields).
async function getCommentDetail(commentId) {
  try {
    const data = await regGov(`/comments/${commentId}`);
    return data.data || null;
  } catch (err) {
    console.error(`    Error fetching detail for ${commentId}: ${err.message}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Entity matching
// ---------------------------------------------------------------------------

// Load all organization-type entities from the database for fuzzy matching.
// We normalize names to lowercase for comparison.
let entityCache = null;

async function loadEntityCache() {
  if (entityCache) return entityCache;
  console.log("Loading entity cache from database...");
  const result = await withRetry(async () => {
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, external_ids")
      .in("type", ["organization", "pac", "think_tank", "person"]);
    if (error) throw error;
    return data;
  }, "load entity cache");
  const data = result || [];
  entityCache = (data || []).map((e) => ({
    ...e,
    normalizedName: e.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim(),
  }));
  console.log(`  Loaded ${entityCache.length} entities for matching`);
  return entityCache;
}

// Common abbreviations to expand for matching
const ABBREVIATIONS = {
  "assn": "association", "assoc": "association", "intl": "international",
  "natl": "national", "corp": "corporation", "inc": "incorporated",
  "co": "company", "dept": "department", "fed": "federal",
  "comm": "commission", "ctr": "center", "inst": "institute",
  "univ": "university", "svcs": "services", "svc": "service",
  "mgmt": "management", "grp": "group", "sys": "systems",
  "dev": "development", "tech": "technology", "env": "environmental",
  "amer": "american", "mfg": "manufacturing", "indus": "industries",
};

function expandAbbreviations(name) {
  return name.split(/\s+/).map(w => ABBREVIATIONS[w] || w).join(" ");
}

// Try to match a commenter organization name to an existing entity.
// Returns the entity id or null.
function matchCommenterToEntity(orgName, cache) {
  if (!orgName || orgName.length < 3) return null;
  const normalized = orgName.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  if (!normalized || normalized.length < 3) return null;

  const expanded = expandAbbreviations(normalized);

  // Exact match (original or expanded)
  const exact = cache.find((e) =>
    e.normalizedName === normalized || e.normalizedName === expanded
  );
  if (exact) return exact.id;

  // Contains match (commenter name contains entity name or vice versa)
  // Only match if the entity name is substantial (6+ chars) to avoid
  // false positives on short names
  const contains = cache.find((e) =>
    e.normalizedName.length >= 6 &&
    (normalized.includes(e.normalizedName) || e.normalizedName.includes(normalized) ||
     expanded.includes(e.normalizedName) || e.normalizedName.includes(expanded))
  );
  if (contains) return contains.id;

  // Token overlap match: if 60%+ of tokens match and both have 3+ tokens
  const normTokens = new Set(expanded.split(/\s+/).filter(w => w.length >= 3));
  if (normTokens.size >= 3) {
    let bestMatch = null;
    let bestScore = 0;
    for (const e of cache) {
      const eTokens = new Set(expandAbbreviations(e.normalizedName).split(/\s+/).filter(w => w.length >= 3));
      if (eTokens.size < 3) continue;
      const overlap = [...normTokens].filter(t => eTokens.has(t)).length;
      const score = overlap / Math.max(normTokens.size, eTokens.size);
      if (score >= 0.6 && score > bestScore) {
        bestScore = score;
        bestMatch = e;
      }
    }
    if (bestMatch) return bestMatch.id;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Shared matching + relationship logic (used by both normal and rematch)
// ---------------------------------------------------------------------------
const SKIP_NAMES = new Set([
  "anonymous", "n/a", "na", "none", "self", "individual",
  "private citizen", "citizen", "concerned citizen",
  "retired", "mr", "mrs", "ms",
]);

async function matchAndLink(cleanOrg, sectorKey, docketId, agencyId, title, docUrl, commentDate, postedDate, entityCache, report) {
  const normalizedOrg = cleanOrg.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  if (SKIP_NAMES.has(normalizedOrg) || cleanOrg.length < 5) return null;

  // Try to match to existing entity
  let entityId = matchCommenterToEntity(cleanOrg, entityCache);

  // If no match, create a new entity for substantial organizations
  if (!entityId) {
    try {
      entityId = await withRetry(() => upsertEntity({
        name: cleanOrg,
        type: "organization",
        description: `Organization identified through public comments on regulations.gov`,
        internal_key: `regs-org-${normalizedOrg.replace(/\s+/g, "-")}`,
        sectors: sectorTagsForOrg(cleanOrg, sectorKey),
        metadata: { source: "regulations.gov", first_seen_docket: docketId },
      }), `entity ${cleanOrg}`);
    } catch (dupErr) {
      if (dupErr && dupErr.code === "23505") {
        const { data: dup } = await supabase
          .from("entities")
          .select("id")
          .eq("type", "organization")
          .ilike("name", cleanOrg.replace(/%/g, "\\%"))
          .limit(1);
        if (dup && dup.length > 0) {
          entityId = dup[0].id;
        } else {
          return null;
        }
      } else {
        console.error(`    Error creating entity ${cleanOrg}: ${(dupErr && dupErr.message) || dupErr}`);
        return null;
      }
    }
    if (entityId) {
      entityCache.push({
        id: entityId,
        name: cleanOrg,
        type: "organization",
        normalizedName: normalizedOrg,
      });
      report.newEntities++;
    }
  }

  if (!entityId) return null;

  // Create commented_on relationship
  const agencyEntityId = await withRetry(
    () => findAgencyEntity(agencyId),
    `agency lookup ${agencyId}`
  );
  if (agencyEntityId) {
    const relId = await withRetry(() => upsertRelationship({
      source_entity_id: entityId,
      target_entity_id: agencyEntityId,
      relationship_type: "commented_on",
      description: `Public comment on ${docketId}: ${title.slice(0, 150)}`,
      date: commentDate || postedDate || null,
      source_url: docUrl,
    }), `relationship ${cleanOrg} -> ${agencyId}`).catch(() => null);
    if (relId) report.newRelationships++;
  }

  report.matchedComments++;
  return entityId;
}

// ---------------------------------------------------------------------------
// Rematch mode — re-run entity matching using cached comment data
// ---------------------------------------------------------------------------
async function runRematch() {
  console.log("=== Regulations.gov REMATCH Mode ===\n");
  console.log("Re-running entity matching against current database...\n");

  const entityCache = await loadEntityCache();
  const commentCache = loadCommentCache();
  const entries = Object.values(commentCache);

  if (entries.length === 0) {
    console.log("No cached comments found. Run a normal fetch first to build the cache.");
    return;
  }

  console.log(`Found ${entries.length} cached comments with org names.\n`);

  const report = {
    totalDocuments: 0,
    totalComments: entries.length,
    matchedComments: 0,
    newEntities: 0,
    newRelationships: 0,
    sectors: [],
  };

  let processed = 0;
  for (const entry of entries) {
    await matchAndLink(
      entry.org, entry.sector, entry.docketId, entry.agencyId,
      entry.title || "", entry.docUrl || "", entry.commentDate,
      entry.postedDate, entityCache, report
    );
    processed++;
    if (processed % 200 === 0) {
      console.log(`  Processed ${processed}/${entries.length} ... (${report.matchedComments} matched, ${report.newEntities} new entities, ${report.newRelationships} new relationships)`);
    }
  }

  console.log("\n\n=== REMATCH SUMMARY ===");
  console.log(`Cached comments processed: ${entries.length}`);
  console.log(`Matched to orgs: ${report.matchedComments}`);
  console.log(`New entities: ${report.newEntities}`);
  console.log(`New relationships: ${report.newRelationships}`);
}

// ---------------------------------------------------------------------------
// Main ingestion (normal + reset modes)
// ---------------------------------------------------------------------------
async function main() {
  if (REMATCH_MODE) return runRematch();

  console.log("=== Regulations.gov Comment Parser ===\n");

  const entityCache = await loadEntityCache();
  const checkpoint = loadCheckpoint();
  const processedIds = new Set(checkpoint.processedCommentIds || []);
  const commentCache = RESET_MODE ? {} : loadCommentCache();
  let detailFetchCount = 0;

  const report = {
    totalDocuments: 0,
    totalComments: 0,
    matchedComments: 0,
    newEntities: 0,
    newRelationships: 0,
    sectors: [],
  };

  for (const sectorConfig of SECTOR_SEARCHES) {
    console.log(`\n--- ${sectorConfig.label} (${sectorConfig.sector}) ---`);
    const sectorReport = {
      sector: sectorConfig.sector,
      label: sectorConfig.label,
      documents: 0,
      comments: 0,
      matchedComments: 0,
      topCommenters: new Map(),
      dockets: [],
    };

    const seenDocIds = new Set();
    const sectorDocs = [];

    for (const search of sectorConfig.searches) {
      console.log(`  Searching ${search.agencyId} for "${search.searchTerm}"...`);
      const docs = await searchDocuments(search.agencyId, search.searchTerm);
      for (const doc of docs) {
        if (!seenDocIds.has(doc.id)) {
          seenDocIds.add(doc.id);
          sectorDocs.push(doc);
        }
      }
    }

    console.log(`  Found ${sectorDocs.length} unique proposed rules`);
    sectorReport.documents = sectorDocs.length;
    report.totalDocuments += sectorDocs.length;

    for (const doc of sectorDocs) {
      if (MAX_DETAIL_FETCHES > 0 && detailFetchCount >= MAX_DETAIL_FETCHES) break;

      const attrs = doc.attributes || {};
      const title = attrs.title || "Untitled";
      const docketId = attrs.docketId;
      const agencyId = attrs.agencyId;
      const postedDate = attrs.postedDate;
      const docUrl = `https://www.regulations.gov/document/${doc.id}`;

      if (!docketId) continue;

      console.log(`\n  Processing: ${title.slice(0, 80)}...`);
      console.log(`    Docket: ${docketId} | Agency: ${agencyId} | Posted: ${postedDate}`);

      const comments = await getComments(docketId);
      console.log(`    ${comments.length} comments found`);
      sectorReport.comments += comments.length;
      report.totalComments += comments.length;

      if (comments.length === 0) continue;

      const sourceId = await withRetry(() => upsertSource({
        title: `Regulations.gov: ${title.slice(0, 200)}`,
        url: docUrl,
        publication: "regulations.gov",
        date: postedDate || null,
        type: "government_record",
      }), `source for ${docketId}`);
      if (sourceId === null) continue;

      const docketCommenters = [];

      for (const comment of comments) {
        const commentId = comment.id;

        // Skip if already processed (unless --reset cleared the set)
        if (processedIds.has(commentId)) continue;

        if (MAX_DETAIL_FETCHES > 0 && detailFetchCount >= MAX_DETAIL_FETCHES) {
          console.log(`    Hit detail-fetch limit (${MAX_DETAIL_FETCHES}). Run again to continue.`);
          break;
        }

        const detail = await getCommentDetail(commentId);
        detailFetchCount++;
        processedIds.add(commentId);

        if (detailFetchCount % 100 === 0) {
          saveCheckpoint({ processedCommentIds: Array.from(processedIds) });
          saveCommentCache(commentCache);
          console.log(`    [checkpoint] ${detailFetchCount} details fetched so far`);
        }

        if (!detail) continue;
        const cAttrs = detail.attributes || {};
        const orgName = cAttrs.organization || "";
        const commentDate = cAttrs.postedDate;

        if (!orgName || orgName.trim().length < 3) continue;
        const cleanOrg = orgName.trim();

        // Cache the comment detail so --rematch can reuse it
        commentCache[commentId] = {
          org: cleanOrg,
          sector: sectorConfig.sector,
          docketId,
          agencyId,
          title: title.slice(0, 200),
          docUrl,
          commentDate,
          postedDate,
        };

        const entityId = await matchAndLink(
          cleanOrg, sectorConfig.sector, docketId, agencyId,
          title, docUrl, commentDate, postedDate, entityCache, report
        );

        if (entityId) {
          sectorReport.matchedComments++;
          const count = sectorReport.topCommenters.get(cleanOrg) || 0;
          sectorReport.topCommenters.set(cleanOrg, count + 1);
          docketCommenters.push({ org: cleanOrg, entityId, date: commentDate });
        }
      }

      sectorReport.dockets.push({
        docketId,
        title: title.slice(0, 200),
        agency: agencyId,
        date: postedDate,
        commentCount: comments.length,
        matchedCommenters: docketCommenters.length,
        commenters: docketCommenters.slice(0, 20),
      });
    }

    saveCheckpoint({ processedCommentIds: Array.from(processedIds) });
    saveCommentCache(commentCache);
    report.sectors.push(sectorReport);

    const topOrgs = Array.from(sectorReport.topCommenters.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    if (topOrgs.length > 0) {
      console.log(`\n  Top commenters in ${sectorConfig.label}:`);
      for (const [org, count] of topOrgs) {
        console.log(`    ${count}x  ${org}`);
      }
    }
  }

  saveCheckpoint({ processedCommentIds: Array.from(processedIds) });
  saveCommentCache(commentCache);

  console.log("\n\n=== FINAL SUMMARY ===");
  console.log(`Documents scanned: ${report.totalDocuments}`);
  console.log(`Total comments listed: ${report.totalComments}`);
  console.log(`Comment details fetched: ${detailFetchCount}`);
  console.log(`Matched to orgs: ${report.matchedComments}`);
  console.log(`New entities: ${report.newEntities}`);
  console.log(`New relationships: ${report.newRelationships}`);
  if (MAX_DETAIL_FETCHES > 0 && detailFetchCount >= MAX_DETAIL_FETCHES) {
    console.log(`\nHit detail-fetch limit of ${MAX_DETAIL_FETCHES}. Run again to continue processing.`);
  }

  const fs = require("fs");
  const reportPath = require("path").resolve(__dirname, "../../docs/regulations-report.json");
  fs.mkdirSync(require("path").dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\nReport saved to ${reportPath}`);
}

// Helper: find a government_body entity matching an agency acronym
async function findAgencyEntity(agencyAcronym) {
  if (!agencyAcronym) return null;

  // Map regulations.gov agency IDs to entity names we likely have
  const agencyNames = {
    SEC: "Securities and Exchange Commission",
    CFTC: "Commodity Futures Trading Commission",
    EPA: "Environmental Protection Agency",
    FDA: "Food and Drug Administration",
    FCC: "Federal Communications Commission",
    FTC: "Federal Trade Commission",
    DOD: "Department of Defense",
    DOE: "Department of Energy",
    DOI: "Department of the Interior",
    DOS: "Department of State",
    HHS: "Department of Health and Human Services",
    CMS: "Centers for Medicare & Medicaid Services",
    USDA: "Department of Agriculture",
    TREAS: "Department of the Treasury",
    FINCEN: "Financial Crimes Enforcement Network",
    FERC: "Federal Energy Regulatory Commission",
    CFPB: "Consumer Financial Protection Bureau",
    FDIC: "Federal Deposit Insurance Corporation",
    OCC: "Office of the Comptroller of the Currency",
    FRS: "Federal Reserve System",
    NIST: "National Institute of Standards and Technology",
  };

  const fullName = agencyNames[agencyAcronym];
  if (!fullName) return null;

  // Try exact name match first
  const { data } = await supabase
    .from("entities")
    .select("id")
    .eq("type", "government_body")
    .ilike("name", `%${fullName}%`)
    .limit(1)
    .maybeSingle();

  if (data) return data.id;

  // Try acronym match
  const { data: byAcronym } = await supabase
    .from("entities")
    .select("id")
    .eq("type", "government_body")
    .ilike("name", `%${agencyAcronym}%`)
    .limit(1)
    .maybeSingle();

  return byAcronym?.id ?? null;
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
