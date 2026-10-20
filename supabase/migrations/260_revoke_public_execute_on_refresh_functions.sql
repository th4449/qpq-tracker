-- 260: only the database owner and the service role may run the cache
-- refresh functions.
--
-- The five SECURITY DEFINER refreshers (leaderboard, leaderboard panel,
-- sector page, sector stats, Trump Inc.) were executable by PUBLIC, so any
-- visitor could start a cache rebuild through /rest/v1/rpc/ (Supabase
-- advisors 0028 and 0029). The invoker-rights wrappers had the same grants.
--
-- Nothing that needs them loses access:
--   * the nightly-stats-refresh cron job runs as postgres, the owner;
--   * refresh_homepage_stats_cache is SECURITY DEFINER, so it calls the five
--     refreshers as postgres;
--   * the ingest scripts and API cron routes use the service-role key.
-- PUBLIC is revoked as well as anon and authenticated, because both roles
-- inherit PUBLIC's EXECUTE.

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'public.refresh_leaderboard_cache()',
    'public.refresh_leaderboard_panel_cache()',
    'public.refresh_sector_page_cache()',
    'public.refresh_sector_stats_cache()',
    'public.refresh_trump_inc_cache()',
    'public.refresh_homepage_stats_cache()',
    'public.refresh_entity_profile_stats_cache()',
    'public.refresh_policy_event_spending_cache()',
    'public.refresh_page_payload_caches()',
    'public.refresh_all_stats_caches()'
  ]::regprocedure[]
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end
$$;
