-- 019_donation_unique_index_fec_pac.sql
--
-- Partial unique index on fec_pac_disbursements donations.
--
-- Prevents future re-runs of fec-pac-disbursements.js from producing
-- duplicate rows like the 401 we just deleted. Scoped to that source
-- only because:
--
--   1. It is the source we have evidence is bug-prone.
--   2. Other sources may legitimately have same-tuple rows (two real
--      donations of $5,000 from the same donor on the same day,
--      different filings, etc.). A blanket unique constraint would
--      reject those.
--
-- The companion code change is in scripts/ingest/fec-pac-disbursements.js
-- which switches the .insert() call to use upsert with onConflict
-- ignoreDuplicates so the script silently no-ops on rows that already
-- exist instead of erroring.

create unique index if not exists donations_fec_pac_uniq
  on donations (donor_id, recipient_id, amount, date)
  where metadata->>'source' = 'fec_pac_disbursements';
