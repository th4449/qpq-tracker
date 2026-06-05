-- 084_optimize_leaderboard_functions.sql
--
-- The get_top_donors RPC timed out on 900K+ rows because the original
-- query did a single GROUP BY with a JSONB filter on every row.
--
-- Fix: split the aggregation into two passes via UNION ALL:
--   1. Non-IE donations (fast scan, no JSONB access needed)
--   2. IE donations that are NOT opposing (small subset, JSONB filter)
-- Then combine and take top N. Also set statement_timeout = 60s to
-- prevent the Supabase default timeout from killing the query.

-- Optimized get_top_recipients
CREATE OR REPLACE FUNCTION get_top_recipients(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
SET statement_timeout = '60s'
AS $$
  WITH agg AS (
    SELECT recipient_id, sum(amount) AS total
    FROM donations
    WHERE type IS DISTINCT FROM 'independent_expenditure'
    GROUP BY recipient_id
    UNION ALL
    SELECT recipient_id, sum(amount) AS total
    FROM donations
    WHERE type = 'independent_expenditure'
      AND (metadata->>'support_oppose') IS DISTINCT FROM 'O'
    GROUP BY recipient_id
  ),
  combined AS (
    SELECT recipient_id, sum(total) AS total
    FROM agg
    GROUP BY recipient_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT c.recipient_id, e.name, e.type, c.total
  FROM combined c
  JOIN entities e ON e.id = c.recipient_id
  ORDER BY c.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_recipients(integer) TO anon, authenticated, service_role;

-- Optimized get_top_donors
CREATE OR REPLACE FUNCTION get_top_donors(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
SET statement_timeout = '60s'
AS $$
  WITH agg AS (
    SELECT donor_id, sum(amount) AS total
    FROM donations
    WHERE type IS DISTINCT FROM 'independent_expenditure'
    GROUP BY donor_id
    UNION ALL
    SELECT donor_id, sum(amount) AS total
    FROM donations
    WHERE type = 'independent_expenditure'
      AND (metadata->>'support_oppose') IS DISTINCT FROM 'O'
    GROUP BY donor_id
  ),
  combined AS (
    SELECT donor_id, sum(total) AS total
    FROM agg
    GROUP BY donor_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT c.donor_id, e.name, e.type, c.total
  FROM combined c
  JOIN entities e ON e.id = c.donor_id
  ORDER BY c.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_donors(integer) TO anon, authenticated, service_role;
