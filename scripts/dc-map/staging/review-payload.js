// scripts/dc-map/staging/review-payload.js
//
// Writes the review-mode payload for the map page (PLAN.md section 10) from
// the local staging database to data/dc-map/review/payload.json, which is
// gitignored. Every row in it is unverified: PNNL sites and county records
// still in dc_review_queue. The page reads this file only when
// DC_MAP_REVIEW=1 and VERCEL_ENV is unset, and marks every row as a lead.
// No keys, no network: the page never connects to staging itself.
//
//   node scripts/dc-map/staging/review-payload.js

const fs = require("fs");
const path = require("path");
const { queryJson } = require("../../ingest/dc-map/staging");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/review/payload.json");

// An application holding more PNNL sites than this is treated as area-wide
// for display (a countywide overlay or ordinance), and its outline is left
// out of the payload. Review sets the real scope (PLAN.md section 3).
const AREA_WIDE_SITES = 15;

function build() {
  const sites = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'pnnl_key', 'layer', payload->>'layer', 'county', payload->>'county',
      'name', payload->>'name', 'operator', payload->>'operator', 'ref', payload->>'ref',
      'footprint_sqft', (payload->>'footprint_sqft')::numeric,
      'lat', (payload->>'centroid_lat')::numeric, 'lon', (payload->>'centroid_lon')::numeric,
      'geojson', case when payload->>'layer' = 'point' then null else payload->'geojson' end,
      'in_campus', payload->'in_campus', 'buildings', coalesce(payload->'buildings', '[]'::jsonb),
      'license', payload->>'license', 'status', status, 'evidence_label', 'lead'
    ) order by payload->>'county', payload->>'layer', payload->>'name'), '[]')
    from dc_review_queue where kind = 'pnnl_feature' and status <> 'rejected'`);

  const applications = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'number', payload->>'application_number',
      'type', payload->>'application_type', 'name', payload->>'name', 'project_name', payload->>'project_name',
      'description', payload->>'description', 'approval_date', payload->>'approval_date',
      'site_keys', payload->'pnnl_keys', 'matched_by', payload->'matched_by',
      'area_wide_hint', jsonb_array_length(payload->'pnnl_keys') > ${AREA_WIDE_SITES},
      'geojson', case when jsonb_array_length(payload->'pnnl_keys') > ${AREA_WIDE_SITES} then null else payload->'geojson' end,
      'source_url', payload->>'source_url', 'retrieved_at', payload->>'retrieved_at', 'evidence_label', 'lead'
    ) order by payload->>'approval_date' desc nulls last), '[]')
    from dc_review_queue where kind = 'loudoun_legislative_application' and status <> 'rejected'`);

  const plans = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'number', payload->>'plan_number',
      'type', payload->>'plan_type', 'status', payload->>'plan_status', 'name', payload->>'name',
      'application_date', payload->>'application_date', 'site_keys', payload->'pnnl_keys',
      'source_url', payload->>'source_url', 'evidence_label', 'lead'
    ) order by payload->>'application_date' desc nulls last), '[]')
    from dc_review_queue where kind = 'loudoun_plan' and status <> 'rejected' and jsonb_array_length(payload->'pnnl_keys') > 0`);

  const payload = {
    mode: "review",
    generated_at: new Date().toISOString(),
    note: "Review mode. Every row is an unverified lead from local staging. Not for publication.",
    counties: ["Loudoun", "Prince William"],
    licenses: ["ODbL-1.0", "public-record"],
    sites,
    applications,
    plans,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload));
  return {
    file: path.relative(ROOT, OUT),
    bytes: fs.statSync(OUT).size,
    sites: sites.length,
    applications: applications.length,
    area_wide_hint: applications.filter((a) => a.area_wide_hint).length,
    plans_holding_a_site: plans.length,
  };
}

if (require.main === module) console.log(JSON.stringify(build(), null, 2));

module.exports = { build, AREA_WIDE_SITES };
