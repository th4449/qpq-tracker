-- 221_tx_tec_identity_cleanup.sql
--
-- Data center study, Texas (DC-7 TX follow-up, 2026-10-20). Cleanup after
-- the identity repair in scripts/ingest/tx-tec-contributions.js.
--
-- WHAT WAS WRONG. The entities table allows one row per (lower(name), type).
-- When the 2026-10-14 TEC load created a donor or filer whose name was
-- already taken, upsertEntity's unique-violation fallback returned the
-- existing row, so Texas money was attached by name alone:
--   Sen. Nathan Johnson's 140 contributions ($1.44M) to a Missoula, Montana
--   FEC donor; Rep. Chris Turner's 65 ($687K) to an Arlington, Virginia one;
--   Rep. Ana Hernandez's to a Palm City, Florida one; J. Rhett Bennett's
--   (Black Mountain) to a Delray Beach, Florida "John Bennett".
-- A second, milder path ("same name, placed in Texas") had adopted 523
-- existing person rows without checking the city.
--
-- THE REPAIR (script, run 2026-10-20 against the Oct 20 TEC export). A TEC
-- person shares an existing entity only when name, city and state all agree;
-- otherwise it gets its own entity named "<name> (<city, state>)" for donors
-- or "<name> (Texas House|Texas Senate|...)" for filers. 588 rows moved to a
-- new donor and 282 to a new recipient; 535 existing rows were adopted on a
-- city-and-state match (metadata.tec_identity_match); 266 names were
-- disambiguated. Every moved row keeps donor_identity_prior_entity /
-- recipient_identity_prior_entity in its metadata. Before the run every
-- tx_tec row and every entity they touched was copied to
-- qpq_tx_tec_backup_20261020_donations / _entities (RLS on, no policies).
--
-- THIS MIGRATION
--   1. Merges the empty "Rhett Bennett" row into J. Rhett Bennett (the
--      identity override moved its rows) and documents both data center
--      executives the 2026-10-20 run added (Bennett, Andrew Schaap).
--   2. Drops TEC employer rollups (migration 172) from entities that no
--      longer carry any tx_tec donor row (e.g. the Florida "John Bennett"),
--      and recomputes them for every person who does.
--   3. Labels the 18 organization and committee rows the TEC rows share by
--      name with an earlier record; all 18 agree on state with the filing
--      (Texas businesses and campaigns, the Chickasaw Nation in Oklahoma,
--      Centene's PAC in Missouri).

begin;

-- 1 ---------------------------------------------------------------------------
select merge_entity_into('edec4fa4-2e48-4d8a-8889-c7be5d972bda', '3fa0a485-ee71-4056-af89-721100369c2d',
  'migration 221: "Rhett Bennett" (Fort Worth; TEC employer Black Mountain, occupation CEO) is J. Rhett Bennett, founder and CEO of Black Mountain (https://blackmountainenergy.com/our-team/rhett-bennett/); his rows moved under the 2026-10-20 identity override');

update entities
set description = 'Founder and chief executive of Black Mountain (Fort Worth), whose $10 billion hyperscale data center site plan Fort Worth approved in August 2026. Files on Texas campaign reports as "Bennett, John" and "Bennett, Rhett" (employer Black Mountain).',
    sectors = (select array_agg(distinct s) from unnest(coalesce(sectors, '{}'::text[]) || '{tech_ai,utilities}'::text[]) s),
    metadata = metadata || jsonb_build_object(
      'study_role', 'payer_executive',
      'description_source', 'https://blackmountainenergy.com/our-team/rhett-bennett/',
      'identity_sources', jsonb_build_array(
        'https://blackmountainenergy.com/our-team/rhett-bennett/',
        'https://www.houstonchronicle.com/politics/texas/article/greg-abbott-donors-data-centers-22331020.php',
        'https://fortworthreport.org/2026/08/25/fort-worth-oks-10b-data-center-site-plan-with-more-green-space-distance-from-homes/'))
where id = '3fa0a485-ee71-4056-af89-721100369c2d';

update entities
set description = 'Chief executive officer and board member of Aligned Data Centers (Dallas).',
    sectors = (select array_agg(distinct s) from unnest(coalesce(sectors, '{}'::text[]) || '{tech_ai}'::text[]) s),
    metadata = metadata || jsonb_build_object('study_role', 'payer_executive', 'description_source', 'https://aligneddc.com/leadership/')
where external_ids->>'internal_key' = 'tec:person:SCHAAP_ANDREW_DALLAS';

-- 2 ---------------------------------------------------------------------------
update entities e
set metadata = e.metadata - 'tec_employers' - 'tec_occupations'
where (e.metadata ? 'tec_employers' or e.metadata ? 'tec_occupations')
  and not exists (select 1 from donations d where d.donor_id = e.id and d.metadata->>'source' = 'tx_tec');

with agg as (
  select d.donor_id,
         array_remove(array_agg(distinct nullif(btrim(d.metadata->>'tec_contributor_employer'), '')), null) as employers,
         array_remove(array_agg(distinct nullif(btrim(d.metadata->>'tec_contributor_occupation'), '')), null) as occupations
  from donations d
  where d.metadata->>'source' = 'tx_tec'
  group by d.donor_id
)
update entities e
set metadata = e.metadata || jsonb_build_object('tec_employers', to_jsonb(a.employers), 'tec_occupations', to_jsonb(a.occupations))
from agg a
where a.donor_id = e.id and e.type = 'person';

-- 3 ---------------------------------------------------------------------------
update entities
set metadata = metadata || jsonb_build_object('tec_identity_match', 'same name, and the same state, as the TEC filing (organization or committee; migration 221)')
where id in (
  '6a970070-a380-4b8e-b08a-bb44b1e06472', 'e562d361-816e-472d-8391-d449112130c4', '7ae669a0-6cc3-4164-99bd-caf3a6aef8df',
  '97abdf34-0605-45c6-9be2-2f10b93ec6ec', 'c9af629e-51c7-4b30-aab0-d35993eec29f', 'ee6f582a-61bb-42cf-b913-cc1310986163',
  '26c12767-b1d5-4729-ba4a-6626c02a9340', '47849089-7325-4b7d-94d9-ebb189964772', '1c604039-d568-4d0e-9211-c33429d62566',
  '980ab27f-c9b6-4a60-95b6-e73c462ffaa5', '30d434ce-0ff1-4892-a67e-52e231b708fd', '9707aca3-6b99-4ecb-8f29-43043fadc061',
  '0e5b7e7b-b738-43f0-8301-956119b40009', '4f13f2ff-1a86-47cb-b648-29a486874427', '274d2fe3-8343-4bba-8458-4f609e9ee546',
  '3eec2749-a9cb-4aaa-89ec-eb9d2392e895', '9ffbb56b-4e1c-49b9-995e-c83ffd086c57', 'f3a1aa63-4e2c-4c4e-a7be-e2f3d3d9b9e1')
  and not (metadata ? 'tec_identity_match');

commit;
