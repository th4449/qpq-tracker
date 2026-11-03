// scripts/dc-map/geo/build-districts.js
//
// District lines for the map (PLAN.md section 10): supervisor districts,
// House of Delegates, state Senate and, where the county publishes it,
// Congress. Read from each county's own GIS (no robots.txt; GIS
// disclaimer only), simplified, and written to
// public/data/dc-map/districts.json in the base map's delta encoding.
//
// Plans: the state and congressional layers are the 2021 plans (Loudoun
// names them 2021; Prince William's were last edited Dec 28, 2021), still in
// force in 2026: the Supreme Court of Virginia held the April 2026
// redistricting referendum void on May 8, 2026 (No. 260127, as quoted in
// U.S. Supreme Court docket 25A1240, stay denied May 15, 2026).
// Loudoun's supervisor layer is its "Election Districts 2022"; Prince
// William's is the layer as the county keeps it. Which lines applied to
// each member at each vote is checked in phase 3; Loudoun also keeps its
// 2011 layers (ElectionDistricts layers 1, 2 and 4).
//
//   node scripts/dc-map/geo/build-districts.js [--refresh]

const fs = require("fs");
const path = require("path");
const { simplifyLine } = require("./shapefile");
const { encodeLine, SCALE } = require("./build-basemap");
const { esriToGeoJson } = require("../../ingest/dc-map/loudoun-applications");
const { esriToLonLat } = require("../../ingest/dc-map/va-north");
const { bbox, interiorPoint, pointInPolygon } = require("../../ingest/dc-map/gpkg");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const CACHE = path.join(ROOT, "data/dc-map/raw/districts");
const OUT = path.join(ROOT, "public/data/dc-map/districts.json");
const BASE = path.join(ROOT, "public/data/dc-map/base.json");
const TOLERANCE_M = 12;

const LOUDOUN = "https://logis.loudoun.gov/gis/rest/services/COL/ElectionDistricts/MapServer";
const PWC = "https://gisweb.pwcva.gov/arcgis/rest/services/GTS/Election/MapServer";
const ordinal = (v) => String(parseInt(String(v), 10));
const title = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

const LAYERS = [
  { kind: "supervisor", county: "Loudoun", url: `${LOUDOUN}/8`, plan: "Loudoun election districts, 2022 plan", label: (a) => title(a.EL_NAME), wgs84: true },
  { kind: "va_house", county: "Loudoun", url: `${LOUDOUN}/6`, plan: "House of Delegates, 2021 plan", label: (a) => `HD ${ordinal(a.HO_NUMBER)}`, wgs84: true },
  { kind: "va_senate", county: "Loudoun", url: `${LOUDOUN}/7`, plan: "State Senate, 2021 plan", label: (a) => `SD ${ordinal(a.SE_NUMBER)}`, wgs84: true },
  { kind: "supervisor", county: "Prince William", url: `${PWC}/5`, plan: "Prince William magisterial districts, current county layer", label: (a) => a.MagisterialDistrictName },
  { kind: "va_house", county: "Prince William", url: `${PWC}/2`, plan: "House of Delegates, 2021 plan", label: (a) => `HD ${ordinal(a.VirginiaHouseDistrictName)}` },
  { kind: "va_senate", county: "Prince William", url: `${PWC}/3`, plan: "State Senate, 2021 plan", label: (a) => `SD ${ordinal(a.VirginiaSenateDistrictName)}` },
  { kind: "congress", county: "Prince William", url: `${PWC}/0`, plan: "Congress, 2021 plan", label: (a) => `CD ${ordinal(a.CongressionalDistrict)}` },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchLayer(layer, refresh) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, `${layer.county.replace(/\s/g, "")}-${layer.kind}.json`);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const params = new URLSearchParams({ where: "1=1", outFields: "*", returnGeometry: "true", f: "json", ...(layer.wgs84 ? { outSR: "4326" } : {}) });
  const res = await fetch(`${layer.url}/query?${params}`, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`${layer.url} returned HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`${layer.url}: ${JSON.stringify(json.error)}`);
  const body = { retrieved_at: new Date().toISOString(), url: `${layer.url}/query?${params}`, response: json };
  fs.writeFileSync(file, JSON.stringify(body));
  await sleep(2000);
  return body;
}

// A label point inside both the district and the two counties: the
// district's interior point when it falls in scope, otherwise the in-scope
// grid point nearest the in-scope part's middle. Null when the district
// does not reach the counties.
function labelPoint(shape, scope) {
  const inScope = (pt) => scope.some((c) => pointInPolygon(pt, c));
  const first = interiorPoint(shape);
  if (inScope(first)) return first;
  const [x0, y0, x1, y1] = bbox(shape);
  const hits = [];
  for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
    const pt = [x0 + ((x1 - x0) * i) / 40, y0 + ((y1 - y0) * j) / 40];
    if (pointInPolygon(pt, shape) && inScope(pt)) hits.push(pt);
  }
  if (!hits.length) return null;
  const mx = hits.reduce((a, p) => a + p[0], 0) / hits.length;
  const my = hits.reduce((a, p) => a + p[1], 0) / hits.length;
  return hits.reduce((best, p) => (Math.hypot(p[0] - mx, p[1] - my) < Math.hypot(best[0] - mx, best[1] - my) ? p : best));
}

// One district: simplified rings, delta-encoded, and a label point.
function district(layer, feature, scope) {
  const g = layer.wgs84 ? feature.geometry : esriToLonLat(feature.geometry);
  const shape = esriToGeoJson(g.rings);
  const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  const pt = labelPoint(shape, scope);
  const [x0, y0, x1, y1] = bbox(shape);
  return {
    kind: layer.kind,
    county: layer.county,
    label: layer.label(feature.attributes),
    label_point: pt ? [Math.round(pt[0] * 1e5) / 1e5, Math.round(pt[1] * 1e5) / 1e5] : null,
    extent: (x1 - x0) * (y1 - y0),
    p: polygons.map((rings) => rings.map((ring) => encodeLine(simplifyLine(ring, TOLERANCE_M)))),
  };
}

// Prince William's state and congressional layers hold whole districts;
// Loudoun's may hold its part only. One district, one outline: the larger.
function dedupe(districts) {
  const best = new Map();
  for (const d of districts) {
    const k = `${d.kind}|${d.label}`;
    if (d.kind === "supervisor") best.set(`${k}|${d.county}`, d);
    else if (!best.has(k) || best.get(k).extent < d.extent) best.set(k, d);
  }
  return [...best.values()].map(({ extent, ...d }) => d);
}

async function main() {
  const refresh = process.argv.includes("--refresh");
  const scope = JSON.parse(fs.readFileSync(BASE, "utf8")).counties.filter((c) => c.properties.in_scope).map((c) => c.geometry);
  const all = [];
  const sources = [];
  for (const layer of LAYERS) {
    const body = await fetchLayer(layer, refresh);
    for (const f of body.response.features) all.push(district(layer, f, scope));
    sources.push({ kind: layer.kind, county: layer.county, plan: layer.plan, url: layer.url, retrieved_at: body.retrieved_at, features: body.response.features.length });
  }
  // Districts that never reach the two counties are dropped.
  const districts = dedupe(all).filter((d) => d.label_point);
  const out = {
    scale: SCALE,
    built: new Date().toISOString().slice(0, 10),
    attribution: "District lines: Loudoun County and Prince William County GIS",
    note: "State and congressional lines are the 2021 plans, in force in 2026. Supervisor lines are the current county layers (Loudoun's is its 2022 plan); lines at the time of each vote are checked separately.",
    sources,
    districts,
  };
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(JSON.stringify({ file: path.relative(ROOT, OUT), bytes: fs.statSync(OUT).size, by_layer: sources.map((s) => `${s.county} ${s.kind}: ${s.features}`), drawn: districts.map((d) => `${d.kind} ${d.label}`).join(", ") }, null, 2));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { district, dedupe, labelPoint, LAYERS };
