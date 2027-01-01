-- 202_pac_committee_key_twin_merges.sql
--
-- Follow-up to DC-2 (2026-10-14). A committee can exist twice as a pac row:
-- once with the structured external_ids.fec_committee_id (what the FEC
-- reconciliation, the unique index and fec-pac-outflows.js key on) and once
-- keyed only internal_key = 'fec_committee:<id>', minted by fec-pac-inflows.js
-- from a contributor_id before migration 057 promoted the structured field.
-- 156 such pairs, every one carrying money. The 2026 Schedule A run for the
-- data center payer PACs landed Entergy's $1.2M and Constellation's $205K of
-- receipts on the key-only twins (fec-pac-inflows.js --committee accepts either
-- key), so the twins' profiles showed receipts and the canonical rows none.
--
-- The twin's key is the FEC's own id, so the merge needs no name judgement:
-- dup = key-only row, canonical = the row holding fec_committee_id. Pairs are
-- staged in dc1_merge_pairs (migration 159) and applied with the migration-160
-- machinery, re-run verbatim below (it only acts on pending pairs). State
-- payer aliases sibling sessions attached to the twins (internal_key_alias_pa,
-- internal_key_aliases_la) are absorbed into the canonical row's external_ids,
-- and the twin's internal_key joins internal_key_aliases, which upsertEntity
-- now resolves.
--
-- Applied live 2026-10-15 through the Supabase connector in short blocks
-- (the connector cancels long statements), with the ledger row inserted by
-- hand. Verified: 156 twins merged into 148 canonical rows; 1,265 donation
-- rows repointed and 13 exact duplicates ($29,750) removed; the families'
-- incoming rows ($119,775,220) and outgoing rows ($184,192,909 after the 13)
-- reconcile to a baseline taken before the merge; 156 entity_redirects rows.
--
-- NOTE 2026-10-15 (proofing): Block 3's second dedupe step below matched on
-- (donor, recipient, amount, date, type) for every row, so it could delete a
-- genuine line that shares amount and date with another (two cheques, two ad
-- buys) when one of them sat on a twin. 202 removed 13 Louisiana lines
-- ($29,750) this way; what 209 removed is estimated in
-- docs/reports/DC1-Dedupe-Rule-Audit.md. The body is left as it ran. The
-- generator (scripts/ingest/fec-committee-candidate-map.js) now applies that
-- step only to rows with no line id and archives every deletion in
-- qpq_proof_removed_donations.

insert into dc1_merge_pairs (dup_id, canon_id, dup_name, dup_key, reason)
select d.id, c.id, d.name, d.external_ids->>'internal_key',
       'PAC twin keyed ' || (d.external_ids->>'internal_key') || ' without the structured fec_committee_id; merged into the row that carries it (migration 202)'
from entities d
join entities c on c.type = 'pac'
  and c.external_ids->>'fec_committee_id' = substr(d.external_ids->>'internal_key', 15)
  and c.id <> d.id
where d.type in ('pac', 'organization')
  and d.external_ids->>'internal_key' like 'fec_committee:C%'
  and (d.external_ids->>'fec_committee_id' is null
       or d.external_ids->>'fec_committee_id' = substr(d.external_ids->>'internal_key', 15))
  and coalesce(d.metadata->>'quarantined', '') <> 'true'
  and coalesce(c.metadata->>'quarantined', '') <> 'true'
on conflict (dup_id) do nothing;

-- Migration 160's blocks, verbatim.

-- Block 1: the pending pairs and the merge families.
drop table if exists dc1_pending, dc1_fam, dc1_frows;
create table dc1_pending as
select dup_id, canon_id, dup_name, dup_key, reason from dc1_merge_pairs
where applied_at is null
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.dup_id)
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.canon_id)
  and dup_id <> canon_id;
create index on dc1_pending (dup_id);
create index on dc1_pending (canon_id);
create table dc1_fam (entity_id uuid primary key, canon_id uuid not null);
insert into dc1_fam select dup_id, canon_id from dc1_pending
union select canon_id, canon_id from dc1_pending
on conflict (entity_id) do nothing;
create table dc1_frows as
select d.id,
       coalesce(fd.canon_id, d.donor_id)      as donor_c,
       coalesce(fr.canon_id, d.recipient_id)  as recip_c,
       d.amount, d.date, coalesce(d.type,'') as type,
       d.metadata->>'fec_transaction_id'      as txn,
       ((fd.entity_id is not null and fd.entity_id <> fd.canon_id)
        or (fr.entity_id is not null and fr.entity_id <> fr.canon_id)) as touches_dup
from donations d
left join dc1_fam fd on fd.entity_id = d.donor_id
left join dc1_fam fr on fr.entity_id = d.recipient_id
where fd.entity_id is not null or fr.entity_id is not null;

-- Block 2: external_ids - canonical keys win; every twin's internal_key becomes
-- an alias and every twin is recorded in metadata.merged_from (aggregated per
-- canonical row, because a senator can have three twins at once).
update entities t
set external_ids = agg.ext || coalesce(t.external_ids,'{}'::jsonb) || jsonb_build_object('internal_key_aliases', agg.aliases),
    metadata = coalesce(t.metadata,'{}'::jsonb)
               || jsonb_build_object('merged_from', coalesce(t.metadata->'merged_from','[]'::jsonb) || agg.merged)
from (
  select s.canon_id,
    coalesce((select jsonb_object_agg(kv.key, kv.value)
                from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
                cross join lateral jsonb_each(coalesce(p2.external_ids,'{}'::jsonb) - 'internal_key' - 'internal_key_aliases' - 'bioguide') kv
               where s2.canon_id = s.canon_id), '{}'::jsonb) as ext,
    coalesce((select jsonb_agg(jsonb_build_object('id', p2.id, 'name', p2.name, 'internal_key', p2.external_ids->>'internal_key',
                                                  'migration', '202', 'reason', s2.reason))
                from dc1_pending s2 join entities p2 on p2.id = s2.dup_id where s2.canon_id = s.canon_id), '[]'::jsonb) as merged,
    (select coalesce(jsonb_agg(distinct u.x), '[]'::jsonb) from (
        select jsonb_array_elements_text(coalesce(c.external_ids->'internal_key_aliases','[]'::jsonb)) as x from entities c where c.id = s.canon_id
        union
        select p2.external_ids->>'internal_key' from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id and p2.external_ids->>'internal_key' is not null
        union
        select jsonb_array_elements_text(coalesce(p2.external_ids->'internal_key_aliases','[]'::jsonb)) from dc1_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id
     ) u) as aliases
  from (select distinct canon_id from dc1_pending) s
) agg
where t.id = agg.canon_id
  and not (coalesce(t.metadata->'merged_from','[]'::jsonb) @> (select jsonb_agg(jsonb_build_object('id', p3.id)) from dc1_pending s3 join entities p3 on p3.id = s3.dup_id where s3.canon_id = agg.canon_id));

-- Block 3: donations. One survivor per key across the family, the row already
-- on the canonical side preferred, then the oldest id; only rows touching a
-- twin are ever deleted. Keys: donations_txn_id_uniq (donor, recipient, amount,
-- date, fec_transaction_id) and the 143 rule (donor, recipient, amount, date, type).
begin;
delete from donations d using (
  select id from (
    select id, touches_dup,
           row_number() over (partition by donor_c, recip_c, amount, date, txn order by touches_dup, id) as rn
    from dc1_frows where txn is not null) x
  where rn > 1 and touches_dup) k
where d.id = k.id;
delete from donations d using (
  select id from (
    select id, touches_dup,
           row_number() over (partition by donor_c, recip_c, amount, date, type order by touches_dup, id) as rn
    from dc1_frows) x
  where rn > 1 and touches_dup) k
where d.id = k.id;
-- a twin that gave to or received from its own canonical row is a self-edge after the merge
delete from donations a using dc1_pending s where (a.donor_id = s.dup_id and a.recipient_id = s.canon_id) or (a.recipient_id = s.dup_id and a.donor_id = s.canon_id);
update donations d set donor_id = s.canon_id from dc1_pending s where d.donor_id = s.dup_id;
update donations d set recipient_id = s.canon_id from dc1_pending s where d.recipient_id = s.dup_id;
commit;

-- Block 4: relationships - self-edges out, repoint, then one edge per
-- (source, target, type) on every canonical row (twins of one senator each
-- carried the same voted_on edge).
begin;
delete from relationships r using dc1_pending s
where (r.source_entity_id = s.dup_id and r.target_entity_id = s.canon_id)
   or (r.target_entity_id = s.dup_id and r.source_entity_id = s.canon_id);
update relationships r set source_entity_id = s.canon_id from dc1_pending s where r.source_entity_id = s.dup_id;
update relationships r set target_entity_id = s.canon_id from dc1_pending s where r.target_entity_id = s.dup_id;
delete from relationships r using relationships k, (select distinct canon_id from dc1_pending) c
where r.source_entity_id = c.canon_id
  and k.source_entity_id = r.source_entity_id
  and k.target_entity_id is not distinct from r.target_entity_id
  and k.target_outcome_id is not distinct from r.target_outcome_id
  and k.relationship_type = r.relationship_type
  and k.id < r.id;
delete from relationships r using relationships k, (select distinct canon_id from dc1_pending) c
where r.target_entity_id = c.canon_id
  and k.target_entity_id = r.target_entity_id
  and k.source_entity_id = r.source_entity_id
  and k.target_outcome_id is not distinct from r.target_outcome_id
  and k.relationship_type = r.relationship_type
  and k.id < r.id;
commit;

-- Block 5: votes (unique member, outcome, roll) and the other tables whose
-- unique key includes the entity id.
begin;
delete from votes v using (
  select id from (
    select v.id, (f.entity_id <> f.canon_id) as touches_dup,
           row_number() over (partition by f.canon_id, v.outcome_id, v.roll_number order by (f.entity_id <> f.canon_id), v.id) as rn
    from votes v join dc1_fam f on f.entity_id = v.member_entity_id) x
  where rn > 1 and touches_dup) k
where v.id = k.id;
update votes v set member_entity_id = s.canon_id from dc1_pending s where v.member_entity_id = s.dup_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k
where h.member_entity_id = s.dup_id and k.member_entity_id = s.canon_id and h.company_entity_id = k.company_entity_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k
where h.company_entity_id = s.dup_id and k.company_entity_id = s.canon_id and h.member_entity_id = k.member_entity_id;
delete from stock_holdings h using dc1_pending s, stock_holdings k, dc1_pending s2
where h.member_entity_id = s.dup_id and k.member_entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < h.id
  and h.company_entity_id = k.company_entity_id;
delete from election_results r using dc1_pending s, election_results k
where r.candidate_entity_id = s.dup_id and k.candidate_entity_id = s.canon_id
  and r.election_year = k.election_year and r.election_type is not distinct from k.election_type
  and r.office is not distinct from k.office and r.state is not distinct from k.state;
delete from election_results r using dc1_pending s, election_results k, dc1_pending s2
where r.candidate_entity_id = s.dup_id and k.candidate_entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < r.id
  and r.election_year = k.election_year and r.election_type is not distinct from k.election_type
  and r.office is not distinct from k.office and r.state is not distinct from k.state;
delete from pac_attribution a using dc1_pending s, pac_attribution k
where a.origin_entity_id = s.dup_id and k.origin_entity_id = s.canon_id
  and a.terminal_entity_id = k.terminal_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from pac_attribution a using dc1_pending s, pac_attribution k
where a.terminal_entity_id = s.dup_id and k.terminal_entity_id = s.canon_id
  and a.origin_entity_id = k.origin_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from policy_positions p using dc1_pending s, policy_positions k
where p.entity_id = s.dup_id and k.entity_id = s.canon_id
  and p.policy_event_id = k.policy_event_id and p.evidence_url is not distinct from k.evidence_url;
delete from crypto_asset_links c using dc1_pending s, crypto_asset_links k
where c.entity_id = s.dup_id and k.entity_id = s.canon_id and c.asset_symbol = k.asset_symbol;
delete from news_watchlist w using dc1_pending s, news_watchlist k
where w.entity_id = s.dup_id and k.entity_id = s.canon_id;
delete from news_watchlist w using dc1_pending s, news_watchlist k, dc1_pending s2
where w.entity_id = s.dup_id and k.entity_id = s2.dup_id and s2.canon_id = s.canon_id and k.id < w.id;
commit;

-- Block 6: every remaining foreign key to entities(id), repointed dynamically
-- so a table added after this migration was written is not left dangling.
do $$
declare fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'entities'::regclass
      and c.conrelid::regclass::text not in ('donations','relationships','votes','entity_redirects','dc1_merge_pairs','dc1_pending','dc1_fam')
  loop
    execute format('update %s t set %I = s.canon_id from dc1_pending s where t.%I = s.dup_id', fk.tbl, fk.col, fk.col);
  end loop;
end $$;

-- Block 7: redirects, stale cache rows, the twins themselves.
begin;
insert into entity_redirects (old_id, new_id, old_name, reason)
select s.dup_id, s.canon_id, s.dup_name, 'PAC twin merge (migration 202): ' || s.reason from dc1_pending s
on conflict (old_id) do update set new_id = excluded.new_id, reason = excluded.reason;
update entity_redirects r set new_id = s.canon_id from dc1_pending s where r.new_id = s.dup_id;
delete from entity_profile_stats_cache c using dc1_pending s where c.entity_id in (s.dup_id, s.canon_id);
delete from entities e using dc1_pending s where e.id = s.dup_id;
update dc1_merge_pairs m set applied_at = now() from dc1_pending s where m.dup_id = s.dup_id;
commit;

-- Block 8 of migration 160 (create one person per candidate whose committee
-- carries money) is NOT part of this migration. A dry count on 2026-10-15
-- found 272 rows it would create, none of them related to these merges; that
-- catch-up belongs with DC-1 and is left as a follow-up.
drop table if exists dc1_frows, dc1_fam, dc1_pending;
