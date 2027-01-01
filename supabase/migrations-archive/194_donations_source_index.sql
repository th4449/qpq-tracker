-- 194_donations_source_index.sql
--
-- donations had no index on metadata->>'source', so every per-source read
-- (the "rows already in the database" lookup that every state ingest runs,
-- the reconcile queries, the study's per-portal counts) was a sequential
-- scan over 1.1 million rows. Unordered, it finished inside the statement
-- timeout by luck; ordered (needed for stable paging, see the Tennessee twin
-- rows of 2026-10-14) it did not. The Ohio script's comment that this column
-- was indexed was wrong: the only partial indexes on metadata are for the
-- dark-money sources, the conduit memo flag and the name-match flags.
--
-- Expression btree, partial on non-null, like idx_entities_internal_key
-- (migration 171). Applied live 2026-10-14 through the Supabase connector.

create index if not exists idx_donations_source
  on donations ((metadata->>'source'))
  where metadata->>'source' is not null;

analyze donations;
