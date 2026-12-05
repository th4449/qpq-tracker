-- Minimal, one-snapshot projection for the committee reconciliation reader.
create or replace function public.committee_reconciliation_rows(p_committee uuid)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',d.id,'cycle',d.cycle,'date',d.date,'cents',(d.amount * 100)::bigint,
    'schedule',case when d.type='independent_expenditure' then 'E'
                    when d.recipient_id=p_committee then 'A' else 'B' end,
    'eligible', public.qpq_donation_countable(d.metadata),
    'transaction',d.metadata->>'fec_transaction_id',
    'lineId',coalesce(d.metadata->>'fec_sub_id',d.metadata->>'fec_line_id_read'),
    'recipientFec',coalesce(e.external_ids->>'fec_committee_id',e.external_ids->>'fec_id'),
    'aggregate',d.metadata ? 'filing_count'
  ) order by d.id),'[]'::jsonb)
  from donations d left join entities e on e.id=d.recipient_id and d.donor_id=p_committee
  where ((d.recipient_id=p_committee and d.type is distinct from 'independent_expenditure')
         or d.donor_id=p_committee)
    and d.type is distinct from 'electioneering_communication';
$$;
revoke all on function public.committee_reconciliation_rows(uuid) from public,anon,authenticated;
grant execute on function public.committee_reconciliation_rows(uuid) to service_role;
