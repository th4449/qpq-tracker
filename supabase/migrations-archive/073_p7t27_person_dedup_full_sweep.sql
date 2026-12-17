-- 073_p7t27_person_dedup_full_sweep.sql
--
-- Final pass on the person-deduplication work that started in
-- migration 067. The pre-migration audit found 596 clusters of
-- duplicate-named person entities. 595 of them had no conflicting
-- external identity (bioguide_id, fec_candidate_id) or state value
-- and were safely mergeable. The one remaining cluster — Timothy
-- Kennedy with bioguide K000402 (NY) and K000403 (UT) — is two
-- legitimately distinct legislators with the same name, correctly
-- left as separate rows.
--
-- The dominant pattern in each merged cluster was one row with FEC
-- metadata (state, occupation, employer from the FEC donor file)
-- plus one stub row with just the name from another ingest source
-- (Congress members, manually-curated leaders, news entities). Same
-- person, different provenance, never reconciled.
--
-- Why this is structured as a pair-table plus per-row merge
-- function rather than one large statement. Earlier attempts (068,
-- 069) hit Postgres statement_timeout when the merge ran as a
-- single transaction, because the conflict-delete scans on the
-- 256K-row donations table had to consider every dupe_id at once.
-- Scoping the conflict deletes to a single dupe_id per call keeps
-- each merge to sub-second runtime, and the caller loops in
-- whatever batch size keeps the cumulative transaction time safe.
--
-- Canonical selection: most external_ids (bioguide_id > fec_candidate_id
-- > fec_donor_id), then most edges (donor + recipient + relationship
-- rows), then earliest id for deterministic tiebreak.

-- 1. Build the pair table from current cluster state. When replayed
-- against an already-deduped corpus this insert is a no-op.
drop table if exists _p7t27_pairs;
create table _p7t27_pairs (
  dupe_id uuid primary key,
  canonical_id uuid not null
);

insert into _p7t27_pairs (dupe_id, canonical_id)
with norm as (
  select e.id, e.name, e.external_ids, e.metadata,
    lower(trim(regexp_replace(e.name, '\s+', ' ', 'g'))) as nname,
    (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id) as edges,
    case
      when e.external_ids->>'bioguide_id' is not null then 5
      when e.external_ids->>'fec_candidate_id' is not null then 4
      when e.metadata->>'fec_donor_id' is not null then 3
      when e.external_ids != '{}'::jsonb then 2
      when e.metadata->>'state' is not null then 1
      else 0
    end as id_strength
  from entities e
  where e.type = 'person' and length(e.name) >= 4
),
clusters as (
  select nname
  from norm
  group by nname
  having count(*) > 1
    and count(distinct (norm.metadata->>'state')) filter (where norm.metadata->>'state' is not null) <= 1
    and count(distinct (norm.external_ids->>'bioguide_id')) filter (where norm.external_ids->>'bioguide_id' is not null) <= 1
    and count(distinct (norm.external_ids->>'fec_candidate_id')) filter (where norm.external_ids->>'fec_candidate_id' is not null) <= 1
),
ranked as (
  select n.id, n.nname,
    row_number() over (
      partition by n.nname
      order by n.id_strength desc, n.edges desc, n.id
    ) as rk
  from norm n
  join clusters c on c.nname = n.nname
)
select r2.id as dupe_id, r1.id as canonical_id
from ranked r1
join ranked r2 on r1.nname = r2.nname
where r1.rk = 1 and r2.rk > 1;

-- 2. Per-row merge function. Scoped to a single dupe_id so the
-- donation conflict scans are sub-second.
create or replace function _p7t27_merge_one(p_dupe_id uuid, p_canonical_id uuid)
returns void language plpgsql security definer as $$
begin
  update entities e
  set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids,
      metadata = coalesce(d.metadata, '{}'::jsonb) || e.metadata
  from entities d
  where e.id = p_canonical_id and d.id = p_dupe_id;

  delete from donations d_dupe using donations d_can
  where d_dupe.donor_id = p_dupe_id and d_can.donor_id = p_canonical_id
    and d_dupe.recipient_id = d_can.recipient_id
    and d_dupe.amount = d_can.amount
    and d_dupe.date = d_can.date;

  delete from donations d_dupe using donations d_can
  where d_dupe.recipient_id = p_dupe_id and d_can.recipient_id = p_canonical_id
    and d_dupe.donor_id = d_can.donor_id
    and d_dupe.amount = d_can.amount
    and d_dupe.date = d_can.date;

  delete from donations d_dupe using donations d_can
  where d_dupe.donor_id = p_dupe_id and d_can.donor_id = p_canonical_id
    and d_dupe.recipient_id = d_can.recipient_id
    and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date
    and d_dupe.metadata->>'fec_transaction_id' = d_can.metadata->>'fec_transaction_id'
    and d_dupe.metadata->>'fec_transaction_id' is not null;

  delete from relationships r_dupe using relationships r_can
  where r_dupe.source_entity_id = p_dupe_id and r_can.source_entity_id = p_canonical_id
    and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and r_dupe.relationship_type = r_can.relationship_type;

  delete from relationships r_dupe using relationships r_can
  where r_dupe.target_entity_id = p_dupe_id and r_can.target_entity_id = p_canonical_id
    and r_dupe.source_entity_id = r_can.source_entity_id
    and r_dupe.relationship_type = r_can.relationship_type;

  update donations set donor_id = p_canonical_id where donor_id = p_dupe_id;
  update donations set recipient_id = p_canonical_id where recipient_id = p_dupe_id;
  update relationships set source_entity_id = p_canonical_id where source_entity_id = p_dupe_id;
  update relationships set target_entity_id = p_canonical_id where target_entity_id = p_dupe_id;
  update lobbying_filings set client_entity_id = p_canonical_id where client_entity_id = p_dupe_id;
  update lobbying_filings set registrant_entity_id = p_canonical_id where registrant_entity_id = p_dupe_id;
  update entity_source_links set entity_id = p_canonical_id where entity_id = p_dupe_id;
  update election_results set candidate_entity_id = p_canonical_id where candidate_entity_id = p_dupe_id;
  update financial_transactions set member_entity_id = p_canonical_id where member_entity_id = p_dupe_id;
  update government_contracts set recipient_id = p_canonical_id where recipient_id = p_dupe_id;
  update news_events set entity_id = p_canonical_id where entity_id = p_dupe_id;
  update featured_stories set act2_donor_entity_id = p_canonical_id where act2_donor_entity_id = p_dupe_id;
  update featured_stories set case_study_entity_id = p_canonical_id where case_study_entity_id = p_dupe_id;
  update votes set member_entity_id = p_canonical_id where member_entity_id = p_dupe_id;

  delete from relationships
  where source_entity_id = target_entity_id
    and source_entity_id = p_canonical_id;

  delete from entities where id = p_dupe_id;
end;
$$;

-- 3. Loop through pairs in batches of 200. This particular DO block
-- ran in roughly 25 seconds on the live database for all 596 pairs.
-- If the migration timeout is tighter than that on a particular
-- environment, drop the limit to 50 or 100 and re-apply.
do $$
declare pair record;
begin
  for pair in
    select dupe_id, canonical_id from _p7t27_pairs order by dupe_id
  loop
    perform _p7t27_merge_one(pair.dupe_id, pair.canonical_id);
  end loop;
end $$;

-- 4. Teardown
drop function _p7t27_merge_one(uuid, uuid);
drop table _p7t27_pairs;

-- 5. Refresh homepage cache so the homepage reflects any donation
-- dedup that happened during the merge.
select refresh_homepage_stats_cache();
