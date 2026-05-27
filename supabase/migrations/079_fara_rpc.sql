-- migration 079: RPC function for FARA page
-- Replaces fetchAll on 3,400+ FARA entities + batched relationship queries.

CREATE OR REPLACE FUNCTION get_fara_data()
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  result jsonb;
BEGIN
  WITH fara_entities AS (
    SELECT id, name, description, metadata
    FROM entities
    WHERE 'fara' = ANY(sectors)
  ),
  -- Principals have a country in metadata
  principals AS (
    SELECT
      id, name, description,
      metadata->>'country' AS country
    FROM fara_entities
    WHERE metadata->>'country' IS NOT NULL
  ),
  -- Agent-to-principal relationships (employed_by)
  agent_rels AS (
    SELECT r.source_entity_id AS agent_id, r.target_entity_id AS principal_id
    FROM relationships r
    WHERE r.relationship_type = 'employed_by'
      AND r.target_entity_id IN (SELECT id FROM principals)
  ),
  -- Agent entity details (may or may not be in fara_entities)
  agent_details AS (
    SELECT DISTINCT ON (e.id) e.id, e.name, e.description
    FROM entities e
    JOIN agent_rels ar ON ar.agent_id = e.id
  ),
  -- Group by country
  country_principals AS (
    SELECT
      p.country,
      jsonb_agg(DISTINCT jsonb_build_object(
        'id', p.id, 'name', p.name, 'description', p.description, 'country', p.country
      )) AS principals,
      count(DISTINCT p.id) AS principal_count
    FROM principals p
    GROUP BY p.country
  ),
  country_agents AS (
    SELECT
      p.country,
      jsonb_agg(DISTINCT jsonb_build_object(
        'id', ad.id, 'name', ad.name, 'description', ad.description,
        'principalIds', (
          SELECT jsonb_agg(ar2.principal_id)
          FROM agent_rels ar2
          WHERE ar2.agent_id = ad.id
            AND ar2.principal_id IN (SELECT id FROM principals WHERE principals.country = p.country)
        )
      )) AS agents,
      count(DISTINCT ar.agent_id) AS agent_count
    FROM agent_rels ar
    JOIN principals p ON p.id = ar.principal_id
    JOIN agent_details ad ON ad.id = ar.agent_id
    GROUP BY p.country
  ),
  -- Registration counts per country
  country_reg_counts AS (
    SELECT
      p.country,
      count(*) AS total_registrations
    FROM agent_rels ar
    JOIN principals p ON p.id = ar.principal_id
    GROUP BY p.country
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'country', cp.country,
      'principals', cp.principals,
      'agents', coalesce(ca.agents, '[]'::jsonb),
      'totalRegistrations', coalesce(crc.total_registrations, 0)
    ) ORDER BY coalesce(crc.total_registrations, 0) DESC
  ), '[]'::jsonb) INTO result
  FROM country_principals cp
  LEFT JOIN country_agents ca ON ca.country = cp.country
  LEFT JOIN country_reg_counts crc ON crc.country = cp.country;

  RETURN result;
END;
$$;
