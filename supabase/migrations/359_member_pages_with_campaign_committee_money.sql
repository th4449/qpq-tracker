-- 359: a member's page adds in the money on the member's campaign committee.
-- Written 2026-11-26 on the user's go-ahead.
--
-- The tracker holds a member of Congress twice: the person, and the
-- principal campaign committee (linked by a relationship row with
-- link_kind = principal_campaign_committee, migration 300). Gifts sit on one
-- or the other depending on which loader read them. The member's page showed
-- only the person's own record.
--
-- Checked first, so that adding the two does not count a gift twice. On the
-- members' own records, 12,172 counted rows ($53.1M) came from the
-- committees' filings through the early loaders. Of those:
--   788 rows, $5.72M   carry the same FEC transaction id, amount and date as
--                      a counted row on the member's principal committee:
--                      the same filed line, stored twice (often under two
--                      records for the same donor);
--    50 rows, $0.18M   have the same donor record, amount and day as a
--                      counted row on the committee, with no transaction id
--                      in common;
--   258 rows, $0.76M   have the same donor and amount within 14 days but on
--                      another day. Left as they are: a donor can give the
--                      same amount twice.
-- The rest, about $46.5M, has no twin on the committee. The committee-side
-- load is thin for many members (Bowman for Congress holds 172 rows for
-- 2024), so those rows are the only record of the gifts.
--
-- This migration:
--   1. qpq_set_aside_member_rows_repeating_committee(tag) sets aside the
--      first two groups on the member's record and keeps the committee's
--      row. Nothing is deleted.
--   2. get_member_committee_money(entity, cycle) returns, for a person, the
--      principal campaign committees, what each received (the committee
--      page's own cached figure) and the 50 largest gifts to them. The page
--      adds these to the member's own figures and says which record each
--      gift is on.

create or replace function public.qpq_set_aside_member_rows_repeating_committee(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  n_flagged integer := 0;
begin
  create temp table t359_ps on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, pc.committee_id,
         nullif(d.metadata->>'fec_transaction_id', '') as txn
  from (
    select r.target_entity_id as person_id, r.source_entity_id as committee_id
    from relationships r
    where r.relationship_type = 'affiliated_with'
      and r.metadata->>'link_kind' = 'principal_campaign_committee'
  ) pc
  join donations d on d.recipient_id = pc.person_id
  where coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and d.date is not null
    and qpq_donation_countable(d.metadata, 'received')
    and (d.metadata->>'source' = 'fec_legacy_docquery'
         or (d.metadata->>'source' is null and d.metadata->>'fec_transaction_id' is not null));

  create temp table t359_out (donation_id uuid primary key, kind text, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid) on commit drop;

  -- The same filed line on the principal committee: same transaction id,
  -- amount and date, whichever donor record it sits under.
  insert into t359_out
  select distinct on (ps.id) ps.id, 'member_row_same_line', c.id, ps.amount, ps.donor_id, ps.recipient_id
  from t359_ps ps
  join donations c
    on c.recipient_id = ps.committee_id and c.amount = ps.amount and c.date = ps.date
   and c.metadata->>'fec_transaction_id' = ps.txn
   and qpq_donation_countable(c.metadata, 'received')
  where ps.txn is not null
  order by ps.id, c.id
  on conflict do nothing;

  -- The same donor record, amount and day on the principal committee, one
  -- member row for one committee row that the step above did not use.
  insert into t359_out
  select p.id, 'member_row_same_gift', c.id, p.amount, p.donor_id, p.recipient_id
  from (
    select ps.*, row_number() over (partition by ps.committee_id, ps.donor_id, ps.amount, ps.date order by ps.id) as k
    from t359_ps ps
    where not exists (select 1 from t359_out o where o.donation_id = ps.id)
  ) p
  join (
    select c.id, c.recipient_id, c.donor_id, c.amount, c.date,
           row_number() over (partition by c.recipient_id, c.donor_id, c.amount, c.date order by c.id) as k
    from donations c
    join (select distinct committee_id, donor_id, amount, date from t359_ps) key
      on key.committee_id = c.recipient_id and key.donor_id = c.donor_id and key.amount = c.amount and key.date = c.date
    where coalesce(c.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(c.metadata, 'received')
      and not exists (select 1 from t359_out o where o.duplicate_of = c.id)
  ) c on c.recipient_id = p.committee_id and c.donor_id = p.donor_id and c.amount = p.amount and c.date = p.date and c.k = p.k
  on conflict do nothing;

  insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
  select donation_id, kind, duplicate_of, amount, donor_id, recipient_id, p_tag from t359_out
  on conflict (donation_id) do nothing;

  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', case o.kind
      when 'member_row_same_line' then 'The same filed line is stored on the member''s principal campaign committee (same FEC transaction id, amount and date). The committee''s row is kept.'
      else 'The same gift is stored on the member''s principal campaign committee (same donor, amount and day). The committee''s row is kept.' end,
    'duplicate_of', o.duplicate_of,
    'quarantine_migration', p_tag)
  from t359_out o
  where d.id = o.donation_id;
  get diagnostics n_flagged = row_count;

  return jsonb_build_object(
    'rows_flagged', n_flagged,
    'by_kind', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
                from (select kind, count(*) as n, sum(amount) as total from t359_out group by kind) t));
end;
$fn$;

revoke execute on function public.qpq_set_aside_member_rows_repeating_committee(text) from public, anon, authenticated;

create or replace function public.get_member_committee_money(p_entity_id uuid, p_cycle text default null::text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare
  v_ids uuid[];
  v_committees jsonb := '[]'::jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_count bigint := 0;
  r record;
  s jsonb;
begin
  select coalesce(array_agg(distinct rel.source_entity_id), '{}'::uuid[]) into v_ids
  from relationships rel
  join entities p on p.id = rel.target_entity_id and p.type = 'person'
  where rel.target_entity_id = p_entity_id
    and rel.relationship_type = 'affiliated_with'
    and rel.metadata->>'link_kind' = 'principal_campaign_committee';

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object('committees', '[]'::jsonb, 'received_direct', 0, 'received_direct_count', 0, 'rows', '[]'::jsonb);
  end if;

  -- Each committee's figure is the one its own page shows.
  for r in
    select e.id, e.name, e.external_ids->>'fec_committee_id' as fec_id
    from entities e where e.id = any(v_ids) order by e.name
  loop
    s := get_entity_profile_stats_cached(r.id, p_cycle);
    v_committees := v_committees || jsonb_build_object(
      'id', r.id, 'name', r.name, 'fec_committee_id', r.fec_id,
      'received_direct', coalesce((s->>'received_direct')::numeric, 0),
      'received_direct_count', coalesce((s->>'received_direct_count')::bigint, 0));
    v_total := v_total + coalesce((s->>'received_direct')::numeric, 0);
    v_count := v_count + coalesce((s->>'received_direct_count')::bigint, 0);
  end loop;

  select coalesce(jsonb_agg(x.j order by x.amount desc), '[]'::jsonb) into v_rows
  from (
    select d.amount,
           jsonb_build_object('id', d.id, 'amount', d.amount, 'date', d.date, 'cycle', d.cycle, 'type', d.type,
                              'donor_id', d.donor_id, 'recipient_id', d.recipient_id,
                              -- The donor on the row is an unverified name match (migration 144).
                              'name_unverified', coalesce(d.metadata->>'unverified_name_match', '') = 'true') as j
    from donations d
    where d.recipient_id = any(v_ids)
      and (p_cycle is null or d.cycle = p_cycle::integer)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'received')
    order by d.amount desc
    limit 50
  ) x;

  return jsonb_build_object(
    'committees', v_committees,
    'received_direct', v_total,
    'received_direct_count', v_count,
    'rows', v_rows);
end;
$fn$;

grant execute on function public.get_member_committee_money(uuid, text) to anon, authenticated, service_role;
