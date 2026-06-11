#!/usr/bin/env node

// scripts/ingest/verify-conduit-eins.js
//
// Verifies every suspected EIN in the dark money conduit seed list
// (seed-dark-money-conduits.js) against the ProPublica Nonprofit
// Explorer API. For each conduit it fetches the organization record
// by EIN and compares the returned legal name to the seeded name with
// case-insensitive token-overlap fuzzy matching.
//
// Verdicts:
//   OK        — names match (token overlap or substring containment)
//   OK*       — known acceptable alias (documented below)
//   MISMATCH  — EIN resolves to a different organization
//   NOT_FOUND — EIN does not resolve on ProPublica
//
// Known acceptable aliases:
//   EIN 311640316 returns "Donor Advised Charitable Giving" — that is
//   Schwab Charitable Fund's renamed legal entity (DAFgiving360).
//
// Exit code 1 if any MISMATCH (NOT_FOUND alone does not fail the run,
// but is listed for manual research).
//
// Usage:
//   node scripts/ingest/verify-conduit-eins.js

const fs = require("fs");
const path = require("path");
const { CONDUIT_FOUNDATIONS } = require("./seed-dark-money-conduits");

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";

// Results are cached on disk so an interrupted run can resume without
// re-hitting the API (ProPublica rate-limits aggressively).
// Use --fresh to ignore the cache.
const CACHE_FILE = path.join(__dirname, ".cache", "verify-eins-results.json");
const FRESH = process.argv.includes("--fresh");

function loadCache() {
  if (FRESH) return {};
  try { return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")); } catch { return {}; }
}
function saveCache(cache) {
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1));
  } catch { /* best effort */ }
}

// Known acceptable aliases: EIN → { ppName fragment, note }
const KNOWN_ALIASES = {
  "311640316": {
    note: "Schwab Charitable Fund renamed legal entity (DAFgiving360)",
  },
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchOrgName(ein) {
  const url = `${PP_BASE}/organizations/${ein}.json`;
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
    });
    if (r.status === 404) return { status: "not_found", name: null };
    if (r.status === 429) {
      console.warn("  Rate limited — waiting 30 seconds...");
      await sleep(30000);
      return fetchOrgName(ein);
    }
    if (!r.ok) return { status: `http_${r.status}`, name: null };
    const data = await r.json();
    if (!data || !data.organization) return { status: "not_found", name: null };
    return { status: "ok", name: data.organization.name };
  } catch (err) {
    return { status: `error: ${err.message}`, name: null };
  }
}

// Tokenize a name for fuzzy comparison: lowercase, strip corporate
// suffixes and stopwords, drop punctuation.
const STOPWORDS = new Set([
  "inc", "incorporated", "llc", "corp", "corporation", "ltd", "co",
  "the", "of", "for", "and", "in", "on", "to", "a", "&",
]);

function tokens(name) {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !STOPWORDS.has(w));
}

// Case-insensitive token-overlap fuzzy match. A token counts as
// overlapping if it matches exactly OR matches with simple plural
// stemming (foundation/foundations).
function tokenMatch(a, b) {
  if (a === b) return true;
  if (a.length > 3 && b.length > 3) {
    const stem = (w) => w.replace(/s$/, "");
    return stem(a) === stem(b);
  }
  return false;
}

function fuzzyCompare(seededName, ppName) {
  const sTok = tokens(seededName);
  const pTok = tokens(ppName);
  if (sTok.length === 0 || pTok.length === 0) return { ok: false, ratio: 0 };

  // Substring containment of normalized strings = match. Compare both
  // with and without spaces so concatenated brand names match their
  // legal spellings ("DonorsTrust" vs "Donors Trust Inc").
  const sJoin = sTok.join(" ");
  const pJoin = pTok.join(" ");
  const sFlat = sTok.join("");
  const pFlat = pTok.join("");
  if (
    sJoin === pJoin || sJoin.includes(pJoin) || pJoin.includes(sJoin) ||
    sFlat === pFlat || sFlat.includes(pFlat) || pFlat.includes(sFlat)
  ) {
    return { ok: true, ratio: 1 };
  }

  const overlap = sTok.filter((w) => pTok.some((p) => tokenMatch(w, p))).length;
  const ratio = overlap / sTok.length;
  return { ok: ratio >= 0.6, ratio };
}

function pad(s, n) {
  s = String(s == null ? "" : s);
  return s.length >= n ? s.slice(0, n - 1) + "…" : s.padEnd(n);
}

async function main() {
  console.log(`Verifying ${CONDUIT_FOUNDATIONS.length} conduit EINs against ProPublica Nonprofit Explorer...\n`);

  const cache = loadCache();
  const rows = [];
  let mismatches = 0;
  let notFound = 0;

  for (let i = 0; i < CONDUIT_FOUNDATIONS.length; i++) {
    const f = CONDUIT_FOUNDATIONS[i];
    const ein = String(f.suspected_ein || "").replace(/[^0-9]/g, "");
    if (!ein) {
      rows.push({ ein: "(none)", seeded: f.name, pp: "", verdict: "NOT_FOUND", note: "no suspected_ein in seed" });
      notFound++;
      continue;
    }

    // Resume support: reuse a cached successful lookup for this EIN
    const cacheKey = ein;
    let res = cache[cacheKey] && cache[cacheKey].status === "ok" ? cache[cacheKey] : null;
    if (!res) {
      res = await fetchOrgName(ein);
      if (res.status === "ok") {
        cache[cacheKey] = res;
        saveCache(cache);
      }
      await sleep(500); // polite pacing between calls
    }

    if (res.status !== "ok") {
      rows.push({ ein, seeded: f.name, pp: "", verdict: "NOT_FOUND", note: res.status });
      notFound++;
      process.stderr.write(`  [${i + 1}/${CONDUIT_FOUNDATIONS.length}] ${ein} → NOT_FOUND (${res.status})\n`);
      continue;
    }

    const cmp = fuzzyCompare(f.name, res.name);
    let verdict;
    let note = `overlap ${(cmp.ratio * 100).toFixed(0)}%`;
    if (cmp.ok) {
      verdict = "OK";
    } else if (KNOWN_ALIASES[ein]) {
      verdict = "OK*";
      note = KNOWN_ALIASES[ein].note;
    } else {
      verdict = "MISMATCH";
      mismatches++;
    }
    rows.push({ ein, seeded: f.name, pp: res.name, verdict, note });
    process.stderr.write(`  [${i + 1}/${CONDUIT_FOUNDATIONS.length}] ${ein} → ${verdict}\n`);
  }

  // Print result table
  console.log("\n" + "─".repeat(150));
  console.log(`${pad("EIN", 11)} ${pad("SEEDED NAME", 42)} ${pad("PROPUBLICA NAME", 42)} ${pad("VERDICT", 9)} NOTE`);
  console.log("─".repeat(150));
  for (const r of rows) {
    console.log(`${pad(r.ein, 11)} ${pad(r.seeded, 42)} ${pad(r.pp, 42)} ${pad(r.verdict, 9)} ${r.note || ""}`);
  }
  console.log("─".repeat(150));
  console.log(`\nTotal: ${rows.length} | OK: ${rows.filter(r => r.verdict.startsWith("OK")).length} | MISMATCH: ${mismatches} | NOT_FOUND: ${notFound}`);

  if (mismatches > 0) {
    console.log("\nMISMATCH entries (EIN belongs to a different organization — fix the seed before running it):");
    for (const r of rows.filter((x) => x.verdict === "MISMATCH")) {
      console.log(`  EIN ${r.ein}: seeded "${r.seeded}" but ProPublica has "${r.pp}"`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
