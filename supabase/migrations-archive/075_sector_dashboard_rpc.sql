-- migration 075: RPC function for sector dashboard page
-- Replaces fetchAll + JS-side aggregation with a single database call.
-- Returns JSON with entity counts, top donors, top recipients, outcomes,
-- relationship count, total flow, and entity list — all for a given sector slug.

CREATE OR REPLACE FUNCTION get_sector_dashboard(p_sector text)
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  result jsonb;
  sector_alt text;
BEGIN
  -- Support both underscore and space variants
  sector_alt := replace(p_sector, '_', ' ');

  WITH sector_entities AS (
    SELECT id, name, type, description
    FROM entities
    WHERE p_sector = ANY(sectors) OR sector_alt = ANY(sectors)
  ),
  type_counts AS (
    SELECT type, count(*) AS cnt
    FROM sector_entities
    GROUP BY type
    ORDER BY cnt DESC
  ),
  -- Top donors: aggregate donations where donor is in sector
  donor_agg AS (
    SELECT
      e.id,
      e.name,
      e.type,
      sum(d.amount) AS total
    FROM donations d
    JOIN sector_entities se ON se.id = d.donor_id
    JOIN entities e ON e.id = d.donor_id
    GROUP BY e.id, e.name, e.type
    ORDER BY total DESC
    LIMIT 15
  ),
  -- Top recipients: aggregate donations where recipient is in sector
  recipient_agg AS (
    SELECT
      e.id,
      e.name,
      e.type,
      sum(d.amount) AS total
    FROM donations d
    JOIN sector_entities se ON se.id = d.recipient_id
    JOIN entities e ON e.id = d.recipient_id
    GROUP BY e.id, e.name, e.type
    ORDER BY total DESC
    LIMIT 15
  ),
  -- Total flow: sum of all donations where either side is in sector
  total_flow AS (
    SELECT coalesce(sum(d.amount), 0) AS total
    FROM donations d
    WHERE d.donor_id IN (SELECT id FROM sector_entities)
       OR d.recipient_id IN (SELECT id FROM sector_entities)
  ),
  -- Relationship count
  rel_count AS (
    SELECT count(*) AS cnt
    FROM relationships r
    WHERE r.source_entity_id IN (SELECT id FROM sector_entities)
       OR r.target_entity_id IN (SELECT id FROM sector_entities)
  ),
  -- Policy outcomes for this sector (limit 50)
  sector_outcomes AS (
    SELECT id, title, type, status, date, official_url
    FROM policy_outcomes
    WHERE p_sector = ANY(sectors) OR sector_alt = ANY(sectors)
    ORDER BY date DESC NULLS LAST
    LIMIT 50
  ),
  -- Entity list (limit 500 for the grid)
  entity_list AS (
    SELECT id, name, type
    FROM sector_entities
    ORDER BY name
    LIMIT 500
  )
  SELECT jsonb_build_object(
    'entityCount', (SELECT count(*) FROM sector_entities),
    'typeCounts', (SELECT coalesce(jsonb_object_agg(type, cnt), '{}'::jsonb) FROM type_counts),
    'topDonors', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total
    )), '[]'::jsonb) FROM donor_agg),
    'topRecipients', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total
    )), '[]'::jsonb) FROM recipient_agg),
    'totalFlow', (SELECT total FROM total_flow),
    'relationshipCount', (SELECT cnt FROM rel_count),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'type', type, 'status', status,
      'date', date, 'officialUrl', official_url
    )), '[]'::jsonb) FROM sector_outcomes),
    'entities', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type
    )), '[]'::jsonb) FROM entity_list)
  ) INTO result;

  RETURN result;
END;
$$;
