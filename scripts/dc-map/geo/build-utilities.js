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

// A feature reaches the counties when a vertex or a grid sample of it lies
// inside one of them, or a county vertex lies inside it.
function reachesScope(geometry, scope) {
  const inScope = (pt) => scope.some((c) => pointInPolygon(pt, c));
  for (const rings of polygons(geometry)) for (const pt of rings[0]) if (inScope(pt)) return true;
  for (const c of scope) for (const rings of polygons(c)) for (const pt of rings[0]) if (pointInPolygon(pt, geometry)) return true;
  const [x0, y0, x1, y1] = bbox(geometry);
  for (let i = 1; i < 30; i++) for (let j = 1; j < 30; j++) {
    const pt = [x0 + ((x1 - x0) * i) / 30, y0 + ((y1 - y0) * j) / 30];
    if (pointInPolygon(pt, geometry) && inScope(pt)) return true;
  }
  return false;
}

// Areas for the page: one per feature that reaches the counties, with the
// source's own name and type kept beside the page's.
function buildAreas(features, scope, fields) {
  const out = [];
  for (const f of features) {
    if (!f.geometry || !reachesScope(f.geometry, scope)) continue;
    const raw = String(f.properties[fields.name] ?? "").trim();
    const { utility, short } = names(raw);
    out.push({
      utility, short,
      kind: kindOf(f.properties[fields.type]),
      source_id: fields.id && f.properties[fields.id] != null ? String(f.properties[fields.id]) : null,
      source_name: raw,
      source_type: f.properties[fields.type] == null ? null : String(f.properties[fields.type]),
      p: polygons(f.geometry).map((rings) => rings.map((ring) => encodeLine(simplifyLine(ring, TOLERANCE_M)))),
    });
  }
  return out.sort((a, b) => a.utility.localeCompare(b.utility));
}

function readFeatures(file) {
  if (/\.shp$/i.test(file)) return readShapefile(file);
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  return json.type === "FeatureCollection" ? json.features : [json];
}

function main() {
  const source = JSON.parse(fs.readFileSync(path.join(RAW, "source.json"), "utf8"));
  const file = process.argv[2] ?? path.join(RAW, source.file);
  const scope = JSON.parse(fs.readFileSync(BASE, "utf8")).counties.filter((c) => c.properties.in_scope).map((c) => c.geometry);
  const features = readFeatures(file);
  const areas = buildAreas(features, scope, source.fields);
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
  console.log(JSON.stringify({ features: features.length, areas: areas.map((a) => `${a.utility} (${a.kind}; source ${a.source_name}, ${a.source_type})`), bytes: fs.statSync(OUT).size }, null, 2));
}

if (require.main === module) main();

module.exports = { buildAreas, kindOf, names, reachesScope };
