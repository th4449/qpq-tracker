-- 056_p7t14_universal_name_dedup.sql
--
-- Universal name-based dedup across remaining entity types after the
-- previous targeted dedup migrations.
--
-- Targets and result:
--   government_body: 31 clusters -> 0 (SEC x19, CFTC x14, FINCEN x6,
--     EPA x4, FDIC x3, DOD x3, BIS x3, and 21 other agency dupes
--     created during Federal Register ingest)
--   legislative_body: 19 clusters -> 0 (congressional subcommittees
--     duplicated by congress.gov ingest)
--   think_tank: 9 clusters -> 0
--   person: 15 clusters -> 2 (the 2 remaining are intentional
--     same-name-different-state pairs kept separate to avoid the
--     cross-state collision that hit migration 053)
--   organization: 1 cluster -> 0
--
-- Cross-state safety: person clusters that differ on metadata.state
-- are explicitly excluded from the merge.

create temporary table _universal_merge_pairs as
with normalized as (
  select e.id, e.name, e.type, e.external_ids, e.metadata,
    trim(regexp_replace(
      regexp_replace(lower(e.name),
        '\.?\s*(inc|incorporated|llc|l\.l\.c\.|ltd|limited|corp|corporation|company|co|holdings|group|partners|capital|lp|llp|plc|jr|jr\.|sr|sr\.|ii|iii|iv)\.?\s*$', '', 'g'),
      '[.,&\(\)/\-]+', ' ', 'g')) as nname,
    (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id) as edges,
    case when e.external_ids != '{}'::jsonb then 1 else 0 end as has_ext_ids
  from entities e
  where e.type in ('government_body', 'legislative_body', 'think_tank', 'person', 'organization')
),
clusters as (
  select type, nname from normalized
  where nname != '' and length(nname) >= 3
  group by type, nname having count(*) > 1
),
ranked as (
  select n.id, n.type, n.nname, n.edges, n.has_ext_ids, n.metadata,
    row_number() over (
      partition by n.type, n.nname
      order by n.edges desc, n.has_ext_ids desc, n.id
    ) as rk
  from normalized n
  where exists (
    select 1 from clusters c where c.type = n.type and c.nname = n.nname
  )
)
select r2.id as dupe_id, r1.id as canonical_id, r2.type as type
from ranked r1
join ranked r2 on r1.type = r2.type and r1.nname = r2.nname
where r1.rk = 1 and r2.rk > 1
  and (
    r2.type != 'person'
    or coalesce(r1.metadata->>'state', '') = coalesce(r2.metadata->>'state', '')
  );

update entities e set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _universal_merge_pairs mp join entities d on d.id = mp.dupe_id where e.id = mp.canonical_id;

delete from donations d_dupe using donations d_can, _universal_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _universal_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _universal_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _universal_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

update donations set donor_id = mp.canonical_id from _universal_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _universal_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _universal_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _universal_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _universal_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _universal_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _universal_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _universal_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _universal_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _universal_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _universal_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _universal_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _universal_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _universal_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _universal_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from entities where id in (select dupe_id from _universal_merge_pairs);
drop table _universal_merge_pairs;
