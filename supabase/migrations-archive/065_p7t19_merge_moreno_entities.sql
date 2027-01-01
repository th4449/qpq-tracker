-- 065_p7t19_merge_moreno_entities.sql
--
-- Three Bernie Moreno entity rows surface as separate nodes when a
-- user lands on his profile. They are all the same person at
-- different points in his record:
--   22c4448a — Bernie Moreno (canonical; fec_candidate_id S4OH00192,
--              bioguide S434, $40.6M of IE/PAC inflows)
--   0b11e711 — "Sen. Moreno, Bernie [R-OH]" (bioguide M001242 from a
--              congress.gov ingest pass that mis-keyed his Senate
--              tenure under a different bioguide)
--   d3fe8102 — "MORENO, BERNIE" (FEC contributor row for his personal
--              donations to other campaigns before/during his run;
--              ~$4.5M of personal outflows)
--
-- Standard merge pattern from migration 058. Canonical wins on
-- (a) richer external_ids, (b) longer edge inventory, (c) sensible
-- name. The other two collapse into it.

create temporary table _p7t19_merge_pairs (
  dupe_id uuid not null,
  canonical_id uuid not null,
  note text
);

insert into _p7t19_merge_pairs (dupe_id, canonical_id, note) values
  ('0b11e711-a1af-4680-b93d-19ec89b2a6cc',
   '22c4448a-da80-497d-9b61-eff27185b4a2',
   'Sen. Moreno, Bernie [R-OH] (bioguide M001242) -> Bernie Moreno canonical'),
  ('d3fe8102-154e-4e77-9937-496398538340',
   '22c4448a-da80-497d-9b61-eff27185b4a2',
   'MORENO, BERNIE (personal-donor FEC row) -> Bernie Moreno canonical');

update entities e
set external_ids = e.external_ids || coalesce(d.external_ids, '{}'::jsonb)
from _p7t19_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

delete from donations d_dupe using donations d_can, _p7t19_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _p7t19_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _p7t19_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _p7t19_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id
  and r_dupe.relationship_type = r_can.relationship_type;

update donations set donor_id = mp.canonical_id from _p7t19_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _p7t19_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _p7t19_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _p7t19_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _p7t19_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _p7t19_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _p7t19_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from entities where id in (select dupe_id from _p7t19_merge_pairs);

drop table _p7t19_merge_pairs;
