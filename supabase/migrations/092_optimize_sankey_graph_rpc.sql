-- migration 092: optimize get_sankey_graph() for sector-filtered queries
--
-- Root cause of /money-flow hanging on "Loading money flow data...":
-- the sector-filtered path of get_sankey_graph (migration 085) scanned and
-- grouped ALL ~1M donation rows because the filter
--   (p_sector = ANY(donor.sectors) OR (donor.type='pac' AND p_sector = ANY(recip.sectors)))
-- is an OR across two joined tables that no index can serve. Warm runtime
-- was ~14.5s — past serverless timeouts, so the client fetch hung or died.
--
-- Fix: when a sector is selected, drive the donation scan from the (small)
-- set of sector-tagged entity ids so idx_donations_donor_id /
-- idx_donations_recipient_id are used:
--   branch 1: donations FROM sector-tagged donors
--   branch 2: donations from PACs TO sector-tagged recipients, excluding
--             donors already covered by branch 1 (no double counting)
-- Warm runtime drops to ~1s. The p_sector='all' path is unchanged.
--
-- Output parity was verified against the previous version in production
-- (donation edge sets identical for crypto/NULL, defense/NULL,
-- pharmaceuticals/'R'; vote edge counts identical) before replacing.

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
  IF p_sector = 'all' THEN
    -- Unfiltered view: same single-pass aggregation as migration 085
    WITH top_flows AS (
      SELECT d.donor_id, d.recipient_id,
             COALESCE(d.metadata->>'support_oppose', 'S') as support_oppose,
             sum(d.amount) as total_amount,
             count(*) as donation_count,
             max(d.date) as last_date
      FROM donations d
      JOIN entities donor ON donor.id = d.donor_id
      JOIN entities recip ON recip.id = d.recipient_id
      WHERE (p_party IS NULL OR donor.metadata->>'party' = p_party OR recip.metadata->>'party' = p_party)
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
  ELSE
    -- Sector-filtered view: drive the donation scan from the (small) set
    -- of sector-tagged entities so the donor_id / recipient_id indexes
    -- are used, instead of scanning and grouping all donations.
    WITH sector_ids AS (
      SELECT id FROM entities WHERE p_sector = ANY(sectors)
    ),
    candidate_donations AS (
      -- Donations FROM sector-tagged donors
      SELECT d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      FROM donations d
      WHERE d.donor_id IN (SELECT id FROM sector_ids)
      UNION ALL
      -- Donations from PACs TO sector-tagged recipients (donor not
      -- already counted in the first branch)
      SELECT d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      FROM donations d
      JOIN entities donor ON donor.id = d.donor_id AND donor.type = 'pac'
      WHERE d.recipient_id IN (SELECT id FROM sector_ids)
        AND d.donor_id NOT IN (SELECT id FROM sector_ids)
    ),
    top_flows AS (
      SELECT cd.donor_id, cd.recipient_id,
             COALESCE(cd.metadata->>'support_oppose', 'S') as support_oppose,
             sum(cd.amount) as total_amount,
             count(*) as donation_count,
             max(cd.date) as last_date
      FROM candidate_donations cd
      JOIN entities donor ON donor.id = cd.donor_id
      JOIN entities recip ON recip.id = cd.recipient_id
      WHERE (p_party IS NULL OR donor.metadata->>'party' = p_party OR recip.metadata->>'party' = p_party)
      GROUP BY cd.donor_id, cd.recipient_id, COALESCE(cd.metadata->>'support_oppose', 'S')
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
  END IF;

  RETURN result;
END;
$function$;
