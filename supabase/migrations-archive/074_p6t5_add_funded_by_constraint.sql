-- 074_p6t5_add_funded_by_constraint.sql
--
-- Add 'funded_by' to the relationships type constraint so the
-- PAC relationship backfill script can create donor->PAC edges.

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check CHECK (
  relationship_type = ANY (ARRAY[
    'advocated_for', 'advocated_against', 'affiliated_with', 'appointed',
    'benefited', 'commented_on', 'contracted_with', 'defrauded', 'donated_to',
    'employed_by', 'enabled', 'founded', 'funded_by', 'funded_research_at',
    'gave_money_to', 'held_office', 'instrument_of', 'investigated_by',
    'invested_in', 'is_target_of', 'issued_rule', 'lobbied_for', 'member_of',
    'opposed', 'opposed_candidate_due_to_position_on', 'oversees', 'owned_by',
    'owns_stock_in', 'parent_of', 'part_of_coalition_with', 'priority_bill_for',
    'proposed_rule', 'published_research_for', 'rebranded_as',
    'shaped_policy', 'subsidiary_of', 'supported_candidate_due_to_position_on',
    'voted_on', 'worked_for'
  ])
);
