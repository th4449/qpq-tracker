-- scripts/dc-map/staging/check-311-313.sql
--
-- Checks migrations 311 to 313 on the local staging database. Loads
-- fixtures inside one transaction, asserts, and rolls everything back.
-- Run from the repo root (it reads src/lib/dc-map/money-kind-cases.json):
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--     -v ON_ERROR_STOP=1 -f scripts/dc-map/staging/check-311-313.sql
--
-- Any failed assertion raises and stops the script. The last line printed
-- is "dc-map checks passed".

\set cases `cat src/lib/dc-map/money-kind-cases.json`
\set ON_ERROR_STOP 1
begin;
select set_config('dc.cases', :'cases', true);

-- 1. Money kinds match the TypeScript classifier ------------------------------

do $$
declare bad text;
begin
  select string_agg(format('%s %s -> %s, expected %s', c->>'class', c->'roles', k, c->>'expected'), '; ') into bad
  from jsonb_array_elements(current_setting('dc.cases')::jsonb) c,
       lateral (select public.dc_money_kind(c->>'class',
                  case when jsonb_typeof(c->'roles') = 'array'
                       then array(select jsonb_array_elements_text(c->'roles')) end) as k) x
  where k is distinct from c->>'expected';
  if bad is not null then raise exception 'money kind mismatch: %', bad; end if;
end $$;

-- 2. Constraints refuse bad rows ----------------------------------------------

create function pg_temp.expect_refused(p_sql text, p_what text) returns void language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when check_violation or not_null_violation or foreign_key_violation or insufficient_privilege then
    return;
  end;
  raise exception 'not refused: %', p_what;
end $f$;

insert into sources (id, title, url, type) values
  ('00000000-0000-0000-0000-00000000a001', 'Fixture ordinance', 'https://example.org/dc-check/ord', 'government_record'),
  ('00000000-0000-0000-0000-00000000a002', 'Fixture report', 'https://example.org/dc-check/report', 'filing');
insert into entities (id, name, type) values
  ('00000000-0000-0000-0000-00000000e001', 'DC Check Official A', 'person'),
  ('00000000-0000-0000-0000-00000000e002', 'DC Check Official B', 'person'),
  ('00000000-0000-0000-0000-00000000e003', 'DC Check Official C', 'person'),
  ('00000000-0000-0000-0000-00000000e004', 'DC Check Developer LLC', 'organization'),
  ('00000000-0000-0000-0000-00000000e005', 'DC Check Landowner', 'person'),
  ('00000000-0000-0000-0000-00000000e006', 'DC Check Officer', 'person'),
  ('00000000-0000-0000-0000-00000000e007', 'DC Check Union Local', 'organization'),
  ('00000000-0000-0000-0000-00000000e008', 'DC Check Lead Person', 'person'),
  ('00000000-0000-0000-0000-00000000e009', 'DC Check Stranger', 'person');
insert into policy_outcomes (id, title, type, status, date) values
  ('00000000-0000-0000-0000-00000000f001', 'DC Check statute', 'legislation', 'enacted', '2024-07-01');

select pg_temp.expect_refused($$insert into dc_projects (slug, name, county, stated_mw) values ('x1', 'x', 'Loudoun', 300)$$, 'MW without a source');
select pg_temp.expect_refused($$insert into dc_projects (slug, name, county) values ('x2', 'x', 'Fairfax')$$, 'county outside the pilot');
select pg_temp.expect_refused($$insert into dc_identity_merges (left_ref, right_ref, identifier_1, decision, reviewer, decided_at) values ('a', 'b', 'name:x', 'merge', 'r', now())$$, 'merge on one identifier');
select pg_temp.expect_refused($$insert into dc_identity_merges (left_ref, right_ref, decision) values ('a', 'b', 'distinct')$$, 'unreviewed distinct');
select pg_temp.expect_refused($$insert into dc_review_queue (kind, payload, extracted_by, promoted_to) values ('vote', '{}', 'llm', '{"table":"dc_action_votes"}')$$, 'promotion before review');
select pg_temp.expect_refused($$insert into dc_local_contributions (report_id, schedule, line_id, committee_code, committee_name, contributor_name, amount, form, contribution_date) values ('r', 'A', 'l', 'CC', 'c', 'x', 1, 'in_kind', '2024-01-01')$$, 'Schedule A in kind');
select pg_temp.expect_refused($$insert into dc_verification_items (key, question, status) values ('x', 'q', 'resolved')$$, 'resolved without resolution');

insert into dc_projects (id, slug, name, county, evidence_label) values
  ('00000000-0000-0000-0000-00000000b001', 'dc-check-p1', 'DC Check Project 1', 'Prince William', 'documented'),
  ('00000000-0000-0000-0000-00000000b002', 'dc-check-p2', 'DC Check Project 2 (lead)', 'Prince William', 'lead'),
  ('00000000-0000-0000-0000-00000000b003', 'dc-check-p3', 'DC Check Project 3 (open key)', 'Loudoun', 'documented');
insert into dc_verification_tags (key, subject_table, subject_id) values
  ('vega-bloc', 'dc_projects', '00000000-0000-0000-0000-00000000b003');

select pg_temp.expect_refused($$insert into dc_project_geometries (project_id, kind, geojson, provenance, license) values ('00000000-0000-0000-0000-00000000b001', 'point', '{"type":"Point","coordinates":[0,0]}', 'pnnl', 'public-record')$$, 'PNNL geometry outside ODbL');
select pg_temp.expect_refused($$insert into dc_local_actions (body, action_type, scope, title, action_date, outcome, discretionary, record_kind) values ('pwc_bocs', 'rezoning', 'site', 't', '2024-01-01', 'approved', true, 'signed_document')$$, 'site action with no project');
select pg_temp.expect_refused($$insert into dc_local_actions (project_id, body, action_type, scope, title, action_date, outcome, discretionary, record_kind, minutes_source_id, evidence_label) values ('00000000-0000-0000-0000-00000000b001', 'pwc_bocs', 'rezoning', 'site', 't', '2024-01-01', 'approved', true, 'action_report', '00000000-0000-0000-0000-00000000a001', 'documented')$$, 'documented vote from an action report');
select pg_temp.expect_refused($$insert into dc_local_actions (project_id, body, action_type, scope, title, action_date, outcome, discretionary, record_kind) values ('00000000-0000-0000-0000-00000000b001', 'loudoun_bos', 'by_right_site_plan', 'site', 't', '2024-01-01', 'approved', true, 'signed_document')$$, 'by-right site plan marked discretionary');
select pg_temp.expect_refused($$insert into dc_project_parties (project_id, entity_id, role) values ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e006', 'officer')$$, 'officer with no party entity');

-- 3. Fixtures for the cache ---------------------------------------------------

insert into dc_project_status_history (project_id, status, effective_date, source_id, evidence_label) values
  ('00000000-0000-0000-0000-00000000b001', 'approved', '2023-12-13', '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000b001', 'voided', '2025-09-15', null, 'lead');
insert into dc_project_geometries (project_id, kind, geojson, centroid_lat, centroid_lon, provenance, license, source_id, evidence_label) values
  ('00000000-0000-0000-0000-00000000b001', 'campus', '{"type":"Point","coordinates":[-77.6,38.8]}', 38.8, -77.6, 'pnnl', 'ODbL-1.0', '00000000-0000-0000-0000-00000000a002', 'documented');

insert into dc_project_parties (id, project_id, entity_id, role, via_party_id, source_id, evidence_label) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e004', 'applicant', null, '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e004', 'developer', null, '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e005', 'landowner', null, '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e006', 'officer', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000c005', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e007', 'union', null, '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-00000000c006', '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000e008', 'consultant', null, null, 'lead');

insert into dc_official_committees (id, official_entity_id, committee_code, committee_name, kind, start_date, basis, source_id, evidence_label) values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000e001', 'CC-CHECK-A', 'Friends of A', 'supervisor', '2019-01-01', 'filing names candidate', '00000000-0000-0000-0000-00000000a002', 'documented'),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000e002', 'CC-CHECK-B', 'B for Supervisor', 'supervisor', '2019-01-01', 'filing names candidate', '00000000-0000-0000-0000-00000000a002', 'partial');

insert into dc_local_contributions (id, report_id, schedule, line_id, committee_code, committee_name, contributor_name, contributor_class, contributor_entity_id, amount, form, contribution_date) values
  ('00000000-0000-0000-0000-000000001001', 'R1', 'A', 'L1', 'CC-CHECK-A', 'Friends of A', 'DC Check Developer LLC', 'organization', '00000000-0000-0000-0000-00000000e004', 10000, 'cash', '2023-11-01'),
  ('00000000-0000-0000-0000-000000001002', 'R1', 'A', 'L2', 'CC-CHECK-A', 'Friends of A', 'DC Check Landowner', 'individual', '00000000-0000-0000-0000-00000000e005', 5000, 'cash', '2023-06-01'),
  ('00000000-0000-0000-0000-000000001003', 'R2', 'A', 'L3', 'CC-CHECK-B', 'B for Supervisor', 'DC Check Officer', 'individual', '00000000-0000-0000-0000-00000000e006', 1000, 'cash', '2023-10-01'),
  ('00000000-0000-0000-0000-000000001004', 'R1', 'B', 'L4', 'CC-CHECK-A', 'Friends of A', 'DC Check Union Local', 'union', '00000000-0000-0000-0000-00000000e007', 55000, 'in_kind', '2023-03-27'),
  ('00000000-0000-0000-0000-000000001005', 'R1', 'A', 'L5', 'CC-CHECK-A', 'Friends of A', 'DC Check Lead Person', 'individual', '00000000-0000-0000-0000-00000000e008', 700, 'cash', '2023-07-01'),
  ('00000000-0000-0000-0000-000000001006', 'R3', 'A', 'L6', 'CC-CHECK-A', 'Friends of A', 'DC Check Landowner', 'individual', '00000000-0000-0000-0000-00000000e005', 300, 'cash', '2023-08-01'),
  ('00000000-0000-0000-0000-000000001007', 'R1', 'A', 'L7', 'CC-CHECK-A', 'Friends of A', 'DC Check Stranger', 'individual', '00000000-0000-0000-0000-00000000e009', 900, 'cash', '2023-09-01'),
  ('00000000-0000-0000-0000-000000001008', 'R4', 'A', 'L8', 'CC-CHECK-A', 'Friends of A', 'DC Check Developer LLC', 'organization', '00000000-0000-0000-0000-00000000e004', 10000, 'cash', '2024-02-01');
insert into dc_verification_tags (key, subject_table, subject_id) values
  ('pwc-board-money-period', 'dc_local_contributions', '00000000-0000-0000-0000-000000001006');

insert into dc_local_actions (id, project_id, body, action_type, scope, title, document_number, action_date, outcome, discretionary, record_kind, minutes_source_id, evidence_label) values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-00000000b001', 'pwc_bocs', 'rezoning', 'site', 'DC Check rezoning', 'Ord. 99-01', '2023-12-13', 'approved', true, 'signed_document', '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-000000002002', null, 'pwc_bocs', 'zoning_text_amendment', 'area', 'DC Check overlay change', 'Ord. 99-02', '2024-06-11', 'adopted', true, 'signed_document', '00000000-0000-0000-0000-00000000a001', 'documented'),
  ('00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-00000000b001', 'pwc_bocs', 'proffer_amendment', 'site', 'DC Check lead action', null, '2024-01-09', 'approved', true, 'action_report', null, 'lead');
insert into dc_action_projects (action_id, project_id, basis, source_id, evidence_label) values
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-00000000b001', 'inside_boundary', '00000000-0000-0000-0000-00000000a001', 'documented');
insert into dc_action_votes (action_id, official_entity_id, vote, moved, party, district, source_id, locator, evidence_label) values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-00000000e001', 'yes', true, 'D', 'Potomac', '00000000-0000-0000-0000-00000000a001', 'p. 2', 'documented'),
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-00000000e002', 'no', false, 'R', 'Coles', '00000000-0000-0000-0000-00000000a001', 'p. 2', 'documented'),
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-00000000e003', 'absent', false, null, null, null, null, 'lead');
insert into dc_project_measure_links (project_id, outcome_id, basis, source_id, evidence_label) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000f001', 'covered_by_statute', '00000000-0000-0000-0000-00000000a001', 'documented');

-- 4. The views and the cache --------------------------------------------------

do $$
declare
  n int;
  p jsonb;
  m jsonb;
begin
  -- the stranger has no role, so is not project-party money
  select count(*) into n from dc_party_contribution_lines where contributor_entity_id = '00000000-0000-0000-0000-00000000e009';
  if n <> 0 then raise exception 'a contributor with no role became project-party money'; end if;

  -- the developer's two roles give one line per contribution, not two
  select count(*) into n from dc_party_contribution_lines where contributor_entity_id = '00000000-0000-0000-0000-00000000e004';
  if n <> 2 then raise exception 'developer lines: expected 2, got %', n; end if;

  perform refresh_dc_map_cache();
  select payload into p from dc_map_cache where id = 1;

  if (select array_agg(x->>'slug') from jsonb_array_elements(p->'projects') x) <> array['dc-check-p1'] then
    raise exception 'cache projects: expected only dc-check-p1, got %', p->'projects';
  end if;
  p := p->'projects'->0;

  if jsonb_array_length(p->'status') <> 1 then raise exception 'lead status reached the cache'; end if;
  if jsonb_array_length(p->'actions') <> 2 then raise exception 'actions: expected site and area, got %', jsonb_array_length(p->'actions'); end if;
  if jsonb_array_length(p->'actions'->0->'votes') <> 2 then raise exception 'lead vote reached the cache'; end if;
  if (select count(*) from jsonb_array_elements(p->'parties') x where x->>'role' = 'consultant') <> 0 then
    raise exception 'lead party reached the cache';
  end if;
  if (select x->>'via' from jsonb_array_elements(p->'parties') x where x->>'role' = 'officer') <> 'DC Check Developer LLC' then
    raise exception 'officer is not shown with the party it serves';
  end if;

  -- money: corporate cash 20,000 (two lines), union in kind 55,000, B's
  -- executive money partial; A's landowner money is held back whole because
  -- one of its lines carries an open key
  select jsonb_object_agg(x->>'official_name' || '/' || (x->>'money_kind') || '/' || (x->>'form'), x) into m
  from jsonb_array_elements(p->'money') x;
  if (select array_agg(k order by k) from jsonb_object_keys(m) k) <>
     array['DC Check Official A/corporate/cash', 'DC Check Official A/union/in_kind', 'DC Check Official B/executive_personal/cash'] then
    raise exception 'money groups: %', (select array_agg(k) from jsonb_object_keys(m) k);
  end if;
  if (m->'DC Check Official A/corporate/cash'->>'amount')::numeric <> 20000 then raise exception 'corporate amount wrong'; end if;
  if (m->'DC Check Official B/executive_personal/cash'->>'evidence_label') <> 'partial' then raise exception 'chain label not weakest'; end if;
  if exists (select 1 from jsonb_array_elements(p->'money') x, jsonb_object_keys(x) k where k ~* 'total') then
    raise exception 'money carries a total field';
  end if;

  -- timing relative to A's yes vote on Dec 13, 2023
  if (select array_agg((r->>'days_before')::int order by (r->>'days_before')::int)
      from jsonb_array_elements(m->'DC Check Official A/corporate/cash'->'lines') l, jsonb_array_elements(l->'relative') r) <> array[-50, 42] then
    raise exception 'relative days wrong: %', m->'DC Check Official A/corporate/cash'->'lines';
  end if;

  if p->'geometries'->0->>'license' <> 'ODbL-1.0' then raise exception 'geometry license missing'; end if;
  if jsonb_array_length(p->'measures') <> 1 then raise exception 'measure link missing'; end if;
end $$;

-- 5. Nothing is open to anon --------------------------------------------------

set local role anon;
select pg_temp.expect_refused('select * from dc_projects', 'anon read dc_projects');
select pg_temp.expect_refused('select * from dc_map_cache', 'anon read dc_map_cache');
select pg_temp.expect_refused('select * from dc_project_party_money', 'anon read dc_project_party_money');
select pg_temp.expect_refused('select get_dc_map_compute()', 'anon run get_dc_map_compute');
select pg_temp.expect_refused('select refresh_dc_map_cache()', 'anon run refresh_dc_map_cache');
reset role;

rollback;
\echo dc-map checks passed
