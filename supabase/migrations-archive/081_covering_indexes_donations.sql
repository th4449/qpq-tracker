-- Covering indexes for leaderboard RPC functions (get_top_donors, get_top_recipients).
-- With 776K+ donation rows, the GROUP BY + SUM aggregation was timing out
-- on the default (donor_id) index alone. These composite indexes let Postgres
-- do an index-only scan for the SUM(amount) aggregation.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_donations_donor_amount
  ON donations (donor_id, amount);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_donations_recipient_amount
  ON donations (recipient_id, amount);
