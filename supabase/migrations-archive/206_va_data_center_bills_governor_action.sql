-- 206_va_data_center_bills_governor_action.sql
--
-- Applied live on 2026-10-14 under the ledger name 157_va_data_center_bills_governor_action;
-- renumbered from 157 on 2026-10-14 because 157 was also the number of
-- 157_government_body_dedup.sql (September 2026, origin/main). The live ledger
-- keeps the old name; nothing here needs re-applying. Full map:
-- docs/reports/data-center-study/migration-ledger.md.
--
-- DC-5 (docs/reports/WORK-PLAN.md, "Study — Data center money and
-- policy"). scripts/ingest/va-ga-votes.js loaded the 2025 and 2026
-- Virginia data center bills as policy_outcomes but left the 2025 rows
-- at status 'introduced' and every row with a null date, because the
-- script only reads floor roll calls and the governor's action rows in
-- LIS HISTORY.CSV carry a blank chamber code. This migration records
-- the final disposition of the eight bills the study follows, straight
-- from the LIS history files (read 2026-10-14):
--
--   https://lis.blob.core.windows.net/lisfiles/20251/HISTORY.CSV
--   https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV
--
--   HB1601 (2025)  " Vetoed by Governor"                     5/2/2025
--   SB1449 (2025)  " Vetoed by Governor"                     5/2/2025
--   SB960  (2025)  "S Failed to Pass from conference"        2/22/2025
--   HB153  (2026)  " Approved by Governor-Chapter 567 (effective 7/1/2026)"   4/13/2026
--   SB94   (2026)  " Approved by Governor-Chapter 568 (effective 7/1/2026)"   4/13/2026
--   HB507  (2026)  " Approved by Governor-Chapter 397 (effective 7/1/2026)"   4/8/2026
--   HB496  (2026)  " Approved by Governor - Chapter 623 (effective - 1/1/2027)" 4/13/2026
--   SB553  (2026)  " Approved by Governor-Chapter 896 (Effective 1/1/2027)"  4/13/2026
--
-- The April 2, 2025 rolls on HB1601 / SB1449 were the reconvened
-- session rejecting Gov. Youngkin's recommended amendments, not veto
-- overrides; the veto came a month later. SB960 never reached the
-- governor. Per the ticket, the three 2025 bills get status 'failed'
-- (the constraint also allows 'vetoed'; the ticket asked for 'failed'
-- with the veto recorded in metadata). policy_outcomes.date is set to
-- the final-action date. metadata.governor_action is the structured
-- record; metadata.final_action is the LIS history row it came from.

begin;

-- 2025: vetoed
update policy_outcomes
set status = 'failed',
    date = '2025-05-02',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'vetoed',
        'governor', 'Glenn Youngkin',
        'date', '2025-05-02',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20251/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2025-05-02',
        'description', 'Vetoed by Governor',
        'note', 'House rejected Governor''s recommendation 11-85 and motion to pass in enrolled form failed 51-44 on 2025-04-02 (reconvened session); vetoed 2025-05-02.'))
where metadata->>'bill_slug' = 'va-hb1601-20251';

update policy_outcomes
set status = 'failed',
    date = '2025-05-02',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'vetoed',
        'governor', 'Glenn Youngkin',
        'date', '2025-05-02',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20251/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2025-05-02',
        'description', 'Vetoed by Governor',
        'note', 'Senate rejected Governor''s recommendation 16-24 on 2025-04-02 (reconvened session); vetoed 2025-05-02.'))
where metadata->>'bill_slug' = 'va-sb1449-20251';

-- 2025: died in conference, never reached the governor
update policy_outcomes
set status = 'failed',
    date = '2025-02-22',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'none',
        'note', 'Bill failed to pass from conference and was never communicated to the governor.',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20251/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2025-02-22',
        'description', 'Failed to Pass from conference',
        'note', 'Conferees: Sens. Perry, Deeds, Obenshain; Dels. Shin, Ward, Kilgore.'))
where metadata->>'bill_slug' = 'va-sb960-20251';

-- 2026: signed
update policy_outcomes
set status = 'enacted',
    date = '2026-04-13',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'approved', 'governor', 'Abigail Spanberger', 'date', '2026-04-13',
        'chapter', 567, 'effective', '2026-07-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-04-13', 'description', 'Approved by Governor-Chapter 567 (effective 7/1/2026)'))
where metadata->>'bill_slug' = 'va-hb153-20261';

update policy_outcomes
set status = 'enacted',
    date = '2026-04-13',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'approved', 'governor', 'Abigail Spanberger', 'date', '2026-04-13',
        'chapter', 568, 'effective', '2026-07-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-04-13', 'description', 'Approved by Governor-Chapter 568 (effective 7/1/2026)'))
where metadata->>'bill_slug' = 'va-sb94-20261';

update policy_outcomes
set status = 'enacted',
    date = '2026-04-08',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'approved', 'governor', 'Abigail Spanberger', 'date', '2026-04-08',
        'chapter', 397, 'effective', '2026-07-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-04-08', 'description', 'Approved by Governor-Chapter 397 (effective 7/1/2026)'))
where metadata->>'bill_slug' = 'va-hb507-20261';

update policy_outcomes
set status = 'enacted',
    date = '2026-04-13',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'approved', 'governor', 'Abigail Spanberger', 'date', '2026-04-13',
        'chapter', 623, 'effective', '2027-01-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-04-13', 'description', 'Approved by Governor - Chapter 623 (effective - 1/1/2027)'))
where metadata->>'bill_slug' = 'va-hb496-20261';

update policy_outcomes
set status = 'enacted',
    date = '2026-04-13',
    metadata = metadata || jsonb_build_object(
      'governor_action', jsonb_build_object(
        'action', 'approved', 'governor', 'Abigail Spanberger', 'date', '2026-04-13',
        'chapter', 896, 'effective', '2027-01-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-04-13', 'description', 'Approved by Governor-Chapter 896 (Effective 1/1/2027)'))
where metadata->>'bill_slug' = 'va-sb553-20261';

-- Every slug above must exist; a missing row means va-ga-votes.js has
-- not been run for that session and this migration should not be
-- applied yet.
do $$
declare
  n integer;
begin
  select count(*) into n from policy_outcomes
  where metadata->>'bill_slug' in (
    'va-hb1601-20251', 'va-sb1449-20251', 'va-sb960-20251',
    'va-hb153-20261', 'va-sb94-20261', 'va-hb507-20261', 'va-hb496-20261', 'va-sb553-20261')
    and metadata ? 'governor_action';
  if n <> 8 then
    raise exception 'expected 8 Virginia data center outcomes with governor_action, found %', n;
  end if;
end $$;

commit;
