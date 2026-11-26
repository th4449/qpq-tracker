-- 356: read each memo line's parent from the filing, and set aside a firm's
-- line only where the filing ties its partners' lines to it. Written
-- 2026-11-26, after the preview run of migration 355.
--
-- What the preview of 355 showed. The rules that matched a firm's line to
-- attribution lines by day and amount alone were wrong twice in 179:
--   * Molly Beth Birkenes's own $123,900 gift to the Republican National
--     Committee was picked as a "firm line" because two unrelated
--     attribution lines that day (partners of Post Oak Motor Cars LLC) add
--     up to $123,900.
--   * The Morongo Band of Mission Indians' $50,000 to the Milwaukee host
--     committee was picked because a memo line for the LLC it gave through
--     carries the same amount.
-- They were also right for a reason the stored rows could not show. The
-- Republican National Committee's report for 2023-02-16 (FEC file 1694467)
-- has six lines for the Leone-Perkins Family Trust, $500,000, and six
-- partner lines, $500,000, each partner line carrying a back reference to
-- its own trust line. The tracker holds three of the trust lines and all six
-- partner lines, with no back reference stored, because the early loader did
-- not keep that field.
--
-- So this migration:
--   1. adds a staging table for the back references of memo lines that have
--      none stored. scripts/cleanup/backfill-memo-back-references.js fills
--      it from the FEC API, by the FEC's own line id (sub_id);
--   2. adds a function that copies the staged back references onto the rows
--      (it adds a field; it changes no amount and no flag);
--   3. replaces qpq_sort_memo_lines. The day-and-amount rules are gone. A
--      firm's line is "attribution_parent" only when memo lines on the same
--      recipient and day point at it (back reference, or the firm's
--      transaction id with a numeric suffix) and add up to it within 0.1%,
--      and the firm is not a registered committee. A memo line whose back
--      reference names a stored transfer from a joint fundraising committee
--      is a "jfc_memo_repeat" whatever its receipt type.
--
-- Order of work: stage, run the script, apply the back references, preview
-- (p_apply false), read the candidates, apply (p_apply true), refresh the
-- caches. Nothing is deleted.

create table if not exists public.qpq_memo_backref_stage (
  donation_id uuid primary key,
  sub_id text not null,
  committee_id text,
  cycle text,
  txn text,
  back_reference text,
  back_reference_schedule text,
  found boolean,
  checked_at timestamptz
);
alter table public.qpq_memo_backref_stage enable row level security;

create or replace function public.qpq_stage_memo_lines_without_back_reference()
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare n integer;
begin
  insert into qpq_memo_backref_stage (donation_id, sub_id, committee_id, cycle, txn)
  select d.id, d.metadata->>'fec_sub_id',
         coalesce(nullif(d.metadata->>'fec_committee_id', ''), re.external_ids->>'fec_committee_id'),
         d.cycle::text, d.metadata->>'fec_transaction_id'
  from donations d
  join entities re on re.id = d.recipient_id
  where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
    and d.metadata->>'fec_memo_code' = 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both')
    and coalesce(d.metadata->>'fec_back_reference_transaction_id', '') = ''
    and coalesce(d.metadata->>'fec_sub_id', '') <> ''
  on conflict (donation_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

create or replace function public.qpq_apply_memo_back_references(p_tag text)
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare n integer;
begin
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'fec_back_reference_transaction_id', s.back_reference,
    'back_reference_source', 'Read from the FEC API by line id (sub_id), migration ' || p_tag)
  from qpq_memo_backref_stage s
  where s.donation_id = d.id
    and coalesce(s.back_reference, '') <> ''
    and coalesce(d.metadata->>'fec_back_reference_transaction_id', '') = '';
  get diagnostics n = row_count;
  return n;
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
  where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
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

revoke execute on function public.qpq_stage_memo_lines_without_back_reference() from public, anon, authenticated;
revoke execute on function public.qpq_apply_memo_back_references(text) from public, anon, authenticated;
revoke execute on function public.qpq_sort_memo_lines(text, boolean) from public, anon, authenticated;
