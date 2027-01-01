-- Migration 365: a scan for one filed line stored more than once. 2026-12-04.
--
-- The unique index donations_txn_id_uniq stops a second row for the same
-- donor record, recipient, amount, date and FEC transaction id. It cannot see
-- the same filed line stored under TWO donor records (COINBASE INC and
-- Coinbase, Inc.), and migration 353's rule compares rows of the same giver.
-- These functions find such rows. They change no donation row.
--
--   qpq_scan_same_filed_line(run_tag) writes two kinds of group to
--   qpq_same_line_scan:
--     same_transaction_id     counted rows that share recipient, FEC
--                             transaction id, amount and date;
--     same_name_amount_date   counted rows that share recipient, amount, date
--                             and donor name once legal suffixes and
--                             punctuation are removed, on more than one donor
--                             record.
--   The kind of money is reduced to two classes (gift, outside spending): two
--   copies of one line were often stored with different row types, so the row
--   type cannot be part of the key.
--
--   qpq_scan_two_filings_same_gift(run_tag) writes groups of the same donor
--   record, recipient, amount and date on pages filed on different days: a
--   gift listed in a report and again in a later version of it.
--
--   qpq_stage_early_rows_by_date() stages, in qpq_line_detail_stage (purpose
--   early_by_date), early rows that carry an FEC transaction id but no FEC
--   line id and no page image, for scripts/cleanup/read-fec-line-details.js
--   --purpose early_by_date.
--
-- Result of run scan-1204b on 2026-12-04:
--   same_transaction_id     212 groups, 424 rows, $7,870,685 counted more than once
--   same_name_amount_date    59 groups, 120 rows; 41 of them are two or more
--                            lines the FEC currently serves under different
--                            transaction ids, which are separate gifts
--   two_filings_same_gift     1 group, $3,300
-- Migration 366 acts on the first kind.

create table if not exists public.qpq_same_line_scan (
  run_tag text not null,
  kind text not null,
  recipient_id uuid,
  txn text,
  amount numeric,
  date date,
  dtype text,
  norm_name text,
  n integer,
  donors integer,
  n_recv integer,
  n_given integer,
  n_with_line_id integer,
  ids uuid[],
  created_at timestamptz not null default now()
);
alter table public.qpq_same_line_scan enable row level security;
revoke all on public.qpq_same_line_scan from anon, authenticated;
create index if not exists qpq_same_line_scan_run on public.qpq_same_line_scan (run_tag, kind);

alter table public.qpq_line_detail_stage add column if not exists f_transaction_id text;

create or replace function public.qpq_norm_org_name(p_name text)
returns text
language sql
immutable
as $fn$
  select regexp_replace(
           regexp_replace(upper(coalesce(p_name, '')),
             '\m(INCORPORATED|INC|LLC|L\.L\.C|CORPORATION|CORP|COMPANY|CO|LTD|LLP|LP|THE|POLITICAL ACTION COMMITTEE|PAC)\M', '', 'g'),
           '[^A-Z0-9]', '', 'g');
$fn$;

create or replace function public.qpq_scan_same_filed_line(p_run_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n1 integer := 0;
  n2 integer := 0;
begin
  create temp table t365 on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date,
         case when coalesce(d.type, '') in ('independent_expenditure', 'electioneering_communication') then 'outside_spending' else 'gift' end as dtype,
         d.metadata->>'fec_transaction_id' as txn,
         (d.metadata->>'fec_sub_id' is not null) as has_line_id,
         qpq_donation_countable(d.metadata, 'received') as cr,
         qpq_donation_countable(d.metadata, 'given') as cg
  from donations d
  where qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given');

  insert into qpq_same_line_scan (run_tag, kind, recipient_id, txn, amount, date, dtype, n, donors, n_recv, n_given, n_with_line_id, ids)
  select p_run_tag, 'same_transaction_id', recipient_id, txn, amount, date, dtype, count(*), count(distinct donor_id),
         count(*) filter (where cr), count(*) filter (where cg), count(*) filter (where has_line_id), array_agg(id)
  from t365 where txn is not null
  group by recipient_id, txn, amount, date, dtype having count(*) > 1;
  get diagnostics n1 = row_count;

  insert into qpq_same_line_scan (run_tag, kind, recipient_id, amount, date, dtype, norm_name, n, donors, n_recv, n_given, n_with_line_id, ids)
  select p_run_tag, 'same_name_amount_date', t.recipient_id, t.amount, t.date, t.dtype, qpq_norm_org_name(e.name), count(*), count(distinct t.donor_id),
         count(*) filter (where t.cr), count(*) filter (where t.cg), count(*) filter (where t.has_line_id), array_agg(t.id)
  from t365 t join entities e on e.id = t.donor_id
  where t.date is not null and length(qpq_norm_org_name(e.name)) >= 4
  group by t.recipient_id, t.amount, t.date, t.dtype, qpq_norm_org_name(e.name)
  having count(*) > 1 and count(distinct t.donor_id) > 1;
  get diagnostics n2 = row_count;

  return jsonb_build_object('same_transaction_id_groups', n1, 'same_name_amount_date_groups', n2);
end;
$fn$;

create or replace function public.qpq_scan_two_filings_same_gift(p_run_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n1 integer := 0;
begin
  insert into qpq_same_line_scan (run_tag, kind, recipient_id, amount, date, dtype, n, donors, n_recv, n_given, n_with_line_id, ids)
  select p_run_tag, 'two_filings_same_gift', recipient_id, amount, date, dtype, count(*), 1,
         count(*) filter (where cr), count(*) filter (where cg), count(*) filter (where has_line_id), array_agg(id)
  from (
    select d.id, d.donor_id, d.recipient_id, d.amount, d.date,
           case when coalesce(d.type, '') in ('independent_expenditure', 'electioneering_communication') then 'outside_spending' else 'gift' end as dtype,
           left(d.metadata->>'fec_image_number', 8) as img8,
           (d.metadata->>'fec_sub_id' is not null) as has_line_id,
           qpq_donation_countable(d.metadata, 'received') as cr,
           qpq_donation_countable(d.metadata, 'given') as cg
    from donations d
    where d.date is not null and d.metadata->>'fec_image_number' is not null
      and d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
      and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'))
  ) x
  group by donor_id, recipient_id, amount, date, dtype
  having count(*) > 1 and count(distinct img8) > 1;
  get diagnostics n1 = row_count;
  return jsonb_build_object('two_filings_same_gift_groups', n1);
end;
$fn$;

create or replace function public.qpq_stage_early_rows_by_date()
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n integer := 0;
begin
  insert into qpq_line_detail_stage (donation_id, purpose, committee_id, image_number, sub_id, txn, amount, cycle)
  select d.id, 'early_by_date',
         coalesce(d.metadata->>'fec_committee_id', re.external_ids->>'fec_committee_id'),
         d.metadata->>'fec_image_number', null, d.metadata->>'fec_transaction_id', d.amount, d.cycle
  from donations d
  join entities re on re.id = d.recipient_id
  where d.metadata->>'fec_sub_id' is null
    and not (d.metadata ? 'fec_line_id_read')
    and d.metadata->>'fec_transaction_id' is not null
    and d.date is not null
    and coalesce(d.metadata->>'source', '') in ('fec_seed', 'fec_legacy_docquery', '')
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and coalesce(d.metadata->>'fec_committee_id', re.external_ids->>'fec_committee_id') ~ '^C[0-9]{8}$'
    and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'))
  on conflict (donation_id, purpose) do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('staged', n);
end;
$fn$;

revoke execute on function public.qpq_scan_same_filed_line(text) from public, anon, authenticated;
revoke execute on function public.qpq_scan_two_filings_same_gift(text) from public, anon, authenticated;
revoke execute on function public.qpq_stage_early_rows_by_date() from public, anon, authenticated;
