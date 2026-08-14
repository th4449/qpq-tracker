-- 148_search_query_log.sql
--
-- Server-side search logging, for the daily traffic report (2026-08-14).
-- Vercel Web Analytics counts visitors and paths but deliberately drops
-- query strings, so "what did people search for" has to be recorded by
-- the search page itself. No user identifiers of any kind are stored —
-- just the term, the sector filter if any, result counts, and a
-- timestamp.

create table if not exists search_queries (
  id              uuid primary key default gen_random_uuid(),
  query           text,          -- null on sector-only browses
  sector          text,
  entity_results  integer,
  outcome_results integer,
  searched_at     timestamptz not null default now()
);

create index if not exists idx_search_queries_searched_at
  on search_queries (searched_at);

-- Service-role only; nothing client-side reads or writes this table.
alter table search_queries enable row level security;
