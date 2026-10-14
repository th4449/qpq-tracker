// scripts/ingest/legislator-ids.js
//
// Crosswalk between the identifier systems our member-of-Congress rows have
// been keyed on. Three different ingests mint person rows for the same
// senator:
//
//   congress-members.js   external_ids.bioguide = "K000384"  (Congress.gov)
//   congress-votes.js     external_ids.bioguide = "S362"     (senate.gov roll
//                         call XML carries lis_member_id, not a bioguide id,
//                         and the ingest stored it under the bioguide key)
//   fec-pac-outflows.js   external_ids.fec_candidate_id = "S2VA00142"
//
// The @unitedstates/congress-legislators dataset carries all three ids per
// legislator (plus opensecrets, govtrack, wikidata). This module downloads
// legislators-current.json and legislators-historical.json once per run,
// caches them on disk, and exposes lookups the ingests can share so that a
// senate.gov LIS id resolves to the SAME entity row as the Congress.gov
// bioguide id and the FEC candidate id.
//
// Source: https://github.com/unitedstates/congress-legislators (public
// domain, maintained by the GovTrack / Sunlight lineage; the same file the
// FEC-to-member crosswalks at ProPublica and OpenSecrets are built on).

const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = "https://unitedstates.github.io/congress-legislators";
const FILES = ["legislators-current.json", "legislators-historical.json"];

let _loaded = null;

async function download(url, dest) {
  const r = await fetch(url, { headers: { "User-Agent": "qpq-tracker/1.0" }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}

// Load (and cache for 7 days) both legislator files. Returns the merged array.
async function loadLegislators({ cacheDir = path.join(os.tmpdir(), "qpq-legislators"), maxAgeDays = 7 } = {}) {
  if (_loaded) return _loaded;
  fs.mkdirSync(cacheDir, { recursive: true });
  const all = [];
  for (const f of FILES) {
    const dest = path.join(cacheDir, f);
    const fresh = fs.existsSync(dest) && (Date.now() - fs.statSync(dest).mtimeMs) < maxAgeDays * 86400000;
    if (!fresh) await download(`${BASE}/${f}`, dest);
    const rows = JSON.parse(fs.readFileSync(dest, "utf-8"));
    for (const row of rows) row._file = f;
    all.push(...rows);
  }
  _loaded = all;
  return all;
}

// Build the lookup maps. Each entry: { bioguide, lis, fec: [...], first, last,
// nickname, official_full, state, chamber ('senate'|'house'), isCurrent }.
async function buildIndex(opts) {
  const legislators = await loadLegislators(opts);
  const byBioguide = new Map();
  const byLis = new Map();
  const byFec = new Map();
  for (const l of legislators) {
    const id = l.id || {};
    if (!id.bioguide) continue;
    const terms = l.terms || [];
    const last = terms[terms.length - 1] || {};
    const entry = {
      bioguide: id.bioguide,
      lis: id.lis || null,
      fec: Array.isArray(id.fec) ? id.fec : [],
      opensecrets: id.opensecrets || null,
      first: l.name?.first || "",
      last: l.name?.last || "",
      nickname: l.name?.nickname || "",
      official_full: l.name?.official_full || `${l.name?.first || ""} ${l.name?.last || ""}`.trim(),
      state: last.state || null,
      chamber: last.type === "sen" ? "senate" : last.type === "rep" ? "house" : null,
      party: last.party || null,
      isCurrent: l._file === "legislators-current.json",
    };
    // A legislator appears in both files only in edge cases; current wins.
    const prev = byBioguide.get(entry.bioguide);
    if (prev && prev.isCurrent && !entry.isCurrent) continue;
    byBioguide.set(entry.bioguide, entry);
    if (entry.lis) byLis.set(entry.lis, entry);
    for (const f of entry.fec) byFec.set(f, entry);
  }
  return { byBioguide, byLis, byFec, all: [...byBioguide.values()] };
}

// senate.gov roll call XML carries lis_member_id ("S362"). Translate to the
// Congress.gov bioguide id ("K000384") when the crosswalk knows it; otherwise
// return null so the caller can fall back explicitly rather than storing an
// LIS id under the bioguide key.
async function lisToBioguide(lis, opts) {
  const idx = await buildIndex(opts);
  return idx.byLis.get(lis)?.bioguide || null;
}

module.exports = { loadLegislators, buildIndex, lisToBioguide };
