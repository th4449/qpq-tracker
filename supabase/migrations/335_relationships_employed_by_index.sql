-- 335: partial index for employed_by links (FARA agent -> principal).
--
-- get_fara_index() timed out while Vercel prerendered /fara, and failed
-- preview builds on 2026-11-21. It joins FARA principals to their agents
-- through relationships WHERE relationship_type = 'employed_by'. The only
-- index on target_entity_id covers all 846K rows, so Postgres walked the
-- whole index and dropped 822K rows that were not employed_by: 9.9 s and
-- 265K buffers cold. A build that prerenders other pages at the same time
-- pushes it past the statement timeout.
--
-- employed_by is 23.8K rows. This index holds only those, with the agent
-- id included, so the join reads the index alone. get_fara_country() uses
-- the same join for one country.
--
-- CONCURRENTLY: no write lock on relationships while it builds. It cannot
-- run inside a transaction, so apply it with execute_sql, not
-- apply_migration, and insert the ledger row by hand.
--
-- Applied live 2026-11-21 (ledger version 20261121211147). The index is
-- 1.2 MB. get_fara_index() went from 9.9 s to 178 ms on a cold run, and
-- the join now reads 6.6K buffers instead of 265K. get_fara_country('JAPAN')
-- runs in 150 ms.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_relationships_employed_by_target
  ON public.relationships (target_entity_id) INCLUDE (source_entity_id)
  WHERE relationship_type = 'employed_by';
