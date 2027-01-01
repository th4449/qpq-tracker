-- 257_oh_dewine_pause_sectors.sql
--
-- Proofing follow-up, 2026-10-20. The Ohio governor's May 27, 2026 pause on
-- new data center tax exemptions (migration 213) was tagged ['tech_ai'] only.
-- Every other state data center tax-exemption outcome in the study carries
-- ['tech_ai', 'utilities'] (AZ HB 4168, GA HB 1192, IN HEA 1210, LA Act 730,
-- TX Tax Code 151.359 and 151.3595), so a sector page filtered on utilities
-- would miss this one. Sector tags only; nothing else on the row changes.
-- Idempotent.

update policy_outcomes
set sectors = array['tech_ai', 'utilities']
where metadata->>'bill_slug' = 'oh-dewine-dc-exemption-pause-2026'
  and not (sectors @> array['utilities']);
