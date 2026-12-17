-- 355: the memo lines that name a person (or a firm), sorted. Written
-- 2026-11-26 on the user's go-ahead ("Should I sort the memo lines that name
-- a person next?" "yes").
--
-- After migration 353 about 9,500 memo-coded lines (memo code X) were still
-- counted, $227M over all cycles. Migration 256 had already archived the
-- joint fundraising memos whose transfer was stored and kept the rest as the
-- only record of the money. This migration applies the loaders' own rules
-- (scripts/ingest/_lib.js, nonContributionReason) to the stored rows, and two
-- rules for a firm's line stored beside its partners' lines. Sorted by what
-- the stored fields show:
--
--   restatement            memo line whose text says it restates money
--                          itemized elsewhere: redesignation, reattribution,
--                          previously disclosed or reported. Loader rule
--                          "restatement". The memo is set aside.
--   conduit_note           a conduit's earmark note. Loader rule
--                          "conduit_earmark_memo". Flagged is_conduit_memo.
--   jfc_memo_repeat        a joint fundraising memo (receipt type ending J or
--                          F, or the FEC's label for one) that repeats stored
--                          money: its back reference names a stored transfer
--                          from a joint fundraising committee (256 rule A),
--                          or the donor has a stored gift that cycle to a
--                          joint fundraising committee with a stored transfer
--                          to this recipient (256 rule B). The memo is set
--                          aside. A joint fundraising memo with neither is
--                          kept, as in 256: it is the only record.
--   same_donor_repeat      the same donor has a non-memo line to the same
--                          recipient for the same amount on the same day
--                          (a trust's line and its attribution to the same
--                          person). The memo is set aside.
--   attribution_parent     a firm's own line, counted beside the memo lines
--                          that attribute it to its partners. The site keeps
--                          the partners (loader rule "partnership_parent"),
--                          so the FIRM's line is set aside. Found three ways:
--                          the partners' transaction ids are the firm's id
--                          with a suffix, or their back reference is the
--                          firm's id; or the firm's line says "see
--                          attribution below" and same-day attribution lines
--                          cover it; or same-day lines that say "attribution"
--                          add up to exactly one non-memo line.
--
-- Left as they are: attribution memos with no stored parent (the partners
-- behind a firm's gift, such as the Andreessen and Horowitz lines on
-- Fairshake), memo lines with no text, joint fundraising memos with no
-- stored transfer, and in-kind memos that name a vendor.
--
-- The function first lists what it would do in qpq_memo_sort_candidates
-- (p_apply false). Run with p_apply true it also logs each row in
-- qpq_repeated_rows_log and sets the flags. Nothing is deleted.
-- Run:  select public.qpq_sort_memo_lines('355', false);  then, after reading
-- the candidates,  select public.qpq_sort_memo_lines('355', true);  both
-- through pg_cron, then refresh_all_stats_caches().

create table if not exists public.qpq_memo_sort_candidates (
  run_at timestamptz not null,
  tag text not null,
  applied boolean not null,
  donation_id uuid not null,
  kind text not null,
  duplicate_of uuid,
  amount numeric,
  donor_id uuid,
  recipient_id uuid
);
alter table public.qpq_memo_sort_candidates enable row level security;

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
         d.metadata->>'fec_transaction_id' as txn
  from donations d
  where d.recipient_id in (select distinct recipient_id from t355_m)
    and coalesce(d.metadata->>'fec_memo_code', '') <> 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both');

  create temp table t355_out (donation_id uuid primary key, kind text, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid) on commit drop;
  create temp table t355_used (child_id uuid primary key) on commit drop;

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
  create temp table t355_jfc on commit drop as
  select m.* from t355_m m
  where (m.code ~* jfc_re or m.txt ~* jfc_label_re)
    and not exists (select 1 from t355_out o where o.donation_id = m.id);

  create temp table t355_j on commit drop as
  select id from entities where metadata->>'fec_committee_designation' = 'J';

  -- A: the back reference names a stored transfer from a joint fundraising committee.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_jfc m
  join t355_p p on p.recipient_id = m.recipient_id and p.txn = m.backref
  join t355_j j on j.id = p.donor_id
  where m.backref is not null
  order by m.id, p.id
  on conflict do nothing;

  -- B: the donor's gift to a joint fundraising committee is stored, and so is
  -- that committee's transfer to this recipient, in the same cycle.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', tr.id, m.amount, m.donor_id, m.recipient_id
  from t355_jfc m
  join donations g on g.donor_id = m.donor_id and g.cycle = m.cycle
  join t355_j j on j.id = g.recipient_id
  join t355_p tr on tr.donor_id = g.recipient_id and tr.recipient_id = m.recipient_id and tr.cycle = m.cycle
  where coalesce(g.type, '') not in ('independent_expenditure', 'electioneering_communication')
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
  -- The attribution lines: memo lines naming an individual, or saying
  -- "attribution", that no earlier step took.
  create temp table t355_c on commit drop as
  select m.* from t355_m m
  where (m.ent = 'IND' or m.txt ~* 'ATTRIBUTION')
    and not (m.code ~* jfc_re or m.txt ~* jfc_label_re)
    and not exists (select 1 from t355_out o where o.donation_id = m.id);

  -- 5a. The partners' lines hang from the firm's line by transaction id.
  insert into t355_out
  select p.id, 'attribution_parent', null, p.amount, p.donor_id, p.recipient_id
  from t355_p p
  join t355_c c on c.recipient_id = p.recipient_id and c.ptxn = p.txn
  where p.txn is not null and length(p.txn) >= 4
  group by p.id, p.amount, p.donor_id, p.recipient_id
  having sum(c.amount) between p.amount * 0.999 and p.amount * 1.001
  on conflict do nothing;

  insert into t355_used
  select c.id from t355_c c
  join t355_p p on p.recipient_id = c.recipient_id and p.txn = c.ptxn
  join t355_out o on o.donation_id = p.id and o.kind = 'attribution_parent'
  on conflict do nothing;

  -- 5b. Firm lines that say the attribution is below, on a day when the
  -- attribution lines not yet used cover all such firm lines.
  with firm as (
    select p.* from t355_p p
    where p.txt ~* 'SEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW|ATTRIBUTED\s+TO\s+PARTNERS'
      and not exists (select 1 from t355_out o where o.donation_id = p.id)
  ), firm_day as (
    select recipient_id, date, sum(amount) as firm_total from firm group by 1, 2
  ), child_day as (
    select c.recipient_id, c.date, sum(c.amount) as child_total
    from t355_c c
    where not exists (select 1 from t355_used u where u.child_id = c.id)
    group by 1, 2
  )
  insert into t355_out
  select f.id, 'attribution_parent', null, f.amount, f.donor_id, f.recipient_id
  from firm f
  join firm_day fd on fd.recipient_id = f.recipient_id and fd.date = f.date
  join child_day cd on cd.recipient_id = f.recipient_id and cd.date = f.date
  where cd.child_total >= fd.firm_total * 0.999
  on conflict do nothing;

  insert into t355_used
  select c.id from t355_c c
  join t355_p p on p.recipient_id = c.recipient_id and p.date = c.date
  join t355_out o on o.donation_id = p.id and o.kind = 'attribution_parent'
  where p.txt ~* 'SEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW|ATTRIBUTED\s+TO\s+PARTNERS'
  on conflict do nothing;

  -- 5c. Same-day lines that say "attribution", not yet used, add up to
  -- exactly one non-memo line.
  insert into t355_out
  select (array_agg(p.id))[1], 'attribution_parent', null, max(p.amount), (array_agg(p.donor_id))[1], p.recipient_id
  from (
    select c.recipient_id, c.date, sum(c.amount) as total
    from t355_c c
    where c.txt ~* 'ATTRIBUTION'
      and not exists (select 1 from t355_used u where u.child_id = c.id)
    group by c.recipient_id, c.date
  ) a
  join t355_p p on p.recipient_id = a.recipient_id and p.date = a.date
              and p.amount between a.total * 0.999 and a.total * 1.001
  where not exists (select 1 from t355_out o where o.donation_id = p.id)
  group by p.recipient_id, p.date
  having count(*) = 1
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
        'quarantine_reason', 'The firm''s own line. Its partners are named on attribution lines that are stored and counted, so the firm''s line would count the same money again (loader rule partnership_parent).',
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

revoke execute on function public.qpq_sort_memo_lines(text, boolean) from public, anon, authenticated;
