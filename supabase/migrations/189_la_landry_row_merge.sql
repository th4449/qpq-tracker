-- 189_la_landry_row_merge.sql
--
-- Migration 186 meant to attach the Louisiana filer key to Gov. Jeff
-- Landry's existing row (31ac92ff, the OPM Plum Book row: governors sit on
-- the Advisory Council on Historic Preservation), but its guard only set the
-- key on rows whose internal_key was empty, and that row already carried
-- plum_individual:163001. The fallback insert then created a second person
-- row, "Jeff Landry (Louisiana)" (81461ca7), keyed la_ethics_filer:CAN991431,
-- and the Louisiana ingest attached 1,713 donation rows and the HB 827
-- signature edge to it. This folds the newcomer back onto the original: the
-- Plum row keeps its key and gains the filer key as an alias (which
-- upsertEntity resolves through the index from migration 188), donations
-- and relationships are repointed, and the duplicate is deleted.
-- scripts/ingest/la-ethics-contributions.js already resolves Landry to the
-- original row through RECIPIENTS.entity_id when the key is not found.

begin;

update entities
set external_ids = external_ids || jsonb_build_object('internal_key_aliases', coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["la_ethics_filer:CAN991431"]'::jsonb, 'la_ethics_filer_can_id', 'CAN991431', 'la_ethics_filer_number', '1625'),
    metadata = metadata || jsonb_build_object('state', 'LA', 'la_ethics_filer_can_id', 'CAN991431', 'la_ethics_filer_number', '1625', 'la_ethics_office', 'Governor of Louisiana', 'la_ethics_party', 'Republican', 'data_center_study', true, 'merged_in', '189'),
    description = coalesce(description, 'Governor of Louisiana (Republican, 2024-); Attorney General 2016-2024. Signed HB 827 as Act 730 of 2024 on June 19, 2024. Louisiana Ethics Administration filer CAN991431.')
where id = '31ac92ff-5dc9-4120-b074-8ea998487ea6';

update donations set recipient_id = '31ac92ff-5dc9-4120-b074-8ea998487ea6' where recipient_id = '81461ca7-a622-4d21-9b75-d14753ec43e8';
update donations set donor_id = '31ac92ff-5dc9-4120-b074-8ea998487ea6' where donor_id = '81461ca7-a622-4d21-9b75-d14753ec43e8';

update relationships r set source_entity_id = '31ac92ff-5dc9-4120-b074-8ea998487ea6'
where r.source_entity_id = '81461ca7-a622-4d21-9b75-d14753ec43e8'
  and not exists (select 1 from relationships x where x.source_entity_id = '31ac92ff-5dc9-4120-b074-8ea998487ea6' and x.relationship_type = r.relationship_type and coalesce(x.target_outcome_id::text, '') = coalesce(r.target_outcome_id::text, '') and coalesce(x.target_entity_id::text, '') = coalesce(r.target_entity_id::text, ''));
delete from relationships where source_entity_id = '81461ca7-a622-4d21-9b75-d14753ec43e8' or target_entity_id = '81461ca7-a622-4d21-9b75-d14753ec43e8';

delete from entities where id = '81461ca7-a622-4d21-9b75-d14753ec43e8'
  and not exists (select 1 from donations d where d.donor_id = '81461ca7-a622-4d21-9b75-d14753ec43e8' or d.recipient_id = '81461ca7-a622-4d21-9b75-d14753ec43e8');

commit;
