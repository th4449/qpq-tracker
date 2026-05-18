-- 069_p7t23_org_dedup_post_normalize.sql
--
-- After migration 068 title-cased 4,602 all-uppercase organization
-- names, 84 duplicate clusters emerged where the newly-normalized
-- row collided with an already-canonical mixed-case row. Standard
-- merge pattern from migration 052 — pick canonical by external_id
-- richness and edge count, repoint references, delete duplicates.

create temporary table _p7t23_pairs as
with normalized as (
  select e.id, e.name, e.external_ids, e.metadata,
    lower(trim(e.name)) as nname,
    (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id) as edges,
    case
      when e.external_ids->>'fec_committee_id' is not null then 4
      when e.external_ids->>'fec_candidate_id' is not null then 3
      when e.external_ids->>'cik' is not null then 2
      when e.external_ids != '{}'::jsonb then 1
      else 0
    end as id_strength,
    -- Prefer rows that were NOT normalized in 068 (the pre-existing
    -- canonical) so we keep the longer-standing identity.
    case when e.metadata->>'name_normalized_in' = '068' then 0 else 1 end as canonical_seniority
  from entities e
  where e.type = 'organization' and length(e.name) >= 3
),
clusters as (
  select nname from normalized
  group by nname having count(*) > 1
),
ranked as (
  select n.id, n.nname, n.edges, n.id_strength, n.canonical_seniority,
    row_number() over (
      partition by n.nname
      order by n.canonical_seniority desc, n.id_strength desc, n.edges desc, n.id
    ) as rk
  from normalized n
  join clusters c on c.nname = n.nname
)
select r2.id as dupe_id, r1.id as canonical_id
from ranked r1
join ranked r2 on r1.nname = r2.nname
where r1.rk = 1 and r2.rk > 1;

-- Merge external_ids
update entities e
set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _p7t23_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Pre-empt conflict deletes on donations (both unique indexes)
delete from donations d_dupe using donations d_can, _p7t23_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _p7t23_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _p7t23_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date
  and d_dupe.metadata->>'fec_transaction_id' = d_can.metadata->>'fec_transaction_id'
  and d_dupe.metadata->>'fec_transaction_id' is not null;
delete from donations d_dupe using donations d_can, _p7t23_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date
  and d_dupe.metadata->>'fec_transaction_id' = d_can.metadata->>'fec_transaction_id'
  and d_dupe.metadata->>'fec_transaction_id' is not null;

-- Pre-empt conflict deletes on relationships
delete from relationships r_dupe using relationships r_can, _p7t23_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _p7t23_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id
  and r_dupe.relationship_type = r_can.relationship_type;

-- Repoint FKs
update donations set donor_id = mp.canonical_id from _p7t23_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _p7t23_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _p7t23_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _p7t23_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _p7t23_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _p7t23_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _p7t23_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _p7t23_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _p7t23_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _p7t23_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _p7t23_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _p7t23_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _p7t23_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _p7t23_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _p7t23_pairs mp where votes.member_entity_id = mp.dupe_id;

-- Self-loop cleanup
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _p7t23_pairs);

delete from entities where id in (select dupe_id from _p7t23_pairs);

drop table _p7t23_pairs;
