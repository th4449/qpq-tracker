-- 325_fec_reconciliation_tracked_totals.sql
--
-- The tracked side of the FEC comparison, like for like.
--
-- scripts/audit/fec-reconciliation.js used aggregate_pac_donation_totals
-- (migration 095). That function sums every row a committee gave or received,
-- including rows the site does not count (conduit memo lines, quarantined
-- rows, superseded filings) and independent expenditures. This one returns
-- the two figures the script compares against the FEC's cycle totals, and the
-- side figures that explain a gap.
--
--   receipts   rows the committee received in the cycle that pass
--              qpq_donation_countable. Compared with FEC receipts less
--              unitemized individual contributions.
--   giving     rows the committee gave in the cycle that pass
--              qpq_donation_countable, independent expenditures and
--              electioneering communications left out. Compared with FEC
--              contributions to committees plus transfers to affiliated
--              committees.
--
-- Diagnostics, not compared:
--   *_by_date            the same sum taken by row date (the two calendar
--                        years of the cycle) instead of the cycle tag. A
--                        difference from the cycle-tag sum is a cycle mismatch.
--   receipts_conduit     counted receipts whose donor is a conduit entity
--                        (WinRed, ActBlue). They stand in for donors not loaded.
--   receipts_memo        conduit memo lines set aside (is_conduit_memo).
--   *_not_countable      every row in the cycle that fails the countable test.
--   independent_expenditures  the committee's tracked independent spending.
--
-- Read only. No donation row changes.

create or replace function public.fec_reconciliation_tracked_totals(pac_ids uuid[], p_cycle integer)
returns table(
  entity_id uuid,
  receipts numeric,
  receipt_rows bigint,
  receipts_by_date numeric,
  receipts_conduit numeric,
  receipts_memo numeric,
  receipts_not_countable numeric,
  giving numeric,
  giving_rows bigint,
  giving_by_date numeric,
  giving_not_countable numeric,
  independent_expenditures numeric
)
language sql
stable
as $$
  with pacs as (
    select unnest(pac_ids) as id
  ),
  inflows as (
    select d.recipient_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)), 0) as receipts,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)) as receipt_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata)), 0) as receipts_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)
                                       and c.metadata->>'is_conduit' = 'true'), 0) as receipts_conduit,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and d.metadata->>'is_conduit_memo' = 'true'), 0) as receipts_memo,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata)), 0) as receipts_not_countable
    from donations d
    left join entities c on c.id = d.donor_id and c.metadata->>'is_conduit' = 'true'
    where d.recipient_id = any(pac_ids)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    group by d.recipient_id
  ),
  outflows as (
    select d.donor_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)
                         and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')) as giving_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata)
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata)
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_not_countable,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata)
                                       and d.type in ('independent_expenditure', 'electioneering_communication')), 0) as independent_expenditures
    from donations d
    where d.donor_id = any(pac_ids)
    group by d.donor_id
  )
  select p.id,
    coalesce(i.receipts, 0), coalesce(i.receipt_rows, 0), coalesce(i.receipts_by_date, 0),
    coalesce(i.receipts_conduit, 0), coalesce(i.receipts_memo, 0), coalesce(i.receipts_not_countable, 0),
    coalesce(o.giving, 0), coalesce(o.giving_rows, 0), coalesce(o.giving_by_date, 0),
    coalesce(o.giving_not_countable, 0), coalesce(o.independent_expenditures, 0)
  from pacs p
  left join inflows i on i.id = p.id
  left join outflows o on o.id = p.id;
$$;

revoke all on function public.fec_reconciliation_tracked_totals(uuid[], integer) from anon, authenticated;
