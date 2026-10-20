-- 240_in_hea1210_roll_call_votes.sql
--
-- DC-6 / DC-7 Indiana (docs/reports/WORK-PLAN.md, "Study — Data center
-- money and policy"). Per-legislator votes on every recorded roll call of
-- HB 1210 (124th General Assembly, 2nd Regular Session, 2026; "Department
-- of local government finance"; P.L. 157-2026), the act whose SECTION 100
-- adds IC 6-2.5-15-15.5, the data center local payment of "not more than
-- one percent" of the electricity sales-tax exemption (outcome
-- in-hea1210-2026, loaded by migration 193). Migration 193 recorded votes
-- only for the ten sponsors and conferees; this loads all 150 members.
--
-- Source: the five roll-call PDFs on iga.in.gov, re-read 2026-10-20:
--   HB1210.175_H  House third reading         Feb 2   82 yea  1 nay 13 excused 4 not voting
--   HB1210.197_S  Senate amendment 8 (Young M) Feb 19  9 yea 38 nay  1 excused 2 not voting (failed)
--   HB1210.242_S  Senate third reading         Feb 24 38 yea 10 nay  2 excused 0 not voting
--   HB1210.324_S  Senate conference report     Feb 27 48 yea  0 nay  0 excused 2 not voting
--   HB1210.415_H  House conference report      Feb 27 91 yea  3 nay  5 excused 1 not voting
-- Every name list sums to the printed totals and each roll covers its full
-- chamber (100 House, 50 Senate). "Mr. Speaker" on the House rolls is
-- Speaker Todd Huston. The Senate's presiding officer is the Lieutenant
-- Governor, not a member, and is not on the Senate lists.
--
-- votes rows: chamber house/senate, congress = 124 (General Assembly),
-- session = 2, roll_number = the roll-call number printed on the PDF,
-- vote_position yea / nay / not_voting. Indiana's "excused" is stored as
-- not_voting (the vocabulary every vote query uses) with
-- metadata.iga_position = 'excused' keeping the clerk's word.
--
-- Members. Each roll-call surname was matched to the 2026 roster on
-- iga.in.gov/legislative/2026/legislators (150 members; initials resolve
-- Pierce K/M, Smith H/V, Miller D/K, Jackson C (House) / Jackson L
-- (Senate), Walker G/K, Johnson B), then to the member's own candidate
-- committee in the Indiana Election Division bulk files 2023-2026 (first
-- name or its nickname must match the filed legal name: Ed Charbonneau =
-- Edward E Charbonneau, Robb Greene = Robert Richard Greene III, Alex
-- Zimmerman = James A Zimmerman). Four were settled by committee name:
-- J.D. Prescott 7090 ("J.D. Prescott for State Representative"), Heath
-- VanNatter 5759 (filed "Van Natter"), John Bartlett 5600 ("John L
-- Bartlett House 95 Committee", not 7644, a John Eugene Bartlett), Julie
-- McGuire 7632 (her House committee, not 7969, her 2024 lieutenant
-- governor committee). The member is keyed in_ied_candidate:<FileNumber>,
-- the key scripts/ingest/in-ied-contributions.js uses, so votes and money
-- sit on one row. 131 of the 150 rows exist; the other 19 are created here.
-- Seven of those 19 share a name only with an FEC contributor in another
-- state and get the "(Indiana)" suffix, as the loader would: Gregory Porter
-- (MO), Hunter Smith (CT), James Buck (NC), Jim Lucas (WA), John Bartlett
-- (NJ), Michael Young (NY), Vernon Smith (FL). Idempotent.
--
-- Applied live 2026-10-20 through the Supabase connector: 350 votes rows
-- (175: 82-1-13-4, 197: 9-38-1-2, 242: 38-10-2-0, 324: 48-0-0-2,
-- 415: 91-3-5-1, yea-nay-excused-not voting), 140 new voted_on edges and
-- the ten migration-193 edges rewritten (150 in all), 19 new member rows.

begin;

insert into sources (title, url, publication, date, type) values
  ('HB 1210 (2026) roll call 175 - House third reading, Feb 2, 2026', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.175_H.pdf', 'Indiana General Assembly', '2026-02-02', 'government_record'),
  ('HB 1210 (2026) roll call 197 - Senate Amendment 8', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.197_S.pdf', 'Indiana General Assembly', '2026-02-19', 'government_record'),
  ('HB 1210 (2026) roll call 242 - Senate third reading, Feb 24, 2026', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.242_S.pdf', 'Indiana General Assembly', '2026-02-24', 'government_record'),
  ('HB 1210 (2026) roll call 324 - Senate conference committee report, Feb 27, 2026', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'Indiana General Assembly', '2026-02-27', 'government_record'),
  ('HB 1210 (2026) roll call 415 - House conference committee report, Feb 27, 2026', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf', 'Indiana General Assembly', '2026-02-27', 'government_record'),
  ('Legislators for 2026 Session (Indiana General Assembly)', 'https://iga.in.gov/legislative/2026/legislators', 'Indiana General Assembly', '2026-10-20', 'government_record')
on conflict (url) do nothing;

-- 1. Members with no row yet (keyed as the Indiana loader keys them).
create temp table in_new_people (internal_key text, name text, description text, metadata jsonb) on commit drop;
insert into in_new_people values
  ('in_ied_candidate:7905', 'Andrew Ireland', 'Indiana House member (Republican, District 90), 124th General Assembly; committee: Ireland for Indiana Inc. (Indiana Election Division file no. 7905).', '{"state": "IN", "role": "Indiana House District 90 (R)", "in_ied_file_number": "7905", "in_ied_committee": "Ireland for Indiana Inc.", "in_ied_candidate_name": "Andrew James Ireland", "iga_legislator_id": "legislator_andrew_ireland_1", "party": "R", "chamber": "house", "district": 90}'),
  ('in_ied_candidate:4796', 'Bruce Borders', 'Indiana House member (Republican, District 45), 124th General Assembly; committee: Friends for Bruce Borders (Indiana Election Division file no. 4796).', '{"state": "IN", "role": "Indiana House District 45 (R)", "in_ied_file_number": "4796", "in_ied_committee": "Friends for Bruce Borders", "in_ied_candidate_name": "Bruce Alan Borders", "iga_legislator_id": "legislator_bruce_borders_1", "party": "R", "chamber": "house", "district": 45}'),
  ('in_ied_candidate:7182', 'Chris Campbell', 'Indiana House member (Democrat, District 26), 124th General Assembly; committee: Committee to Elect Campbell (Indiana Election Division file no. 7182).', '{"state": "IN", "role": "Indiana House District 26 (D)", "in_ied_file_number": "7182", "in_ied_committee": "Committee to Elect Campbell", "in_ied_candidate_name": "Christine Anne Campbell", "iga_legislator_id": "legislator_christine_campbell_1", "party": "D", "chamber": "house", "district": 26}'),
  ('in_ied_candidate:3546', 'Gregory Porter', 'Indiana House member (Democrat, District 96), 124th General Assembly; committee: Gregory W. Porter for State Representative District 96 (Indiana Election Division file no. 3546).', '{"state": "IN", "role": "Indiana House District 96 (D)", "in_ied_file_number": "3546", "in_ied_committee": "Gregory W. Porter for State Representative District 96", "in_ied_candidate_name": "GREGORY PORTER", "iga_legislator_id": "legislator_gregory_porter_115", "party": "D", "chamber": "house", "district": 96}'),
  ('in_ied_candidate:7843', 'Hunter Smith', 'Indiana House member (Republican, District 24), 124th General Assembly; committee: Hunter Smith For Indiana (Indiana Election Division file no. 7843).', '{"state": "IN", "role": "Indiana House District 24 (R)", "in_ied_file_number": "7843", "in_ied_committee": "Hunter Smith For Indiana", "in_ied_candidate_name": "Hunter Dwight Smith", "iga_legislator_id": "legislator_hunter_smith_1", "party": "R", "chamber": "house", "district": 24}'),
  ('in_ied_candidate:3844', 'James Buck', 'Indiana Senate member (Republican, District 21), 124th General Assembly; committee: Citizens for Buck (Indiana Election Division file no. 3844).', '{"state": "IN", "role": "Indiana Senate District 21 (R)", "in_ied_file_number": "3844", "in_ied_committee": "Citizens for Buck", "in_ied_candidate_name": "JAMES R BUCK", "iga_legislator_id": "legislator_james_buck_124", "party": "R", "chamber": "senate", "district": 21}'),
  ('in_ied_candidate:5914', 'Jim Lucas', 'Indiana House member (Republican, District 69), 124th General Assembly; committee: Friends of Jim Lucas (Indiana Election Division file no. 5914).', '{"state": "IN", "role": "Indiana House District 69 (R)", "in_ied_file_number": "5914", "in_ied_committee": "Friends of Jim Lucas", "in_ied_candidate_name": "James Thomas Lucas", "iga_legislator_id": "legislator_jim_lucas_1123", "party": "R", "chamber": "house", "district": 69}'),
  ('in_ied_candidate:5600', 'John Bartlett', 'Indiana House member (Democrat, District 95), 124th General Assembly; committee: John L Bartlett House 95 Committee (Indiana Election Division file no. 5600).', '{"state": "IN", "role": "Indiana House District 95 (D)", "in_ied_file_number": "5600", "in_ied_committee": "John L Bartlett House 95 Committee", "in_ied_candidate_name": "John L Bartlett", "iga_legislator_id": "legislator_john_bartlett_942", "party": "D", "chamber": "house", "district": 95}'),
  ('in_ied_candidate:7632', 'Julie McGuire', 'Indiana House member (Republican, District 93), 124th General Assembly; committee: Julie McGuire for State Representative (Indiana Election Division file no. 7632).', '{"state": "IN", "role": "Indiana House District 93 (R)", "in_ied_file_number": "7632", "in_ied_committee": "Julie McGuire for State Representative", "in_ied_candidate_name": "Julie Anne McGuire", "iga_legislator_id": "legislator_julie_mcguire_1", "party": "R", "chamber": "house", "district": 93}'),
  ('in_ied_candidate:7973', 'La Keisha Jackson', 'Indiana Senate member (Democrat, District 34), 124th General Assembly; committee: Jackson for Senate (Indiana Election Division file no. 7973).', '{"state": "IN", "role": "Indiana Senate District 34 (D)", "in_ied_file_number": "7973", "in_ied_committee": "Jackson for Senate", "in_ied_candidate_name": "La Keisha Jackson", "iga_legislator_id": "legislator_la_keisha_jackson_1", "party": "D", "chamber": "senate", "district": 34}'),
  ('in_ied_candidate:7578', 'Lorissa Sweet', 'Indiana House member (Republican, District 50), 124th General Assembly; committee: Friends of Lorissa Sweet (Indiana Election Division file no. 7578).', '{"state": "IN", "role": "Indiana House District 50 (R)", "in_ied_file_number": "7578", "in_ied_committee": "Friends of Lorissa Sweet", "in_ied_candidate_name": "Lorissa Christine Sweet", "iga_legislator_id": "legislator_lorissa_sweet_1", "party": "R", "chamber": "house", "district": 50}'),
  ('in_ied_candidate:7032', 'Matt Hostettler', 'Indiana House member (Republican, District 64), 124th General Assembly; committee: Friends of Matt Hostettler (Indiana Election Division file no. 7032).', '{"state": "IN", "role": "Indiana House District 64 (R)", "in_ied_file_number": "7032", "in_ied_committee": "Friends of Matt Hostettler", "in_ied_candidate_name": "Matthew Douglas Hostettler", "iga_legislator_id": "legislator_matthew_hostettler_1", "party": "R", "chamber": "house", "district": 64}'),
  ('in_ied_candidate:1907', 'Michael Young', 'Indiana Senate member (Republican, District 35), 124th General Assembly; committee: Young for State Senate, also filed as "Richard Young"; candidate name filed as "R Michael Young" (Indiana Election Division file no. 1907).', '{"state": "IN", "role": "Indiana Senate District 35 (R)", "in_ied_file_number": "1907", "in_ied_committee": "Young for State Senate", "in_ied_candidate_name": "R Michael Young", "iga_legislator_id": "legislator_r_michael_young_645", "party": "R", "chamber": "senate", "district": 35}'),
  ('in_ied_candidate:8110', 'Randy Novak', 'Indiana House member (Democrat, District 9), 124th General Assembly; committee: Committee to Elect Randy Novak (Indiana Election Division file no. 8110).', '{"state": "IN", "role": "Indiana House District 9 (D)", "in_ied_file_number": "8110", "in_ied_committee": "Committee to Elect Randy Novak", "in_ied_candidate_name": "Randall J Novak", "iga_legislator_id": "legislator_randy_novak_1", "party": "D", "chamber": "house", "district": 9}'),
  ('in_ied_candidate:7388', 'Renee Pack', 'Indiana House member (Democrat, District 92), 124th General Assembly; committee: Renee Pack for State Representative (Indiana Election Division file no. 7388).', '{"state": "IN", "role": "Indiana House District 92 (D)", "in_ied_file_number": "7388", "in_ied_committee": "Renee Pack for State Representative", "in_ied_candidate_name": "Renee Pack", "iga_legislator_id": "legislator_renee_pack_1", "party": "D", "chamber": "house", "district": 92}'),
  ('in_ied_candidate:6244', 'Robin Shackleford', 'Indiana House member (Democrat, District 98), 124th General Assembly; committee: Shackleford for House (Indiana Election Division file no. 6244).', '{"state": "IN", "role": "Indiana House District 98 (D)", "in_ied_file_number": "6244", "in_ied_committee": "Shackleford for House", "in_ied_candidate_name": "Robin Cheri Shackleford", "iga_legislator_id": "legislator_robin_shackleford_1128", "party": "D", "chamber": "house", "district": 98}'),
  ('in_ied_candidate:4008', 'Sue Errington', 'Indiana House member (Democrat, District 34), 124th General Assembly; committee: Friends of Sue Errington (Indiana Election Division file no. 4008).', '{"state": "IN", "role": "Indiana House District 34 (D)", "in_ied_file_number": "4008", "in_ied_committee": "Friends of Sue Errington", "in_ied_candidate_name": "SUE E ERRINGTON", "iga_legislator_id": "legislator_sue_errington_866", "party": "D", "chamber": "house", "district": 34}'),
  ('in_ied_candidate:3503', 'Vanessa Summers', 'Indiana House member (Democrat, District 99), 124th General Assembly; committee: VANESSA J. SUMMERS FOR STATE REPRESENTATIVE (Indiana Election Division file no. 3503).', '{"state": "IN", "role": "Indiana House District 99 (D)", "in_ied_file_number": "3503", "in_ied_committee": "VANESSA J. SUMMERS FOR STATE REPRESENTATIVE", "in_ied_candidate_name": "VANESSA J. SUMMERS", "iga_legislator_id": "legislator_vanessa_summers_231", "party": "D", "chamber": "house", "district": 99}'),
  ('in_ied_candidate:3299', 'Vernon Smith', 'Indiana House member (Democrat, District 14), 124th General Assembly; committee: COMMITTEE TO ELECT DR. VERNON G. SMITH ST. REP. (Indiana Election Division file no. 3299).', '{"state": "IN", "role": "Indiana House District 14 (D)", "in_ied_file_number": "3299", "in_ied_committee": "COMMITTEE TO ELECT DR. VERNON G. SMITH ST. REP.", "in_ied_candidate_name": "VERNON G. SMITH", "iga_legislator_id": "legislator_vernon_smith_230", "party": "D", "chamber": "house", "district": 14}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = 'person')
            then p.name || ' (Indiana)' else p.name end,
       'person', p.description,
       jsonb_build_object('internal_key', p.internal_key, 'in_ied_file_number', p.metadata->>'in_ied_file_number'),
       p.metadata || '{"source":"migration_240"}'::jsonb, array[]::text[]
from in_new_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

-- 2. Roll calls and members.
create temp table in_rc (roll_number integer, chamber text, vote_date date, motion text, summary text, url text) on commit drop;
insert into in_rc values
  (175, 'house',  '2026-02-02', 'Third reading', 'House third reading, Feb 2, 2026 (passed 82-1; 13 excused, 4 not voting)', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.175_H.pdf'),
  (197, 'senate', '2026-02-19', 'Amendment 8 (Young M), second reading', 'Senate Amendment 8 (Young M), second reading, Feb 19, 2026 (failed 9-38; 1 excused, 2 not voting)', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.197_S.pdf'),
  (242, 'senate', '2026-02-24', 'Third reading', 'Senate third reading, Feb 24, 2026 (passed 38-10; 2 excused)', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.242_S.pdf'),
  (324, 'senate', '2026-02-27', 'Conference Committee Report 1', 'Senate conference committee report, Feb 27, 2026 (adopted 48-0; 2 not voting)', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf'),
  (415, 'house',  '2026-02-27', 'Conference Committee Report 1', 'House conference committee report, Feb 27, 2026 (adopted 91-3; 5 excused, 1 not voting)', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf');

create temp table in_member (iga_id text, member_name text, party text, chamber text, district integer, entity_key text) on commit drop;
insert into in_member values
  ('legislator_aaron_freeman_1', 'Aaron Freeman', 'R', 'senate', 32, 'in_ied_candidate:6775'),
  ('legislator_alaina_shonkwiler_1', 'Alaina Shonkwiler', 'R', 'house', 29, 'in_ied_candidate:7787'),
  ('legislator_alex_burton_1', 'Alex Burton', 'D', 'house', 77, 'in_ied_candidate:7925'),
  ('legislator_alex_zimmerman_1', 'Alex Zimmerman', 'R', 'house', 67, 'in_ied_candidate:7805'),
  ('legislator_andrea_hunley_1', 'Andrea Hunley', 'D', 'senate', 46, 'in_ied_candidate:7583'),
  ('legislator_andrew_ireland_1', 'Andrew Ireland', 'R', 'house', 90, 'in_ied_candidate:7905'),
  ('legislator_beau_baird_1', 'Beau Baird', 'R', 'house', 44, 'in_ied_candidate:7146'),
  ('legislator_becky_cash_1', 'Becky Cash', 'R', 'house', 25, 'in_ied_candidate:7531'),
  ('legislator_ben_smaltz_1118', 'Ben Smaltz', 'R', 'house', 52, 'in_ied_candidate:6461'),
  ('legislator_blake_doriot_1', 'Blake Doriot', 'R', 'senate', 12, 'in_ied_candidate:6765'),
  ('legislator_blake_johnson_1', 'Blake Johnson', 'D', 'house', 100, 'in_ied_candidate:7379'),
  ('legislator_bradford_barrett_1', 'Brad Barrett', 'R', 'house', 56, 'in_ied_candidate:7106'),
  ('legislator_brett_clark_1', 'Brett Clark', 'R', 'senate', 24, 'in_ied_candidate:7810'),
  ('legislator_brian_buchanan_1', 'Brian Buchanan', 'R', 'senate', 7, 'in_ied_candidate:7194'),
  ('legislator_bruce_borders_1', 'Bruce Borders', 'R', 'house', 45, 'in_ied_candidate:4796'),
  ('legislator_carey_hamilton_1', 'Carey Hamilton', 'D', 'house', 87, 'in_ied_candidate:6894'),
  ('legislator_carolyn_jackson_1', 'Carolyn Jackson', 'D', 'house', 1, 'in_ied_candidate:7041'),
  ('legislator_cherrish_pryor_990', 'Cherrish Pryor', 'D', 'house', 94, 'in_ied_candidate:5729'),
  ('legislator_christine_campbell_1', 'Chris Campbell', 'D', 'house', 26, 'in_ied_candidate:7182'),
  ('legislator_chris_garten_1', 'Chris Garten', 'R', 'senate', 45, 'in_ied_candidate:6972'),
  ('legislator_chris_jeter_1', 'Chris Jeter', 'R', 'house', 88, 'in_ied_candidate:7315'),
  ('legislator_christopher_judy_1', 'Chris Judy', 'R', 'house', 83, 'in_ied_candidate:6601'),
  ('legislator_chris_may_1', 'Chris May', 'R', 'house', 65, 'in_ied_candidate:6806'),
  ('legislator_charles_moseley_973', 'Chuck Moseley', 'D', 'house', 10, 'in_ied_candidate:5575'),
  ('legislator_cindy_ledbetter_1', 'Cindy Ledbetter', 'R', 'house', 75, 'in_ied_candidate:7349'),
  ('legislator_cory_criswell_1', 'Cory Criswell', 'R', 'house', 54, 'in_ied_candidate:7652'),
  ('legislator_craig_haggard_1', 'Craig Haggard', 'R', 'house', 57, 'in_ied_candidate:7558'),
  ('legislator_craig_snow_1', 'Craig Snow', 'R', 'house', 22, 'in_ied_candidate:7342'),
  ('legislator_cyndi_carrasco_1', 'Cyndi Carrasco', 'R', 'senate', 36, 'in_ied_candidate:7828'),
  ('legislator_dale_devon_1108', 'Dale DeVon', 'R', 'house', 5, 'in_ied_candidate:6213'),
  ('legislator_dan_dernulc_1', 'Dan Dernulc', 'R', 'senate', 1, 'in_ied_candidate:7618'),
  ('legislator_danny_lopez_1', 'Danny Lopez', 'R', 'house', 39, 'in_ied_candidate:7827'),
  ('legislator_daryl_schmitt_1', 'Daryl Schmitt', 'R', 'senate', 48, 'in_ied_candidate:8002'),
  ('legislator_david_hall_1', 'Dave Hall', 'R', 'house', 62, 'in_ied_candidate:7559'),
  ('legislator_dave_heine_1', 'Dave Heine', 'R', 'house', 85, 'in_ied_candidate:6771'),
  ('legislator_david_abbott_1', 'David Abbott', 'R', 'house', 18, 'in_ied_candidate:7109'),
  ('legislator_david_niezgodski_1', 'David Niezgodski', 'D', 'senate', 10, 'in_ied_candidate:6815'),
  ('legislator_doug_miller_1', 'Doug Miller', 'R', 'house', 48, 'in_ied_candidate:6549'),
  ('legislator_earl_harris_1', 'Earl Harris', 'D', 'house', 2, 'in_ied_candidate:6768'),
  ('legislator_ed_charbonneau_919', 'Ed Charbonneau', 'R', 'senate', 5, 'in_ied_candidate:5538'),
  ('legislator_edmond_soliday_864', 'Edmond Soliday', 'R', 'house', 4, 'in_ied_candidate:5479'),
  ('legislator_edward_clere_984', 'Edward Clere', 'R', 'house', 72, 'in_ied_candidate:5653'),
  ('legislator_edward_delaney_988', 'Edward DeLaney', 'D', 'house', 86, 'in_ied_candidate:5647'),
  ('legislator_elizabeth_rowray_1', 'Elizabeth Rowray', 'R', 'house', 35, 'in_ied_candidate:7402'),
  ('legislator_eric_bassler_1', 'Eric Bassler', 'R', 'senate', 39, 'in_ied_candidate:6504'),
  ('legislator_eric_koch_1', 'Eric Koch', 'R', 'senate', 44, 'in_ied_candidate:4735'),
  ('legislator_ethan_lawson_1', 'Ethan Lawson', 'R', 'house', 53, 'in_ied_candidate:7860'),
  ('legislator_ethan_manning_1', 'Ethan Manning', 'R', 'house', 23, 'in_ied_candidate:7058'),
  ('legislator_fady_qaddoura_1', 'Fady Qaddoura', 'D', 'senate', 30, 'in_ied_candidate:7258'),
  ('legislator_garrett_bascom_1', 'Garrett Bascom', 'R', 'house', 68, 'in_ied_candidate:7858'),
  ('legislator_gary_byrne_1', 'Gary Byrne', 'R', 'senate', 47, 'in_ied_candidate:7654'),
  ('legislator_greg_goode_1', 'Greg Goode', 'R', 'senate', 38, 'in_ied_candidate:7829'),
  ('legislator_greg_taylor_976', 'Greg Taylor', 'D', 'senate', 33, 'in_ied_candidate:5688'),
  ('legislator_greg_walker_867', 'Greg Walker', 'R', 'senate', 41, 'in_ied_candidate:5340'),
  ('legislator_gregory_porter_115', 'Gregory Porter', 'D', 'house', 96, 'in_ied_candidate:3546'),
  ('legislator_gregory_steuerwald_927', 'Gregory Steuerwald', 'R', 'house', 40, 'in_ied_candidate:5559'),
  ('legislator_harold_slager_1111', 'Harold Slager', 'R', 'house', 15, 'in_ied_candidate:6234'),
  ('legislator_heath_vannatter_956', 'Heath VanNatter', 'R', 'house', 38, 'in_ied_candidate:5759'),
  ('legislator_hunter_smith_1', 'Hunter Smith', 'R', 'house', 24, 'in_ied_candidate:7843'),
  ('legislator_jd_ford_1', 'J.D. Ford', 'D', 'senate', 29, 'in_ied_candidate:6499'),
  ('legislator_john_prescott_1', 'J.D. Prescott', 'R', 'house', 33, 'in_ied_candidate:7090'),
  ('legislator_jack_jordan_1', 'Jack Jordan', 'R', 'house', 17, 'in_ied_candidate:6715'),
  ('legislator_jake_teshka_1', 'Jake Teshka', 'R', 'house', 7, 'in_ied_candidate:7330'),
  ('legislator_james_buck_124', 'James Buck', 'R', 'senate', 21, 'in_ied_candidate:3844'),
  ('legislator_james_tomes_1041', 'James Tomes', 'R', 'senate', 49, 'in_ied_candidate:4950'),
  ('legislator_jean_leising_136', 'Jean Leising', 'R', 'senate', 42, 'in_ied_candidate:5609'),
  ('legislator_jeff_raatz_1', 'Jeff Raatz', 'R', 'senate', 27, 'in_ied_candidate:6553'),
  ('legislator_jeffrey_thompson_529', 'Jeffrey Thompson', 'R', 'house', 28, 'in_ied_candidate:4383'),
  ('legislator_jennifer_meltzer_1', 'Jennifer Meltzer', 'R', 'house', 73, 'in_ied_candidate:7566'),
  ('legislator_jim_lucas_1123', 'Jim Lucas', 'R', 'house', 69, 'in_ied_candidate:5914'),
  ('legislator_jim_pressel_1', 'Jim Pressel', 'R', 'house', 20, 'in_ied_candidate:6752'),
  ('legislator_joanna_king_1', 'Joanna King', 'R', 'house', 49, 'in_ied_candidate:6711'),
  ('legislator_john_bartlett_942', 'John Bartlett', 'D', 'house', 95, 'in_ied_candidate:5600'),
  ('legislator_julie_mcguire_1', 'Julie McGuire', 'R', 'house', 93, 'in_ied_candidate:7632'),
  ('legislator_julie_olthoff_1', 'Julie Olthoff', 'R', 'house', 19, 'in_ied_candidate:6603'),
  ('legislator_justin_busch_1', 'Justin Busch', 'R', 'senate', 16, 'in_ied_candidate:7253'),
  ('legislator_justin_moed_908', 'Justin Moed', 'D', 'house', 97, 'in_ied_candidate:6283'),
  ('legislator_karen_engleman_1', 'Karen Engleman', 'R', 'house', 70, 'in_ied_candidate:6865'),
  ('legislator_kendell_culp_1', 'Kendell Culp', 'R', 'house', 16, 'in_ied_candidate:7560'),
  ('legislator_kyle_miller_1', 'Kyle Miller', 'D', 'house', 82, 'in_ied_candidate:7030'),
  ('legislator_kyle_pierce_1', 'Kyle Pierce', 'R', 'house', 36, 'in_ied_candidate:7398'),
  ('legislator_kyle_walker_1', 'Kyle Walker', 'R', 'senate', 31, 'in_ied_candidate:7458'),
  ('legislator_la_keisha_jackson_1', 'La Keisha Jackson', 'D', 'senate', 34, 'in_ied_candidate:7973'),
  ('legislator_linda_rogers_1', 'Linda Rogers', 'R', 'senate', 11, 'in_ied_candidate:6971'),
  ('legislator_lindsay_patterson_1', 'Lindsay Patterson', 'R', 'house', 55, 'in_ied_candidate:7653'),
  ('legislator_liz_brown_1', 'Liz Brown', 'R', 'senate', 15, 'in_ied_candidate:6529'),
  ('legislator_lonnie_randolph_160', 'Lonnie Randolph', 'D', 'senate', 2, 'in_ied_candidate:5719'),
  ('legislator_lori_goss_reaves_1', 'Lori Goss-Reaves', 'R', 'house', 31, 'in_ied_candidate:7797'),
  ('legislator_lorissa_sweet_1', 'Lorissa Sweet', 'R', 'house', 50, 'in_ied_candidate:7578'),
  ('legislator_mark_genda_1', 'Mark Genda', 'R', 'house', 41, 'in_ied_candidate:7648'),
  ('legislator_mark_spencer_1', 'Mark Spencer', 'D', 'senate', 3, 'in_ied_candidate:7931'),
  ('legislator_martin_carbaugh_1125', 'Martin Carbaugh', 'R', 'house', 81, 'in_ied_candidate:6271'),
  ('legislator_matt_commons_1', 'Matt Commons', 'R', 'house', 13, 'in_ied_candidate:7795'),
  ('legislator_matthew_hostettler_1', 'Matt Hostettler', 'R', 'house', 64, 'in_ied_candidate:7032'),
  ('legislator_matthew_lehman_987', 'Matt Lehman', 'R', 'house', 79, 'in_ied_candidate:5693'),
  ('legislator_matthew_pierce_708', 'Matt Pierce', 'D', 'house', 61, 'in_ied_candidate:4767'),
  ('legislator_maureen_bauer_1', 'Maureen Bauer', 'D', 'house', 6, 'in_ied_candidate:7359'),
  ('legislator_michael_crider_1130', 'Michael Crider', 'R', 'senate', 28, 'in_ied_candidate:6221'),
  ('legislator_michael_karickhoff_1027', 'Michael Karickhoff', 'R', 'house', 30, 'in_ied_candidate:5924'),
  ('legislator_r_michael_young_645', 'Michael Young', 'R', 'senate', 35, 'in_ied_candidate:1907'),
  ('legislator_michelle_davis_1', 'Michelle Davis', 'R', 'house', 58, 'in_ied_candidate:7341'),
  ('legislator_mike_andrade_1', 'Mike Andrade', 'D', 'house', 12, 'in_ied_candidate:7356'),
  ('legislator_mike_aylesworth_1', 'Mike Aylesworth', 'R', 'house', 11, 'in_ied_candidate:6606'),
  ('legislator_mike_bohacek_1', 'Mike Bohacek', 'R', 'senate', 8, 'in_ied_candidate:6838'),
  ('legislator_mike_gaskill_1', 'Mike Gaskill', 'R', 'senate', 25, 'in_ied_candidate:7057'),
  ('legislator_mitch_gore_1', 'Mitch Gore', 'D', 'house', 89, 'in_ied_candidate:7257'),
  ('legislator_nick_mckinley_1', 'Nick McKinley', 'R', 'senate', 17, 'in_ied_candidate:8151'),
  ('legislator_peggy_mayfield_1121', 'Peggy Mayfield', 'R', 'house', 60, 'in_ied_candidate:6339'),
  ('legislator_philip_giaquinta_879', 'Philip GiaQuinta', 'D', 'house', 80, 'in_ied_candidate:5365'),
  ('legislator_ragen_hatcher_1', 'Ragen Hatcher', 'D', 'house', 3, 'in_ied_candidate:7150'),
  ('legislator_randy_maxwell_1', 'Randy Maxwell', 'R', 'senate', 43, 'in_ied_candidate:7817'),
  ('legislator_randy_novak_1', 'Randy Novak', 'D', 'house', 9, 'in_ied_candidate:8110'),
  ('legislator_renee_pack_1', 'Renee Pack', 'D', 'house', 92, 'in_ied_candidate:7388'),
  ('legislator_rick_niemeyer_1109', 'Rick Niemeyer', 'R', 'senate', 6, 'in_ied_candidate:6355'),
  ('legislator_robb_greene_1', 'Robb Greene', 'R', 'house', 47, 'in_ied_candidate:7638'),
  ('legislator_robert_behning_187', 'Robert Behning', 'R', 'house', 91, 'in_ied_candidate:3511'),
  ('legislator_robert_heaton_1030', 'Robert Heaton', 'R', 'house', 46, 'in_ied_candidate:5579'),
  ('legislator_robert_morris_1021', 'Robert Morris', 'R', 'house', 84, 'in_ied_candidate:6124'),
  ('legislator_robin_shackleford_1128', 'Robin Shackleford', 'D', 'house', 98, 'in_ied_candidate:6244'),
  ('legislator_rodney_pol_1', 'Rodney Pol', 'D', 'senate', 4, 'in_ied_candidate:7580'),
  ('legislator_rodric_bray_1106', 'Rodric Bray', 'R', 'senate', 37, 'in_ied_candidate:6289'),
  ('legislator_ron_alting_538', 'Ron Alting', 'R', 'senate', 22, 'in_ied_candidate:4329'),
  ('legislator_ryan_dvorak_697', 'Ryan Dvorak', 'D', 'house', 8, 'in_ied_candidate:4795'),
  ('legislator_ryan_lauer_1', 'Ryan Lauer', 'R', 'house', 59, 'in_ied_candidate:6574'),
  ('legislator_ryan_mishler_801', 'Ryan Mishler', 'R', 'senate', 9, 'in_ied_candidate:5034'),
  ('legislator_scott_alexander_1', 'Scott Alexander', 'R', 'senate', 26, 'in_ied_candidate:7592'),
  ('legislator_scott_baldwin_1', 'Scott Baldwin', 'R', 'senate', 20, 'in_ied_candidate:7332'),
  ('legislator_shane_lindauer_1', 'Shane Lindauer', 'R', 'house', 63, 'in_ied_candidate:7006'),
  ('legislator_sheila_klinker_212', 'Sheila Klinker', 'D', 'house', 27, 'in_ied_candidate:1376'),
  ('legislator_shelli_yoder_1', 'Shelli Yoder', 'D', 'senate', 40, 'in_ied_candidate:7337'),
  ('legislator_spencer_deery_1', 'Spencer Deery', 'R', 'senate', 23, 'in_ied_candidate:7585'),
  ('legislator_stacey_donato_1', 'Stacey Donato', 'R', 'senate', 18, 'in_ied_candidate:7302'),
  ('legislator_stephen_bartels_1', 'Steve Bartels', 'R', 'house', 74, 'in_ied_candidate:7043'),
  ('legislator_sue_errington_866', 'Sue Errington', 'D', 'house', 34, 'in_ied_candidate:4008'),
  ('legislator_susan_glick_1048', 'Susan Glick', 'R', 'senate', 13, 'in_ied_candidate:6169'),
  ('legislator_tim_yocum_1', 'Tim Yocum', 'R', 'house', 42, 'in_ied_candidate:7941'),
  ('legislator_timothy_obrien_1', 'Timothy O''Brien', 'R', 'house', 78, 'in_ied_candidate:7503'),
  ('legislator_timothy_wesco_1025', 'Timothy Wesco', 'R', 'house', 21, 'in_ied_candidate:5958'),
  ('legislator_todd_huston_1114', 'Todd Huston', 'R', 'house', 37, 'in_ied_candidate:6207'),
  ('legislator_tony_isa_1', 'Tony Isa', 'R', 'house', 51, 'in_ied_candidate:7834'),
  ('legislator_tonya_pfaff_1', 'Tonya Pfaff', 'D', 'house', 43, 'in_ied_candidate:7061'),
  ('legislator_travis_holdman_955', 'Travis Holdman', 'R', 'senate', 19, 'in_ied_candidate:5752'),
  ('legislator_tyler_johnson_1', 'Tyler Johnson', 'R', 'senate', 14, 'in_ied_candidate:7542'),
  ('legislator_vanessa_summers_231', 'Vanessa Summers', 'D', 'house', 99, 'in_ied_candidate:3503'),
  ('legislator_vaneta_becker_228', 'Vaneta Becker', 'R', 'senate', 50, 'in_ied_candidate:1272'),
  ('legislator_vernon_smith_230', 'Vernon Smith', 'D', 'house', 14, 'in_ied_candidate:3299'),
  ('legislator_victoria_garcia_wilburn_1', 'Victoria Garcia Wilburn', 'D', 'house', 32, 'in_ied_candidate:7584'),
  ('legislator_wendy_dant_chesser_1', 'Wendy Dant Chesser', 'D', 'house', 71, 'in_ied_candidate:7970'),
  ('legislator_wendy_mcnamara_1046', 'Wendy McNamara', 'R', 'house', 76, 'in_ied_candidate:5906'),
  ('legislator_zach_payne_1', 'Zach Payne', 'R', 'house', 66, 'in_ied_candidate:7361');

-- Each member's votes as roll:position (yea / nay / excused / not_voting, as
-- printed on the roll-call PDFs; House members are on 175 and 415, senators
-- on 197, 242 and 324).
create temp table in_member_votes (iga_id text, votes text) on commit drop;
insert into in_member_votes values
  ('legislator_aaron_freeman_1', '197:nay,242:nay,324:yea'),
  ('legislator_alaina_shonkwiler_1', '175:yea,415:yea'),
  ('legislator_alex_burton_1', '175:excused,415:yea'),
  ('legislator_alex_zimmerman_1', '175:excused,415:yea'),
  ('legislator_andrea_hunley_1', '197:yea,242:yea,324:yea'),
  ('legislator_andrew_ireland_1', '175:excused,415:nay'),
  ('legislator_beau_baird_1', '175:yea,415:excused'),
  ('legislator_becky_cash_1', '175:yea,415:yea'),
  ('legislator_ben_smaltz_1118', '175:yea,415:yea'),
  ('legislator_blake_doriot_1', '197:nay,242:yea,324:yea'),
  ('legislator_blake_johnson_1', '175:yea,415:yea'),
  ('legislator_bradford_barrett_1', '175:yea,415:yea'),
  ('legislator_brett_clark_1', '197:nay,242:yea,324:yea'),
  ('legislator_brian_buchanan_1', '197:nay,242:yea,324:yea'),
  ('legislator_bruce_borders_1', '175:yea,415:yea'),
  ('legislator_carey_hamilton_1', '175:yea,415:yea'),
  ('legislator_carolyn_jackson_1', '175:yea,415:yea'),
  ('legislator_charles_moseley_973', '175:yea,415:excused'),
  ('legislator_cherrish_pryor_990', '175:yea,415:yea'),
  ('legislator_chris_garten_1', '197:not_voting,242:yea,324:yea'),
  ('legislator_chris_jeter_1', '175:excused,415:yea'),
  ('legislator_chris_may_1', '175:yea,415:yea'),
  ('legislator_christine_campbell_1', '175:yea,415:yea'),
  ('legislator_christopher_judy_1', '175:yea,415:yea'),
  ('legislator_cindy_ledbetter_1', '175:yea,415:yea'),
  ('legislator_cory_criswell_1', '175:yea,415:yea'),
  ('legislator_craig_haggard_1', '175:yea,415:yea'),
  ('legislator_craig_snow_1', '175:yea,415:yea'),
  ('legislator_cyndi_carrasco_1', '197:nay,242:yea,324:yea'),
  ('legislator_dale_devon_1108', '175:yea,415:yea'),
  ('legislator_dan_dernulc_1', '197:yea,242:nay,324:yea'),
  ('legislator_danny_lopez_1', '175:excused,415:yea'),
  ('legislator_daryl_schmitt_1', '197:nay,242:yea,324:yea'),
  ('legislator_dave_heine_1', '175:yea,415:yea'),
  ('legislator_david_abbott_1', '175:yea,415:yea'),
  ('legislator_david_hall_1', '175:yea,415:yea'),
  ('legislator_david_niezgodski_1', '197:yea,242:yea,324:yea'),
  ('legislator_doug_miller_1', '175:yea,415:yea'),
  ('legislator_earl_harris_1', '175:not_voting,415:yea'),
  ('legislator_ed_charbonneau_919', '197:nay,242:yea,324:yea'),
  ('legislator_edmond_soliday_864', '175:yea,415:yea'),
  ('legislator_edward_clere_984', '175:yea,415:yea'),
  ('legislator_edward_delaney_988', '175:yea,415:yea'),
  ('legislator_elizabeth_rowray_1', '175:yea,415:yea'),
  ('legislator_eric_bassler_1', '197:nay,242:nay,324:yea'),
  ('legislator_eric_koch_1', '197:nay,242:yea,324:yea'),
  ('legislator_ethan_lawson_1', '175:yea,415:yea'),
  ('legislator_ethan_manning_1', '175:yea,415:excused'),
  ('legislator_fady_qaddoura_1', '197:yea,242:yea,324:yea'),
  ('legislator_garrett_bascom_1', '175:excused,415:yea'),
  ('legislator_gary_byrne_1', '197:nay,242:nay,324:yea'),
  ('legislator_greg_goode_1', '197:nay,242:yea,324:yea'),
  ('legislator_greg_taylor_976', '197:nay,242:yea,324:yea'),
  ('legislator_greg_walker_867', '197:nay,242:nay,324:yea'),
  ('legislator_gregory_porter_115', '175:yea,415:yea'),
  ('legislator_gregory_steuerwald_927', '175:excused,415:yea'),
  ('legislator_harold_slager_1111', '175:yea,415:yea'),
  ('legislator_heath_vannatter_956', '175:yea,415:yea'),
  ('legislator_hunter_smith_1', '175:yea,415:yea'),
  ('legislator_jack_jordan_1', '175:yea,415:yea'),
  ('legislator_jake_teshka_1', '175:yea,415:yea'),
  ('legislator_james_buck_124', '197:nay,242:yea,324:yea'),
  ('legislator_james_tomes_1041', '197:nay,242:nay,324:yea'),
  ('legislator_jd_ford_1', '197:yea,242:yea,324:yea'),
  ('legislator_jean_leising_136', '197:nay,242:nay,324:yea'),
  ('legislator_jeff_raatz_1', '197:nay,242:yea,324:yea'),
  ('legislator_jeffrey_thompson_529', '175:yea,415:yea'),
  ('legislator_jennifer_meltzer_1', '175:excused,415:yea'),
  ('legislator_jim_lucas_1123', '175:yea,415:yea'),
  ('legislator_jim_pressel_1', '175:yea,415:yea'),
  ('legislator_joanna_king_1', '175:yea,415:yea'),
  ('legislator_john_bartlett_942', '175:yea,415:yea'),
  ('legislator_john_prescott_1', '175:excused,415:nay'),
  ('legislator_julie_mcguire_1', '175:yea,415:yea'),
  ('legislator_julie_olthoff_1', '175:yea,415:yea'),
  ('legislator_justin_busch_1', '197:nay,242:yea,324:yea'),
  ('legislator_justin_moed_908', '175:yea,415:yea'),
  ('legislator_karen_engleman_1', '175:yea,415:yea'),
  ('legislator_kendell_culp_1', '175:yea,415:yea'),
  ('legislator_kyle_miller_1', '175:yea,415:yea'),
  ('legislator_kyle_pierce_1', '175:yea,415:yea'),
  ('legislator_kyle_walker_1', '197:nay,242:yea,324:yea'),
  ('legislator_la_keisha_jackson_1', '197:yea,242:yea,324:yea'),
  ('legislator_linda_rogers_1', '197:nay,242:yea,324:yea'),
  ('legislator_lindsay_patterson_1', '175:yea,415:yea'),
  ('legislator_liz_brown_1', '197:nay,242:yea,324:yea'),
  ('legislator_lonnie_randolph_160', '197:nay,242:yea,324:yea'),
  ('legislator_lori_goss_reaves_1', '175:yea,415:yea'),
  ('legislator_lorissa_sweet_1', '175:yea,415:yea'),
  ('legislator_mark_genda_1', '175:not_voting,415:yea'),
  ('legislator_mark_spencer_1', '197:yea,242:yea,324:yea'),
  ('legislator_martin_carbaugh_1125', '175:yea,415:yea'),
  ('legislator_matt_commons_1', '175:yea,415:yea'),
  ('legislator_matthew_hostettler_1', '175:yea,415:excused'),
  ('legislator_matthew_lehman_987', '175:yea,415:yea'),
  ('legislator_matthew_pierce_708', '175:nay,415:yea'),
  ('legislator_maureen_bauer_1', '175:excused,415:yea'),
  ('legislator_michael_crider_1130', '197:nay,242:yea,324:yea'),
  ('legislator_michael_karickhoff_1027', '175:not_voting,415:yea'),
  ('legislator_michelle_davis_1', '175:excused,415:excused'),
  ('legislator_mike_andrade_1', '175:yea,415:yea'),
  ('legislator_mike_aylesworth_1', '175:yea,415:yea'),
  ('legislator_mike_bohacek_1', '197:nay,242:yea,324:yea'),
  ('legislator_mike_gaskill_1', '197:nay,242:yea,324:yea'),
  ('legislator_mitch_gore_1', '175:yea,415:yea'),
  ('legislator_nick_mckinley_1', '197:nay,242:yea,324:yea'),
  ('legislator_peggy_mayfield_1121', '175:yea,415:yea'),
  ('legislator_philip_giaquinta_879', '175:yea,415:yea'),
  ('legislator_r_michael_young_645', '197:yea,242:excused,324:not_voting'),
  ('legislator_ragen_hatcher_1', '175:yea,415:yea'),
  ('legislator_randy_maxwell_1', '197:nay,242:yea,324:yea'),
  ('legislator_randy_novak_1', '175:yea,415:yea'),
  ('legislator_renee_pack_1', '175:yea,415:yea'),
  ('legislator_rick_niemeyer_1109', '197:nay,242:nay,324:yea'),
  ('legislator_robb_greene_1', '175:yea,415:yea'),
  ('legislator_robert_behning_187', '175:yea,415:yea'),
  ('legislator_robert_heaton_1030', '175:yea,415:yea'),
  ('legislator_robert_morris_1021', '175:yea,415:yea'),
  ('legislator_robin_shackleford_1128', '175:yea,415:yea'),
  ('legislator_rodney_pol_1', '197:excused,242:excused,324:yea'),
  ('legislator_rodric_bray_1106', '197:nay,242:yea,324:yea'),
  ('legislator_ron_alting_538', '197:nay,242:yea,324:not_voting'),
  ('legislator_ryan_dvorak_697', '175:excused,415:nay'),
  ('legislator_ryan_lauer_1', '175:yea,415:yea'),
  ('legislator_ryan_mishler_801', '197:nay,242:yea,324:yea'),
  ('legislator_scott_alexander_1', '197:nay,242:yea,324:yea'),
  ('legislator_scott_baldwin_1', '197:nay,242:yea,324:yea'),
  ('legislator_shane_lindauer_1', '175:yea,415:yea'),
  ('legislator_sheila_klinker_212', '175:yea,415:yea'),
  ('legislator_shelli_yoder_1', '197:yea,242:nay,324:yea'),
  ('legislator_spencer_deery_1', '197:nay,242:yea,324:yea'),
  ('legislator_stacey_donato_1', '197:nay,242:yea,324:yea'),
  ('legislator_stephen_bartels_1', '175:yea,415:yea'),
  ('legislator_sue_errington_866', '175:yea,415:yea'),
  ('legislator_susan_glick_1048', '197:nay,242:yea,324:yea'),
  ('legislator_tim_yocum_1', '175:yea,415:yea'),
  ('legislator_timothy_obrien_1', '175:yea,415:yea'),
  ('legislator_timothy_wesco_1025', '175:yea,415:yea'),
  ('legislator_todd_huston_1114', '175:not_voting,415:not_voting'),
  ('legislator_tony_isa_1', '175:yea,415:yea'),
  ('legislator_tonya_pfaff_1', '175:yea,415:yea'),
  ('legislator_travis_holdman_955', '197:not_voting,242:yea,324:yea'),
  ('legislator_tyler_johnson_1', '197:nay,242:yea,324:yea'),
  ('legislator_vanessa_summers_231', '175:yea,415:yea'),
  ('legislator_vaneta_becker_228', '197:nay,242:nay,324:yea'),
  ('legislator_vernon_smith_230', '175:yea,415:yea'),
  ('legislator_victoria_garcia_wilburn_1', '175:excused,415:yea'),
  ('legislator_wendy_dant_chesser_1', '175:yea,415:yea'),
  ('legislator_wendy_mcnamara_1046', '175:yea,415:yea'),
  ('legislator_zach_payne_1', '175:yea,415:yea');

create temp table in_roll on commit drop as
select mv.iga_id, split_part(x, ':', 1)::integer as roll_number, split_part(x, ':', 2) as iga_position
from in_member_votes mv, unnest(string_to_array(mv.votes, ',')) as x;

create temp table in_roll_resolved on commit drop as
select r.*, m.member_name, m.party, m.chamber, m.district, m.entity_key, c.vote_date, c.motion, c.summary, c.url, e.id as member_id
from in_roll r
join in_member m on m.iga_id = r.iga_id
join in_rc c on c.roll_number = r.roll_number and c.chamber = m.chamber
left join lateral (
  select id from entities e
  where e.external_ids->>'internal_key' = m.entity_key or e.external_ids->'internal_key_aliases' ? m.entity_key
  order by (e.external_ids->>'internal_key' = m.entity_key) desc limit 1
) e on true;

do $$
declare n integer; c integer;
begin
  select count(*) into n from in_roll;
  if n <> 350 or (select count(*) from in_roll_resolved) <> 350 then raise exception 'HB 1210 roll rows: expected 350'; end if;
  select count(*) into n from in_roll_resolved where member_id is null;
  if n > 0 then raise exception '% HB 1210 votes did not resolve to an entity', n; end if;
  select count(*) into c from (select roll_number, count(distinct member_id) k from in_roll_resolved group by 1) t
   where (roll_number in (175,415) and k <> 100) or (roll_number in (197,242,324) and k <> 50);
  if c > 0 then raise exception 'HB 1210 roll calls do not cover their full chamber'; end if;
end $$;

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select r.member_id, o.id, r.chamber, 124, 2, r.roll_number,
       case when r.iga_position = 'excused' then 'not_voting' else r.iga_position end,
       r.vote_date, r.url,
       jsonb_build_object('state','IN','bill','HB 1210','motion',r.motion,'iga_position',r.iga_position,
                          'iga_legislator_id',r.iga_id,'member_name',r.member_name,'party',r.party,
                          'district',r.district,'source','migration_240','data_center_study',true)
from in_roll_resolved r
join policy_outcomes o on o.metadata->>'bill_slug' = 'in-hea1210-2026'
on conflict (member_entity_id, outcome_id, roll_number) do nothing;

-- 3. One voted_on edge per member, describing every HB 1210 roll call they were on.
create temp table in_edge on commit drop as
select member_id,
       'HB 1210 (2026), the act adding the data center local payment (IC 6-2.5-15-15.5): '
       || string_agg(case iga_position when 'yea' then 'Yea' when 'nay' then 'Nay' when 'excused' then 'Excused' else 'Not voting' end
                     || ' on roll call ' || roll_number || ', ' || summary, '; ' order by roll_number) || '.' as description,
       max(case when roll_number in (324, 415) then url end) as source_url
from in_roll_resolved
group by member_id;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.member_id, o.id, 'voted_on', e.description, '2026-02-27', e.source_url, 'vote_record',
       '{"source":"migration_240","study":"data_center"}'::jsonb
from in_edge e
join policy_outcomes o on o.metadata->>'bill_slug' = 'in-hea1210-2026'
where not exists (select 1 from relationships r where r.source_entity_id = e.member_id and r.target_outcome_id = o.id and r.relationship_type = 'voted_on');

-- The ten edges migration 193 wrote cover only the final votes; give them
-- the same full description as the rest.
update relationships r
set description = e.description, source_url = e.source_url,
    metadata = coalesce(r.metadata, '{}'::jsonb) || '{"updated_by":"migration_240"}'::jsonb
from in_edge e
join policy_outcomes o on o.metadata->>'bill_slug' = 'in-hea1210-2026'
where r.source_entity_id = e.member_id and r.target_outcome_id = o.id and r.relationship_type = 'voted_on'
  and r.metadata->>'source' = 'migration_193';

commit;
