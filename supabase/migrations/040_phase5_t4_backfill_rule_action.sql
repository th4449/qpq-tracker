-- 040_phase5_t4_backfill_rule_action.sql
--
-- Phase 5 P5-T4 (database side): backfill metadata.rule_action on
-- the existing 215 policy_outcomes rows so the new homepage section
-- and per-regulation pages can render rule-action chips immediately,
-- before the federal-register.js ingestion has run.
--
-- Heuristic: parse the existing title and description for known
-- patterns. Anything we cannot classify keeps no rule_action and
-- gets the default treatment (no chip).

update policy_outcomes
set metadata = metadata || jsonb_build_object('rule_action', 'repealed')
where (
  title ~* '\b(repeal|rescission|rescinded|removal|removed|withdraw|withdrawn|rolled back|rollback|congressional review act|joint resolution.*disapprov)'
  or description ~* '\b(repeal|rescission|rescinded|removal of regulation|withdrawal of (final|proposed)|withdrawn|rolled back|rollback|congressional review act|disapprov(ed|ing) the rule)'
)
and metadata->>'rule_action' is null;

update policy_outcomes
set metadata = metadata || jsonb_build_object('rule_action', 'amended')
where (
  title ~* '\bamendment\b|\bamend(ing|s)?\b'
  or description ~* '\bamendment\b|\bamend(ing|s)?\b'
)
and metadata->>'rule_action' is null;

-- Default by status: anything still null gets a sensible default
-- based on its status field.
update policy_outcomes
set metadata = metadata || jsonb_build_object('rule_action',
  case
    when type = 'executive_order' then 'executive_action'
    when status = 'proposed' then 'proposed'
    when status in ('enacted','passed') and type = 'regulation' then 'finalized'
    else null
  end
)
where metadata->>'rule_action' is null
  and (
    type in ('regulation','executive_order')
    or status in ('proposed','enacted','passed')
  );
