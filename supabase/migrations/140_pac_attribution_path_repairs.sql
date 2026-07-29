-- 140_pac_attribution_path_repairs.sql
--
-- Punchlist item 9, made concrete by this week's merges. The merge machinery
-- repoints pac_attribution's origin_entity_id and terminal_entity_id, but the
-- `path` column is a jsonb array of entity ids and the repoints never rewrote
-- its interior. After migrations 136-138, 40 rows carried deleted entity ids
-- inside their paths:
--
--   31 rows  the two merged AIPAC committee rows  -> 3bd220d4 (AIPAC)
--    8 rows  the merged Democracy Engine person row -> 47c6e3e9 (DE conduit cmte)
--    1 row   the merged SCHAUBLE row               -> 8dce3ee1 (WomenCount PAC)
--
-- Endpoints were never dangling (the repoints handled those); only path
-- interiors were stale, which breaks hop rendering on the money-trail pages.
--
-- The rewrite is a whole-token string replace on the serialized array, safe
-- because uuids cannot partially collide. Rewriting a path changes
-- md5(path::text), which participates in idx_pac_attribution_dedup, so rows
-- whose rewritten form would duplicate an existing row are deleted first.
--
-- Verified after: zero path ids missing from entities across the whole table,
-- and zero dangling endpoints. Applied to production 2026-07-29.
--
-- Idempotent: predicates match only ids that a first run removes.

delete from pac_attribution p
where (p.path::text like '%44bfe146-c54d-4bf6-8f16-ed59b0035738%'
    or p.path::text like '%49f53090-8087-4b19-9d7a-577d111466d9%'
    or p.path::text like '%01141ad9-303b-43ad-9c2a-0f36d624fd7b%'
    or p.path::text like '%90b146d5-3b48-4ae2-beff-025d08017914%')
  and exists (
    select 1 from pac_attribution q
    where q.origin_entity_id = p.origin_entity_id
      and q.terminal_entity_id = p.terminal_entity_id
      and q.attributed_amount = p.attributed_amount
      and q.cycle = p.cycle
      and md5(q.path::text) = md5(
        replace(replace(replace(replace(p.path::text,
          '44bfe146-c54d-4bf6-8f16-ed59b0035738','3bd220d4-aa74-4708-a9dd-7123a791a290'),
          '49f53090-8087-4b19-9d7a-577d111466d9','3bd220d4-aa74-4708-a9dd-7123a791a290'),
          '01141ad9-303b-43ad-9c2a-0f36d624fd7b','8dce3ee1-5d64-41ac-8205-db01abb16941'),
          '90b146d5-3b48-4ae2-beff-025d08017914','47c6e3e9-c47f-4f20-b3e4-f4d8128fc129'))
      and q.ctid <> p.ctid
  );

update pac_attribution
set path = replace(replace(replace(replace(path::text,
      '44bfe146-c54d-4bf6-8f16-ed59b0035738','3bd220d4-aa74-4708-a9dd-7123a791a290'),
      '49f53090-8087-4b19-9d7a-577d111466d9','3bd220d4-aa74-4708-a9dd-7123a791a290'),
      '01141ad9-303b-43ad-9c2a-0f36d624fd7b','8dce3ee1-5d64-41ac-8205-db01abb16941'),
      '90b146d5-3b48-4ae2-beff-025d08017914','47c6e3e9-c47f-4f20-b3e4-f4d8128fc129')::jsonb
where path::text like '%44bfe146-c54d-4bf6-8f16-ed59b0035738%'
   or path::text like '%49f53090-8087-4b19-9d7a-577d111466d9%'
   or path::text like '%01141ad9-303b-43ad-9c2a-0f36d624fd7b%'
   or path::text like '%90b146d5-3b48-4ae2-beff-025d08017914%';
