-- 046_p7t5_pac_dedup_phase3_automerge.sql
--
-- P7-T5 Phase 3 of 3. After Phases 1 and 2 cleaned the bogus shadow
-- IDs and misclassified rows, the remaining clusters of PAC entities
-- sharing the same FEC committee ID are real duplicates. Auto-merge.
--
-- Algorithm:
--   1. For each FEC ID with multiple type='pac' rows, identify
--      canonical = the row that already has fec_committee_id set,
--      then by descending edge count.
--   2. Repoint every foreign key on every duplicate row to the
--      canonical id (15 FK columns across donations, relationships,
--      lobbying_filings, entity_source_links, election_results,
--      financial_transactions, government_contracts, news_events,
--      featured_stories, votes).
--   3. Promote external_ids.fec_committee_id on canonical (in case
--      the canonical row only had it in internal_key shape).
--   4. Delete the duplicate rows.
--
-- Result: 1,889 PACs reduced to 1,787 (102 duplicates merged).
-- AIPAC's outgoing donations went from 88 to 114 (gained 26 from
-- the merged AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE PAC dupe).

-- Fix one straggler missed by Phase 2 first
update entities
set type = 'person',
    metadata = metadata || jsonb_build_object('retyped_in', '046',
      'retype_reason', 'fec_contributor record mistakenly imported as PAC')
where id = '653ac1f8-b793-4231-b560-79c188a27029';  -- PACE, GARY

-- Build the merge plan as a temp table
create temporary table _pac_merge_pairs as
with normalized as (
  select e.id, e.name, e.type, e.external_ids, e.metadata,
    coalesce(
      e.external_ids->>'fec_committee_id',
      case when e.external_ids->>'internal_key' like 'fec_committee:%'
           then substring(e.external_ids->>'internal_key' from 15) end
    ) as fec_id,
    (select count(*) from donations where donor_id = e.id) +
    (select count(*) from donations where recipient_id = e.id) +
    (select count(*) from relationships where source_entity_id = e.id) +
    (select count(*) from relationships where target_entity_id = e.id) as edges,
    case when e.external_ids ? 'fec_committee_id' then 1 else 0 end as has_explicit_id
  from entities e
  where e.type = 'pac'
),
clusters as (
  select fec_id from normalized
  where fec_id is not null and fec_id ~ '^C[0-9]{8}$'
  group by fec_id having count(*) > 1
),
ranked as (
  select n.id, n.name, n.fec_id, n.has_explicit_id, n.edges,
    row_number() over (
      partition by n.fec_id
      order by n.has_explicit_id desc, n.edges desc, n.id
    ) as rk
  from normalized n
  where n.fec_id in (select fec_id from clusters)
)
select
  r2.id as dupe_id,
  r2.name as dupe_name,
  r1.id as canonical_id,
  r1.name as canonical_name,
  r2.fec_id as fec_id
from ranked r1
join ranked r2 on r1.fec_id = r2.fec_id
where r1.rk = 1 and r2.rk > 1;

-- Promote canonical's external_ids.fec_committee_id where missing
update entities e
set external_ids = e.external_ids || jsonb_build_object('fec_committee_id', mp.fec_id)
from _pac_merge_pairs mp
where e.id = mp.canonical_id
  and (e.external_ids->>'fec_committee_id') is null;

-- Repoint all 15 foreign key columns
update donations d set donor_id = mp.canonical_id from _pac_merge_pairs mp where d.donor_id = mp.dupe_id;
update donations d set recipient_id = mp.canonical_id from _pac_merge_pairs mp where d.recipient_id = mp.dupe_id;
update relationships r set source_entity_id = mp.canonical_id from _pac_merge_pairs mp where r.source_entity_id = mp.dupe_id;
update relationships r set target_entity_id = mp.canonical_id from _pac_merge_pairs mp where r.target_entity_id = mp.dupe_id;
update lobbying_filings lf set client_entity_id = mp.canonical_id from _pac_merge_pairs mp where lf.client_entity_id = mp.dupe_id;
update lobbying_filings lf set registrant_entity_id = mp.canonical_id from _pac_merge_pairs mp where lf.registrant_entity_id = mp.dupe_id;
update entity_source_links esl set entity_id = mp.canonical_id from _pac_merge_pairs mp where esl.entity_id = mp.dupe_id;
update election_results er set candidate_entity_id = mp.canonical_id from _pac_merge_pairs mp where er.candidate_entity_id = mp.dupe_id;
update financial_transactions ft set member_entity_id = mp.canonical_id from _pac_merge_pairs mp where ft.member_entity_id = mp.dupe_id;
update government_contracts gc set agency_id = mp.canonical_id from _pac_merge_pairs mp where gc.agency_id = mp.dupe_id;
update government_contracts gc set recipient_id = mp.canonical_id from _pac_merge_pairs mp where gc.recipient_id = mp.dupe_id;
update news_events ne set entity_id = mp.canonical_id from _pac_merge_pairs mp where ne.entity_id = mp.dupe_id;
update featured_stories fs set act2_donor_entity_id = mp.canonical_id from _pac_merge_pairs mp where fs.act2_donor_entity_id = mp.dupe_id;
update featured_stories fs set case_study_entity_id = mp.canonical_id from _pac_merge_pairs mp where fs.case_study_entity_id = mp.dupe_id;
update votes v set member_entity_id = mp.canonical_id from _pac_merge_pairs mp where v.member_entity_id = mp.dupe_id;

-- Now the dupes have no incoming references; delete them
delete from entities where id in (select dupe_id from _pac_merge_pairs);

drop table _pac_merge_pairs;
