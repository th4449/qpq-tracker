-- Server-generated, content-addressed evidence snapshots. The public application
-- serves individual saved URLs; there is no public table listing or client write.
create table public.saved_graph_paths (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  specification jsonb not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.saved_graph_paths enable row level security;
revoke all on public.saved_graph_paths from public,anon,authenticated,service_role;
grant select,insert on public.saved_graph_paths to service_role;

-- Resolve exact directed edges in one read-consistent statement, independent
-- of graph ranking. Collect at most one sentinel record beyond the API limit.
create function public.graph_path_evidence(p_edges jsonb,p_cycle text,p_from date,p_to date,p_evidence text)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with edges as (
  select ord, (e->>'source')::uuid as src,(e->>'target')::uuid as dst,
    e->>'type' as kind,(e->>'record')::uuid as rid
  from jsonb_array_elements(p_edges) with ordinality as edge(e,ord)
)
select coalesce(jsonb_agg(jsonb_build_object('sourceName',coalesce(es.name,os.title),
  'targetName',coalesce(et.name,ot.title),'rows',evidence.rows) order by ord),'[]'::jsonb)
from edges s
left join entities es on es.id=s.src left join policy_outcomes os on os.id=s.src
left join entities et on et.id=s.dst left join policy_outcomes ot on ot.id=s.dst
cross join lateral (
  with records as (
    select d.id,d.date,d.cycle,d.amount,m->>'fec_transaction_id' as transaction,
      coalesce(m->>'fec_sub_id',m->>'fec_line_id_read') as line,m->>'fec_file_number' as file,
      case when m->>'fec_report_page_url' ~* '^https?://' then m->>'fec_report_page_url'
           when m->>'fec_file_number' ~ '^[0-9]+$' then 'https://docquery.fec.gov/dcdev/posted/' || (m->>'fec_file_number') || '.fec'
           else d.source_url end as url,
      coalesce(m->>'schedule',case when d.type='independent_expenditure' then 'E' end) as schedule,
      m->>'fec_payee_name' as vendor,m->>'fec_purpose' as detail,m->>'fec_amendment_indicator' as amendment,
      null::text as basis
    from donations d cross join lateral (select d.metadata as m) meta
    where s.rid is null and d.donor_id=s.src and d.recipient_id=s.dst
      and qpq_money_edge_kind(d.type,m)=s.kind and qpq_donation_countable(m)
    union all
    select r.id,r.date,case when r.metadata->>'fec_cycle' ~ '^[0-9]{4}$' then (r.metadata->>'fec_cycle')::int
      else ((extract(year from r.date)::int+1)/2)*2 end,null,null,null,null,r.source_url,null,null,r.description,null,r.evidence_type
    from relationships r where r.id=s.rid and r.source_entity_id=s.src and coalesce(r.target_entity_id,r.target_outcome_id)=s.dst and r.relationship_type=s.kind
    union all
    select v.id,v.vote_date,((extract(year from v.vote_date)::int+1)/2)*2,null,null,null,null,v.source_url,null,null,v.vote_position,null,'roll_call_vote'
    from votes v where v.id=s.rid and s.kind='voted_on' and v.member_entity_id=s.src and v.outcome_id=s.dst
  ), filtered as (
    select * from records where (p_cycle='all' or coalesce(cycle::text,'unknown')=p_cycle)
      and (p_from is null or date>=p_from) and (p_to is null or date<=p_to)
      and (p_evidence='all' or (p_evidence='linked' and url ~* '^https?://')
           or (p_evidence='filing' and url ~* '^https?://docquery[.]fec[.]gov/'))
    order by date nulls last,id limit 2001
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(f)) order by f.date nulls last,f.id),'[]'::jsonb) as rows from filtered f
) evidence;
$$;
revoke all on function public.graph_path_evidence(jsonb,text,date,date,text) from public,anon,authenticated;
grant execute on function public.graph_path_evidence(jsonb,text,date,date,text) to service_role;
