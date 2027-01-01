-- 052_p7t12_corporate_dedup.sql
--
-- P7-T12. Dedup duplicate organization-type entities by normalized
-- name. Same playbook as P7-T5 PAC dedup (migration 046) but for
-- type='organization'.
--
-- Strategy:
--   1. Cluster by normalized name: lowercase, strip suffixes like
--      INC/LLC/CORP/COMPANY/HOLDINGS/GROUP/PARTNERS/CAPITAL/LP/LLP/PLC,
--      replace punctuation with space.
--   2. For each cluster with 2+ rows, pick canonical = row with most
--      edges (donations + relationships count). Tie-break by having
--      external_ids populated.
--   3. Repoint all 15 foreign-key columns from each duplicate to its
--      canonical row.
--   4. Delete the duplicate rows.
--
-- Result: 161 duplicates merged, organization count went from 7,811
-- to 7,650. Major brands all consolidated (Boeing, Northrop,
-- Walmart, Pfizer, Apple, Microsoft, Merck, Visa, Block, Ripple Labs,
-- Coinbase, Inc. - though Coinbase Global and Coinbase Commerce
-- remain as distinct entities since they are legitimately separate
-- corporate rows).

create temporary table _org_merge_pairs as
with normalized as (
  select e.id, e.name, e.external_ids,
    trim(regexp_replace(
      regexp_replace(lower(e.name),
        '\.?\s*(inc|incorporated|llc|l\.l\.c\.|ltd|limited|corp|corporation|company|co|holdings|group|partners|capital|lp|llp|plc)\.?\s*$', '', 'g'),
      '[.,&\(\)/]+', ' ', 'g')) as nname,
    (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id) as edges,
    case when e.external_ids != '{}'::jsonb then 1 else 0 end as has_ext_ids
  from entities e
  where e.type = 'organization'
),
clusters as (
  select nname from normalized
  where nname != '' and length(nname) >= 3
  group by nname having count(*) > 1
),
ranked as (
  select n.id, n.name, n.nname, n.edges, n.has_ext_ids,
    row_number() over (
      partition by n.nname
      order by n.edges desc, n.has_ext_ids desc, n.id
    ) as rk
  from normalized n
  where n.nname in (select nname from clusters)
)
select
  r2.id as dupe_id,
  r2.name as dupe_name,
  r1.id as canonical_id,
  r1.name as canonical_name,
  r2.nname as cluster_key
from ranked r1
join ranked r2 on r1.nname = r2.nname
where r1.rk = 1 and r2.rk > 1;

-- Merge external_ids into the canonical row to preserve LDA codes etc.
update entities e
set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _org_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Repoint all 15 foreign-key columns
update donations set donor_id = mp.canonical_id from _org_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _org_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _org_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _org_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _org_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _org_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _org_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _org_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _org_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _org_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _org_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _org_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _org_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _org_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _org_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

-- Delete the duplicates
delete from entities where id in (select dupe_id from _org_merge_pairs);

drop table _org_merge_pairs;
