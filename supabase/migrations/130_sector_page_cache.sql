-- 130_sector_page_cache.sql
--
-- /sectors took 36 seconds. Migration 126 fixed the *homepage*'s
-- get_sector_investigation_stats(); it did not touch the three calls this page
-- actually makes, so /sectors was left as it was.
--
-- THE DEFECT is worse than the N+1 it looks like. get_sector_top_entities()
-- opens with two unrestricted aggregates:
--
--     degrees          -> counts every row of relationships (~595k edge-ends)
--     entity_donations -> sums every row of donations (1.5M)
--
-- and only filters to one sector in the final WHERE. So the per-sector cost is
-- not proportional to the sector — it is the whole database, every time. The
-- page loops SECTOR_DEFS (16 sectors) across three RPC families in nested
-- Promise.all, so one page view asks for 32 full-table aggregations plus 16
-- more queries, concurrently. They are parallel in JS and serial in the
-- database. Measured after the vacuum: get_sector_summary 6,479ms,
-- get_sector_top_entities 7,034ms *each*.
--
-- The third call was quietly expensive too: the page selected `type` for up to
-- 10,000 entity rows per sector purely to count them by type in JS — up to
-- 160,000 rows over the wire to produce sixteen small histograms.
--
-- THE FIX. Compute the two heavy aggregates once, materialise everything the
-- page needs per sector, and let the page do a single unfiltered select.
-- Same treatment migrations 072, 076, 114 and 126 gave the other counters.
--
-- Cached per sector: the four summary stats, the top five entities by degree,
-- up to three policy outcomes, and the entity type histogram.
--
-- Refresh is chained onto refresh_homepage_stats_cache(), which already calls
-- refresh_sector_stats_cache(), so the ingest scripts and the weekly
-- /api/cron/refresh job keep it current with no change on their side. Note
-- that deploys do NOT run migrations here and nothing else refreshes on a
-- schedule — see the punchlist item on the homepage cache.
--
-- Idempotent: create-if-not-exists plus an upsert keyed on sector_slug.

create table if not exists sector_page_cache (
  sector_slug       text primary key,
  entity_count      bigint      not null default 0,
  outcome_count     bigint      not null default 0,
  total_donations   numeric     not null default 0,
  total_connections bigint      not null default 0,
  top_entities      jsonb       not null default '[]'::jsonb,
  outcomes          jsonb       not null default '[]'::jsonb,
  type_counts       jsonb       not null default '{}'::jsonb,
  updated_at        timestamptz not null default now()
);

alter table sector_page_cache enable row level security;

drop policy if exists "sector_page_cache read" on sector_page_cache;
create policy "sector_page_cache read" on sector_page_cache for select using (true);

create or replace function public.refresh_sector_page_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  with
  -- The two expensive aggregates, computed ONCE for all sectors rather than
  -- once per sector. This is the whole point of the migration.
  degrees as (
    select id, count(*) as deg
    from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub
    group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total
    from donations
    where coalesce((metadata->>'type'), '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment')
    group by recipient_id
  ),
  sector_entities as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type, e.description
    from entities e
    where e.sectors is not null and array_length(e.sectors, 1) > 0
  ),
  ranked as (
    select se.sector, se.id, se.name, se.type, se.description,
           coalesce(d.deg, 0) as degree,
           coalesce(ed.total, 0) as total_donations,
           row_number() over (
             partition by se.sector
             order by coalesce(d.deg, 0) desc, se.id
           ) as rn
    from sector_entities se
    left join degrees d on d.id = se.id
    left join entity_donations ed on ed.recipient_id = se.id
  ),
  -- Key names match get_sector_top_entities()'s columns so the page's
  -- SectorTopEntity shape is unchanged.
  top_ents as (
    select sector,
           jsonb_agg(jsonb_build_object(
             'entity_id', id,
             'entity_name', name,
             'entity_type', type,
             'entity_description', description,
             'degree', degree,
             'total_donations', total_donations
           ) order by rn) as top_entities
    from ranked where rn <= 5 group by sector
  ),
  type_hist as (
    select sector, jsonb_object_agg(type, c) as type_counts
    from (
      select unnest(e.sectors) as sector, e.type, count(*) as c
      from entities e
      where e.sectors is not null and array_length(e.sectors, 1) > 0
      group by 1, 2
    ) x
    group by sector
  ),
  -- unnest() cannot appear in a window PARTITION BY, so the expansion and the
  -- ranking have to be separate steps.
  outcome_rows_base as (
    select unnest(po.sectors) as sector, po.id, po.title, po.type, po.status
    from policy_outcomes po
    where po.sectors is not null and array_length(po.sectors, 1) > 0
  ),
  outcome_rows as (
    select sector, id, title, type, status,
           row_number() over (partition by sector order by title, id) as rn
    from outcome_rows_base
  ),
  outc as (
    select sector,
           jsonb_agg(jsonb_build_object(
             'id', id, 'title', title, 'type', type, 'status', status
           ) order by rn) as outcomes
    from outcome_rows where rn <= 3 group by sector
  ),
  ent_counts as (
    select sector, count(distinct id) as entity_count
    from sector_entities group by sector
  ),
  outcome_counts as (
    select sector, count(distinct id) as outcome_count
    from (select unnest(sectors) as sector, id from policy_outcomes
          where sectors is not null and array_length(sectors, 1) > 0) o
    group by sector
  ),
  don_totals as (
    select se.sector, sum(ed.total) as total_donations
    from sector_entities se join entity_donations ed on ed.recipient_id = se.id
    group by se.sector
  ),
  conn_totals as (
    select se.sector, sum(d.deg) as total_connections
    from sector_entities se join degrees d on d.id = se.id
    group by se.sector
  )
  insert into sector_page_cache as spc (
    sector_slug, entity_count, outcome_count, total_donations, total_connections,
    top_entities, outcomes, type_counts, updated_at
  )
  select ec.sector,
         coalesce(ec.entity_count, 0),
         coalesce(oc.outcome_count, 0),
         coalesce(dt.total_donations, 0),
         coalesce(ct.total_connections, 0),
         coalesce(te.top_entities, '[]'::jsonb),
         coalesce(o.outcomes, '[]'::jsonb),
         coalesce(th.type_counts, '{}'::jsonb),
         now()
  from ent_counts ec
  left join outcome_counts oc on oc.sector = ec.sector
  left join don_totals    dt on dt.sector = ec.sector
  left join conn_totals   ct on ct.sector = ec.sector
  left join top_ents      te on te.sector = ec.sector
  left join outc          o  on o.sector  = ec.sector
  left join type_hist     th on th.sector = ec.sector
  on conflict (sector_slug) do update set
    entity_count      = excluded.entity_count,
    outcome_count     = excluded.outcome_count,
    total_donations   = excluded.total_donations,
    total_connections = excluded.total_connections,
    top_entities      = excluded.top_entities,
    outcomes          = excluded.outcomes,
    type_counts       = excluded.type_counts,
    updated_at        = now();
end;
$function$;

grant execute on function public.refresh_sector_page_cache() to service_role;
grant select on sector_page_cache to anon, authenticated, service_role;

select refresh_sector_page_cache();
