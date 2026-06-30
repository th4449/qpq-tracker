-- 102: enrich co-trading events — company name, both real filing URLs, insider
-- trade value, member state, a same_direction flag (both bought or both sold),
-- and the company's federal-contract / lobbying context. Return shape changed,
-- so drop + recreate.
drop function if exists public.get_cotrading_events(integer);
create function public.get_cotrading_events(window_days integer default 30)
returns table(
  ticker text, company_name text,
  insider_name text, insider_role text, insider_txn_type text, insider_txn_date date,
  insider_txn_value numeric, insider_source_url text,
  member_name text, member_party text, member_state text, member_chamber text,
  member_txn_type text, member_txn_date date, member_amount_low numeric, member_amount_high numeric,
  member_source_url text,
  day_gap integer, same_direction boolean,
  company_context_score numeric, company_contract_amount numeric, company_lobbying_income numeric
) language sql stable security definer set search_path to 'public','pg_temp' as $$
  select
    it.ticker,
    coalesce(it.company_name, ft.asset_name),
    it.insider_name, it.insider_role, it.transaction_type, it.transaction_date,
    it.transaction_value, it.source_url,
    e.name, e.metadata->>'party', e.metadata->>'state', ft.chamber,
    ft.transaction_type, ft.transaction_date, ft.amount_range_low, ft.amount_range_high,
    ft.source_url,
    abs(it.transaction_date - ft.transaction_date)::int as day_gap,
    ((ft.transaction_type='purchase' and it.transaction_type='buy')
      or (ft.transaction_type='sale' and it.transaction_type='sell')) as same_direction,
    ccs.context_score, ccs.contract_amount, ccs.lobbying_income
  from insider_trades it
  join financial_transactions ft
    on upper(ft.ticker) = upper(it.ticker)
   and it.transaction_date is not null
   and ft.transaction_date is not null
   and abs(it.transaction_date - ft.transaction_date) <= window_days
  join entities e on e.id = ft.member_entity_id
  left join company_context_scores ccs on upper(ccs.ticker) = upper(it.ticker)
  where it.transaction_type in ('buy','sell')
    and ft.metadata->>'source_api' is not null
    and ft.metadata->>'source_api' <> 'seed'
  order by day_gap asc, it.transaction_date desc
$$;
