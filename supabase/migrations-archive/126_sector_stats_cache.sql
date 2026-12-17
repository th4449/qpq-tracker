-- Migration 124: precompute the sector stats so the homepage stops
-- aggregating donations on every request
--
-- get_sector_investigation_stats() walks 21,203 sector-tagged entities into
-- ~79,000 donation rows, groups them four ways, and ranks the top PACs per
-- sector. Migration 123 fixed the plan that made it hang outright, but it
-- still takes roughly twenty seconds — and the homepage called it on every
-- single request under force-dynamic. Any database load, or simply enough
-- concurrent visitors, timed the front page out.
--
-- This is the same treatment migrations 072, 076 and 114 gave the headline
-- counters: compute once, read a small table per request. Twenty-three rows
-- replace a twenty-second aggregation.
--
-- refresh_sector_stats_cache() is called from refresh_homepage_stats_cache(),
-- so every existing caller — the ingest scripts and the weekly
-- /api/cron/refresh job — keeps this fresh with no change on their side.

create table if not exists sector_stats_cache (
  sector          text primary key,
  total_amount    numeric not null default 0,
  candidate_count bigint  not null default 0,
  won_count       bigint  not null default 0,
  lost_count      bigint  not null default 0,
  top_pacs        jsonb   not null default '[]'::jsonb,
  updated_at      timestamptz not null default now()
);

alter table sector_stats_cache enable row level security;

drop policy if exists sector_stats_cache_public_read on sector_stats_cache;
create policy sector_stats_cache_public_read
  on sector_stats_cache for select to public using (true);

-- ---------------------------------------------------------------------------
-- Refresh function
--
-- Rebuilds in a single statement so readers never observe an empty table:
-- the delete and the insert share one transaction.
-- ---------------------------------------------------------------------------

create or replace function public.refresh_sector_stats_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  delete from sector_stats_cache;
  insert into sector_stats_cache (
    sector, total_amount, candidate_count, won_count, lost_count,
    top_pacs, updated_at
  )
  select s.sector, s.total_amount, s.candidate_count, s.won_count,
         s.lost_count, to_jsonb(s.top_pacs), now()
  from get_sector_investigation_stats() s;
end;
$function$;

grant execute on function public.refresh_sector_stats_cache() to service_role;

-- ---------------------------------------------------------------------------
-- Chain it onto the existing refresh so every current caller picks it up
-- ---------------------------------------------------------------------------

create or replace function public.refresh_homepage_stats_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  with person_totals as (
    select d.donor_id, sum(d.amount) as total
    from donations d
    join entities e on e.id = d.donor_id
    where e.type = 'person'
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
    group by d.donor_id
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at
  )
  values (
    1,
    coalesce((select sum(amount) from donations), 0),
    coalesce((select count(*) from donations), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from
      (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings), 0),
    coalesce((select count(*) from lobbying_filings), 0),
    now()
  )
  on conflict (id) do update set
    total_tracked_dollars = excluded.total_tracked_dollars,
    total_donations = excluded.total_donations,
    total_relationships = excluded.total_relationships,
    total_entities = excluded.total_entities,
    total_contracts = excluded.total_contracts,
    total_votes = excluded.total_votes,
    total_outcomes = excluded.total_outcomes,
    total_fara = excluded.total_fara,
    person_donor_count = excluded.person_donor_count,
    person_donor_total = excluded.person_donor_total,
    top25_person_total = excluded.top25_person_total,
    lobbying_tracked_total = excluded.lobbying_tracked_total,
    lobbying_filing_count = excluded.lobbying_filing_count,
    updated_at = now();

  perform refresh_sector_stats_cache();
end;
$function$;

grant execute on function public.refresh_homepage_stats_cache() to service_role;

-- Populate now.
select refresh_sector_stats_cache();
