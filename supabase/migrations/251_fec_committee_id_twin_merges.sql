-- 251_fec_committee_id_twin_merges.sql
--
-- Follow-up to 202 and 216 (2026-10-15). Migration 216 promoted FEC committee
-- ids from internal_key into external_ids.fec_committee_id where that was
-- unambiguous and left two kinds of twin for a separate pass:
--   * 96 pac rows whose key names a committee id another pac row already
--     holds (renamed leadership PACs, "UNITEMIZED" pseudo-rows, party
--     committee accounts such as the NRSC and DSCC recount and headquarters
--     accounts, which the FEC files under the party committee's own id);
--   * same-key groups with no structured holder (16 groups).
--
-- STATUS: APPLIED 2026-10-15 on the user's go-ahead, through the Supabase
-- connector in batches (ledger version 20261015233137, row inserted by hand).
--
-- Plan: 109 merges with merge_entity_into(dup, canonical, reason): the 96
-- into the row holding the id, and 13 within groups into the member with the
-- most donation rows, whose fec_committee_id was then set. Three groups were
-- left out because the rows are not the committee: C00193433 ("Debra van
-- Buren" / "VAN BUREN, DEBRA", a person's name under a committee key),
-- C00271338 ("IVES, J. ATWOOD" beside AMERIPAC) and C00401224 (two "ActBlue
-- conduit, unresolved contributor" placeholders). They need their own review.
--
-- merge_entity_into stopped on the first batch: a twin and its canonical row
-- held the same FEC transaction (donations_txn_id_uniq), the same line stored
-- twice. Before each merge the twin's copy of any such line is archived to
-- donations_superseded (164 rows, $18,103,948.16, all on the paying side).
--
-- Verified against a baseline of the merge families taken first: incoming
-- 94,062 rows / $1,413,377,778.50 before and after; outgoing 13,849 /
-- $310,881,480.06 before, 13,685 / $292,777,531.90 after, the difference
-- being exactly the 164 archived duplicates. 109 entity_redirects rows; no
-- twin left. Seven AIPAC PAC rows ($15,100) between C00797670's twin and its
-- canonical row are now self-transfers, which migration 210 already excludes
-- from money totals.

-- Block 1: plan (twin_pairs = rows whose key's id is held; twin_groups = same-key groups).
create table twin_pairs as
with k as (
  select e.id, e.type, e.name, substring(e.external_ids->>'internal_key' from 'C[0-9]{8}') cid
  from entities e
  where e.type in ('pac', 'organization') and e.external_ids->>'fec_committee_id' is null
    and e.external_ids->>'internal_key' ~ '^fec_(candidate_cmte|committee|pac):C[0-9]{8}$'
)
select k.id dup_id, k.cid,
       (select o.id from entities o where o.type = 'pac' and o.external_ids->>'fec_committee_id' = k.cid order by o.id limit 1) canon_id
from k where exists (select 1 from entities o where o.type = 'pac' and o.external_ids->>'fec_committee_id' = k.cid);

create table twin_groups as
with k as (
  select e.id, e.type, e.name, substring(e.external_ids->>'internal_key' from 'C[0-9]{8}') cid
  from entities e
  where e.type in ('pac', 'organization') and e.external_ids->>'fec_committee_id' is null
    and e.external_ids->>'internal_key' ~ '^fec_(candidate_cmte|committee|pac):C[0-9]{8}$'
    and not exists (select 1 from entities o where o.type = 'pac'
                    and o.external_ids->>'fec_committee_id' = substring(e.external_ids->>'internal_key' from 'C[0-9]{8}'))
)
select k.*, (select count(*) from donations x where x.donor_id = k.id or x.recipient_id = k.id) nrows
from k where (select count(*) from k k2 where k2.cid = k.cid) > 1;

create table twin_merge_plan as
select dup_id, canon_id, cid, 'held' kind from twin_pairs
union all
select g.id, c.id, g.cid, 'group' from twin_groups g
join lateral (select g2.id from twin_groups g2 where g2.cid = g.cid order by g2.nrows desc, g2.id limit 1) c on true
where g.id <> c.id and g.cid not in ('C00193433', 'C00271338', 'C00401224');
alter table twin_merge_plan add column done boolean default false;

-- Block 2 (run until every row is done): archive same-transaction copies, then merge.
create or replace function pg_temp.archive_twin_collisions(p_dup uuid, p_canon uuid, p_cid text) returns int language plpgsql as $f$
declare n int;
begin
  with c as (
    select d.id from donations d
    where d.donor_id = p_dup and d.metadata->>'fec_transaction_id' is not null
      and exists (select 1 from donations x where x.donor_id = p_canon and x.recipient_id = d.recipient_id and x.amount = d.amount
                  and x.date = d.date and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id')
    union
    select d.id from donations d
    where d.recipient_id = p_dup and d.metadata->>'fec_transaction_id' is not null
      and exists (select 1 from donations x where x.recipient_id = p_canon and x.donor_id = d.donor_id and x.amount = d.amount
                  and x.date = d.date and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id')
  ), moved as (
    insert into donations_superseded
    select d.*, now(), 'migration 251: same FEC transaction already stored on the canonical committee row (' || p_cid || '); twin copy archived before the merge'
    from donations d join c on c.id = d.id
    on conflict (id) do nothing returning id
  )
  delete from donations d using moved m where d.id = m.id;
  get diagnostics n = row_count;
  return n;
end $f$;
do $$
declare r record;
begin
  for r in select dup_id, canon_id, cid from twin_merge_plan where not done order by cid, dup_id limit 35 loop
    perform pg_temp.archive_twin_collisions(r.dup_id, r.canon_id, r.cid);
    perform merge_entity_into(r.dup_id, r.canon_id, 'migration 251: FEC committee-id twin (' || r.cid || ')');
    update twin_merge_plan set done = true where dup_id = r.dup_id;
  end loop;
end $$;

-- Block 3: give each group's canonical row its structured committee id.
update entities e set external_ids = e.external_ids || jsonb_build_object('fec_committee_id', t.cid),
       metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('fec_committee_id_promoted_in', '251')
from (select distinct canon_id, cid from twin_merge_plan where kind = 'group') t
where e.id = t.canon_id and e.external_ids->>'fec_committee_id' is null;

drop table if exists twin_pairs, twin_groups, twin_merge_plan, twin_baseline;
