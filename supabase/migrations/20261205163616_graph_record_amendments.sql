-- Preserve the source-reported transaction amendment indicators.
update public.donations d set metadata=d.metadata || jsonb_strip_nulls(jsonb_build_object(
  'fec_amendment_indicator',v.code,'fec_amendment_description',v.description))
from (values
  ('4062620241962823152', 'A', 'ADD'),
  ('4021420241824800134', 'A', 'ADD'),
  ('4090820261595851230', 'N', 'NO CHANGE'),
  ('4081520251218411834', 'A', 'ADD'),
  ('4121320241076467374', 'A', 'ADD'),
  ('4103020241011596751', 'A', 'ADD'),
  ('4103020241011599714', 'A', 'ADD'),
  ('4071720241975939772', 'A', 'ADD'),
  ('4043020241920973329', 'A', 'ADD'),
  ('4080220231759302455', 'A', 'ADD'),
  ('4050920241922697044', 'N', null),
  ('4032220241885607188', 'N', null),
  ('4032220241885607187', 'N', null),
  ('4032220241885607186', 'N', null),
  ('4032220241885607185', 'N', null),
  ('4032220241885607184', 'N', null),
  ('4032220241885607183', 'N', null),
  ('4032220241885607182', 'N', null),
  ('4081220242011765141', 'N', null),
  ('4081220242011765140', 'N', null)
) v(sub_id,code,description) where d.metadata->>'fec_sub_id'=v.sub_id;

create or replace function public.ego_money_evidence(p_source uuid, p_target uuid, p_kind text, p_cycle text, p_offset integer)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  with pair as materialized (
    select id, date, amount, cycle, metadata, source_url, qpq_donation_countable(metadata) as counted
    from donations
    where donor_id=p_source and recipient_id=p_target
      and qpq_money_edge_kind(type,metadata)=p_kind
  ), selected as materialized (
    select * from pair where counted and (p_cycle='all' or coalesce(cycle::text,'unknown')=p_cycle)
  ), page as (
    select * from selected order by date desc nulls last,id limit 25 offset greatest(0,p_offset)
  )
  select jsonb_build_object(
    'count',(select count(*) from selected), 'total',(select coalesce(sum(amount),0) from selected),
    'firstDate',(select min(date) from selected),'lastDate',(select max(date) from selected),
    'undated',(select count(*) from selected where date is null),
    'cycles',(select coalesce(jsonb_agg(c order by c desc),'[]') from
      (select distinct coalesce(cycle::text,'unknown') c from pair where counted) cycles),
    'superseded',(select count(*) from pair where not counted
      and nullif(metadata->>'superseded_filing','') is not null
      and coalesce(metadata->>'unverified_name_match','') <> 'true'
      and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
      and (p_cycle='all' or coalesce(cycle::text,'unknown')=p_cycle)),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
       'id',id,'date',date,'amount',amount,'cycle',cycle,'sourceUrl',source_url,
       'amendmentCode',metadata->>'fec_amendment_indicator','amendmentDescription',metadata->>'fec_amendment_description',
       'schedule',metadata->>'schedule','vendor',metadata->>'fec_payee_name',
       'purpose',metadata->>'fec_purpose','file',metadata->>'fec_file_number',
       'transaction',metadata->>'fec_transaction_id','line',metadata->>'fec_sub_id',
       'filingPage',metadata->>'fec_report_page_url'
     ) order by date desc nulls last,id) from page),'[]')
  );
$$;
revoke all on function public.ego_money_evidence(uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.ego_money_evidence(uuid,uuid,text,text,integer) to service_role;
