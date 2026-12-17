-- 089_dark_money_schema.sql
-- Phase 10 (Dark Money Tracing) — Schema extensions to support FEC Form 5
-- (independent expenditures by non-committees) and Form 9 (electioneering
-- communications) data.
--
-- Form 5 independent expenditures use the existing 'independent_expenditure'
-- type in donations — differentiated from committee IEs by metadata.form_type
-- = 'F5' and metadata.filer_type = 'non_committee'.
--
-- Form 9 electioneering communications are a distinct spending type that
-- gets its own donation type value.

-- ---------------------------------------------------------------------------
-- 1. Extend donations type constraint to include electioneering communications
-- ---------------------------------------------------------------------------

ALTER TABLE donations
  DROP CONSTRAINT IF EXISTS donations_type_check;

ALTER TABLE donations
  ADD CONSTRAINT donations_type_check
  CHECK (type IN (
    'individual',
    'pac',
    'party',
    'independent_expenditure',
    'electioneering_communication'
  ));


-- ---------------------------------------------------------------------------
-- 2. Partial index for dark money spending queries.
--    Covers both Form 5 IEs (non-committee filers) and Form 9 electioneering.
--    Uses the metadata JSONB field to filter without scanning full table.
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_donations_dark_money
  ON donations (donor_id, date)
  WHERE metadata->>'source' IN ('fec_dark_money_f5', 'fec_dark_money_f9');


-- ---------------------------------------------------------------------------
-- 3. Index on entities metadata for tax_status lookups.
--    Allows efficient queries for all 501(c)(4) or 501(c)(6) organizations.
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_entities_tax_status
  ON entities ((metadata->>'tax_status'))
  WHERE metadata->>'tax_status' IS NOT NULL;


-- ---------------------------------------------------------------------------
-- 4. Index on entities metadata for dark_money_filer flag.
--    Tags orgs that have filed Form 5 or Form 9 with the FEC.
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_entities_dark_money_filer
  ON entities ((metadata->>'dark_money_filer'))
  WHERE metadata->>'dark_money_filer' = 'true';
