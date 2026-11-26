-- migration 093: Fix Israel Lobby RPC support/oppose handling
--
-- Bug: get_israel_lobby_data() counted oppose independent expenditures
-- as money "received" by candidates. This made targets like Jamaal Bowman
-- ($9.8M oppose) and Cori Bush ($5.2M oppose) appear as top recipients
-- when United Democracy Project actually spent AGAINST them in their
-- 2024 primaries.
--
-- Fix: separate support and oppose amounts in both pac_donations CTE
-- and recipient_totals CTE. Return totalReceived (support only) and
-- totalOpposed (oppose only) so the front-end can display them
-- distinctly. Same fix pattern as migrations 083, 084, 086.

CREATE OR REPLACE FUNCTION get_israel_lobby_data()
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  result jsonb;
BEGIN
  WITH lobby_entities AS (
    SELECT id, name, type, description, metadata, sectors
    FROM entities
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  lobby_pacs AS (
    SELECT id, name FROM lobby_entities WHERE type = 'pac'
  ),
  lobby_outcomes AS (
    SELECT id, title, type, status, description
    FROM policy_outcomes
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  -- Donations from lobby PACs to recipients, with support/oppose flag
  pac_donations AS (
    SELECT
      d.donor_id,
      d.recipient_id,
      d.amount,
      COALESCE(d.metadata->>'support_oppose', 'S') AS support_oppose,
      d.type AS donation_type
    FROM donations d
    JOIN lobby_pacs lp ON lp.id = d.donor_id
  ),
  -- Recipient entity details
  recipient_info AS (
    SELECT DISTINCT ON (e.id)
      e.id, e.name,
      e.metadata->>'party' AS party,
      e.metadata->>'state' AS state,
      e.metadata->>'chamber' AS chamber
    FROM entities e
    JOIN pac_donations pd ON pd.recipient_id = e.id
  ),
  -- Recipient totals — separate support vs oppose
  recipient_totals AS (
    SELECT
      ri.id, ri.name, ri.party, ri.state, ri.chamber,
      COALESCE(sum(pd.amount) FILTER (
        WHERE NOT (
          pd.donation_type = 'independent_expenditure'
          AND pd.support_oppose = 'O'
        )
      ), 0) AS total_support,
      COALESCE(sum(pd.amount) FILTER (
        WHERE pd.donation_type = 'independent_expenditure'
          AND pd.support_oppose = 'O'
      ), 0) AS total_opposed,
      jsonb_agg(DISTINCT jsonb_build_object(
        'pacName', lp.name,
        'amount', pd.amount,
        'supportOppose', pd.support_oppose
      )) AS donors
    FROM pac_donations pd
    JOIN recipient_info ri ON ri.id = pd.recipient_id
    JOIN lobby_pacs lp ON lp.id = pd.donor_id
    GROUP BY ri.id, ri.name, ri.party, ri.state, ri.chamber
    ORDER BY total_support DESC
  ),
  -- Lobby advocacy positions on outcomes
  advocacy AS (
    SELECT DISTINCT ON (r.target_outcome_id)
      r.target_outcome_id AS outcome_id,
      CASE WHEN r.relationship_type = 'advocated_for' THEN 'for' ELSE 'against' END AS position
    FROM relationships r
    JOIN lobby_entities le ON le.id = r.source_entity_id
    WHERE r.relationship_type IN ('advocated_for', 'advocated_against')
      AND r.target_outcome_id IS NOT NULL
  ),
  -- PAC summaries — separate support vs oppose in total_spent
  pac_summaries AS (
    SELECT
      lp.id, lp.name,
      le.description,
      COALESCE(sum(pd.amount) FILTER (
        WHERE NOT (
          pd.donation_type = 'independent_expenditure'
          AND pd.support_oppose = 'O'
        )
      ), 0) AS total_support,
      COALESCE(sum(pd.amount) FILTER (
        WHERE pd.donation_type = 'independent_expenditure'
          AND pd.support_oppose = 'O'
      ), 0) AS total_oppose,
      count(DISTINCT pd.recipient_id) AS recipient_count
    FROM lobby_pacs lp
    JOIN lobby_entities le ON le.id = lp.id
    LEFT JOIN pac_donations pd ON pd.donor_id = lp.id
    GROUP BY lp.id, lp.name, le.description
    ORDER BY total_support DESC
  ),
  -- Vote counts per outcome
  outcome_vote_counts AS (
    SELECT
      r.target_outcome_id AS outcome_id,
      count(*) AS vote_count
    FROM relationships r
    WHERE r.relationship_type = 'voted_on'
      AND r.target_outcome_id IN (SELECT id FROM lobby_outcomes)
    GROUP BY r.target_outcome_id
  ),
  -- Organizations (non-PAC entities)
  lobby_orgs AS (
    SELECT id, name, description
    FROM lobby_entities
    WHERE type = 'organization'
  )
  SELECT jsonb_build_object(
    'pacs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description,
      'totalSpent', total_support, 'totalSupport', total_support,
      'totalOppose', total_oppose, 'recipientCount', recipient_count
    )), '[]'::jsonb) FROM pac_summaries),
    'recipients', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'party', party, 'state', state,
      'chamber', chamber,
      'totalReceived', total_support,
      'totalOpposed', total_opposed,
      'donors', donors,
      'qpqScore', null, 'qpqDetails', '[]'::jsonb
    )), '[]'::jsonb) FROM recipient_totals),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', lo.id, 'title', lo.title, 'type', lo.type,
      'status', lo.status, 'description', lo.description,
      'voteCount', coalesce(ovc.vote_count, 0)
    )), '[]'::jsonb) FROM lobby_outcomes lo
    LEFT JOIN outcome_vote_counts ovc ON ovc.outcome_id = lo.id),
    'orgs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description
    )), '[]'::jsonb) FROM lobby_orgs)
  ) INTO result;

  RETURN result;
END;
$$;
