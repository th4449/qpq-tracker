do $$
declare
  study jsonb := get_data_center_study_compute();
begin
  if (study->'totals'->>'rows')::int is distinct from 4 or (study->'totals'->>'amount')::numeric is distinct from 187 then
    raise exception 'Unexpected study ledger totals: %', study->'totals';
  end if;
  if (study->'totals'->>'votes')::int <> 1 or (study->'states'->0->>'votes')::int <> 1 then
    raise exception 'Procedural member row missing from coverage';
  end if;
  if (select count(*) from policy_outcomes where metadata->>'verified_on' = '2026-11-26') <> 5
     or not exists (select 1 from policy_outcomes where type = 'amendment' and status = 'adopted'
                    and metadata->'accuracy_audit_prior'->>'title' = 'Historical amendment title') then
    raise exception 'Correction events or their historical status are missing';
  end if;
  if has_table_privilege('anon', 'public.data_center_study_transaction_scope', 'SELECT')
     or has_table_privilege('authenticated', 'public.data_center_study_lobbying_scope', 'SELECT')
     or has_function_privilege('anon', 'public.get_data_center_study_compute()', 'EXECUTE')
     or not has_table_privilege('service_role', 'public.data_center_study_transaction_scope', 'SELECT')
     or not has_table_privilege('service_role', 'public.data_center_study_cache', 'INSERT,UPDATE') then
    raise exception 'Incorrect study view or RPC privileges';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.data_center_study_cache'::regclass) then
    raise exception 'Study cache RLS disabled';
  end if;
end
$$;
