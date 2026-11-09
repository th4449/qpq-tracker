// scripts/dc-map/geo/build-utilities.js
//
// Electric retail service areas for the map (PLAN.md section 15): which
// utility sells power at retail in each part of Loudoun and Prince William.
// Reads a service-territory file saved by hand under
// data/dc-map/raw/utilities/ (GeoJSON in WGS84, or an ESRI shapefile), keeps
// the utilities whose territory reaches the two counties, simplifies the
// rings and writes public/data/dc-map/utilities.json in the base map's delta
// encoding. The page clips the areas to the counties itself.
//
// The folder also holds source.json, written by hand when the file is saved:
//   { "file": "...", "url": "...", "publisher": "...", "accessed": "YYYY-MM-DD",
//     "license": "...", "attribution": "...", "note": "...",
//     "fields": { "name": "NAME", "type": "TYPE", "id": "ID", "state": "STATE" } }
// The attribution, license and note go into the output as the page shows them.
//
//   node scripts/dc-map/geo/build-utilities.js [path/to/territories.geojson]

const fs = require("fs");
const path = require("path");
const { encodeLine, SCALE } = require("./build-basemap");
const { readShapefile, simplifyLine } = require("./shapefile");
const { bbox, pointInPolygon } = require("../../ingest/dc-map/gpkg");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const RAW = path.join(ROOT, "data/dc-map/raw/utilities");
const OUT = path.join(ROOT, "public/data/dc-map/utilities.json");
const BASE = path.join(ROOT, "public/data/dc-map/base.json");
const TOLERANCE_M = 25;

// Utility types as the federal service-territory layers word them.
const KINDS = [
  [/investor/i, "investor_owned"],
  [/co-?op/i, "cooperative"],
  [/municipal|political subdivision|city|town|public utility district|state/i, "municipal"],
];
function kindOf(type) {
  const t = String(type ?? "");
  return (KINDS.find(([re]) => re.test(t)) ?? [null, "other"])[1];
}

// Names as the page shows them; the layer's spelling otherwise.
const SHORT = [
  [/^virginia elec|dominion/i, "Dominion Energy Virginia", "Dominion"],
  [/northern virginia elec|novec/i, "Northern Virginia Electric Cooperative (NOVEC)", "NOVEC"],
  [/rappahannock/i, "Rappahannock Electric Cooperative", "REC"],
  [/manassas/i, "City of Manassas", "Manassas"],
];
function names(raw) {
  const hit = SHORT.find(([re]) => re.test(raw));
  return hit ? { utility: hit[1], short: hit[2] } : { utility: raw, short: raw };
}

const polygons = (geometry) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : []);

// How much of the counties a feature covers: the share of a grid of points
// inside the counties that also fall inside the feature. Vertices and
// boundaries are not tested: the national layer draws many territories
// from county outlines, so a neighbouring state's utility shares the
// Potomac boundary vertex for vertex, and a generalised outline can spill
// a sliver across it, without serving an acre here. A feature below
// MIN_SHARE is left out of the layer and listed in the build log.
const GRID = 160;
const MIN_SHARE = 0.003;
function scopeGrid(scope) {
  const [sx0, sy0, sx1, sy1] = scope.map(bbox).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const pts = [];
  for (let i = 1; i < GRID; i++) for (let j = 1; j < GRID; j++) {
    const pt = [sx0 + ((sx1 - sx0) * i) / GRID, sy0 + ((sy1 - sy0) * j) / GRID];
    if (scope.some((c) => pointInPolygon(pt, c))) pts.push(pt);
  }
  return pts;
}
function scopeShare(geometry, grid) {
  const [x0, y0, x1, y1] = bbox(geometry);
  let n = 0;
  for (const pt of grid) if (pt[0] >= x0 && pt[0] <= x1 && pt[1] >= y0 && pt[1] <= y1 && pointInPolygon(pt, geometry)) n++;
  return grid.length ? n / grid.length : 0;
}
function reachesScope(geometry, scope) {
  return scopeShare(geometry, scopeGrid(scope)) >= MIN_SHARE;
}

// Areas for the page: one per feature that covers at least MIN_SHARE of the
// counties, with the source's own name and type kept beside the page's and
// the share it covers. `dropped` lists the features that touch the counties
// below the threshold.
function buildAreas(features, scope, fields, log = null) {
  const grid = scopeGrid(scope);
  const out = [];
  for (const f of features) {
    if (!f.geometry) continue;
    const share = scopeShare(f.geometry, grid);
    const raw = String(f.properties[fields.name] ?? "").trim();
    if (share < MIN_SHARE) { if (share > 0 && log) log.push(`${raw}: ${(share * 100).toFixed(2)}% of the counties, left out`); continue; }
    const { utility, short } = names(raw);
    // The layer names what each outline was drawn from (EIA forms, Census
    // county outlines, the utility's own map). Every outline here lists
    // county outlines among its sources, so none is marked more precise
    // than another: where two overlap, the page names both.
    const sourceText = fields.source && f.properties[fields.source] != null ? String(f.properties[fields.source]) : null;
    out.push({
      utility, short,
      kind: kindOf(f.properties[fields.type]),
      source_id: fields.id && f.properties[fields.id] != null ? String(f.properties[fields.id]) : null,
      source_name: raw,
      source_type: f.properties[fields.type] == null ? null : String(f.properties[fields.type]),
      source_text: sourceText,
      share: Math.round(share * 1000) / 1000,
      p: polygons(f.geometry).map((rings) => rings.map((ring) => encodeLine(simplifyLine(ring, TOLERANCE_M)))),
    });
  }
  return out.sort((a, b) => a.utility.localeCompare(b.utility));
}

function readFeatures(file) {
  // readShapefile takes the base path and adds .shp and .dbf itself.
  if (/\.shp$/i.test(file)) return readShapefile(file.replace(/\.shp$/i, ""));
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  return json.type === "FeatureCollection" ? json.features : [json];
}

function main() {
  const source = JSON.parse(fs.readFileSync(path.join(RAW, "source.json"), "utf8"));
  const file = process.argv[2] ?? path.join(RAW, source.file);
  const scope = JSON.parse(fs.readFileSync(BASE, "utf8")).counties.filter((c) => c.properties.in_scope).map((c) => c.geometry);
  const features = readFeatures(file);
  const dropped = [];
  const areas = buildAreas(features, scope, source.fields, dropped);
  const out = {
    scale: SCALE,
    built: new Date().toISOString().slice(0, 10),
    attribution: source.attribution,
    license: source.license,
    note: source.note,
    source: { file: path.basename(file), url: source.url, publisher: source.publisher, accessed: source.accessed, features: features.length },
    areas,
  };
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(JSON.stringify({ features: features.length, areas: areas.map((a) => `${a.utility} (${a.kind}; ${(a.share * 100).toFixed(1)}% of the counties; source ${a.source_name}, ${a.source_type}; ${a.source_text ?? "no source text"})`), dropped, bytes: fs.statSync(OUT).size }, null, 2));
}

if (require.main === module) main();

module.exports = { buildAreas, kindOf, names, reachesScope };
