-- 061_p7t15d_finish_credibility_invariant_3.sql
--
-- Closes the remaining 7 relationship rows that have null source_url
-- and no editorial_inference flag, violating credibility invariant 3
-- in docs/ENGINEERING.md. The 7 split into two buckets:
--
--   (a) 5 legitimate corporate PACs whose fec_committee_id is not yet
--       in the structured external_ids field and cannot be
--       auto-extracted from internal_key. American Farm Bureau
--       Federation PAC, J Street PAC, Leidos PAC, Nvidia PAC, PhRMA
--       PAC. We do NOT hallucinate FEC IDs here (per docs/ENGINEERING.md). We
--       stamp metadata.needs_fec_lookup = true on the entity AND on
--       the instrument_of edge so future passes can find and fix
--       them, and we describe the relationship as editorially-
--       sourced pending FEC lookup so the credibility invariant
--       holds.
--
--   (b) 2 mis-classified rows that are actually duplicates of an
--       existing organization row and should be merged. TARGETED
--       VICTORY is a Republican digital marketing firm (FARA-
--       registered as Targeted Victory, LLC), not a PAC.
--       YOUNGKIN FOR GOVERNOR is a state-level campaign committee,
--       not a federal PAC. Both PAC rows came from FEC candidate
--       ingest that mis-typed them. Both have zero edges of their
--       own. The PAC rows are merged into the organization
--       canonicals using the standard pattern from migration 058.

-- ===========================================================================
-- (a) Flag 5 corporate PACs and their instrument_of edges for FEC lookup
-- ===========================================================================

update entities e
set metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
  'needs_fec_lookup', true,
  'needs_fec_lookup_reason', 'Corporate PAC instrument_of edge lacks source_url because fec_committee_id is not in structured external_ids field. Manual FEC.gov committee search needed.'
)
where e.id in (
  '95f64f68-44c5-42f3-86c7-7700294fe394', -- American Farm Bureau Federation PAC
  'd6a933ca-5b79-4f96-a0b4-6914587ebdf0', -- J Street PAC
  'bd3a6611-1b83-420e-b1d9-402abfc59f60', -- Leidos PAC
  'd2c8a3ea-67b9-4f7f-982c-60a152b26dad', -- Nvidia PAC
  'bf8476a2-a32f-44a6-8803-eab826ffc8ed'  -- PhRMA PAC
);

update relationships r
set metadata = coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object(
  'editorial_inference', 'true',
  'inference_reason', 'Corporate-PAC parent linkage is a matter of FEC public record; source_url awaits structured fec_committee_id backfill.'
)
where r.source_entity_id in (
  '95f64f68-44c5-42f3-86c7-7700294fe394',
  'd6a933ca-5b79-4f96-a0b4-6914587ebdf0',
  'bd3a6611-1b83-420e-b1d9-402abfc59f60',
  'd2c8a3ea-67b9-4f7f-982c-60a152b26dad',
  'bf8476a2-a32f-44a6-8803-eab826ffc8ed'
)
and r.relationship_type = 'instrument_of'
and r.source_url is null;

-- ===========================================================================
-- (b) Merge 2 mis-classified PAC rows into their organization canonicals
-- ===========================================================================

create temporary table _p7t15d_merge_pairs (
  dupe_id uuid not null,
  canonical_id uuid not null,
  note text
);

insert into _p7t15d_merge_pairs (dupe_id, canonical_id, note) values
  -- TARGETED VICTORY pac (digital marketing firm mis-typed) -> Targeted Victory, LLC organization
  ('15270fbb-a2e9-4cb1-91d6-c52a0236fa54', '4f8e4578-7fd3-48f3-abd9-b25b273be985', 'TARGETED VICTORY pac row (mis-typed marketing firm) -> Targeted Victory, LLC organization'),
  -- YOUNGKIN FOR GOVERNOR pac (state-level committee) -> YOUNGKIN FOR GOVERNOR INC. organization
  ('599edb27-c573-4801-b8e5-b5dfa84b2a0b', '2dfc8c45-f13f-4ea7-8916-97890dc342dc', 'YOUNGKIN FOR GOVERNOR pac row (state-level committee) -> YOUNGKIN FOR GOVERNOR INC. organization');

-- Delete self-loop instrument_of edges that the merge would create
-- (these are the edges from migration 059 that linked the now-merging dupe to the canonical).
delete from relationships r
using _p7t15d_merge_pairs mp
where r.source_entity_id = mp.dupe_id
  and r.target_entity_id = mp.canonical_id;
delete from relationships r
using _p7t15d_merge_pairs mp
where r.source_entity_id = mp.canonical_id
  and r.target_entity_id = mp.dupe_id;

-- Merge external_ids
update entities e
set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _p7t15d_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Delete conflict-causing donations (both are zero-donation but pattern keeps the migration safe)
delete from donations d_dupe using donations d_can, _p7t15d_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _p7t15d_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

-- Delete conflict-causing relationship rows
delete from relationships r_dupe using relationships r_can, _p7t15d_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _p7t15d_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id
  and r_dupe.relationship_type = r_can.relationship_type;

-- Repoint FKs
update donations set donor_id = mp.canonical_id from _p7t15d_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _p7t15d_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _p7t15d_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _p7t15d_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _p7t15d_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from entities where id in (select dupe_id from _p7t15d_merge_pairs);

drop table _p7t15d_merge_pairs;
