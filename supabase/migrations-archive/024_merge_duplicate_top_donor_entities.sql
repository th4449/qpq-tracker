-- 024_merge_duplicate_top_donor_entities.sql
--
-- Merge duplicate top-donor entities so the outcome links from migrations
-- 022 and 023 actually surface in the donation_traceability view.
--
-- The audit found that several major-donor names had two entity rows
-- each, with donations attached to one and outcome relationships to the
-- other. Merging them reattaches everything to a single canonical row
-- and deletes the duplicate.
--
-- Pairs merged (loser -> winner):
--   Koch Industries person 50c4f91c   -> organization ffb3bb1c
--   Paul Singer       a3dc0cc0       -> 526a0e74
--   Andreessen Horowitz 81269e28     -> 5398dada
--
-- Robert Mercer has only one entity but no outcome relationships, so we
-- also add him to TCJA Extension and Loper Bright through his Mercer
-- Family Foundation's documented funding of Heritage, Federalist Society,
-- and similar conservative legal organizations.

-- 1. Koch Industries: person dup -> org canonical.
update donations set donor_id = 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c'
  where donor_id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';
update donations set recipient_id = 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c'
  where recipient_id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';
update relationships set source_entity_id = 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c'
  where source_entity_id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';
update relationships set target_entity_id = 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c'
  where target_entity_id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';
update entity_source_links set entity_id = 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c'
  where entity_id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';
delete from entities where id = '50c4f91c-d055-4d83-89ab-b8d4390e4bb3';

-- 2. Paul Singer: dup -> canonical.
update donations set donor_id = '526a0e74-0b5f-4ccb-a8bd-7bf130637403'
  where donor_id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
update donations set recipient_id = '526a0e74-0b5f-4ccb-a8bd-7bf130637403'
  where recipient_id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
update relationships set source_entity_id = '526a0e74-0b5f-4ccb-a8bd-7bf130637403'
  where source_entity_id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
update relationships set target_entity_id = '526a0e74-0b5f-4ccb-a8bd-7bf130637403'
  where target_entity_id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
update entity_source_links set entity_id = '526a0e74-0b5f-4ccb-a8bd-7bf130637403'
  where entity_id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
delete from entities where id = 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';

-- 3. Andreessen Horowitz: dup -> canonical.
update donations set donor_id = '5398dada-7dd5-460e-9176-6cb464eaeaa1'
  where donor_id = '81269e28-3ab1-4a93-a89b-3ca22e055963';
update donations set recipient_id = '5398dada-7dd5-460e-9176-6cb464eaeaa1'
  where recipient_id = '81269e28-3ab1-4a93-a89b-3ca22e055963';
update relationships set source_entity_id = '5398dada-7dd5-460e-9176-6cb464eaeaa1'
  where source_entity_id = '81269e28-3ab1-4a93-a89b-3ca22e055963';
update relationships set target_entity_id = '5398dada-7dd5-460e-9176-6cb464eaeaa1'
  where target_entity_id = '81269e28-3ab1-4a93-a89b-3ca22e055963';
update entity_source_links set entity_id = '5398dada-7dd5-460e-9176-6cb464eaeaa1'
  where entity_id = '81269e28-3ab1-4a93-a89b-3ca22e055963';
delete from entities where id = '81269e28-3ab1-4a93-a89b-3ca22e055963';

-- 4. Robert Mercer outcome links.
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url)
values
  ('b37a389b-1ee9-4224-9a0c-7dee93e9e320', '356a9be2-795e-4a07-b991-bdcd1c9d649e', 'advocated_for',
   'Robert Mercer through the Mercer Family Foundation funded organizations (Heritage, Cato, Mercatus) that lobbied for the Tax Cuts and Jobs Act and now its 2025 extension.',
   'https://en.wikipedia.org/wiki/Robert_Mercer'),
  ('b37a389b-1ee9-4224-9a0c-7dee93e9e320', 'd44e8bc6-191f-4584-abd4-219ae534234c', 'advocated_for',
   'Robert Mercer Mercer Family Foundation funded the Federalist Society and similar conservative legal organizations that pursued the litigation strategy resulting in Loper Bright v. Raimondo overturning Chevron deference.',
   'https://en.wikipedia.org/wiki/Robert_Mercer');
