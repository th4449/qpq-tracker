-- 090_pac_attribution_floor.sql
-- Reviewer recommendations for PAC chain attribution (June 2026):
--
-- 1. floor_amount — the minimum single-leg dollar amount along the
--    attributed path. This is the conservative documented bound: every
--    leg of the chain is an actual FEC-reported transaction of at least
--    this size, so "at least floor_amount" is provably documented
--    end-to-end. attributed_amount, by contrast, is a MODELED ESTIMATE
--    produced by proportional apportionment and must never be presented
--    as a reported transaction.
--
-- 2. date_ordered — true when every hop in the path was apportioned
--    using only inflows dated on or before the outflow they are claimed
--    to have funded (money cannot be spent before it arrives). False
--    when the attribution script could not enforce date ordering
--    (missing dates, or no inflows preceding the outflow) and fell back
--    to cycle-wide proportional apportionment; such rows are also
--    written with confidence = 'low'.
--
-- Rows created before this migration predate both rules: their
-- floor_amount is NULL and their date_ordered defaults to true even
-- though the old script did not enforce date ordering. They will be
-- replaced the next time the attribution script runs. The front end
-- treats both columns defensively (may be NULL on old rows).

ALTER TABLE pac_attribution
  ADD COLUMN IF NOT EXISTS floor_amount numeric,
  ADD COLUMN IF NOT EXISTS date_ordered boolean DEFAULT true;

COMMENT ON COLUMN pac_attribution.floor_amount IS
  'Minimum single-leg dollar amount along the path — the amount provably documented end-to-end in FEC filings. NULL for rows created before migration 090.';

COMMENT ON COLUMN pac_attribution.date_ordered IS
  'True when every hop was apportioned using only inflows dated on or before the outflow. False when date ordering could not be enforced and the script fell back to cycle-wide apportionment (confidence is forced to low).';
