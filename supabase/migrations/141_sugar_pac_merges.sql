-- 141_sugar_pac_merges.sql
--
-- Data-trap clearance for the Big Sugar paper (punchlist item 12), which said:
-- merge or state the split before quoting any sugar total. These three merge
-- groups are the committee-id-evidenced half; every pair below shares an FEC
-- committee id, so this is not name matching.
--
--   C00110338  AMERICAN CRYSTAL SUGAR COMPANY PAC — three rows, all carrying
--              internal_key fec_committee:C00110338 (Moorhead MN, same zip):
--              1e5d7c6e ($612.5K given, canonical) <- 3dd5c8cf ($485K),
--              744ec5a8 ($130K). Combined $1.2275M given.
--   C00081414  AMERICAN SUGAR CANE LEAGUE PAC — 664d2c9e (fec_committee_id
--              C00081414, $1.1915M, canonical) <- ae654733 (internal_key
--              fec_committee:C00081414, Thibodaux LA, $263.5K).
--   C00166348  SOUTHERN MINNESOTA BEET SUGAR COOPERATIVE PAC — 55733176
--              (internal_key, $113K, canonical by row count) <- dec0da4f
--              (fec_committee_id C00166348, $53K). The dupe's committee id
--              is carried onto the canonical by the external_ids merge.
--
-- Deliberately NOT merged, and why:
--   - AMALGAMATED SUGAR: C00326389 and C00326868 are different registered
--     committees (predecessor/successor), not duplicates.
--   - MICHIGAN SUGAR: C00384354 (growers) and C00189126 (company) are
--     different committees.
--   - AMERICAN SUGAR CANE LEAGUE OF USA PAC (fc4eb03f, $1K) carries no
--     identifier at all — name-only evidence, stays out per the standing rule.
--   - The ~28 Fanjul person rows. Their donation rows carry no employer/zip
--     metadata, so variant grouping needs per-row FEC verification, which is
--     queued behind the conduit re-ingest's use of the API budget. No Fanjul
--     per-person total is quotable until that pass lands.
--
-- Machinery is the 136 form: exact-duplicate donation pre-delete, repoints on
-- both donation directions, collision-safe relationship repoints,
-- destination-keyed pac_attribution collapse against idx_pac_attribution_dedup
-- plus interior path rewrite (the migration-140 lesson, done in the same
-- migration this time), anomalies uuid[] rewrite, external_ids absorbed with
-- canonical winning shared keys, dupes deleted last.
--
-- Idempotent: all statements key on dupe ids a first run deletes.

-- ── external_ids absorption ────────────────────────────────────────────────
update entities e
set external_ids = jsonb_build_object('fec_committee_id','C00110338') || coalesce(e.external_ids,'{}'::jsonb)
where e.id = '1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  and exists (select 1 from entities where id='3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec');

update entities e set external_ids = dup.external_ids || coalesce(e.external_ids,'{}'::jsonb)
from entities dup
where e.id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  and dup.id='ae654733-d9a6-4db9-b950-464ae6c3f193';

update entities e set external_ids = dup.external_ids || coalesce(e.external_ids,'{}'::jsonb)
from entities dup
where e.id='55733176-de2d-45b5-acc5-c548a6955e52'
  and dup.id='dec0da4f-2627-4231-9c13-5993ff7e4a78';

-- ── donations: exact-duplicate pre-delete, then repoint ───────────────────
delete from donations a using donations b
where a.donor_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995')
  and b.donor_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  and a.recipient_id=b.recipient_id and a.amount=b.amount and a.date=b.date;
delete from donations a using donations b
where a.donor_id='ae654733-d9a6-4db9-b950-464ae6c3f193'
  and b.donor_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  and a.recipient_id=b.recipient_id and a.amount=b.amount and a.date=b.date;
delete from donations a using donations b
where a.donor_id='dec0da4f-2627-4231-9c13-5993ff7e4a78'
  and b.donor_id='55733176-de2d-45b5-acc5-c548a6955e52'
  and a.recipient_id=b.recipient_id and a.amount=b.amount and a.date=b.date;
delete from donations a using donations b
where a.recipient_id='dec0da4f-2627-4231-9c13-5993ff7e4a78'
  and b.recipient_id='55733176-de2d-45b5-acc5-c548a6955e52'
  and a.donor_id=b.donor_id and a.amount=b.amount and a.date=b.date;

update donations set donor_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where donor_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995');
update donations set recipient_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where recipient_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995');
update donations set donor_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  where donor_id='ae654733-d9a6-4db9-b950-464ae6c3f193';
update donations set recipient_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  where recipient_id='ae654733-d9a6-4db9-b950-464ae6c3f193';
update donations set donor_id='55733176-de2d-45b5-acc5-c548a6955e52'
  where donor_id='dec0da4f-2627-4231-9c13-5993ff7e4a78';
update donations set recipient_id='55733176-de2d-45b5-acc5-c548a6955e52'
  where recipient_id='dec0da4f-2627-4231-9c13-5993ff7e4a78';

-- ── relationships: drop rows that would collide on the canonical, repoint ─
delete from relationships r using relationships k
where r.source_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995')
  and k.source_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.target_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995')
  and k.target_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  and r.source_entity_id=k.source_entity_id and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.source_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193'
  and k.source_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.target_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193'
  and k.target_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  and r.source_entity_id=k.source_entity_id and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.source_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78'
  and k.source_entity_id='55733176-de2d-45b5-acc5-c548a6955e52'
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.target_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78'
  and k.target_entity_id='55733176-de2d-45b5-acc5-c548a6955e52'
  and r.source_entity_id=k.source_entity_id and r.relationship_type=k.relationship_type;

-- self-referential rows between merge partners would become self-loops
delete from relationships
where (source_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995')
       and target_entity_id in ('1e5d7c6e-3551-41e2-8740-9b86c9a448a2','3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995'))
   or (target_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995')
       and source_entity_id in ('1e5d7c6e-3551-41e2-8740-9b86c9a448a2','3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995'))
   or (source_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193' and target_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10')
   or (target_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193' and source_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10')
   or (source_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78' and target_entity_id='55733176-de2d-45b5-acc5-c548a6955e52')
   or (target_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78' and source_entity_id='55733176-de2d-45b5-acc5-c548a6955e52');

update relationships set source_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where source_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995');
update relationships set target_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where target_entity_id in ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995');
update relationships set source_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  where source_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193';
update relationships set target_entity_id='664d2c9e-ad2e-4e03-9c16-f4dd1d04df10'
  where target_entity_id='ae654733-d9a6-4db9-b950-464ae6c3f193';
update relationships set source_entity_id='55733176-de2d-45b5-acc5-c548a6955e52'
  where source_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78';
update relationships set target_entity_id='55733176-de2d-45b5-acc5-c548a6955e52'
  where target_entity_id='dec0da4f-2627-4231-9c13-5993ff7e4a78';

-- ── pac_attribution: only 744ec5a8 is referenced (2 origin rows, id also in
-- path). Destination-keyed collapse against idx_pac_attribution_dedup, then
-- endpoint repoint, then interior path rewrite with md5 collision guard.
delete from pac_attribution pa using (
  select t.ctid as row_ctid, row_number() over (
    partition by
      case when t.origin_entity_id='744ec5a8-4577-4bd2-ade4-42a6be41e995'
           then '1e5d7c6e-3551-41e2-8740-9b86c9a448a2'::uuid else t.origin_entity_id end,
      case when t.terminal_entity_id='744ec5a8-4577-4bd2-ade4-42a6be41e995'
           then '1e5d7c6e-3551-41e2-8740-9b86c9a448a2'::uuid else t.terminal_entity_id end,
      t.attributed_amount, t.cycle,
      md5(replace(t.path::text,'744ec5a8-4577-4bd2-ade4-42a6be41e995','1e5d7c6e-3551-41e2-8740-9b86c9a448a2'))
    order by (t.origin_entity_id <> '744ec5a8-4577-4bd2-ade4-42a6be41e995'
              and t.terminal_entity_id <> '744ec5a8-4577-4bd2-ade4-42a6be41e995'
              and t.path::text not like '%744ec5a8-4577-4bd2-ade4-42a6be41e995%') desc,
             t.ctid) as rn
  from pac_attribution t) d
where pa.ctid=d.row_ctid and d.rn>1;
update pac_attribution set origin_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where origin_entity_id='744ec5a8-4577-4bd2-ade4-42a6be41e995';
update pac_attribution set terminal_entity_id='1e5d7c6e-3551-41e2-8740-9b86c9a448a2'
  where terminal_entity_id='744ec5a8-4577-4bd2-ade4-42a6be41e995';
update pac_attribution
set path = replace(path::text,'744ec5a8-4577-4bd2-ade4-42a6be41e995','1e5d7c6e-3551-41e2-8740-9b86c9a448a2')::jsonb
where path::text like '%744ec5a8-4577-4bd2-ade4-42a6be41e995%';

-- ── anomalies uuid[] rewrite (8 rows reference 744ec5a8) ──────────────────
update anomalies a
set entity_ids=(select array_agg(distinct x) from unnest(array_replace(a.entity_ids,'744ec5a8-4577-4bd2-ade4-42a6be41e995'::uuid,'1e5d7c6e-3551-41e2-8740-9b86c9a448a2'::uuid)) x)
where a.entity_ids @> array['744ec5a8-4577-4bd2-ade4-42a6be41e995'::uuid];

-- ── delete dupes last (donations FK is ON DELETE CASCADE — everything must
-- already be repointed) ───────────────────────────────────────────────────
delete from entities where id in
  ('3dd5c8cf-d5a1-4cf5-9255-1e3689a33cec','744ec5a8-4577-4bd2-ade4-42a6be41e995',
   'ae654733-d9a6-4db9-b950-464ae6c3f193','dec0da4f-2627-4231-9c13-5993ff7e4a78');

select refresh_homepage_stats_cache();
