-- 145_entity_profile_guard_and_cache.sql
--
-- Punchlist items 18.1 and 19, done together because they live in the same
-- function.
--
-- GUARD. get_entity_profile_stats() had no flag guards at all — not memo,
-- not name-match, not quarantine — so a member of Congress's own /entity/
-- page could still headline the flagged money that migrations 134/144
-- removed from every other surface (Rep. John James "gave" $37.71M, etc.).
--
-- Guard placement is side-specific, and that is deliberate:
--   * DONOR-side aggregates exclude both flags. is_conduit_memo rows are
--     FEC memo annotations, not gifts; unverified_name_match rows are money
--     whose GIVER is not established (migration 144: "the money is real,
--     the giver is not").
--   * RECIPIENT-side aggregates exclude only is_conduit_memo. A name-match
--     flagged row's recipient really did receive the money — dropping it
--     from the recipient's total would undercount a real receipt to fix a
--     donor-attribution problem it does not have.
--
-- CACHE. ~542k entity pages, each on-demand ISR over a ~6s RPC, is why
-- /entity/ is closed to crawlers (see src/app/robots.ts, incident of
-- 2026-08-09). Precomputing all 542k rows on every refresh (the
-- trump_inc_cache pattern) is not viable at this cardinality, so this is a
-- lazy write-through: first request computes and stores, later requests
-- read the row.
--
-- INVALIDATION without touching refresh_homepage_stats_cache(): a cache row
-- is fresh only if it was written AFTER the newest homepage_stats_cache
-- refresh. That table is bumped by every ingest pipeline and the Monday
-- cron, so entity rows go stale exactly when the underlying donations
-- change — and this migration does not need to restate the refresh
-- function's body (which a later replay would revert; see the migration 134
-- lesson).
--
-- Applied to production 2026-08-11. Idempotent throughout.

-- ---------------------------------------------------------------------------
-- 1. The guarded stats function (restated in full)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_entity_profile_stats(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH
  given_agg AS (
    SELECT
      coalesce(sum(amount), 0) AS total_given
    FROM donations
    WHERE donor_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
  ),
  received_agg AS (
    SELECT
      coalesce(sum(CASE
        WHEN type != 'independent_expenditure' THEN amount
        ELSE 0
      END), 0) AS total_received_direct,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' = 'S' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_support,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' = 'O' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_oppose,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
         AND metadata->>'support_oppose' IS DISTINCT FROM 'O' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_unknown
    FROM donations
    WHERE recipient_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
  ),
  dm_agg AS (
    SELECT
      coalesce(sum(CASE WHEN type = 'independent_expenditure' THEN amount ELSE 0 END), 0)
        AS total_dm_ie_spent,
      coalesce(sum(CASE WHEN type = 'electioneering_communication' THEN amount ELSE 0 END), 0)
        AS total_dm_ec_spent
    FROM donations
    WHERE donor_id = p_entity_id
      AND type IN ('independent_expenditure', 'electioneering_communication')
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
  ),
  cycles AS (
    SELECT DISTINCT cycle AS c
    FROM donations
    WHERE cycle IS NOT NULL
      AND (
        (donor_id = p_entity_id
          AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
          AND coalesce(metadata->>'unverified_name_match', '') <> 'true')
        OR
        (recipient_id = p_entity_id
          AND coalesce(metadata->>'is_conduit_memo', '') <> 'true')
      )
    ORDER BY c DESC
  )
  SELECT jsonb_build_object(
    'total_given',               (SELECT total_given FROM given_agg),
    'total_received_direct',     (SELECT total_received_direct FROM received_agg),
    'total_received_ie_support', (SELECT total_received_ie_support FROM received_agg),
    'total_received_ie_oppose',  (SELECT total_received_ie_oppose FROM received_agg),
    'total_received_ie_unknown', (SELECT total_received_ie_unknown FROM received_agg),
    'total_dm_ie_spent',         (SELECT total_dm_ie_spent FROM dm_agg),
    'total_dm_ec_spent',         (SELECT total_dm_ec_spent FROM dm_agg),
    'available_cycles',          coalesce((SELECT jsonb_agg(c) FROM cycles), '[]'::jsonb)
  );
$function$;

-- ---------------------------------------------------------------------------
-- 2. The cache table
-- ---------------------------------------------------------------------------
create table if not exists entity_profile_stats_cache (
  entity_id  uuid not null,
  cycle_key  text not null default 'all',   -- p_cycle, or 'all' when NULL
  stats      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (entity_id, cycle_key)
);

-- The page reads through the function below, never the table directly.
alter table entity_profile_stats_cache enable row level security;

-- ---------------------------------------------------------------------------
-- 3. The write-through wrapper the page actually calls
-- ---------------------------------------------------------------------------
-- VOLATILE because it writes its own cache row; SECURITY DEFINER so the
-- anon-key page render can populate the cache without any table grants.
CREATE OR REPLACE FUNCTION public.get_entity_profile_stats_cached(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_key       text := coalesce(p_cycle, 'all');
  v_stats     jsonb;
  v_watermark timestamptz;
BEGIN
  -- Newest global refresh. Anything cached before it may predate an ingest.
  SELECT coalesce(max(updated_at), '-infinity'::timestamptz)
    INTO v_watermark
    FROM homepage_stats_cache;

  SELECT c.stats INTO v_stats
    FROM entity_profile_stats_cache c
   WHERE c.entity_id = p_entity_id
     AND c.cycle_key = v_key
     AND c.updated_at >= v_watermark
     AND c.updated_at > now() - interval '8 days';
  IF FOUND THEN
    RETURN v_stats;
  END IF;

  v_stats := get_entity_profile_stats(p_entity_id, p_cycle);

  INSERT INTO entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  VALUES (p_entity_id, v_key, v_stats, now())
  ON CONFLICT (entity_id, cycle_key)
  DO UPDATE SET stats = excluded.stats, updated_at = excluded.updated_at;

  RETURN v_stats;
END;
$function$;

grant execute on function public.get_entity_profile_stats_cached(uuid, text) to anon, authenticated, service_role;
