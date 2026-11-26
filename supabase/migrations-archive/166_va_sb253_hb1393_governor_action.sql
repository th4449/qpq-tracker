-- 166_va_sb253_hb1393_governor_action.sql
--
-- DC-5 follow-up. SB 253 and HB 1393 (2026) are the data center
-- cost-allocation vehicle the study follows (docs/reports/
-- QPQ-Data-Center-Study.md, section 6.2), but they were introduced
-- under a weatherization-pilot title and va-ga-votes.js left them at
-- status 'enacted' with no date and no governor action. LIS publishes
-- only the introduced description, so the title keeps that text and
-- gains the chapter it became; what the enrolled bill does is recorded
-- in the description and metadata.enrolled with its source.
--
-- Numbered 166: 159 was taken by the federal session's dc1_merge_pairs
-- staging table (applied live the same day; that file is now
-- 208_dc1_merge_pairs_table.sql after the 2026-10-14 renumbering), and
-- 160-165 belong to the study's other sessions. The live ledger entry is
-- named 159_va_sb253_hb1393_governor_action and needs no re-apply. See
-- docs/reports/data-center-study/migration-ledger.md.
--
-- From https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV
-- (read 2026-10-14):
--   both bills   3/31/2026  Enrolled Bill communicated to Governor
--   both bills   4/13/2026  Governor's recommendation received
--   SB253        4/22/2026  Senate concurred in Governor's recommendation
--                           Nos. 7, 9, and 10 (37-Y 2-N); Nos. 1-6, 8, 11
--                           passed by; House agreed to 7, 9, 10 (73-Y 25-N)
--   HB1393       4/22/2026  House agreed to Governor's amendments 7, 9, 10
--                           (70-Y 29-N), 1-6, 8, 11 passed by; Senate
--                           concurred (34-Y 5-N)
--   SB253        5/14/2026  Approved by Governor-Chapter 1124 (effective 7/1/2026)
--   HB1393       5/14/2026  Approved by Governor-Chapter 1123 (effective 7/1/2026)
--
-- What the signed bills do (Virginia Mercury / Inside Climate News,
-- May 18, 2026, verified 2026-10-14): direct the SCC to assign
-- electricity generation and distribution costs to data centers so
-- residential customers do not carry them; the governor's accepted
-- amendment removed the requirement that Dominion seek to bill data
-- centers for PJM capacity-market and substation costs and replaced it
-- with broader SCC authority; allow Dominion to spend up to $900,000 a
-- mile on strategic undergrounding of distribution lines; give the SCC
-- sole discretion over fuel-cost financing (securitization) requests.

begin;

update policy_outcomes
set title = 'SB253 (Virginia): Electric utilities; pilot programs for energy assistance and weatherization for certain individuals. Enacted as Acts of Assembly Chapter 1124 (2026), the data center cost-allocation bill.',
    description = 'Virginia General Assembly, LIS session 20261. Introduced as a weatherization-pilot bill; the enrolled bill (Chapter 1124, signed May 14, 2026, effective July 1, 2026) directs the SCC to assign generation and distribution costs to data centers so residential customers do not carry them, raises Dominion''s strategic undergrounding authority to $900,000 a mile, and gives the SCC sole discretion over fuel-cost securitization. Gov. Spanberger''s amendments 7, 9 and 10, adopted April 22, 2026, removed the explicit requirement that Dominion seek to bill data centers for PJM capacity-market and substation costs and replaced it with broader SCC authority (Virginia Mercury, May 18, 2026).',
    date = '2026-05-14',
    status = 'enacted',
    metadata = metadata || jsonb_build_object(
      'description_source', 'https://virginiamercury.com/2026/05/18/virginia-governor-signs-dominion-backed-bills-all-eyes-on-regulators-now/',
      'enrolled', jsonb_build_object(
        'chapter', 1124, 'signed', '2026-05-14', 'effective', '2026-07-01',
        'summary', 'Data center cost allocation by the SCC; $900,000/mile undergrounding authority; SCC discretion over fuel-cost securitization; PJM capacity-cost requirement removed by governor''s amendment.',
        'summary_source', 'https://virginiamercury.com/2026/05/18/virginia-governor-signs-dominion-backed-bills-all-eyes-on-regulators-now/',
        'acts_text', 'https://lis.virginia.gov/bill-details/20261/SB253'),
      'governor_action', jsonb_build_object(
        'action', 'approved_with_amendments', 'governor', 'Abigail Spanberger',
        'recommendation_date', '2026-04-13',
        'amendments_adopted', '7, 9, 10 (Senate 37-2, House 73-25, 2026-04-22)',
        'amendments_passed_by', '1-6, 8, 11',
        'date', '2026-05-14', 'chapter', 1124, 'effective', '2026-07-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-05-14', 'description', 'Approved by Governor-Chapter 1124 (effective 7/1/2026)'))
where metadata->>'bill_slug' = 'va-sb253-20261';

update policy_outcomes
set title = 'HB1393 (Virginia): Electric utilities; pilot program for energy assistance and weatherization for certain individuals. Enacted as Acts of Assembly Chapter 1123 (2026), House companion to the SB 253 data center cost-allocation bill.',
    description = 'Virginia General Assembly, LIS session 20261. House companion to SB 253, introduced as a weatherization-pilot bill; the enrolled bill (Chapter 1123, signed May 14, 2026, effective July 1, 2026) directs the SCC to assign generation and distribution costs to data centers so residential customers do not carry them, raises Dominion''s strategic undergrounding authority to $900,000 a mile, and gives the SCC sole discretion over fuel-cost securitization. Gov. Spanberger''s amendments 7, 9 and 10, adopted April 22, 2026, removed the explicit requirement that Dominion seek to bill data centers for PJM capacity-market and substation costs and replaced it with broader SCC authority (Virginia Mercury, May 18, 2026).',
    date = '2026-05-14',
    status = 'enacted',
    metadata = metadata || jsonb_build_object(
      'description_source', 'https://virginiamercury.com/2026/05/18/virginia-governor-signs-dominion-backed-bills-all-eyes-on-regulators-now/',
      'enrolled', jsonb_build_object(
        'chapter', 1123, 'signed', '2026-05-14', 'effective', '2026-07-01',
        'summary', 'Data center cost allocation by the SCC; $900,000/mile undergrounding authority; SCC discretion over fuel-cost securitization; PJM capacity-cost requirement removed by governor''s amendment.',
        'summary_source', 'https://virginiamercury.com/2026/05/18/virginia-governor-signs-dominion-backed-bills-all-eyes-on-regulators-now/',
        'acts_text', 'https://lis.virginia.gov/bill-details/20261/HB1393'),
      'governor_action', jsonb_build_object(
        'action', 'approved_with_amendments', 'governor', 'Abigail Spanberger',
        'recommendation_date', '2026-04-13',
        'amendments_adopted', '7, 9, 10 (House 70-29, Senate 34-5, 2026-04-22)',
        'amendments_passed_by', '1-6, 8, 11',
        'date', '2026-05-14', 'chapter', 1123, 'effective', '2026-07-01',
        'source_url', 'https://lis.blob.core.windows.net/lisfiles/20261/HISTORY.CSV'),
      'final_action', jsonb_build_object(
        'date', '2026-05-14', 'description', 'Approved by Governor-Chapter 1123 (effective 7/1/2026)'))
where metadata->>'bill_slug' = 'va-hb1393-20261';

do $$
declare
  n integer;
begin
  select count(*) into n from policy_outcomes
  where metadata->>'bill_slug' in ('va-sb253-20261', 'va-hb1393-20261')
    and date = '2026-05-14' and metadata ? 'governor_action';
  if n <> 2 then
    raise exception 'expected SB253 and HB1393 (2026) updated, found %', n;
  end if;
end $$;

commit;
