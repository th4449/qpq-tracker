-- migration 094: RPC function for entity profile page aggregations
--
-- The entity profile page was making 34+ sequential Supabase queries,
-- including 6 that fetched ALL donation rows (no LIMIT) just to SUM
-- them in JavaScript. After ingestion runs grew the donations table
-- to 500K+ rows, every entity page hit Vercel's serverless timeout.
--
-- This function consolidates the expensive aggregations into a single
-- Postgres call that runs in milliseconds:
--   - Total given (all donation types)
--   - Total received, broken out by direct / IE-support / IE-oppose / IE-unknown
--   - Dark money IE spent and EC spent
--   - Available election cycles (distinct values from both directions)
--
-- The page still fetches display rows (top-50 donations, relationships,
-- etc.) via individual queries, but those are fast because they have
-- LIMITs and use indexed columns.

CREATE OR REPLACE FUNCTION get_entity_profile_stats(
  p_entity_id uuid,
  p_cycle text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE
AS $$
  WITH
  -- Aggregate donations WHERE this entity is the DONOR
  given_agg AS (
    SELECT
      coalesce(sum(amount), 0) AS total_given
    FROM donations
    WHERE donor_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
  ),
  -- Aggregate donations WHERE this entity is the RECIPIENT
  -- Break out by type and support_oppose for credibility invariants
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
  ),
  -- Dark money totals (no cycle filter — dark money is cross-cycle)
  dm_agg AS (
    SELECT
      coalesce(sum(CASE WHEN type = 'independent_expenditure' THEN amount ELSE 0 END), 0)
        AS total_dm_ie_spent,
      coalesce(sum(CASE WHEN type = 'electioneering_communication' THEN amount ELSE 0 END), 0)
        AS total_dm_ec_spent
    FROM donations
    WHERE donor_id = p_entity_id
      AND type IN ('independent_expenditure', 'electioneering_communication')
  ),
  -- Available cycles from both directions
  cycles AS (
    SELECT DISTINCT cycle AS c
    FROM donations
    WHERE (donor_id = p_entity_id OR recipient_id = p_entity_id)
      AND cycle IS NOT NULL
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
$$;

GRANT EXECUTE ON FUNCTION get_entity_profile_stats(uuid, text) TO anon, authenticated, service_role;
