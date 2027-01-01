-- 087_littlesis_tables.sql
-- Creates staging tables and crosswalk view for LittleSis integration.
-- LittleSis (littlesis.org) is a free, open database of who-knows-who
-- at the top of the power structure, maintained by the Public
-- Accountability Initiative under CC BY-SA 4.0.
--
-- Three new tables:
--   littlesis_entities       — raw entity data from LittleSis bulk export
--   littlesis_relationships  — raw relationship data (12 categories)
--   littlesis_crosswalk_overrides — human review of fuzzy name matches
--
-- One view:
--   littlesis_entity_map     — fuzzy + external-ID crosswalk to QPQ entities
--
-- Depends on: pg_trgm extension (already enabled for entities table).
-- Run: npx supabase migration up

-- ---------------------------------------------------------------
-- 1. littlesis_entities — staging table for LittleSis entity data
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS littlesis_entities (
  littlesis_id    INTEGER PRIMARY KEY,
  name            TEXT NOT NULL,
  primary_ext     TEXT,                              -- 'Person' or 'Org'
  blurb           TEXT,                              -- short one-line description
  summary         TEXT,                              -- longer narrative summary
  website         TEXT,                              -- entity primary website URL
  aliases         JSONB DEFAULT '[]'::jsonb,         -- array of alternate names
  types           JSONB DEFAULT '[]'::jsonb,         -- LittleSis type classifications
  external_links  JSONB DEFAULT '{}'::jsonb,         -- links to OpenSecrets, SEC, etc.
  raw_data        JSONB DEFAULT '{}'::jsonb,         -- full API response for reference
  updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ls_entities_name_trgm
  ON littlesis_entities USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_ls_entities_primary_ext
  ON littlesis_entities (primary_ext);

COMMENT ON TABLE littlesis_entities IS
  'Staging table for LittleSis entity data. Bulk-loaded from '
  'entities.json.gz, then matched to QPQ entities via littlesis_entity_map.';

-- ---------------------------------------------------------------
-- 2. littlesis_relationships — staging table for relationship data
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS littlesis_relationships (
  littlesis_rel_id  INTEGER PRIMARY KEY,
  entity1_id        INTEGER NOT NULL REFERENCES littlesis_entities(littlesis_id)
                    ON DELETE CASCADE,
  entity2_id        INTEGER NOT NULL REFERENCES littlesis_entities(littlesis_id)
                    ON DELETE CASCADE,
  category_id       INTEGER NOT NULL,                -- 1-12 per LittleSis schema
  description1      TEXT,                            -- role of entity1
  description2      TEXT,                            -- role of entity2
  amount            NUMERIC(15,2),                   -- dollar amount if applicable
  start_date        TEXT,                            -- may be partial (2020-00-00)
  end_date          TEXT,                            -- may be partial
  is_current        BOOLEAN,                         -- whether currently active
  raw_data          JSONB DEFAULT '{}'::jsonb,       -- full API response
  updated_at        TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ls_rels_entity1
  ON littlesis_relationships (entity1_id);
CREATE INDEX IF NOT EXISTS idx_ls_rels_entity2
  ON littlesis_relationships (entity2_id);
CREATE INDEX IF NOT EXISTS idx_ls_rels_category
  ON littlesis_relationships (category_id);

COMMENT ON TABLE littlesis_relationships IS
  'Staging table for LittleSis relationships. 12 categories: '
  '1=Position, 2=Education, 3=Membership, 4=Family, 5=Donation, '
  '6=Transaction, 7=Lobbying, 8=Social, 9=Professional, 10=Ownership, '
  '11=Hierarchy, 12=Generic. Promoted to QPQ relationships table via '
  'the littlesis-bulk.js ingestion script Phase D.';

-- ---------------------------------------------------------------
-- 3. littlesis_crosswalk_overrides — human review decisions
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS littlesis_crosswalk_overrides (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  littlesis_id    INTEGER NOT NULL REFERENCES littlesis_entities(littlesis_id)
                  ON DELETE CASCADE,
  entity_id       UUID REFERENCES entities(id)
                  ON DELETE SET NULL,
  similarity      REAL,                              -- pg_trgm score at match time
  confirmed       BOOLEAN,                           -- NULL = pending, true = match, false = reject
  reviewed_at     TIMESTAMPTZ,
  reviewed_by     TEXT DEFAULT 'system',
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT now(),
  UNIQUE (littlesis_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_ls_crosswalk_pending
  ON littlesis_crosswalk_overrides (confirmed)
  WHERE confirmed IS NULL;
CREATE INDEX IF NOT EXISTS idx_ls_crosswalk_entity
  ON littlesis_crosswalk_overrides (entity_id);

COMMENT ON TABLE littlesis_crosswalk_overrides IS
  'Human review decisions for fuzzy crosswalk matches between LittleSis '
  'and QPQ entities. confirmed=NULL means pending review, true=accepted '
  'match, false=rejected. Tier 1 (external ID) and Tier 2 high-confidence '
  '(similarity > 0.8) matches bypass this table and write directly to '
  'entities.external_ids.littlesis_id.';

-- ---------------------------------------------------------------
-- 4. littlesis_entity_map — crosswalk view
-- ---------------------------------------------------------------
-- Three-tier matching strategy:
--   Tier 1: exact external ID match (FEC committee ID or OpenSecrets CRP ID)
--   Tier 2: pg_trgm fuzzy name match (threshold 0.6)
--   Tier 3: API search confirmation (handled in the ingestion script)
--
-- The view returns candidate matches for review and auto-confirmation.
-- Override decisions from littlesis_crosswalk_overrides are joined in
-- so the ingestion script can skip rejected matches.

CREATE OR REPLACE VIEW littlesis_entity_map AS

-- Tier 1: exact external ID matches (highest confidence)
SELECT
  e.id AS entity_id,
  e.name AS entity_name,
  e.type AS entity_type,
  ls.littlesis_id,
  ls.name AS littlesis_name,
  ls.primary_ext AS littlesis_type,
  1.0::real AS name_similarity,
  'external_id' AS match_tier,
  co.confirmed
FROM entities e
JOIN littlesis_entities ls ON (
  -- Match on FEC committee ID
  (e.external_ids->>'fec_committee_id' IS NOT NULL
   AND ls.external_links->>'fec_committee_id' IS NOT NULL
   AND e.external_ids->>'fec_committee_id' = ls.external_links->>'fec_committee_id')
  OR
  -- Match on OpenSecrets CRP ID
  (e.external_ids->>'opensecrets_id' IS NOT NULL
   AND ls.external_links->>'opensecrets_id' IS NOT NULL
   AND e.external_ids->>'opensecrets_id' = ls.external_links->>'opensecrets_id')
)
LEFT JOIN littlesis_crosswalk_overrides co
  ON co.littlesis_id = ls.littlesis_id AND co.entity_id = e.id

UNION ALL

-- Tier 2: fuzzy name match (pg_trgm similarity > 0.6)
-- Excludes rows already matched by Tier 1 to avoid duplicates
SELECT
  e.id AS entity_id,
  e.name AS entity_name,
  e.type AS entity_type,
  ls.littlesis_id,
  ls.name AS littlesis_name,
  ls.primary_ext AS littlesis_type,
  similarity(e.name, ls.name) AS name_similarity,
  CASE
    WHEN similarity(e.name, ls.name) > 0.8 THEN 'high_confidence'
    ELSE 'review_needed'
  END AS match_tier,
  co.confirmed
FROM entities e
JOIN littlesis_entities ls
  ON similarity(e.name, ls.name) > 0.6
LEFT JOIN littlesis_crosswalk_overrides co
  ON co.littlesis_id = ls.littlesis_id AND co.entity_id = e.id
WHERE
  -- Type compatibility: Person↔Person, Org↔Org/PAC
  (
    (ls.primary_ext = 'Person' AND e.type = 'person')
    OR (ls.primary_ext = 'Org' AND e.type IN ('organization', 'pac', 'government_body', 'legislative_body'))
  )
  -- Exclude entities already matched by Tier 1
  AND NOT EXISTS (
    SELECT 1 FROM littlesis_entities ls2
    WHERE ls2.littlesis_id = ls.littlesis_id
    AND (
      (e.external_ids->>'fec_committee_id' IS NOT NULL
       AND ls2.external_links->>'fec_committee_id' = e.external_ids->>'fec_committee_id')
      OR
      (e.external_ids->>'opensecrets_id' IS NOT NULL
       AND ls2.external_links->>'opensecrets_id' = e.external_ids->>'opensecrets_id')
    )
  )

ORDER BY name_similarity DESC;

COMMENT ON VIEW littlesis_entity_map IS
  'Three-tier crosswalk matching LittleSis entities to QPQ entities. '
  'Tier 1 uses exact external ID matches (FEC, OpenSecrets). '
  'Tier 2 uses pg_trgm fuzzy name matching (threshold 0.6, split into '
  'high_confidence > 0.8 and review_needed 0.6-0.8). '
  'The confirmed column reflects human review decisions from '
  'littlesis_crosswalk_overrides.';

-- ---------------------------------------------------------------
-- 5. RLS policies — public read, service role write
-- ---------------------------------------------------------------
ALTER TABLE littlesis_entities          ENABLE ROW LEVEL SECURITY;
ALTER TABLE littlesis_relationships     ENABLE ROW LEVEL SECURITY;
ALTER TABLE littlesis_crosswalk_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read littlesis_entities"
  ON littlesis_entities FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read littlesis_relationships"
  ON littlesis_relationships FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read littlesis_crosswalk_overrides"
  ON littlesis_crosswalk_overrides FOR SELECT TO anon, authenticated
  USING (true);

-- Service role bypasses RLS, so no insert/update/delete policies needed
-- for the staging tables. The ingestion script uses the service role key.

-- ---------------------------------------------------------------
-- 6. updated_at trigger (reuse the existing function if available)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_littlesis_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_littlesis_entities_updated_at
  BEFORE UPDATE ON littlesis_entities
  FOR EACH ROW
  EXECUTE FUNCTION update_littlesis_updated_at();

CREATE TRIGGER set_littlesis_relationships_updated_at
  BEFORE UPDATE ON littlesis_relationships
  FOR EACH ROW
  EXECUTE FUNCTION update_littlesis_updated_at();
