-- 296_entity_profile_stats_accuracy.sql
--
-- STATUS: WRITTEN 2026-10-23, NOT APPLIED. Code-only package: a human applies
-- this through apply_migration after review. Every statement here was
-- verified as a plain SELECT (the CTE bodies run against Fairshake
-- 3cdf9a85-2bf8-4d54-9055-8cdf932bda88 and Ruben Gallego
-- 5951936a-8044-42df-b6e8-c5bb2d6dadfd) before being written down.
--
-- WHY (site accuracy audit of 2026-10-22, entity-profile items 10, 11, 12,
-- 22, 24, 25):
--
--   10/11  get_entity_profile_stats summed EVERY donation type into
--          total_given, so Fairshake's "Tracked PAC giving" ($152.3M) was
--          $86.3M of direct contributions plus $26.0M of independent
--          expenditures supporting candidates, $14.7M spent AGAINST them and
--          $25.4M of IEs with no support/oppose flag. The page then computed
--          a "net flow" from total_given minus (direct + IE support), which
--          for Ruben Gallego read "Tracked receipts exceed tracked giving by
--          $16.5M" when $16.4M of that was outside spending that never
--          entered his committee. An IE is money spent for or against a
--          candidate, not given to them (docs/ENGINEERING.md invariant 1;
--          COMMON-FIX-RULES "Database"), so this version reports direct
--          giving, IE support, IE oppose and IE-unknown as SEPARATE keys and
--          never adds them.
--   22     Nine rows ($5.13M) carry a metadata.superseded_filing DATE (an
--          amendment replaced them) and the function still counted them;
--          quarantined rows were counted too. Both are excluded now, on both
--          sides. NOTE THE PREDICATE: scripts/ingest/_lib.js:783 writes the
--          key as filingDateOf(newest.metadata), which is '' when the newer
--          filing has no date, so 40 OTHER rows ($39.65M, fec_pac_outflows,
--          among them $10.0M of Protect Progress IEs supporting Ruben
--          Gallego) carry superseded_filing = '' and are NOT superseded.
--          `metadata->>'superseded_filing' IS NULL` drops them; this file
--          uses nullif(metadata->>'superseded_filing','') IS NULL. Migrations
--          290-295 and src/lib/qpq-score.ts, money-trail.ts, bill/[id] use
--          the bare IS NULL form and undercount by those 40 rows (reported
--          to their owners, not edited here).
--   12     5,076 of the 8,556 PACs with tracked giving have NO direct inflow
--          row at all (their Schedule A receipts were never ingested), and
--          the page rendered "$0 tracked receipts" plus a net flow as if
--          that were a finding. inflows_ingested (any non-IE inflow row in
--          any cycle) lets the page render "inflows not ingested" instead.
--   24     Handled in the page (organisation profiles no longer get a
--          "$0 to candidate" tile); the row counts here let it decide.
--   25     Government-body "Regulatory capture" tiles counted relationship
--          types inside the page's 100-row LIMIT reads. The Department of
--          Transportation has 3,929 edges. get_government_body_connection_
--          counts aggregates in SQL over every row.
--
-- COMPATIBILITY: every key the deployed page already reads is kept with its
-- old meaning (total_given still sums every type so a stale caller changes
-- nothing; total_received_* keep their names). New keys are additive. The
-- cached getter treats a cache row written by the OLD function (no
-- stats_version key) as a miss, so a profile recomputes on its next hit
-- even before the full refresh runs.
--
-- CACHE REFRESH: entity_profile_stats_cache holds 455,051 'all' rows. The
-- full refresh_entity_profile_stats_cache() (statement_timeout 0) is what
-- the nightly cron calls (src/lib/ingest/cron-helpers.ts) and will rewrite
-- every row in one pass once applied. The Supabase connector cancels long
-- statements silently, so an APPLIER WHO WANTS THE CACHE CORRECT BEFORE THE
-- NEXT CRON RUN must call refresh_entity_profile_stats_cache_range(lo, hi)
-- in batches, e.g. sixteen calls by leading hex digit:
--   select refresh_entity_profile_stats_cache_range('00000000-0000-0000-0000-000000000000','0fffffff-ffff-ffff-ffff-ffffffffffff');
--   select refresh_entity_profile_stats_cache_range('10000000-0000-0000-0000-000000000000','1fffffff-ffff-ffff-ffff-ffffffffffff');
--   ... through 'f0000000-...' / 'ffffffff-ffff-ffff-ffff-ffffffffffff'.
-- Each batch rewrites ~28,000 rows. Verify with
--   select count(*) filter (where stats ? 'stats_version'), count(*) from entity_profile_stats_cache;
--
-- Idempotent: CREATE OR REPLACE throughout.

-- ── 1. Per-entity stats: separate buckets, standard exclusions ───────────

CREATE OR REPLACE FUNCTION public.get_entity_profile_stats(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH
  -- Donor side. unverified_name_match (migration 144) flags a GIVER matched by
  -- bare name, so it leaves this side.
  given AS (
    SELECT type, metadata->>'support_oppose' AS so, amount
    FROM donations
    WHERE donor_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'self_transfer', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
      AND coalesce(metadata->>'quarantined', '') <> 'true'
      AND nullif(metadata->>'superseded_filing', '') IS NULL
  ),
  given_agg AS (
    SELECT
      -- Legacy key: every type summed, as the deployed page expects. The page
      -- stops rendering it once it sees given_direct.
      coalesce(sum(amount), 0) AS total_given,
      coalesce(sum(amount) FILTER (
        WHERE type IS DISTINCT FROM 'independent_expenditure'
          AND type IS DISTINCT FROM 'electioneering_communication'), 0) AS given_direct,
      count(*) FILTER (
        WHERE type IS DISTINCT FROM 'independent_expenditure'
          AND type IS DISTINCT FROM 'electioneering_communication') AS given_direct_count,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure' AND so = 'S'), 0) AS given_ie_support,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure' AND so = 'O'), 0) AS given_ie_oppose,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND so IS DISTINCT FROM 'S' AND so IS DISTINCT FROM 'O'), 0) AS given_ie_unknown,
      coalesce(sum(amount) FILTER (WHERE type = 'electioneering_communication'), 0) AS given_ec,
      -- Dark money keys keep their old meaning: all IEs / ECs this entity filed.
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure'), 0) AS total_dm_ie_spent
    FROM given
  ),
  -- Recipient side. unverified_recipient_match (migration 150) flags a
  -- RECIPIENT matched by bare name, so it leaves this side; a donor-side
  -- name-match flag stays because the money did reach this entity.
  received AS (
    SELECT type, metadata->>'support_oppose' AS so, amount
    FROM donations
    WHERE recipient_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'self_transfer', '') <> 'true'
      AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
      AND coalesce(metadata->>'quarantined', '') <> 'true'
      AND nullif(metadata->>'superseded_filing', '') IS NULL
  ),
  received_agg AS (
    SELECT
      coalesce(sum(amount) FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure'), 0) AS received_direct,
      count(*) FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure') AS received_direct_count,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure' AND so = 'S'), 0) AS received_ie_support,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure' AND so = 'O'), 0) AS received_ie_oppose,
      coalesce(sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND so IS DISTINCT FROM 'S' AND so IS DISTINCT FROM 'O'), 0) AS received_ie_unknown
    FROM received
  ),
  -- Whether ANY non-IE inflow row exists for this entity in ANY cycle. Not
  -- cycle-filtered on purpose: "no receipts in 2022" is not "inflows never
  -- ingested".
  inflow_probe AS (
    SELECT EXISTS (
      SELECT 1 FROM donations
      WHERE recipient_id = p_entity_id
        AND type IS DISTINCT FROM 'independent_expenditure'
        AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
        AND coalesce(metadata->>'self_transfer', '') <> 'true'
        AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
        AND coalesce(metadata->>'quarantined', '') <> 'true'
        AND nullif(metadata->>'superseded_filing', '') IS NULL
    ) AS inflows_ingested
  ),
  cycles AS (
    SELECT DISTINCT cycle AS c
    FROM donations
    WHERE cycle IS NOT NULL
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'self_transfer', '') <> 'true'
      AND coalesce(metadata->>'quarantined', '') <> 'true'
      AND nullif(metadata->>'superseded_filing', '') IS NULL
      AND (
        (donor_id = p_entity_id AND coalesce(metadata->>'unverified_name_match', '') <> 'true')
        OR
        (recipient_id = p_entity_id AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true')
      )
    ORDER BY c DESC
  )
  SELECT jsonb_build_object(
    'stats_version',             296,
    -- keys the deployed page reads today (unchanged meaning)
    'total_given',               (SELECT total_given FROM given_agg),
    'total_received_direct',     (SELECT received_direct FROM received_agg),
    'total_received_ie_support', (SELECT received_ie_support FROM received_agg),
    'total_received_ie_oppose',  (SELECT received_ie_oppose FROM received_agg),
    'total_received_ie_unknown', (SELECT received_ie_unknown FROM received_agg),
    'total_dm_ie_spent',         (SELECT total_dm_ie_spent FROM given_agg),
    'total_dm_ec_spent',         (SELECT given_ec FROM given_agg),
    'available_cycles',          coalesce((SELECT jsonb_agg(c) FROM cycles), '[]'::jsonb),
    -- new: giving split by what the money was
    'given_direct',              (SELECT given_direct FROM given_agg),
    'given_direct_count',        (SELECT given_direct_count FROM given_agg),
    'given_ie_support',          (SELECT given_ie_support FROM given_agg),
    'given_ie_oppose',           (SELECT given_ie_oppose FROM given_agg),
    'given_ie_unknown',          (SELECT given_ie_unknown FROM given_agg),
    'given_ec',                  (SELECT given_ec FROM given_agg),
    -- new: receipts split, same exclusions, explicit names
    'received_direct',           (SELECT received_direct FROM received_agg),
    'received_direct_count',     (SELECT received_direct_count FROM received_agg),
    'received_ie_support',       (SELECT received_ie_support FROM received_agg),
    'received_ie_oppose',        (SELECT received_ie_oppose FROM received_agg),
    'received_ie_unknown',       (SELECT received_ie_unknown FROM received_agg),
    'inflows_ingested',          (SELECT inflows_ingested FROM inflow_probe)
  );
$function$;

-- ── 2. Cached getter: a row written by the old function is a miss ────────

CREATE OR REPLACE FUNCTION public.get_entity_profile_stats_cached(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_key       text := coalesce(p_cycle, 'all');
  v_stats     jsonb;
  v_watermark timestamptz;
BEGIN
  SELECT coalesce(max(updated_at), '-infinity'::timestamptz)
    INTO v_watermark
    FROM homepage_stats_cache;

  SELECT c.stats INTO v_stats
    FROM entity_profile_stats_cache c
   WHERE c.entity_id = p_entity_id
     AND c.cycle_key = v_key
     AND c.updated_at >= v_watermark
     AND c.updated_at > now() - interval '8 days'
     -- migration 296: pre-296 rows lack the split keys; recompute them.
     AND c.stats ? 'stats_version';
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

-- ── 3. Cache refresh, batchable by entity-id range ───────────────────────
-- Same arithmetic as section 1, set-wise. donor_id / recipient_id both have
-- btree indexes, so a uuid range is an index range scan on each side.

CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache_range(p_lo uuid, p_hi uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
DECLARE
  v_rows integer;
BEGIN
  WITH donor_side AS (
    SELECT donor_id AS id,
      sum(amount) AS total_given,
      sum(amount) FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure'
        AND type IS DISTINCT FROM 'electioneering_communication') AS given_direct,
      count(*)    FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure'
        AND type IS DISTINCT FROM 'electioneering_communication') AS given_direct_count,
      sum(amount) FILTER (WHERE type = 'independent_expenditure' AND metadata->>'support_oppose' = 'S') AS given_ie_support,
      sum(amount) FILTER (WHERE type = 'independent_expenditure' AND metadata->>'support_oppose' = 'O') AS given_ie_oppose,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'O') AS given_ie_unknown,
      sum(amount) FILTER (WHERE type = 'electioneering_communication') AS given_ec,
      sum(amount) FILTER (WHERE type = 'independent_expenditure') AS dm_ie
    FROM donations
    WHERE donor_id >= p_lo AND donor_id <= p_hi
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'self_transfer', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
      AND coalesce(metadata->>'quarantined', '') <> 'true'
      AND nullif(metadata->>'superseded_filing', '') IS NULL
    GROUP BY donor_id
  ),
  recipient_side AS (
    SELECT recipient_id AS id,
      sum(amount) FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure') AS received_direct,
      count(*)    FILTER (WHERE type IS DISTINCT FROM 'independent_expenditure') AS received_direct_count,
      sum(amount) FILTER (WHERE type = 'independent_expenditure' AND metadata->>'support_oppose' = 'S') AS ie_support,
      sum(amount) FILTER (WHERE type = 'independent_expenditure' AND metadata->>'support_oppose' = 'O') AS ie_oppose,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'O') AS ie_unknown
    FROM donations
    WHERE recipient_id >= p_lo AND recipient_id <= p_hi
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'self_transfer', '') <> 'true'
      AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
      AND coalesce(metadata->>'quarantined', '') <> 'true'
      AND nullif(metadata->>'superseded_filing', '') IS NULL
    GROUP BY recipient_id
  ),
  cycle_side AS (
    SELECT id, jsonb_agg(DISTINCT c ORDER BY c DESC) AS cycles FROM (
      SELECT donor_id AS id, cycle AS c FROM donations
       WHERE donor_id >= p_lo AND donor_id <= p_hi AND cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
         AND coalesce(metadata->>'self_transfer', '') <> 'true'
         AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
         AND coalesce(metadata->>'quarantined', '') <> 'true'
         AND nullif(metadata->>'superseded_filing', '') IS NULL
      UNION
      SELECT recipient_id, cycle FROM donations
       WHERE recipient_id >= p_lo AND recipient_id <= p_hi AND cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
         AND coalesce(metadata->>'self_transfer', '') <> 'true'
         AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
         AND coalesce(metadata->>'quarantined', '') <> 'true'
         AND nullif(metadata->>'superseded_filing', '') IS NULL
    ) x GROUP BY id
  )
  INSERT INTO entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  SELECT
    coalesce(d.id, r.id),
    'all',
    jsonb_build_object(
      'stats_version',             296,
      'total_given',               coalesce(d.total_given, 0),
      'total_received_direct',     coalesce(r.received_direct, 0),
      'total_received_ie_support', coalesce(r.ie_support, 0),
      'total_received_ie_oppose',  coalesce(r.ie_oppose, 0),
      'total_received_ie_unknown', coalesce(r.ie_unknown, 0),
      'total_dm_ie_spent',         coalesce(d.dm_ie, 0),
      'total_dm_ec_spent',         coalesce(d.given_ec, 0),
      'available_cycles',          coalesce(c.cycles, '[]'::jsonb),
      'given_direct',              coalesce(d.given_direct, 0),
      'given_direct_count',        coalesce(d.given_direct_count, 0),
      'given_ie_support',          coalesce(d.given_ie_support, 0),
      'given_ie_oppose',           coalesce(d.given_ie_oppose, 0),
      'given_ie_unknown',          coalesce(d.given_ie_unknown, 0),
      'given_ec',                  coalesce(d.given_ec, 0),
      'received_direct',           coalesce(r.received_direct, 0),
      'received_direct_count',     coalesce(r.received_direct_count, 0),
      'received_ie_support',       coalesce(r.ie_support, 0),
      'received_ie_oppose',        coalesce(r.ie_oppose, 0),
      'received_ie_unknown',       coalesce(r.ie_unknown, 0),
      -- the 'all' row covers every cycle, so this equals the per-entity probe
      'inflows_ingested',          coalesce(r.received_direct_count, 0) > 0
    ),
    now()
  FROM donor_side d
  FULL OUTER JOIN recipient_side r ON r.id = d.id
  LEFT JOIN cycle_side c ON c.id = coalesce(d.id, r.id)
  WHERE coalesce(d.id, r.id) IS NOT NULL
  ON CONFLICT (entity_id, cycle_key)
  DO UPDATE SET stats = excluded.stats, updated_at = excluded.updated_at;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$function$;

-- The nightly cron keeps calling the zero-argument version; it now runs the
-- range body over the whole uuid space.
CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
  SELECT refresh_entity_profile_stats_cache_range(
    '00000000-0000-0000-0000-000000000000'::uuid,
    'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
$function$;

-- ── 4. Government-body connection counts over EVERY relationship row ─────
-- The page used to count types inside its 100-row LIMIT reads and label the
-- result "Enforcement actions" (it was opposed/enabled/benefited edges: 9
-- rows across all agencies). These are counts of RECORDS, labelled as such.

CREATE OR REPLACE FUNCTION public.get_government_body_connection_counts(p_entity_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    -- lobbying, money, investment, research funding or contracts pointed AT the agency
    'industry_edges', (
      SELECT count(*) FROM relationships
      WHERE target_entity_id = p_entity_id
        AND relationship_type IN ('lobbied_for', 'gave_money_to', 'invested_in', 'funded_research_at', 'contracted_with')),
    -- public comments filed on the agency's rules
    'rule_comments', (
      SELECT count(*) FROM relationships
      WHERE target_entity_id = p_entity_id AND relationship_type = 'commented_on'),
    -- people moving between the agency and outside employers / appointments
    'revolving_door_edges', (
      SELECT count(*) FROM relationships
      WHERE (source_entity_id = p_entity_id OR target_entity_id = p_entity_id)
        AND relationship_type IN ('worked_for', 'employed_by', 'appointed')),
    -- distinct rules the agency issued or proposed
    'rules_issued', (
      SELECT count(DISTINCT target_outcome_id) FROM relationships
      WHERE source_entity_id = p_entity_id
        AND relationship_type IN ('issued_rule', 'proposed_rule')
        AND target_outcome_id IS NOT NULL),
    -- distinct enforcement outcomes linked to the agency
    'enforcement_outcomes', (
      SELECT count(DISTINCT r.target_outcome_id)
      FROM relationships r JOIN policy_outcomes o ON o.id = r.target_outcome_id
      WHERE r.source_entity_id = p_entity_id AND o.type = 'enforcement'),
    -- what the old tile called "Enforcement actions"
    'stance_edges', (
      SELECT count(*) FROM relationships
      WHERE source_entity_id = p_entity_id
        AND relationship_type IN ('opposed', 'enabled', 'benefited')),
    'total_edges', (
      SELECT count(*) FROM relationships
      WHERE source_entity_id = p_entity_id OR target_entity_id = p_entity_id)
  );
$function$;

GRANT EXECUTE ON FUNCTION public.get_government_body_connection_counts(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refresh_entity_profile_stats_cache_range(uuid, uuid) TO service_role;
