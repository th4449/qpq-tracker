-- 146_entity_cache_prewarm_and_autovacuum.sql
--
-- Follow-up to migration 145 and the 2026-08-13 incident (Vercel 5xx spikes
-- on /entity/ and /policy, Supabase disk IO budget depleted on Micro).
--
-- The lazy write-through cache made warm entity pages ~2ms, but a crawler
-- walking the reopened /entity/ space triggers hundreds of independent
-- ~2s cold computes — random-access IO that drains a Micro instance's
-- burst budget. One set-based pass over donations computes every
-- money-carrying entity's stats in three sequential scans instead, which
-- is far cheaper in total IO and leaves crawlers hitting only warm rows.
-- Entities with no donation rows stay lazy: their cold compute touches
-- nothing and returns in milliseconds.
--
-- refresh_all_stats_caches() is the new single entry point: homepage
-- refresh first (bumps the watermark that invalidates the entity cache),
-- then the pre-warm writes rows fresh against that watermark. It carries
-- statement_timeout=0 as a function-level SET, which also lifts the
-- long-standing "cannot refresh from the MCP connector" limitation —
-- role-level timeouts no longer apply inside it.
--
-- Also: autovacuum tuning for votes/relationships/entities, which grew by
-- ~700k rows in the 2026-08-12/13 ingest wave. Stale statistics have now
-- caused three incidents (punchlist items 1, 20, and the conduit abort of
-- 2026-08-13); donations was tuned in item 10, these three never were.
--
-- Applied to production 2026-08-14. Idempotent.

CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
  WITH donor_side AS (
    SELECT donor_id AS id,
      sum(amount) FILTER (
        WHERE coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS total_given,
      sum(amount) FILTER (
        WHERE type = 'independent_expenditure'
          AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS dm_ie,
      sum(amount) FILTER (
        WHERE type = 'electioneering_communication'
          AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS dm_ec
    FROM donations
    GROUP BY donor_id
  ),
  recipient_side AS (
    SELECT recipient_id AS id,
      sum(amount) FILTER (WHERE type != 'independent_expenditure') AS received_direct,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' = 'S') AS ie_support,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' = 'O') AS ie_oppose,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'O') AS ie_unknown
    FROM donations
    WHERE coalesce(metadata->>'is_conduit_memo','') <> 'true'
    GROUP BY recipient_id
  ),
  cycle_side AS (
    SELECT id, jsonb_agg(DISTINCT c ORDER BY c DESC) AS cycles FROM (
      SELECT donor_id AS id, cycle AS c FROM donations
       WHERE cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
         AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      UNION
      SELECT recipient_id, cycle FROM donations
       WHERE cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
    ) x GROUP BY id
  )
  INSERT INTO entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  SELECT
    coalesce(d.id, r.id),
    'all',
    jsonb_build_object(
      'total_given',               coalesce(d.total_given, 0),
      'total_received_direct',     coalesce(r.received_direct, 0),
      'total_received_ie_support', coalesce(r.ie_support, 0),
      'total_received_ie_oppose',  coalesce(r.ie_oppose, 0),
      'total_received_ie_unknown', coalesce(r.ie_unknown, 0),
      'total_dm_ie_spent',         coalesce(d.dm_ie, 0),
      'total_dm_ec_spent',         coalesce(d.dm_ec, 0),
      'available_cycles',          coalesce(c.cycles, '[]'::jsonb)
    ),
    now()
  FROM donor_side d
  FULL OUTER JOIN recipient_side r ON r.id = d.id
  LEFT JOIN cycle_side c ON c.id = coalesce(d.id, r.id)
  WHERE coalesce(d.id, r.id) IS NOT NULL
  ON CONFLICT (entity_id, cycle_key)
  DO UPDATE SET stats = excluded.stats, updated_at = excluded.updated_at;
$function$;

-- Single entry point for every ingest pipeline and the weekly cron.
-- Order matters: the homepage refresh bumps the watermark the entity
-- cache is validated against; the pre-warm must write after it.
CREATE OR REPLACE FUNCTION public.refresh_all_stats_caches()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
BEGIN
  PERFORM refresh_homepage_stats_cache();
  PERFORM refresh_entity_profile_stats_cache();
END;
$function$;

grant execute on function public.refresh_entity_profile_stats_cache() to service_role;
grant execute on function public.refresh_all_stats_caches() to service_role;

-- Autovacuum: same treatment donations got in punchlist item 10.
alter table votes set (autovacuum_vacuum_scale_factor = 0.02,
                       autovacuum_analyze_scale_factor = 0.01);
alter table relationships set (autovacuum_vacuum_scale_factor = 0.02,
                               autovacuum_analyze_scale_factor = 0.01);
alter table entities set (autovacuum_vacuum_scale_factor = 0.02,
                          autovacuum_analyze_scale_factor = 0.01);
