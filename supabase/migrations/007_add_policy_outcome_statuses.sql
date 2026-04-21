-- Add "proposed" and "challenged" to the policy_outcomes status constraint.
-- "proposed" covers regulatory proposals and executive frameworks not yet finalized.
-- "challenged" covers enacted laws or regulations facing legal challenge.

ALTER TABLE policy_outcomes DROP CONSTRAINT policy_outcomes_status_check;
ALTER TABLE policy_outcomes ADD CONSTRAINT policy_outcomes_status_check
  CHECK (status IN (
    'introduced',
    'passed',
    'failed',
    'enacted',
    'dismissed',
    'pending',
    'vetoed',
    'proposed',
    'challenged'
  ));
