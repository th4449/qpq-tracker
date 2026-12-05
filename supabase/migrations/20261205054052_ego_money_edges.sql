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
      case when type='electioneering_communication' then 'electioneering_communication'
           when type is distinct from 'independent_expenditure' then 'donation'
           when metadata->>'support_oppose'='S' then 'ie_support'
           when metadata->>'support_oppose'='O' then 'ie_oppose'
           else 'ie_unknown' end as kind,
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
