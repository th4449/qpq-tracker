-- 076_expand_homepage_stats_cache.sql
--
-- The homepage shows 0 for "connections documented" and "donations traced"
-- because the anon role's 3-second statement_timeout silently kills the
-- count(*) queries on the 250K+ donations and relationships tables.
-- Migration 072 already solved this for the dollar total by caching it
-- in homepage_stats_cache. This migration adds columns for the other
-- large-table counts so the homepage can read sub-millisecond cached
-- values instead of running live count(*) against huge tables.

-- Add new columns for the other homepage stats.
alter table homepage_stats_cache
  add column if not exists total_relationships bigint not null default 0,
  add column if not exists total_entities bigint not null default 0,
  add column if not exists total_contracts bigint not null default 0,
  add column if not exists total_votes bigint not null default 0,
  add column if not exists total_outcomes bigint not null default 0,
  add column if not exists total_fara bigint not null default 0;

-- Replace the refresh function to populate all columns.
create or replace function refresh_homepage_stats_cache()
returns void
language sql
security definer
as $$
  insert into homepage_stats_cache (
    id,
    total_tracked_dollars,
    total_donations,
    total_relationships,
    total_entities,
    total_contracts,
    total_votes,
    total_outcomes,
    total_fara,
    updated_at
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
    coalesce((select count(*) from entities where sectors @> '["fara"]'), 0),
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
    updated_at = now();
$$;

grant execute on function refresh_homepage_stats_cache() to service_role;

-- Populate the cache with real counts.
select refresh_homepage_stats_cache();
