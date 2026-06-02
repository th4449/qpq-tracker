-- fix-duplicate-entities.sql
-- Finds and merges duplicate entities that share the same internal_key
-- in their external_ids JSONB column.
--
-- The NVIDIA Corp error ("JSON object requested, multiple rows returned")
-- was caused by multiple entity rows having the same internal_key value.
-- This script identifies all such duplicates, reassigns foreign keys from
-- the duplicates to the canonical (oldest) row, then deletes the extras.
--
-- Run from psql or Supabase SQL editor. Review the SELECT first before
-- running the DELETE.

-- Step 1: Find all duplicate internal_keys
-- Run this first to see what needs cleaning up.
SELECT
  external_ids->>'internal_key' AS internal_key,
  COUNT(*) AS cnt,
  ARRAY_AGG(id ORDER BY created_at) AS entity_ids,
  ARRAY_AGG(name ORDER BY created_at) AS names
FROM entities
WHERE external_ids->>'internal_key' IS NOT NULL
GROUP BY external_ids->>'internal_key'
HAVING COUNT(*) > 1
ORDER BY cnt DESC;

-- Step 2: For each set of duplicates, keep the oldest (first created) and
-- reassign all foreign key references from the duplicates to the keeper.
-- This is a CTE-based approach that handles all tables with entity FKs.
--
-- IMPORTANT: Review Step 1 output before running this.
-- Uncomment and run each block after verifying the duplicates.

/*
-- Create a temp table mapping duplicate IDs to their keeper
CREATE TEMP TABLE dup_map AS
WITH ranked AS (
  SELECT
    id,
    external_ids->>'internal_key' AS ikey,
    ROW_NUMBER() OVER (PARTITION BY external_ids->>'internal_key' ORDER BY created_at) AS rn
  FROM entities
  WHERE external_ids->>'internal_key' IS NOT NULL
)
SELECT
  r1.id AS keeper_id,
  r2.id AS duplicate_id
FROM ranked r1
JOIN ranked r2 ON r1.ikey = r2.ikey AND r1.rn = 1 AND r2.rn > 1;

-- Reassign relationships (source side)
UPDATE relationships SET source_entity_id = dm.keeper_id
FROM dup_map dm WHERE relationships.source_entity_id = dm.duplicate_id;

-- Reassign relationships (target side)
UPDATE relationships SET target_entity_id = dm.keeper_id
FROM dup_map dm WHERE relationships.target_entity_id = dm.duplicate_id;

-- Reassign financial_transactions
UPDATE financial_transactions SET member_entity_id = dm.keeper_id
FROM dup_map dm WHERE financial_transactions.member_entity_id = dm.duplicate_id;

-- Reassign donations (donor side)
UPDATE donations SET donor_entity_id = dm.keeper_id
FROM dup_map dm WHERE donations.donor_entity_id = dm.duplicate_id;

-- Reassign donations (recipient side)
UPDATE donations SET recipient_entity_id = dm.keeper_id
FROM dup_map dm WHERE donations.recipient_entity_id = dm.duplicate_id;

-- Reassign entity_source_links
UPDATE entity_source_links SET entity_id = dm.keeper_id
FROM dup_map dm WHERE entity_source_links.entity_id = dm.duplicate_id;

-- Reassign votes
UPDATE votes SET member_entity_id = dm.keeper_id
FROM dup_map dm WHERE votes.member_entity_id = dm.duplicate_id;

-- Reassign lobbying_filings (registrant)
UPDATE lobbying_filings SET registrant_entity_id = dm.keeper_id
FROM dup_map dm WHERE lobbying_filings.registrant_entity_id = dm.duplicate_id;

-- Reassign lobbying_filings (client)
UPDATE lobbying_filings SET client_entity_id = dm.keeper_id
FROM dup_map dm WHERE lobbying_filings.client_entity_id = dm.duplicate_id;

-- Now delete the duplicates
DELETE FROM entities WHERE id IN (SELECT duplicate_id FROM dup_map);

-- Clean up
DROP TABLE dup_map;
*/
