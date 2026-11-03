-- 317_srinivasan_house_committee_votes.sql
--
-- STATUS: APPLIED 2026-11-03 through execute_sql, on the owner's approval
-- (ledger version 20261103232634). It ran before the 2024 load: without the
-- alias, that load would have made a second record for the member. Checked
-- after applying: the three rolls hold 22 members each, with yes counts of 12,
-- 16 and 12, as the House recorded.
--
-- Adds three House committee votes that production lacks. Kannan Srinivasan
-- (LIS member H0381, House District 26) voted yes on all three in Privileges
-- and Elections on Nov. 13, 2024:
--
--   HJ 1  roll 2510005  Reported with substitute (12-Y 9-N)
--   HJ 2  roll 2510002  Reported (12-Y 9-N)
--   HJ 9  roll 2510003  Reported with substitute (16-Y 5-N)
--
-- Why they are missing: LIS files these rolls under the 2025 session, and the
-- 2025 Members.csv omits H0381, who left the House on Jan. 7, 2025. The vote
-- loader resolves only numbers in the member file, so it dropped the three.
-- Across the 2024, 2025 and 2026 files, H0381 is the only number on a roll
-- that its session's member file omits, and these are its only three rolls.
--
-- Evidence:
--   * data/dc-map/raw/lis/20251/VOTE.CSV: H0381 "Y" on each of the three.
--   * data/dc-map/raw/lis/20241/Members.csv: H0381 is Kannan Srinivasan.
--   * House Clerk's member history 10036: House District 26 until Jan. 7,
--     2025; committees include Privileges and Elections.
--   * Production holds 21 of each roll's 22 members. Its yes counts (11, 15,
--     11) fall one short of the House's recorded tallies. These rows make
--     them 12, 16 and 12.
--
-- No voted_on relationship is added. The loader keeps one per member per bill,
-- and the member already has one on each bill, from a Senate roll.
-- The study cache is untouched: none of these is a study bill.
--
-- It also adds va_lis:H0381 to the member's aliases, so a reload of the 2024
-- session finds this record instead of creating a second one.

-- Block 1 --------------------------------------------------------------------
insert into public.votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
values
  ('dac3168b-aa79-4760-bece-f34cddc7d42b', '420fecec-6e46-427a-ba97-91d5c3035bb4', 'house', 20251, null, 2510005, 'yea', '2024-11-13', 'https://lis.virginia.gov/bill-details/20251/HJ1', '{"added_by":"migration 317","va_lis_member":"H0381"}'),
  ('dac3168b-aa79-4760-bece-f34cddc7d42b', '38aa8640-6d63-4123-9c83-6a7f14abae6c', 'house', 20251, null, 2510002, 'yea', '2024-11-13', 'https://lis.virginia.gov/bill-details/20251/HJ2', '{"added_by":"migration 317","va_lis_member":"H0381"}'),
  ('dac3168b-aa79-4760-bece-f34cddc7d42b', 'ef68739f-3b24-4531-978c-3c00c6cbd94f', 'house', 20251, null, 2510003, 'yea', '2024-11-13', 'https://lis.virginia.gov/bill-details/20251/HJ9', '{"added_by":"migration 317","va_lis_member":"H0381"}')
on conflict (member_entity_id, outcome_id, roll_number) do nothing;

-- Block 2 --------------------------------------------------------------------
update public.entities
   set external_ids = external_ids || jsonb_build_object('internal_key_aliases',
         (external_ids->'internal_key_aliases') || '["va_lis:H0381"]'::jsonb)
 where id = 'dac3168b-aa79-4760-bece-f34cddc7d42b'
   and not (external_ids->'internal_key_aliases') ? 'va_lis:H0381';

-- Block 3: the ledger row, by hand ---------------------------------------------

-- Rollback (not run) ---------------------------------------------------------
-- delete from public.votes where metadata->>'added_by' = 'migration 317';
-- update public.entities set external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
--     (external_ids->'internal_key_aliases') - 'va_lis:H0381')
--  where id = 'dac3168b-aa79-4760-bece-f34cddc7d42b';
