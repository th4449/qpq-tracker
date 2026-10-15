-- 211_az_hb4168_roll_call_votes.sql
--
-- Ticket DC-6/DC-7, Arizona (docs/reports/WORK-PLAN.md, "Study — Data
-- center money and policy"). Per-legislator roll calls on the two final
-- floor votes for HB 4168 (57th Legislature, 2nd Regular Session, 2026;
-- "taxation; omnibus; 2026-2027"; Laws 2026, Ch. 140), the budget tax
-- omnibus that paused new data center transaction privilege tax
-- exemption applications (outcome az-hb4168-2026-data-center-exemption-pause,
-- loaded by migration 193).
--
-- Verified 2026-10-15 against the Arizona Legislature's Bill Status
-- Inquiry API (apps.azleg.gov), BillStatusId 85758, SessionId 130:
--   /api/BillStatusFloorAction/?billStatusId=85758
--     House Third Reading, June 11, 2026 15:00 (BillStatusActionId 246229):
--       Passed, Ayes 47, Nays 11, Not Voting 2 (60 members listed).
--     Senate Miscellaneous Motion 16:50: "HB 4168 substituted for SB 1861."
--     Senate Third Reading, June 11, 2026 17:05 (BillStatusActionId 246278):
--       Passed, Ayes 23, Nays 5, Not Voting 2 (30 members listed).
--   /api/Bill/?billNumber=HB4168&sessionId=130&legislativeBody=H
--     GovernorAction "Signed" 2026-06-13, ChapterNumber 140.
-- The per-member lists sum exactly to 47-11-2 and 23-5-2.
--
-- votes rows: chamber house/senate, congress = 57 (Legislature),
-- session = 2 (Second Regular Session), roll_number = the azleg
-- BillStatusActionId of the floor action (no clerk roll-call number is
-- published), vote_position yea/nay/not_voting.
--
-- Entity matching. 74 members match existing az_sos_candidate rows
-- (ingested from the Secretary of State's See The Money data), checked
-- on name plus campaign committee name (e.g. "Eva Diaz for State Senate
-- LD22" for Sen. Eva Diaz = az_sos_candidate:evangeline-diaz; "Contreras
-- for House" for Rep. Lupe Contreras = guadalupe-contreras). Two senators
-- match pre-existing FEC-contributor rows with no internal_key, looked up
-- by exact id: Wendy Rogers (FEC: Flagstaff AZ, employer State of Arizona,
-- occupation Senator) and Jake Hoffman (FEC: Queen Creek AZ, self-employed;
-- Sen. Hoffman's home town). The other 14 have no existing row anywhere
-- in entities and are created keyed azleg_legislator:<azleg LegislatorId>
-- with metadata.state = 'AZ'. Idempotent.

begin;

insert into sources (title, url, publication, date, type) values
  ('HB 4168 (2026) floor actions and member votes, Bill Status Inquiry (BillStatusId 85758)', 'https://apps.azleg.gov/api/BillStatusFloorAction/?billStatusId=85758', 'Arizona State Legislature', '2026-06-11', 'government_record'),
  ('HB 4168 (2026) bill overview, Bill Status Inquiry', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'Arizona State Legislature', '2026-06-13', 'government_record')
on conflict (url) do nothing;

-- 1. New legislator entities (only where no row exists).
create temp table az_new_people (internal_key text, name text, description text, metadata jsonb) on commit drop;
insert into az_new_people values
  ('azleg_legislator:2366', 'Anna Abeytia', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2366.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2366, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2419', 'Sylvia Allen', 'Arizona House member (Republican), 57th Legislature (2025-2026); azleg.gov legislator ID 2419.', '{"state": "AZ", "role": "Arizona House (R), 57th Legislature", "azleg_legislator_id": 2419, "party": "R", "chamber": "house"}'),
  ('azleg_legislator:2345', 'Quantá Crews', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2345.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2345, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2303', 'Oscar De Los Santos', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2303.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2303, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2369', 'Lisa Fink', 'Arizona House member (Republican), 57th Legislature (2025-2026); azleg.gov legislator ID 2369.', '{"state": "AZ", "role": "Arizona House (R), 57th Legislature", "azleg_legislator_id": 2369, "party": "R", "chamber": "house"}'),
  ('azleg_legislator:2358', 'Brian Garcia', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2358.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2358, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2317', 'Rachel Keshel', 'Arizona House member (Republican), 57th Legislature (2025-2026); azleg.gov legislator ID 2317.', '{"state": "AZ", "role": "Arizona House (R), 57th Legislature", "azleg_legislator_id": 2317, "party": "R", "chamber": "house"}'),
  ('azleg_legislator:2332', 'Mae Peshlakai', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2332.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2332, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2417', 'Cody Reim', 'Arizona House member (Republican), 57th Legislature (2025-2026); azleg.gov legislator ID 2417.', '{"state": "AZ", "role": "Arizona House (R), 57th Legislature", "azleg_legislator_id": 2417, "party": "R", "chamber": "house"}'),
  ('azleg_legislator:2334', 'Mariana Sandoval', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2334.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2334, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2338', 'Stephanie Stahl Hamilton', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2338.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2338, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2341', 'Myron Tsosie', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2341.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2341, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2346', 'Betty Villegas', 'Arizona House member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2346.', '{"state": "AZ", "role": "Arizona House (D), 57th Legislature", "azleg_legislator_id": 2346, "party": "D", "chamber": "house"}'),
  ('azleg_legislator:2390', 'Lauren Kuby', 'Arizona Senate member (Democrat), 57th Legislature (2025-2026); azleg.gov legislator ID 2390.', '{"state": "AZ", "role": "Arizona Senate (D), 57th Legislature", "azleg_legislator_id": 2390, "party": "D", "chamber": "senate"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = 'person')
            then p.name || ' (Arizona)' else p.name end,
       'person', p.description, jsonb_build_object('internal_key', p.internal_key),
       p.metadata || '{"source":"migration_211"}'::jsonb, array[]::text[]
from az_new_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

-- Tag the two reused FEC-contributor rows with the legislator identity.
update entities set metadata = metadata || '{"state":"AZ","role":"Arizona Senate (R), 57th Legislature","azleg_legislator_id":2394}'::jsonb
where id = '1eab2a9a-0535-4743-aa05-777258e2d277' and name = 'Wendy Rogers';
update entities set metadata = metadata || '{"state":"AZ","role":"Arizona Senate (R), 57th Legislature","azleg_legislator_id":2385}'::jsonb
where id = 'f07b381e-bdeb-4d46-87af-6fceb78fd448' and name = 'Jake Hoffman';

-- 2. Roll calls. entity_key is an internal_key; entity_id an exact id.
create temp table az_roll (azleg_id integer, member_name text, party text, chamber text, roll_number integer, vote_position text, entity_key text, entity_id uuid) on commit drop;
insert into az_roll values
  (2366, 'Anna Abeytia', 'D', 'house', 246229, 'nay', 'azleg_legislator:2366', null::uuid),
  (2293, 'Cesar Aguilar', 'D', 'house', 246229, 'nay', 'az_sos_candidate:cesar-aguilar', null::uuid),
  (2419, 'Sylvia Allen', 'R', 'house', 246229, 'yea', 'azleg_legislator:2419', null::uuid),
  (2343, 'Lorena Austin', 'D', 'house', 246229, 'nay', 'az_sos_candidate:lorena-austin', null::uuid),
  (2294, 'Leo Biasiucci', 'R', 'house', 246229, 'yea', 'az_sos_candidate:leo-biasiucci', null::uuid),
  (2356, 'Walt Blackman', 'R', 'house', 246229, 'yea', 'az_sos_candidate:walt-blackman', null::uuid),
  (2295, 'Seth Blattman', 'D', 'house', 246229, 'yea', 'az_sos_candidate:seth-blattman', null::uuid),
  (2296, 'Selina Bliss', 'R', 'house', 246229, 'yea', 'az_sos_candidate:selina-bliss', null::uuid),
  (2298, 'Michael Carbone', 'R', 'house', 246229, 'yea', 'az_sos_candidate:michael-carbone', null::uuid),
  (2297, 'Neal Carter', 'R', 'house', 246229, 'yea', 'az_sos_candidate:neal-carter', null::uuid),
  (2354, 'Pamela Carter', 'R', 'house', 246229, 'yea', 'az_sos_candidate:pamela-carter', null::uuid),
  (2351, 'Junelle Cavero', 'D', 'house', 246229, 'yea', 'az_sos_candidate:junelle-cavero-harnal', null::uuid),
  (2357, 'Janeen Connolly', 'D', 'house', 246229, 'yea', 'az_sos_candidate:janeen-connolly', null::uuid),
  (2301, 'Lupe Contreras', 'D', 'house', 246229, 'yea', 'az_sos_candidate:guadalupe-contreras', null::uuid),
  (2302, 'Patty Contreras', 'D', 'house', 246229, 'yea', 'az_sos_candidate:patricia-contreras', null::uuid),
  (2345, 'Quantá Crews', 'D', 'house', 246229, 'yea', 'azleg_legislator:2345', null::uuid),
  (2303, 'Oscar De Los Santos', 'D', 'house', 246229, 'yea', 'azleg_legislator:2303', null::uuid),
  (2304, 'Lupe Diaz', 'R', 'house', 246229, 'yea', 'az_sos_candidate:lupe-diaz', null::uuid),
  (2369, 'Lisa Fink', 'R', 'house', 246229, 'yea', 'azleg_legislator:2369', null::uuid),
  (2358, 'Brian Garcia', 'D', 'house', 246229, 'yea', 'azleg_legislator:2358', null::uuid),
  (2306, 'John Gillette', 'R', 'house', 246229, 'yea', 'az_sos_candidate:john-gillette', null::uuid),
  (2308, 'Matt Gress', 'R', 'house', 246229, 'yea', 'az_sos_candidate:matthew-gress', null::uuid),
  (2309, 'Gail Griffin', 'R', 'house', 246229, 'yea', 'az_sos_candidate:gail-griffin', null::uuid),
  (2310, 'Nancy Gutierrez', 'D', 'house', 246229, 'not_voting', 'az_sos_candidate:nancy-gutierrez', null::uuid),
  (2360, 'Ralph Heap', 'R', 'house', 246229, 'yea', 'az_sos_candidate:ralph-heap', null::uuid),
  (2316, 'Laurin Hendrix', 'R', 'house', 246229, 'yea', 'az_sos_candidate:laurin-hendrix', null::uuid),
  (2312, 'Alma Hernandez', 'D', 'house', 246229, 'nay', 'az_sos_candidate:alma-hernandez', null::uuid),
  (2313, 'Consuelo Hernandez', 'D', 'house', 246229, 'nay', 'az_sos_candidate:consuelo-hernandez', null::uuid),
  (2314, 'Lydia Hernandez', 'D', 'house', 246229, 'nay', 'az_sos_candidate:lydia-hernandez', null::uuid),
  (2317, 'Rachel Keshel', 'R', 'house', 246229, 'yea', 'azleg_legislator:2317', null::uuid),
  (2318, 'Alexander Kolodin', 'R', 'house', 246229, 'yea', 'az_sos_candidate:alexander-kolodin', null::uuid),
  (2367, 'Nick Kupper', 'R', 'house', 246229, 'yea', 'az_sos_candidate:nickolas-kupper', null::uuid),
  (2347, 'Sarah Liguori', 'D', 'house', 246229, 'yea', 'az_sos_candidate:sarah-liguori', null::uuid),
  (2319, 'David Livingston', 'R', 'house', 246229, 'yea', 'az_sos_candidate:david-livingston', null::uuid),
  (2364, 'Chris Lopez', 'R', 'house', 246229, 'yea', 'az_sos_candidate:chris-lopez', null::uuid),
  (2349, 'Elda Luna-Nájera', 'D', 'house', 246229, 'nay', 'az_sos_candidate:elda-luna-najera', null::uuid),
  (2355, 'Aaron Márquez', 'D', 'house', 246229, 'nay', 'az_sos_candidate:aaron-ma-rquez', null::uuid),
  (2323, 'Teresa Martinez', 'R', 'house', 246229, 'yea', 'az_sos_candidate:teresa-martinez', null::uuid),
  (2322, 'Christopher Mathis', 'D', 'house', 246229, 'yea', 'az_sos_candidate:christopher-mathis', null::uuid),
  (2326, 'Quang H Nguyen', 'R', 'house', 246229, 'yea', 'az_sos_candidate:quang-nguyen', null::uuid),
  (2359, 'Justin Olson', 'R', 'house', 246229, 'yea', 'az_sos_candidate:justin-olson', null::uuid),
  (2331, 'Michele Peña', 'R', 'house', 246229, 'yea', 'az_sos_candidate:michele-pena', null::uuid),
  (2332, 'Mae Peshlakai', 'D', 'house', 246229, 'nay', 'azleg_legislator:2332', null::uuid),
  (2333, 'Beverly Pingerelli', 'R', 'house', 246229, 'yea', 'az_sos_candidate:beverly-pingerelli', null::uuid),
  (2362, 'Khyl Powell', 'R', 'house', 246229, 'yea', 'az_sos_candidate:khyl-powell', null::uuid),
  (2417, 'Cody Reim', 'R', 'house', 246229, 'yea', 'azleg_legislator:2417', null::uuid),
  (2368, 'Tony Rivero', 'R', 'house', 246229, 'yea', 'az_sos_candidate:tony-rivero', null::uuid),
  (2334, 'Mariana Sandoval', 'D', 'house', 246229, 'nay', 'azleg_legislator:2334', null::uuid),
  (2353, 'Stephanie Simacek', 'D', 'house', 246229, 'nay', 'az_sos_candidate:stephanie-simacek', null::uuid),
  (2338, 'Stephanie Stahl Hamilton', 'D', 'house', 246229, 'yea', 'azleg_legislator:2338', null::uuid),
  (2370, 'James Taylor', 'R', 'house', 246229, 'yea', 'az_sos_candidate:james-taylor', null::uuid),
  (2340, 'Stacey Travers', 'D', 'house', 246229, 'yea', 'az_sos_candidate:anastasia-stacey-travers', null::uuid),
  (2341, 'Myron Tsosie', 'D', 'house', 246229, 'yea', 'azleg_legislator:2341', null::uuid),
  (2346, 'Betty J Villegas', 'D', 'house', 246229, 'yea', 'azleg_legislator:2346', null::uuid),
  (2365, 'Kevin Volk', 'D', 'house', 246229, 'yea', 'az_sos_candidate:kevin-volk', null::uuid),
  (2363, 'Michael Way', 'R', 'house', 246229, 'not_voting', 'az_sos_candidate:michael-way', null::uuid),
  (2361, 'Jeff Weninger', 'R', 'house', 246229, 'yea', 'az_sos_candidate:jeff-weninger', null::uuid),
  (2344, 'Julie Willoughby', 'R', 'house', 246229, 'yea', 'az_sos_candidate:julie-willoughby', null::uuid),
  (2342, 'Justin Wilmeth', 'R', 'house', 246229, 'yea', 'az_sos_candidate:justin-wilmeth', null::uuid),
  (2325, 'Steve Montenegro', 'R', 'house', 246229, 'yea', 'az_sos_candidate:steve-montenegro', null::uuid),
  (2371, 'Lela Alston', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:lela-alston', null::uuid),
  (2373, 'Hildy Angius', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:hildy-angius', null::uuid),
  (2400, 'Shawnna Bolick', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:shawnna-bolick', null::uuid),
  (2399, 'Flavio Bravo', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:flavio-bravo', null::uuid),
  (2375, 'Frank Carroll', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:frank-carroll', null::uuid),
  (2376, 'Eva Diaz', 'D', 'senate', 246278, 'nay', 'az_sos_candidate:evangeline-diaz', null::uuid),
  (2388, 'Timothy "Tim" Dunn', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:timothy-dunn', null::uuid),
  (2377, 'Denise “Mitzi” Epstein', 'D', 'senate', 246278, 'nay', 'az_sos_candidate:denise-mitzi-epstein', null::uuid),
  (2378, 'David C. Farnsworth', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:david-farnsworth', null::uuid),
  (2379, 'Brian Fernandez', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:brian-fernandez', null::uuid),
  (2372, 'Mark Finchem', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:mark-finchem', null::uuid),
  (2380, 'Rosanna Gabaldón', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:rosanna-gabaldon', null::uuid),
  (2381, 'Sally Ann Gonzales', 'D', 'senate', 246278, 'nay', 'az_sos_candidate:sally-gonzales', null::uuid),
  (2382, 'David Gowan', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:david-gowan', null::uuid),
  (2383, 'Theresa Hatathlie', 'D', 'senate', 246278, 'not_voting', 'az_sos_candidate:theresa-hatathlie', null::uuid),
  (2385, 'Jake Hoffman', 'R', 'senate', 246278, 'yea', null, 'f07b381e-bdeb-4d46-87af-6fceb78fd448'::uuid),
  (2386, 'John Kavanagh', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:john-kavanagh', null::uuid),
  (2390, 'Lauren Kuby', 'D', 'senate', 246278, 'yea', 'azleg_legislator:2390', null::uuid),
  (2398, 'Venden "Vince" Leach', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:venden-vince-leach', null::uuid),
  (2391, 'J.D. Mesnard', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:j-d-mesnard', null::uuid),
  (2392, 'Catherine Miranda', 'D', 'senate', 246278, 'nay', 'az_sos_candidate:catherine-miranda', null::uuid),
  (2384, 'Analise Ortiz', 'D', 'senate', 246278, 'nay', 'az_sos_candidate:analise-ortiz', null::uuid),
  (2387, 'Kevin Payne', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:kevin-payne', null::uuid),
  (2394, 'Wendy Rogers', 'R', 'senate', 246278, 'yea', null, '1eab2a9a-0535-4743-aa05-777258e2d277'::uuid),
  (2415, 'Kiana Sears', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:kiana-sears', null::uuid),
  (2395, 'Janae Shamp', 'R', 'senate', 246278, 'not_voting', 'az_sos_candidate:janae-shamp', null::uuid),
  (2396, 'Thomas "T.J." Shope', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:thomas-shope', null::uuid),
  (2397, 'Priya Sundareshan', 'D', 'senate', 246278, 'yea', 'az_sos_candidate:priya-sundareshan', null::uuid),
  (2389, 'Carine Werner', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:carine-werner', null::uuid),
  (2393, 'Warren Petersen', 'R', 'senate', 246278, 'yea', 'az_sos_candidate:warren-petersen', null::uuid);

create temp table az_roll_resolved on commit drop as
select r.*, coalesce(r.entity_id, e.id) as member_id
from az_roll r
left join entities e on r.entity_key is not null and e.external_ids->>'internal_key' = r.entity_key;

do $$
declare n integer;
begin
  select count(*) into n from az_roll_resolved where member_id is null;
  if n > 0 then raise exception '% HB 4168 voters did not resolve to an entity', n; end if;
end $$;

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select r.member_id, o.id, r.chamber, 57, 2, r.roll_number, r.vote_position, '2026-06-11',
       'https://apps.azleg.gov/api/BillStatusFloorAction/?billStatusId=85758',
       jsonb_build_object('state','AZ','bill','HB 4168','motion','Third Reading','azleg_bill_status_id',85758,
                          'azleg_bill_status_action_id',r.roll_number,'azleg_legislator_id',r.azleg_id,
                          'member_name_on_roll',r.member_name,'party',r.party,'source','migration_211','data_center_study',true)
from az_roll_resolved r
join policy_outcomes o on o.metadata->>'bill_slug' = 'az-hb4168-2026-data-center-exemption-pause'
on conflict (member_entity_id, outcome_id, roll_number) do nothing;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select r.member_id, o.id, 'voted_on',
       case r.vote_position when 'yea' then 'Aye' when 'nay' then 'Nay' else 'Not voting' end
       || ' on HB 4168 (2026) ' || case r.chamber when 'house' then 'House third reading, June 11, 2026 (passed 47-11, 2 not voting)'
                                              else 'Senate third reading, June 11, 2026 (passed 23-5, 2 not voting), after HB 4168 was substituted for SB 1861' end
       || '. The bill paused new data center tax exemption applications from July 1, 2026 to June 30, 2029.',
       '2026-06-11', 'https://apps.azleg.gov/api/BillStatusFloorAction/?billStatusId=85758', 'vote_record',
       jsonb_build_object('source','migration_211','vote_position',r.vote_position,'chamber',r.chamber,'data_center_study',true)
from az_roll_resolved r
join policy_outcomes o on o.metadata->>'bill_slug' = 'az-hb4168-2026-data-center-exemption-pause'
where not exists (
  select 1 from relationships x
  where x.source_entity_id = r.member_id and x.target_outcome_id = o.id and x.relationship_type = 'voted_on');

-- 3. Tallies must equal the official counts.
do $$
declare h_y int; h_n int; h_nv int; s_y int; s_n int; s_nv int; edges int;
begin
  select count(*) filter (where chamber='house' and vote_position='yea'),
         count(*) filter (where chamber='house' and vote_position='nay'),
         count(*) filter (where chamber='house' and vote_position='not_voting'),
         count(*) filter (where chamber='senate' and vote_position='yea'),
         count(*) filter (where chamber='senate' and vote_position='nay'),
         count(*) filter (where chamber='senate' and vote_position='not_voting')
    into h_y, h_n, h_nv, s_y, s_n, s_nv
  from votes v join policy_outcomes o on o.id = v.outcome_id
  where o.metadata->>'bill_slug' = 'az-hb4168-2026-data-center-exemption-pause' and v.roll_number in (246229, 246278);
  if (h_y, h_n, h_nv, s_y, s_n, s_nv) <> (47, 11, 2, 23, 5, 2) then
    raise exception 'HB 4168 tallies off: House %-%-%, Senate %-%-%', h_y, h_n, h_nv, s_y, s_n, s_nv;
  end if;
  select count(*) into edges from relationships r join policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'bill_slug' = 'az-hb4168-2026-data-center-exemption-pause' and r.relationship_type = 'voted_on';
  if edges < 90 then raise exception 'expected 90 voted_on edges, found %', edges; end if;
end $$;

commit;
