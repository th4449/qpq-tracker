-- migration 091: fix get_fara_data() statement timeout
--
-- Root cause of the /fara page showing zero data: the original RPC
-- (migration 079) built the per-country agent list with a correlated
-- subquery that re-scanned the unindexed `principals` CTE (~12,500 rows)
-- for every (agent, country) pair (~12,000 pairs). The query exceeded the
-- database statement timeout for both the service role and the anon role,
-- so the page received an error and rendered "0 foreign principals".
--
-- This rewrite computes the agent -> country -> principalIds mapping in a
-- single grouped pass (no correlated subqueries). Execution time drops
-- from >timeout to ~0.5s. Output shape is unchanged:
--   [{ country, principals[], agents[{..., principalIds[]}], totalRegistrations }]

CREATE OR REPLACE FUNCTION get_fara_data()
RETURNS jsonb
LANGUAGE sql STABLE
AS $$
WITH principals AS (
  -- FARA foreign principals: tagged 'fara' and carrying a country
  SELECT id, name, description, metadata->>'country' AS country
  FROM entities
  WHERE 'fara' = ANY(sectors)
    AND metadata->>'country' IS NOT NULL
),
agent_rels AS (
  -- Agent-to-principal registrations (employed_by), with the
  -- principal's country attached so we only join once
  SELECT r.source_entity_id AS agent_id,
         r.target_entity_id AS principal_id,
         p.country
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
agent_country AS (
  -- One row per (agent, country) with that country's principal ids
  -- aggregated up front — replaces the correlated subquery in v079
  SELECT ar.agent_id,
         ar.country,
         jsonb_agg(DISTINCT ar.principal_id) AS principal_ids
  FROM agent_rels ar
  GROUP BY ar.agent_id, ar.country
),
agent_details AS (
  SELECT e.id, e.name, e.description
  FROM entities e
  WHERE e.id IN (SELECT DISTINCT agent_id FROM agent_rels)
),
country_principals AS (
  SELECT country,
         jsonb_agg(
           jsonb_build_object(
             'id', id, 'name', name,
             'description', description, 'country', country
           ) ORDER BY name
         ) AS principals
  FROM principals
  GROUP BY country
),
country_agents AS (
  SELECT ac.country,
         jsonb_agg(
           jsonb_build_object(
             'id', ad.id, 'name', ad.name, 'description', ad.description,
             'principalIds', ac.principal_ids
           ) ORDER BY ad.name
         ) AS agents
  FROM agent_country ac
  JOIN agent_details ad ON ad.id = ac.agent_id
  GROUP BY ac.country
),
country_reg_counts AS (
  SELECT country, count(*) AS total_registrations
  FROM agent_rels
  GROUP BY country
)
SELECT coalesce(jsonb_agg(
  jsonb_build_object(
    'country', cp.country,
    'principals', cp.principals,
    'agents', coalesce(ca.agents, '[]'::jsonb),
    'totalRegistrations', coalesce(crc.total_registrations, 0)
  ) ORDER BY coalesce(crc.total_registrations, 0) DESC
), '[]'::jsonb)
FROM country_principals cp
LEFT JOIN country_agents ca ON ca.country = cp.country
LEFT JOIN country_reg_counts crc ON crc.country = cp.country;
$$;
