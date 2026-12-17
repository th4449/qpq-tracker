set role service_role;
do $$
begin
  if jsonb_typeof(public.get_fara_index()::jsonb) is distinct from 'object'
     or jsonb_typeof(public.get_trump_inc_data()::jsonb) is distinct from 'object'
     or not exists (select from public.data_center_study_cache
                   where id = 1 and jsonb_typeof(payload->'totals') = 'object') then
    raise exception 'Missing an application RPC or initialized study cache';
  end if;
end;
$$;
reset role;

do $$
begin
  if exists (select from public.donations) or exists (select from public.entities) then
    raise exception 'Baseline copied application records';
  end if;
  if to_regclass('public.donations_superseded') is null
     or to_regclass('public.votes') is null
     or to_regprocedure('public.get_member_committee_money(uuid,text)') is null
     or public.qpq_donation_countable('{"unverified_name_match":true}', 'both')
        is distinct from false then
    raise exception 'Baseline omitted the tracker accounting schema';
  end if;
  if has_table_privilege('anon', 'public.data_center_study_cache', 'UPDATE')
     or has_table_privilege('authenticated', 'public.qpq_fix_336_superseded_flag_backup', 'SELECT')
     or has_table_privilege('anon', 'public.qpq_fix_336_superseded_flag_backup', 'SELECT')
     or not exists (select from pg_class
                    where oid = 'public.qpq_fix_336_superseded_flag_backup'::regclass and relrowsecurity) then
    raise exception 'Baseline cache or backup grants are too broad';
  end if;
end;
$$;
