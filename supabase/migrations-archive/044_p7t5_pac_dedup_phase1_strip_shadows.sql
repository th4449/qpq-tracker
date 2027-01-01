-- 044_p7t5_pac_dedup_phase1_strip_shadows.sql
--
-- P7-T5 Phase 1 of 3. Fix the systematic data corruption where
-- hand-curated `pac_<name>` seed rows carry a metadata.fec_id that
-- points to a totally different PAC's actual FEC committee number.
-- Verified examples discovered May 9, 2026:
--   AIPAC.metadata.fec_id    = C00104638  (actually Workers Party 1978)
--   UDP.metadata.fec_id      = C00798231  (actually Kirkmeyer for CO-08)
--   GenDyn.metadata.fec_id   = C00148080  (does not resolve)
--   Northrop.metadata.fec_id = C00078451  (actually General Dynamics)
--   Chevron.metadata.fec_id  = C00093054  (actually Walmart)
--   Raytheon.metadata.fec_id = C00109017  (actually AT&T)
--   J&J.metadata.fec_id      = C00110338  (actually American Crystal Sugar)
--   PhRMA.metadata.fec_id    = C00300376  (actually Doctors Company)
--   Humana.metadata.fec_id   = C00144766  (actually National Beer Wholesalers)
--
-- Rule applied: metadata.fec_id is stripped whenever
--   (a) it disagrees with the entity's own external_ids.fec_committee_id, or
--   (b) the entity has no external_ids.fec_committee_id and another entity
--       in the table holds that FEC ID, but the names are dissimilar
--       (pg_trgm similarity < 0.3 — clearly different committees), or
--   (c) no other entity holds that FEC ID and the entity has a proper
--       external_ids.fec_committee_id (the metadata one is junk).
--
-- Where the names ARE similar (real duplicate committees with same FEC ID),
-- the shadow gets promoted to external_ids.fec_committee_id instead.
--
-- Northrop Grumman gets a manual fix: its `pac_northrop` row is the
-- canonical entity for the relationships graph but had General Dynamics's
-- FEC ID. Set the correct value C00088591.

-- 1a. Manual fix: Northrop Grumman canonical (pac_northrop) had GD's FEC ID
update entities
set external_ids = external_ids || jsonb_build_object('fec_committee_id', 'C00088591'),
    metadata = metadata - 'fec_id'
where id = 'aa52f8a8-30fb-4d29-8bd0-d4d49d4f397a';

-- 1b. Promote shadow metadata.fec_id to external_ids.fec_committee_id
--     when another entity has the same FEC ID with a similar name.
update entities e
set external_ids = e.external_ids || jsonb_build_object('fec_committee_id', e.metadata->>'fec_id'),
    metadata = e.metadata - 'fec_id'
where e.type = 'pac'
  and e.metadata->>'fec_id' is not null
  and (e.external_ids->>'fec_committee_id') is null
  and exists (
    select 1 from entities other
    where other.id != e.id
      and (
        other.external_ids->>'fec_committee_id' = e.metadata->>'fec_id'
        or other.external_ids->>'internal_key' = 'fec_committee:' || (e.metadata->>'fec_id')
      )
      and similarity(lower(e.name), lower(other.name)) > 0.3
  );

-- 1c. Strip shadow metadata.fec_id when it conflicts with another
--     entity's actual FEC ID and the names are dissimilar.
update entities e
set metadata = e.metadata - 'fec_id'
where e.metadata->>'fec_id' is not null
  and exists (
    select 1 from entities other
    where other.id != e.id
      and (
        other.external_ids->>'fec_committee_id' = e.metadata->>'fec_id'
        or other.external_ids->>'internal_key' = 'fec_committee:' || (e.metadata->>'fec_id')
      )
      and similarity(lower(e.name), lower(other.name)) <= 0.3
  );

-- 1d. Strip shadow metadata.fec_id when it disagrees with the entity's
--     own external_ids.fec_committee_id (the proper one wins).
update entities
set metadata = metadata - 'fec_id'
where metadata->>'fec_id' is not null
  and external_ids->>'fec_committee_id' is not null
  and metadata->>'fec_id' != external_ids->>'fec_committee_id';

-- 1e. Strip shadow metadata.fec_id that doesn't resolve to any entity.
update entities e
set metadata = e.metadata - 'fec_id'
where e.metadata->>'fec_id' is not null
  and not exists (
    select 1 from entities other
    where other.id != e.id
      and (
        other.external_ids->>'fec_committee_id' = e.metadata->>'fec_id'
        or other.external_ids->>'internal_key' = 'fec_committee:' || (e.metadata->>'fec_id')
      )
  );

-- 1f. Strip duplicate shadow metadata.fec_id matching the proper one.
update entities
set metadata = metadata - 'fec_id'
where metadata->>'fec_id' is not null
  and external_ids->>'fec_committee_id' is not null
  and metadata->>'fec_id' = external_ids->>'fec_committee_id';
