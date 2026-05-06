-- Migration 011: Comprehensive relationship_type constraint update
-- Adds: shaped_policy, commented_on, issued_rule, member_of, oversees, proposed_rule
-- These types were already in use in the database but missing from the CHECK constraint.

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check
  CHECK (relationship_type IN (
    'advocated_for',
    'advocated_against',
    'appointed',
    'benefited',
    'commented_on',
    'donated_to',
    'employed_by',
    'enabled',
    'funded_research_at',
    'gave_money_to',
    'instrument_of',
    'invested_in',
    'is_target_of',
    'issued_rule',
    'lobbied_for',
    'member_of',
    'opposed',
    'opposed_candidate_due_to_position_on',
    'oversees',
    'part_of_coalition_with',
    'priority_bill_for',
    'proposed_rule',
    'published_research_for',
    'shaped_policy',
    'supported_candidate_due_to_position_on',
    'voted_on',
    'worked_for'
  ));
