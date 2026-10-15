-- 201_drop_dc2_void_sweep_log.sql
--
-- Follow-up to DC-2 (2026-10-14). The one-time pattern sweep that removed
-- voided / uncashed Schedule B rows stored as positives logged the 266 rows it
-- deleted ($732,900 across 36 PACs) in public.dc2_void_sweep_log. The exact,
-- sign-aware repair has since run (scripts/cleanup/reingest-schedule-b-voids.js
-- re-fetched every PAC with negative 2024 lines and re-stored only the lines
-- that survive void cancellation), which supersedes the pattern sweep and
-- restores any positive line the pattern caught by mistake. The log has no
-- further use.
--
-- STATUS 2026-10-15: NOT APPLIED. Three PACs in the log (Lankford C00466482,
-- Coca-Cola C00012468, McKesson C00108035) had no exact re-ingest; they were
-- re-ingested on 2026-10-15 and every logged row is now either back or an FEC
-- void line / cancelled original (docs/reports/
-- FEC-ScheduleB-Void-Reingest-2024-sweep-repair.md). Safe to apply; held
-- for an explicit go-ahead because a dropped table cannot be restored.

drop table if exists public.dc2_void_sweep_log;
