-- 086_fix_pac_spenders_support_oppose.sql
--
-- Fix: get_top_pac_spenders was counting ALL donations from PACs,
-- including independent expenditures that OPPOSE a candidate.
-- IE-opposing money (e.g. $118M from MAGA Inc "opposing" Harris)
-- is money spent AGAINST a candidate, not "PAC giving."
--
-- This is the same fix applied to get_top_donors and get_top_recipients
-- in migration 083, now applied to get_top_pac_spenders which was
-- missed in that patch.
--
-- Also adds support/oppose split columns so the leaderboard can
-- show the breakdown.

CREATE OR REPLACE FUNCTION get_top_pac_spenders(n integer DEFAULT 10)
RETURNS TABLE(
  entity_id uuid,
  entity_name text,
  total_amount numeric,
  support_amount numeric,
  oppose_amount numeric
)
LANGUAGE sql STABLE
AS $$
  SELECT
    e.id AS entity_id,
    e.name AS entity_name,
    -- total_amount = support giving only (excludes oppose IEs)
    sum(d.amount) FILTER (
      WHERE NOT (
        d.type = 'independent_expenditure'
        AND d.metadata->>'support_oppose' = 'O'
      )
    ) AS total_amount,
    -- support_amount = direct + IE-support
    sum(d.amount) FILTER (
      WHERE NOT (
        d.type = 'independent_expenditure'
        AND d.metadata->>'support_oppose' = 'O'
      )
    ) AS support_amount,
    -- oppose_amount = IE-oppose only
    COALESCE(sum(d.amount) FILTER (
      WHERE d.type = 'independent_expenditure'
        AND d.metadata->>'support_oppose' = 'O'
    ), 0) AS oppose_amount
  FROM donations d
  JOIN entities e ON e.id = d.donor_id
  WHERE e.type = 'pac'
  GROUP BY e.id, e.name
  ORDER BY total_amount DESC NULLS LAST
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_top_pac_spenders(integer) TO anon, authenticated, service_role;
