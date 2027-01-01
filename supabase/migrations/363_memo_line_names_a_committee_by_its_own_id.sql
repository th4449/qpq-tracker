-- Migration 363: a memo line names a committee when the filing says so. 2026-11-27.
--
-- qpq_apply_line_details (migration 361) set aside a memo line as a
-- committee's or a conduit's only when the record it is stored under is a
-- registered committee. Early loaders had stored some committees' lines under
-- a person's name (a conduit's lump line for $62,731 under a person, earmark
-- notes from AIPAC and the League of Conservation Voters under person
-- records). The filed line itself carries the contributor's committee id and
-- a committee entity type, so the function now reads that too.
--
-- The reason written on an early row whose line is already stored under its
-- FEC line id is reworded. Of 1,360 such rows, the stored twin of 86 is
-- counted (the gift stays counted once) and the twin of 1,274 is itself set
-- aside as a conduit's memo line or as a receipt that is not a gift, so the
-- early row was the only copy still counted.
--
-- Nothing else in the function changes.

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
         -- The line names a registered committee: the record it is stored
         -- under is one, or the filing's own line carries a committee id for
         -- a contributor of a committee type (an early loader had stored some
         -- of these under a person's name).
         (coalesce(de.external_ids->>'fec_committee_id', '') <> '' or coalesce(de.metadata->>'is_conduit', '') = 'true'
          or (s.f_entity_type in ('PAC', 'COM', 'CCM', 'PTY') and coalesce(s.f_contributor_id, '') ~ '^C[0-9]{8}$')) as donor_is_committee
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
    'quarantine_reason', 'Early-load row. The FEC line it was read from is already stored under its FEC line id on another row, so this is the same filed line twice. The row with the line id is the record of that line, and whether the line counts is decided there.',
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

revoke execute on function public.qpq_apply_line_details(text, text) from public, anon, authenticated;
