-- 188_entities_external_ids_gin_index.sql
--
-- upsertEntity() in scripts/ingest/_lib.js looks a key up twice before it
-- creates a row: by external_ids->>'internal_key' (indexed since migration
-- 171) and, when that misses, by containment on the merged-duplicate aliases
--   external_ids @> '{"internal_key_aliases": ["<key>"]}'
-- (migration 149). The second lookup had no index and was a sequential scan
-- over 506,713 rows (EXPLAIN ANALYZE 2026-10-14: 1,598 ms, "Rows Removed by
-- Filter: 506713"), paid once for EVERY new entity an ingest creates. The
-- Pennsylvania DOS load (scripts/ingest/pa-dos-contributions.js) was writing
-- 0.6 rows a second because of it; every FEC, VPAP, TEC, SOS and CFIS run
-- that minted contributors paid the same cost.
--
-- A GIN index with jsonb_path_ops serves the @> operator. Numbered 188
-- (185-192 reserved for the Louisiana / Pennsylvania session).

create index if not exists idx_entities_external_ids_gin
  on public.entities using gin (external_ids jsonb_path_ops);

analyze public.entities;
