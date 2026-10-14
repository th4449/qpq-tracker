-- 161_fec_donation_cycle_backfill.sql
--
-- DC-2 (data center study, 2026-10-14). donations.cycle was null on every
-- row written by fec-pac-inflows.js and fec-pac-outflows.js (412,167 rows,
-- 51,347 of them dated 2025 or later), so the payer PACs' 2025-26 giving sat
-- outside every cycle-filtered total and only 9 rows table-wide carried
-- cycle = 2026. The FEC defines the two-year transaction period by the
-- transaction date: an odd year belongs to the following even year's cycle.
-- Backfill from the date, restricted to FEC-sourced rows so state-portal
-- rows (VPAP, in flight in a sibling session) are untouched. Both ingest
-- scripts now stamp the cycle at insert time.
--
-- Idempotent: only touches rows whose cycle is still null.

update donations
set cycle = extract(year from date)::int + (extract(year from date)::int % 2)
where cycle is null
  and date is not null
  and metadata->>'source' in ('fec_pac_inflows', 'fec_pac_outflows', 'fec_dark_money_f9', 'fec_dark_money_f5');
