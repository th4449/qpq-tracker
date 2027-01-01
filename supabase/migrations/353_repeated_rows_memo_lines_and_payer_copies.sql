-- 353: rows that repeat money the tracker already holds. Written 2026-11-26
-- on the user's go-ahead ("take on the repeated-rows problem").
--
-- The FEC check listed 428 committees whose tracked 2024 giving reads above
-- the FEC figure, $316.7M over in all, and 98 whose receipts do. Their rows
-- were pulled and sorted by cause. Three causes are provable from the
-- filings and are fixed here. Nothing is deleted.
--
-- A. Memo lines naming a registered committee, counted as money.
--    A recipient's filing carries memo-coded lines (memo code X) that the FEC
--    leaves out of the filer's totals. Two kinds were still counted:
--      * a conduit's lump line beside the donors it passed on (WinRed on Ted
--        Cruz for Senate $42.5M, Nikki Haley for President $28.5M, Friends of
--        Dave McCormick $9.6M, Hovde for Wisconsin $5.2M; also Senate
--        Conservatives Fund, AIPAC PAC, Club for Growth PAC and others);
--      * a joint fundraising committee's memo entries beside its transfers
--        (Harris Victory Fund on Harris for President, 16 lines, $242.8M;
--        the committee's non-memo transfers, $528.7M, agree with the FEC's
--        transfers-from-affiliates total for Harris for President, $533.7M,
--        and without the memo lines Harris Victory Fund's giving reads
--        $888.5M against the FEC's $899.4M).
--    Loaders written since skip both (migrations 134 and 256, the rules in
--    scripts/ingest/_lib.js). These rows predate the rules or lack the
--    receipt type the rules test. About 1,420 rows, $333M, in the 2024 and
--    2026 cycles. They get is_conduit_memo, the flag migration 134 set and
--    every total already honours.
--    Memo lines naming a PERSON are left alone: a partnership's gift is
--    attributed to its partners on memo lines, and those are the real donors.
--
-- B. A payment stored twice: once from the payer's own Schedule B and once
--    from the recipient's filing or an early load, under another recipient
--    record (the member's own record, not the committee's). Same payer, same
--    recipient committee id, same amount, dates within 14 days. The payer's
--    line is kept and the copy is quarantined with duplicate_of, as the
--    loaders' cross-filer rule does when both rows sit on one record.
--
-- C. One line filed as an individual's gift and credited to a committee:
--    Kenneth Saffir's $250,000 to Harris Victory Fund on 2024-09-30 was on
--    the record of the New Democrat Coalition Action Fund.
--
-- Block 2 also makes the think tank page apply the counting rule. It read
-- every donation to a think tank, quarantined or not.
--
-- Run:  select public.qpq_set_aside_repeated_rows('353');  through pg_cron
-- (no statement timeout), then refresh_all_stats_caches().

create table if not exists public.qpq_repeated_rows_log (
  donation_id uuid primary key,
  kind text not null,
  duplicate_of uuid,
  amount numeric,
  donor_id uuid,
  recipient_id uuid,
  tag text not null,
  created_at timestamptz not null default now()
);
alter table public.qpq_repeated_rows_log enable row level security;

create or replace function public.qpq_set_aside_repeated_rows(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_memo integer := 0;
  n_copy integer := 0;
  n_ind integer := 0;
begin
  -- A. Memo-coded lines naming a registered committee as the contributor.
  with hit as (
    select d.id, d.amount, d.donor_id, d.recipient_id
    from donations d
    join entities e on e.id = d.donor_id
    where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
      and d.metadata->>'fec_memo_code' = 'X'
      and e.external_ids ? 'fec_committee_id'
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and qpq_donation_countable(d.metadata, 'both')
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select id, 'memo_line_naming_a_committee', amount, donor_id, recipient_id, p_tag from hit
    on conflict (donation_id) do nothing
    returning donation_id
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'is_conduit_memo', 'true',
    'memo_flag_reason', 'FEC memo-coded line (memo code X) naming a registered committee as contributor. The FEC leaves memo lines out of the filer''s totals. The money is carried by the non-memo transfer or by the donors'' own lines.',
    'memo_flag_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_memo = row_count;

  -- B. Copies of a payment the payer's own Schedule B line already carries.
  with payer as (
    select d.id, d.donor_id, d.amount, d.date,
           coalesce(nullif(d.metadata->>'fec_recipient_committee_id', ''), r.external_ids->>'fec_committee_id') as rfec
    from donations d
    join entities r on r.id = d.recipient_id
    where d.metadata->>'source' = 'fec_pac_outflows'
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), payer_k as (
    select p.*, row_number() over (partition by p.donor_id, p.rfec, p.amount order by p.date, p.id) as k
    from payer p
    where p.rfec is not null and p.date is not null
  ), copy as (
    select d.id, d.donor_id, d.recipient_id, d.amount, d.date,
           coalesce(r.external_ids->>'fec_committee_id', nullif(d.metadata->>'fec_committee_id', '')) as rfec
    from donations d
    join entities r on r.id = d.recipient_id
    where d.donor_id in (select distinct donor_id from payer)
      and (d.metadata->>'source' in ('fec_pac_inflows', 'fec_legacy_docquery')
           or (d.metadata->>'source' is null and d.metadata ? 'fec_transaction_id'))
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), copy_k as (
    select c.*, row_number() over (partition by c.donor_id, c.rfec, c.amount order by c.date, c.id) as k
    from copy c
    where c.rfec is not null and c.date is not null
  ), pairs as (
    select c.id as copy_id, p.id as payer_id, c.amount, c.donor_id, c.recipient_id
    from copy_k c
    join payer_k p on p.donor_id = c.donor_id and p.rfec = c.rfec and p.amount = c.amount and p.k = c.k
    where abs(c.date - p.date) <= 14
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select copy_id, 'copy_of_a_payer_line', payer_id, amount, donor_id, recipient_id, p_tag from pairs
    on conflict (donation_id) do nothing
    returning donation_id, duplicate_of
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Copy of a payment the payer''s own Schedule B line carries: same payer, same recipient committee, same amount, dates within 14 days. The payer''s line is kept.',
    'duplicate_of', l.duplicate_of,
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_copy = row_count;

  -- C. The individual's gift credited to a committee.
  with logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select d.id, 'individual_line_on_a_committee_record', d.amount, d.donor_id, d.recipient_id, p_tag
    from donations d
    where d.id = 'fe6c9a77-e040-4069-87ef-774705fbc0b5'
      and d.metadata->>'fec_entity_type' = 'IND'
      and qpq_donation_countable(d.metadata, 'both')
    on conflict (donation_id) do nothing
    returning donation_id
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Filed by Harris Victory Fund as a gift from an individual, Kenneth Saffir (FEC line 4051020251192181564). An early load put it on the record of the New Democrat Coalition Action Fund, which did not give it.',
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_ind = row_count;

  return jsonb_build_object(
    'memo_lines_flagged', n_memo,
    'copies_quarantined', n_copy,
    'individual_lines_quarantined', n_ind,
    'totals', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
               from (select kind, count(*) as n, sum(amount) as total from qpq_repeated_rows_log where tag = p_tag group by kind) t));
end;
$fn$;

revoke execute on function public.qpq_set_aside_repeated_rows(text) from public, anon, authenticated;

-- Block 2: the think tank page counts only rows that count elsewhere.
do $$
declare
  def text;
  patched text;
begin
  select pg_get_functiondef('public.get_think_tank_data_compute()'::regprocedure) into def;
  if def like '%qpq_donation_countable%' then
    return;
  end if;
  patched := regexp_replace(def,
    '(from donations d\s+join think_tanks tt on tt\.id = d\.recipient_id)(\s+\),)',
    E'\\1\n    where qpq_donation_countable(d.metadata, ''both'')\\2');
  if patched = def then
    raise exception 'get_think_tank_data_compute: the donations read was not found, nothing changed';
  end if;
  execute patched;
end $$;
