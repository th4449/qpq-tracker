-- 354: early-load rows that repeat a filed line the recipient loader also
-- stored. Written 2026-11-26, the fourth cause found under "take on the
-- repeated-rows problem" (see 353).
--
-- An early FEC load (source fec_legacy_docquery, or no source with an FEC
-- transaction id) put a committee's receipt on the MEMBER's own record. The
-- recipient loader later stored the same filed line, with its FEC line id, on
-- the member's CAMPAIGN COMMITTEE. Both rows counted, so the giver's total
-- held the payment twice. Alsobrooks Victory Fund read $12.0M against the
-- FEC's $7.2M this way: $5.5M to Alsobrooks for Senate and the same lines
-- again, $4.6M, to Angela Alsobrooks. Booker Victory Fund, Amy Klobuchar
-- Victory Committee and Slotkin Victory Fund are the next largest.
--
-- The test is exact: same giver, same filing committee (the early row's
-- fec_committee_id is the committee whose filing it came from), same FEC
-- transaction id, same amount. The row with the FEC line id is kept. The
-- early row is quarantined with duplicate_of. Nothing is deleted.
--
-- Run:  select public.qpq_set_aside_early_load_repeats('354');  through
-- pg_cron, then refresh_all_stats_caches().

create or replace function public.qpq_set_aside_early_load_repeats(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_rows integer := 0;
begin
  -- One pass over the recipient loader's rows, hash-joined to the 16,000 or
  -- so early rows. The first version let the planner probe the donations index
  -- once per early row and ran for 25 minutes without finishing.
  perform set_config('enable_nestloop', 'off', true);

  with early as materialized (
    select d.id, d.donor_id, d.recipient_id, d.amount,
           d.metadata->>'fec_committee_id' as filer,
           d.metadata->>'fec_transaction_id' as txn
    from donations d
    where (d.metadata->>'source' = 'fec_legacy_docquery'
           or (d.metadata->>'source' is null and d.metadata ? 'fec_transaction_id'))
      and d.metadata ? 'fec_committee_id'
      and d.metadata ? 'fec_transaction_id'
      and d.metadata->>'fec_sub_id' is null
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), pairs as (
    select distinct on (e.id) e.id as copy_id, i.id as kept_id, e.amount, e.donor_id, e.recipient_id
    from early e
    join donations i on i.donor_id = e.donor_id
                    and i.amount = e.amount
                    and (i.metadata->>'fec_transaction_id') = e.txn
    join entities r on r.id = i.recipient_id
    where i.id <> e.id
      and i.metadata->>'source' = 'fec_pac_inflows'
      and i.metadata->>'fec_sub_id' is not null
      and qpq_donation_countable(i.metadata, 'both')
      and r.external_ids->>'fec_committee_id' = e.filer
    order by e.id, i.id
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select copy_id, 'early_load_copy_of_a_filed_line', kept_id, amount, donor_id, recipient_id, p_tag from pairs
    on conflict (donation_id) do nothing
    returning donation_id, duplicate_of
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Early-load copy of a filed line that is also stored with its FEC line id: same giver, same filing committee, same FEC transaction id, same amount. The row with the FEC line id is kept.',
    'duplicate_of', l.duplicate_of,
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_rows = row_count;

  return jsonb_build_object('early_load_copies_quarantined', n_rows);
end;
$fn$;

revoke execute on function public.qpq_set_aside_early_load_repeats(text) from public, anon, authenticated;
