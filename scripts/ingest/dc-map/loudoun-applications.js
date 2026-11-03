// scripts/ingest/dc-map/loudoun-applications.js
//
// Phase 2, county inventory for Loudoun (PLAN.md sections 6 and 8). Queries
// two official county GIS layers on logis.loudoun.gov (no robots.txt; GIS
// disclaimer only, checked 2026-11-01 and 2026-11-02):
//
//   COL/PlanningZoning/MapServer/3  approved legislative applications
//                                   (ZMAP, SPEX, ZCPA, CMPT, ...): number,
//                                   name, type, approval date, outline
//   Projects/LOLA_DATA/MapServer/0  plans of every kind, including the site
//                                   plans that by-right projects need:
//                                   number, type, status, application date
//
// A feature is kept when its outline contains a PNNL data center centroid
// or its name or description mentions a data center. Each is written to
// dc_review_queue as a pending candidate; a reviewer groups them into
// projects under the PLAN.md section 3 definition. Neither layer names
// applicants or owners: those come from packets in phase 4.
//
//   node scripts/ingest/dc-map/loudoun-applications.js [--dry-run] [--refresh]
//
// Responses are cached under data/dc-map/raw/loudoun-gis/ and reused unless
// --refresh is given. One request a second.

const fs = require("fs");
const path = require("path");
const { bbox, centroid, pointInPolygon, roundGeometry } = require("./gpkg");
const { readRows, buildCandidates } = require("./pnnl-atlas");
const { queueSql, runSql } = require("./staging");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const CACHE = path.join(ROOT, "data/dc-map/raw/loudoun-gis");
const GPKG = path.join(ROOT, "data/dc-map/raw/pnnl/im3_us_data_center_locations.gpkg");
const BASE = "https://logis.loudoun.gov/gis/rest/services";
// LandMARC, the county's online plan system (Tyler EnerGov). A plan's page
// lists its documents on the Attachments tab. Pattern checked 2026-11-02
// on BDCOR-2025-0041; each link still needs its own check before
// publication.
const LANDMARC = "https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/plan";
const landmarcUrl = (guid) => (guid ? `${LANDMARC}/${guid}?tab=attachments` : null);
// LandMARC's public search for a plan number. The plan appears on the first
// page of results, among related records: first for ZMOD-1999-0002, second
// for ZMAP-2008-0009 (checked 2026-11-02).
const landmarcSearch = (number) => (number ? `https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/search?m=1&fm=1&ps=10&pn=1&em=true&st=${encodeURIComponent(number)}` : null);

const LAYERS = {
  legislative: {
    kind: "loudoun_legislative_application",
    url: `${BASE}/COL/PlanningZoning/MapServer/3`,
    title: "Loudoun County GIS, Legislative Applications (COL/PlanningZoning/MapServer/3)",
    text: ["LA_APPLICATION_NAME", "LA_PROJECT_NAME", "LA_DESCRIPTION"],
    page: 1000,
  },
  plans: {
    kind: "loudoun_plan",
    url: `${BASE}/Projects/LOLA_DATA/MapServer/0`,
    title: "Loudoun County GIS, LOLA plans (Projects/LOLA_DATA/MapServer/0)",
    text: ["PlanName", "PlanDescription"],
    page: 1000,
  },
};

const textWhere = (fields) =>
  fields.map((f) => `upper(${f}) like '%DATA CENTER%' or upper(${f}) like '%DATACENTER%' or upper(${f}) like '%DATA CTR%'`).join(" or ");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function query(layer, params, label, refresh) {
  fs.mkdirSync(CACHE, { recursive: true });
  const out = [];
  for (let offset = 0; ; offset += layer.page) {
    const file = path.join(CACHE, `${layer.kind}-${label}-${offset}.json`);
    let body;
    if (!refresh && fs.existsSync(file)) {
      body = JSON.parse(fs.readFileSync(file, "utf8"));
    } else {
      const form = new URLSearchParams({
        ...params, outFields: "*", returnGeometry: "true", outSR: "4326", geometryPrecision: "6",
        orderByFields: "OBJECTID", resultOffset: String(offset), resultRecordCount: String(layer.page), f: "json",
      });
      const res = await fetch(`${layer.url}/query`, { method: "POST", body: form });
      if (!res.ok) throw new Error(`${layer.url} returned HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(`${layer.url}: ${JSON.stringify(json.error)}`);
      body = { retrieved_at: new Date().toISOString(), params: Object.fromEntries(form), response: json };
      fs.writeFileSync(file, JSON.stringify(body));
      await sleep(1000);
    }
    out.push(...body.response.features.map((f) => ({ ...f, retrieved_at: body.retrieved_at })));
    if (!body.response.exceededTransferLimit && body.response.features.length < layer.page) break;
  }
  return out;
}

// Esri polygons list rings flat: clockwise rings are outer rings,
// counterclockwise rings are holes inside the outer ring that holds them.
function esriToGeoJson(rings) {
  const signed = (ring) => ring.reduce((a, [x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    return a + (x1 - x0) * (y1 + y0);
  }, 0);
  const polygons = [];
  const holes = [];
  for (const ring of rings) (signed(ring) > 0 ? polygons.push([ring]) : holes.push(ring));
  for (const hole of holes) {
    const home = polygons.find((p) => pointInPolygon(hole[0], { type: "Polygon", coordinates: [p[0]] }));
    if (home) home.push(hole);
    else polygons.push([hole.slice().reverse()]);
  }
  return polygons.length === 1 ? { type: "Polygon", coordinates: polygons[0] } : { type: "MultiPolygon", coordinates: polygons };
}

const isoDate = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString().slice(0, 10));
const blank = (v) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());

function toCandidate(layerKey, feature, pnnl, matchedBy) {
  const layer = LAYERS[layerKey];
  const a = feature.attributes;
  const geometry = feature.geometry && feature.geometry.rings ? esriToGeoJson(feature.geometry.rings) : null;
  const [cx, cy] = geometry ? centroid(geometry) : [null, null];
  const pnnlKeys = geometry ? pnnl.filter((p) => pointInPolygon([p.centroid_lon, p.centroid_lat], geometry)).map((p) => p.pnnl_key) : [];
  const common = {
    county: "Loudoun",
    layer: layerKey,
    object_id: a.OBJECTID,
    geojson: geometry ? roundGeometry(geometry) : null,
    centroid_lat: geometry ? Math.round(cy * 1e6) / 1e6 : null,
    centroid_lon: geometry ? Math.round(cx * 1e6) / 1e6 : null,
    bbox: geometry ? bbox(geometry).map((v) => Math.round(v * 1e6) / 1e6) : null,
    pnnl_keys: pnnlKeys,
    matched_by: matchedBy,
    license: "public-record",
    source_url: `${layer.url}/query?where=OBJECTID%3D${a.OBJECTID}&outFields=*&f=json`,
    retrieved_at: feature.retrieved_at,
  };
  if (layerKey === "legislative") {
    return {
      record_key: `loudoun_la:${blank(a.LA_APPLICATION_NUMBER) || `oid${a.OBJECTID}`}`,
      application_number: blank(a.LA_APPLICATION_NUMBER),
      application_type: blank(a.LA_APPLICATION_TYPE),
      name: blank(a.LA_APPLICATION_NAME),
      project_name: blank(a.LA_PROJECT_NAME),
      description: blank(a.LA_DESCRIPTION),
      approval_date: isoDate(a.LA_APPROVAL_DATE),
      layer_updated: isoDate(a.LA_UPDATE_DATE),
      ...common,
    };
  }
  return {
    record_key: `loudoun_plan:${blank(a.PlanNumber) || blank(a.PlanGuid) || `oid${a.OBJECTID}`}`,
    plan_number: blank(a.PlanNumber),
    plan_guid: blank(a.PlanGuid),
    record_url: landmarcUrl(blank(a.PlanGuid)),
    plan_type: blank(a.PlanType),
    plan_status: blank(a.PlanStatus),
    name: blank(a.PlanName),
    description: blank(a.PlanDescription),
    application_date: isoDate(a.PlanApplicationDate),
    ...common,
  };
}

async function collect(layerKey, pnnl, refresh) {
  const layer = LAYERS[layerKey];
  const multipoint = JSON.stringify({ points: pnnl.map((p) => [p.centroid_lon, p.centroid_lat]), spatialReference: { wkid: 4326 } });
  const spatial = await query(layer, {
    where: "1=1", geometry: multipoint, geometryType: "esriGeometryMultipoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
  }, "pnnl", refresh);
  const text = await query(layer, { where: textWhere(layer.text) }, "text", refresh);
  const byOid = new Map();
  for (const f of spatial) byOid.set(f.attributes.OBJECTID, { f, by: ["pnnl_point"] });
  for (const f of text) {
    const hit = byOid.get(f.attributes.OBJECTID);
    if (hit) hit.by.push("text");
    else byOid.set(f.attributes.OBJECTID, { f, by: ["text"] });
  }
  return mergeByKey([...byOid.values()].map(({ f, by }) => toCandidate(layerKey, f, pnnl, by)));
}

// One application can have several outlines. Rows sharing a record key
// become one candidate: outlines joined into a MultiPolygon, object ids,
// PNNL keys and match reasons combined.
function mergeByKey(candidates) {
  const groups = new Map();
  for (const c of candidates) {
    if (!groups.has(c.record_key)) groups.set(c.record_key, []);
    groups.get(c.record_key).push(c);
  }
  return [...groups.values()].map((rows) => {
    const sorted = rows.slice().sort((a, b) => a.object_id - b.object_id);
    const first = sorted[0];
    const oids = sorted.map((r) => r.object_id);
    if (rows.length === 1) return { ...first, object_ids: oids };
    const parts = sorted.filter((r) => r.geojson).flatMap((r) => (r.geojson.type === "Polygon" ? [r.geojson.coordinates] : r.geojson.coordinates));
    const geometry = parts.length ? { type: "MultiPolygon", coordinates: parts } : null;
    const [cx, cy] = geometry ? centroid(geometry) : [null, null];
    const layerUrl = first.source_url.split("/query")[0];
    return {
      ...first,
      object_ids: oids,
      geojson: geometry,
      centroid_lat: geometry ? Math.round(cy * 1e6) / 1e6 : null,
      centroid_lon: geometry ? Math.round(cx * 1e6) / 1e6 : null,
      bbox: geometry ? bbox(geometry).map((v) => Math.round(v * 1e6) / 1e6) : null,
      pnnl_keys: [...new Set(sorted.flatMap((r) => r.pnnl_keys))],
      matched_by: [...new Set(sorted.flatMap((r) => r.matched_by))],
      source_url: `${layerUrl}/query?where=OBJECTID+in+(${oids.join(",")})&outFields=*&f=json`,
    };
  });
}

// The legislative layer carries no plan id; the plans layer lists most
// legislative applications under the same number with one. The rest (all
// from before 2010) are in LandMARC but not in the plans layer, so they
// link to a LandMARC search for their number.
function linkRecords(legislative, plans) {
  const guid = new Map(plans.filter((p) => p.plan_number && p.plan_guid).map((p) => [p.plan_number, p.plan_guid]));
  for (const a of legislative) {
    a.plan_guid = guid.get(a.application_number) || null;
    a.record_url = landmarcUrl(a.plan_guid) || landmarcSearch(a.application_number);
    a.record_link = a.plan_guid ? "record" : a.record_url ? "search" : null;
  }
  return legislative;
}

function summarize(kind, candidates) {
  const count = (fn) => candidates.reduce((m, c) => { const k = fn(c); m[k] = (m[k] || 0) + 1; return m; }, {});
  const dateOf = (c) => c.approval_date || c.application_date;
  return {
    kind,
    rows: candidates.length,
    matched_by: count((c) => c.matched_by.join("+")),
    dated_2019_on: candidates.filter((c) => dateOf(c) && dateOf(c) >= "2019-01-01").length,
    by_type: count((c) => c.application_type || c.plan_type || "(none)"),
    duplicate_keys: candidates.length - new Set(candidates.map((c) => c.record_key)).size,
    with_record_link: candidates.filter((c) => c.record_url).length,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const refresh = args.includes("--refresh");
  const pnnl = buildCandidates(readRows(GPKG)).filter((p) => p.county === "Loudoun");

  const collected = {};
  for (const layerKey of Object.keys(LAYERS)) collected[layerKey] = await collect(layerKey, pnnl, refresh);
  linkRecords(collected.legislative, collected.plans);

  for (const layerKey of Object.keys(LAYERS)) {
    const layer = LAYERS[layerKey];
    const candidates = collected[layerKey];
    console.log(JSON.stringify(summarize(layer.kind, candidates), null, 2));
    if (dryRun) continue;
    runSql(queueSql({
      kind: layer.kind,
      extractedBy: "loudoun-applications.js",
      keyField: "record_key",
      source: { title: layer.title, url: layer.url, publication: "Loudoun County, Office of Mapping and Geographic Information", type: "government_record" },
      candidates,
    }));
  }
  if (dryRun) console.log("dry run: nothing written");
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { esriToGeoJson, toCandidate, mergeByKey, linkRecords, landmarcUrl, landmarcSearch, textWhere, summarize, LAYERS };
