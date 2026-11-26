-- 072_p7t26_homepage_stats_cache.sql
--
-- Migration 071 introduced a Postgres function (get_tracked_dollar_total)
-- to replace 251 paginated fetchAll requests. The function works at
-- admin level but the homepage still rendered $0 because PostgREST
-- routes anon-role calls through a per-statement timeout (Supabase
-- defaults the anon role to a 3-second statement_timeout on every
-- tier, separate from project compute size). EXPLAIN ANALYZE shows
-- the full-table SUM on 251K donations runs ~2.9 seconds with a
-- parallel seq scan — right at the edge of that ceiling, and over
-- it under any load. Every homepage render was hitting the timeout
-- silently and getting a null back, which the page coerced to $0.
--
-- Fix: cache the aggregate in a one-row summary table. The function
-- now does a primary-key lookup (sub-millisecond) instead of a
-- 2.9-second seq scan. The expensive scan happens only when
-- refresh_homepage_stats_cache() is called — manually here, or by
-- ingest scripts after they finish loading data.

create table if not exists homepage_stats_cache (
  id integer primary key default 1 check (id = 1),
  total_tracked_dollars numeric not null default 0,
  total_donations bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Refresh function — pays the 2.9-second cost once per call.
-- Service-role only; ingest scripts call this after a load.
create or replace function refresh_homepage_stats_cache()
returns void
language sql
security definer
as $$
  insert into homepage_stats_cache (id, total_tracked_dollars, total_donations, updated_at)
  values (
    1,
    coalesce((select sum(amount) from donations), 0),
    coalesce((select count(*) from donations), 0),
    now()
  )
  on conflict (id) do update set
    total_tracked_dollars = excluded.total_tracked_dollars,
    total_donations = excluded.total_donations,
    updated_at = now();
$$;

grant execute on function refresh_homepage_stats_cache() to service_role;

-- Replace the get_tracked_dollar_total function so it reads from
-- the cache instead of scanning the donations table.
create or replace function get_tracked_dollar_total()
returns numeric
language sql
stable
security definer
as $$
  select coalesce(total_tracked_dollars, 0) from homepage_stats_cache where id = 1;
$$;

grant execute on function get_tracked_dollar_total() to anon, authenticated, service_role;

-- Allow public reads of the cache table itself so server components
-- could read it directly if desired. RLS open since this is a
-- precomputed aggregate of public data.
alter table homepage_stats_cache enable row level security;
drop policy if exists homepage_stats_cache_public_read on homepage_stats_cache;
create policy homepage_stats_cache_public_read on homepage_stats_cache
  for select using (true);

-- Populate the cache for the first time.
select refresh_homepage_stats_cache();
