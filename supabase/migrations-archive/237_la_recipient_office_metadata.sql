-- 237_la_recipient_office_metadata.sql
--
-- Louisiana office mapping, 2026-10-20 (DC-7 Louisiana follow-up). The
-- other 436 Louisiana filers got their office or committee type from
-- scripts/ingest/la-ethics-filer-offices.js (entity metadata
-- la_ethics_office / la_ethics_office_group). The 16 hand-mapped recipients
-- of scripts/ingest/la-ethics-contributions.js carry their office from the
-- script's RECIPIENTS directory, except four rows that the loader found
-- already existing and never patched:
--
--   Foster Campbell  d750d478  FEC contributor row, occupation "PUBLIC
--   Eric Skrmetta    aa28592d  SERVICE COMMISSIONER" / "PSC COMMISSIONER";
--   Julie Emerson    f1192464  "LOUISIANA HOUSE OF REPRESENTATIVES";
--                              migration 186 added the filer key only.
--   John E. Atkins   0452702a  FEC contributor row (Shreveport, employer
--                              Atco Investment Company, investor). The
--                              Louisiana loader's insert collided on the
--                              unique (lower(name), type) index and its
--                              fallback returned this row, so all 354 of
--                              the candidate's Louisiana rows sit here
--                              without the la_ethics_filer:CAN992989 key.
--                              Same person: EPI (May 13, 2026) describes
--                              the PSC District 5 candidate as principal and
--                              partner at Atco Investment Company LLC.
--
-- This sets the key on Atkins's row and the office text, party and
-- la_ethics_office_group on all four, matching the RECIPIENTS entries. The
-- 23 filers whose only Louisiana rows were refunds archived by migration 236
-- keep their entity rows (the archive points at them) with group 'none'.
-- Numbered 237 (235-239 assigned to the Louisiana / Pennsylvania session).

begin;

update entities e
set external_ids = case
      when coalesce(e.external_ids->>'internal_key', '') = '' and not exists (select 1 from entities x where x.external_ids->>'internal_key' = v.key and x.id <> e.id)
        then coalesce(e.external_ids, '{}'::jsonb) || jsonb_build_object('internal_key', v.key, 'la_ethics_filer_can_id', v.can_id, 'la_ethics_filer_number', v.filer)
      else coalesce(e.external_ids, '{}'::jsonb) || jsonb_build_object('la_ethics_filer_can_id', v.can_id, 'la_ethics_filer_number', v.filer)
    end,
    metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
      'state', 'LA', 'la_ethics_filer_can_id', v.can_id, 'la_ethics_filer_number', v.filer,
      'la_ethics_office', v.office, 'la_ethics_party', v.party, 'la_ethics_group', 'psc',
      'la_ethics_office_group', v.grp,
      'la_ethics_office_group_method', 'editorial keyword grouping of the office title filed on the candidate''s report cover (or the committee''s PAC-list size / report form); scripts/ingest/la-ethics-filer-offices.js',
      'data_center_study', true, 'la_ethics_office_set_in', '237')
from (values
  ('d750d478-a9e4-4218-a375-2009c259ae8d', 'la_ethics_filer:CAN990099', 'CAN990099', '179',  'Public Service Commissioner, District 5', 'Democratic', 'psc'),
  ('aa28592d-d7f8-4626-aa8b-fcb3bb5459c3', 'la_ethics_filer:CAN990676', 'CAN990676', '781',  'Public Service Commissioner, District 1', 'Republican', 'psc'),
  ('0452702a-5feb-4a00-bbd5-9002e933177b', 'la_ethics_filer:CAN992989', 'CAN992989', '3375', '2026 PSC District 5 candidate', 'Republican', 'psc')
) as v(id, key, can_id, filer, office, party, grp)
where e.id = v.id::uuid;

-- Emerson is in the HB 827 set, not the PSC set.
update entities
set metadata = metadata || jsonb_build_object(
      'state', 'LA', 'la_ethics_filer_number', '3622',
      'la_ethics_office', 'State Representative, District 39; chair, House Ways and Means (2024)',
      'la_ethics_party', 'Republican', 'la_ethics_group', 'leg', 'la_ethics_office_group', 'state_house',
      'la_ethics_office_group_method', 'editorial keyword grouping of the office title filed on the candidate''s report cover (or the committee''s PAC-list size / report form); scripts/ingest/la-ethics-filer-offices.js',
      'data_center_study', true, 'la_ethics_office_set_in', '237')
where id = 'f1192464-2e3f-432a-84de-f0b6fdb21b1e';

commit;
