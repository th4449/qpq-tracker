-- 050_p6t3_corporate_structure_constraint.sql
--
-- P6-T3 step 1. Extend the relationships.relationship_type CHECK
-- constraint to allow corporate-structure types: subsidiary_of,
-- owned_by, parent_of, affiliated_with.

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check CHECK (
  relationship_type = ANY (ARRAY[
    'advocated_for', 'advocated_against', 'affiliated_with', 'appointed',
    'benefited', 'commented_on', 'defrauded', 'donated_to', 'employed_by',
    'enabled', 'founded', 'funded_research_at', 'gave_money_to',
    'held_office', 'instrument_of', 'investigated_by', 'invested_in',
    'is_target_of', 'issued_rule', 'lobbied_for', 'member_of', 'opposed',
    'opposed_candidate_due_to_position_on', 'oversees', 'owned_by',
    'parent_of', 'part_of_coalition_with', 'priority_bill_for',
    'proposed_rule', 'published_research_for', 'rebranded_as',
    'shaped_policy', 'subsidiary_of', 'supported_candidate_due_to_position_on',
    'voted_on', 'worked_for'
  ])
);
