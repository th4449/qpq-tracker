-- 002_schema_extensions.sql
-- Adds new entity types, relationship types, and outcome statuses needed for
-- the GENIUS Act subgraph and the "follow the money" edge convention.
--
-- New entity type: industry (a named sector node like "Crypto industry")
-- New relationship types:
--   gave_money_to                         (giver -> receiver, follows the money)
--   part_of_coalition_with                (PAC <-> PAC family)
--   instrument_of                         (PAC -> industry it serves)
--   opposed_candidate_due_to_position_on  (PAC -> candidate, legislation in metadata)
--   supported_candidate_due_to_position_on(PAC -> candidate, legislation in metadata)
--   priority_bill_for                     (outcome -> industry)
--
-- Run against Supabase via the SQL editor or npx supabase migration up.


-- =============================================================================
-- Extend the entities.type check constraint
-- =============================================================================

alter table entities drop constraint entities_type_check;
alter table entities add constraint entities_type_check
  check (type in (
    'person',
    'organization',
    'pac',
    'government_body',
    'legislative_body',
    'industry'
  ));


-- =============================================================================
-- Extend the relationships.relationship_type check constraint
-- =============================================================================

alter table relationships drop constraint relationships_type_check;
alter table relationships add constraint relationships_type_check
  check (relationship_type in (
    'donated_to',
    'lobbied_for',
    'voted_on',
    'employed_by',
    'appointed',
    'advocated_for',
    'opposed',
    'enabled',
    'benefited',
    'gave_money_to',
    'part_of_coalition_with',
    'instrument_of',
    'opposed_candidate_due_to_position_on',
    'supported_candidate_due_to_position_on',
    'priority_bill_for',
    'worked_for',
    'invested_in'
  ));


-- =============================================================================
-- Extend the policy_outcomes.status check constraint
-- Add 'vetoed' which the graph component already checks for in halo rendering
-- =============================================================================

alter table policy_outcomes drop constraint policy_outcomes_status_check;
alter table policy_outcomes add constraint policy_outcomes_status_check
  check (status in (
    'introduced',
    'passed',
    'failed',
    'enacted',
    'dismissed',
    'pending',
    'vetoed'
  ));
