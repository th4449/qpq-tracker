-- 085_sankey_support_oppose.sql
-- Fix Sankey diagram to distinguish support vs oppose independent expenditures.
-- Previously, oppose spending (e.g. Fairshake spending $10M against Porter)
-- rendered as a flow TO Porter, making it look like a donation.
-- Now the RPC groups by support_oppose and passes it through to the frontend.

CREATE OR REPLACE FUNCTION public.get_sankey_graph(
  p_sector text DEFAULT 'all',
  p_party text DEFAULT NULL,
  p_limit integer DEFAULT 200
)
RETURNS json
LANGUAGE plpgsql
STABLE
SET statement_timeout TO '30s'
AS $function$
DECLARE
  result json;
  valid_sectors text[] := ARRAY[
    'agriculture', 'chemicals', 'corn', 'crypto', 'defense',
    'energy_fossil_fuels', 'finance_banking', 'insurance',
    'israel_lobby', 'pharmaceuticals', 'sugar', 'tech_ai', 'utilities'
  ];
BEGIN
  WITH top_flows AS (
    SELECT d.donor_id, d.recipient_id,
           COALESCE(d.metadata->>'support_oppose', 'S') as support_oppose,
           sum(d.amount) as total_amount,
           count(*) as donation_count,
           max(d.date) as last_date
    FROM donations d
    JOIN entities donor ON donor.id = d.donor_id
    JOIN entities recip ON recip.id = d.recipient_id
    WHERE (p_sector = 'all'
           OR p_sector = ANY(donor.sectors)
           OR (donor.type = 'pac' AND p_sector = ANY(recip.sectors)))
      AND (p_party IS NULL OR donor.metadata->>'party' = p_party OR recip.metadata->>'party' = p_party)
    GROUP BY d.donor_id, d.recipient_id, COALESCE(d.metadata->>'support_oppose', 'S')
    ORDER BY total_amount DESC
    LIMIT p_limit
  ),
  flow_entity_ids AS (
    SELECT donor_id as id FROM top_flows
    UNION
    SELECT recipient_id as id FROM top_flows
  ),
  flow_entities AS (
    SELECT e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
    FROM entities e
    JOIN flow_entity_ids fei ON fei.id = e.id
  ),
  vote_edges AS (
    SELECT v.member_entity_id, v.outcome_id, v.vote_position
    FROM votes v
    WHERE v.member_entity_id IN (SELECT id FROM flow_entity_ids)
    LIMIT 200
  ),
  outcome_nodes AS (
    SELECT po.id, po.title, po.type, po.status, po.description
    FROM policy_outcomes po
    WHERE po.id IN (SELECT outcome_id FROM vote_edges)
  ),
  nodes AS (
    SELECT json_agg(json_build_object(
      'id', id, 'label', label, 'kind', kind, 'party', party,
      'sectors', sectors, 'description', description, 'status', status
    )) as arr
    FROM (
      SELECT id, name as label, type as kind, party, sectors, description, null::text as status
      FROM flow_entities
      UNION ALL
      SELECT id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
      FROM outcome_nodes
    ) combined
  ),
  edges AS (
    SELECT json_agg(json_build_object(
      'source', source, 'target', target, 'type', edge_type,
      'amount', amount, 'count', cnt, 'last_date', last_date,
      'support_oppose', support_oppose
    )) as arr
    FROM (
      SELECT donor_id as source, recipient_id as target, 'donation' as edge_type,
             total_amount as amount, donation_count as cnt, last_date,
             support_oppose
      FROM top_flows
      UNION ALL
      SELECT member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
             null::numeric, null::bigint, null::date,
             null::text as support_oppose
      FROM vote_edges
    ) combined
  )
  SELECT json_build_object(
    'nodes', COALESCE((SELECT arr FROM nodes), '[]'::json),
    'edges', COALESCE((SELECT arr FROM edges), '[]'::json),
    'sectors', (SELECT json_agg(s) FROM unnest(valid_sectors) s),
    'activeSector', p_sector
  ) INTO result;

  RETURN result;
END;
$function$;
