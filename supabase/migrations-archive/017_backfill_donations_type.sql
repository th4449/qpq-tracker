-- 017_backfill_donations_type.sql
--
-- Backfill the donations.type column for the 1,519 rows where it was left
-- NULL by the fec-pac-disbursements ingest. The metadata.type field on
-- each row tells us what the column should be:
--
--   metadata.type = 'independent_expenditure'  ->  type = 'independent_expenditure'
--   metadata.type = 'direct_contribution'      ->  type = 'pac'
--
-- Without this, queries like WHERE type = 'independent_expenditure' miss
-- 16 percent of donation rows, including most of the IE money flowing
-- to candidates from super PACs. Bernie Moreno's $40M IE total from
-- Defend American Jobs is the example that surfaced this bug.
--
-- The companion code change is in scripts/ingest/fec-pac-disbursements.js
-- which now sets the donations.type column on every insert based on the
-- metadata.type field. Future ingestions will not produce NULL-type rows.

update donations
set type = 'independent_expenditure'
where type is null
  and metadata->>'type' = 'independent_expenditure';

update donations
set type = 'pac'
where type is null
  and metadata->>'type' = 'direct_contribution';
