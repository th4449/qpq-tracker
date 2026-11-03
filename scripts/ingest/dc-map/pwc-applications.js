// scripts/ingest/dc-map/pwc-applications.js
//
// Phase 2, county inventory for Prince William (PLAN.md sections 6 and 8).
// Reads official county GIS layers on gisweb.pwcva.gov (no robots.txt; the
// County Mapper disclaimer covers liability only; checked 2026-11-01 and
// 2026-11-02):
//
//   CountyMapper/LandDevelopment/MapServer/10  Data Center Buildings: the
//       county's own tracking layer, inception to occupancy (status, year
//       built, permit case, GFA with its source, planning case)
//   CountyMapper/LandDevelopment/MapServer/11  Data Center Campuses: zoning
//       case, campus name, planned and remaining GFA, project status
//   Planning/Zoning/MapServer/5   Zoning Districts: every approved rezoning
//                                 and proffer amendment case, no dates
//   Planning/Zoning/MapServer/6   Use Permits: SUP and NCU, approval date
//   Planning/Zoning/MapServer/4   Impact Conditions: proffers and conditions
//   Planning/Land_Development/MapServer/4   Planning Pending Cases
//   Planning/PWDigital_Gateway/MapServer/0  Digital Gateway features
//   Planning/Zoning/MapServer/7   Data Center Opportunity Zone Overlay
//
// The server times out on filtered queries under load, and its reprojection
// to WGS84 is slow (48 s against 3 s for the same five rows in one test),
// so each layer is
// downloaded whole in its native NAD83 / Virginia North feet, 1,000 rows a
// request by OBJECTID, one request every two seconds, then converted
// (va-north.js) and filtered here. A planning record is kept when its outline
// holds a site point (a PNNL centroid, a county data center building, or a
// point inside a county campus) or its name mentions a data center. Every
// row goes to dc_review_queue as a pending candidate. No layer names
// applicants or owners; those come from packets in phase 4. Staff reports
// and proffer PDFs link to eservice.pwcgov.org, which sits behind a
// Cloudflare check: the links are kept and not fetched.
//
//   node scripts/ingest/dc-map/pwc-applications.js [--dry-run] [--refresh]
//
// Responses are cached under data/dc-map/raw/pwc-gis/ and reused unless
// --refresh is given.

const fs = require("fs");
const path = require("path");
const { bbox, centroid, interiorPoint, pointInPolygon, roundGeometry } = require("./gpkg");
const { readRows, buildCandidates } = require("./pnnl-atlas");
const { esriToGeoJson } = require("./loudoun-applications");
const { esriToLonLat, WKID } = require("./va-north");
const { queueSql, runSql } = require("./staging");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const CACHE = path.join(ROOT, "data/dc-map/raw/pwc-gis");
const GPKG = path.join(ROOT, "data/dc-map/raw/pnnl/im3_us_data_center_locations.gpkg");
const BASE = "https://gisweb.pwcva.gov/arcgis/rest/services";
const PAGE = 1000;
const PUBLICATION = "Prince William County, Planning Office and Geospatial Technology Services";
// The county's public ePortal (Tyler EnerGov). A case's Attachments tab
// holds its documents (approved ordinance, proffers, staff packets,
// applicant submissions). Patterns checked 2026-11-02 on REZ2018-00008
// (plan) and BLD2017-00581 (permit); each link still needs its own check
// before publication.
const EPORTAL = "https://egcss.pwcgov.org/SelfService#";
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const caseUrl = (id) => { const m = GUID.exec(id || ""); return m ? `${EPORTAL}/plan/${m[0].toLowerCase()}?tab=attachments` : null; };
const permitUrl = (id) => { const m = GUID.exec(id || ""); return m ? `${EPORTAL}/permit/${m[0].toLowerCase()}?tab=attachments` : null; };

const LAYERS = {
  buildings: { kind: "pwc_dc_building", url: `${BASE}/CountyMapper/LandDevelopment/MapServer/10`, title: "Prince William County GIS, Data Center Buildings (CountyMapper/LandDevelopment/MapServer/10)" },
  campuses: { kind: "pwc_dc_campus", url: `${BASE}/CountyMapper/LandDevelopment/MapServer/11`, title: "Prince William County GIS, Data Center Campuses (CountyMapper/LandDevelopment/MapServer/11)" },
  zoning: { kind: "pwc_zoning_case", url: `${BASE}/Planning/Zoning/MapServer/5`, title: "Prince William County GIS, Zoning Districts (Planning/Zoning/MapServer/5)", text: ["ZoningCaseName"], number: "ZoningCaseNumber" },
  permits: { kind: "pwc_use_permit", url: `${BASE}/Planning/Zoning/MapServer/6`, title: "Prince William County GIS, Use Permits (Planning/Zoning/MapServer/6)", text: ["ZoningCaseName"], number: "ZoningCaseNumber" },
  conditions: { kind: "pwc_impact_condition", url: `${BASE}/Planning/Zoning/MapServer/4`, title: "Prince William County GIS, Impact Conditions (Planning/Zoning/MapServer/4)", text: [], number: "ZoningCaseNumber" },
  pending: { kind: "pwc_pending_case", url: `${BASE}/Planning/Land_Development/MapServer/4`, title: "Prince William County GIS, Planning Pending Cases (Planning/Land_Development/MapServer/4)", text: ["PlanningCaseName"], number: "PlanningCaseNumber" },
  gateway: { kind: "pwc_digital_gateway", url: `${BASE}/Planning/PWDigital_Gateway/MapServer/0`, title: "Prince William County GIS, PW Digital Gateway Polygons (Planning/PWDigital_Gateway/MapServer/0)", text: [], number: "ZoningCaseNumber" },
  overlay: { kind: "pwc_overlay", url: `${BASE}/Planning/Zoning/MapServer/7`, title: "Prince William County GIS, Data Center Opportunity Zone Overlay District (Planning/Zoning/MapServer/7)" },
};

const DATA_CENTER = /DATA ?CENTER|DATA ?CTR/i;
// The layer says the county was first zoned in 1958; this case is read as
// that countywide zoning, not a site approval.
const INITIAL_ZONING = "REZ1958-0000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(layer, after) {
  const form = new URLSearchParams({
    where: `OBJECTID > ${after}`, outFields: "*", returnGeometry: "true",
    orderByFields: "OBJECTID", resultRecordCount: String(PAGE), f: "json",
  });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${layer.url}/query`, { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(JSON.stringify(json.error));
      if (json.spatialReference && json.spatialReference.wkid !== WKID) throw new Error(`unexpected spatial reference ${JSON.stringify(json.spatialReference)}`);
      return { retrieved_at: new Date().toISOString(), params: Object.fromEntries(form), response: json };
    } catch (e) {
      if (attempt === 3) throw new Error(`${layer.url}: gave up after 3 attempts (${e.message}); record the gap`);
      console.error(`${layer.kind} after OBJECTID ${after}: ${e.message}; waiting ${attempt * 30} s`);
      await sleep(attempt * 30000);
    }
  }
}

// The whole layer, keyset-paged on OBJECTID.
async function download(layer, refresh) {
  fs.mkdirSync(CACHE, { recursive: true });
  const out = [];
  for (let after = 0; ;) {
    const file = path.join(CACHE, `${layer.kind}-native-after${after}.json`);
    let body;
    if (!refresh && fs.existsSync(file)) {
      body = JSON.parse(fs.readFileSync(file, "utf8"));
    } else {
      body = await fetchPage(layer, after);
      fs.writeFileSync(file, JSON.stringify(body));
      await sleep(2000);
    }
    const features = body.response.features;
    out.push(...features.map((f) => ({ ...f, geometry: esriToLonLat(f.geometry), retrieved_at: body.retrieved_at })));
    if (features.length < PAGE && !body.response.exceededTransferLimit) break;
    if (!features.length) break;
    after = Math.max(...features.map((f) => f.attributes.OBJECTID));
  }
  return out;
}

const isoDate = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString().slice(0, 10));
const blank = (v) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());
const gid = (v) => String(v).replace(/[{}]/g, "").toLowerCase();
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const prefix = (number) => (number ? (number.match(/^[A-Z]+/) || [null])[0] : null);
const sourceUrl = (layer, oid) => `${layer.url}/query?where=OBJECTID%3D${oid}&outFields=*&f=json`;

function shape(feature) {
  const g = feature.geometry;
  if (!g) return null;
  if (g.rings) return esriToGeoJson(g.rings);
  if (typeof g.x === "number") return { type: "Point", coordinates: [g.x, g.y] };
  return null;
}

function placed(geometry) {
  if (!geometry) return { geojson: null, centroid_lat: null, centroid_lon: null, bbox: null };
  const [x, y] = centroid(geometry);
  return {
    geojson: roundGeometry(geometry),
    centroid_lat: round6(y),
    centroid_lon: round6(x),
    bbox: geometry.type === "Point" ? null : bbox(geometry).map(round6),
  };
}

// Points that tie a planning record to a data center: PNNL centroids, the
// county's data center buildings, and a point inside each county campus.
function sitePoints(pnnl, buildings, campuses) {
  return [
    ...pnnl.map((p) => ({ key: p.pnnl_key, source: "pnnl", point: [p.centroid_lon, p.centroid_lat] })),
    ...buildings.filter((b) => b.geojson).map((b) => ({ key: b.record_key, source: "county_building", point: b.geojson.coordinates })),
    ...campuses.filter((c) => c.geojson).map((c) => ({ key: c.record_key, source: "county_campus", point: c.interior_point })),
  ];
}

function buildingCandidate(feature, pnnl) {
  const a = feature.attributes;
  const geometry = shape(feature);
  const outlines = pnnl.filter((p) => p.geojson && p.layer !== "point");
  return {
    record_key: `pwc_dcb:${gid(a.GlobalID)}`,
    county: "Prince William",
    layer: "county_building",
    object_id: a.OBJECTID,
    name: blank(a.BuildingName),
    building_id: blank(a.BuildingID),
    address: blank(a.Address),
    gpin: blank(a.GPIN),
    parcel_id: blank(a.PID),
    building_status: blank(a.BuildingStatus),
    year_built: a.YearBuilt || null,
    occupancy_date: isoDate(a.OCCDate),
    permit_case: blank(a.PermitCase),
    permit_status: blank(a.PermitStatus),
    // County figures, each kept with the field it came from. GFA is gross
    // floor area as the layer states it; GFASource says where the county
    // took it from (proffer, site plan, permit, assessment, or estimated).
    gfa: a.GFA ?? null,
    gfa_source: blank(a.GFASource),
    approved_gfa: a.ApprovedGFA ?? null,
    permitted_gfa: a.PermittedGFA ?? null,
    building_permit_gfa: a.BPGFA ?? null,
    assessed_gfa: a.REATaxedGFA ?? null,
    in_dcoz: blank(a.DCOOD),
    planning_case_number: blank(a.PlanningCaseNumber),
    planning_case_name: blank(a.PlanningCaseName),
    energov_id: blank(a.EnergovID),
    plan_energov_id: blank(a.PlanCaseEnergovID),
    record_url: permitUrl(a.EnergovID),
    case_url: caseUrl(a.PlanCaseEnergovID),
    layer_edited: isoDate(a.LastEditDate),
    ...placed(geometry),
    pnnl_keys: geometry ? outlines.filter((p) => pointInPolygon(geometry.coordinates, p.geojson)).map((p) => p.pnnl_key) : [],
    license: "public-record",
    source_url: sourceUrl(LAYERS.buildings, a.OBJECTID),
    retrieved_at: feature.retrieved_at,
  };
}

function campusCandidate(feature, pnnl) {
  const a = feature.attributes;
  const geometry = shape(feature);
  const inside = geometry ? interiorPoint(geometry) : null;
  return {
    record_key: `pwc_dcc:${gid(a.GlobalID)}`,
    county: "Prince William",
    layer: "county_campus",
    object_id: a.OBJECTID,
    name: blank(a.CampusName),
    case_number: blank(a.CaseNumber),
    case_name: blank(a.CaseName),
    zoning_district: blank(a.ZoningDistrict),
    project_status: blank(a.ProjectStatus),
    planned_gfa: a.PlannedGFA ?? null,
    remaining_gfa: a.RemainingGFA ?? null,
    in_dcoz: blank(a.DCOOD),
    magisterial_district: blank(a.MagistDist),
    gis_acreage: a.GISAcreage ?? null,
    energov_id: blank(a.EnergovID),
    record_url: caseUrl(a.EnergovID),
    layer_edited: isoDate(a.LastEditDate),
    ...placed(geometry),
    interior_point: inside ? inside.map(round6) : null,
    pnnl_keys: geometry ? pnnl.filter((p) => pointInPolygon([p.centroid_lon, p.centroid_lat], geometry)).map((p) => p.pnnl_key) : [],
    license: "public-record",
    source_url: sourceUrl(LAYERS.campuses, a.OBJECTID),
    retrieved_at: feature.retrieved_at,
  };
}

// A planning record (zoning case, use permit, condition, pending case,
// gateway feature): which site points its outline holds, and whether its
// name says data center.
function planningCandidate(layerKey, feature, points) {
  const layer = LAYERS[layerKey];
  const a = feature.attributes;
  const geometry = shape(feature);
  const held = geometry && geometry.type !== "Point" ? points.filter((p) => pointInPolygon(p.point, geometry)) : [];
  const textHit = (layer.text || []).some((f) => DATA_CENTER.test(a[f] || ""));
  const number = blank(a[layer.number]);
  const common = {
    county: "Prince William",
    layer: layerKey,
    object_id: a.OBJECTID,
    application_number: number,
    application_type: null,
    ...placed(geometry),
    pnnl_keys: held.filter((p) => p.source === "pnnl").map((p) => p.key),
    county_keys: held.filter((p) => p.source !== "pnnl").map((p) => p.key),
    matched_by: [...(held.length ? ["site_point"] : []), ...(textHit ? ["text"] : [])],
    license: "public-record",
    source_url: sourceUrl(layer, a.OBJECTID),
    retrieved_at: feature.retrieved_at,
  };
  const key = (tag) => `${tag}:${number || `oid${a.OBJECTID}`}`;
  if (layerKey === "zoning") {
    return {
      record_key: key("pwc_zoning"), ...common, application_type: prefix(number), name: blank(a.ZoningCaseName), zoning_district: blank(a.ZoningDistrict), proffers: blank(a.PROFFERS), energov_id: blank(a.EGOV_CASE_ID), record_url: caseUrl(a.EGOV_CASE_ID), approval_date: null,
      ...(number === INITIAL_ZONING ? { area_wide: true, area_wide_basis: "editorial_inference: case 0000 of 1958, filed by the Board, read as the county's initial zoning, which the layer description dates to 1958" } : {}),
    };
  }
  if (layerKey === "permits") {
    return { record_key: key("pwc_permit"), ...common, application_type: blank(a.UsePermitType) || prefix(number), name: blank(a.ZoningCaseName), approval_date: isoDate(a.DateApproved), expiry_date: isoDate(a.DateExpired), permit_status: blank(a.UsePermitStatus), energov_id: blank(a.EGOV_CaseID), record_url: caseUrl(a.EGOV_CaseID) };
  }
  if (layerKey === "conditions") {
    return { record_key: `pwc_condition:${number || `oid${a.OBJECTID}`}:${blank(a.ConditionType) || "none"}`, ...common, application_type: blank(a.ConditionType), name: null, hyperlink: blank(a.Hyperlink), energov_id: blank(a.EGOV_CaseID), record_url: caseUrl(a.EGOV_CaseID) };
  }
  if (layerKey === "pending") {
    return { record_key: key("pwc_pending"), ...common, application_type: blank(a.PlanningCaseType) || prefix(number), name: blank(a.PlanningCaseName), transmittal_date: isoDate(a.TransmittalDate), staff_report_link: blank(a.StaffReportLink), magisterial_district: blank(a.MagisterialDistrict), energov_id: blank(a.EnergovID), record_url: caseUrl(a.EnergovID) };
  }
  throw new Error(`no planning layer ${layerKey}`);
}

// The Digital Gateway layer holds master zoning plan features (wetlands,
// buffers, ponds, substations, limits of disturbance) for three rezonings.
// One candidate per case: its outline is the union of the "Approximate
// Limits of Disturbance" features, and the other features are counted.
function gatewayCandidates(features, points) {
  const byCase = new Map();
  for (const f of features) {
    const number = blank(f.attributes.ZoningCaseNumber) || "none";
    if (!byCase.has(number)) byCase.set(number, []);
    byCase.get(number).push(f);
  }
  return [...byCase.entries()].map(([number, list]) => {
    const disturbance = list.filter((f) => /limits of disturbance/i.test(f.attributes.FeatureDescription || "") && !/undisturbed/i.test(f.attributes.FeatureDescription || ""))
      .sort((a, b) => a.attributes.OBJECTID - b.attributes.OBJECTID);
    const parts = disturbance.map(shape).filter(Boolean).flatMap((g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates));
    const geometry = parts.length ? { type: "MultiPolygon", coordinates: parts } : null;
    const held = geometry ? points.filter((p) => pointInPolygon(p.point, geometry)) : [];
    const name = blank(list[0].attributes.CaseName);
    const counts = {};
    for (const f of list) counts[f.attributes.FeatureDescription || "none"] = (counts[f.attributes.FeatureDescription || "none"] || 0) + 1;
    const oids = disturbance.map((f) => f.attributes.OBJECTID);
    return {
      record_key: `pwc_gateway:${number}`,
      county: "Prince William",
      layer: "gateway",
      object_ids: oids,
      application_number: number,
      application_type: prefix(number),
      name,
      outline_basis: "union of the Approximate Limits of Disturbance features",
      feature_counts: counts,
      map_reference_links: [...new Set(list.map((f) => blank(f.attributes.MapReferenceLink)).filter(Boolean))].sort(),
      energov_link: blank(list[0].attributes.EnergovID),
      // The layer links the county's staff application; the same id opens
      // the public ePortal.
      record_url: caseUrl(list[0].attributes.EnergovID),
      ...placed(geometry),
      pnnl_keys: held.filter((p) => p.source === "pnnl").map((p) => p.key),
      county_keys: held.filter((p) => p.source !== "pnnl").map((p) => p.key),
      matched_by: ["gateway_layer", ...(DATA_CENTER.test(name || "") ? ["text"] : [])],
      license: "public-record",
      source_url: `${LAYERS.gateway.url}/query?where=OBJECTID+in+(${oids.join(",")})&outFields=*&f=json`,
      retrieved_at: list[0].retrieved_at,
    };
  });
}

function overlayCandidate(feature, points) {
  const a = feature.attributes;
  const geometry = shape(feature);
  const held = geometry ? points.filter((p) => pointInPolygon(p.point, geometry)) : [];
  return {
    record_key: `pwc_overlay:${blank(a.CaseNumber) || `oid${a.OBJECTID}`}`,
    county: "Prince William",
    layer: "overlay",
    object_id: a.OBJECTID,
    application_number: blank(a.CaseNumber),
    application_type: prefix(blank(a.CaseNumber)),
    name: blank(a.CaseName),
    ordinance_number: blank(a.OrdinanceNumber),
    action_date: isoDate(a.ActionDate),
    gis_acreage: a.GISAcreage ?? null,
    case_link: blank(a.Hyperlink1),
    record_url: caseUrl(a.Hyperlink1),
    ...placed(geometry),
    pnnl_keys: held.filter((p) => p.source === "pnnl").map((p) => p.key),
    county_keys: held.filter((p) => p.source !== "pnnl").map((p) => p.key),
    area_wide: true,
    license: "public-record",
    source_url: sourceUrl(LAYERS.overlay, a.OBJECTID),
    retrieved_at: feature.retrieved_at,
  };
}

// One case can have several outlines (zoning districts split by district
// line, permits on several parcels). Rows sharing a record key become one
// candidate, as in the Loudoun loader.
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
    const layerUrl = first.source_url.split("/query")[0];
    const union = (field) => [...new Set(sorted.flatMap((r) => r[field] || []))];
    return {
      ...first,
      ...placed(geometry),
      object_ids: oids,
      // A case's districts can differ by outline; list them all.
      ...(first.zoning_district !== undefined ? { zoning_district: [...new Set(sorted.map((r) => r.zoning_district).filter(Boolean))].join(", ") || null } : {}),
      pnnl_keys: union("pnnl_keys"),
      county_keys: union("county_keys"),
      matched_by: union("matched_by"),
      source_url: `${layerUrl}/query?where=OBJECTID+in+(${oids.join(",")})&outFields=*&f=json`,
    };
  });
}

function summarize(kind, candidates) {
  const count = (fn) => candidates.reduce((m, c) => { const k = fn(c); m[k] = (m[k] || 0) + 1; return m; }, {});
  return {
    kind,
    rows: candidates.length,
    ...(candidates[0] && candidates[0].matched_by ? { matched_by: count((c) => c.matched_by.join("+")) } : {}),
    by_type: count((c) => c.application_type || c.building_status || c.project_status || "(none)"),
    holding_a_pnnl_site: candidates.filter((c) => (c.pnnl_keys || []).length).length,
    duplicate_keys: candidates.length - new Set(candidates.map((c) => c.record_key)).size,
  };
}

async function collect(refresh) {
  const pnnl = buildCandidates(readRows(GPKG)).filter((p) => p.county === "Prince William");
  const raw = {};
  for (const [key, layer] of Object.entries(LAYERS)) {
    raw[key] = await download(layer, refresh);
    console.error(`${layer.kind}: ${raw[key].length} rows`);
  }
  const buildings = raw.buildings.map((f) => buildingCandidate(f, pnnl));
  const campuses = raw.campuses.map((f) => campusCandidate(f, pnnl));
  for (const c of campuses) {
    c.building_keys = buildings.filter((b) => b.geojson && c.geojson && pointInPolygon(b.geojson.coordinates, c.geojson)).map((b) => b.record_key);
  }
  const points = sitePoints(pnnl, buildings, campuses);
  const out = { buildings, campuses, overlay: raw.overlay.map((f) => overlayCandidate(f, points)) };
  out.gateway = gatewayCandidates(raw.gateway, points);
  for (const key of ["zoning", "permits", "pending"]) {
    out[key] = mergeByKey(raw[key].map((f) => planningCandidate(key, f, points)).filter((c) => c.matched_by.length));
  }
  // Conditions carry no name: kept when they hold a site point or belong to
  // a case kept above.
  const kept = new Set([...out.zoning, ...out.permits].map((c) => c.application_number).filter(Boolean));
  out.conditions = mergeByKey(raw.conditions.map((f) => planningCandidate("conditions", f, points))
    .filter((c) => c.matched_by.length || kept.has(c.application_number))
    .map((c) => (c.matched_by.length ? c : { ...c, matched_by: ["case_kept"] })));
  return { pnnl, out };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const refresh = args.includes("--refresh");
  const { out } = await collect(refresh);
  for (const [key, candidates] of Object.entries(out)) {
    const layer = LAYERS[key];
    console.log(JSON.stringify(summarize(layer.kind, candidates), null, 2));
    if (dryRun) continue;
    runSql(queueSql({
      kind: layer.kind,
      extractedBy: "pwc-applications.js",
      keyField: "record_key",
      source: { title: layer.title, url: layer.url, publication: PUBLICATION, type: "government_record" },
      candidates,
    }));
  }
  if (dryRun) console.log("dry run: nothing written");
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { caseUrl, permitUrl, LAYERS, DATA_CENTER, shape, buildingCandidate, campusCandidate, planningCandidate, gatewayCandidates, overlayCandidate, sitePoints, mergeByKey, summarize };
