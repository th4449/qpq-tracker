// scripts/ingest/dc-map/project-proposals.js
//
// Phase 2: proposes projects from the facility rows in dc_review_queue
// (PLAN.md section 3, "Proposed groupings"). A proposal is a lead: a
// reviewer accepts, splits or merges it against the application packets.
//
// Units are PNNL features and Prince William's county data center buildings
// and campuses. Two units are proposed as one project only when
//   (a) one lies inside the other's outline: a PNNL building in a PNNL
//       campus, a county building or PNNL site inside a county campus, a
//       county building point inside a PNNL outline;
//   (b) a county building's planning case is the case of exactly one county
//       campus (several campuses can carry one old business-park rezoning,
//       so a shared case never joins campuses);
//   (c) both lie inside one legislative application, use permit or Digital
//       Gateway case whose own
//       name or description says data center and which holds no more than
//       AREA_WIDE_SITES PNNL sites.
// Nothing else joins units: an old rezoning of a business park does not
// make its campuses one project. Every link is kept with its basis.
//
// Units a reviewer has settled are left out: those in an accepted proposal,
// and those in a proposal the reviewer made or renamed on the review map
// (extracted_by review-controls) unless it was rejected.
//
//   node scripts/ingest/dc-map/project-proposals.js [--dry-run]

const { queryJson, queueSql, runSql } = require("./staging");

const AREA_WIDE_SITES = 15;
const LARGE_GROUP = 20;
const KINDS = {
  pnnl: "pnnl_feature",
  loudounApps: "loudoun_legislative_application",
  pwcBuildings: "pwc_dc_building",
  pwcCampuses: "pwc_dc_campus",
  pwcZoning: "pwc_zoning_case",
  pwcPermits: "pwc_use_permit",
  pwcGateway: "pwc_digital_gateway",
};

const SLUG = { Loudoun: "loudoun", "Prince William": "pwc" };

function loadRows() {
  const out = {};
  for (const [name, kind] of Object.entries(KINDS)) {
    out[name] = queryJson(`select coalesce(json_agg(payload order by payload->>'record_key', payload->>'pnnl_key'), '[]') from public.dc_review_queue where kind = '${kind}' and status <> 'rejected'`);
  }
  out.claimed = queryJson(`select coalesce(json_agg(payload), '[]') from public.dc_review_queue
    where kind = 'project_proposal' and status <> 'rejected' and (status = 'accepted' or extracted_by <> 'project-proposals.js')`);
  return out;
}

function propose({ pnnl, loudounApps = [], pwcBuildings = [], pwcCampuses = [], pwcZoning = [], pwcPermits = [], pwcGateway = [], claimed = [] }) {
  // Unit ids carry the county: a PNNL row straddling the line appears once
  // per county and never joins across it.
  const units = new Map();
  const uid = (county, key) => `${county}|${key}`;
  const settled = new Set(claimed.flatMap((p) => [...p.pnnl_keys, ...p.county_building_keys, ...p.county_campus_keys].map((k) => uid(p.county, k))));
  for (const p of pnnl) units.set(uid(p.county, p.pnnl_key), { kind: "pnnl", county: p.county, key: p.pnnl_key, row: p });
  for (const b of pwcBuildings) units.set(uid(b.county, b.record_key), { kind: "county_building", county: b.county, key: b.record_key, row: b });
  for (const c of pwcCampuses) units.set(uid(c.county, c.record_key), { kind: "county_campus", county: c.county, key: c.record_key, row: c });
  for (const u of settled) units.delete(u);

  const parent = new Map([...units.keys()].map((k) => [k, k]));
  const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const links = [];
  const link = (county, a, b, basis, via = null) => {
    const ua = uid(county, a);
    const ub = uid(county, b);
    if (!units.has(ua) || !units.has(ub) || ua === ub) return;
    links.push({ county, a, b, basis, via });
    const ra = find(ua);
    const rb = find(ub);
    if (ra !== rb) parent.set(rb, ra);
  };

  // (a) containment
  for (const p of pnnl) for (const c of p.in_campus || []) link(p.county, c, p.pnnl_key, "inside_pnnl_campus");
  for (const c of pwcCampuses) {
    for (const b of c.building_keys || []) link(c.county, c.record_key, b, "inside_county_campus");
    for (const p of c.pnnl_keys || []) link(c.county, c.record_key, p, "inside_county_campus");
  }
  for (const b of pwcBuildings) for (const p of b.pnnl_keys || []) link(b.county, p, b.record_key, "county_building_in_pnnl_outline");

  // (b) county case numbers
  const campusesByCase = new Map();
  for (const c of pwcCampuses) {
    if (!c.case_number) continue;
    if (!campusesByCase.has(c.case_number)) campusesByCase.set(c.case_number, []);
    campusesByCase.get(c.case_number).push(c);
  }
  for (const b of pwcBuildings) {
    const list = b.planning_case_number ? campusesByCase.get(b.planning_case_number) : null;
    if (list && list.length === 1) link(b.county, list[0].record_key, b.record_key, "same_county_case", b.planning_case_number);
  }

  // (c) a data center application that is not area-wide
  const lineageApps = [...loudounApps, ...pwcZoning, ...pwcPermits, ...pwcGateway]
    .filter((a) => (a.matched_by || []).includes("text") && (a.pnnl_keys || []).length <= AREA_WIDE_SITES);
  for (const a of lineageApps) {
    const inside = [...(a.pnnl_keys || []), ...(a.county_keys || [])];
    for (const k of inside.slice(1)) link(a.county, inside[0], k, "data_center_application", a.record_key);
  }
  const lineageByUnit = new Map();
  for (const a of lineageApps) {
    for (const k of [...(a.pnnl_keys || []), ...(a.county_keys || [])]) {
      const u = uid(a.county, k);
      if (!lineageByUnit.has(u)) lineageByUnit.set(u, new Set());
      lineageByUnit.get(u).add(a.record_key);
    }
  }
  const appsByKey = new Map(lineageApps.map((a) => [a.record_key, a]));
  // Placeholder names in the county fields ("N/A") are not names.
  const named = (v) => (v && !/^\s*(n\/?a|none|tbd|unknown)\s*$/i.test(v) ? v : null);

  // Groups
  const groups = new Map();
  for (const u of units.keys()) {
    const r = find(u);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(u);
  }

  const used = new Set();
  const proposals = [];
  for (const ids of groups.values()) {
    const members = ids.map((u) => units.get(u)).sort((a, b) => a.key.localeCompare(b.key));
    const county = members[0].county;
    const memberKeys = new Set(members.map((m) => m.key));
    const of = (kind) => members.filter((m) => m.kind === kind);
    const pnnlMembers = of("pnnl");
    const buildings = of("county_building");
    const campuses = of("county_campus");
    const groupLinks = links.filter((l) => l.county === county && memberKeys.has(l.a) && memberKeys.has(l.b));
    const lineage = [...new Set(ids.flatMap((u) => [...(lineageByUnit.get(u) || [])]))].sort();
    const caseNumbers = [...new Set([...campuses.map((c) => c.row.case_number), ...buildings.map((b) => b.row.planning_case_number)].filter(Boolean))].sort();

    const pnnlCampus = pnnlMembers.find((m) => m.row.layer === "campus");
    const lineageNamed = lineage.map((k) => appsByKey.get(k)).find((a) => a && (named(a.project_name) || named(a.name)));
    const [name, nameSource] =
      campuses.find((c) => c.row.name) ? [campuses.find((c) => c.row.name).row.name, "county campus layer"]
      : lineageNamed ? [named(lineageNamed.project_name) || named(lineageNamed.name), `application ${lineageNamed.application_number || lineageNamed.record_key}`]
      : pnnlCampus && pnnlCampus.row.name ? [pnnlCampus.row.name, "OpenStreetMap campus"]
      : pnnlMembers.find((m) => m.row.name) ? [pnnlMembers.find((m) => m.row.name).row.name, "OpenStreetMap"]
      : buildings.find((b) => b.row.name) ? [buildings.find((b) => b.row.name).row.name, "county building layer"]
      : [null, null];

    const anchor = caseNumbers[0] || (lineage[0] ? lineage[0].replace(/^[a-z_]+:/, "") : null) || (pnnlCampus ? pnnlCampus.key : null) || members[0].key;
    let key = `${SLUG[county]}:${anchor}`;
    if (used.has(key)) key = `${key}+${members[0].key}`;
    used.add(key);

    const place = campuses[0] ? campuses[0].row.interior_point
      : pnnlCampus ? [pnnlCampus.row.centroid_lon, pnnlCampus.row.centroid_lat]
      : null;
    const pts = members.map((m) => (m.kind === "county_building" ? m.row.geojson && m.row.geojson.coordinates : [m.row.centroid_lon, m.row.centroid_lat])).filter((p) => p && p[0] !== null);
    const [lon, lat] = place || (pts.length ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length] : [null, null]);

    const operators = [...new Set(pnnlMembers.map((m) => m.row.operator).filter(Boolean))].sort();
    const statusCounts = {};
    for (const b of buildings) statusCounts[b.row.building_status || "none"] = (statusCounts[b.row.building_status || "none"] || 0) + 1;
    const flags = [
      ...(operators.length > 1 ? ["operators_differ"] : []),
      ...(members.length > LARGE_GROUP ? ["large_group"] : []),
      ...(!lineage.length && !caseNumbers.length ? ["no_data_center_application_found"] : []),
      ...(!name ? ["no_name"] : []),
    ];

    proposals.push({
      proposal_key: key,
      county,
      name,
      name_source: nameSource,
      lat: lat === null ? null : Math.round(lat * 1e6) / 1e6,
      lon: lon === null ? null : Math.round(lon * 1e6) / 1e6,
      pnnl_keys: pnnlMembers.map((m) => m.key),
      county_building_keys: buildings.map((m) => m.key),
      county_campus_keys: campuses.map((m) => m.key),
      lineage_applications: lineage,
      county_case_numbers: caseNumbers,
      links: groupLinks.map(({ a, b, basis, via }) => ({ a, b, basis, via })),
      operators_osm: operators,
      county_building_status: statusCounts,
      flags,
      rule: "PLAN.md section 3, proposed groupings, 2026-11-02",
      evidence_label: "lead",
      source_url: null,
    });
  }
  return proposals.sort((a, b) => a.proposal_key.localeCompare(b.proposal_key));
}

function summarize(proposals) {
  const count = (fn) => proposals.reduce((m, p) => { for (const k of [].concat(fn(p))) m[k] = (m[k] || 0) + 1; return m; }, {});
  const sizes = proposals.map((p) => p.pnnl_keys.length + p.county_building_keys.length + p.county_campus_keys.length);
  return {
    proposals: proposals.length,
    by_county: count((p) => p.county),
    single_unit: sizes.filter((n) => n === 1).length,
    largest: Math.max(...sizes),
    flags: count((p) => p.flags),
    link_bases: count((p) => [...new Set(p.links.map((l) => l.basis))]),
  };
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const rows = loadRows();
  const proposals = propose(rows);
  console.log(JSON.stringify({ ...summarize(proposals), reviewed_proposals_left_alone: rows.claimed.length }, null, 2));
  if (dryRun) return console.log("dry run: nothing written");
  runSql(queueSql({ kind: "project_proposal", extractedBy: "project-proposals.js", keyField: "proposal_key", source: null, candidates: proposals }));
}

if (require.main === module) main();

module.exports = { propose, summarize, AREA_WIDE_SITES };
