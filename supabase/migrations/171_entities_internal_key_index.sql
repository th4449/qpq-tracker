-- 171_entities_internal_key_index.sql
--
-- Every ingest script resolves entities through
-- scripts/ingest/_lib.js upsertEntity / findEntityIdByKey, which filter on
-- external_ids->>'internal_key'. There was no index on that expression, so
-- each lookup was a sequential scan over the entities table (504,050 rows,
-- ~4.2 s per call measured with EXPLAIN ANALYZE on 2026-10-14 while
-- tx-tec-contributions.js was writing 0.5 rows per second). The same
-- scan sits under fec-pac-inflows, vpap-contributions, lda-*, irs-eo-bmf
-- and every other script that keys entities this way.
--
-- A plain btree expression index makes the lookup an index probe.

create index if not exists idx_entities_internal_key
  on public.entities ((external_ids ->> 'internal_key'))
  where (external_ids ->> 'internal_key') is not null;

analyze public.entities;
