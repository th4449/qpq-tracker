create or replace function public.qpq_money_edge_kind(p_type text,p_meta jsonb) returns text language sql immutable parallel safe as $$
  select case when p_type='electioneering_communication' then 'electioneering_communication'
           when p_type is distinct from 'independent_expenditure' then 'donation'
           when p_meta->>'support_oppose'='S' then 'ie_support'
           when p_meta->>'support_oppose'='O' then 'ie_oppose'
           else 'ie_unknown' end;
$$;
-- A named graph edge claims both identities. Apply the two-ended counting
-- rule, then sum all eligible lines before selecting top counterparties.
create or replace function public.ego_money_edges(p_center uuid, p_context uuid[], p_limit integer)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  with lines as (
    select recipient_id as neighbor, true as outgoing, type, metadata, amount
    from donations where donor_id=p_center and recipient_id<>p_center and qpq_donation_countable(metadata)
    union all
    select donor_id, false, type, metadata, amount
    from donations where recipient_id=p_center and donor_id<>p_center and qpq_donation_countable(metadata)
  ), amounts as materialized (
    select neighbor, outgoing,
      public.qpq_money_edge_kind(type,metadata) as kind,
      sum(amount) as amount, count(*) as records
    from lines group by 1,2,3
  ), top_money_neighbors as (
    select neighbor from amounts group by neighbor
    order by sum(amount) desc, neighbor limit greatest(1,least(p_limit,100))
  )
  select jsonb_build_object(
    'total', (select count(*) from amounts),
    'edges', coalesce(jsonb_agg(jsonb_build_object(
      'source', case when outgoing then p_center else neighbor end,
      'target', case when outgoing then neighbor else p_center end,
      'type',kind,'amount',amount,'records',records
    ) order by neighbor,outgoing,kind),'[]'::jsonb))
  from amounts where neighbor in (select neighbor from top_money_neighbors) or neighbor=any(p_context);
$$;
revoke all on function public.ego_money_edges(uuid,uuid[],integer) from public, anon, authenticated;
grant execute on function public.ego_money_edges(uuid,uuid[],integer) to service_role;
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
    'cycles',(select coalesce(jsonb_agg(c order by c desc),'[]') from
      (select distinct coalesce(cycle::text,'unknown') c from pair where counted) cycles),
    'superseded',(select count(*) from pair where not counted
      and nullif(metadata->>'superseded_filing','') is not null
      and coalesce(metadata->>'unverified_name_match','') <> 'true'
      and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
      and (p_cycle='all' or coalesce(cycle::text,'unknown')=p_cycle)),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
       'id',id,'date',date,'amount',amount,'cycle',cycle,'sourceUrl',source_url,
       'schedule',metadata->>'schedule','vendor',metadata->>'fec_payee_name',
       'purpose',metadata->>'fec_purpose','file',metadata->>'fec_file_number',
       'transaction',metadata->>'fec_transaction_id','line',metadata->>'fec_sub_id',
       'filingPage',metadata->>'fec_report_page_url'
     ) order by date desc nulls last,id) from page),'[]')
  );
$$;
revoke all on function public.ego_money_evidence(uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.ego_money_evidence(uuid,uuid,text,text,integer) to service_role;
-- Original filing PDFs and page offsets from OpenFEC filing image ranges.
update public.donations d set metadata=d.metadata || jsonb_build_object(
  'fec_report_page_url',v.page_url,'fec_file_number',v.filing,'fec_transaction_id',v.tx)
from (values
  ('4062620241962823152', '1791620', '9AA66F6FEDCE4D2F92AC', 'https://docquery.fec.gov/pdf/576/202406209652010576/202406209652010576.pdf#page=8'),
  ('4021420241824800134', '1752853', 'SA11AI.4423', 'https://docquery.fec.gov/pdf/571/202401319618984571/202401319618984571.pdf#page=16'),
  ('4090820261595851230', '2008746', '39E6100EE2854C629E3A', 'https://docquery.fec.gov/pdf/942/202608209899725942/202608209899725942.pdf#page=8'),
  ('4081520251218411834', '1909240', '4B7B6A735740463F9B34', 'https://docquery.fec.gov/pdf/201/202507319779651201/202507319779651201.pdf#page=7'),
  ('4121320241076467374', '1858847', '6068496', 'https://docquery.fec.gov/pdf/581/202412059739556581/202412059739556581.pdf#page=4913'),
  ('4103020241011596751', '1829318', '5551170', 'https://docquery.fec.gov/pdf/009/202410159698251009/202410159698251009.pdf#page=1332'),
  ('4103020241011599714', '1829318', '4981031', 'https://docquery.fec.gov/pdf/009/202410159698251009/202410159698251009.pdf#page=2320'),
  ('4071720241975939772', '1802201', '4537366', 'https://docquery.fec.gov/pdf/987/202407159660950987/202407159660950987.pdf#page=642'),
  ('4043020241920973329', '1776234', '4389651', 'https://docquery.fec.gov/pdf/458/202404159633277458/202404159633277458.pdf#page=394'),
  ('4080220231759302455', '1720395', '3783127', 'https://docquery.fec.gov/pdf/606/202307319585166606/202307319585166606.pdf#page=2621'),
  ('4050920241922697044', '1778793', 'V9D9D16563E0F771CFC0', 'https://docquery.fec.gov/pdf/590/202404209633594590/202404209633594590.pdf#page=15'),
  ('4032220241885607188', '1765655', 'V148E623BF3838DAECE4', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=17'),
  ('4032220241885607187', '1765655', 'VAF1598EA73E1DA65930', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=16'),
  ('4032220241885607186', '1765655', 'VFF5AC1B8530B60CAEEC', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=16'),
  ('4032220241885607185', '1765655', 'VFB0E5D3C3A19B1A61D5', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=15'),
  ('4032220241885607184', '1765655', 'V65D49DF5515A3D5C7B8', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=15'),
  ('4032220241885607183', '1765655', 'VB75722F947B1749D49D', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=14'),
  ('4032220241885607182', '1765655', 'VD5B3B5F30CB747B9198', 'https://docquery.fec.gov/pdf/733/202403209626997733/202403209626997733.pdf#page=14'),
  ('4081220242011765141', '1804981', 'V61082A66743AC7A21BD', 'https://docquery.fec.gov/pdf/518/202407209661447518/202407209661447518.pdf#page=19'),
  ('4081220242011765140', '1804981', 'VA855CEC23B78E2B5B01', 'https://docquery.fec.gov/pdf/518/202407209661447518/202407209661447518.pdf#page=19')
) v(sub_id,filing,tx,page_url)
where d.metadata->>'fec_sub_id'=v.sub_id
  and coalesce(d.metadata->>'fec_transaction_id',v.tx)=v.tx
  and coalesce(d.metadata->>'fec_file_number',v.filing)=v.filing;
