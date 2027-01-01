-- Migration 366: one filed line stored under two donor records. 2026-12-04.
--
-- Reported on the Coinbase page: the relationship table listed the same
-- $68,499,995 to Fairshake twice. Reconciling Coinbase against the FEC showed
-- the four Fairshake gifts are stored once each, but three other Coinbase
-- gifts ($4.0M, to Defend American Jobs and Protect Progress) were stored
-- twice, once under "Coinbase, Inc." and once under "COINBASE INC" or
-- "COINBASE". The rule of migration 353 compares rows of the SAME giver, so
-- two records for one giver escaped it, and the early rows concerned carry no
-- FEC line id (several have no page image, so migration 361 could not read
-- them back).
--
-- A scan of every counted row (migration 365) found 212 filed lines stored
-- under two donor records: same recipient, same FEC transaction id, same
-- amount, same date. They fall into these kinds:
--   - an early copy under a differently written name (COINBASE INC and
--     Coinbase, Inc.; HOROWITZ, BEN and Ben Horowitz);
--   - an ActBlue-earmarked gift stored once under the donor and once under
--     the "ActBlue conduit, unresolved contributors" placeholder (104);
--   - a line whose report was amended, where the two versions write the name
--     differently, or where the later line is a memo restating the first;
--   - a copy under the wrong person, left by early name matching (a gift
--     from Kara Peterson also stored under Scott H. Peters).
-- The same scan found one case of a gift repeated under the SAME donor record
-- in two versions of a report, so that fault is not present.
--
-- What this migration does:
--   1. qpq_apply_line_details now treats rows read by committee, date and
--      amount (purpose early_by_date) like the early rows of 361: the FEC
--      line id goes on the row, a line whose id is already stored is set
--      aside as the same filed line, and the stored transaction id is
--      corrected where the FEC line carries another (one Coinbase row held
--      the id of a memo line restating the gift).
--   2. qpq_resolve_same_line_groups(run_tag, tag, apply) keeps one row of
--      each group and sets the others aside (quarantined, duplicate_of,
--      logged with kind same_line_other_record). The row kept is, in order:
--      a line the FEC currently serves that is not a memo line; a row with
--      an FEC line id; a row whose record name agrees with the contributor
--      name on the filed line; a row not under the conduit placeholder; a
--      row not flagged as an unverified name match. A group is left alone
--      when nothing shows the rows name the same contributor.
--      It also resolves early rows that were read back to the same FEC line
--      id (kind same_line_id_read).
--   Nothing is deleted. Each row set aside names the row kept.
--
-- Run, each as a one-off pg_cron job with statement_timeout 0:
--   select public.qpq_apply_line_details('early_by_date', '366');
--   select public.qpq_resolve_same_line_groups('scan-1204b', '366', false);  -- preview
--   select public.qpq_resolve_same_line_groups('scan-1204b', '366', true);

create table if not exists public.qpq_same_line_candidates (
  run_at timestamptz not null,
  tag text not null,
  applied boolean not null,
  group_kind text not null,
  group_no bigint not null,
  donation_id uuid not null,
  keep boolean not null,
  kept_id uuid,
  eligible boolean not null,
  why_not text,
  score integer,
  amount numeric,
  donor_id uuid,
  recipient_id uuid
);
alter table public.qpq_same_line_candidates enable row level security;
revoke all on public.qpq_same_line_candidates from anon, authenticated;

-- The words of a name, for comparing a filed contributor name with a record's.
create or replace function public.qpq_name_words(p_name text)
returns text[]
language sql
immutable
as $fn$
  select coalesce(array_agg(distinct w), '{}'::text[])
  from regexp_split_to_table(regexp_replace(upper(coalesce(p_name, '')), '[^A-Z0-9 ]', ' ', 'g'), '\s+') w
  where length(w) >= 2
    and w not in ('INC', 'LLC', 'CORP', 'CO', 'LTD', 'LP', 'LLP', 'THE', 'PAC', 'JR', 'SR', 'II', 'III', 'MR', 'MRS', 'MS', 'DR');
$fn$;

-- 2 when the two names have the same words, 1 when one name's words are all
-- in the other or at least half are shared, 0 otherwise.
create or replace function public.qpq_names_agree(p_a text, p_b text)
returns integer
language sql
immutable
as $fn$
  select case
    when cardinality(a) = 0 or cardinality(b) = 0 then 0
    when a <@ b and b <@ a then 2
    when a <@ b or b <@ a then 1
    when (select count(*) from unnest(a) x where x = any(b))::numeric
         / nullif((select count(distinct x) from unnest(a || b) x), 0) >= 0.5 then 1
    else 0 end
  from (select qpq_name_words(p_a) as a, qpq_name_words(p_b) as b) w;
$fn$;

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
  n_txn integer := 0;
begin
  create temp table t361 on commit drop as
  select s.donation_id, s.f_sub_id, s.f_line_number, s.f_filing_form, s.f_receipt_type, s.f_receipt_type_full,
         s.f_memo_code, s.f_memo_text, s.f_entity_type, s.f_back_reference, s.image_number, s.f_transaction_id,
         d.amount, d.donor_id, d.recipient_id, d.date,
         qpq_non_gift_line(s.f_filing_form, s.f_line_number, coalesce(s.f_receipt_type_full, '') || ' ' || coalesce(s.f_memo_text, '')) as non_gift,
         -- An early row has no FEC line id of its own: another row holding
         -- the id it was read from is the same filed line.
         case when p_purpose in ('legacy_line', 'early_by_date')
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
  -- The receipt type code is kept only where it was read from the filing
  -- (the date lookup uses that column for the basis of its match).
  update donations d
  set metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
    'fec_line_number', t.f_line_number,
    'fec_filing_form', t.f_filing_form,
    'fec_receipt_type_code', case when p_purpose = 'early_by_date' then null else t.f_receipt_type end,
    'fec_line_match_basis', case when p_purpose = 'early_by_date' then t.f_receipt_type else null end,
    'fec_receipt_type', t.f_receipt_type_full,
    'fec_memo_text', t.f_memo_text,
    'fec_entity_type', t.f_entity_type,
    'fec_image_number', t.image_number,
    'fec_back_reference_transaction_id', t.f_back_reference,
    'fec_line_id_read', t.f_sub_id,
    'line_detail_source', 'Read from the FEC API by filing committee and '
       || case when p_purpose = 'early_by_date' then 'date and amount' else 'page image' end || ', migration ' || p_tag))
  from t361 t
  where d.id = t.donation_id;
  get diagnostics n_detail = row_count;

  -- The stored transaction id is corrected where the filed line carries
  -- another one, unless a row for the same pair, amount and date already
  -- holds that id (the unique index allows only one).
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'fec_transaction_id', t.f_transaction_id,
    'fec_transaction_id_was', d.metadata->>'fec_transaction_id')
  from t361 t
  where d.id = t.donation_id and p_purpose = 'early_by_date' and t.twin_id is null
    and t.f_transaction_id is not null and t.f_transaction_id <> coalesce(d.metadata->>'fec_transaction_id', '')
    and not exists (select 1 from donations x
                    where x.donor_id = d.donor_id and x.recipient_id = d.recipient_id and x.amount = d.amount
                      and x.date is not distinct from d.date and x.metadata->>'fec_transaction_id' = t.f_transaction_id and x.id <> d.id);
  get diagnostics n_txn = row_count;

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

  return jsonb_build_object('rows_with_line_details', n_detail, 'transaction_ids_corrected', n_txn, 'same_line_id', n_same,
                            'not_a_gift', n_notgift, 'memo_code_set', n_memo, 'memo_naming_a_committee', n_cmemo);
end;
$fn$;

create or replace function public.qpq_resolve_same_line_groups(p_run_tag text, p_tag text, p_apply boolean default false)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_set integer := 0;
  v_now timestamptz := clock_timestamp();
begin
  -- The groups: (a) rows the scan found under one recipient, FEC transaction
  -- id, amount and date; (b) early rows read back to one FEC line id.
  create temp table t366_g on commit drop as
  select 'same_transaction_id'::text as group_kind,
         dense_rank() over (order by g.recipient_id, g.txn, g.amount, g.date, g.dtype) as group_no,
         u.id
  from qpq_same_line_scan g
  cross join lateral unnest(g.ids) as u(id)
  where g.run_tag = p_run_tag and g.kind = 'same_transaction_id';

  insert into t366_g
  select 'same_line_id_read', 1000000 + dense_rank() over (order by x.line_id), x.id
  from (
    select d.id, d.metadata->>'fec_line_id_read' as line_id,
           count(*) over (partition by d.metadata->>'fec_line_id_read') as n
    from donations d
    where d.metadata ? 'fec_line_id_read'
      and (qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given'))
  ) x
  where x.n > 1 and not exists (select 1 from t366_g k where k.id = x.id);

  -- Each row with what the FEC says about its line.
  create temp table t366 on commit drop as
  select k.group_kind, k.group_no, d.id, d.donor_id, d.recipient_id, d.amount,
         de.name as ename,
         (de.name ilike '%conduit%unresolved%' or coalesce(de.metadata->>'is_conduit', '') = 'true') as placeholder,
         coalesce(d.metadata->>'unverified_name_match', '') = 'true' as unverified,
         (d.metadata->>'fec_sub_id' is not null) as has_id,
         coalesce(sc.found, false) as served,
         coalesce(case when sc.found then sc.f_memo_code end, lg.f_memo_code, eb.f_memo_code, d.metadata->>'fec_memo_code', '') as memo,
         coalesce(case when sc.found then sc.f_contributor_name end, lg.f_contributor_name, eb.f_contributor_name) as fname,
         case coalesce(d.metadata->>'source', '') when 'fec_pac_inflows' then 3 when 'fec_individual_donors' then 3
              when 'fec_seed' then 2 when 'fec_legacy_docquery' then 1 else 0 end as src_rank,
         0 as score, false as keep, null::uuid as kept_id, null::text as kept_name, null::text as gname
  from t366_g k
  join donations d on d.id = k.id
  join entities de on de.id = d.donor_id
  left join qpq_line_detail_stage sc on sc.donation_id = d.id and sc.purpose = 'served_check'
  left join qpq_line_detail_stage lg on lg.donation_id = d.id and lg.purpose = 'legacy_line' and lg.found
  left join qpq_line_detail_stage eb on eb.donation_id = d.id and eb.purpose = 'early_by_date' and eb.found
  where qpq_donation_countable(d.metadata, 'received') or qpq_donation_countable(d.metadata, 'given');

  -- The contributor name on the filed line, taken from a current non-memo
  -- line of the group where there is one.
  update t366 t set gname = x.gname
  from (
    select distinct on (group_kind, group_no) group_kind, group_no, fname as gname
    from t366 where fname is not null
    order by group_kind, group_no, (served and memo <> 'X') desc, has_id desc, id
  ) x
  where t.group_kind = x.group_kind and t.group_no = x.group_no;

  update t366 set score =
      (case when served and memo <> 'X' then 1000 else 0 end)
    + (case when has_id then 500 else 0 end)
    + (case when gname is null then 0 else 150 * qpq_names_agree(ename, gname) end)
    + (case when not placeholder then 200 else 0 end)
    + (case when not unverified then 100 else 0 end)
    + src_rank * 10;

  update t366 t set keep = true
  from (select distinct on (group_kind, group_no) group_kind, group_no, id from t366 order by group_kind, group_no, score desc, id) x
  where t.id = x.id;
  update t366 t set kept_id = x.id, kept_name = x.ename
  from (select group_kind, group_no, id, ename from t366 where keep) x
  where t.group_kind = x.group_kind and t.group_no = x.group_no;

  -- A row is set aside only when something shows it names the contributor
  -- of the row kept: it sits under the conduit placeholder; its record name
  -- agrees with the kept record's name; or the kept record's name agrees
  -- with the contributor name on the filed line, so that this row is a copy
  -- of that line under another record.
  create temp table t366_out on commit drop as
  select t.group_kind, t.group_no, t.id as donation_id, t.keep, t.kept_id, t.score, t.amount, t.donor_id, t.recipient_id,
         (select count(*) from t366 x where x.group_kind = t.group_kind and x.group_no = t.group_no) as n_in_group,
         case when t.keep then null
              -- Two current, non-memo lines under contributor names that do
              -- not agree are two filed lines, whatever their ids say.
              when t.served and t.memo <> 'X' and t.fname is not null and t.gname is not null
                   and qpq_names_agree(t.fname, t.gname) = 0 then 'the FEC serves a second line under another contributor name'
              when t.placeholder then null
              when qpq_names_agree(t.ename, t.kept_name) > 0 then null
              when t.gname is not null and qpq_names_agree(t.kept_name, t.gname) > 0 then null
              else 'nothing shows the two records name the same contributor' end as why_not
  from t366 t;

  insert into qpq_same_line_candidates (run_at, tag, applied, group_kind, group_no, donation_id, keep, kept_id, eligible, why_not, score, amount, donor_id, recipient_id)
  select v_now, p_tag, p_apply, group_kind, group_no, donation_id, keep, kept_id, (n_in_group > 1 and why_not is null), why_not, score, amount, donor_id, recipient_id
  from t366_out;

  if p_apply then
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select donation_id, case group_kind when 'same_line_id_read' then 'same_line_id_read' else 'same_line_other_record' end,
           kept_id, amount, donor_id, recipient_id, p_tag
    from t366_out where not keep and n_in_group > 1 and why_not is null
    on conflict (donation_id) do nothing;

    update donations d
    set metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', case o.group_kind
        when 'same_line_id_read' then 'The FEC line this early row was read from is also the line of another early row. One filed line, stored twice; the other row is kept.'
        else 'The same filed line is stored on another record: same recipient, same FEC transaction id, same amount and same date. One row is kept, chosen as the line the FEC currently serves under the record whose name agrees with the filing.' end,
      'duplicate_of', o.kept_id,
      'quarantine_migration', p_tag)
    from t366_out o
    where d.id = o.donation_id and not o.keep and o.n_in_group > 1 and o.why_not is null;
    get diagnostics n_set = row_count;
  end if;

  return jsonb_build_object(
    'applied', p_apply,
    'rows_set_aside', n_set,
    'by_kind', (select jsonb_object_agg(group_kind, jsonb_build_object('groups', g, 'rows_to_set_aside', r, 'amount', a, 'rows_left_alone', l, 'amount_left_alone', la))
                from (select group_kind, count(distinct group_no) as g,
                             count(*) filter (where not keep and n_in_group > 1 and why_not is null) as r,
                             coalesce(sum(amount) filter (where not keep and n_in_group > 1 and why_not is null), 0) as a,
                             count(*) filter (where not keep and why_not is not null) as l,
                             coalesce(sum(amount) filter (where not keep and why_not is not null), 0) as la
                      from t366_out group by group_kind) x));
end;
$fn$;

revoke execute on function public.qpq_name_words(text) from public, anon, authenticated;
revoke execute on function public.qpq_names_agree(text, text) from public, anon, authenticated;
revoke execute on function public.qpq_apply_line_details(text, text) from public, anon, authenticated;
revoke execute on function public.qpq_resolve_same_line_groups(text, text, boolean) from public, anon, authenticated;
