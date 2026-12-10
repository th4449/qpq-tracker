-- 361: read the filed line behind two groups of rows, and act on what it says.
-- Written 2026-11-26 on the user's go-ahead ("Should I point the name-matched
-- transfers at the right committees?" yes. "Should I set aside lines on
-- members' records that are interest and dividends, not gifts?" yes).
--
-- Group 1, purpose 'contributor'. Rows flagged unverified_name_match
-- (migration 144) whose filing line names a committee (entity types COM, CCM,
-- PTY) but whose donor record is a person. An early loader matched the
-- committee's name to the person: transfers from Ted Cruz Victory Fund
-- (C00849778) to Ted Cruz for Senate sit under Ted Cruz. The filing line
-- carries the contributor's own committee id. The row is pointed at that
-- committee's record and the flag is cleared, because the giver is now
-- established from the filing.
--
-- Group 2, purpose 'legacy_line'. Rows from the earliest loads (source
-- fec_legacy_docquery, or no source and an FEC transaction id). They carry
-- the filing committee, the transaction id and the page image number, but no
-- line number, memo code or FEC line id, so nothing could tell a gift from
-- bank interest. Schiff for Senate's interest from Amalgamated Bank and
-- dividend income from Fidelity (FEC line 15, other receipts) are stored as
-- donations to Adam Schiff. With the line read from the FEC:
--   * a row whose FEC line id is already stored on another row is the same
--     filed line twice, and is set aside;
--   * a row on a line the loaders do not load as a gift (loans, offsets,
--     refunds, and other receipts whose text names interest, dividends and
--     the like: nonContributionLine in scripts/ingest/_lib.js) is set aside;
--   * a memo line gets its memo code, so the memo rules of 353 and 356 apply.
--
-- scripts/cleanup/read-fec-line-details.js reads the lines from the FEC API
-- by filing committee and page image number and fills the staging table. It
-- changes no donation row. The apply functions below do. Nothing is deleted.
-- Order of work: qpq_stage_line_details(), the script for each purpose, the
-- script with --resolve-targets, qpq_apply_contributor_repoint(tag),
-- qpq_apply_line_details('contributor', tag),
-- qpq_apply_line_details('legacy_line', tag), then the cache refresh.

create table if not exists public.qpq_line_detail_stage (
  donation_id uuid not null,
  purpose text not null,
  committee_id text,
  image_number text,
  sub_id text,
  txn text,
  amount numeric,
  cycle text,
  found boolean,
  checked_at timestamptz,
  f_sub_id text,
  f_line_number text,
  f_filing_form text,
  f_receipt_type text,
  f_receipt_type_full text,
  f_memo_code text,
  f_memo_text text,
  f_entity_type text,
  f_contributor_id text,
  f_contributor_name text,
  f_back_reference text,
  target_entity_id uuid,
  primary key (donation_id, purpose)
);
alter table public.qpq_line_detail_stage enable row level security;
create index if not exists qpq_line_detail_stage_todo
  on public.qpq_line_detail_stage (purpose, donation_id) where checked_at is null;

create or replace function public.qpq_stage_line_details()
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n1 integer := 0;
  n2 integer := 0;
begin
  insert into qpq_line_detail_stage (donation_id, purpose, committee_id, image_number, sub_id, txn, amount, cycle)
  select d.id, 'contributor',
         coalesce(nullif(d.metadata->>'fec_committee_id', ''), re.external_ids->>'fec_committee_id'),
         d.metadata->>'fec_image_number', d.metadata->>'fec_sub_id', d.metadata->>'fec_transaction_id', d.amount, d.cycle::text
  from donations d
  join entities de on de.id = d.donor_id and de.type = 'person'
  join entities re on re.id = d.recipient_id
  where d.metadata->>'unverified_name_match' = 'true'
    and d.metadata->>'fec_entity_type' in ('COM', 'CCM', 'PTY')
    and qpq_donation_countable(d.metadata, 'received')
    and coalesce(d.metadata->>'fec_sub_id', '') <> ''
    and coalesce(d.metadata->>'fec_image_number', '') <> ''
  on conflict (donation_id, purpose) do nothing;
  get diagnostics n1 = row_count;

  insert into qpq_line_detail_stage (donation_id, purpose, committee_id, image_number, sub_id, txn, amount, cycle)
  select d.id, 'legacy_line', d.metadata->>'fec_committee_id',
         substring(d.source_url from 'fecimg/\?([0-9]{11,})'), null, d.metadata->>'fec_transaction_id', d.amount, d.cycle::text
  from donations d
  where (d.metadata->>'source' = 'fec_legacy_docquery'
         or (d.metadata->>'source' is null and d.metadata->>'fec_transaction_id' is not null))
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'))
    and coalesce(d.metadata->>'fec_committee_id', '') <> ''
    and d.source_url ~ 'fecimg/\?[0-9]{11,}'
  on conflict (donation_id, purpose) do nothing;
  get diagnostics n2 = row_count;

  return jsonb_build_object('contributor', n1, 'legacy_line', n2);
end;
$fn$;

-- The loaders' rule for a Schedule A line that is not a gift
-- (nonContributionLine in scripts/ingest/_lib.js).
create or replace function public.qpq_non_gift_line(p_form text, p_line text, p_text text)
returns text
language sql
immutable
as $fn$
  select case
    when k in ('F3X-13', 'F3X-14', 'F3X-15', 'F3X-16', 'F3-13A', 'F3-13B', 'F3-14',
               'F3P-19A', 'F3P-19B', 'F3P-20A', 'F3P-20B', 'F3P-20C') then 'non_contribution_line'
    when k in ('F3X-17', 'F3-15', 'F3P-21')
         and coalesce(p_text, '') ~* '\m(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS)'
         and coalesce(p_text, '') !~* 'JOINT FUNDRAISING|TRANSFER IN' then 'other_receipt_not_gift'
    else null end
  from (select regexp_replace(upper(coalesce(nullif(p_form, ''), 'F3X')), '[NA]$', '') || '-' || upper(coalesce(p_line, '')) as k) x;
$fn$;

-- What the filed line says, applied to the staged rows of one purpose.
-- For the name-matched rows this runs after qpq_apply_contributor_repoint,
-- so a memo line is judged against the committee the filing names.
create or replace function public.qpq_apply_line_details(p_purpose text, p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_same integer := 0;
  n_notgift integer := 0;
  n_memo integer := 0;
  n_cmemo integer := 0;
  n_detail integer := 0;
begin
  create temp table t361 on commit drop as
  select s.donation_id, s.f_sub_id, s.f_line_number, s.f_filing_form, s.f_receipt_type, s.f_receipt_type_full,
         s.f_memo_code, s.f_memo_text, s.f_entity_type, s.f_back_reference, s.image_number,
         d.amount, d.donor_id, d.recipient_id,
         qpq_non_gift_line(s.f_filing_form, s.f_line_number, coalesce(s.f_receipt_type_full, '') || ' ' || coalesce(s.f_memo_text, '')) as non_gift,
         -- An early row has no FEC line id of its own: another row holding
         -- the id it was read from is the same filed line.
         case when p_purpose = 'legacy_line'
              then (select x.id from donations x where x.metadata->>'fec_sub_id' = s.f_sub_id and x.id <> s.donation_id limit 1) end as twin_id,
         (coalesce(de.external_ids->>'fec_committee_id', '') <> '' or de.metadata->>'is_conduit' = 'true') as donor_is_committee
  from qpq_line_detail_stage s
  join donations d on d.id = s.donation_id
  join entities de on de.id = d.donor_id
  where s.purpose = p_purpose and s.found
    and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'));

  -- What the filing says about the line, kept on the row. The FEC line id is
  -- stored under its own key: fec_sub_id is unique and may be on the twin.
  update donations d
  set metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
    'fec_line_number', t.f_line_number,
    'fec_filing_form', t.f_filing_form,
    'fec_receipt_type_code', t.f_receipt_type,
    'fec_receipt_type', t.f_receipt_type_full,
    'fec_memo_text', t.f_memo_text,
    'fec_entity_type', t.f_entity_type,
    'fec_image_number', t.image_number,
    'fec_back_reference_transaction_id', t.f_back_reference,
    'fec_line_id_read', t.f_sub_id,
    'line_detail_source', 'Read from the FEC API by filing committee and page image, migration ' || p_tag))
  from t361 t
  where d.id = t.donation_id;
  get diagnostics n_detail = row_count;

  -- The same filed line is already stored under its FEC line id.
  insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
  select donation_id, 'early_row_same_line_id', twin_id, amount, donor_id, recipient_id, p_tag from t361 where twin_id is not null
  on conflict (donation_id) do nothing;
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Early-load row. The FEC line it was read from is already stored under its FEC line id on another row, so this is the same filed line twice. The row with the line id is kept.',
    'duplicate_of', t.twin_id,
    'quarantine_migration', p_tag)
  from t361 t
  where d.id = t.donation_id and t.twin_id is not null;
  get diagnostics n_same = row_count;

  -- Not a gift: a loan, an offset, a refund, interest, dividends.
  insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
  select donation_id, 'not_a_gift', amount, donor_id, recipient_id, p_tag from t361 where twin_id is null and non_gift is not null
  on conflict (donation_id) do nothing;
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', case t.non_gift
      when 'non_contribution_line' then 'Not a gift. The filing lists it on a line for loans, loan repayments, offsets to operating expenditures or refunds (form ' || coalesce(t.f_filing_form, '') || ', line ' || coalesce(t.f_line_number, '') || '). The loaders do not load these lines.'
      else 'Not a gift. The filing lists it under other receipts and the text names interest, dividends, a refund or the like (form ' || coalesce(t.f_filing_form, '') || ', line ' || coalesce(t.f_line_number, '') || '). The loaders do not load these lines.' end,
    'non_contribution_reason', t.non_gift,
    'quarantine_migration', p_tag)
  from t361 t
  where d.id = t.donation_id and t.twin_id is null and t.non_gift is not null;
  get diagnostics n_notgift = row_count;

  -- A memo line: the memo code goes on the row so the memo rules apply.
  update donations d
  set metadata = d.metadata || jsonb_build_object('fec_memo_code', 'X')
  from t361 t
  where d.id = t.donation_id and t.twin_id is null and t.non_gift is null and t.f_memo_code = 'X'
    and coalesce(d.metadata->>'fec_memo_code', '') <> 'X';
  get diagnostics n_memo = row_count;

  -- A memo line that names a registered committee or a conduit: the rule of
  -- migration 353 (rule A). That function reads only the two current receipt
  -- loaders' rows, so the rule is applied here to the staged rows.
  with hit as (
    select t.donation_id, t.amount, t.donor_id, t.recipient_id
    from t361 t
    join donations d on d.id = t.donation_id
    where t.twin_id is null and t.non_gift is null and t.f_memo_code = 'X' and t.donor_is_committee
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select donation_id, 'memo_line_naming_a_committee', amount, donor_id, recipient_id, p_tag from hit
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
  get diagnostics n_cmemo = row_count;

  return jsonb_build_object('rows_with_line_details', n_detail, 'same_line_id', n_same, 'not_a_gift', n_notgift,
                            'memo_code_set', n_memo, 'memo_naming_a_committee', n_cmemo);
end;
$fn$;

create or replace function public.qpq_apply_legacy_line_details(p_tag text)
returns jsonb
language sql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
  select public.qpq_apply_line_details('legacy_line', p_tag);
$fn$;

create or replace function public.qpq_apply_contributor_repoint(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_same integer := 0;
  n_moved integer := 0;
  n_copy integer := 0;
begin
  create temp table t361r on commit drop as
  select s.donation_id, s.target_entity_id, s.f_contributor_id, s.f_contributor_name,
         d.amount, d.date, d.donor_id as old_donor, d.recipient_id, d.metadata->>'fec_transaction_id' as txn,
         (select x.id from donations x
           where x.donor_id = s.target_entity_id and x.recipient_id = d.recipient_id and x.amount = d.amount
             and x.date is not distinct from d.date and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id'
             and x.id <> d.id limit 1) as same_line_id
  from qpq_line_detail_stage s
  join donations d on d.id = s.donation_id
  where s.purpose = 'contributor' and s.found and s.target_entity_id is not null
    and s.f_contributor_id ~ '^C[0-9]{8}$'
    and d.metadata->>'unverified_name_match' = 'true'
    and d.donor_id <> s.target_entity_id
    and d.recipient_id <> s.target_entity_id;

  -- The same filed line is already on the committee's record: it cannot be
  -- stored twice there, so this copy is set aside where it is.
  insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
  select donation_id, 'name_matched_row_same_line', same_line_id, amount, old_donor, recipient_id, p_tag from t361r where same_line_id is not null
  on conflict (donation_id) do nothing;
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Name-matched copy of a line already stored on the record of the committee the filing names (' || t.f_contributor_id || ').',
    'duplicate_of', t.same_line_id,
    'quarantine_migration', p_tag)
  from t361r t
  where d.id = t.donation_id and t.same_line_id is not null;
  get diagnostics n_same = row_count;

  -- Point the row at the committee the filing names, and clear the flag.
  update donations d
  set donor_id = t.target_entity_id,
      type = case when d.type = 'individual' then (case when d.metadata->>'fec_entity_type' = 'PTY' then 'party' else 'pac' end) else d.type end,
      metadata = (d.metadata - 'unverified_name_match') || jsonb_build_object(
        'fec_contributor_id', t.f_contributor_id,
        'fec_contributor_name', t.f_contributor_name,
        'donor_repointed_from', t.old_donor,
        'donor_repointed_on', current_date,
        'donor_repoint_reason', 'The filing line names committee ' || t.f_contributor_id || ' as the contributor. An early loader had matched its name to a person. Migration ' || p_tag || '.',
        'name_match_resolved', p_tag)
  from t361r t
  where d.id = t.donation_id and t.same_line_id is null;
  get diagnostics n_moved = row_count;

  -- One payment, two filers: the payer's own Schedule B line is stored on
  -- the same two records. The recipient-side copy is set aside.
  with pairs as (
    select t.donation_id as copy_id, p.id as payer_id, abs(p.date - t.date) as gap
    from t361r t
    join donations p
      on p.donor_id = t.target_entity_id and p.recipient_id = t.recipient_id and p.amount = t.amount
     and p.date between t.date - 14 and t.date + 14
     and p.metadata->>'source' = 'fec_pac_outflows'
     and qpq_donation_countable(p.metadata)
    where t.same_line_id is null and t.date is not null
  ), nearest as (
    select distinct on (payer_id) payer_id, copy_id from pairs order by payer_id, gap, copy_id
  ), pick as (
    select copy_id, min(payer_id::text) as payer_id from nearest group by copy_id
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select t.donation_id, 'copy_of_a_payer_line', pick.payer_id::uuid, t.amount, t.target_entity_id, t.recipient_id, p_tag
    from pick join t361r t on t.donation_id = pick.copy_id
    on conflict (donation_id) do nothing
    returning donation_id, duplicate_of
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records (cross-filer rule, payer line kept)',
    'quarantine_migration', p_tag,
    'duplicate_of', l.duplicate_of)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_copy = row_count;

  return jsonb_build_object('rows_repointed', n_moved, 'same_line_set_aside', n_same, 'payer_copies_set_aside', n_copy);
end;
$fn$;

revoke execute on function public.qpq_stage_line_details() from public, anon, authenticated;
revoke execute on function public.qpq_apply_legacy_line_details(text) from public, anon, authenticated;
revoke execute on function public.qpq_apply_line_details(text, text) from public, anon, authenticated;
revoke execute on function public.qpq_apply_contributor_repoint(text) from public, anon, authenticated;
