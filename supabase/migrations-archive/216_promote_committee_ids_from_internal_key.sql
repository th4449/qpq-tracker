-- 216_promote_committee_ids_from_internal_key.sql
--
-- DC-1 coverage fix (2026-10-15). 498 pac/organization rows carry their FEC
-- committee id only inside external_ids.internal_key ('fec_candidate_cmte:',
-- 'fec_committee:' or 'fec_pac:' + id), not in external_ids.fec_committee_id,
-- the field the committee->candidate map, the FEC reconciliation and the
-- loaders key on. Found through Jon Husted: HUSTED FOR SENATE (C00896019)
-- was never mapped to his person row, so the money-to-vote join could not
-- see it. (The parent session hit the same gap with Coca-Cola and McKesson.)
--
-- Promote the id into the structured field where it is unambiguous: no
-- pac row already holds that fec_committee_id (those 96 are twins, merged
-- separately in 217) and no other unpromoted row carries the same key (39
-- rows in such pairs, also left for 217). Additive only: nothing is deleted.
-- Afterwards run
--   node scripts/ingest/fec-committee-candidate-map.js --stamp-only
-- to stamp the newly keyed candidate committees with their candidate ids.

with k as (
  select e.id, substring(e.external_ids->>'internal_key' from 'C[0-9]{8}') cid
  from entities e
  where e.type in ('pac', 'organization')
    and e.external_ids->>'fec_committee_id' is null
    and e.external_ids->>'internal_key' ~ '^fec_(candidate_cmte|committee|pac):C[0-9]{8}$'
), ok as (
  select k.id, k.cid from k
  where not exists (select 1 from entities o where o.type = 'pac' and o.external_ids->>'fec_committee_id' = k.cid)
    and (select count(*) from k k2 where k2.cid = k.cid) = 1
)
update entities e
set external_ids = e.external_ids || jsonb_build_object('fec_committee_id', ok.cid),
    metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('fec_committee_id_promoted_in', '216')
from ok
where e.id = ok.id;
