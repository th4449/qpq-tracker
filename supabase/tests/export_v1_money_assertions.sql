-- Extends the prior isolated study fixture after its release export.
update public.entities set sectors = array['utilities']
where id = '40000000-0000-4000-8000-000000000001';

insert into public.donations (id, donor_id, recipient_id, amount, date, type, metadata)
select ('41100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       '40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002',
       amount, '2025-04-01', type, metadata::jsonb
from (values
  (1, 50, 'electioneering_communication', '{}'),
  (2, 60, 'independent_expenditure', '{"support_oppose":"S"}'),
  (3, 70, 'independent_expenditure', '{"support_oppose":"O"}'),
  (4, 80, 'independent_expenditure', '{"support_oppose":"U"}'),
  (5, 900, 'corporate', '{"quarantined":true}'),
  (6, 900, 'corporate', '{"unverified_recipient_match":true}'),
  (7, 900, 'corporate', '{"superseded_filing":" "}')
) as f(n, amount, type, metadata);

set role anon;
do $$
declare
  bill jsonb;
  graph jsonb;
  amounts jsonb;
  sector text;
begin
  bill := public.get_bill_voter_donors('42000000-0000-4000-8000-000000000001');
  -- Existing fixture includes the before-study $999, two $100s and a $25 refund.
  if not bill @> '{"counting_method":"qpq-donation-countable-v1","voter_count":1,"direct_total":1174,"direct_row_count":4,"ie_support_total":60,"ie_oppose_total":70,"ie_undirected_total":480,"electioneering_total":50}'::jsonb then
    raise exception 'Unexpected bill buckets: %', bill;
  end if;
  foreach sector in array array['all', 'utilities'] loop
    graph := public.get_sankey_graph(sector)::jsonb;
    select jsonb_object_agg(edge.value->>'money_type', edge.value->'amount') into amounts
    from jsonb_array_elements(graph->'edges') as edge
    where edge.value->>'source' = '40000000-0000-4000-8000-000000000001'
      and edge.value->>'target' = '40000000-0000-4000-8000-000000000002';
    if amounts is distinct from '{"direct":1174,"ie_support":60,"ie_oppose":70,"ie_unknown":480,"ec":50}'::jsonb then
      raise exception 'Unexpected graph buckets in %: %', sector, amounts;
    end if;
  end loop;
  if public.qpq_donation_countable('{"unverified_recipient_match":true}', 'given') is distinct from true
     or public.qpq_donation_countable('{"unverified_recipient_match":true}', 'both') is distinct from false
     or public.qpq_donation_countable('{"unverified_name_match":true}', 'received') is distinct from true
     or public.qpq_donation_countable('{"unverified_name_match":true}', 'both') is distinct from false then
    raise exception 'One-sided reporting eligibility changed';
  end if;
end;
$$;
reset role;
