-- 303_restore_pac_attribution_after_capped_rebuild.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql
--
-- Why: after migration 301 corrected the PAC chain classifier, the 2024
-- attribution table was rebuilt with
--   node scripts/ingest/pac-chain-attribution.js --rebuild
-- (log: logs/pac-chain-attribution-rebuild-2026-10-23.log). The corrected
-- classifier makes 146,189 terminal edges traceable (was 92,881) and lets
-- about a million individual origins fan out through every large committee,
-- so the run hit the script's 2,000,000-row attribution cap at terminal edge
-- 2,098 of 146,189 and stopped early. The truncated result (1,508,877 paths,
-- $158.2M attributed) covered about 1.4% of terminal edges, so it was worse
-- than the stale table it replaced ($1.478B). It was discarded.
--
-- This restores the table taken immediately before the rebuild
-- (qpq_fix_20261023_rebuild_backup_pac_attribution, 170,592 rows, built
-- 2026-07-27), remapping origin and terminal ids merged since then through
-- entity_redirects (11,424 rows referenced ids merged by migration 300).
--
-- Observed: 170,592 rows restored, $1,477,984,755 attributed; 0 rows dropped
-- for missing entities after remapping; 0 duplicate paths after remapping
-- (same origin, terminal, amount, cycle and path).
--
-- Still open: the table is the July build. Path legs inside `path` may name
-- merged ids (the page resolves them through entity_redirects), and the
-- classifier corrections in 301 are not reflected in it. A correct rebuild
-- needs the script changed first: a minimum attributed amount per path
-- (for example $100) or aggregation of small origins per committee, and a
-- row budget per terminal edge instead of one global cap that stops early.

set statement_timeout = '290s';
truncate table public.pac_attribution;
insert into public.pac_attribution
select b.id,
       coalesce(ro.new_id, b.origin_entity_id),
       coalesce(rt.new_id, b.terminal_entity_id),
       b.attributed_amount, b.path, b.hop_count, b.cycle, b.cross_cycle, b.confidence, b.terminal_transaction_type, b.support_oppose, b.created_at, b.floor_amount, b.date_ordered
  from public.qpq_fix_20261023_rebuild_backup_pac_attribution b
  left join public.entity_redirects ro on ro.old_id = b.origin_entity_id
  left join public.entity_redirects rt on rt.old_id = b.terminal_entity_id
 where exists (select 1 from public.entities e where e.id = coalesce(ro.new_id, b.origin_entity_id))
   and exists (select 1 from public.entities e where e.id = coalesce(rt.new_id, b.terminal_entity_id));
