-- Migration 362: wider wording for receipts that are not gifts, and early-load
-- memo lines read by the memo sorter. 2026-11-27.
--
-- 1. qpq_non_gift_line (migration 361; the loaders' nonContributionLine rule).
--    "Other receipts" lines (Form 3X line 17, Form 3 line 15, Form 3P line 21)
--    are judged by their text, because hybrid PACs file real gifts to their
--    non-contribution accounts there. The wording list missed several texts
--    that say plainly the line is not a gift. Found while reading the early
--    rows' filed lines, and then on rows of the current loader:
--      LIST SALE / LIST SALE INCOME          20 rows  $2,805,607  (Form 3 line 15)
--      GAIN ON INVESTMENT                    15 rows    $920,972
--      INSURANCE CLAIM                        5 rows    $337,268
--      CHANGE IN MARKET VALUE                 5 rows    $271,341
--      LIST RENTAL / LIST RENTAL INCOME       9 rows    $385,366
--    and, on early rows, INVESTMENT ACCOUNT GAIN and UNREALIZED INVESTMENT
--    GAIN (Janney Montgomery Scott LLC) and LIST RENTAL (Names in the News).
--    The list gains: LIST SALE, LIST RENTAL, RENTAL INCOME, GAIN ON
--    INVESTMENT, INVESTMENT ACCOUNT GAIN, INVESTMENT GAIN, UNREALIZED, CHANGE
--    IN MARKET VALUE, INSURANCE CLAIM. scripts/ingest/_lib.js carries the
--    same list.
--    Left alone because the text does not settle it: lines with no text,
--    PAYROLL TRANSFER, GRANT, sales AT FAIR MARKET VALUE, filing fees.
--
-- 2. qpq_set_aside_other_receipts_not_gifts(p_tag): the counted rows on those
--    three lines that the rule now reads as not a gift. Flagged, not removed
--    (quarantined, non_contribution_reason), and logged in
--    qpq_repeated_rows_log with kind not_a_gift.
--
-- 3. qpq_sort_memo_lines (migration 356) read only the two current receipt
--    loaders' rows. Early-load rows now carry the memo code, the back
--    reference and the page image once qpq_apply_line_details has run
--    (migration 361), so the sorter reads them too.
--    One rule is added (4b): a memo line whose back reference names the same
--    donor's own non-memo line in the same filing, for at least the memo's
--    amount, restates part of that line and is set aside (kind
--    same_donor_back_reference). Of 860 early memo lines naming a person with
--    a back reference read by 00:30 UTC, 15 pointed at the same donor's own
--    stored line (11 for more than the memo, 4 for the same amount).
--
-- Run (each as a one-off pg_cron job, statement_timeout 0):
--   select public.qpq_set_aside_other_receipts_not_gifts('362');
--   select public.qpq_sort_memo_lines('362', true);   -- after the 361 apply steps

create or replace function public.qpq_non_gift_line(p_form text, p_line text, p_text text)
returns text
language sql
immutable
as $fn$
  select case
    when k in ('F3X-13', 'F3X-14', 'F3X-15', 'F3X-16', 'F3-13A', 'F3-13B', 'F3-14',
               'F3P-19A', 'F3P-19B', 'F3P-20A', 'F3P-20B', 'F3P-20C') then 'non_contribution_line'
    when k in ('F3X-17', 'F3-15', 'F3P-21')
         and coalesce(p_text, '') ~* '\m(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS|LIST SALE|LIST RENTAL|RENTAL INCOME|GAIN ON INVESTMENT|INVESTMENT ACCOUNT GAIN|INVESTMENT GAIN|UNREALIZED|CHANGE IN MARKET VALUE|INSURANCE CLAIM)'
         and coalesce(p_text, '') !~* 'JOINT FUNDRAISING|TRANSFER IN' then 'other_receipt_not_gift'
    else null end
  from (select regexp_replace(upper(coalesce(nullif(p_form, ''), 'F3X')), '[NA]$', '') || '-' || upper(coalesce(p_line, '')) as k) x;
$fn$;

create or replace function public.qpq_set_aside_other_receipts_not_gifts(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n integer := 0;
  v_amount numeric := 0;
begin
  create temp table t362 on commit drop as
  select d.id, d.amount, d.donor_id, d.recipient_id,
         d.metadata->>'fec_filing_form' as form, d.metadata->>'fec_line_number' as line
  from donations d
  where d.metadata->>'fec_line_number' in ('15', '17', '21')
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'))
    and qpq_non_gift_line(d.metadata->>'fec_filing_form', d.metadata->>'fec_line_number',
          coalesce(d.metadata->>'fec_receipt_type', '') || ' ' || coalesce(d.metadata->>'fec_memo_text', '')) = 'other_receipt_not_gift';

  insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
  select id, 'not_a_gift', amount, donor_id, recipient_id, p_tag from t362
  on conflict (donation_id) do nothing;

  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Not a gift. The filing lists it under other receipts and the text names interest, dividends, a refund, a sale or rental of a list, an investment gain, an insurance claim or the like (form ' || coalesce(t.form, '') || ', line ' || coalesce(t.line, '') || '). The loaders do not load these lines.',
    'non_contribution_reason', 'other_receipt_not_gift',
    'quarantine_migration', p_tag)
  from t362 t
  where d.id = t.id;
  get diagnostics n = row_count;
  select coalesce(sum(amount), 0) into v_amount from t362;

  return jsonb_build_object('rows', n, 'amount', v_amount);
end;
$fn$;

create or replace function public.qpq_sort_memo_lines(p_tag text, p_apply boolean default false)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_flagged integer := 0;
  v_now timestamptz := clock_timestamp();
  jfc_re constant text := '^\d{2}[JF]$';
  jfc_label_re constant text := 'FILER''?S\s*%\s*OF\s+CONTRIBUTION\s+GIVEN\s+TO\s+JOIN|MEMO RECEIPT FROM .* JF ';
begin
  perform set_config('enable_nestloop', 'off', true);

  -- Every memo-coded line still counted, with the text the loader rules read.
  create temp table t355_m on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.cycle,
         coalesce(d.metadata->>'fec_entity_type', '') as ent,
         coalesce(d.metadata->>'fec_receipt_type', '') || ' ' || coalesce(d.metadata->>'fec_memo_text', '') as txt,
         coalesce(d.metadata->>'fec_receipt_type_code', d.metadata->>'fec_transaction_type', d.metadata->>'fec_receipt_type', '') as code,
         coalesce(d.metadata->>'fec_occupation', '') as occupation,
         d.metadata->>'fec_transaction_id' as txn,
         -- The day the page was filed: the first eight digits of the image number.
         left(d.metadata->>'fec_image_number', 8) as img8,
         -- The id of the line this memo hangs from: its back reference, or its
         -- own id without a numeric suffix (SA11AI.4405.0 hangs from SA11AI.4405).
         coalesce(nullif(d.metadata->>'fec_back_reference_transaction_id', ''),
                  case when d.metadata->>'fec_transaction_id' ~ '\.[0-9]+$'
                       then regexp_replace(d.metadata->>'fec_transaction_id', '\.[0-9]+$', '') end) as ptxn,
         nullif(d.metadata->>'fec_back_reference_transaction_id', '') as backref
  from donations d
  where (d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
         -- Early-load rows whose filed line was read back from the FEC
         -- (migration 361) carry the same fields and are judged the same way.
         or d.metadata ? 'line_detail_source')
    and d.metadata->>'fec_memo_code' = 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both');

  -- Non-memo counted lines on the same recipients: the possible parents.
  create temp table t355_p on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.cycle,
         coalesce(d.metadata->>'fec_receipt_type', '') || ' ' || coalesce(d.metadata->>'fec_memo_text', '') as txt,
         d.metadata->>'fec_transaction_id' as txn,
         left(d.metadata->>'fec_image_number', 8) as img8,
         coalesce(d.metadata->>'fec_entity_type', '') as ent
  from donations d
  where d.recipient_id in (select distinct recipient_id from t355_m)
    and coalesce(d.metadata->>'fec_memo_code', '') <> 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both');

  create temp table t355_out (donation_id uuid primary key, kind text, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid) on commit drop;

  -- 1. Restatements.
  insert into t355_out
  select id, 'restatement', null, amount, donor_id, recipient_id from t355_m
  where txt ~* '\mPREVIOUSLY (DISCLOSED|REPORTED)\M|\mDISCLOSED\w*\s+ON\s+LINE\M|\mALREADY (REPORTED|DISCLOSED)\M|\mREDESIGNAT(ION|ED)\M|\mREATTRIBUT(ION|ED)\M'
  on conflict do nothing;

  -- 2. Conduit earmark notes.
  insert into t355_out
  select id, 'conduit_note', null, amount, donor_id, recipient_id from t355_m
  where txt ~* '\mEARMARKED\s+THROUGH\s+THIS\s+ORGANIZATION\M' or occupation ~* '^\s*CONDUIT\s+TOTAL\M'
  on conflict do nothing;

  -- 3. Joint fundraising memos that repeat stored money (256 rules A and B).
  create temp table t355_j on commit drop as
  select id from entities where metadata->>'fec_committee_designation' = 'J';

  -- A: the back reference names a stored line, in the same cycle and filed
  -- the same day (transaction ids can repeat from one report to the next),
  -- that is a transfer from a joint fundraising committee (whatever the memo's receipt
  -- type: a memo line under such a transfer is that transfer's attribution),
  -- or, for a memo with a joint fundraising receipt type, a line from any
  -- registered committee.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join t355_p p on p.recipient_id = m.recipient_id and p.txn = m.backref and p.cycle is not distinct from m.cycle
                and p.img8 is not distinct from m.img8
  join entities pe on pe.id = p.donor_id
  left join t355_j j on j.id = p.donor_id
  where m.backref is not null
    and (j.id is not null
         or ((m.code ~* jfc_re or m.txt ~* jfc_label_re) and coalesce(pe.external_ids->>'fec_committee_id', '') <> ''))
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
  order by m.id, p.id
  on conflict do nothing;

  -- B: only for a joint fundraising memo with NO back reference on the
  -- filing (so its transfer cannot be named): the donor has a stored gift to
  -- a joint fundraising committee, and that committee's transfer to this
  -- recipient is stored, in the same cycle. A memo that has a back reference
  -- is judged by rule A alone; when its transfer is not stored, the memo is
  -- the only record of the money here and it stays.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', tr.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join donations g on g.donor_id = m.donor_id and g.cycle = m.cycle
  join t355_j j on j.id = g.recipient_id
  join t355_p tr on tr.donor_id = g.recipient_id and tr.recipient_id = m.recipient_id and tr.cycle = m.cycle
  where (m.code ~* jfc_re or m.txt ~* jfc_label_re)
    and m.backref is null
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
    and coalesce(g.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(g.metadata, 'both')
  order by m.id, tr.id
  on conflict do nothing;

  -- 4. An attribution memo beside the same donor's own non-memo line for the
  -- same amount on the same day (a trust's line and its attribution to the
  -- same person).
  insert into t355_out
  select distinct on (m.id) m.id, 'same_donor_repeat', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join t355_p p on p.recipient_id = m.recipient_id and p.donor_id = m.donor_id and p.date = m.date and p.amount = m.amount
  where m.txt ~* 'ATTRIBUTION'
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
  order by m.id, p.id
  on conflict do nothing;

  -- 4b. A memo line whose back reference names the same donor's own non-memo
  -- line in the same filing, for at least the memo's amount: the memo
  -- restates part of that line (a redesignation or a split between
  -- elections), and the money is in the line it points at.
  insert into t355_out
  select distinct on (m.id) m.id, 'same_donor_back_reference', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join t355_p p on p.recipient_id = m.recipient_id and p.txn = m.backref and p.donor_id = m.donor_id
               and p.cycle is not distinct from m.cycle and p.img8 is not distinct from m.img8
  where m.backref is not null and m.amount > 0 and p.amount >= m.amount
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
  order by m.id, p.id
  on conflict do nothing;

  -- 5. A firm's own line counted beside its partners' attribution lines.
  -- Only where the filing ties them: memo lines on the same recipient and
  -- day, filed the same day, point at the firm's line and add up to it.
  -- Neither the firm nor a partner is a registered committee (a committee's
  -- line with memo lines under it is a transfer, and rule 3 deals with
  -- those; a memo line that names a committee is a conduit's or a transfer's
  -- and migration 353 deals with those).
  insert into t355_out
  select p.id, 'attribution_parent', null, p.amount, p.donor_id, p.recipient_id
  from t355_p p
  join t355_m c on c.recipient_id = p.recipient_id and c.ptxn = p.txn and c.date = p.date
               and c.img8 is not distinct from p.img8
  join entities pe on pe.id = p.donor_id
  join entities ce on ce.id = c.donor_id
  where p.txn is not null and length(p.txn) >= 4
    and p.ent not in ('PAC', 'COM', 'CCM', 'PTY')
    and coalesce(pe.external_ids->>'fec_committee_id', '') = ''
    and coalesce(ce.external_ids->>'fec_committee_id', '') = ''
    and not (c.code ~* jfc_re or c.txt ~* jfc_label_re)
    and not exists (select 1 from t355_out o where o.donation_id = c.id)
    and not exists (select 1 from t355_out o where o.donation_id = p.id)
  group by p.id, p.amount, p.donor_id, p.recipient_id
  having sum(c.amount) between p.amount * 0.999 and p.amount * 1.001
  on conflict do nothing;

  insert into qpq_memo_sort_candidates (run_at, tag, applied, donation_id, kind, duplicate_of, amount, donor_id, recipient_id)
  select v_now, p_tag, p_apply, donation_id, kind, duplicate_of, amount, donor_id, recipient_id from t355_out;

  if p_apply then
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select donation_id, kind, duplicate_of, amount, donor_id, recipient_id, p_tag from t355_out
    on conflict (donation_id) do nothing;

    update donations d
    set metadata = d.metadata || case o.kind
      when 'conduit_note' then jsonb_build_object(
        'is_conduit_memo', 'true',
        'memo_flag_reason', 'A conduit''s earmark note beside a gift it passed on. Not a second gift.',
        'memo_flag_migration', p_tag)
      when 'attribution_parent' then jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'The firm''s own line. The filing attributes it to partners on memo lines that point back at this line; those lines are stored and counted, so the firm''s line would count the same money again (loader rule partnership_parent).',
        'quarantine_migration', p_tag)
      when 'restatement' then jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Memo line restating a contribution itemized elsewhere in the filing: a redesignation, a reattribution, or money previously disclosed (loader rule restatement). The FEC leaves it out of the totals.',
        'quarantine_migration', p_tag)
      when 'jfc_memo_repeat' then jsonb_strip_nulls(jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Joint fundraising memo line. The transfer it describes is stored, so the memo counts the same money again (the rule of migration 256).',
        'duplicate_of', o.duplicate_of,
        'quarantine_migration', p_tag))
      when 'same_donor_back_reference' then jsonb_strip_nulls(jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Memo line whose back reference names the same donor''s own non-memo line in the same filing. The money is in that line; this memo restates part of it.',
        'duplicate_of', o.duplicate_of,
        'quarantine_migration', p_tag))
      else jsonb_strip_nulls(jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Attribution memo repeating the same donor''s own non-memo line to the same recipient for the same amount on the same day.',
        'duplicate_of', o.duplicate_of,
        'quarantine_migration', p_tag))
      end
    from t355_out o
    where d.id = o.donation_id;
    get diagnostics n_flagged = row_count;
  end if;

  return jsonb_build_object(
    'applied', p_apply,
    'rows_flagged', n_flagged,
    'by_kind', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
                from (select kind, count(*) as n, sum(amount) as total from t355_out group by kind) t));
end;
$fn$;

revoke execute on function public.qpq_set_aside_other_receipts_not_gifts(text) from public, anon, authenticated;
revoke execute on function public.qpq_sort_memo_lines(text, boolean) from public, anon, authenticated;
