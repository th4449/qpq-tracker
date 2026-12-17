-- 176_wi_cfis_candidate_name_collisions.sql
--
-- The first live run of scripts/ingest/wi-cfis-contributions.js (2026-10-14)
-- created person rows for Wisconsin candidates through upsertEntity, whose
-- duplicate-name fallback returns whatever person row already carries the
-- same name. Nine candidates landed on pre-existing FEC-contributor rows.
-- Checked by hand against those rows' FEC city/employer/occupation:
--
--   same person (keep the row, add the Sunshine key and metadata):
--     Christine M. Sinicki  (Milwaukee, "State of Wisconsin / legislator")
--     Eric Wimberger        (Green Bay, "State of Wisconsin / state senator")
--     Cory Tomczyk          (Mosinee, "State of Wisconsin / state senator")
--     Kelda Helen Roys      (Madison, Openhomes entrepreneur; the state senator)
--   strangers (new row named "<name> (Wisconsin)", money repointed):
--     David Steffen         (Emerald Hills CA, not employed; the Assembly
--                            Energy and Utilities chair is from Howard WI)
--     Jeffrey E Smith       (Columbia MO, JES Holdings)
--     Daniel Kelly          (Medford NJ; Wisconsin's is a Supreme Court candidate)
--     Chris Taylor          (Cincinnati OH; Wisconsin's is a Supreme Court candidate)
--     Jeff Wright           (Green Bay, Midwest Communications; the candidate
--                            is a Richland Center school superintendent)
--
-- The script now checks for a same-name person before creating one and
-- suffixes the state, so this cannot recur.

begin;

-- 1. Same person: attach the Sunshine key and candidate metadata.
update entities e
set external_ids = e.external_ids || jsonb_build_object('internal_key', v.key),
    metadata = e.metadata || jsonb_build_object('state', 'WI', 'wi_cfis_candidate_name', v.cand, 'wi_cfis_identity_note', 'FEC contributor row and Sunshine candidate judged the same person (migration 176)')
from (values
  ('78a34745-fee9-4c9b-b5ef-fdadd855c2ad', 'wi_cfis_candidate:christine-m-sinicki', 'Christine M. Sinicki'),
  ('84afe402-b9be-4454-8821-1ef2403cf02f', 'wi_cfis_candidate:eric-wimberger', 'Eric Wimberger'),
  ('af55a703-7858-4f8b-a8c4-3c52ea5fa5f9', 'wi_cfis_candidate:cory-tomczyk', 'Cory Tomczyk'),
  ('2eeeff05-9dd8-4ca9-a160-24e2d7835220', 'wi_cfis_candidate:kelda-helen-roys', 'Kelda Helen Roys')
) as v(id, key, cand)
where e.id = v.id::uuid and coalesce(e.external_ids->>'internal_key', '') = '';

-- 2. Strangers: a new person row per candidate, then repoint the rows.
create temp table wi_fix (old_id uuid, key text, cand text, new_id uuid) on commit drop;
insert into wi_fix (old_id, key, cand) values
  ('4adcd6df-182b-43e0-a604-3f1e3bc8a3ea', 'wi_cfis_candidate:david-steffen', 'David Steffen'),
  ('198b69a8-145c-42b4-8f51-c83ee5b4db60', 'wi_cfis_candidate:jeffrey-e-smith', 'Jeffrey E Smith'),
  ('fc1a960c-eb2f-4188-bc9a-3570fcc30505', 'wi_cfis_candidate:daniel-kelly', 'Daniel Kelly'),
  ('b8aaff18-feb1-4d8a-b2cd-570be1cf80fe', 'wi_cfis_candidate:chris-taylor', 'Chris Taylor'),
  ('c5204071-15bb-4047-aa6a-9dc86c37d20e', 'wi_cfis_candidate:jeff-wright', 'Jeff Wright');

insert into entities (name, type, description, external_ids, metadata)
select f.cand || ' (Wisconsin)', 'person',
       'Wisconsin candidate; committee reported to the Wisconsin Ethics Commission (see metadata). Row created by migration 176 after the first ingest attached this money to an unrelated FEC contributor of the same name.',
       jsonb_build_object('internal_key', f.key),
       jsonb_build_object('state', 'WI', 'wi_cfis_candidate_name', f.cand, 'source', 'migration_176')
from wi_fix f
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = f.key);

update wi_fix f set new_id = e.id from entities e where e.external_ids->>'internal_key' = f.key;

update donations d
set recipient_id = f.new_id
from wi_fix f
where d.recipient_id = f.old_id
  and d.metadata->>'source' = 'wi_cfis'
  and d.metadata->>'wi_cfis_candidate_name' = f.cand;

-- Carry the committee/office details from the repointed rows onto the new person rows.
update entities e
set metadata = e.metadata || coalesce((
  select jsonb_build_object('wi_cfis_committee_id', d.metadata->>'wi_cfis_recipient_committee_id', 'wi_cfis_committee_name', d.metadata->>'wi_cfis_recipient_name',
                            'wi_cfis_party', d.metadata->>'wi_cfis_recipient_party', 'wi_cfis_office', d.metadata->>'wi_cfis_office', 'wi_cfis_district', d.metadata->>'wi_cfis_district')
  from donations d where d.recipient_id = e.id and d.metadata->>'source' = 'wi_cfis' order by d.date desc limit 1), '{}'::jsonb)
from wi_fix f
where e.id = f.new_id;

commit;
