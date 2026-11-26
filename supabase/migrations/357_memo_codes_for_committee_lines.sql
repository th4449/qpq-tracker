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
