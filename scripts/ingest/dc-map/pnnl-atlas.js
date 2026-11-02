// scripts/ingest/dc-map/pnnl-atlas.js
//
// Phase 2, facility layer (PLAN.md sections 6 and 8). Reads the PNNL IM3
// Open Source Data Center Atlas GeoPackage saved under data/dc-map/raw/pnnl/,
// keeps Loudoun and Prince William rows, and writes each feature to
// dc_review_queue as a pending 'pnnl_feature' candidate on the local staging
// database. A candidate becomes a project geometry only when a county record
// ties it to a project: the atlas comes from OpenStreetMap, a secondary
// source, so it locates sites and never establishes one.
//
//   node scripts/ingest/dc-map/pnnl-atlas.js [--dry-run] [--gpkg <file>]
//
// Reads the file with the system sqlite3 (no new dependency). Writes only to
// a database on this machine; any other host is refused. Rerunning replaces
// pending candidates and leaves reviewed ones alone. Data: ODbL v1.

const path = require("path");
const { spawnSync } = require("child_process");
const { parseGpkgGeometry, bbox, centroid, pointInPolygon, roundGeometry } = require("./gpkg");
const { queueSql, runSql } = require("./staging");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const DEFAULT_GPKG = path.join(ROOT, "data/dc-map/raw/pnnl/im3_us_data_center_locations.gpkg");

// The file as accessed on 2026-11-02 (sources.md, facility datasets).
const SOURCE = {
  title: "PNNL IM3 Open Source Data Center Atlas, im3_us_data_center_locations.gpkg (commit 74ab37d, 2026-02-12)",
  url: "https://api.github.com/repos/IMMM-SFA/datacenter-atlas/contents/data_center_database/im3_us_data_center_locations.gpkg?ref=74ab37d5b9d200400a01639f9ffc3c3a8b716314",
  date: "2026-02-12",
  blob_sha: "9e4093a26721da8e7cf7873acd5f7daf815a681c",
  sha256: "1c0d8c206eb2070785e594784fda90f615e6ed7fd9646d67e1a9de237b8cc9f4",
  record: "https://data.msdlive.org/records/65g71-a4731",
};

// county_id in the atlas is the three-digit county FIPS without the state:
// Polk County, Iowa, is also 153. Always match on state and county.
const COUNTIES = { "VA:107": "Loudoun", "VA:153": "Prince William" };
const LAYERS = ["campus", "building", "point"];

function countyFor(stateAbb, countyId) {
  return COUNTIES[`${stateAbb}:${countyId}`] || null;
}

function readRows(gpkg) {
  const select = LAYERS.map((layer) =>
    `select '${layer}' as layer, fid, id, state_abb, county, county_id, operator, ref, name, sqft, lon, lat, type, hex(geom) as geom_hex
       from "${layer}" where state_abb = 'VA' and county_id in ('107', '153')`).join(" union all ");
  const r = spawnSync("sqlite3", ["-readonly", "-json", gpkg, select], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`sqlite3 failed: ${r.stderr || r.error}`);
  return r.stdout.trim() ? JSON.parse(r.stdout) : [];
}

const blank = (v) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());

// Pure: atlas rows in, queue payloads out. Each payload records which
// campus contains a building or point, and which building contains a point,
// so review can group features into sites. Footprint area is labeled as
// such and never stands in for a stated size.
function buildCandidates(rows) {
  const features = rows.map((row) => {
    const county = countyFor(row.state_abb, row.county_id);
    if (!county) throw new Error(`row ${row.layer}:${row.id} is outside the two counties`);
    const { srsId, geometry } = parseGpkgGeometry(Buffer.from(row.geom_hex, "hex"));
    if (srsId !== 4326) throw new Error(`row ${row.layer}:${row.id} has SRS ${srsId}, expected 4326`);
    if (!geometry) throw new Error(`row ${row.layer}:${row.id} has an empty geometry`);
    const [cx, cy] = centroid(geometry);
    return {
      pnnl_key: `${row.layer}:${row.id}`,
      layer: row.layer,
      pnnl_id: row.id,
      pnnl_fid: row.fid,
      county,
      name: blank(row.name),
      operator: blank(row.operator),
      ref: blank(row.ref),
      osm_type: blank(row.type),
      footprint_sqft: row.sqft === null ? null : Math.round(row.sqft),
      atlas_lat: row.lat,
      atlas_lon: row.lon,
      geojson: roundGeometry(geometry),
      centroid_lat: Math.round(cy * 1e6) / 1e6,
      centroid_lon: Math.round(cx * 1e6) / 1e6,
      bbox: bbox(geometry).map((v) => Math.round(v * 1e6) / 1e6),
      _geometry: geometry,
    };
  });

  const campuses = features.filter((f) => f.layer === "campus");
  const buildings = features.filter((f) => f.layer === "building");
  for (const f of features) {
    const at = [f.centroid_lon, f.centroid_lat];
    f.in_campus = f.layer === "campus" ? [] : campuses.filter((c) => pointInPolygon(at, c._geometry)).map((c) => c.pnnl_key);
    f.in_building = f.layer === "point" ? buildings.filter((b) => pointInPolygon(at, b._geometry)).map((b) => b.pnnl_key) : [];
  }
  for (const c of campuses) c.buildings = buildings.filter((b) => b.in_campus.includes(c.pnnl_key)).map((b) => b.pnnl_key);

  return features.map(({ _geometry, ...f }) => ({
    ...f,
    license: "ODbL-1.0",
    provenance: "pnnl",
    attribution: "© OpenStreetMap contributors; PNNL IM3 Open Source Data Center Atlas",
    source: SOURCE,
    source_url: SOURCE.url,
  }));
}

function summarize(candidates) {
  const by = (keyFn) => candidates.reduce((m, c) => { const k = keyFn(c); m[k] = (m[k] || 0) + 1; return m; }, {});
  return {
    by_county_layer: by((c) => `${c.county} ${c.layer}`),
    buildings_in_a_campus: candidates.filter((c) => c.layer === "building" && c.in_campus.length).length,
    buildings_outside_campuses: candidates.filter((c) => c.layer === "building" && !c.in_campus.length).length,
    points_inside_a_building_or_campus: candidates.filter((c) => c.layer === "point" && (c.in_campus.length || c.in_building.length)).length,
    named: candidates.filter((c) => c.name).length,
    with_operator: candidates.filter((c) => c.operator).length,
    operators: by((c) => c.operator || "(none)"),
  };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const i = args.indexOf("--gpkg");
  const gpkg = i >= 0 ? args[i + 1] : DEFAULT_GPKG;

  const candidates = buildCandidates(readRows(gpkg));
  console.log(JSON.stringify(summarize(candidates), null, 2));
  if (dryRun) {
    console.log(`dry run: ${candidates.length} candidates, nothing written`);
    return;
  }
  runSql(queueSql({
    kind: "pnnl_feature",
    extractedBy: "pnnl-atlas.js",
    keyField: "pnnl_key",
    source: { title: SOURCE.title, url: SOURCE.url, publication: "PNNL IM3 (Battelle)", date: SOURCE.date, type: "database" },
    candidates,
  }));
}

if (require.main === module) main();

module.exports = { countyFor, readRows, buildCandidates, summarize, SOURCE };
