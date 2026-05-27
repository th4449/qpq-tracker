-- migration 080: RPC functions for the Leaderboard page
-- Creates 7 functions that the leaderboard page calls via supabase.rpc().
-- These were previously missing from the migration set, causing the page
-- to show "No donation data yet" for every section.
--
-- Performance note: get_top_donors and get_top_recipients aggregate in a
-- subquery BEFORE joining to entities for names. Joining during the GROUP BY
-- caused statement timeouts on 560K+ donation rows.

-- =============================================================================
-- 1. get_top_donors(n) — entities who gave the most money (as donors)
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_donors(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
AS $$
  WITH agg AS (
    SELECT donor_id, sum(amount) AS total
    FROM donations
    GROUP BY donor_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT a.donor_id, e.name, e.type, a.total
  FROM agg a
  JOIN entities e ON e.id = a.donor_id
  ORDER BY a.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_donors(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 2. get_top_recipients(n) — entities who received the most money
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_recipients(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
LANGUAGE sql STABLE
AS $$
  WITH agg AS (
    SELECT recipient_id, sum(amount) AS total
    FROM donations
    GROUP BY recipient_id
    ORDER BY total DESC
    LIMIT n
  )
  SELECT a.recipient_id, e.name, e.type, a.total
  FROM agg a
  JOIN entities e ON e.id = a.recipient_id
  ORDER BY a.total DESC;
$$;

GRANT EXECUTE ON FUNCTION get_top_recipients(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 3. get_top_pac_spenders(n) — PAC-type entities who gave the most
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_pac_spenders(n integer DEFAULT 10)
RETURNS TABLE(entity_id uuid, entity_name text, total_amount numeric)
LANGUAGE sql STABLE
AS $$
  SELECT
    e.id AS entity_id,
    e.name AS entity_name,
    sum(d.amount) AS total_amount
  FROM donations d
  JOIN entities e ON e.id = d.donor_id
  WHERE e.type = 'pac'
  GROUP BY e.id, e.name
  ORDER BY total_amount DESC
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_top_pac_spenders(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 4. get_top_connected(n) — entities with the most relationship edges
--    Counts both directions: where entity is source OR target.
--    Filters out junk entries:
--      - names < 4 chars
--      - person-type without a space (single first names)
--      - all-caps names (FEC filing artifacts)
--      - LASTNAME, FIRSTNAME patterns (misclassified persons)
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_connected(n integer DEFAULT 15)
RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, degree bigint)
LANGUAGE sql STABLE
AS $$
  WITH edge_counts AS (
    SELECT entity_id, count(*) AS degree
    FROM (
      SELECT source_entity_id AS entity_id FROM relationships
      UNION ALL
      SELECT target_entity_id AS entity_id FROM relationships
      WHERE target_entity_id IS NOT NULL
    ) edges
    GROUP BY entity_id
  )
  SELECT
    e.id AS entity_id,
    e.name AS entity_name,
    e.type AS entity_type,
    ec.degree
  FROM edge_counts ec
  JOIN entities e ON e.id = ec.entity_id
  WHERE
    -- Names must be at least 4 characters
    length(trim(e.name)) >= 4
    -- For persons, require a space (first + last name)
    AND (e.type <> 'person' OR e.name LIKE '% %')
    -- Filter out all-caps names (likely data artifacts from FEC filings)
    AND e.name ~ '[a-z]'
    -- Filter out LASTNAME, FIRSTNAME patterns (misclassified persons)
    AND e.name !~ '^[A-Z]+, [A-Z]+'
  ORDER BY ec.degree DESC
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_top_connected(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 5. get_top_voted_bills(n) — policy outcomes with the most voted_on relationships
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_voted_bills(n integer DEFAULT 10)
RETURNS TABLE(outcome_id uuid, outcome_title text, outcome_status text, vote_count bigint)
LANGUAGE sql STABLE
AS $$
  SELECT
    po.id AS outcome_id,
    po.title AS outcome_title,
    po.status AS outcome_status,
    count(r.id) AS vote_count
  FROM policy_outcomes po
  JOIN relationships r ON r.target_outcome_id = po.id
    AND r.relationship_type = 'voted_on'
  GROUP BY po.id, po.title, po.status
  ORDER BY vote_count DESC
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_top_voted_bills(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 6. get_top_connected_bills(n) — policy outcomes with the most total relationships
-- =============================================================================
CREATE OR REPLACE FUNCTION get_top_connected_bills(n integer DEFAULT 10)
RETURNS TABLE(outcome_id uuid, outcome_title text, outcome_status text, connection_count bigint)
LANGUAGE sql STABLE
AS $$
  SELECT
    po.id AS outcome_id,
    po.title AS outcome_title,
    po.status AS outcome_status,
    count(r.id) AS connection_count
  FROM policy_outcomes po
  JOIN relationships r ON r.target_outcome_id = po.id
  GROUP BY po.id, po.title, po.status
  ORDER BY connection_count DESC
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_top_connected_bills(integer) TO anon, authenticated, service_role;

-- =============================================================================
-- 7. get_fara_by_country(n) — countries ranked by FARA registration count
-- =============================================================================
CREATE OR REPLACE FUNCTION get_fara_by_country(n integer DEFAULT 20)
RETURNS TABLE(country text, registration_count bigint)
LANGUAGE sql STABLE
AS $$
  SELECT
    e.metadata->>'country' AS country,
    count(*) AS registration_count
  FROM entities e
  WHERE 'fara' = ANY(e.sectors)
    AND e.metadata->>'country' IS NOT NULL
  GROUP BY e.metadata->>'country'
  ORDER BY registration_count DESC
  LIMIT n;
$$;

GRANT EXECUTE ON FUNCTION get_fara_by_country(integer) TO anon, authenticated, service_role;
