-- 414: /fara counts principals and countries, not filing labels.
--
-- Three faults in get_fara_index() and get_fara_country() (migration 309):
--
--  1. They read every entity in the 'fara' sector that had a country in its
--     metadata. 215 of those are not foreign principals: U.S. organisations
--     the Senate lobbying loader tagged with country 'US' (212), 'GT' (1)
--     or blank (2). They showed as a jurisdiction called US with 213
--     "foreign principals". Now only is_foreign_principal rows count.
--
--  2. An early load split some lines of the Justice Department's file at
--     the wrong commas and stored the fragments as principals. Three of
--     them had an address fragment as their country ("Building 7",
--     "Edif San Marino Plazo Piso 3", "Washington"). Every such row has a
--     comma or a line break in its registration number, so that is the
--     test. The rows stay in the table; they are left out here.
--
--  3. The Justice Department files one country under several labels:
--     GERMANY and GERMANY, FEDERAL REPUBLIC OF; GREAT BRITAIN, UNITED
--     KINGDOM, ENGLAND, SCOTLAND and NORTHERN IRELAND. fara_country_aliases
--     maps each variant label to one country. Only labels for the same
--     state are merged. Former states with no single successor (USSR,
--     YUGOSLAVIA, CZECHOSLOVAKIA, GERMAN DEMOCRATIC REPUBLIC) and
--     territories keep their own entry.
--
-- The functions read fara_country ahead of country. Another loader can
-- overwrite country on a merged entity: JinkoSolar (U.S.) Inc., filed
-- under CHINA (registration 6170), carried 'US'.

CREATE TABLE IF NOT EXISTS fara_country_aliases (
  label   text PRIMARY KEY,   -- the label as filed
  country text NOT NULL       -- the label it is listed under
);

ALTER TABLE fara_country_aliases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fara_country_aliases_read ON fara_country_aliases;
CREATE POLICY fara_country_aliases_read ON fara_country_aliases FOR SELECT USING (true);

INSERT INTO fara_country_aliases (label, country) VALUES
  ('GERMANY, FEDERAL REPUBLIC OF', 'GERMANY'),
  ('GREAT BRITAIN',                'UNITED KINGDOM'),
  ('ENGLAND',                      'UNITED KINGDOM'),
  ('SCOTLAND',                     'UNITED KINGDOM'),
  ('NORTHERN IRELAND',             'UNITED KINGDOM'),
  ('TIMOR-LESTE (EAST TIMOR)',     'TIMOR-LESTE'),
  ('REPUBLIC OF SOUTH SUDAN',      'SOUTH SUDAN'),
  ('BURMA',                        'MYANMAR (BURMA)'),
  ('CEYLON (SRI LANKA)',           'SRI LANKA'),
  ('MACEDONIA',                    'NORTH MACEDONIA'),
  ('SOMALI DEMOCRATIC REPUBLIC',   'SOMALIA'),
  ('DAHOMEY',                      'BENIN'),
  ('ZAIRE',                        'CONGO, DEMOCRATIC REPUBLIC OF THE'),
  ('WESTERN SAMOA',                'SAMOA')
ON CONFLICT (label) DO UPDATE SET country = EXCLUDED.country;

UPDATE entities
SET metadata = metadata || jsonb_build_object('fara_country', 'CHINA')
WHERE sectors @> ARRAY['fara']
  AND metadata->>'is_foreign_principal' = 'true'
  AND metadata->>'fara_registration_number' = '6170'
  AND metadata->>'country' = 'US'
  AND name ILIKE 'jinkosolar (u.s.)%';

CREATE OR REPLACE FUNCTION get_fara_country(p_country text)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, extensions, pg_temp
AS $$
WITH target AS (
  SELECT coalesce((SELECT country FROM fara_country_aliases WHERE label = p_country), p_country) AS country
),
labels AS (
  SELECT country AS label FROM target
  UNION
  SELECT a.label FROM fara_country_aliases a JOIN target t ON t.country = a.country
),
principals AS (
  SELECT e.id, e.name, e.description,
         coalesce(e.metadata->>'fara_country', e.metadata->>'country') AS country
  FROM entities e
  WHERE e.sectors @> ARRAY['fara']
    AND e.metadata->>'is_foreign_principal' = 'true'
    AND coalesce(e.metadata->>'fara_registration_number', '') !~ '[,\r\n]'
    AND coalesce(e.metadata->>'fara_country', e.metadata->>'country') IN (SELECT label FROM labels)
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
    'country', (SELECT country FROM target),
    'labels', (SELECT jsonb_agg(DISTINCT country ORDER BY country) FROM principals),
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
WITH filed AS (
  SELECT e.id, coalesce(e.metadata->>'fara_country', e.metadata->>'country') AS label
  FROM entities e
  WHERE e.sectors @> ARRAY['fara']
    AND e.metadata->>'is_foreign_principal' = 'true'
    AND coalesce(e.metadata->>'fara_registration_number', '') !~ '[,\r\n]'
),
principals AS (
  SELECT f.id, f.label, coalesce(a.country, f.label) AS country
  FROM filed f
  LEFT JOIN fara_country_aliases a ON a.label = f.label
  WHERE f.label IS NOT NULL
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id, p.country
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
principal_counts AS (
  SELECT country, count(*) AS principals, count(DISTINCT label) AS labels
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
               'labels', pc.labels,
               'principals', pc.principals,
               'agents', coalesce(ac.agents, 0),
               'totalRegistrations', coalesce(ac.registrations, 0)
             ) ORDER BY coalesce(ac.registrations, 0) DESC)
    FROM principal_counts pc
    LEFT JOIN agent_counts ac ON ac.country = pc.country
  ), '[]'::jsonb),
  'labelsAsFiled', (SELECT count(DISTINCT label) FROM principals),
  'distinctAgents', (SELECT count(DISTINCT agent_id) FROM agent_rels)
);
$$;
