-- Align bill and Sankey money with QPQ Export v1. No table data is changed.
begin;

CREATE OR REPLACE FUNCTION public.get_bill_voter_donors(p_outcome_id uuid, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with v as (
    select member_entity_id, chamber, vote_date, roll_number
    from votes where outcome_id = p_outcome_id
  ),
  -- The decisive roll per chamber: latest date, highest roll number. Matches
  -- the roster the page shows (src/app/bill/[id]/page.tsx).
  dec as (
    select distinct on (chamber) chamber, vote_date, roll_number
    from v order by chamber, vote_date desc nulls last, roll_number desc nulls last
  ),
  voters as (
    select distinct v.member_entity_id
    from v join dec on dec.chamber = v.chamber
      and v.vote_date is not distinct from dec.vote_date
      and v.roll_number is not distinct from dec.roll_number
  ),
  d as (
    select d.donor_id, d.recipient_id, d.amount, d.type, d.metadata->>'support_oppose' as so
    from donations d join voters on voters.member_entity_id = d.recipient_id
    -- This roll's money map attributes each row to both a named donor
    -- and a named voter. Entity totals use only their own side.
    where qpq_donation_countable(d.metadata, 'both')
  ),
  direct as (
    select * from d
    where coalesce(type, '') not in ('independent_expenditure', 'electioneering_communication')
  ),
  per_donor as (
    select donor_id, sum(amount) as total, count(*) as n,
           count(distinct recipient_id) as recipients,
           (array_agg(distinct recipient_id))[1:5] as sample_recipients
    from direct group by donor_id
  ),
  top as (
    select pd.*, e.name, e.type
    from per_donor pd join entities e on e.id = pd.donor_id
    order by pd.total desc, pd.donor_id
    limit greatest(coalesce(p_limit, 100), 1)
  )
  select jsonb_build_object(
    'counting_method', 'qpq-donation-countable-v1',
    'voter_count', (select count(*) from voters),
    'direct_total', coalesce((select sum(amount) from direct), 0),
    'direct_row_count', (select count(*) from direct),
    'direct_donor_count', (select count(distinct donor_id) from direct),
    'ie_support_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'S'), 0),
    'ie_oppose_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'O'), 0),
    'ie_undirected_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so is distinct from 'S' and so is distinct from 'O'), 0),
    'electioneering_total', coalesce((select sum(amount) from d where type = 'electioneering_communication'), 0),
    'top_donors', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'donor_id', t.donor_id,
          'name', t.name,
          'type', t.type,
          'total', t.total,
          'donation_count', t.n,
          'recipient_count', t.recipients,
          'recipient_names', (select coalesce(jsonb_agg(e2.name), '[]'::jsonb) from entities e2 where e2.id = any(t.sample_recipients))
        ) order by t.total desc, t.donor_id), '[]'::jsonb)
      from top t)
  );
$function$;

grant execute on function public.get_bill_voter_donors(uuid, integer) to anon, authenticated, service_role;

create or replace function public.get_sankey_graph(
  p_sector text default 'all',
  p_party text default null,
  p_limit integer default 200
)
returns json
language plpgsql
stable
set statement_timeout to '30s'
set search_path to 'public', 'pg_temp'
as $function$
declare
  result json;
  valid_sectors text[] := array[
    'agriculture', 'chemicals', 'corn', 'crypto', 'defense',
    'energy_fossil_fuels', 'finance_banking', 'insurance',
    'israel_lobby', 'pharmaceuticals', 'sugar', 'tech_ai', 'utilities'
  ];
begin
  if p_sector = 'all' then
    with top_flows as (
      select d.donor_id, d.recipient_id,
             case
               when d.type = 'electioneering_communication' then 'ec'
               when d.type is distinct from 'independent_expenditure' then 'direct'
               when d.metadata->>'support_oppose' = 'S' then 'ie_support'
               when d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
               else 'ie_unknown'
             end as money_type,
             sum(d.amount) as total_amount,
             count(*) as donation_count,
             max(d.date) as last_date
      from donations d
      join entities donor on donor.id = d.donor_id
      join entities recip on recip.id = d.recipient_id
      where qpq_donation_countable(d.metadata, 'both')
        and (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by 1, 2, 3
      order by total_amount desc, d.donor_id, d.recipient_id, money_type
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    relevant_outcomes as (
      select po.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from policy_outcomes po
      join votes v on v.outcome_id = po.id
      where v.member_entity_id in (select id from flow_entity_ids)
        and po.sectors is not null and array_length(po.sectors,1) > 0
      group by po.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'money_type', money_type,
        'support_oppose', case money_type when 'ie_support' then 'S' when 'ie_oppose' then 'O' end
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               money_type
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as money_type
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'qpq-donation-countable-v1'
    ) into result;
  else
    -- Sector members, minus candidate, party, leadership and PAC-funded
    -- committees carrying an inherited sector tag (same rule as /sectors):
    -- their money is not the sector's.
    with sector_ids as (
      select id from entities
      where p_sector = any(sectors)
        and not qpq_is_campaign_committee(name, type, sectors, metadata)
        and id not in (select entity_id from qpq_committee_exclusions)
    ),
    candidate_donations as (
      select d.donor_id, d.recipient_id, d.amount, d.date, d.type, d.metadata
      from donations d
      where d.donor_id in (select id from sector_ids)
        and qpq_donation_countable(d.metadata, 'both')
      union all
      select d.donor_id, d.recipient_id, d.amount, d.date, d.type, d.metadata
      from donations d
      join entities donor on donor.id = d.donor_id and donor.type = 'pac'
      where d.recipient_id in (select id from sector_ids)
        and d.donor_id not in (select id from sector_ids)
        and qpq_donation_countable(d.metadata, 'both')
    ),
    top_flows as (
      select d.donor_id, d.recipient_id,
             case
               when d.type = 'electioneering_communication' then 'ec'
               when d.type is distinct from 'independent_expenditure' then 'direct'
               when d.metadata->>'support_oppose' = 'S' then 'ie_support'
               when d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
               else 'ie_unknown'
             end as money_type,
             sum(d.amount) as total_amount,
             count(*) as donation_count,
             max(d.date) as last_date
      from candidate_donations d
      join entities donor on donor.id = d.donor_id
      join entities recip on recip.id = d.recipient_id
      where (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by 1, 2, 3
      order by total_amount desc, d.donor_id, d.recipient_id, money_type
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    -- Outcomes that belong to the sector: tagged with it, or the target of a
    -- documented (non-inferred) advocacy relationship from a sector entity.
    sector_outcomes as (
      select id from policy_outcomes where p_sector = any(sectors)
      union
      select r.target_outcome_id
      from relationships r
      where r.target_outcome_id is not null
        and r.source_entity_id in (select id from sector_ids)
        and r.relationship_type in ('lobbied_for','advocated_for','shaped_policy','commented_on','priority_bill_for')
        and r.metadata->>'inference_basis' is null
    ),
    relevant_outcomes as (
      select so.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from sector_outcomes so
      join votes v on v.outcome_id = so.id
      where v.member_entity_id in (select id from flow_entity_ids)
      group by so.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'money_type', money_type,
        'support_oppose', case money_type when 'ie_support' then 'S' when 'ie_oppose' then 'O' end
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               money_type
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as money_type
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'qpq-donation-countable-v1'
    ) into result;
  end if;

  return result;
end;
$function$;

commit;
