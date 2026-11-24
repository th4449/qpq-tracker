-- Smoke test against a local or staging database with migration 338 applied:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/338_scope_deregulation_amendments.sql
-- Uses temporary transaction state and reads existing records; no data edits.
begin;
set local role service_role;

do $$
declare
  actual text;
  fixture record;
  stats jsonb;
  expected_total bigint;
begin
  for fixture in
    select * from (values
      ('{"rule_action":"finalized","rule_subtype":"initial_de_novo_device_classification"}', 'Medical Devices; Classification', 'technical_or_codifying_amendment'),
      ('{"rule_action":"amended","fr_action_raw":"Final rule; technical amendment.","rule_effect":"rollback"}', 'FDA rule', 'technical_or_codifying_amendment'),
      ('{"rule_action":"amended","fr_action_raw":"Final rule."}', 'FDA rule; Correction', 'technical_or_codifying_amendment'),
      ('{"rule_action":"amended","fr_action_raw":"Final amendment."}', 'FDA rule', 'unassessed_amendment'),
      ('{"rule_action":"amended","fr_action_raw":"Proposed rule.","rule_effect":"rollback"}', 'Proposed change', 'unassessed_amendment'),
      ('{"rule_action":"repealed","fr_action_raw":"Proposed rule."}', 'Proposed repeal', null),
      ('{"rule_action":"amended","fr_action_raw":"Final amendment.","rule_effect":"rollback"}', 'A reviewed substantive amendment', 'rollback_amendment'),
      ('{"rule_action":"repealed","fr_action_raw":"Final rule."}', 'Rescission of Title V Emergency Affirmative Defense Rule', 'repealed'),
      ('{"rule_action":"withdrawn","fr_action_raw":"Proposed rule; withdrawal."}', 'Withdrawn rulemaking', 'withdrawn'),
      ('{}', 'Unrelated regulation', null)
    ) as rows(metadata, title, expected)
  loop
    actual := public.qpq_deregulation_bucket(fixture.metadata::jsonb, fixture.title);
    if actual is distinct from fixture.expected then
      raise exception 'Unexpected bucket for %: % (expected %)', fixture.title, actual, fixture.expected;
    end if;
  end loop;

  stats := public.get_deregulation_stats();
  if stats->>'scope_version' is distinct from '2' then
    raise exception 'Unexpected tracker scope version';
  end if;
  select count(*) into expected_total
  from public.policy_outcomes po
  where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment');
  if (stats->>'total')::bigint is distinct from expected_total
    or expected_total is distinct from (select count(*) from public.get_deregulation_rules(greatest(expected_total, 1)::integer))
    or expected_total is distinct from ((stats->>'withdrawn')::bigint + (stats->>'repealed')::bigint + (stats->>'amended')::bigint)
  then
    raise exception 'Tracker counts and rule list do not use the same cohort';
  end if;
  if exists (select 1 from public.get_deregulation_rules(greatest(expected_total, 1)::integer)
    where id in ('2f41f25b-b291-4f20-8e31-b42021e205af','34f5951d-54d0-4105-a01b-eea8a8ce1fd6')) then
    raise exception 'An initial FDA device classification appears in the rollback list';
  end if;
  perform * from public.get_deregulation_advocates(20);
  perform * from public.get_deregulation_sector_breakdown();
end;
$$;

rollback;
