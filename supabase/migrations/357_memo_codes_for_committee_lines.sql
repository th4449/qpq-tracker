-- 357: memo codes for the lines one committee reports receiving from
-- another. Written 2026-11-26.
--
-- How it was found. Reading the ten largest records left over from the FEC
-- id corrections by hand, the record for Genesis Healthcare Inc PAC
-- (C00292094) showed three gifts on 2023-05-02: $25,000 to McMorris Rodgers
-- Win the Future Fund, a joint fundraising committee, and two of $5,000 to
-- Cathy McMorris Rodgers for Congress. On the filing (FEC file 1712528) the
-- two $5,000 lines are memo lines, type 18J, "transfer from McMorris Rodgers
-- Win the Future Fund JFC", each with a back reference to the transfer. They
-- are that committee's share of the $25,000, not more money. The tracker
-- holds them with no memo code and counts them.
--
-- Why. The early Schedule A loader kept no memo code. Migration 328 filled
-- the codes in from the FEC's bulk file of contributions by individuals,
-- which also holds organization lines. Lines whose contributor is another
-- committee (entity types PAC, COM, PTY, CCM) are in a different bulk file
-- and were not covered, except the attribution lines of the committees
-- listed in qpq_fix_328_api_recips.
--
-- This migration:
--   1. widens qpq_memo_backref_stage (migration 356) to hold the memo code,
--      receipt type, line number and memo text read from the FEC, and a
--      purpose column;
--   2. adds qpq_stage_committee_lines_without_memo_code(), which lists the
--      counted lines from committees that have no memo code stored;
--   3. adds qpq_apply_staged_memo_codes(tag), which writes the memo code and
--      the fields beside it onto the rows the FEC marks as memo lines.
-- scripts/cleanup/backfill-memo-back-references.js --purpose memo_code reads
-- the lines from the FEC API between steps 2 and 3. Setting a memo code
-- changes no total by itself. qpq_set_aside_repeated_rows (migration 353)
-- then applies its rule to them: a memo line that names a registered
-- committee is not counted, because the committee's own payment or the
-- transfer it describes is the record. Nothing is deleted.

alter table public.qpq_memo_backref_stage
  add column if not exists purpose text not null default 'back_reference',
  add column if not exists memo_code text,
  add column if not exists receipt_type text,
  add column if not exists line_number text,
  add column if not exists memo_text text,
  add column if not exists amount numeric;
create index if not exists qpq_memo_backref_stage_todo
  on public.qpq_memo_backref_stage (purpose, donation_id) where checked_at is null;

create or replace function public.qpq_stage_committee_lines_without_memo_code()
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare n integer;
begin
  insert into qpq_memo_backref_stage (donation_id, sub_id, committee_id, cycle, txn, purpose, amount)
  select d.id, d.metadata->>'fec_sub_id',
         coalesce(nullif(d.metadata->>'fec_committee_id', ''), re.external_ids->>'fec_committee_id'),
         d.cycle::text, d.metadata->>'fec_transaction_id', 'memo_code', d.amount
  from donations d
  join entities re on re.id = d.recipient_id
  where d.metadata->>'source' = 'fec_pac_inflows'
    and not (d.metadata ? 'fec_memo_code')
    and d.metadata->>'fec_entity_type' in ('PAC', 'COM', 'PTY', 'CCM')
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both')
    and coalesce(d.metadata->>'fec_sub_id', '') <> ''
    and coalesce(d.metadata->>'fec_image_number', '') <> ''
  on conflict (donation_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

create or replace function public.qpq_apply_staged_memo_codes(p_tag text)
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare n integer;
begin
  update donations d
  set metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
    'fec_memo_code', 'X',
    'fec_receipt_type_code', s.receipt_type,
    'fec_line_number', s.line_number,
    'fec_memo_text', s.memo_text,
    'fec_back_reference_transaction_id', s.back_reference,
    'memo_code_source', 'Read from the FEC API by line id (sub_id), migration ' || p_tag))
  from qpq_memo_backref_stage s
  where s.donation_id = d.id
    and s.purpose = 'memo_code'
    and s.found
    and s.memo_code = 'X'
    and not (d.metadata ? 'fec_memo_code');
  get diagnostics n = row_count;
  return n;
end;
$fn$;

revoke execute on function public.qpq_stage_committee_lines_without_memo_code() from public, anon, authenticated;
revoke execute on function public.qpq_apply_staged_memo_codes(text) from public, anon, authenticated;

-- ===========================================================================
-- Applied the same day as 357c_conduit_placeholder_memo_lines.
-- The first pass of the script (lines of $10,000 or more: 16,136 read,
-- 16,024 found) marked 3,643 lines as memo lines, $403.9M. Nearly all are a
-- conduit's lump line: WinRed 3,082 lines, $260.4M; the two placeholder
-- records that stand for ActBlue 301 lines, $130.5M; ActBlue itself, Democracy
-- Engine, AIPAC PAC and Senate Conservatives Fund most of the rest.
-- Migration 353's rule A reaches the registered committees. The two ActBlue
-- placeholder records (marked is_conduit by migration 127) carry no FEC id,
-- so the function below applies the same rule to them.
-- Order of work: qpq_apply_staged_memo_codes('357'), then
-- qpq_flag_conduit_placeholder_memo_lines('357'), then
-- qpq_set_aside_repeated_rows('357') (migration 353), then the cache refresh.
-- ===========================================================================
create or replace function public.qpq_flag_conduit_placeholder_memo_lines(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n integer := 0;
  v_total numeric := 0;
begin
  with hit as (
    select d.id, d.amount, d.donor_id, d.recipient_id
    from entities e
    join donations d on d.donor_id = e.id
    where e.metadata->>'is_conduit' = 'true'
      and d.metadata->>'fec_memo_code' = 'X'
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and qpq_donation_countable(d.metadata, 'both')
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select id, 'memo_line_naming_a_conduit', amount, donor_id, recipient_id, p_tag from hit
    on conflict (donation_id) do nothing
    returning donation_id, amount
  ), upd as (
    update donations d
    set metadata = d.metadata || jsonb_build_object(
      'is_conduit_memo', 'true',
      'memo_flag_reason', 'FEC memo-coded line (memo code X) for a conduit''s lump payment. The FEC leaves memo lines out of the filer''s totals. The money is carried by the donors'' own lines and the filer''s unitemized total.',
      'memo_flag_migration', p_tag)
    from logged l
    where d.id = l.donation_id
    returning l.amount
  )
  select count(*), coalesce(sum(amount), 0) into n, v_total from upd;
  return jsonb_build_object('rows_flagged', n, 'amount', v_total);
end;
$fn$;
revoke execute on function public.qpq_flag_conduit_placeholder_memo_lines(text) from public, anon, authenticated;
