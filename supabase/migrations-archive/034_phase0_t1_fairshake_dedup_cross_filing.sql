-- 034_phase0_t1_fairshake_dedup_cross_filing.sql
--
-- Phase 0 ticket P0-T1 (round 2): cross-filing duplicates that span
-- multiple FEC images and were not caught by migration 033's same-
-- image heuristic.
--
-- Categories handled here:
--
--   1. COINBASE / COINBASE COMMERCE (EXCHANGE)
--      Same money reported via different Coinbase business entities.
--      Coinbase Inc. and Coinbase Commerce describe the same donor.
--      Three near-identical $15.5M rows in Dec 2023 (one survives) and
--      a $25M pair in May/Jun 2024 (one survives, $5 difference is a
--      rounding artifact between filings).
--
--   2. Phil Potter through THE GIVING BLOCK ($997,971.14, 2023-07-01)
--      FEC requires both the conduit (TGB) and the underlying donor
--      (Phil Potter) to appear; our DB had both rows, double-counting.
--      Keep Phil Potter (the actual donor); delete TGB (the conduit).
--
--   3. ARK INVEST $156,915.82 cross-image dupe
--      Two ARK Invest rows on consecutive days 2023-12-12 / 2023-12-13
--      both representing one donation reported across two filings.
--      Migration 033 caught the same-image variant; this catches the
--      cross-image one.
--
-- After this fix Fairshake's incoming totals reconciles to within
-- approximately 8 percent of FEC ($239M vs $260M). The remaining
-- delta is missing donations from our seed (rows we never imported),
-- not double-counting. That gap can close on the next FEC schedule A
-- ingestion run.

-- 1. COINBASE / COINBASE COMMERCE $15.5M Dec 2023 — keep 1 of 3.
delete from donations
where id in (
  '199f77f5-e4ca-441e-af14-a79064c1111c',  -- COINBASE COMMERCE 2023-12-21
  '55f22ba7-02ee-4d36-8e55-1f8a06888833'   -- COINBASE 2023-12-20
);
-- Survives: d68016b0 COINBASE 2023-12-21 $15.5M.

-- 2. COINBASE / COINBASE COMMERCE ~$25M May/Jun 2024 — keep 1 of 2.
delete from donations
where id = '745d849f-0b18-4459-a721-0203591a2bdd';  -- COINBASE COMMERCE 2024-06-03 $25M
-- Survives: 21a5ac91 COINBASE 2024-05-30 $24,999,995.

-- 3. Phil Potter / THE GIVING BLOCK $997K — keep Phil Potter.
delete from donations
where id = 'ecf10679-c0cc-41df-b773-494f6631e3dd';  -- THE GIVING BLOCK 2023-07-01

-- 4. ARK INVEST $156K dupe — keep the later row.
delete from donations
where id = '875c2bf3-d8ac-4ac0-a6e0-6f875d807729';  -- ARK INVEST 2023-12-12
