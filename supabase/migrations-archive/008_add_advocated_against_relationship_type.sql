-- Migration 008: Extend relationship_type constraint for new sector seed scripts
-- Adds: advocated_against, is_target_of
-- Also includes funded_research_at and published_research_for from think tank pipeline
-- which were missing from migration 002.

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check
  CHECK (relationship_type IN (
    'advocated_for',
    'advocated_against',
    'appointed',
    'benefited',
    'donated_to',
    'employed_by',
    'enabled',
    'funded_research_at',
    'gave_money_to',
    'instrument_of',
    'invested_in',
    'is_target_of',
    'lobbied_for',
    'opposed',
    'opposed_candidate_due_to_position_on',
    'part_of_coalition_with',
    'priority_bill_for',
    'published_research_for',
    'supported_candidate_due_to_position_on',
    'voted_on',
    'worked_for'
  ));
