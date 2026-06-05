-- 083_fix_leaderboard_ie_oppose.sql
--
-- Fix: get_top_recipients was counting independent expenditures that
-- OPPOSE a candidate as "receipts." IE-opposing money ($118M from MAGA
-- Inc "opposing" Harris) is money spent AGAINST the candidate, not money
-- received by them. This inflated recipient totals and caused the
-- leaderboard to show Kamala Harris receiving money from MAGA Inc.
--
-- Also fixes get_top_donors to exclude IE-opposing from "giving" totals
-- since spending money to oppose a candidate is not the same as giving
-- to them.

-- 1. Fix get_top_recipients: exclude IE-opposing donations
CREATE OR REPLACE FUNCTION get_top_recipients(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
AS $$
  WITH agg AS (
    SELECT recipient_id, sum(amount) AS total
    FROM donations
    WHERE NOT (
      type = 'independent_expenditure'
      AND metadata->>'support_oppose' = 'O'
    )
    GROUP BY recipient_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT a.recipient_id, e.name, e.type, a.total
  FROM agg a
  JOIN entities e ON e.id = a.recipient_id
  ORDER BY a.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_recipients(integer) TO anon, authenticated, service_role;

-- 2. Fix get_top_donors: exclude IE-opposing from "giving" totals
-- IE-opposing is spending money against someone, not giving to them.
CREATE OR REPLACE FUNCTION get_top_donors(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
AS $$
  WITH agg AS (
    SELECT donor_id, sum(amount) AS total
    FROM donations
    WHERE NOT (
      type = 'independent_expenditure'
      AND metadata->>'support_oppose' = 'O'
    )
    GROUP BY donor_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT a.donor_id, e.name, e.type, a.total
  FROM agg a
  JOIN entities e ON e.id = a.donor_id
  ORDER BY a.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_donors(integer) TO anon, authenticated, service_role;
