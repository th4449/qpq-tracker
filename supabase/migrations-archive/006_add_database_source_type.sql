-- Add 'database' to the sources type CHECK constraint.
-- This allows citing data sources like OpenSecrets, FEC, USASpending, etc.

ALTER TABLE sources DROP CONSTRAINT sources_type_check;
ALTER TABLE sources ADD CONSTRAINT sources_type_check
  CHECK (type IN (
    'article',
    'filing',
    'court_document',
    'press_release',
    'government_record',
    'database'
  ));
