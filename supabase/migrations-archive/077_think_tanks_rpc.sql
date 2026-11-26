-- migration 077: RPC function for think tanks page
-- Replaces 6+ sequential fetchAll calls + JS-side aggregation.

CREATE OR REPLACE FUNCTION get_think_tank_data()
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  result jsonb;
BEGIN
  WITH think_tanks AS (
    SELECT id, name, type, description, sectors, metadata
    FROM entities
    WHERE 'think_tanks' = ANY(sectors)
  ),
  -- Donations TO think tanks
  tt_donations AS (
    SELECT d.donor_id, d.recipient_id, d.amount
    FROM donations d
    WHERE d.recipient_id IN (SELECT id FROM think_tanks)
  ),
  -- Donor entity details
  donor_entities AS (
    SELECT DISTINCT ON (e.id) e.id, e.name, e.type
    FROM entities e
    JOIN tt_donations td ON td.donor_id = e.id
  ),
  -- Think tank summaries
  tt_summaries AS (
    SELECT
      tt.id,
      tt.name,
      tt.description,
      tt.sectors,
      coalesce(sum(td.amount), 0) AS total_funding,
      count(DISTINCT td.donor_id) AS funder_count
    FROM think_tanks tt
    LEFT JOIN tt_donations td ON td.recipient_id = tt.id
    GROUP BY tt.id, tt.name, tt.description, tt.sectors
    ORDER BY total_funding DESC
  ),
  -- Policy links: think tank -> outcome via relationships
  policy_rels AS (
    SELECT
      r.source_entity_id AS tt_id,
      tt.name AS tt_name,
      po.id AS outcome_id,
      po.title AS outcome_title,
      po.status AS outcome_status,
      r.description
    FROM relationships r
    JOIN think_tanks tt ON tt.id = r.source_entity_id
    JOIN policy_outcomes po ON po.id = r.target_outcome_id
    WHERE r.target_outcome_id IS NOT NULL
  ),
  -- Funder aggregation: how much each donor gave to which think tanks
  funder_agg AS (
    SELECT
      de.id,
      de.name,
      de.type,
      sum(td.amount) AS total_donated,
      jsonb_agg(DISTINCT jsonb_build_object(
        'name', tt.name, 'amount', td.amount
      )) AS think_tanks_funded
    FROM tt_donations td
    JOIN donor_entities de ON de.id = td.donor_id
    JOIN think_tanks tt ON tt.id = td.recipient_id
    GROUP BY de.id, de.name, de.type
    ORDER BY total_donated DESC
    LIMIT 50
  ),
  -- Influence chains: donor -> think tank -> outcomes
  chains AS (
    SELECT
      de.name AS funder_name,
      de.id AS funder_id,
      tt.name AS tt_name,
      tt.id AS tt_id,
      sum(td.amount) AS amount,
      coalesce((
        SELECT jsonb_agg(DISTINCT jsonb_build_object(
          'outcomeTitle', pr.outcome_title,
          'outcomeId', pr.outcome_id,
          'outcomeStatus', pr.outcome_status
        ))
        FROM policy_rels pr
        WHERE pr.tt_id = tt.id
      ), '[]'::jsonb) AS policy_links
    FROM tt_donations td
    JOIN donor_entities de ON de.id = td.donor_id
    JOIN think_tanks tt ON tt.id = td.recipient_id
    GROUP BY de.name, de.id, tt.name, tt.id
    ORDER BY amount DESC
    LIMIT 200
  )
  SELECT jsonb_build_object(
    'thinkTanks', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description,
      'sectors', sectors, 'totalFunding', total_funding,
      'funderCount', funder_count, 'publicationCount', 0,
      'policyLinkCount', (SELECT count(*) FROM policy_rels pr WHERE pr.tt_id = tt_summaries.id)
    )), '[]'::jsonb) FROM tt_summaries),
    'funders', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type,
      'totalDonated', total_donated,
      'thinkTanks', think_tanks_funded
    )), '[]'::jsonb) FROM funder_agg),
    'policyLinks', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'outcomeTitle', outcome_title, 'outcomeId', outcome_id,
      'outcomeStatus', outcome_status, 'description', description
    )), '[]'::jsonb) FROM policy_rels),
    'chains', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'funderName', funder_name, 'funderId', funder_id,
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'amount', amount, 'policyLinks', policy_links
    )), '[]'::jsonb) FROM chains)
  ) INTO result;

  RETURN result;
END;
$$;
