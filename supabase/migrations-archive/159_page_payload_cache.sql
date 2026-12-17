-- 159_page_payload_cache.sql
--
-- Measured on production 2026-09-10 after deploy: get_think_tank_data()
-- takes 23.7 s and get_revolving_door(150) 12.2 s per call, and both pages
-- are force-dynamic, so every uncached request paid that (cold hits of 27 s
-- and 43 s). That is the shape of the 2026-08-06 /policy incident. Both
-- payloads change only when an ingest runs, so they join the site's cache
-- pattern (homepage_stats_cache, sector_page_cache, spending_cache): a
-- small keyed table, refreshed by the nightly pg_cron job and best-effort
-- by the ingest scripts, read by the page RPCs with a compute fallback so
-- an empty cache never breaks a page.
--
-- The revolving-door compute also drops its per-lobbyist client subquery
-- (150 scans of the filtered position set) for one grouped pass.

create table if not exists public.page_payload_cache (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- No policy: the pages read through the service role.
alter table public.page_payload_cache enable row level security;

-- ---------------------------------------------------------------------------
-- Think tanks: the migration 156 body, renamed to the compute function.
-- ---------------------------------------------------------------------------
create or replace function public.get_think_tank_data_compute()
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  result jsonb;
begin
  with think_tanks as (
    select id, name, type, description, sectors, metadata, external_ids
    from entities
    where type = 'think_tank' or 'think_tanks' = any(coalesce(sectors, '{}'::text[]))
  ),
  grants as (
    select r.source_entity_id as donor_id, r.target_entity_id as tt_id,
           (r.metadata->>'amount')::numeric as amount,
           r.metadata->>'tax_year' as tax_year
    from relationships r
    join think_tanks tt on tt.id = r.target_entity_id
    where r.relationship_type = 'gave_money_to'
      and r.metadata->>'source_type' = 'irs_990_schedule_i'
      and coalesce(r.metadata->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  estimates as (
    select d.donor_id, d.recipient_id as tt_id, d.amount,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then 'press_estimate' else 'tracked_donation' end as source
    from donations d
    join think_tanks tt on tt.id = d.recipient_id
  ),
  funding as (
    select donor_id, tt_id, amount, 'irs_990_schedule_i'::text as source, tax_year from grants
    union all
    select donor_id, tt_id, amount, source, null from estimates
  ),
  donor_entities as (
    select distinct on (e.id) e.id, e.name, e.type
    from entities e
    join funding f on f.donor_id = e.id
  ),
  tt_summaries as (
    select
      tt.id, tt.name, tt.description, tt.sectors,
      coalesce(tt.external_ids->>'ein', tt.metadata->>'ein') as ein,
      coalesce(
        nullif(tt.metadata->>'latest_total_revenue', '')::numeric,
        nullif(tt.metadata->>'pp_total_revenue', '')::numeric,
        nullif(tt.metadata->>'total_revenue', '')::numeric) as revenue_990,
      coalesce(tt.metadata->>'latest_filing_year', tt.metadata->>'pp_tax_year', tt.metadata->>'tax_period') as revenue_year,
      coalesce((select sum(g.amount) from grants g where g.tt_id = tt.id), 0) as schedule_i_total,
      (select count(*) from grants g where g.tt_id = tt.id) as schedule_i_grants,
      (select min(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_from,
      (select max(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_to,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'press_estimate'), 0) as estimated_funding,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'tracked_donation'), 0) as tracked_donations,
      (select count(distinct f.donor_id) from funding f where f.tt_id = tt.id) as funder_count
    from think_tanks tt
  ),
  policy_rels as (
    select r.source_entity_id as tt_id, tt.name as tt_name,
           po.id as outcome_id, po.title as outcome_title, po.status as outcome_status,
           r.description
    from relationships r
    join think_tanks tt on tt.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where r.target_outcome_id is not null
  ),
  funder_agg as (
    select de.id, de.name, de.type,
           coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) as grants_total,
           coalesce(sum(f.amount) filter (where f.source = 'press_estimate'), 0) as estimated_total,
           coalesce(sum(f.amount) filter (where f.source = 'tracked_donation'), 0) as donations_total,
           jsonb_agg(jsonb_build_object(
             'name', tt.name, 'id', tt.id, 'amount', f.amount, 'source', f.source, 'tax_year', f.tax_year
           ) order by f.amount desc) as think_tanks_funded
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.id, de.name, de.type
    order by coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) desc,
             coalesce(sum(f.amount) filter (where f.source <> 'irs_990_schedule_i'), 0) desc
    limit 100
  ),
  chains as (
    select de.name as funder_name, de.id as funder_id, tt.name as tt_name, tt.id as tt_id,
           f.source, sum(f.amount) as amount,
           coalesce((
             select jsonb_agg(distinct jsonb_build_object(
               'outcomeTitle', pr.outcome_title, 'outcomeId', pr.outcome_id, 'outcomeStatus', pr.outcome_status))
             from policy_rels pr where pr.tt_id = tt.id
           ), '[]'::jsonb) as policy_links
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.name, de.id, tt.name, tt.id, f.source
    order by amount desc
    limit 300
  )
  select jsonb_build_object(
    'thinkTanks', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description, 'sectors', sectors, 'ein', ein,
      'revenue990', revenue_990, 'revenueYear', revenue_year,
      'scheduleITotal', schedule_i_total, 'scheduleIGrants', schedule_i_grants,
      'scheduleIFrom', schedule_i_from, 'scheduleITo', schedule_i_to,
      'estimatedFunding', estimated_funding, 'trackedDonations', tracked_donations,
      'totalFunding', schedule_i_total + tracked_donations,
      'funderCount', funder_count, 'publicationCount', 0,
      'policyLinkCount', (select count(*) from policy_rels pr where pr.tt_id = tt_summaries.id)
    ) order by (schedule_i_total + tracked_donations) desc, coalesce(revenue_990, 0) desc, name), '[]'::jsonb) from tt_summaries),
    'funders', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type,
      'totalDonated', grants_total + donations_total,
      'grantsTotal', grants_total, 'estimatedTotal', estimated_total, 'donationsTotal', donations_total,
      'thinkTanks', think_tanks_funded
    )), '[]'::jsonb) from funder_agg),
    'policyLinks', (select coalesce(jsonb_agg(jsonb_build_object(
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'outcomeTitle', outcome_title, 'outcomeId', outcome_id,
      'outcomeStatus', outcome_status, 'description', description
    )), '[]'::jsonb) from policy_rels),
    'chains', (select coalesce(jsonb_agg(jsonb_build_object(
      'funderName', funder_name, 'funderId', funder_id,
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'amount', amount, 'source', source, 'policyLinks', policy_links
    )), '[]'::jsonb) from chains)
  ) into result;

  return result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Revolving door: one grouped pass for the client lists.
-- ---------------------------------------------------------------------------
create or replace function public.get_revolving_door_compute(p_limit integer default 500)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with pos as (
    select lobbyist_id, lobbyist_name, covered_position, registrant_name, client_name,
           filing_year, filing_uuid, dt_posted, filing_document_url
    from lda_lobbyist_positions
    where length(btrim(covered_position)) > 3
      and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
      and covered_position ~ '[A-Za-z]{3,}'
  ),
  per_lobbyist as (
    select lobbyist_id,
           (array_agg(lobbyist_name order by dt_posted desc nulls last))[1] as lobbyist_name,
           (array_agg(covered_position order by length(covered_position) desc))[1] as covered_position,
           (array_agg(registrant_name order by dt_posted desc nulls last))[1] as registrant_name,
           count(distinct filing_uuid) as report_count,
           count(distinct client_name) as client_count,
           min(filing_year) as first_year,
           max(filing_year) as last_year,
           (array_agg(coalesce(filing_document_url,
                               'https://lda.senate.gov/filings/public/filing/' || filing_uuid || '/print/')
                      order by dt_posted desc nulls last))[1] as latest_filing_url
    from pos
    group by lobbyist_id
  ),
  top as (
    select * from per_lobbyist
    order by report_count desc, client_count desc, lobbyist_name
    limit greatest(1, least(coalesce(p_limit, 500), 500))
  ),
  client_counts as (
    select x.lobbyist_id, x.client_name, count(*) as n,
           row_number() over (partition by x.lobbyist_id order by count(*) desc, x.client_name) as rn
    from pos x
    join top t on t.lobbyist_id = x.lobbyist_id
    where x.client_name is not null
    group by x.lobbyist_id, x.client_name
  ),
  client_lists as (
    select lobbyist_id, jsonb_agg(client_name order by rn) as clients
    from client_counts
    where rn <= 12
    group by lobbyist_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lobbyist_id', t.lobbyist_id,
    'lobbyist_name', t.lobbyist_name,
    'covered_position', t.covered_position,
    'government_entity', lda_covered_position_branch(t.covered_position),
    'registrant_name', t.registrant_name,
    'report_count', t.report_count,
    'client_count', t.client_count,
    'first_year', t.first_year,
    'last_year', t.last_year,
    'latest_filing_url', t.latest_filing_url,
    'clients', coalesce(cl.clients, '[]'::jsonb)
  ) order by t.report_count desc, t.client_count desc, t.lobbyist_name), '[]'::jsonb)
  from top t
  left join client_lists cl on cl.lobbyist_id = t.lobbyist_id;
$function$;

create or replace function public.get_revolving_door_stats_compute()
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select jsonb_build_object(
    'former_officials', count(distinct lobbyist_id),
    'filings', count(distinct filing_uuid),
    'registrants', count(distinct registrant_name),
    'first_year', min(filing_year),
    'last_year', max(filing_year),
    'sweep', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'year', filing_year, 'next_page', next_page, 'total_pages', total_pages,
        'total_filings', total_filings, 'completed_at', completed_at
      ) order by filing_year desc), '[]'::jsonb)
      from lda_sweep_progress
    )
  )
  from lda_lobbyist_positions
  where length(btrim(covered_position)) > 3
    and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
    and covered_position ~ '[A-Za-z]{3,}';
$function$;

-- ---------------------------------------------------------------------------
-- Refresh, and the cache-first readers the pages call.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_page_payload_caches()
returns void
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $function$
begin
  insert into page_payload_cache (key, payload, updated_at)
  values ('think_tank_data', get_think_tank_data_compute(), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();

  insert into page_payload_cache (key, payload, updated_at)
  values ('revolving_door', get_revolving_door_compute(500), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();

  insert into page_payload_cache (key, payload, updated_at)
  values ('revolving_door_stats', get_revolving_door_stats_compute(), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

create or replace function public.get_think_tank_data()
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(
    (select payload from page_payload_cache where key = 'think_tank_data'),
    get_think_tank_data_compute());
$function$;

create or replace function public.get_revolving_door(p_limit integer default 100)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(
    (select jsonb_path_query_array(payload, '$[0 to $n]',
              jsonb_build_object('n', greatest(1, least(coalesce(p_limit, 100), 500)) - 1))
     from page_payload_cache where key = 'revolving_door'),
    get_revolving_door_compute(p_limit));
$function$;

create or replace function public.get_revolving_door_stats()
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(
    (select payload from page_payload_cache where key = 'revolving_door_stats'),
    get_revolving_door_stats_compute());
$function$;

grant execute on function public.refresh_page_payload_caches() to service_role;
grant execute on function public.get_think_tank_data_compute() to service_role;
grant execute on function public.get_revolving_door_compute(integer) to service_role;
grant execute on function public.get_revolving_door_stats_compute() to service_role;

-- Restated in full (151 holds the earlier body).
create or replace function public.refresh_all_stats_caches()
returns void
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $function$
begin
  perform refresh_homepage_stats_cache();
  perform refresh_entity_profile_stats_cache();
  perform refresh_policy_event_spending_cache();
  perform refresh_page_payload_caches();
end;
$function$;

select refresh_page_payload_caches();
