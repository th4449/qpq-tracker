-- 095_pac_donation_totals_rpc.sql
--
-- Replaces the N+1 query pattern in fec-reconciliation.js.
-- Instead of 4000 individual Supabase queries (2 per PAC × 2000 PACs),
-- this function aggregates inflows and outflows in two indexed scans
-- of the donations table, returning results in seconds.
--
-- Optional p_cycle parameter filters donations to a specific FEC cycle
-- so QPQ totals are compared apples-to-apples against FEC cycle totals.
-- Pass NULL to sum across all cycles (original behavior).

CREATE OR REPLACE FUNCTION aggregate_pac_donation_totals(pac_ids uuid[], p_cycle integer DEFAULT NULL)
RETURNS TABLE(
  entity_id uuid,
  total_inflows numeric,
  total_outflows numeric
) AS $$
  WITH pacs AS (
    SELECT unnest(pac_ids) AS id
  ),
  inflows AS (
    SELECT d.recipient_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.recipient_id = ANY(pac_ids)
      AND (p_cycle IS NULL OR d.cycle = p_cycle)
    GROUP BY d.recipient_id
  ),
  outflows AS (
    SELECT d.donor_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.donor_id = ANY(pac_ids)
      AND (p_cycle IS NULL OR d.cycle = p_cycle)
    GROUP BY d.donor_id
  )
  SELECT
    p.id AS entity_id,
    COALESCE(i.total, 0) AS total_inflows,
    COALESCE(o.total, 0) AS total_outflows
  FROM pacs p
  LEFT JOIN inflows i ON i.id = p.id
  LEFT JOIN outflows o ON o.id = p.id;
$$ LANGUAGE sql STABLE;
