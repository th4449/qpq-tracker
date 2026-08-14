-- 147_pg_cron_stats_refresh.sql
--
-- Run the stats refreshes inside Postgres, where no client timeout applies.
-- Every client path to a multi-minute statement dies at two minutes or
-- less: the MCP connector cancels at ~2m, PostgREST's service_role sooner,
-- and a function-level SET statement_timeout cannot rescue a statement
-- whose timer was armed before the function was entered (verified
-- 2026-08-14: the pre-warm was cancelled mid-flight despite the SET).
-- pg_cron jobs run as their own backends with the function's settings, so
-- refresh_all_stats_caches() completes regardless of duration.
--
-- Applied to production 2026-08-14 (with a since-removed one-shot job that
-- ran the initial pre-warm). Idempotent: cron.schedule upserts by jobname.

create extension if not exists pg_cron;

-- Nightly full refresh at 05:00 UTC — an hour before the Monday ingest
-- cron, quiet hours for a US audience the rest of the week.
--
-- The job command is a two-statement batch, and that is load-bearing: the
-- pg_cron session runs as postgres, whose Supabase default
-- statement_timeout is 2 minutes, and a timer armed at statement start
-- cannot be lifted by a function-level SET (the 05:00 run of 2026-08-14
-- died exactly this way inside refresh_homepage_stats_cache). Putting the
-- SET first in the batch changes the session before the SELECT's timer is
-- armed.
select cron.schedule(
  'nightly-stats-refresh',
  '0 5 * * *',
  $$SET statement_timeout = 0; SELECT refresh_all_stats_caches();$$
);
