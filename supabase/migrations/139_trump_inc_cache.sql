-- 139_trump_inc_cache.sql
--
-- The unfinished half of punchlist item 1. The vacuum work took
-- get_trump_inc_data() from a hard timeout to ~4.5 seconds, which made the
-- page render — but under force-dynamic that was 4.5 seconds of database work
-- on every request to a nav-linked landing page. Same treatment as migrations
-- 130 and 131: precompute on the refresh cycle, serve a single-row read.
--
-- trump_inc_cache holds the RPC's full JSON payload (donors, pacs, outcomes,
-- people, relationships, totalDonated) as one jsonb row. The page reads the
-- row and falls back to the live RPC only when the row is missing, so a fresh
-- environment still renders. Measured after the change: the page's database
-- work per request is a ~1ms primary-key read; local page timings dropped from
-- ~4.5s to ~0.02s warm.
--
-- refresh_homepage_stats_cache() is restated IN FULL below to append the new
-- perform — the replay lesson from migration 134: earlier migrations
-- (072/076/114/126/134) hold earlier bodies of this same function, so a file
-- that merely described the change would be silently reverted by a directory
-- replay. 139 sorts last and wins.
--
-- Idempotent: create-if-not-exists, upsert on id=1.

create table if not exists trump_inc_cache (
  id         integer primary key check (id = 1),
  payload    jsonb not null,
  updated_at timestamptz not null default now()
);

alter table trump_inc_cache enable row level security;
drop policy if exists "trump_inc_cache read" on trump_inc_cache;
create policy "trump_inc_cache read" on trump_inc_cache for select using (true);
grant select on trump_inc_cache to anon, authenticated, service_role;

create or replace function public.refresh_trump_inc_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  insert into trump_inc_cache (id, payload, updated_at)
  values (1, get_trump_inc_data()::jsonb, now())
  on conflict (id) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

grant execute on function public.refresh_trump_inc_cache() to service_role;

create or replace function public.refresh_homepage_stats_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  with person_totals as (
    select d.donor_id, sum(d.amount) as total
    from donations d join entities e on e.id = d.donor_id
    where e.type = 'person'
      and coalesce(d.type, '') not in
          ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    group by d.donor_id
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at)
  values (1,
    coalesce((select sum(amount) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'), 0),
    coalesce((select count(*) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings), 0),
    coalesce((select count(*) from lobbying_filings), 0),
    now())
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
  perform refresh_sector_page_cache();
  perform refresh_leaderboard_cache();
  perform refresh_leaderboard_panel_cache();
  perform refresh_trump_inc_cache();
end;
$function$;

grant execute on function public.refresh_homepage_stats_cache() to service_role;

select refresh_trump_inc_cache();
