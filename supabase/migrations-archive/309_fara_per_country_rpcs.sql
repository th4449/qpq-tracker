-- 309: per-country FARA reads.
--
-- /fara/[country] called get_fara_data(), which returns every country:
-- 276 jurisdictions, 4.7 MB. Next's Data Cache skips responses over
-- 2 MB, so every country render pulled the full payload from Postgres.
-- On 2026-10-28 at 15:25 UTC a sweep of the country pages ran it ~340
-- times in three minutes. The 30-connection PostgREST pool drained,
-- statements hit the timeout, and Postgres crashed and restarted at
-- 15:28. /policy, /entity and /think-tanks failed with it.
--
--  * get_fara_country(p_country): one country, same shape as one element
--    of get_fara_data(). NULL when no principal carries that country.
--  * get_fara_index(): per-country counts plus the distinct agent count
--    for the /fara index. A few KB.
--
-- Both filter with sectors @> ARRAY['fara'] so idx_entities_sectors (GIN)
-- applies; 'fara' = ANY(sectors) cannot use it. get_fara_data() stays
-- for now; nothing calls it once this deploys.

CREATE OR REPLACE FUNCTION get_fara_country(p_country text)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, extensions, pg_temp
AS $$
WITH principals AS (
  SELECT id, name, description, metadata->>'country' AS country
  FROM entities
  WHERE sectors @> ARRAY['fara']
    AND metadata->>'country' = p_country
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id,
         r.target_entity_id AS principal_id
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
agent_principals AS (
  SELECT agent_id, jsonb_agg(DISTINCT principal_id) AS principal_ids
  FROM agent_rels
  GROUP BY agent_id
)
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM principals) THEN NULL ELSE
  jsonb_build_object(
    'country', p_country,
    'principals', (
      SELECT jsonb_agg(
               jsonb_build_object(
                 'id', id, 'name', name,
                 'description', description, 'country', country
               ) ORDER BY name)
      FROM principals
    ),
    'agents', coalesce((
      SELECT jsonb_agg(
               jsonb_build_object(
                 'id', e.id, 'name', e.name, 'description', e.description,
                 'principalIds', ap.principal_ids
               ) ORDER BY e.name)
      FROM agent_principals ap
      JOIN entities e ON e.id = ap.agent_id
    ), '[]'::jsonb),
    'totalRegistrations', (SELECT count(*) FROM agent_rels)
  )
END;
$$;

CREATE OR REPLACE FUNCTION get_fara_index()
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, extensions, pg_temp
AS $$
WITH principals AS (
  SELECT id, metadata->>'country' AS country
  FROM entities
  WHERE sectors @> ARRAY['fara']
    AND metadata->>'country' IS NOT NULL
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id, p.country
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
principal_counts AS (
  SELECT country, count(*) AS principals
  FROM principals
  GROUP BY country
),
agent_counts AS (
  SELECT country,
         count(DISTINCT agent_id) AS agents,
         count(*) AS registrations
  FROM agent_rels
  GROUP BY country
)
SELECT jsonb_build_object(
  'countries', coalesce((
    SELECT jsonb_agg(
             jsonb_build_object(
               'country', pc.country,
               'principals', pc.principals,
               'agents', coalesce(ac.agents, 0),
               'totalRegistrations', coalesce(ac.registrations, 0)
             ) ORDER BY coalesce(ac.registrations, 0) DESC)
    FROM principal_counts pc
    LEFT JOIN agent_counts ac ON ac.country = pc.country
  ), '[]'::jsonb),
  'distinctAgents', (SELECT count(DISTINCT agent_id) FROM agent_rels)
);
$$;
