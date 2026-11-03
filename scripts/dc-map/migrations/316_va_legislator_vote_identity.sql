-- 316_va_legislator_vote_identity.sql
--
-- STATUS: APPLIED 2026-11-03 21:56 UTC, block by block through execute_sql,
-- on the owner's approval (ledger version 20261103215630, name
-- 316_va_legislator_vote_identity). The file moves to supabase/migrations/
-- on main; a migration file on a pull-request branch breaks Vercel previews.
--
-- Senator Kannan Srinivasan's and Delegate Eric J. Phillips's Virginia
-- roll-call votes sit on federal donor records that share their names:
--
--   7ee985ae-3cf7-4264-afc8-89441a0b7b46  "Kannan Srinivasan", an FEC
--       contributor in Chelmsford, Massachusetts (employer "Entrepreneur")
--   c322ec55-0cc6-48ba-b871-14653c0bc2cd  "Eric Phillips", an FEC
--       contributor in Atlanta, Georgia (Delta Air Lines executive)
--
-- The LIS vote loader (scripts/ingest/va-ga-votes.js) looks members up by
-- internal_key va_lis:<member>. Neither legislator had one, so its insert
-- fell back to upsertEntity(), which returns the existing row on a name
-- collision: the donor's. Migration 258's identity repair (2026-10-20) moved
-- their Virginia gifts to the candidate records below and marked each pair
-- as possible twins. The votes stayed behind.
--
--   dac3168b-aa79-4760-bece-f34cddc7d42b  "Kannan Srinivasan (Virginia
--       candidate)", VPAP candidate 255574: Srinivasan for Delegate - Kannan,
--       Srinivasan for Senate - Kannan
--   4ab48ba1-c33b-446a-8483-76dd9a167f63  "Eric Phillips (Virginia
--       candidate)", VPAP candidate 380864: Phillips for Delegate - Eric
--
-- Evidence (scripts/ingest/dc-map/audit-officials.js, 2026-11-03):
--   * Every position on the two donor records in the sampled 2025 and 2026
--     rolls of the votes table (234 and 130 rows) and on every study roll
--     equals LIS member S0133 (Kannan Srinivasan) or H0384 (Eric Phillips)
--     in the General Assembly's VOTE.CSV.
--   * The House Clerk's member history lists Kannan Srinivasan in House
--     District 26 for 2024 (to Jan. 7, 2025) and Eric J. Phillips in House
--     District 48 for 2024 to 2026 (members 10036 and 10046). No other
--     member in those sessions shares either name.
--   * Each donor record's only other rows are its own FEC gifts (3 and 1),
--     which stay where they are.
--
-- What it does, in blocks that each finish in seconds:
--   1. a log table, locked from the API like migration 314's
--   2. log every votes row and voted_on relationship on the donor records
--   3. move the votes rows               (Srinivasan 4,218; Phillips 3,056)
--   4. move the voted_on relationships   (Srinivasan 2,607; Phillips 2,093)
--   5. give each candidate record its LIS key (va_lis:S0133, va_lis:H0384)
--      so the vote loader finds it next time; the VPAP key moves to
--      internal_key_aliases, where the VPAP loader also looks. The twin
--      marks come off; each donor record gets a note.
--   6. refresh the data center study cache, which reads the votes table
--   7. the ledger row, by hand (the connector drops long runs)
--
-- Rollback: the log holds every moved row id with its old entity id.
--
-- Checked after applying: 11,974 rows logged, none unmoved. The donor records
-- hold no votes rows and no relationships; their FEC gifts (3 and 1) stayed.
-- anon and authenticated have no select on the log; RLS is on.
-- audit-officials.js rerun: 22,393 of 22,393 matched votes table rows agree
-- with LIS, none on an out-of-state record; 1,098 gifts on members who voted,
-- each committee naming its member; no gift split from its member's votes.
-- The money view rebuilt from production without its staging crosswalk: no
-- gift line or action changed.
-- With the 2024 LIS files saved the same day, all 7,274 moved votes rows were
-- read against LIS under each member's own number (H0381 and S0133; H0384):
-- 7,215 match and none differs. The other 59 are the 2024 special session,
-- whose files are not saved.

-- Block 1 --------------------------------------------------------------------
create table if not exists public.qpq_vote_identity_fix_20261103 (
  table_name text not null check (table_name in ('votes', 'relationships')),
  row_id uuid not null,
  old_entity_id uuid not null,
  new_entity_id uuid not null,
  moved_at timestamptz,
  primary key (table_name, row_id)
);
alter table public.qpq_vote_identity_fix_20261103 enable row level security;
revoke all on table public.qpq_vote_identity_fix_20261103 from anon, authenticated;

-- Block 2 --------------------------------------------------------------------
with pairs(old_id, new_id) as (values
  ('7ee985ae-3cf7-4264-afc8-89441a0b7b46'::uuid, 'dac3168b-aa79-4760-bece-f34cddc7d42b'::uuid),
  ('c322ec55-0cc6-48ba-b871-14653c0bc2cd'::uuid, '4ab48ba1-c33b-446a-8483-76dd9a167f63'::uuid))
insert into public.qpq_vote_identity_fix_20261103 (table_name, row_id, old_entity_id, new_entity_id)
select 'votes', v.id, p.old_id, p.new_id from public.votes v join pairs p on v.member_entity_id = p.old_id
union all
select 'relationships', r.id, p.old_id, p.new_id from public.relationships r join pairs p on r.source_entity_id = p.old_id
 where r.relationship_type = 'voted_on'
on conflict do nothing;

-- Block 3 --------------------------------------------------------------------
update public.votes v set member_entity_id = l.new_entity_id
  from public.qpq_vote_identity_fix_20261103 l
 where l.table_name = 'votes' and l.row_id = v.id and v.member_entity_id = l.old_entity_id;
update public.qpq_vote_identity_fix_20261103 set moved_at = now() where table_name = 'votes' and moved_at is null;

-- Block 4 --------------------------------------------------------------------
update public.relationships r set source_entity_id = l.new_entity_id
  from public.qpq_vote_identity_fix_20261103 l
 where l.table_name = 'relationships' and l.row_id = r.id and r.source_entity_id = l.old_entity_id;
update public.qpq_vote_identity_fix_20261103 set moved_at = now() where table_name = 'relationships' and moved_at is null;

-- Block 5 --------------------------------------------------------------------
update public.entities set
  description = 'Member of the Virginia General Assembly (Senate; House of Delegates in 2024). Committees: Srinivasan for Delegate - Kannan, Srinivasan for Senate - Kannan (VPAP).',
  external_ids = external_ids || jsonb_build_object('internal_key', 'va_lis:S0133', 'va_lis_member', 'S0133',
    'internal_key_aliases', jsonb_build_array('vpap_candidate:255574')),
  metadata = (metadata - 'possible_twin_ids') || jsonb_build_object('legislature', 'va_general_assembly', 'chamber', 'senate',
    'vote_identity_fix', 'migration 316, 2026-11-03: Virginia roll-call votes moved here from 7ee985ae-3cf7-4264-afc8-89441a0b7b46, an FEC contributor in Chelmsford, MA, who is a different person')
 where id = 'dac3168b-aa79-4760-bece-f34cddc7d42b' and external_ids->>'internal_key' = 'vpap_candidate:255574';
update public.entities set
  description = 'Member of the Virginia General Assembly (House of Delegates). Committee: Phillips for Delegate - Eric (VPAP).',
  external_ids = external_ids || jsonb_build_object('internal_key', 'va_lis:H0384', 'va_lis_member', 'H0384',
    'internal_key_aliases', jsonb_build_array('vpap_candidate:380864')),
  metadata = (metadata - 'possible_twin_ids') || jsonb_build_object('legislature', 'va_general_assembly', 'chamber', 'house',
    'vote_identity_fix', 'migration 316, 2026-11-03: Virginia roll-call votes moved here from c322ec55-0cc6-48ba-b871-14653c0bc2cd, an FEC contributor in Atlanta, GA, who is a different person')
 where id = '4ab48ba1-c33b-446a-8483-76dd9a167f63' and external_ids->>'internal_key' = 'vpap_candidate:380864';
update public.entities set metadata = metadata || jsonb_build_object('vote_identity_fix',
    'migration 316, 2026-11-03: not the Virginia senator; the senator''s roll-call votes moved to dac3168b-aa79-4760-bece-f34cddc7d42b')
 where id = '7ee985ae-3cf7-4264-afc8-89441a0b7b46';
update public.entities set metadata = metadata || jsonb_build_object('vote_identity_fix',
    'migration 316, 2026-11-03: not the Virginia delegate; the delegate''s roll-call votes moved to 4ab48ba1-c33b-446a-8483-76dd9a167f63')
 where id = 'c322ec55-0cc6-48ba-b871-14653c0bc2cd';

-- Block 6 --------------------------------------------------------------------
select public.refresh_data_center_study_cache();

-- Rollback (not run) ---------------------------------------------------------
-- update public.votes v set member_entity_id = l.old_entity_id from public.qpq_vote_identity_fix_20261103 l
--  where l.table_name = 'votes' and l.row_id = v.id;
-- update public.relationships r set source_entity_id = l.old_entity_id from public.qpq_vote_identity_fix_20261103 l
--  where l.table_name = 'relationships' and l.row_id = r.id;
-- update public.entities set
--   description = 'Virginia candidate for Senate (Democrat); committee: Srinivasan for Senate - Kannan (VPAP).',
--   external_ids = '{"internal_key":"vpap_candidate:255574","vpap_candidate_id":"255574"}',
--   metadata = (metadata - 'legislature' - 'chamber' - 'vote_identity_fix') || '{"possible_twin_ids":["7ee985ae-3cf7-4264-afc8-89441a0b7b46"]}'
--  where id = 'dac3168b-aa79-4760-bece-f34cddc7d42b';
-- update public.entities set
--   description = 'Virginia candidate for House (Republican); committee: Phillips for Delegate - Eric (VPAP).',
--   external_ids = '{"internal_key":"vpap_candidate:380864","vpap_candidate_id":"380864"}',
--   metadata = (metadata - 'legislature' - 'chamber' - 'vote_identity_fix') || '{"possible_twin_ids":["c322ec55-0cc6-48ba-b871-14653c0bc2cd"]}'
--  where id = '4ab48ba1-c33b-446a-8483-76dd9a167f63';
-- update public.entities set metadata = metadata - 'vote_identity_fix'
--  where id in ('7ee985ae-3cf7-4264-afc8-89441a0b7b46', 'c322ec55-0cc6-48ba-b871-14653c0bc2cd');
-- select public.refresh_data_center_study_cache();
