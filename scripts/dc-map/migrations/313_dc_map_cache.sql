-- 313_dc_map_cache.sql
--
-- STATUS: APPLIED TO LOCAL STAGING 2026-11-02. Not applied to production.
-- Staging copy; see 311 for where it goes when applied to production. The
-- refresh_all_stats_caches() body below is production's as of 2026-11-02
-- plus one line; re-read the live body before applying it there.
--
-- Public cache for /data-centers/map (PLAN.md section 10). The page reads
-- the one row of dc_map_cache and nothing else. get_dc_map_compute() keeps
-- only rows that are not 'lead' and carry no open verification key, at
-- every level: project, status, geometry, party, action, vote, money,
-- measure. A child of a dropped row is dropped with it.
--
-- Money appears as project-party money by official, kind and form, never
-- summed across kinds or forms. Each line is dated relative to every vote
-- its recipient cast on the project ("41 days before the vote"). State
-- measures are statewide context and are never added to a project's money.

begin;

create table if not exists public.dc_map_cache (
  id integer primary key default 1 check (id = 1),
  payload jsonb not null,
  refreshed_at timestamptz not null default now()
);
alter table public.dc_map_cache enable row level security;
revoke all on public.dc_map_cache from anon, authenticated;
grant select on public.dc_map_cache to service_role;

-- True when the row carries a verification key that is still open.
create or replace function public.dc_open_tagged(p_table text, p_id uuid)
returns boolean language sql stable set search_path = '' as $f$
  select exists (
    select 1 from public.dc_verification_tags t
    join public.dc_verification_items v on v.key = t.key and v.status = 'open'
    where t.subject_table = p_table and t.subject_id = p_id)
$f$;

create or replace function public.dc_source_json(p_id uuid)
returns jsonb language sql stable set search_path = '' as $f$
  select jsonb_build_object('title', s.title, 'url', s.url, 'publication', s.publication, 'date', s.date)
  from public.sources s where s.id = p_id
$f$;

create or replace function public.get_dc_map_compute()
returns jsonb language sql stable set search_path = 'public', 'pg_temp' set statement_timeout = '0' as $function$
with
proj as (
  select p.* from dc_projects p
  where p.evidence_label <> 'lead' and not dc_open_tagged('dc_projects', p.id)
),
act as (
  -- every public action, with the projects it applies to
  select a.*, ap.project_id as linked_project_id, ap.basis
  from dc_local_actions a
  cross join lateral (
    select a.project_id, null::text as basis where a.scope = 'site'
    union all
    select x.project_id, x.basis from dc_action_projects x
    where a.scope = 'area' and x.action_id = a.id
      and x.evidence_label <> 'lead'
  ) ap
  where a.evidence_label <> 'lead' and not dc_open_tagged('dc_local_actions', a.id)
),
vote as (
  select v.*, e.name as official_name
  from dc_action_votes v join entities e on e.id = v.official_entity_id
  where v.evidence_label <> 'lead' and not dc_open_tagged('dc_action_votes', v.id)
),
money as (
  select m.* from dc_project_party_money m
  where m.evidence_label <> 'lead' and cardinality(m.open_keys) = 0
),
line as (
  select l.* from dc_party_contribution_lines l
  where l.money_kind is not null and l.evidence_label <> 'lead' and cardinality(l.open_keys) = 0
)
select jsonb_build_object(
  'generated_at', now(),
  'counties', jsonb_build_array('Loudoun', 'Prince William'),
  'licenses', coalesce((
    select jsonb_agg(distinct g.license order by g.license)
    from dc_project_geometries g join proj p on p.id = g.project_id
    where g.evidence_label <> 'lead' and not dc_open_tagged('dc_project_geometries', g.id)), '[]'::jsonb),
  'projects', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'slug', p.slug,
      'name', p.name,
      'aliases', to_jsonb(p.aliases),
      'county', p.county,
      'campus_id', p.campus_id,
      'evidence_label', p.evidence_label,
      'stated_mw', case when p.stated_mw is not null
        then jsonb_build_object('value', p.stated_mw, 'source', dc_source_json(p.stated_mw_source_id)) end,
      'stated_sqft', case when p.stated_sqft is not null
        then jsonb_build_object('value', p.stated_sqft, 'source', dc_source_json(p.stated_sqft_source_id)) end,
      'rules_on_acceptance', p.rules_on_acceptance,
      'status', coalesce((
        select jsonb_agg(jsonb_build_object('status', s.status, 'effective_date', s.effective_date,
                 'evidence_label', s.evidence_label, 'source', dc_source_json(s.source_id)) order by s.effective_date)
        from dc_project_status_history s
        where s.project_id = p.id and s.evidence_label <> 'lead' and not dc_open_tagged('dc_project_status_history', s.id)), '[]'::jsonb),
      'geometries', coalesce((
        select jsonb_agg(jsonb_build_object('kind', g.kind, 'geojson', g.geojson, 'centroid', jsonb_build_array(g.centroid_lat, g.centroid_lon),
                 'bbox', to_jsonb(g.bbox), 'license', g.license, 'provenance', g.provenance, 'evidence_label', g.evidence_label))
        from dc_project_geometries g
        where g.project_id = p.id and g.evidence_label <> 'lead' and not dc_open_tagged('dc_project_geometries', g.id)), '[]'::jsonb),
      'parties', coalesce((
        select jsonb_agg(jsonb_build_object('entity_id', pp.entity_id, 'name', e.name, 'entity_type', e.type, 'role', pp.role,
                 'via', ve.name, 'start_date', pp.start_date, 'end_date', pp.end_date,
                 'evidence_label', pp.evidence_label, 'source', dc_source_json(pp.source_id)) order by pp.role, e.name)
        from dc_project_parties pp
        join entities e on e.id = pp.entity_id
        left join dc_project_parties vp on vp.id = pp.via_party_id
        left join entities ve on ve.id = vp.entity_id
        where pp.project_id = p.id and pp.evidence_label <> 'lead' and not dc_open_tagged('dc_project_parties', pp.id)
          -- an officer is shown only when the party it serves is shown
          and (pp.via_party_id is null or (vp.evidence_label <> 'lead' and not dc_open_tagged('dc_project_parties', vp.id)))), '[]'::jsonb),
      'actions', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'action_type', a.action_type,
                 'scope', a.scope, 'basis', a.basis, 'document_number', a.document_number, 'application_number', a.application_number,
                 'acceptance_date', a.acceptance_date, 'action_date', a.action_date, 'outcome', a.outcome,
                 'discretionary', a.discretionary, 'record_kind', a.record_kind, 'evidence_label', a.evidence_label,
                 'source', dc_source_json(a.minutes_source_id),
                 'votes', coalesce((
                   select jsonb_agg(jsonb_build_object('official_entity_id', v.official_entity_id, 'name', v.official_name,
                            'vote', v.vote, 'moved', v.moved, 'seconded', v.seconded, 'party', v.party, 'district', v.district,
                            'locator', v.locator, 'evidence_label', v.evidence_label) order by v.official_name)
                   from vote v where v.action_id = a.id), '[]'::jsonb)) order by a.action_date)
        from act a where a.linked_project_id = p.id), '[]'::jsonb),
      'money', coalesce((
        select jsonb_agg(jsonb_build_object('official_entity_id', m.official_entity_id, 'official_name', oe.name,
                 'money_kind', m.money_kind, 'form', m.form, 'amount', m.amount, 'n', m.n,
                 'first_date', m.first_date, 'last_date', m.last_date, 'evidence_label', m.evidence_label,
                 'lines', coalesce((
                   select jsonb_agg(jsonb_build_object('date', l.contribution_date, 'amount', l.amount,
                            'contributor', ce.name, 'committee', l.committee_name, 'committee_kind', l.committee_kind,
                            'report_id', l.report_id, 'schedule', l.schedule, 'line_id', l.line_id,
                            'relative', coalesce((
                              select jsonb_agg(jsonb_build_object('action_id', a.id, 'action_date', a.action_date,
                                       'vote', v.vote, 'days_before', a.action_date - l.contribution_date) order by a.action_date)
                              from act a join vote v on v.action_id = a.id and v.official_entity_id = l.official_entity_id
                              where a.linked_project_id = p.id and a.discretionary), '[]'::jsonb)) order by l.contribution_date)
                   from line l left join entities ce on ce.id = l.contributor_entity_id
                   where l.project_id = m.project_id and l.official_entity_id is not distinct from m.official_entity_id
                     and l.money_kind = m.money_kind and l.form = m.form), '[]'::jsonb))
               order by oe.name, m.money_kind, m.form)
        from money m left join entities oe on oe.id = m.official_entity_id
        where m.project_id = p.id and m.official_entity_id is not null), '[]'::jsonb),
      'measures', coalesce((
        select jsonb_agg(jsonb_build_object('outcome_id', ml.outcome_id, 'title', o.title, 'status', o.status, 'date', o.date,
                 'basis', ml.basis, 'evidence_label', ml.evidence_label, 'source', dc_source_json(ml.source_id)) order by o.date)
        from dc_project_measure_links ml join policy_outcomes o on o.id = ml.outcome_id
        where ml.project_id = p.id and ml.evidence_label <> 'lead' and not dc_open_tagged('dc_project_measure_links', ml.id)), '[]'::jsonb)
    ) order by p.county, p.name)
    from proj p), '[]'::jsonb)
)
$function$;

create or replace function public.refresh_dc_map_cache()
returns void language plpgsql set search_path = 'public', 'pg_temp' set statement_timeout = '0' as $function$
begin
  insert into dc_map_cache (id, payload, refreshed_at)
  values (1, get_dc_map_compute(), now())
  on conflict (id) do update set payload = excluded.payload, refreshed_at = now();
end;
$function$;

create or replace function public.refresh_all_stats_caches()
returns void language plpgsql set search_path = 'public', 'extensions', 'pg_temp' set statement_timeout = '0' as $function$
begin
  perform refresh_homepage_stats_cache();
  perform refresh_entity_profile_stats_cache();
  perform refresh_policy_event_spending_cache();
  perform refresh_page_payload_caches();
  perform refresh_data_center_study_cache();
  perform refresh_dc_map_cache();
end;
$function$;

revoke execute on function public.dc_open_tagged(text, uuid), public.dc_source_json(uuid),
  public.get_dc_map_compute(), public.refresh_dc_map_cache() from public, anon, authenticated;
grant execute on function public.dc_open_tagged(text, uuid), public.dc_source_json(uuid),
  public.get_dc_map_compute(), public.refresh_dc_map_cache() to service_role;

commit;
