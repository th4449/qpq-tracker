-- 131_leaderboard_panel_cache.sql
--
-- /leaderboard fires seven RPCs in one Promise.all. Two of them —
-- get_top_donors and get_top_recipients — already read leaderboard_cache and
-- return in ~10ms. The other five were never given the same treatment and
-- aggregate from scratch on every request. Measured after the vacuum in
-- migration-130's session:
--
--     get_top_connected        2,936ms   (was 10,741ms before VACUUM ANALYZE)
--     get_top_voted_bills      3,061ms
--     get_top_connected_bills  1,868ms   (was 3,638ms)
--     get_top_pac_spenders     1,842ms   (was 9,406ms)
--     get_fara_by_country     ~1,400ms
--
-- Wall-clock is the slowest plus contention, because seven multi-second
-- aggregates queue against the same instance: the page measured 22s before the
-- vacuum and 11.6s after it.
--
-- Note what the vacuum alone did there. Most of that first column came from a
-- `donations` table that had not been vacuumed since 2026-06-29 and an
-- `entities`/`relationships` pair whose statistics were months stale. The
-- caching below is the remaining half of the fix, not the whole of it.
--
-- WHY A NEW TABLE rather than more categories in leaderboard_cache: these five
-- return five different shapes — entity rows with an amount, entity rows with a
-- degree, policy_outcome rows with a connection count, policy_outcome rows with
-- a vote count, and country/count pairs. leaderboard_cache is columnar and
-- entity-shaped, so four of the five would have to be bent to fit it. A jsonb
-- payload per panel keeps each RPC's own shape and lets the page read every
-- panel in a single select.
--
-- The refresh calls the existing RPCs rather than reimplementing them, so the
-- cached payload is by construction identical to what the page rendered before.
-- It costs ~11s and runs on the weekly cron, not per request.
--
-- Chained onto refresh_homepage_stats_cache() alongside refresh_sector_stats_cache()
-- and refresh_sector_page_cache(). Deploys do not run migrations in this repo,
-- so nothing refreshes on a schedule except that cron and the ingest scripts.
--
-- Idempotent: create-if-not-exists plus an upsert keyed on panel.

create table if not exists leaderboard_panel_cache (
  panel      text        primary key,
  payload    jsonb       not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table leaderboard_panel_cache enable row level security;

drop policy if exists "leaderboard_panel_cache read" on leaderboard_panel_cache;
create policy "leaderboard_panel_cache read" on leaderboard_panel_cache for select using (true);

grant select on leaderboard_panel_cache to anon, authenticated, service_role;

create or replace function public.refresh_leaderboard_panel_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  -- Cache more rows than any panel renders (the page takes 10-20) so the
  -- limits stay a presentation decision rather than a cache rebuild.
  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'pac_spenders', coalesce(jsonb_agg(to_jsonb(t) order by t.total_amount desc), '[]'::jsonb), now()
  from get_top_pac_spenders(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected', coalesce(jsonb_agg(to_jsonb(t) order by t.degree desc), '[]'::jsonb), now()
  from get_top_connected(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.connection_count desc), '[]'::jsonb), now()
  from get_top_connected_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'voted_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.vote_count desc), '[]'::jsonb), now()
  from get_top_voted_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'fara_by_country', coalesce(jsonb_agg(to_jsonb(t) order by t.registration_count desc), '[]'::jsonb), now()
  from get_fara_by_country(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

grant execute on function public.refresh_leaderboard_panel_cache() to service_role;

select refresh_leaderboard_panel_cache();
