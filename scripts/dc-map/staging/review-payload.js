// scripts/dc-map/staging/review-payload.js
//
// Writes the review-mode payload for the map page (PLAN.md section 10) from
// the local staging database to data/dc-map/review/payload.json, which is
// gitignored. Every row in it is unverified: proposed projects, PNNL sites
// and county records still in dc_review_queue. The page reads this file only when
// DC_MAP_REVIEW=1 and VERCEL_ENV is unset, and marks every row as a lead.
// No keys, no network: the page never connects to staging itself.
//
//   node scripts/dc-map/staging/review-payload.js

const fs = require("fs");
const path = require("path");
const { queryJson } = require("../../ingest/dc-map/staging");
const { dedupeMoneyLines } = require("../../ingest/dc-map/va-elect-local");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/review/payload.json");

// An application holding more PNNL sites than this is treated as area-wide
// for display (a countywide overlay or ordinance). Review sets the real
// scope (PLAN.md section 3). Application outlines are not drawn and are left
// out of the payload.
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

  // Approvals on record from both counties, in one shape. Prince William's
  // zoning layer carries no dates; its use permits and the overlay do.
  const siteKeys = `coalesce(payload->'pnnl_keys', '[]'::jsonb) || coalesce(payload->'county_keys', '[]'::jsonb)`;
  const areaWide = `(coalesce((payload->>'area_wide')::boolean, false) or jsonb_array_length(payload->'pnnl_keys') > ${AREA_WIDE_SITES})`;
  const applications = queryJson(`
    with c as (
      select payload->>'application_number' as number,
             json_agg(json_build_object('type', payload->>'application_type', 'link', payload->>'hyperlink', 'record_url', payload->>'record_url', 'source_url', payload->>'source_url')
                      order by payload->>'application_type') as conditions
        from dc_review_queue where kind = 'pwc_impact_condition' and status <> 'rejected'
       group by 1
    )
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'kind', kind, 'number', payload->>'application_number',
      'type', payload->>'application_type', 'name', payload->>'name', 'project_name', payload->>'project_name',
      'description', payload->>'description',
      'approval_date', coalesce(payload->>'approval_date', payload->>'action_date'),
      'date_note', case kind when 'pwc_zoning_case' then 'approval date not in the county layer'
                             when 'pwc_digital_gateway' then 'master zoning plan features on the county''s Digital Gateway layer'
                             else null end,
      'status', payload->>'permit_status', 'ordinance_number', payload->>'ordinance_number',
      'zoning_district', payload->>'zoning_district', 'proffers', payload->>'proffers',
      'site_keys', ${siteKeys}, 'matched_by', coalesce(payload->'matched_by', '[]'::jsonb),
      'area_wide_hint', ${areaWide},
      'conditions', coalesce(c.conditions, '[]'::json), 'record_url', payload->>'record_url',
      'record_link', coalesce(payload->>'record_link', case when payload->>'record_url' is not null then 'record' end),
      'source_url', payload->>'source_url', 'retrieved_at', payload->>'retrieved_at', 'evidence_label', 'lead'
    ) order by coalesce(payload->>'approval_date', payload->>'action_date') desc nulls last, payload->>'record_key'), '[]')
    from dc_review_queue q left join c on c.number = q.payload->>'application_number'
          and q.kind in ('pwc_zoning_case', 'pwc_use_permit')
    where kind in ('loudoun_legislative_application', 'pwc_zoning_case', 'pwc_use_permit', 'pwc_digital_gateway', 'pwc_overlay')
      and status <> 'rejected'`);

  const pendingCases = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'number', payload->>'application_number',
      'type', payload->>'application_type', 'name', payload->>'name', 'transmittal_date', payload->>'transmittal_date',
      'staff_report_link', payload->>'staff_report_link', 'record_url', payload->>'record_url', 'site_keys', ${siteKeys},
      'source_url', payload->>'source_url', 'evidence_label', 'lead'
    ) order by payload->>'transmittal_date' desc nulls last), '[]')
    from dc_review_queue where kind = 'pwc_pending_case' and status <> 'rejected'`);

  const countyBuildings = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'name', payload->>'name', 'address', payload->>'address',
      'status', payload->>'building_status', 'year_built', payload->'year_built', 'occupancy_date', payload->>'occupancy_date',
      'permit_case', payload->>'permit_case', 'planning_case', payload->>'planning_case_number',
      'gfa', payload->'gfa', 'gfa_source', payload->>'gfa_source', 'in_dcoz', payload->>'in_dcoz',
      'lat', (payload->>'centroid_lat')::numeric, 'lon', (payload->>'centroid_lon')::numeric,
      'record_url', payload->>'record_url', 'case_url', payload->>'case_url',
      'source_url', payload->>'source_url', 'evidence_label', 'lead'
    ) order by payload->>'name'), '[]')
    from dc_review_queue where kind = 'pwc_dc_building' and status <> 'rejected'`);

  const countyCampuses = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'name', payload->>'name',
      'case_number', payload->>'case_number', 'case_name', payload->>'case_name', 'status', payload->>'project_status',
      'zoning_district', payload->>'zoning_district', 'planned_gfa', payload->'planned_gfa', 'remaining_gfa', payload->'remaining_gfa',
      'in_dcoz', payload->>'in_dcoz', 'geojson', payload->'geojson', 'record_url', payload->>'record_url',
      'source_url', payload->>'source_url', 'evidence_label', 'lead'
    ) order by payload->>'name'), '[]')
    from dc_review_queue where kind = 'pwc_dc_campus' and status <> 'rejected'`);

  // Every status, so the map can show what was accepted, rejected or
  // replaced, and by whom.
  const projects = queryJson(`
    select coalesce(json_agg((payload - 'rule' - 'source_url') || jsonb_build_object(
      'status', status, 'reviewer', reviewer, 'reviewed_at', reviewed_at, 'extracted_by', extracted_by)
      order by payload->>'county', payload->>'name' nulls last), '[]')
    from dc_review_queue where kind = 'project_proposal'`);

  const plans = queryJson(`
    select coalesce(json_agg(json_build_object(
      'key', payload->>'record_key', 'county', payload->>'county', 'number', payload->>'plan_number',
      'type', payload->>'plan_type', 'status', payload->>'plan_status', 'name', payload->>'name',
      'application_date', payload->>'application_date', 'site_keys', payload->'pnnl_keys',
      'record_url', payload->>'record_url', 'source_url', payload->>'source_url', 'evidence_label', 'lead'
    ) order by payload->>'application_date' desc nulls last), '[]')
    from dc_review_queue where kind = 'loudoun_plan' and status <> 'rejected' and jsonb_array_length(payload->'pnnl_keys') > 0`);

  // LandMARC record data for Loudoun applications: description, applicant
  // of record, and the names of the documents on the record.
  const landmarcRecords = queryJson(`
    select coalesce(json_agg(payload - 'county' - 'plan_guid' - 'parcel' order by payload->>'application_number'), '[]')
    from dc_review_queue where kind = 'loudoun_landmarc_record' and status <> 'rejected'`);

  // Applications read as data center applications from their own paperwork.
  const identifications = queryJson(`
    select coalesce(json_agg((payload - 'source_url') || jsonb_build_object('status', status) order by payload->>'application_number'), '[]')
    from dc_review_queue where kind = 'dc_application_identification'`);

  // Signed copy testes read for each data center application's vote.
  const copyTestes = queryJson(`
    select coalesce(json_agg((payload - 'source_url' - 'sha256' - 'county') || jsonb_build_object('status', status) order by payload->>'application_number'), '[]')
    from dc_review_queue where kind = 'loudoun_copy_teste' and status <> 'rejected'`);

  // Disclosure affidavits: organizations, their roles and the sworn
  // answers about Board members. Individuals' names (the people listed
  // under each party, shareholders, the signer) stay in staging. A person
  // reaches the map only through the naming rule below.
  const disclosures = queryJson(`
    select coalesce(json_agg((payload - 'source_url' - 'sha256' - 'county' - 'parties' - 'entities' - 'signer') || jsonb_build_object('status', status)
                             order by payload->>'application_number', payload->>'added_on'), '[]')
    from dc_review_queue where kind = 'loudoun_disclosure' and status <> 'rejected'`);

  // Votes read from signed records other than Loudoun copy testes, and
  // money lines read from filings (scripts/ingest/dc-map/checked-records.js,
  // then the ELECT loader).
  const voteRecords = queryJson(`
    select coalesce(json_agg((payload - 'source_url') || jsonb_build_object('status', status) order by payload->>'date', payload->>'record_key'), '[]')
    from dc_review_queue where kind = 'dc_vote_record' and status <> 'rejected'`);
  const moneyLines = dedupeMoneyLines(queryJson(`
    select coalesce(json_agg((payload - 'source_url') || jsonb_build_object('status', status, 'extracted_by', extracted_by) order by payload->>'date', payload->>'record_key'), '[]')
    from dc_review_queue where kind = 'dc_money_line' and status <> 'rejected'`))
    .map(({ extracted_by, ...line }) => line);

  // Landowners and executives who gave to a supervisor with a recorded data
  // center decision (PLAN.md section 12, item 3). No one else is named.
  const namedIndividuals = queryJson(`
    select coalesce(json_agg(payload || jsonb_build_object('status', status) order by payload->>'name'), '[]')
    from dc_review_queue where kind = 'dc_named_individual' and status <> 'rejected'`);

  // The study's Virginia bills, with each member's recorded position and
  // the governor's action (scripts/ingest/dc-map/state-chains.js).
  const stateDecisions = queryJson(`
    select coalesce(json_agg((payload - 'source_url') || jsonb_build_object('status_review', status) order by payload->>'date'), '[]')
    from dc_review_queue where kind = 'dc_state_decision' and status <> 'rejected'`);

  const payload = {
    mode: "review",
    generated_at: new Date().toISOString(),
    note: "Review mode. Every row is an unverified lead from local staging. Not for publication.",
    counties: ["Loudoun", "Prince William"],
    licenses: ["ODbL-1.0", "public-record"],
    projects,
    sites,
    county_buildings: countyBuildings,
    county_campuses: countyCampuses,
    applications,
    pending_cases: pendingCases,
    plans,
    landmarc_records: landmarcRecords,
    identifications,
    copy_testes: copyTestes,
    disclosures,
    vote_records: voteRecords,
    money_lines: moneyLines,
    named_individuals: namedIndividuals,
    state_decisions: stateDecisions,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload));
  return {
    file: path.relative(ROOT, OUT),
    bytes: fs.statSync(OUT).size,
    projects: projects.length,
    sites: sites.length,
    county_buildings: countyBuildings.length,
    county_campuses: countyCampuses.length,
    applications: applications.length,
    pending_cases: pendingCases.length,
    area_wide_hint: applications.filter((a) => a.area_wide_hint).length,
    plans_holding_a_site: plans.length,
    landmarc_records: landmarcRecords.length,
    identifications: identifications.length,
    copy_testes: copyTestes.length,
    disclosures: disclosures.length,
    vote_records: voteRecords.length,
    money_lines: moneyLines.length,
    named_individuals: namedIndividuals.length,
    state_decisions: stateDecisions.length,
  };
}

if (require.main === module) console.log(JSON.stringify(build(), null, 2));

module.exports = { build, AREA_WIDE_SITES };
