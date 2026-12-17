-- 215_dc1_block8_candidate_person_rows.sql
--
-- DC-1 block 8, held out of migration 209 and run on its own (2026-10-15).
-- One canonical person row per federal candidate whose principal or
-- authorized committee (metadata.fec_candidate_id, from the FEC bulk
-- candidate-committee linkage file) carries donation rows but has no person
-- row under that candidate id: 272 candidates (228 House, 40 Senate,
-- 4 President). Keyed fec_candidate:<id>, the key seed-fairshake-expenditures.js
-- and fec-crypto-pacs.js already use, so later Schedule E ingests resolve to
-- these rows instead of minting stubs.
--
-- Identity rule (208/209 and migration 150): a candidate is identified by the
-- FEC candidate id only, never by name. All 272 display names are already
-- carried by another person row, 266 of them FEC contributor records (a private
-- donor with the same name, or the candidate's own giving as a contributor,
-- which a name alone cannot tell apart). So no row is linked by name: each
-- candidate gets its own row, named "<display name> (FEC candidate <id>)", the
-- form scripts/ingest/fec-pac-outflows.js already uses when a candidate's
-- name is taken. A later merge onto an existing row needs evidence beyond the
-- name (bioguide, FEC id on that row).
--
-- Idempotent: candidates that already have a person row under their id are
-- excluded, and the name is unique per candidate id.

drop table if exists dc1_person_cands;
create table dc1_person_cands as
select distinct cid from (
  select external_ids->>'fec_candidate_id' as cid from entities where type = 'person' and external_ids->>'fec_candidate_id' is not null
  union all
  select metadata->>'fec_candidate_id' from entities where type = 'person' and metadata->>'fec_candidate_id' is not null
  union all
  select jsonb_array_elements_text(external_ids->'fec_candidate_ids') from entities where type = 'person' and jsonb_typeof(external_ids->'fec_candidate_ids') = 'array'
) u where cid is not null;
create index on dc1_person_cands (cid);

drop table if exists dc1_block8;
create table dc1_block8 as
select distinct on (c.metadata->>'fec_candidate_id')
  c.metadata->>'fec_candidate_id' cid, c.metadata->>'fec_candidate_display_name' display_name, c.metadata->>'fec_candidate_name' fec_name,
  c.metadata->>'fec_candidate_office' office, c.metadata->>'fec_candidate_state' st, c.metadata->>'fec_candidate_district' dist,
  c.metadata->>'fec_candidate_party' party, c.id cmte_id, c.name cmte_name
from entities c
where c.type = 'pac'
  and c.metadata->>'fec_candidate_id' is not null
  and c.metadata->>'fec_candidate_display_name' is not null
  and (exists (select 1 from donations d where d.recipient_id = c.id) or exists (select 1 from donations d where d.donor_id = c.id))
  and not exists (select 1 from dc1_person_cands pc where pc.cid = c.metadata->>'fec_candidate_id')
order by c.metadata->>'fec_candidate_id', c.metadata->>'fec_linkage_cycle' desc;

insert into entities (name, type, description, external_ids, metadata)
select
  case when exists (select 1 from entities e where lower(e.name) = lower(b.display_name) and e.type = 'person')
       then b.display_name || ' (FEC candidate ' || b.cid || ')'
       else b.display_name end,
  'person',
  'Federal candidate, ' || case b.office when 'H' then 'House' when 'S' then 'Senate' when 'P' then 'President' else coalesce(b.office, '') end
    || coalesce(' (' || b.st || case when nullif(b.dist, '') is not null and b.office = 'H' then '-' || b.dist else '' end || ')', ''),
  jsonb_build_object('internal_key', 'fec_candidate:' || b.cid, 'fec_candidate_id', b.cid),
  jsonb_build_object('source', 'fec_committee_candidate_map', 'created_via', 'dc1_candidate_canonical',
                     'fec_candidate_id', b.cid, 'fec_original_name', b.fec_name, 'display_name', b.display_name,
                     'name_collision_note', 'Another person row carries this name; identity here is the FEC candidate id only (migration 215).',
                     'principal_committee_entity_id', b.cmte_id, 'principal_committee_name', b.cmte_name,
                     'party', b.party, 'office', b.office, 'state', b.st, 'district', b.dist,
                     'description_source', 'https://www.fec.gov/data/candidate/' || b.cid || '/',
                     'description_source_label', 'FEC candidate page')
from dc1_block8 b
where not exists (select 1 from entities e where e.type = 'person' and e.external_ids->>'internal_key' = 'fec_candidate:' || b.cid)
on conflict (lower(name), type) do nothing;

drop table if exists dc1_block8, dc1_person_cands;
