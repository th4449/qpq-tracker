-- 301_crypto_scorer_rerun.sql
-- STATUS: APPLIED 2026-10-23 through execute_sql (backup) and the corrected
-- scripts/score/crypto-anomaly-score.js (data writes, via the service-role
-- client). Site accuracy review, scorer package.
--
-- No schema change. This file records what was run against production, in
-- order, so the change can be audited and reversed.
--
-- ---------------------------------------------------------------------------
-- 1. Back up crypto_anomaly_scores before the corrected scorer overwrites it.
--    Why: the scorer upserts every row (onConflict score_key); the backup holds
--    the scores the site showed before the correction.
-- ---------------------------------------------------------------------------
create table qpq_fix_20261023_scorer_backup_crypto_anomaly_scores as
  select * from crypto_anomaly_scores;
alter table qpq_fix_20261023_scorer_backup_crypto_anomaly_scores enable row level security;
-- verified: backup 150 rows = live 150 rows, 150 distinct score_key, sum(score) 1706.42

-- ---------------------------------------------------------------------------
-- 2. Re-score with the corrected scorer (not SQL; recorded for the audit trail):
--      node scripts/score/crypto-anomaly-score.js
--    run twice: once with the two seeded SEC ETF confounders, then again after
--    adding the 2025-02-21 Bybit theft (FBI PSA I-022625-PSA) to
--    MARKET_CONFOUNDERS. The second run's values are live.
--    Why: weekend token moves were scored against a benchmark return of 0;
--    decoupling/magnitude ignored the event's direction; influence counted
--    money sent into another crypto-linked entity (Coinbase -> Fairshake) on
--    top of that entity's own spending and skipped the standard exclusions;
--    the lobbying test scanned all years and matched "securit"; no market
--    confounders were recorded.
-- verified after: 150 rows, all 150 refreshed (computed_at today); sum(score)
--   1706.42 -> 1316.65, mean 11.38 -> 8.78; 76 scores down, 32 up, 42 unchanged;
--   score >= 70: 2 -> 1; score >= 45: 13 -> 6; 8 rows flagged confounded.
--   ETHUSD / FIT21 (2024-05-22): 90.00 (rank 1) -> 49.69 (rank 3), 89.37 before
--   the confounder factor; scored political spend $108,432,248 -> $13,860,935
--   (direct $3,467,899 + supporting IEs $10,393,036); $61,950,454 of transfers
--   into other crypto-linked entities and $10,340,938 of opposing IEs no
--   longer scored.
--
-- Restore (if ever needed):
--   delete from crypto_anomaly_scores;
--   insert into crypto_anomaly_scores select * from qpq_fix_20261023_scorer_backup_crypto_anomaly_scores;

-- ---------------------------------------------------------------------------
-- 3. Register this file.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values (to_char(now() at time zone 'utc','YYYYMMDDHH24MISS'), '301_crypto_scorer_rerun');
