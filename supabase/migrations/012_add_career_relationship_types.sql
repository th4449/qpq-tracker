-- Migration 012: Add career and fraud relationship types
-- Adds held_office, founded, investigated_by, defrauded, rebranded_as
-- to support political career histories and corporate fraud connections.

-- 002 also installed a check under the shorter name. Replacing only the
-- later check leaves both active and blocks the new types on a clean database.
ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_type_check;
ALTER TABLE relationships DROP CONSTRAINT relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check CHECK (
  relationship_type = ANY (ARRAY[
    'advocated_for', 'advocated_against', 'appointed', 'benefited',
    'commented_on', 'defrauded', 'donated_to', 'employed_by', 'enabled',
    'founded', 'funded_research_at', 'gave_money_to', 'held_office',
    'instrument_of', 'investigated_by', 'invested_in', 'is_target_of',
    'issued_rule', 'lobbied_for', 'member_of', 'opposed',
    'opposed_candidate_due_to_position_on', 'oversees', 'part_of_coalition_with',
    'priority_bill_for', 'proposed_rule', 'published_research_for',
    'rebranded_as', 'shaped_policy', 'supported_candidate_due_to_position_on',
    'voted_on', 'worked_for'
  ])
);
