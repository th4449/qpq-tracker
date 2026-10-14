-- 058_p7t15_cross_type_dedup.sql
--
-- Cross-type entity dedup. Every prior dedup migration partitioned
-- by entity type first, so duplicates that landed in different type
-- columns (most often a corporate stub miscategorized as 'person')
-- slipped through. This migration enumerates 26 explicit merge pairs
-- so that we keep tight control over the canonical-versus-dupe
-- decision in every cluster.
--
-- IMPORTANT scoping decision: this migration does NOT merge
-- corporate-PAC pairs (e.g. "Amazon" the organization and
-- "Amazon PAC" the PAC). Under FEC law those are legally distinct
-- entities, and the editorial framing on this site says corporate
-- PACs give on behalf of their parent (comment reworded 2026-09-23). A
-- follow-on migration (059) stamps instrument_of edges to link
-- the two without merging.
--
-- Merge buckets:
--   (a) 19 person-typed corporate / committee / PAC stubs created by
--       early FEC ingest. These have funder_-style internal_keys or
--       fec_candidate_cmte keys; the canonical is the proper org or
--       PAC row that already exists. The "Banks" cluster (BANKS PAC
--       vs Jim Banks the Indiana senator) is intentionally excluded
--       because the person row is a real legislator with bioguide
--       B001299.
--   (b) 6 organization+think_tank pairs where regulations.gov ingest
--       created a stub organization row alongside a richer
--       think_tank row that already carries the EIN. Canonical is
--       the think_tank row.
--   (c) 1 organization stub that survived migration 055 because 055
--       was scoped to type='pac' only: the FAIRSHAKE organization
--       row at 0fa67552-... had zero inflows, while the canonical
--       Fairshake PAC at 3cdf9a85-... has 96 inflows of $467M from
--       Coinbase, Ripple, and AH Capital. The org stub is the cause
--       of the May 2026 user-visible bug where the entity profile
--       showed only small defense-PAC $5K inflows instead of the
--       crypto-industry money.

create temporary table _p7t15_merge_pairs (
  dupe_id uuid not null,
  canonical_id uuid not null,
  note text
);

insert into _p7t15_merge_pairs (dupe_id, canonical_id, note) values
  -- (a) Person-typed corporate / committee / PAC stubs
  ('2e7a80ca-2e43-4fc3-9284-753dbaa79d64', 'bd15d626-c5f4-4ec5-801b-b1787c23d190', 'person-typed 2023 Senators Classic Committee stub -> organization'),
  ('25aa4b81-4849-4b59-ad1e-cf6accea6186', 'a534aa22-ae66-4a46-b978-e91ed0aa7ebf', 'person-typed Alabama Peanut Producers PAC stub -> pac'),
  ('2baef32e-73f9-4fba-96ef-a96e9337be64', '037f7394-ad60-44dc-83b6-3e99226d82eb', 'person-typed Alaskans for Dan Sullivan stub -> pac'),
  ('617a4e1e-da07-4c98-abc4-3e4d3594fe0c', '2db65a64-2b64-4869-9e1f-93b2d7b84c10', 'person-typed BWX Technologies PAC stub -> pac'),
  ('06d7bf9e-556a-436f-8c83-3e5acc700d35', '504c07e1-b70c-4f80-be1d-965580450551', 'person-typed Chevron Corporation funder stub -> organization'),
  ('18e05f9d-4b2a-4242-8297-d14e6cfe11c4', 'c944691e-a499-4ff3-82d4-5f761bfecdda', 'person-typed DonorsTrust funder stub -> think_tank'),
  ('1f833626-6532-4c02-80e4-c5c6943ecec0', '9df28ae7-886a-49e2-8b26-84130977d45e', 'person-typed Emmer Majority Builders stub -> pac'),
  ('d44f02aa-0c0f-41bb-b04e-b9beb5286f92', '3b57d39e-ac1f-44cb-aa7e-e80908bb9545', 'person-typed ExxonMobil Corporation funder stub -> organization'),
  ('1f08aa0f-e5fe-4404-9833-2082c2c74480', '3b355c6a-8c33-4e40-94ae-c936e090fa1e', 'person-typed HCA Healthcare Good Government Fund stub -> pac'),
  ('79e5909d-16ca-4e6e-961f-00646a471a76', '992480a8-b0d0-4d06-9c91-319c089cbcc0', 'person-typed Illinois Nevada 2023 Fund stub -> pac'),
  ('dc007b97-19f3-462a-9375-b1c525154f9f', 'aeb5863a-533d-42ec-be85-dea2789dc98a', 'person-typed JPMorgan Chase funder stub -> organization (PAC row stays separate)'),
  ('825081c4-86a7-45cb-8265-719a85089eef', '38e2bb7b-42a1-4aef-971b-1880ef49af77', 'person-typed Microsoft funder stub -> Microsoft Corporation organization'),
  ('e7eb3465-305b-477d-92c7-b4ef4f810859', 'cfdefba0-46a8-40fb-b69f-d8dcc6528655', 'person-typed Nat Assoc Convenience Stores PAC stub -> pac'),
  ('60725714-99ca-46a6-88e2-228872c6a9d9', '4c31bf9a-2ad7-4280-9a1b-bbba353aa055', 'person-typed Nat Assoc REIT PAC stub -> pac'),
  ('96602b75-05a2-48b6-ba6e-784418dd9b71', '9ab338bb-9fe6-496d-9ae6-eae84114eec4', 'person-typed Prairie PAC stub -> pac'),
  ('46a9dbc3-9113-4904-b5e5-ee3e1ae5d17a', '87bb9030-0aae-4124-8b05-3a749d40adb7', 'person-typed Scalise Leadership Fund stub -> pac'),
  ('ab7987e9-c96d-47bf-9535-dfae002bb6d6', '7015b9ad-e856-47c2-b3c7-90d98a42449b', 'person-typed Sixteen Thirty Fund stub -> organization'),
  ('6a2a81d8-7885-4ec5-8876-9ed8c0a42b9e', '008a98b7-fe14-4420-9e5b-4ae91ef1f384', 'person-typed United Healthcare stub -> organization'),
  ('b6116267-707e-4f7b-baf6-d1b158d630f7', '35c48824-ba1a-4993-927a-6ce172aba4ad', 'person-typed Visa PAC stub -> pac'),
  -- (b) Organization stubs masking real think_tank rows (regs.gov ingest created the org row)
  ('25fdec92-104e-479e-bd5c-0d677a604ec1', 'c2c5f575-a4ae-4b1f-87a4-5eb58757b607', 'regs-org Center for American Progress stub -> think_tank'),
  ('06347ee5-d822-4855-b7d1-501e7b474215', '299bd1fa-5daa-4200-a5b9-206af8fa6012', 'regs-org Center on Budget and Policy Priorities stub -> think_tank'),
  ('9c9ad678-aaac-46ef-9335-af1ad90d9e77', '4f15c8a9-aff4-4695-85a6-44a63d013842', 'regs-org Chamber of Digital Commerce stub -> think_tank'),
  ('e773ec2d-c75a-46cf-9b96-e582ca5ed0b1', '661bdd3e-ba99-4f0c-8331-4c7866c88294', 'lda-client COIN CENTER stub -> think_tank (Coin Center)'),
  ('89299290-f358-44ec-abfb-3fc36758c108', '1e3d9e65-a7ca-45e7-a939-1ebea2cd3c59', 'regs-org Competitive Enterprise Institute stub -> think_tank'),
  ('85c5e8a2-64f7-4a4f-bb07-ca5fa2a1e6ee', '7218307c-2901-406a-8bdf-a5695564e646', 'regs-org Urban Institute stub -> think_tank'),
  -- (c) Surviving Fairshake organization stub that migration 055 missed (055 was type='pac' only)
  ('0fa67552-b7df-4edf-886b-a643e9c5d682', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', 'organization-typed FAIRSHAKE stub -> Fairshake PAC');

-- Merge external_ids json from dupe into canonical
update entities e
set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _p7t15_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Delete conflict-causing donation rows before repointing FKs.
-- These match the partial unique index on (donor_id, recipient_id, amount, date).
delete from donations d_dupe using donations d_can, _p7t15_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _p7t15_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

-- Delete conflict-causing relationship rows before repointing.
delete from relationships r_dupe using relationships r_can, _p7t15_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _p7t15_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id
  and r_dupe.relationship_type = r_can.relationship_type;

-- Repoint every foreign key pointing at the duplicate.
update donations set donor_id = mp.canonical_id from _p7t15_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _p7t15_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _p7t15_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _p7t15_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _p7t15_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _p7t15_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _p7t15_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

-- Finally, remove the duplicate entity rows.
delete from entities where id in (select dupe_id from _p7t15_merge_pairs);

drop table _p7t15_merge_pairs;
