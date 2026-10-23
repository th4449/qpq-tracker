#!/usr/bin/env node

// scripts/ingest/propublica-schedule-i.js
//
// Phase 10-T2 — ProPublica 990 Schedule I Grant Chain Ingestion
//
// Traces the flow of money BETWEEN nonprofits by parsing IRS Form 990
// Schedule I (Grants and Other Assistance to Organizations). This is the
// key data source for dark money transfer chains — a 501(c)(4) that
// spends on elections (Form 5/9) may have received its funding from
// another nonprofit via a Schedule I grant.
//
// Data pipeline:
//   1. Find dark money filers (or all nonprofits with EINs) in our DB
//   2. Look up their filing OBJECT_IDs in the IRS TEOS index CSVs
//   3. Extract the IRS 990 XML e-file from the IRS TEOS ZIP archives
//      (see fetchIRS990XML — no individual file URLs exist anymore)
//   4. Parse Schedule I to extract grants TO other organizations
//   5. Upsert grantee entities and create "gave_money_to" relationships
//   6. Recursively follow grantee EINs to trace chains 3+ hops deep
//
// IRS 990 XML e-files (inside ZIP archives, ~hundreds of MB each):
//   https://apps.irs.gov/pub/epostcard/990/xml/{YEAR}/{YEAR}_TEOS_XML_{MM}{PART}.zip
//
// ProPublica Nonprofit Explorer API (for filing metadata):
//   https://projects.propublica.org/nonprofits/api/v2
//   Free, no API key required. Attribution to ProPublica required.
//
// Usage:
//   node scripts/ingest/propublica-schedule-i.js                    # dark money filers only (default)
//   node scripts/ingest/propublica-schedule-i.js --type all         # all entities with EINs
//   node scripts/ingest/propublica-schedule-i.js --hops 5           # trace 5 hops deep (default 3)
//   node scripts/ingest/propublica-schedule-i.js --limit 10         # process first 10 entities
//   node scripts/ingest/propublica-schedule-i.js --min-grant 10000  # minimum grant amount (default $5,000)
//   node scripts/ingest/propublica-schedule-i.js --dry-run           # preview without writing
//   node scripts/ingest/propublica-schedule-i.js --force             # re-process already-ingested
//   node scripts/ingest/propublica-schedule-i.js --ein 131655210     # process a single EIN
//   node scripts/ingest/propublica-schedule-i.js --schedule-b        # opt in: 990-PF Schedule B contributors
//   node scripts/ingest/propublica-schedule-i.js --schedule-r        # opt in: Schedule R related orgs
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local.

const {
  supabase, sleep, upsertEntity, upsertSource,
} = require("./_lib");
const { XMLParser } = require("fast-xml-parser");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const TYPE_FLAG = args.includes("--type") ? args[args.indexOf("--type") + 1] : "dark_money";
const MAX_HOPS = args.includes("--hops") ? parseInt(args[args.indexOf("--hops") + 1], 10) : 3;
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;
const MIN_GRANT = args.includes("--min-grant") ? parseInt(args[args.indexOf("--min-grant") + 1], 10) : 5000;
const SINGLE_EIN = args.includes("--ein") ? args[args.indexOf("--ein") + 1] : null;
// Opt-in parsers (off by default):
//   --schedule-b — parse 990-PF Schedule B disclosed contributors
//                  (private foundation Schedule B is public by law;
//                  public charity / (c)(4) Schedule B names are
//                  redacted and are never parsed)
//   --schedule-r — parse Schedule R related organizations
const SCHEDULE_B = args.includes("--schedule-b");
const SCHEDULE_R = args.includes("--schedule-r");

// DAF sponsors get a higher per-filer minimum: their Schedule I is
// dominated by ordinary charitable grants, so only large grants are
// worth tracing.
const DAF_MIN_GRANT = 50000;

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";
const IRS_TEOS_INDEX_BASE = "https://apps.irs.gov/pub/epostcard/990/xml";
const CACHE_DIR = path.join(__dirname, ".cache", "irs990");

const UA_HEADERS = {
  "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)",
};

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

// ── Transient-error detection (crash/resume fix) ────────────────────
//
// The Jun 21 abort happened because a single momentary "fetch failed"
// DNS blip propagated up to main().catch, which ran process.exit(1) and
// killed the entire multi-hour run on one bad call. This helper lets the
// entity-level retry loop in main() tell apart a transient network /
// infrastructure hiccup (worth retrying) from a genuine data/logic error
// (retrying would only repeat it).
//
// undici wraps the real underlying failure (e.g. the DNS error) inside
// err.cause, and AggregateError carries err.errors, so we unwrap a few
// levels before deciding.
function isTransientError(err) {
  if (!err) return false;

  const chain = [];
  let cur = err;
  for (let i = 0; i < 6 && cur; i++) {
    chain.push(cur);
    cur = cur.cause;
  }
  for (const e of [...chain]) {
    if (Array.isArray(e && e.errors)) chain.push(...e.errors);
  }

  const transientCodes = new Set([
    "ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "ECONNREFUSED",
    "ETIMEDOUT", "EPIPE", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN",
    "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_BODY_TIMEOUT",
    "57014", // Postgres: canceling statement due to statement timeout
    "53300", // Postgres: too many connections
    "08006", "08001", "08003", "08004", // Postgres: connection failure
    "XX000", // Postgres: internal error (often transient under load)
  ]);

  const transientText = [
    "fetch failed",
    "network",
    "timeout",
    "timed out",
    "socket hang up",
    "connection terminated",
    "connection reset",
    "connection closed",
    "connection refused",
    "econnreset",
    "enotfound",
    "eai_again",
    "getaddrinfo",
    "service unavailable",
    "temporarily unavailable",
    "too many connections",
    "server is busy",
    "upstream connect error",
  ];

  for (const e of chain) {
    // Explicit flag set by callers that have already classified the error.
    if (e && e.transient === true) return true;

    const code = String((e && e.code) != null ? e.code : "");
    if (transientCodes.has(code)) return true;

    const status = Number(
      (e && e.status) != null ? e.status : (e && e.statusCode)
    );
    if (status === 429 || status === 502 || status === 503 || status === 504) return true;

    const msg = String((e && e.message) != null ? e.message : e).toLowerCase();
    if (transientText.some((t) => msg.includes(t))) return true;
  }
  return false;
}

// XML parser — configured to handle IRS 990 quirks
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // IRS XML uses nested elements; we need to preserve array structure
  // for elements that can appear multiple times (like grant records)
  isArray: (name) => {
    const arrayTags = [
      "RecipientTable",
      "GrantsOtherAsstToOrgsInUSGrp",
      "GrantOrContributionPdDurYrGrp",
      "GrntAsstBnftIntrstdPrsnGrp",
      "GrantsToOrganizationsTable",
      // Schedule B contributor groups (990-PF only)
      "ContributorInformationGrp",
      "ContributorInfoGrp",
      // Schedule R related organization groups
      "IdRelatedTaxExemptOrgGrp",
      "IdRelatedOrgTxblPartnershipGrp",
      "IdRelatedOrgTxblCorpTrGrp",
    ];
    return arrayTags.includes(name);
  },
});

// Track entities we've already processed (by EIN) to avoid infinite loops
const processedEINs = new Set();
// Track grant chains for depth limiting
let totalGrants = 0;
let totalEntitiesCreated = 0;
let totalRelationships = 0;
let xmlFetchErrors = 0;

// ── IRS TEOS index cache ───────────────────────────────────────────
// The ProPublica API v2 no longer provides object_ids for IRS 990 XML
// e-files. Instead, we look them up from the IRS TEOS index CSVs
// published at apps.irs.gov. These map EIN → object_id.
//
// Index URL pattern:
//   https://apps.irs.gov/pub/epostcard/990/xml/{YEAR}/index_{YEAR}.csv
//
// The XML files are then extracted from the TEOS ZIP archives — see
// fetchIRS990XML below. (The legacy S3 bucket is fully dead.)

const einObjectIdCache = new Map(); // ein → [{object_id, tax_period, return_type, year}]

const INDEX_YEARS = [2025, 2024, 2023, 2022, 2021, 2020];

// Download a year's index CSV to disk, STREAMING — never hold the file
// in memory. These CSVs run 100MB+ with millions of rows; reading them
// with res.text() and .split("\n") is what caused the
// Runtime_StringSplit OOM abort on Jun 11, 2026. Returns the local
// path or null if the index is unavailable.
async function ensureIndexCSV(year) {
  const url = `${IRS_TEOS_INDEX_BASE}/${year}/index_${year}.csv`;
  const localCsvPath = path.join(CACHE_DIR, `index_${year}.csv`);
  if (fs.existsSync(localCsvPath) && fs.statSync(localCsvPath).size > 0) {
    return localCsvPath;
  }
  console.log(`  Downloading IRS TEOS index for ${year}: ${url}`);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
    });
    if (!res.ok) {
      console.log(`    HTTP ${res.status} — index not available for ${year}`);
      return null;
    }
    ensureCacheDir();
    const { Readable } = require("stream");
    const { pipeline } = require("stream/promises");
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(localCsvPath));
    return localCsvPath;
  } catch (err) {
    console.log(`    Error downloading index for ${year}: ${err.message}`);
    try { fs.unlinkSync(localCsvPath); } catch { /* partial file cleanup */ }
    return null;
  }
}

function parseIndexHeader(headerLine, year) {
  const header = headerLine.split(",").map(h => h.trim().replace(/"/g, "").toUpperCase());
  const h = {
    einIdx: header.findIndex(x => x === "EIN"),
    objIdx: header.findIndex(x => x === "OBJECT_ID" || x === "OBJECTID"),
    retIdx: header.findIndex(x => x === "RETURN_ID"),
    typeIdx: header.findIndex(x => x === "RETURN_TYPE" || x === "FORM_TYPE" || x === "FORMTYPE"),
    periodIdx: header.findIndex(x => x === "TAX_PERIOD" || x === "TAXPERIOD" || x === "TAX_PRD"),
    nameIdx: header.findIndex(x => x === "TAXPAYER_NAME" || x === "ORG_NAME" || x === "ORGANIZATIONNAME"),
    urlIdx: header.findIndex(x => x === "URL" || x === "XML_URL"),
  };
  if (h.einIdx < 0 || (h.objIdx < 0 && h.retIdx < 0)) {
    console.log(`    Cannot find EIN/OBJECT_ID/RETURN_ID columns for ${year}. Headers: ${header.join(", ")}`);
    return null;
  }
  return h;
}

const cleanCol = (v) => (v ? v.trim().replace(/"/g, "") : "");

function parseIndexRow(cols, h, year) {
  const objectId = h.objIdx >= 0 ? cleanCol(cols[h.objIdx]) : "";
  const returnId = h.retIdx >= 0 ? cleanCol(cols[h.retIdx]) : "";
  const bestId = objectId || returnId;
  if (!bestId) return null; // blank OBJECT_ID and no RETURN_ID
  return {
    object_id: bestId,
    return_id: returnId,
    return_type: h.typeIdx >= 0 ? cleanCol(cols[h.typeIdx]) : "?",
    tax_period: h.periodIdx >= 0 ? cleanCol(cols[h.periodIdx]) : "?",
    name: h.nameIdx >= 0 ? cleanCol(cols[h.nameIdx]) : "?",
    url: h.urlIdx >= 0 ? cleanCol(cols[h.urlIdx]) || null : null,
    index_year: year,
    id_source: objectId ? "OBJECT_ID" : "RETURN_ID",
  };
}

// Stream one year's index CSV with readline and collect filings for
// every EIN in einSet. O(1) memory regardless of file size — never
// splits the whole file. Returns Map(ein → [filings]).
async function scanIndexForEINSet(year, einSet) {
  const found = new Map();
  const csvPath = await ensureIndexCSV(year);
  if (!csvPath) return found;

  const readline = require("readline");
  const rl = readline.createInterface({
    input: fs.createReadStream(csvPath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let h = null;
  for await (const line of rl) {
    if (h === null) {
      h = parseIndexHeader(line, year);
      if (h === null) { rl.close(); return found; }
      continue;
    }
    if (!line) continue;
    const cols = line.split(",");
    const ein = cleanCol(cols[h.einIdx]);
    if (!einSet.has(ein)) continue;
    const row = parseIndexRow(cols, h, year);
    if (!row) continue;
    if (!found.has(ein)) found.set(ein, []);
    found.get(ein).push(row);
  }
  return found;
}

const sortFilings = (arr) => arr.sort((a, b) =>
  String(b.tax_period || "0").localeCompare(String(a.tax_period || "0")));

// Batch-resolve filings for many EINs in ONE streaming pass per index
// year, writing per-EIN disk caches (including empty results so
// misses don't trigger rescans). Call this up front with every EIN the
// run will touch — per-EIN fallback scans still work but cost a full
// file read each.
async function prefetchEINFilings(eins) {
  const wanted = new Set();
  for (const e of eins) {
    const c = String(e).replace(/[^0-9]/g, "");
    if (!c) continue;
    if (einObjectIdCache.has(c)) continue;
    if (readJSONCache(`einfilings_${c}.json`)) continue;
    wanted.add(c);
  }
  if (wanted.size === 0) return;

  console.log(`  Prefetching IRS index filings for ${wanted.size} EINs (one streaming pass per year)...`);
  const accum = new Map(); // ein → [filings]
  for (const year of INDEX_YEARS) {
    const found = await scanIndexForEINSet(year, wanted);
    for (const [ein, filings] of found) {
      if (!accum.has(ein)) accum.set(ein, []);
      accum.get(ein).push(...filings);
    }
  }
  for (const ein of wanted) {
    const results = sortFilings(accum.get(ein) || []);
    einObjectIdCache.set(ein, results);
    writeJSONCache(`einfilings_${ein}.json`, results);
  }
  console.log(`    Prefetch complete — ${[...wanted].filter(e => (accum.get(e) || []).length > 0).length} EINs have filings`);
}

// Look up all object_ids for a given EIN. Checks the in-memory and
// disk caches first; on a miss, streams each year's index CSV for just
// this EIN (O(1) memory).
async function findObjectIdsForEIN(ein) {
  const einClean = String(ein).replace(/[^0-9]/g, "");

  if (einObjectIdCache.has(einClean)) return einObjectIdCache.get(einClean);
  const diskCached = readJSONCache(`einfilings_${einClean}.json`);
  if (diskCached) {
    einObjectIdCache.set(einClean, diskCached);
    return diskCached;
  }

  const single = new Set([einClean]);
  const results = [];
  for (const year of INDEX_YEARS) {
    const found = await scanIndexForEINSet(year, single);
    const filings = found.get(einClean);
    if (filings && filings.length > 0) {
      console.log(`    ${filings.length} filings in index ${year}`);
      results.push(...filings);
    }
  }

  sortFilings(results);
  einObjectIdCache.set(einClean, results);
  writeJSONCache(`einfilings_${einClean}.json`, results);
  return results;
}

// ── ProPublica API helpers ──────────────────────────────────────────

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

async function fetchOrgData(ein) {
  try {
    const data = await ppFetch(`/organizations/${ein}.json`);
    if (!data || !data.organization) return null;
    return {
      org: data.organization,
      filings_with_data: data.filings_with_data || [],
    };
  } catch (err) {
    console.warn(`  ProPublica org fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

// ── IRS 990 XML e-file fetching (TEOS ZIP archives) ────────────────
//
// As of June 2026 there is NO working URL for downloading individual
// 990 XML files. The AWS S3 bucket (s3://irs-form-990) was deprecated
// Dec 31, 2021; ProPublica's download endpoint returns 403; the TEOS
// directory returns 404 for per-filing paths (all 9 known URL patterns
// tested and dead — see scripts/ingest/debug-990-xml.js). The only
// remaining source is the IRS TEOS ZIP archives:
//
//   {YEAR}_TEOS_XML_{MM}{PART}.zip      (2021 and later)
//   download990xml_{YEAR}_{N}.zip       (older years)
//
// under https://apps.irs.gov/pub/epostcard/990/xml/{YEAR}/. Each ZIP
// holds tens of thousands of files named {OBJECT_ID}_public.xml.
//
// Downloading whole archives (hundreds of MB each) for a single filing
// would be wasteful, so instead we:
//   1. Discover which ZIPs exist for a year by probing the known name
//      patterns (result cached on disk).
//   2. Fetch ONLY each ZIP's central directory via HTTP Range requests
//      (a few MB) to learn which filenames it contains (manifest cached
//      on disk, so re-runs skip this entirely).
//   3. Range-fetch just the one compressed entry we need and inflate it
//      with zlib. No ZIP library dependency required.
//
// If the server stops honoring Range requests, we fall back to
// downloading the full ZIP once into the on-disk cache (.cache/irs990/)
// and reading entries locally from there.

const zipListCache = new Map();   // year → [{ url, size }]
const zipHandleCache = new Map(); // url → { url, size, localPath|null }

// Central-directory maps are LARGE — a 1.2GB TEOS archive holds ~186K
// entries (~20MB+ as a Map). Retaining every archive's directory across
// a multi-year run exhausts the V8 heap (observed `zsh: abort` crash on
// Jun 10, 2026). Keep only the most recently used few in memory; the
// on-disk manifests make reloads cheap.
const zipDirCache = new Map();    // url → Map(filename → { offset, compSize, method })
const ZIP_DIR_CACHE_MAX = 4;

function zipDirCacheGet(url) {
  const m = zipDirCache.get(url);
  if (m) { zipDirCache.delete(url); zipDirCache.set(url, m); } // LRU refresh
  return m;
}

function zipDirCacheSet(url, map) {
  zipDirCache.set(url, map);
  while (zipDirCache.size > ZIP_DIR_CACHE_MAX) {
    zipDirCache.delete(zipDirCache.keys().next().value);
  }
}

function ensureCacheDir() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function readJSONCache(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(CACHE_DIR, name), "utf8"));
  } catch {
    return null; // cache miss
  }
}

function writeJSONCache(name, obj) {
  try {
    ensureCacheDir();
    fs.writeFileSync(path.join(CACHE_DIR, name), JSON.stringify(obj));
  } catch {
    // Cache writes are best-effort
  }
}

// Check whether a ZIP URL exists without downloading its body
async function probeZip(url) {
  try {
    let r = await fetch(url, { method: "HEAD", headers: UA_HEADERS });
    if (r.status === 405 || r.status === 501) {
      // Server doesn't allow HEAD — use a 1-byte ranged GET instead
      r = await fetch(url, { headers: { ...UA_HEADERS, Range: "bytes=0-0" } });
      if (r.body && r.body.cancel) await r.body.cancel().catch(() => {});
      if (r.status === 206) {
        const m = /\/(\d+)\s*$/.exec(r.headers.get("content-range") || "");
        return { exists: true, size: m ? Number(m[1]) : null };
      }
    }
    return {
      exists: r.ok,
      size: Number(r.headers.get("content-length")) || null,
    };
  } catch {
    return { exists: false, size: null };
  }
}

// Find all TEOS ZIP archives published for a given year
async function discoverZipsForYear(year) {
  if (zipListCache.has(year)) return zipListCache.get(year);

  const cacheName = `ziplist_${year}.json`;
  const cached = readJSONCache(cacheName);
  if (cached) {
    zipListCache.set(year, cached);
    return cached;
  }

  console.log(`  Discovering TEOS ZIP archives for ${year}...`);
  const zips = [];

  // Pattern 1 (2021+): {YEAR}_TEOS_XML_{MM}{PART}.zip — parts are
  // sequential letters (01A, 01B, ...) so stop at the first miss
  for (let month = 1; month <= 12; month++) {
    const mm = String(month).padStart(2, "0");
    for (let p = 0; p < 26; p++) {
      const part = String.fromCharCode(65 + p); // A, B, C, ...
      const url = `${IRS_TEOS_INDEX_BASE}/${year}/${year}_TEOS_XML_${mm}${part}.zip`;
      const probe = await probeZip(url);
      if (!probe.exists) break;
      zips.push({ url, size: probe.size });
      await sleep(200); // polite pacing
    }
  }

  // Pattern 2 (older years): download990xml_{YEAR}_{N}.zip
  if (zips.length === 0) {
    for (let n = 1; n <= 12; n++) {
      const url = `${IRS_TEOS_INDEX_BASE}/${year}/download990xml_${year}_${n}.zip`;
      const probe = await probeZip(url);
      if (!probe.exists) break;
      zips.push({ url, size: probe.size });
      await sleep(200);
    }
  }

  console.log(`    Found ${zips.length} ZIP archives for ${year}`);
  writeJSONCache(cacheName, zips);
  zipListCache.set(year, zips);
  return zips;
}

// Get a read handle for a ZIP — remote (Range requests) or local
// (previously downloaded full archive in the cache dir)
async function getZipHandle(zip) {
  if (zipHandleCache.has(zip.url)) return zipHandleCache.get(zip.url);

  const localName = path.basename(new URL(zip.url).pathname);
  const localPath = path.join(CACHE_DIR, localName);
  if (fs.existsSync(localPath)) {
    const handle = { url: zip.url, size: fs.statSync(localPath).size, localPath };
    zipHandleCache.set(zip.url, handle);
    return handle;
  }

  // Verify the server honors Range requests
  const r = await fetch(zip.url, { headers: { ...UA_HEADERS, Range: "bytes=0-0" } });
  if (r.status === 206) {
    if (r.body && r.body.cancel) await r.body.cancel().catch(() => {});
    const m = /\/(\d+)\s*$/.exec(r.headers.get("content-range") || "");
    const size = m ? Number(m[1]) : zip.size;
    if (!size) throw new Error(`Cannot determine size of ${zip.url}`);
    const handle = { url: zip.url, size, localPath: null };
    zipHandleCache.set(zip.url, handle);
    return handle;
  }
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${zip.url}`);

  // Range not supported — download the full archive once, STREAMING to
  // disk. Never buffer a whole archive in memory (some exceed 1GB and
  // Buffer.from(arrayBuffer) aborts the process).
  console.log(`    Server ignored Range request — downloading full archive ${localName} to disk (can be hundreds of MB)...`);
  ensureCacheDir();
  const { Readable } = require("stream");
  const { pipeline } = require("stream/promises");
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(localPath));
  const handle = { url: zip.url, size: fs.statSync(localPath).size, localPath };
  zipHandleCache.set(zip.url, handle);
  return handle;
}

// Read a byte range from a ZIP, remote or local
async function zipReadRange(handle, start, length) {
  const end = Math.min(start + length, handle.size) - 1;
  if (end < start) return Buffer.alloc(0);

  if (handle.localPath) {
    const fd = fs.openSync(handle.localPath, "r");
    try {
      const buf = Buffer.alloc(end - start + 1);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf;
    } finally {
      fs.closeSync(fd);
    }
  }

  const r = await fetch(handle.url, {
    headers: { ...UA_HEADERS, Range: `bytes=${start}-${end}` },
  });
  if (r.status !== 206 && !r.ok) {
    throw new Error(`HTTP ${r.status} reading bytes ${start}-${end} of ${handle.url}`);
  }
  return Buffer.from(await r.arrayBuffer());
}

// Parse a ZIP's central directory into Map(filename → entry) without
// downloading the archive body. Handles ZIP64 (>65,535 entries / >4GB).
async function getZipDirectory(zip) {
  const cached = zipDirCacheGet(zip.url);
  if (cached) return cached;

  const manifestName = `manifest_${path.basename(new URL(zip.url).pathname)}.json`;
  const cachedManifest = readJSONCache(manifestName);
  if (cachedManifest) {
    const map = new Map(
      Object.entries(cachedManifest).map(([k, v]) => [k, { offset: v[0], compSize: v[1], method: v[2] }])
    );
    zipDirCacheSet(zip.url, map);
    return map;
  }

  const handle = await getZipHandle(zip);
  console.log(`    Reading central directory of ${path.basename(handle.url)}...`);

  // 1. End Of Central Directory record sits in the last 65,557 bytes
  const tailLen = Math.min(handle.size, 22 + 65535 + 128);
  const tail = await zipReadRange(handle, handle.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("EOCD record not found — corrupt or not a ZIP");

  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);

  // ZIP64 — values overflow the 16/32-bit EOCD fields
  if (
    cdOffset === 0xffffffff ||
    cdSize === 0xffffffff ||
    tail.readUInt16LE(eocd + 10) === 0xffff
  ) {
    const locPos = eocd - 20;
    if (locPos < 0 || tail.readUInt32LE(locPos) !== 0x07064b50) {
      throw new Error("ZIP64 EOCD locator not found");
    }
    const z64Offset = Number(tail.readBigUInt64LE(locPos + 8));
    const z64 = await zipReadRange(handle, z64Offset, 56);
    if (z64.readUInt32LE(0) !== 0x06064b50) throw new Error("ZIP64 EOCD record not found");
    cdSize = Number(z64.readBigUInt64LE(40));
    cdOffset = Number(z64.readBigUInt64LE(48));
  }

  // 2. Fetch and parse the central directory entries
  const cd = await zipReadRange(handle, cdOffset, cdSize);
  const map = new Map();
  let i = 0;
  while (i + 46 <= cd.length && cd.readUInt32LE(i) === 0x02014b50) {
    const method = cd.readUInt16LE(i + 10);
    let compSize = cd.readUInt32LE(i + 20);
    const uncompSize = cd.readUInt32LE(i + 24);
    const nameLen = cd.readUInt16LE(i + 28);
    const extraLen = cd.readUInt16LE(i + 30);
    const commentLen = cd.readUInt16LE(i + 32);
    let offset = cd.readUInt32LE(i + 42);
    const name = cd.toString("utf8", i + 46, i + 46 + nameLen);

    // ZIP64 extended information in the extra field
    if (compSize === 0xffffffff || offset === 0xffffffff || uncompSize === 0xffffffff) {
      let e = i + 46 + nameLen;
      const extraEnd = e + extraLen;
      while (e + 4 <= extraEnd) {
        const id = cd.readUInt16LE(e);
        const len = cd.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let f = e + 4;
          if (uncompSize === 0xffffffff) f += 8; // skip uncompressed size
          if (compSize === 0xffffffff) { compSize = Number(cd.readBigUInt64LE(f)); f += 8; }
          if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(f));
          break;
        }
        e += 4 + len;
      }
    }

    // Index by basename — some archives nest files inside a folder
    if (!name.endsWith("/")) {
      map.set(name.split("/").pop(), { offset, compSize, method });
    }
    i += 46 + nameLen + extraLen + commentLen;
  }

  console.log(`      ${map.size.toLocaleString()} files in archive`);

  // Persist the manifest so re-runs skip the central-directory fetch
  const obj = {};
  for (const [k, v] of map) obj[k] = [v.offset, v.compSize, v.method];
  writeJSONCache(manifestName, obj);

  zipDirCacheSet(zip.url, map);
  return map;
}

// Extract one entry from a ZIP by fetching only its byte range
async function extractZipEntry(zip, entry) {
  const handle = await getZipHandle(zip);

  // Local file header = 30 fixed bytes + filename + extra field. Fetch
  // the header plus compressed data in one request; 256 bytes of slack
  // covers the variable-length name/extra fields.
  const slack = 256;
  const buf = await zipReadRange(handle, entry.offset, 30 + slack + entry.compSize);
  if (buf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error("Local file header not found at expected offset");
  }
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const dataStart = 30 + nameLen + extraLen;

  let compData;
  if (dataStart + entry.compSize <= buf.length) {
    compData = buf.subarray(dataStart, dataStart + entry.compSize);
  } else {
    // Name/extra exceeded the slack — fetch the exact data range
    compData = await zipReadRange(handle, entry.offset + dataStart, entry.compSize);
  }

  if (entry.method === 8) return zlib.inflateRawSync(compData).toString("utf8");
  if (entry.method === 0) return compData.toString("utf8");
  if (entry.method === 9) {
    // Deflate64. Node has no native Deflate64 decoder, but Deflate64
    // is a superset of deflate and entries that don't use the larger
    // window decode fine with inflateRaw — try it before giving up.
    try {
      return zlib.inflateRawSync(compData).toString("utf8");
    } catch (err) {
      throw new Error(`Deflate64 (method 9) entry could not be decoded with inflateRaw: ${err.message}`);
    }
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method}`);
}

// Fetch a 990 XML e-file by extracting it from the TEOS ZIP archives.
// indexYear = the index_{YEAR}.csv the filing was listed in (its XML
// lives in that year's ZIPs; occasionally the following year's).
// Returns { xml, zipName } or null. zipName is the basename of the
// TEOS ZIP archive the XML came from — stored on relationships as a
// primary-source pointer (metadata.teos_zip).
async function fetchIRS990XML(objectId, indexYear, returnId = null) {
  const candidates = [`${objectId}_public.xml`];
  if (returnId && returnId !== objectId) candidates.push(`${returnId}_public.xml`);

  // Fall back to the OBJECT_ID's leading year digits if no index year
  const derivedYear = parseInt(String(objectId).slice(0, 4), 10);
  const baseYear = indexYear || (derivedYear >= 2010 ? derivedYear : null);
  const currentYear = new Date().getFullYear();
  const years = [baseYear, baseYear + 1].filter(y => y && y >= 2019 && y <= currentYear);

  try {
    for (const year of years) {
      const zips = await discoverZipsForYear(year);
      for (const zip of zips) {
        let dir;
        try {
          dir = await getZipDirectory(zip);
        } catch (err) {
          console.warn(`    Could not read ZIP directory ${path.basename(zip.url)}: ${err.message}`);
          continue;
        }
        for (const filename of candidates) {
          const entry = dir.get(filename);
          if (entry) {
            const zipName = path.basename(new URL(zip.url).pathname);
            console.log(`    Found ${filename} in ${zipName}`);
            const xml = await extractZipEntry(zip, entry);
            return { xml, zipName };
          }
        }
      }
    }
    return null; // not in any archive — not e-filed or not yet published
  } catch (err) {
    console.warn(`  IRS XML fetch failed for ${objectId}: ${err.message}`);
    xmlFetchErrors++;
    return null;
  }
}

// ── Schedule I grant extraction ─────────────────────────────────────

// IRS 990 XML schema changed across versions. Schedule I grants can
// appear under several different element names depending on the filing
// year and form version. This function handles all known variants.

function extractScheduleIGrants(xmlObj) {
  const grants = [];

  // Navigate to the return data — structure is:
  // <Return> → <ReturnData> → <IRS990ScheduleI> → grant records
  const returnData = xmlObj?.Return?.ReturnData;
  if (!returnData) return grants;

  const schedI = returnData.IRS990ScheduleI;
  if (!schedI) return grants;

  // Variant 1: RecipientTable (most common in recent filings)
  const recipientTable = schedI.RecipientTable || [];
  for (const rec of recipientTable) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 2: GrantsOtherAsstToOrgsInUSGrp (newer XML schema)
  const grantsInUS = schedI.GrantsOtherAsstToOrgsInUSGrp || [];
  for (const rec of grantsInUS) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 3: GrantOrContributionPdDurYrGrp (990-PF variant)
  const grantContrib = schedI.GrantOrContributionPdDurYrGrp || [];
  for (const rec of grantContrib) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 4: Older schema — GrantsToOrganizationsTable
  const grantsToOrgs = schedI.GrantsToOrganizationsTable || [];
  for (const rec of grantsToOrgs) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Also check 990-PF Part XV (grants paid)
  // In 990-PF XML, grants are nested under SupplementaryInformationGrp,
  // NOT directly under IRS990PF. The correct path is:
  //   IRS990PF.SupplementaryInformationGrp.GrantOrContributionPdDurYrGrp
  const schedIPF = returnData.IRS990PF;
  if (schedIPF) {
    // Correct path: SupplementaryInformationGrp → GrantOrContributionPdDurYrGrp
    const suppInfo = schedIPF.SupplementaryInformationGrp;
    if (suppInfo) {
      const pfGrants = suppInfo.GrantOrContributionPdDurYrGrp || [];
      for (const rec of Array.isArray(pfGrants) ? pfGrants : [pfGrants]) {
        if (!rec) continue;
        const grant = parseGrantRecord(rec);
        if (grant) grants.push(grant);
      }
    }

    // Also check the older/alternative direct path as fallback
    if (schedIPF.GrantOrContributionPdDurYrGrp) {
      const pfGrantsDirect = schedIPF.GrantOrContributionPdDurYrGrp;
      for (const rec of Array.isArray(pfGrantsDirect) ? pfGrantsDirect : [pfGrantsDirect]) {
        if (!rec) continue;
        const grant = parseGrantRecord(rec);
        if (grant) grants.push(grant);
      }
    }

    // Variant: GrntAsstBnftIntrstdPrsnGrp (grants to interested persons)
    if (suppInfo && suppInfo.GrntAsstBnftIntrstdPrsnGrp) {
      const ipGrants = suppInfo.GrntAsstBnftIntrstdPrsnGrp;
      for (const rec of Array.isArray(ipGrants) ? ipGrants : [ipGrants]) {
        if (!rec) continue;
        const grant = parseGrantRecord(rec);
        if (grant) grants.push(grant);
      }
    }
  }

  return grants;
}

function parseGrantRecord(rec) {
  if (!rec) return null;

  // Extract grantee name — multiple possible element names
  let name =
    rec.RecipientBusinessName?.BusinessNameLine1Txt ||
    rec.RecipientBusinessName?.BusinessNameLine1 ||
    rec.RecipientPersonNm ||
    rec.RecipientNameBusiness?.BusinessNameLine1Txt ||
    rec.RecipientNameBusiness?.BusinessNameLine1 ||
    // Older schema
    rec.BusinessName?.BusinessNameLine1Txt ||
    rec.BusinessName?.BusinessNameLine1 ||
    rec.Name?.BusinessNameLine1Txt ||
    rec.Name?.BusinessNameLine1 ||
    null;

  // Some older schemas put the name directly as text
  if (!name && typeof rec.RecipientBusinessName === "string") {
    name = rec.RecipientBusinessName;
  }

  if (!name) return null;

  // Clean the name
  name = String(name).trim();
  if (name.length < 2) return null;

  // Extract EIN
  let ein =
    rec.RecipientEIN ||
    rec.EINOfRecipient ||
    rec.EIN ||
    null;
  if (ein) ein = String(ein).replace(/[^0-9]/g, "");

  // Extract amount — cash grants and non-cash assistance
  const cashAmount = Number(
    rec.CashGrantAmt ||
    rec.Amt ||
    rec.AmountOfCashGrant ||
    rec.CashAmount ||
    rec.Amount ||
    0
  );
  const nonCashAmount = Number(
    rec.NonCashAssistanceAmt ||
    rec.AmountOfNonCashAssistance ||
    rec.NonCashAmount ||
    0
  );
  const totalAmount = cashAmount + nonCashAmount;

  if (totalAmount <= 0) return null;

  // Extract purpose
  const purpose =
    rec.PurposeOfGrantTxt ||
    rec.PurposeOfGrant ||
    rec.DescriptionOfAmountTxt ||
    rec.Description ||
    null;

  // Extract IRC section
  const ircSection =
    rec.IRCSectionDesc ||
    rec.IRCSection ||
    rec.RecipientFoundationStatusTxt ||
    null;

  // Extract address (state)
  const state =
    rec.USAddress?.StateAbbreviationCd ||
    rec.RecipientUSAddress?.StateAbbreviationCd ||
    rec.AddressUS?.State ||
    null;

  return {
    name,
    ein,
    amount: totalAmount,
    cashAmount,
    nonCashAmount,
    purpose: purpose ? String(purpose).trim() : null,
    ircSection: ircSection ? String(ircSection).trim() : null,
    state: state ? String(state).trim() : null,
  };
}

// Extract the tax year from the XML return header
function extractTaxYear(xmlObj) {
  const header = xmlObj?.Return?.ReturnHeader;
  if (!header) return null;
  return (
    header.TaxYr ||
    header.TaxYear ||
    header.TaxPeriodEndDt?.slice(0, 4) ||
    null
  );
}

// Extract the filer name and EIN from the return header
function extractFilerInfo(xmlObj) {
  const header = xmlObj?.Return?.ReturnHeader;
  if (!header) return { name: null, ein: null };
  const filer = header.Filer || {};
  return {
    name: filer.BusinessName?.BusinessNameLine1Txt ||
          filer.BusinessName?.BusinessNameLine1 ||
          filer.Name?.BusinessNameLine1Txt ||
          null,
    ein: filer.EIN || null,
  };
}

// ── Entity matching & staging helpers ──────────────────────────────

// A Schedule I edge whose grantor and grantee resolve to one entity row is
// a loader artefact, never a grant (migration 277, section 12).
let totalSelfGrantsSkipped = 0;
function isSelfGrant(grantorId, granteeId) {
  return Boolean(grantorId) && Boolean(granteeId) && String(grantorId) === String(granteeId);
}

// Find an existing entity by EIN (external_ids->>ein or metadata->>ein).
// Returns the entity id or null. Never creates anything.
//
// CRASH/RESUME FIX: a transient blip here (the Jun 21 "fetch failed" DNS
// hiccup) must NOT be swallowed as "no match" — that would let the caller
// create a DUPLICATE entity for an org we already track. Re-throw a
// transient-flagged error so the entity-level retry loop in main() can
// recover; only a genuine, non-transient error returns null.
async function findEntityIdByEIN(ein) {
  const einClean = String(ein).replace(/[^0-9]/g, "");
  if (!einClean) return null;
  const { data, error } = await supabase
    .from("entities")
    .select("id")
    .or(`external_ids->>ein.eq.${einClean},metadata->>ein.eq.${einClean}`)
    .limit(1);
  if (error) {
    if (isTransientError(error)) {
      const e = new Error(`Transient EIN lookup failure for ${einClean}: ${error.message || error}`);
      e.cause = error;
      e.transient = true;
      throw e;
    }
    console.warn(`    EIN lookup failed for ${einClean}: ${error.message}`);
    return null;
  }
  return data && data.length > 0 ? data[0].id : null;
}

// Insert a row into schedule_i_staging (unmatched counterparties that
// need human review before entity creation). For Schedule B
// contributor rows the contributor name is stored in grantee_name (the
// generic "counterparty" column) with status 'pending_contributor'.
// Idempotent: skips if an identical pending row already exists.
let totalStaged = 0;
async function stageScheduleIRow(row) {
  if (DRY_RUN) {
    console.log(`      [dry-run] would stage: ${row.grantee_name} (${row.status})`);
    return;
  }
  let q = supabase
    .from("schedule_i_staging")
    .select("id")
    .eq("grantee_name", row.grantee_name)
    .eq("status", row.status)
    .limit(1);
  if (row.grantor_entity_id) q = q.eq("grantor_entity_id", row.grantor_entity_id);
  if (row.amount != null) q = q.eq("amount", row.amount);
  if (row.tax_year) q = q.eq("tax_year", row.tax_year);
  const { data: existing, error: selErr } = await q;
  if (!selErr && existing && existing.length > 0) return; // already staged
  const { error } = await supabase.from("schedule_i_staging").insert(row);
  if (error) {
    // A transient blip while staging must bubble up so the entity-level
    // retry can recover; only a genuine error is logged-and-skipped.
    if (isTransientError(error)) {
      const e = new Error(`Transient staging insert failure: ${error.message || error}`);
      e.cause = error;
      e.transient = true;
      throw e;
    }
    console.warn(`      Staging insert failed: ${error.message}`);
  } else {
    totalStaged++;
  }
}

// Insert a relationship if no identical one exists (same source,
// target, type, and description). Returns true if inserted.
async function insertRelationshipIfNew(row) {
  const { data: existing, error: selErr } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", row.source_entity_id)
    .eq("target_entity_id", row.target_entity_id)
    .eq("relationship_type", row.relationship_type)
    .eq("description", row.description)
    .limit(1);
  if (selErr && isTransientError(selErr)) {
    const e = new Error(`Transient relationship lookup failure: ${selErr.message || selErr}`);
    e.cause = selErr;
    e.transient = true;
    throw e;
  }
  if (existing && existing.length > 0) return false;
  const { error } = await supabase.from("relationships").insert(row);
  if (error) {
    if (isTransientError(error)) {
      const e = new Error(`Transient relationship insert failure: ${error.message || error}`);
      e.cause = error;
      e.transient = true;
      throw e;
    }
    console.warn(`      Relationship insert error: ${error.message}`);
    return false;
  }
  return true;
}

// ── Schedule B (990-PF ONLY) — disclosed contributors ──────────────
//
// Private foundation (990-PF) Schedule B is PUBLIC BY LAW, so parsing
// disclosed contributor names is legitimate primary-source data.
// Public charity / 501(c)(4) Schedule B names are redacted in the
// public file — we never parse Schedule B for non-PF returns, and if
// every name is missing/redacted we skip silently.

const SCHEDULE_B_SKIP_NAMES = new Set(["RESTRICTED", "N/A", "NA", "ANONYMOUS", "NONE", "REDACTED", "WITHHELD"]);

function extractScheduleBContributors(xmlObj) {
  const returnData = xmlObj?.Return?.ReturnData;
  if (!returnData) return [];

  // 990-PF only — check ReturnTypeCd or presence of IRS990PF
  const returnType = String(xmlObj?.Return?.ReturnHeader?.ReturnTypeCd || "").toUpperCase();
  const isPF = returnType === "990PF" || !!returnData.IRS990PF;
  if (!isPF) return [];

  const schedB = returnData.IRS990ScheduleB;
  if (!schedB) return [];

  const groups = [
    ...(schedB.ContributorInformationGrp || []),
    ...(schedB.ContributorInfoGrp || []),
  ];

  const contributors = [];
  for (const rec of groups) {
    if (!rec) continue;
    let name =
      rec.ContributorBusinessName?.BusinessNameLine1Txt ||
      rec.ContributorBusinessName?.BusinessNameLine1 ||
      rec.ContributorPersonNm ||
      null;
    if (!name) continue;
    name = String(name).trim();
    if (name.length < 2) continue;
    if (SCHEDULE_B_SKIP_NAMES.has(name.toUpperCase().replace(/[^A-Z/]/g, ""))) continue;

    // Amount — known variants, plus any Aggregate* amount field
    let amount = Number(rec.TotalContributionsAmt || rec.ContributionAmt || 0);
    if (!amount) {
      for (const key of Object.keys(rec)) {
        if (key.startsWith("Aggregate") && Number(rec[key])) {
          amount = Number(rec[key]);
          break;
        }
      }
    }
    if (!amount || amount < 5000) continue; // disclosed contributors of $5,000+

    contributors.push({ name, amount });
  }
  return contributors;
}

let totalScheduleBRels = 0;
async function processScheduleB(xmlObj, ctx) {
  const contributors = extractScheduleBContributors(xmlObj);
  if (contributors.length === 0) return; // non-PF, redacted, or empty — skip silently

  const { entity, einClean, taxYear, objectId, teosZip } = ctx;
  console.log(`    Schedule B (990-PF): ${contributors.length} disclosed contributors of $5,000+`);

  for (const c of contributors) {
    console.log(`      Contributor: ${fmt(c.amount)} ← ${c.name}`);
    if (DRY_RUN) continue;

    // Grantee guard in reverse: only link contributors that match an
    // EXISTING entity by exact lower(name); otherwise stage for review.
    // ilike with all wildcard characters escaped = exact
    // case-insensitive equality.
    const escaped = c.name.replace(/[\\%_]/g, (m) => `\\${m}`);
    const { data: matches, error: matchErr } = await supabase
      .from("entities")
      .select("id")
      .ilike("name", escaped)
      .limit(1);
    if (matchErr && isTransientError(matchErr)) {
      const e = new Error(`Transient contributor lookup failure: ${matchErr.message || matchErr}`);
      e.cause = matchErr;
      e.transient = true;
      throw e;
    }
    const contributorId = matches && matches.length > 0 ? matches[0].id : null;

    if (!contributorId) {
      await stageScheduleIRow({
        grantor_entity_id: entity.id,
        grantor_ein: einClean,
        grantee_name: c.name,
        grantee_ein: null,
        amount: c.amount,
        cash_amount: null,
        non_cash_amount: null,
        purpose: "SCHEDULE_B_CONTRIBUTOR",
        irc_section: null,
        state: null,
        tax_year: taxYear,
        irs_object_id: objectId,
        status: "pending_contributor",
      });
      continue;
    }

    const inserted = await insertRelationshipIfNew({
      source_entity_id: contributorId,
      target_entity_id: entity.id,
      relationship_type: "donated_to",
      description: `IRS 990-PF Schedule B contribution of ${fmt(c.amount)} (tax year ${taxYear || "unknown"})`,
      source_url: `https://projects.propublica.org/nonprofits/organizations/${einClean}`,
      date: taxYear ? `${taxYear}-12-31` : null,
      metadata: {
        source_type: "irs_990pf_schedule_b",
        tax_year: taxYear,
        amount: c.amount,
        irs_object_id: objectId,
        teos_zip: teosZip,
      },
    });
    if (inserted) totalScheduleBRels++;
  }
}

// ── Schedule R — related organizations ──────────────────────────────

function extractScheduleRRelatedOrgs(xmlObj) {
  const schedR = xmlObj?.Return?.ReturnData?.IRS990ScheduleR;
  if (!schedR) return [];

  const groups = [
    ...(schedR.IdRelatedTaxExemptOrgGrp || []),
    ...(schedR.IdRelatedOrgTxblPartnershipGrp || []),
    ...(schedR.IdRelatedOrgTxblCorpTrGrp || []),
  ];

  const orgs = [];
  for (const rec of groups) {
    if (!rec) continue;
    let name =
      rec.BusinessName?.BusinessNameLine1Txt ||
      rec.BusinessName?.BusinessNameLine1 ||
      rec.RelatedOrganizationName?.BusinessNameLine1Txt ||
      rec.RelatedOrganizationName?.BusinessNameLine1 ||
      // Some schema versions reuse DisregardedEntityName for related
      // org names (seen in 2024 990 filings)
      rec.DisregardedEntityName?.BusinessNameLine1Txt ||
      rec.DisregardedEntityName?.BusinessNameLine1 ||
      null;
    if (!name) continue;
    name = String(name).trim();
    if (name.length < 2) continue;
    let ein = rec.EIN || null;
    if (ein) ein = String(ein).replace(/[^0-9]/g, "");
    orgs.push({ name, ein });
  }
  return orgs;
}

let totalScheduleRRels = 0;
async function processScheduleR(xmlObj, ctx) {
  const related = extractScheduleRRelatedOrgs(xmlObj);
  if (related.length === 0) return;

  const { entity, einClean, taxYear, objectId, teosZip } = ctx;
  console.log(`    Schedule R: ${related.length} related organizations`);

  for (const r of related) {
    console.log(`      Related org: ${r.name}${r.ein ? ` (EIN ${r.ein})` : ""}`);
    if (DRY_RUN) continue;

    const relatedId = r.ein ? await findEntityIdByEIN(r.ein) : null;

    if (!relatedId) {
      await stageScheduleIRow({
        grantor_entity_id: entity.id,
        grantor_ein: einClean,
        grantee_name: r.name,
        grantee_ein: r.ein || null,
        amount: null,
        cash_amount: null,
        non_cash_amount: null,
        purpose: "SCHEDULE_R_RELATED_ORG",
        irc_section: null,
        state: null,
        tax_year: taxYear,
        irs_object_id: objectId,
        status: "pending_related_org",
      });
      continue;
    }

    const inserted = await insertRelationshipIfNew({
      source_entity_id: entity.id,
      target_entity_id: relatedId,
      relationship_type: "affiliated_with",
      description: `IRS 990 Schedule R related organization (tax year ${taxYear || "unknown"})`,
      source_url: `https://projects.propublica.org/nonprofits/organizations/${einClean}`,
      date: taxYear ? `${taxYear}-12-31` : null,
      metadata: {
        source_type: "irs_990_schedule_r",
        tax_year: taxYear,
        related_ein: r.ein,
        irs_object_id: objectId,
        teos_zip: teosZip,
      },
    });
    if (inserted) totalScheduleRRels++;
  }
}

// ── Main processing ─────────────────────────────────────────────────

async function processEntity(entity, hopDepth) {
  const meta = entity.metadata || {};
  const ein = meta.ein || (entity.external_ids || {}).ein;

  if (!ein) {
    console.log("  No EIN — skipping");
    return [];
  }

  const einClean = String(ein).replace(/[^0-9]/g, "");
  if (processedEINs.has(einClean)) {
    console.log("  Already processed this EIN — skipping (cycle prevention)");
    return [];
  }
  processedEINs.add(einClean);

  // Check if already ingested (unless --force)
  if (meta.schedule_i_ingested && !FORCE) {
    console.log("  Schedule I already ingested — skipping (use --force to re-process)");
    return [];
  }

  // 1. Look up filing object_ids from IRS TEOS index
  //    (ProPublica API v2 no longer provides object_ids)
  console.log(`  Looking up IRS filings for EIN ${einClean}...`);
  const irsFilings = await findObjectIdsForEIN(einClean);

  if (irsFilings.length === 0) {
    // Fall back to ProPublica for org info and try to find object_id
    console.log("  No filings found in IRS TEOS index — trying ProPublica...");
    const orgData = await fetchOrgData(einClean);
    if (!orgData) {
      console.log("  Not found on ProPublica either");
      return [];
    }
    // ProPublica v2 does not provide object_ids, so we log and move on
    console.log(`  ProPublica has ${orgData.filings_with_data.length} filings but no object_ids available`);
    return [];
  }

  console.log(`  Found ${irsFilings.length} IRS filings across index years`);

  // Per-filer minimum grant: DAF sponsors (conduit_category 'daf' or
  // conduit_candidate 'true') get a higher floor — their Schedule I is
  // dominated by ordinary charitable grants.
  const isDAFFiler =
    meta.conduit_category === "daf" ||
    meta.conduit_candidate === "true" ||
    meta.conduit_candidate === true;
  const effectiveMinGrant = isDAFFiler ? Math.max(MIN_GRANT, DAF_MIN_GRANT) : MIN_GRANT;
  if (isDAFFiler) {
    console.log(`  DAF-type filer — effective minimum grant raised to ${fmt(effectiveMinGrant)}`);
  }

  // 2. Try recent filings (most recent first) until we find one with Schedule I
  let allGrants = [];
  let successfulTaxYear = null;
  let successfulObjectId = null;
  let successfulTeosZip = null;
  let successfulFilerEin = null;
  let auxSchedulesParsed = false; // Schedule B / R run once per entity

  // Check up to 5 most recent filings (they're sorted most-recent-first)
  const filingsToCheck = irsFilings.slice(0, 5);
  for (const filing of filingsToCheck) {
    const objectId = filing.object_id;
    const returnId = filing.return_id;
    if (!objectId) continue;

    // Extract the XML from the IRS TEOS ZIP archives (no individual
    // file URLs exist anymore — see fetchIRS990XML). Tries both
    // OBJECT_ID and RETURN_ID filenames inside the archives.
    console.log(`  Fetching IRS XML for period ${filing.tax_period || "?"} (OBJECT_ID=${objectId}, RETURN_ID=${returnId || "n/a"})...`);
    let xmlText = null;
    let teosZip = null;
    const fetched = await fetchIRS990XML(objectId, filing.index_year, returnId);
    if (fetched) {
      xmlText = fetched.xml;
      teosZip = fetched.zipName;
    }

    // Try a direct URL if the index CSV provided one
    if (!xmlText && filing.url) {
      console.log(`    Not found in ZIP archives, trying index URL: ${filing.url}`);
      try {
        const r = await fetch(filing.url, { headers: UA_HEADERS });
        if (r.ok) xmlText = await r.text();
      } catch (e) {
        // Ignore
      }
    }

    if (!xmlText) {
      console.log("    XML not available (not e-filed or 404)");
      continue;
    }

    // 3. Parse the XML
    let xmlObj;
    try {
      xmlObj = xmlParser.parse(xmlText);
    } catch (err) {
      console.warn(`    XML parse error: ${err.message}`);
      continue;
    }

    // 4. Extract Schedule I grants
    const grants = extractScheduleIGrants(xmlObj);
    const taxYear = extractTaxYear(xmlObj) || filing.tax_period?.slice(0, 4);

    // Opt-in parsers run once, on the most recent filing that parses,
    // whether or not it carries Schedule I grants.
    if ((SCHEDULE_B || SCHEDULE_R) && !auxSchedulesParsed) {
      auxSchedulesParsed = true;
      const ctx = { entity, einClean, taxYear, objectId, teosZip };
      if (SCHEDULE_B) await processScheduleB(xmlObj, ctx);
      if (SCHEDULE_R) await processScheduleR(xmlObj, ctx);
    }

    if (grants.length === 0) {
      console.log(`    No Schedule I grants found in tax year ${taxYear || "?"}`);
      continue;
    }

    // Filter by the per-filer minimum amount
    const significantGrants = grants.filter(g => g.amount >= effectiveMinGrant);
    console.log(`    Found ${grants.length} grants (${significantGrants.length} >= ${fmt(effectiveMinGrant)})`);

    allGrants = significantGrants;
    successfulTaxYear = taxYear;
    successfulObjectId = objectId;
    successfulTeosZip = teosZip;
    successfulFilerEin = extractFilerInfo(xmlObj).ein;
    break; // Use the first filing that has Schedule I data
  }

  if (allGrants.length === 0) {
    console.log("  No significant Schedule I grants found in recent filings");
    // Still mark as processed so we don't re-check
    if (!DRY_RUN) {
      await supabase.from("entities").update({
        metadata: { ...meta, schedule_i_ingested: true, schedule_i_date: new Date().toISOString().slice(0, 10), schedule_i_grants: 0 },
      }).eq("id", entity.id);
    }
    return [];
  }

  // ── Grantor and grantee keys (migration 277, section 12, audit of
  // 2026-10-22) ─────────────────────────────────────────────────────
  // Eleven university foundations' Schedule I grants were loaded with the
  // university as both grantor and grantee: the university row carried the
  // foundation's filer EIN, and the grantee insert for "University of X"
  // collided on the university's name, so upsertEntity's name fallback
  // handed back the filer's own row. The grantor is now the row keyed by
  // the filer EIN on the return header, the grantee is keyed by the
  // grantee EIN on the Schedule I line, and an edge whose two ends resolve
  // to the same row is skipped and logged rather than written.
  const filerEin = successfulFilerEin ? String(successfulFilerEin).replace(/[^0-9]/g, "") : einClean;
  let grantorId = entity.id;
  if (filerEin !== einClean) {
    console.warn(`    Filer EIN on the return (${filerEin}) differs from this entity's EIN (${einClean}); keying the grantor by the filer EIN`);
    grantorId = (await findEntityIdByEIN(filerEin)) || entity.id;
  }

  // 5. Process each grant
  const granteeEINs = []; // EINs to follow for chain tracing

  for (const grant of allGrants) {
    totalGrants++;
    console.log(`    Grant: ${fmt(grant.amount)} → ${grant.name}${grant.ein ? ` (EIN ${grant.ein})` : ""}`);

    // ── Grantee guard ───────────────────────────────────────────────
    // 1. If the grantee EIN matches an entity we ALREADY track, link
    //    to it — never create a duplicate.
    // 2. If not found and the filer is a DAF sponsor, do NOT create an
    //    entity (DAF grants are overwhelmingly ordinary charity);
    //    stage the grant for review instead.
    // 3. For ideological (non-DAF) filers, keep creating grantees —
    //    those grants are the investigative targets — but a grantee
    //    with NO EIN at all is additionally staged for review since a
    //    name-only identity is weak.
    let granteeId = null;
    if (grant.ein) {
      granteeId = await findEntityIdByEIN(grant.ein);
      if (granteeId) {
        console.log(`      Grantee EIN matches existing entity ${granteeId.slice(0, 8)}... — linking, not creating`);
      }
    }

    if (granteeId && isSelfGrant(grantorId, granteeId)) {
      console.warn(`      SKIPPED self-grant: grantee "${grant.name}" (EIN ${grant.ein}) resolves to the filer's own row ${grantorId} (filer EIN ${filerEin}); migration 277 section 12`);
      totalSelfGrantsSkipped++;
      continue;
    }

    if (DRY_RUN) continue;

    if (!granteeId && isDAFFiler) {
      await stageScheduleIRow({
        grantor_entity_id: grantorId,
        grantor_ein: filerEin,
        grantee_name: grant.name,
        grantee_ein: grant.ein || null,
        amount: grant.amount,
        cash_amount: grant.cashAmount,
        non_cash_amount: grant.nonCashAmount,
        purpose: grant.purpose,
        irc_section: grant.ircSection,
        state: grant.state,
        tax_year: successfulTaxYear,
        irs_object_id: successfulObjectId,
        status: "pending",
      });
      console.log("      DAF grant to untracked org — staged (no entity created)");
      continue;
    }

    if (!granteeId) {
      // Ideological filer — create/find the grantee entity
      const internalKey = grant.ein
        ? `irs990_ein_${grant.ein}`
        : `irs990_grantee_${grant.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;

      const granteeType = classifyGrantee(grant.name, grant.ircSection);
      granteeId = await upsertEntity({
        name: grant.name,
        type: granteeType,
        description: grant.purpose
          ? `${grant.ircSection || "Nonprofit"} organization. Received ${fmt(grant.amount)} grant in ${successfulTaxYear || "recent year"}. Purpose: ${grant.purpose}`
          : `${grant.ircSection || "Nonprofit"} organization. Received ${fmt(grant.amount)} grant in ${successfulTaxYear || "recent year"}.`,
        internal_key: internalKey,
        metadata: {
          ...(grant.ein ? { ein: grant.ein } : {}),
          ...(grant.ircSection ? { irc_section: grant.ircSection } : {}),
          ...(grant.state ? { state: grant.state } : {}),
        },
        external_ids: {
          ...(grant.ein ? { ein: grant.ein } : {}),
        },
      });

      // No EIN — also stage for review (name-only identity is weak)
      if (!grant.ein) {
        await stageScheduleIRow({
          grantor_entity_id: grantorId,
          grantor_ein: filerEin,
          grantee_name: grant.name,
          grantee_ein: null,
          amount: grant.amount,
          cash_amount: grant.cashAmount,
          non_cash_amount: grant.nonCashAmount,
          purpose: grant.purpose,
          irc_section: grant.ircSection,
          state: grant.state,
          tax_year: successfulTaxYear,
          irs_object_id: successfulObjectId,
          status: "pending",
        });
        console.log("      Grantee has no EIN — created entity AND staged for review");
      }
    }

    if (!granteeId) {
      console.warn(`    Could not create/find grantee entity for "${grant.name}"`);
      continue;
    }

    // The name-collision fallback in upsertEntity can hand back the filer's
    // own row (see the note above the grant loop): never write that edge.
    if (isSelfGrant(grantorId, granteeId)) {
      console.warn(`      SKIPPED self-grant: grantee "${grant.name}" (EIN ${grant.ein || "none"}) resolved to the filer's own row ${grantorId} (filer EIN ${filerEin}); migration 277 section 12`);
      totalSelfGrantsSkipped++;
      continue;
    }

    totalEntitiesCreated++;

    // Create the relationship: grantor gave_money_to grantee
    // Using gave_money_to because it's already in the CHECK constraint
    // and follows the natural direction of money flow.
    const sourceUrl = `https://projects.propublica.org/nonprofits/organizations/${einClean}`;
    const { data: existingRel, error: existingRelErr } = await supabase
      .from("relationships")
      .select("id")
      .eq("source_entity_id", grantorId)
      .eq("target_entity_id", granteeId)
      .eq("relationship_type", "gave_money_to")
      .limit(1);
    if (existingRelErr && isTransientError(existingRelErr)) {
      const e = new Error(`Transient relationship lookup failure: ${existingRelErr.message || existingRelErr}`);
      e.cause = existingRelErr;
      e.transient = true;
      throw e;
    }

    if (!existingRel || existingRel.length === 0) {
      const relRow = {
        source_entity_id: grantorId,
        target_entity_id: granteeId,
        relationship_type: "gave_money_to",
        description: `IRS 990 Schedule I grant of ${fmt(grant.amount)} (tax year ${successfulTaxYear || "unknown"})${grant.purpose ? `. Purpose: ${grant.purpose}` : ""}`,
        source_url: sourceUrl,
        date: successfulTaxYear ? `${successfulTaxYear}-12-31` : null,
        metadata: {
          source_type: "irs_990_schedule_i",
          tax_year: successfulTaxYear,
          amount: grant.amount,
          cash_amount: grant.cashAmount,
          non_cash_amount: grant.nonCashAmount,
          grantor_ein: filerEin,
          grantee_ein: grant.ein,
          grantee_irc_section: grant.ircSection,
          purpose: grant.purpose,
          // Primary-source pointers: the IRS e-file OBJECT_ID, the
          // TEOS ZIP archive the XML was extracted from, and the
          // ProPublica organization page for human verification.
          irs_object_id: successfulObjectId,
          teos_zip: successfulTeosZip,
          propublica_filing_url: `https://projects.propublica.org/nonprofits/organizations/${einClean}`,
        },
      };
      const { error: relErr } = await supabase
        .from("relationships")
        .insert(relRow);
      if (relErr) {
        // Transient blip → bubble up for entity-level retry; otherwise
        // log and continue as before.
        if (isTransientError(relErr)) {
          const e = new Error(`Transient relationship insert failure: ${relErr.message || relErr}`);
          e.cause = relErr;
          e.transient = true;
          throw e;
        }
        console.warn(`    Relationship insert error: ${relErr.message}`);
      } else {
        totalRelationships++;
      }
    } else {
      console.log("      Relationship already exists — skipping");
    }

    // Queue this grantee for chain tracing if it has an EIN
    if (grant.ein && hopDepth < MAX_HOPS) {
      granteeEINs.push({ ein: grant.ein, entityId: granteeId, name: grant.name });
    }
  }

  // Mark entity as Schedule I ingested
  if (!DRY_RUN) {
    await supabase.from("entities").update({
      metadata: {
        ...meta,
        schedule_i_ingested: true,
        schedule_i_date: new Date().toISOString().slice(0, 10),
        schedule_i_grants: allGrants.length,
        schedule_i_total: allGrants.reduce((s, g) => s + g.amount, 0),
        schedule_i_tax_year: successfulTaxYear,
      },
    }).eq("id", entity.id);

    // Source citation
    await upsertSource({
      title: `IRS Form 990 Schedule I: ${entity.name} (${successfulTaxYear || "recent"})`,
      url: `https://projects.propublica.org/nonprofits/organizations/${einClean}`,
      publication: "ProPublica Nonprofit Explorer / IRS Form 990 e-file",
      date: successfulTaxYear ? `${successfulTaxYear}-12-31` : null,
      type: "filing",
    });
  }

  return granteeEINs;
}

// Classify a grantee entity type based on name and IRC section
function classifyGrantee(name, ircSection) {
  const upper = (name || "").toUpperCase();
  // PAC patterns
  if (/\bPAC\b/.test(upper) && !/PAC(IFIC|HECO|KARD)/.test(upper)) return "pac";
  if (/POLITICAL ACTION/.test(upper)) return "pac";
  if (/VICTORY FUND/.test(upper)) return "pac";
  // No name heuristic for think tanks: "INSTITUTE" / "POLICY" matched 1,318
  // grantees that were sports institutes, convents, museums and NIST, all
  // rendered as think tanks. The curated seed (scripts/ingest/think-tanks.js)
  // sets that type by EIN.
  return "organization";
}

// ── Chain tracing ───────────────────────────────────────────────────

async function traceChain(grantees, hopDepth) {
  if (grantees.length === 0 || hopDepth >= MAX_HOPS) return;

  console.log(`\n${"  ".repeat(hopDepth)}── Chain hop ${hopDepth + 1} (${grantees.length} grantees to trace) ──`);

  for (const grantee of grantees) {
    if (processedEINs.has(grantee.ein)) {
      console.log(`${"  ".repeat(hopDepth + 1)}[${grantee.name}] Already processed — skipping`);
      continue;
    }

    console.log(`${"  ".repeat(hopDepth + 1)}[${grantee.name}] Tracing downstream grants (hop ${hopDepth + 1})...`);

    // Fetch the grantee entity from DB (it was just upserted)
    const { data: entity, error: fetchErr } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .eq("id", grantee.entityId)
      .maybeSingle();

    if (fetchErr && isTransientError(fetchErr)) {
      const e = new Error(`Transient grantee fetch failure for ${grantee.name}: ${fetchErr.message || fetchErr}`);
      e.cause = fetchErr;
      e.transient = true;
      throw e;
    }
    if (!entity) continue;

    const nextGrantees = await processEntity(entity, hopDepth + 1);
    await traceChain(nextGrantees, hopDepth + 1);
  }
}

// ── Entry point ─────────────────────────────────────────────────────

async function main() {
  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  ProPublica 990 Schedule I — Grant Chain Ingestion      ║");
  console.log("║  Phase 10-T2                                           ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log(`  Started: ${new Date().toISOString()}`);
  console.log(`  Entity scope: ${TYPE_FLAG}`);
  console.log(`  Max chain depth: ${MAX_HOPS} hops`);
  console.log(`  Min grant amount: ${fmt(MIN_GRANT)}`);
  if (DRY_RUN) console.log("  Mode: --dry-run (preview only)");
  if (FORCE) console.log("  Mode: --force (re-processing all)");
  if (SCHEDULE_B) console.log("  Opt-in: --schedule-b (parse 990-PF Schedule B contributors)");
  if (SCHEDULE_R) console.log("  Opt-in: --schedule-r (parse Schedule R related organizations)");
  if (SINGLE_EIN) console.log(`  Single EIN: ${SINGLE_EIN}`);
  if (LIMIT) console.log(`  Limit: ${LIMIT}`);
  console.log();

  let entities;

  if (SINGLE_EIN) {
    // Process a single EIN
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .or(`metadata->>ein.eq.${SINGLE_EIN},external_ids->>ein.eq.${SINGLE_EIN}`)
      .limit(1);
    if (error) throw error;
    entities = data || [];
    if (entities.length === 0) {
      console.log(`No entity found with EIN ${SINGLE_EIN}`);
      return;
    }
  } else if (TYPE_FLAG === "dark_money") {
    // Default: dark money FEC filers (Form 5/9), conduit foundations
    // seeded by seed-dark-money-conduits.js, and DAF conduit candidates
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .or("metadata->>dark_money_filer.eq.true,metadata->>dark_money_conduit.eq.true,metadata->>conduit_candidate.eq.true")
      .order("name");
    if (error) throw error;
    entities = (data || []).filter(e => {
      const m = e.metadata || {};
      return m.ein || (e.external_ids || {}).ein;
    });
  } else {
    // All entities with EINs
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .not("metadata->>ein", "is", null)
      .order("name");
    if (error) throw error;
    entities = data || [];
  }

  if (LIMIT) entities = entities.slice(0, LIMIT);

  console.log(`Found ${entities.length} entities to process\n`);

  // Resolve all selected entities' filings in one streaming pass per
  // index year instead of per-entity scans (grantee EINs discovered
  // during chain tracing fall back to single-EIN streamed scans).
  await prefetchEINFilings(
    entities.map(e => (e.metadata || {}).ein || (e.external_ids || {}).ein).filter(Boolean)
  );

  // CRASH/RESUME FIX: entities we gave up on after exhausting retries (or
  // after a genuine non-transient error). The whole run no longer dies on
  // one bad call — we record the casualty and keep going.
  const failedEntities = [];

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    console.log(`\n[${i + 1}/${entities.length}] ${entity.name} (${entity.type})`);

    const ein = (entity.metadata || {}).ein || (entity.external_ids || {}).ein;
    const einClean = ein ? String(ein).replace(/[^0-9]/g, "") : null;

    const MAX_ATTEMPTS = 4; // 1 initial try + up to 3 retries (backoff 2s/4s/8s)
    let attempt = 0;
    let done = false;

    while (attempt < MAX_ATTEMPTS && !done) {
      attempt++;

      // Snapshot the cycle-guard set BEFORE the attempt. A transient
      // failure can leave half this entity's chain marked "processed";
      // restoring the snapshot lets the retry re-walk the whole chain
      // from a clean slate. Grantees that already finished are skipped
      // cheaply on the retry via their DB schedule_i_ingested flag, so
      // only the failed subtree is actually redone — and every write is
      // idempotent, so re-running is safe.
      const processedSnapshot = new Set(processedEINs);

      try {
        const grantees = await processEntity(entity, 0);
        if (grantees.length > 0) {
          await traceChain(grantees, 1);
        }
        done = true;
      } catch (err) {
        // Roll the cycle guard back to before this attempt.
        processedEINs.clear();
        for (const e of processedSnapshot) processedEINs.add(e);

        const transient = isTransientError(err);
        if (transient && attempt < MAX_ATTEMPTS) {
          const backoffMs = 2000 * Math.pow(2, attempt - 1); // 2s, 4s, 8s
          console.warn(
            `  Transient failure on "${entity.name}" (attempt ${attempt}/${MAX_ATTEMPTS}): ${err.message}`
          );
          console.warn(`  Retrying in ${backoffMs / 1000}s...`);
          await sleep(backoffMs);
          // loop continues for the next attempt
        } else {
          // Non-transient, or out of retries — record and move on
          // instead of aborting the entire run (the Jun 21 failure mode).
          const reason = transient
            ? `exhausted ${MAX_ATTEMPTS} attempts: ${err.message}`
            : `non-transient error: ${err.message}`;
          console.error(`  Giving up on "${entity.name}" — ${reason}`);
          if (err && err.stack && !transient) console.error(err.stack);
          failedEntities.push({
            name: entity.name,
            ein: einClean,
            id: entity.id,
            reason,
          });
          done = true; // stop retrying; continue to the next entity
        }
      }
    }

    // Polite pacing between entities
    await sleep(1000);
  }

  // Summary
  console.log("\n" + "─".repeat(60));
  console.log("SUMMARY");
  console.log("─".repeat(60));
  console.log(`  Entities processed: ${processedEINs.size}`);
  console.log(`  Schedule I grants found: ${totalGrants}`);
  console.log(`  Grantee entities created/updated: ${totalEntitiesCreated}`);
  console.log(`  Relationships created: ${totalRelationships}`);
  console.log(`  Self-grants skipped (grantor = grantee row): ${totalSelfGrantsSkipped}`);
  console.log(`  Rows staged for review (schedule_i_staging): ${totalStaged}`);
  if (SCHEDULE_B) console.log(`  Schedule B contributor relationships: ${totalScheduleBRels}`);
  if (SCHEDULE_R) console.log(`  Schedule R affiliation relationships: ${totalScheduleRRels}`);
  console.log(`  XML fetch errors: ${xmlFetchErrors}`);
  console.log(`  Chain depth limit: ${MAX_HOPS} hops`);
  console.log(`  Entities that failed after retries: ${failedEntities.length}`);
  if (failedEntities.length > 0) {
    console.log("  ── Failed entities ──");
    for (const f of failedEntities) {
      console.log(`    • ${f.name}${f.ein ? ` (EIN ${f.ein})` : ""} — ${f.reason}`);
    }
    console.log("  Re-run the same command to retry these — already-ingested");
    console.log("  entities are skipped automatically, so the run resumes near");
    console.log("  where it left off.");
  }
  console.log(`  Finished: ${new Date().toISOString()}`);
  console.log("─".repeat(60));
}

if (require.main === module) {
  main().catch((err) => {
    console.error("FATAL:", err);
    process.exit(1);
  });
}

module.exports = { extractScheduleIGrants, extractFilerInfo, extractTaxYear, isSelfGrant };
