-- 123_orgshaped_person_committee_retype.sql
--
-- STAGE 2 of the org-shaped-person cleanup.
--
-- ~936 entity rows carry type='person' while holding an organisation-shaped
-- name (897 with money, $95.8M total). This migration handles ONLY the
-- subset where a decisive identifier settles the question and the fix is a
-- pure retype that moves nothing: rows carrying external_ids->>'fec_committee_id'
-- that do NOT correspond to any existing non-person row.
--
-- The scoping note that matters, because the original plan assumed otherwise:
-- 12 person rows carry an fec_committee_id, but only 3 of them are retypes.
-- The other 9 already have a committee twin and are therefore MERGES, handled
-- in 124 — a blind `update entities set type='pac' where external_ids ?
-- 'fec_committee_id'` would have aborted on 3 name collisions against
-- entities_name_type_unique (lower(name), type) and, worse, silently created
-- a SECOND pac row for 6 committees whose twin is stored under a different
-- name, splitting each committee's money across two rows with no error.
--
-- Twin detection has to look at two key shapes. The committee's own row
-- usually stores the id as external_ids->>'internal_key' = 'fec_committee:<id>',
-- not as fec_committee_id. Note that this key is NOT a reliable identity
-- claim on its own: for C00797670 (AIPAC) the ingest stamped it onto 26 rows,
-- 24 of which are individual human contributors to that committee, so it reads
-- as provenance ("sourced from this committee's filing") there rather than
-- identity. The guard below therefore requires the key to be held by exactly
-- one row before treating it as decisive, and 124 excludes C00797670 entirely.
--
-- Idempotent: after the first run these rows are type='pac', so the
-- type='person' predicate matches nothing.

update entities e
set type = 'pac',
    updated_at = now()
where e.type = 'person'
  and e.external_ids ? 'fec_committee_id'
  -- No other row claims this committee, under either key shape.
  and not exists (
    select 1 from entities x
    where x.id <> e.id
      and (x.external_ids->>'fec_committee_id' = e.external_ids->>'fec_committee_id'
           or x.external_ids->>'internal_key' = 'fec_committee:' || (e.external_ids->>'fec_committee_id'))
  )
  -- Retyping must not collide with entities_name_type_unique (lower(name), type).
  and not exists (
    select 1 from entities y
    where y.type = 'pac' and lower(y.name) = lower(e.name)
  );

-- Expected effect on first run (verified against production 2026-07-27):
--   NC RED        C00768085
--   TEAM HAGERTY  C00718627
--   TEAM KATIE    C00823930
