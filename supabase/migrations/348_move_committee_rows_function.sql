-- 348: a function for the FEC id corrections that follow the full FEC check,
-- and a log of what each correction did.
--
-- qpq_move_committee_rows(duplicate, target, keep_cycles, reason, tag) moves
-- the rows of a record that carries an earlier committee's FEC id to the
-- record that carries the committee's current id.
--
--   keep_cycles  the cycles in which the earlier id really filed. Rows tagged
--                to those cycles stay where they are. When nothing stays, the
--                two records are merged with merge_entity_into (the duplicate
--                is kept in merged_from and entity_redirects).
--   Duplicates   a row whose FEC transaction id is already stored on the
--                target for the same pair, amount and date is the same filed
--                line; it is archived to donations_superseded (the unique
--                index donations_txn_id_uniq allows only one).
--   Two filers   one payment appears on the payer's Schedule B
--                (fec_pac_outflows) and on the recipient's Schedule A
--                (fec_pac_inflows). When the move puts both on the same pair
--                of records, within 14 days and for the same amount, the
--                recipient-side copy is quarantined and the payer's line
--                kept. This is the loader's cross-filer rule (_lib.js).
--   Self rows    a transfer between the two records becomes a row from the
--                record to itself; it is flagged self_transfer and counts in
--                no total.
--
-- Returns what it did as jsonb.

create table if not exists public.qpq_fec_id_corrections (
  id bigserial primary key,
  tag text not null,
  duplicate_id uuid not null,
  duplicate_name text,
  earlier_fec_id text,
  current_fec_id text,
  target_id uuid,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
alter table public.qpq_fec_id_corrections enable row level security;
comment on table public.qpq_fec_id_corrections is
  'One row per record corrected after the full FEC check of 2026-11-24: which record carried which earlier FEC id, where its rows went and what was set aside. Written by migrations; read with the service role.';

create or replace function public.qpq_move_committee_rows(
  p_duplicate uuid, p_target uuid, p_keep_cycles int[], p_reason text, p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare
  n_arch int := 0;
  n_copies int := 0;
  n_moved int := 0;
  n_stay int := 0;
  n_self int := 0;
  merged jsonb := null;
begin
  if p_duplicate = p_target then
    raise exception 'qpq_move_committee_rows: duplicate and target are the same record';
  end if;
  if not exists (select 1 from entities where id = p_duplicate) or not exists (select 1 from entities where id = p_target) then
    raise exception 'qpq_move_committee_rows: record not found (% / %)', p_duplicate, p_target;
  end if;

  drop table if exists _qpq_mv;
  create temp table _qpq_mv on commit drop as
  select d.id, d.amount, d.date, d.metadata,
         (d.donor_id = p_duplicate) as as_donor,
         (d.recipient_id = p_duplicate) as as_recipient,
         case when d.donor_id = p_duplicate then p_target else d.donor_id end as new_donor,
         case when d.recipient_id = p_duplicate then p_target else d.recipient_id end as new_recipient
  from donations d
  where p_duplicate in (d.donor_id, d.recipient_id)
    and not coalesce(d.cycle = any(coalesce(p_keep_cycles, '{}'::int[])), false);

  -- The same filed line already on the target.
  with col as (
    select m.id
    from _qpq_mv m
    join donations t
      on t.donor_id = m.new_donor and t.recipient_id = m.new_recipient
     and t.amount = m.amount and t.date = m.date
     and t.metadata->>'fec_transaction_id' = m.metadata->>'fec_transaction_id'
     and t.id <> m.id
    where m.metadata->>'fec_transaction_id' is not null
  ), arch as (
    insert into donations_superseded
    select d.*, now(), p_tag || ': the same FEC transaction is already stored on the record that carries the committee''s current id'
    from donations d where d.id in (select id from col)
    on conflict (id) do nothing
    returning id
  )
  delete from donations d using arch a where d.id = a.id;
  get diagnostics n_arch = row_count;
  delete from _qpq_mv m where not exists (select 1 from donations d where d.id = m.id);

  -- One payment, two filers.
  with moved as (
    select m.id, m.new_donor, m.new_recipient, m.amount, m.date, m.metadata->>'source' as src
    from _qpq_mv m
    where m.date is not null and qpq_donation_countable(m.metadata)
      and m.metadata->>'source' in ('fec_pac_outflows', 'fec_pac_inflows')
  ), pairs as (
    select case when m.src = 'fec_pac_outflows' then m.id else t.id end as payer_id,
           case when m.src = 'fec_pac_outflows' then t.id else m.id end as copy_id,
           abs(t.date - m.date) as gap
    from moved m
    join donations t
      on t.donor_id = m.new_donor and t.recipient_id = m.new_recipient and t.amount = m.amount
     and t.date between m.date - 14 and m.date + 14
     and qpq_donation_countable(t.metadata)
     and t.metadata->>'source' = case when m.src = 'fec_pac_outflows' then 'fec_pac_inflows' else 'fec_pac_outflows' end
    where not exists (select 1 from _qpq_mv x where x.id = t.id)
  ), nearest as (
    select distinct on (payer_id) payer_id, copy_id from pairs order by payer_id, gap, copy_id
  ), pick as (
    select copy_id, min(payer_id::text) as payer_id from nearest group by copy_id
  )
  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records after the FEC id correction (cross-filer rule, payer line kept)',
      'quarantine_migration', p_tag,
      'duplicate_of', pick.payer_id)
  from pick where d.id = pick.copy_id;
  get diagnostics n_copies = row_count;

  select count(*) into n_stay
  from donations d
  where p_duplicate in (d.donor_id, d.recipient_id) and not exists (select 1 from _qpq_mv m where m.id = d.id);
  select count(*) into n_moved from _qpq_mv;

  if n_stay = 0 then
    merged := merge_entity_into(p_duplicate, p_target, p_reason);
  else
    update donations d set donor_id = m.new_donor, recipient_id = m.new_recipient
    from _qpq_mv m where d.id = m.id;
    delete from entity_profile_stats_cache where entity_id in (p_duplicate, p_target);
  end if;

  update donations d set
    metadata = d.metadata
      || case when m.as_donor then jsonb_build_object('donor_repointed_from', p_duplicate, 'donor_repointed_on', current_date, 'donor_repoint_reason', p_reason) else '{}'::jsonb end
      || case when m.as_recipient then jsonb_build_object('recipient_repointed_from', p_duplicate, 'recipient_repointed_on', current_date, 'recipient_repoint_reason', p_reason) else '{}'::jsonb end
  from _qpq_mv m where d.id = m.id;

  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'self_transfer', 'true',
      'self_transfer_note', 'Both sides are the same committee after the FEC id correction (' || p_tag || ')')
  from _qpq_mv m
  where d.id = m.id and d.donor_id = d.recipient_id and coalesce(d.metadata->>'self_transfer', '') <> 'true';
  get diagnostics n_self = row_count;

  drop table if exists _qpq_mv;
  return jsonb_build_object(
    'rows_moved', n_moved, 'rows_left', n_stay, 'same_line_archived', n_arch,
    'copies_quarantined', n_copies, 'self_rows_flagged', n_self,
    'merged', merged is not null);
end;
$fn$;

revoke all on function public.qpq_move_committee_rows(uuid, uuid, int[], text, text) from public, anon, authenticated;
