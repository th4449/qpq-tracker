-- 082_dedup_cross_source_fec_donations.sql
--
-- Fix: donations from fec_pac_inflows and fec_individual_donors share the
-- same FEC sub_id (Schedule A receipt identifier) but had separate unique
-- indexes scoped by metadata->>'source'. This allowed the same real-world
-- donation to be inserted twice with different source tags, inflating
-- totals by 2-5x on the leaderboard.
--
-- This migration:
--   1. Deletes cross-source duplicates, keeping the fec_pac_inflows copy
--      (it was ingested first and has more complete metadata).
--   2. Drops the old source-scoped unique indexes.
--   3. Creates a single unified unique index on fec_sub_id that spans
--      ALL FEC sources, preventing future cross-source duplication.

-- Step 1: Delete duplicate donations where the same fec_sub_id exists
-- under multiple source tags. Keep the fec_pac_inflows row (or the
-- earliest-inserted row if both are from the same source).
DELETE FROM donations
WHERE id IN (
  SELECT d.id
  FROM donations d
  INNER JOIN (
    -- For each fec_sub_id, find the "keeper" row (lowest ctid = first inserted)
    SELECT DISTINCT ON (metadata->>'fec_sub_id')
      id AS keeper_id,
      metadata->>'fec_sub_id' AS sub_id
    FROM donations
    WHERE metadata->>'fec_sub_id' IS NOT NULL
      AND metadata->>'source' IN ('fec_pac_inflows', 'fec_individual_donors', 'fec_pac_disbursements')
    ORDER BY metadata->>'fec_sub_id',
      -- Prefer fec_pac_inflows rows (richer metadata), then by created_at
      CASE WHEN metadata->>'source' = 'fec_pac_inflows' THEN 0
           WHEN metadata->>'source' = 'fec_pac_disbursements' THEN 1
           ELSE 2 END,
      created_at ASC
  ) keepers ON keepers.sub_id = d.metadata->>'fec_sub_id'
  WHERE d.metadata->>'fec_sub_id' IS NOT NULL
    AND d.metadata->>'source' IN ('fec_pac_inflows', 'fec_individual_donors', 'fec_pac_disbursements')
    AND d.id != keepers.keeper_id
);

-- Step 2: Drop old source-scoped unique indexes
DROP INDEX IF EXISTS donations_fec_pac_inflows_uniq;
DROP INDEX IF EXISTS donations_fec_pac_uniq;

-- Step 3: Create unified unique index on fec_sub_id across all FEC sources.
-- This prevents any future cross-source duplication.
CREATE UNIQUE INDEX IF NOT EXISTS donations_fec_sub_id_uniq
  ON donations ((metadata->>'fec_sub_id'))
  WHERE metadata->>'fec_sub_id' IS NOT NULL;

-- Step 4: Refresh the homepage stats cache so totals reflect the dedup
SELECT refresh_homepage_stats_cache();
