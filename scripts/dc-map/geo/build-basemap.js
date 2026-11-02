// scripts/dc-map/geo/build-basemap.js
//
// Builds the map's base layer from Census TIGER files saved by hand under
// data/dc-map/raw/census/ (accessed 2026-11-02; public domain; sources.md):
//
//   cb_2024_us_county_500k   county outlines: Loudoun, Prince William, and
//                            the independent cities of Manassas and Manassas
//                            Park inside Prince William (out of scope, drawn
//                            so the hole reads)
//   tl_2025_51107_roads      every road in Loudoun
//   tl_2025_51153_roads      every road in Prince William
//
// Writes two files the page loads (PLAN.md section 10):
//
//   public/data/dc-map/base.json     outlines, interstates, highways, ramps
//   public/data/dc-map/streets.json  local, private and service roads,
//                                    loaded at street zoom
//
// Roads are simplified (Douglas–Peucker, metres), merged by name and class,
// and stored as integer deltas at 1e-5 degrees (about 1 m); the page decodes
// them with src/lib/dc-map/basemap.ts. TIGER is NAD83, within a metre or so
// of WGS84 here, and is drawn as is.
//
//   node scripts/dc-map/geo/build-basemap.js

const fs = require("fs");
const path = require("path");
const { readShapefile, simplifyLine } = require("./shapefile");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const RAW = path.join(ROOT, "data/dc-map/raw/census");
const OUT = path.join(ROOT, "public/data/dc-map");
const SCALE = 1e5;

const COUNTIES = {
  "51107": { name: "Loudoun County", in_scope: true },
  "51153": { name: "Prince William County", in_scope: true },
  "51683": { name: "Manassas city", in_scope: false },
  "51685": { name: "Manassas Park city", in_scope: false },
};

// TIGER MTFCC road classes kept, by file. Alleys, walkways, bike paths,
// parking-lot lanes, 4WD tracks and census-internal lines are dropped.
const CLASSES = {
  S1100: { k: "interstate", file: "base", tolerance: 5 },
  S1200: { k: "highway", file: "base", tolerance: 5 },
  S1630: { k: "ramp", file: "base", tolerance: 3 },
  S1400: { k: "local", file: "streets", tolerance: 3 },
  S1740: { k: "private", file: "streets", tolerance: 3 },
  S1640: { k: "service", file: "streets", tolerance: 3 },
};

const ATTRIBUTION = "U.S. Census Bureau, TIGER/Line 2025 roads and 2024 cartographic county boundaries (public domain)";

// [x0, y0, dx1, dy1, ...] in integer 1e-5 degrees.
function encodeLine(points) {
  const out = [];
  let px = 0, py = 0;
  for (const [x, y] of points) {
    const qx = Math.round(x * SCALE), qy = Math.round(y * SCALE);
    out.push(qx - px, qy - py);
    px = qx;
    py = qy;
  }
  return out;
}

function roadParts(geometry) {
  if (!geometry) return [];
  return geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
}

function build() {
  const counties = readShapefile(path.join(RAW, "cb_2024_us_county_500k/cb_2024_us_county_500k"))
    .filter((f) => COUNTIES[f.properties.GEOID])
    .map((f) => ({
      type: "Feature",
      properties: { geoid: f.properties.GEOID, ...COUNTIES[f.properties.GEOID] },
      geometry: roundPolygon(f.geometry),
    }));
  if (counties.length !== Object.keys(COUNTIES).length) throw new Error(`expected ${Object.keys(COUNTIES).length} outlines, got ${counties.length}`);

  const roads = { base: new Map(), streets: new Map() };
  let pointsIn = 0, pointsOut = 0;
  for (const geoid of ["51107", "51153"]) {
    for (const f of readShapefile(path.join(RAW, `tl_2025_${geoid}_roads/tl_2025_${geoid}_roads`))) {
      const cls = CLASSES[f.properties.MTFCC];
      if (!cls) continue;
      const key = `${cls.k}|${f.properties.FULLNAME || ""}`;
      const bucket = roads[cls.file];
      if (!bucket.has(key)) bucket.set(key, { n: f.properties.FULLNAME || null, k: cls.k, p: [] });
      for (const part of roadParts(f.geometry)) {
        const simple = simplifyLine(part, cls.tolerance);
        pointsIn += part.length;
        pointsOut += simple.length;
        bucket.get(key).p.push(encodeLine(simple));
      }
    }
  }

  fs.mkdirSync(OUT, { recursive: true });
  const meta = { scale: SCALE, attribution: ATTRIBUTION, built: new Date().toISOString().slice(0, 10) };
  const base = { ...meta, counties, roads: [...roads.base.values()] };
  const streets = { ...meta, roads: [...roads.streets.values()] };
  fs.writeFileSync(path.join(OUT, "base.json"), JSON.stringify(base));
  fs.writeFileSync(path.join(OUT, "streets.json"), JSON.stringify(streets));
  return {
    counties: counties.map((c) => c.properties.name),
    road_features: { base: base.roads.length, streets: streets.roads.length },
    points: { in: pointsIn, out: pointsOut },
    bytes: { base: fs.statSync(path.join(OUT, "base.json")).size, streets: fs.statSync(path.join(OUT, "streets.json")).size },
  };
}

function roundPolygon(geometry) {
  const r = (c) => (typeof c[0] === "number" ? [Math.round(c[0] * SCALE) / SCALE, Math.round(c[1] * SCALE) / SCALE] : c.map(r));
  return { type: geometry.type, coordinates: r(geometry.coordinates) };
}

if (require.main === module) console.log(JSON.stringify(build(), null, 2));

module.exports = { encodeLine, SCALE, CLASSES };
