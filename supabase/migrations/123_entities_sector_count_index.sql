-- Migration 123: fix the row estimate that made the homepage time out
--
-- Symptom: get_sector_investigation_stats() — called on every homepage
-- request — stopped returning at all on 2026-07-27, taking the front page
-- down. It exceeded a 55-second statement timeout despite touching only
-- 21,203 tagged entities and 78,664 donation rows.
--
-- Cause: the planner cannot estimate selectivity for the expression
-- `array_length(sectors, 1) > 0`, so it guessed 177,060 entities against an
-- actual 21,203. On that guess it expected the join to produce 1.5M rows,
-- chose a sequential scan over all of `donations`, and spilled the
-- HashAggregate across 32 disk partitions — the DataFileRead waits visible
-- in pg_stat_activity. Plan before:
--
--   HashAggregate (cost=280947..317465) Planned Partitions: 32
--     Hash Join (rows=1504412)
--       Seq Scan on donations (rows=1504412)
--       ProjectSet -> Seq Scan on entities (rows=177060)   <- 8x over
--
-- An index on the expression gives ANALYZE somewhere to record statistics
-- for it. Plan after:
--
--   HashAggregate (cost=146756..167954)
--     Nested Loop (rows=720030)
--       Index Scan using idx_entities_sector_count (rows=20946)  <- accurate
--       Index Only Scan using idx_donations_dedup_tuple
--
-- donations.donor_id was already indexed; the planner simply would not use
-- it while it believed the entity side was eight times larger than it is.
--
-- This is a mitigation, not a cure. The homepage still runs this aggregation
-- live on every request under force-dynamic, and still takes ~20s and times
-- out intermittently. The real fix is to precompute the sector stats into
-- homepage_stats_cache the way migrations 072/076/114 did for the counters,
-- so no page render depends on aggregating donations at request time.

create index if not exists idx_entities_sector_count
  on entities ((array_length(sectors, 1)));

analyze entities;
