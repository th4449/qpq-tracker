-- 151_policy_spending_cache_refresh.sql
--
-- policy_events.spending_cache was introduced in the 2026-08-06 incident fix
-- (get_policy_event_spending reads the cache; the heavy scan moved to
-- get_policy_event_spending_compute), but nothing ever refreshed it. Every
-- figure on /policy/[slug] stayed frozen at 2026-07-13 while donations and
-- lobbying filings kept arriving: on 2026-09-09 the FDIC resolution-plan rule
-- showed $535M of lobbying against a live figure of $1.36B, and 897 filings
-- against 3,841.
--
-- The recompute runs inside the nightly pg_cron job from migration 147, where
-- no client timeout applies (a full pass over the events takes minutes). Each
-- cache also records when it was computed and how far the donation records
-- run, so the page can say so instead of showing a bare $0 for a window the
-- database does not cover yet.
--
-- Idempotent: CREATE OR REPLACE throughout.

create or replace function public.refresh_policy_event_spending_cache()
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $function$
declare
  r record;
  n integer := 0;
  v_donations_through date;
  v_lobbying_through integer;
begin
  select max(date) into v_donations_through from donations;
  select max(filing_year) into v_lobbying_through from lobbying_filings;

  for r in select slug from policy_events order by event_date desc nulls last loop
    update policy_events
       set spending_cache = get_policy_event_spending_compute(r.slug)
         || jsonb_build_object(
              'computed_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
              'donations_through', v_donations_through,
              'lobbying_through', v_lobbying_through)
     where slug = r.slug;
    n := n + 1;
  end loop;
  return n;
end;
$function$;

grant execute on function public.refresh_policy_event_spending_cache() to service_role;

-- Restated in full (147 holds the earlier body).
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
end;
$function$;
