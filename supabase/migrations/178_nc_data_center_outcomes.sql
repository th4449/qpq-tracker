-- 178_nc_data_center_outcomes.sql
--
-- North Carolina policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 NC in
-- docs/reports/WORK-PLAN.md). Every row carries the primary record as
-- official_url; every relationship is a sponsor, a veto or a recorded vote
-- taken from that record. No inferred edges.
--
-- Records read 2026-10-14:
--   SB 266 / SL 2025-78   ncleg.gov/BillLookUp/2025/S266: "The Power Bill
--                         Reduction Act"; primary sponsor Britt, sponsors
--                         Moffitt and Daniel, co-sponsors Brinson, Burgin,
--                         Hanig, Hise, Jarvis, Sanderson, Settle; ratified
--                         June 23, 2025; vetoed July 2, 2025; veto overridden
--                         Senate 30-18 (RCS S-431, July 29, 2025, 8:45 a.m.)
--                         and House 74-46 (RCS H-586, July 29, 2025, 10:21
--                         a.m.); chaptered SL 2025-78. The House transcript
--                         lists Cunningham, Majeed and Willingham as the
--                         three Democratic ayes and D. Hall (Speaker) among
--                         the Republican ayes; the Senate transcript lists
--                         Berger, Britt, Daniel, Moffitt and the co-sponsors
--                         among the ayes.
--   Veto                  governor.nc.gov press release "Governor Stein Takes
--                         Action On 10 Bills", July 2, 2025.
--   March 3, 2026 primary NCSBE precinct results file
--                         (dl.ncsbe.gov/ENRS/2026_03_03/results_pct_20260303.zip),
--                         summed over precincts: House 106 (Dem) Rodney
--                         Sadler 7,727, Carla D. Cunningham 2,404, Vermanno
--                         Bowman 916; House 99 (Dem) Veleria M. Levy 4,966,
--                         Nasif Majeed 1,896, Tucker Neal 381; House 23 (Dem)
--                         Patricia Smith 5,231, Shelly Willingham 4,161.
--
-- Entity keys follow scripts/ingest/nc-sbe-contributions.js
-- (nc_sbe_candidate:<slug>). Tim Moffitt already exists as an FEC
-- contributor row ("NCGA / SENATOR", d7c5b0df); it gets the key rather than
-- a twin. Numbered 178 (177 is the Georgia companion).

begin;

update entities set external_ids = external_ids || '{"internal_key":"nc_sbe_candidate:tim-moffitt"}'::jsonb,
  metadata = metadata || '{"state":"NC","nc_sbe_candidate_name":"Tim Moffitt","nc_sbe_office":"NC Senate","nc_sbe_district":"48","nc_sbe_party":"REP","role":"Sponsor of SB 266 (2025)","identity_note":"FEC contributor row (NCGA / Senator) and NCSBE filer judged the same person (migration 178)"}'::jsonb
where id = 'd7c5b0df-3267-45a4-b6ec-ee55eb7d3779' and coalesce(external_ids->>'internal_key','') = '';

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('nc_sbe_candidate:carla-d-cunningham', 'Carla D. Cunningham', 'person', 'North Carolina House member (Democrat, District 106, Mecklenburg); one of three Democrats who voted to override the veto of SB 266 on July 29, 2025 (RCS H-586); lost the March 3, 2026 Democratic primary to Rodney Sadler.', '{"state":"NC","nc_sbe_office":"NC House","nc_sbe_district":"106","nc_sbe_party":"DEM"}'),
  ('nc_sbe_candidate:nasif-majeed', 'Nasif Majeed', 'person', 'North Carolina House member (Democrat, District 99, Mecklenburg); one of three Democrats who voted to override the veto of SB 266 on July 29, 2025 (RCS H-586); lost the March 3, 2026 Democratic primary to Veleria Levy.', '{"state":"NC","nc_sbe_office":"NC House","nc_sbe_district":"99","nc_sbe_party":"DEM"}'),
  ('nc_sbe_candidate:shelly-willingham', 'Shelly Willingham', 'person', 'North Carolina House member (Democrat, District 23, Edgecombe/Bertie/Martin); one of three Democrats who voted to override the veto of SB 266 on July 29, 2025 (RCS H-586); lost the March 3, 2026 Democratic primary to Patricia Smith.', '{"state":"NC","nc_sbe_office":"NC House","nc_sbe_district":"23","nc_sbe_party":"DEM"}'),
  ('nc_sbe_candidate:josh-stein', 'Josh Stein', 'person', 'Governor of North Carolina since 2025 (Democrat); vetoed SB 266, "The Power Bill Reduction Act," on July 2, 2025; the veto was overridden on July 29, 2025.', '{"state":"NC","nc_sbe_office":"Governor","nc_sbe_party":"DEM","role":"Governor of North Carolina"}'),
  ('nc_sbe_candidate:danny-earl-britt-jr', 'Danny Earl Britt Jr.', 'person', 'North Carolina Senate member (Republican, District 24); primary sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"24","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:warren-daniel', 'Warren Daniel', 'person', 'North Carolina Senate member (Republican, District 46); sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"46","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:phil-berger', 'Phil Berger', 'person', 'President Pro Tempore of the North Carolina Senate (Republican, District 26); voted to override the veto of SB 266 on July 29, 2025 (RCS S-431).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"26","nc_sbe_party":"REP","role":"President Pro Tempore of the NC Senate"}'),
  ('nc_sbe_candidate:destin-hall', 'Destin Hall', 'person', 'Speaker of the North Carolina House (Republican, District 87); voted to override the veto of SB 266 on July 29, 2025 (RCS H-586).', '{"state":"NC","nc_sbe_office":"NC House","nc_sbe_district":"87","nc_sbe_party":"REP","role":"Speaker of the NC House"}'),
  ('nc_sbe_candidate:ralph-hise', 'Ralph Hise', 'person', 'North Carolina Senate member (Republican, District 47); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"47","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:norman-sanderson', 'Norman Sanderson', 'person', 'North Carolina Senate member (Republican, District 1); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"1","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:steve-jarvis', 'Steve Jarvis', 'person', 'North Carolina Senate member (Republican, District 30); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"30","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:bob-brinson', 'Bob Brinson', 'person', 'North Carolina Senate member (Republican, District 3); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"3","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:jim-burgin', 'Jim Burgin', 'person', 'North Carolina Senate member (Republican, District 12); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"12","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:bobby-hanig', 'Bobby Hanig', 'person', 'North Carolina Senate member (Republican, District 1); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"1","nc_sbe_party":"REP"}'),
  ('nc_sbe_candidate:eddie-settle', 'Eddie Settle', 'person', 'North Carolina Senate member (Republican, District 36); co-sponsor of SB 266 (2025).', '{"state":"NC","nc_sbe_office":"NC Senate","nc_sbe_district":"36","nc_sbe_party":"REP"}');

insert into entities (name, type, description, external_ids, metadata)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type) then p.name || ' (North Carolina)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_178"}'::jsonb
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('nc-sb266-2025',
   'SB 266 / SL 2025-78 (North Carolina, 2025): "The Power Bill Reduction Act" (enacted over veto)',
   'Repeals the 2030 interim carbon-reduction target for electric public utilities serving more than 150,000 customers, leaving the 2050 carbon-neutrality goal, and lets a utility recover construction-work-in-progress financing costs for new baseload generation in rates. Primary sponsor Sen. Danny Britt, sponsors Sens. Moffitt and Daniel, seven co-sponsors. Senate passed 47-0 (May 7, 2025); House passed 75-36 (June 10, 2025); Senate concurred 29-11 (June 19); ratified June 23. Vetoed by Gov. Josh Stein July 2, 2025 ("could cost North Carolina ratepayers up to $23 billion through 2050 due to higher fuel costs"). Veto overridden July 29, 2025: Senate 30-18 (RCS S-431), House 74-46 (RCS H-586) with Democrats Cunningham, Majeed and Willingham voting aye. Chaptered as Session Law 2025-78.',
   'legislation', '2025-07-29', 'enacted', 'https://www.ncleg.gov/BillLookUp/2025/S266',
   '{"state":"NC","bill_number":"SB 266","session":"2025-2026","chapter":"SL 2025-78","sponsors":{"primary":["Danny Britt"],"sponsors":["Tim Moffitt","Warren Daniel"],"co_sponsors":["Bob Brinson","Jim Burgin","Bobby Hanig","Ralph Hise","Steve Jarvis","Norman Sanderson","Eddie Settle"]},"governor_action":{"action":"vetoed","governor":"Josh Stein","date":"2025-07-02","source_url":"https://governor.nc.gov/news/press-releases/2025/07/02/governor-stein-takes-action-10-bills"},"override":{"senate":{"rcs":"S-431","date":"2025-07-29","ayes":30,"noes":18,"excused":2,"url":"https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/S/431"},"house":{"rcs":"H-586","date":"2025-07-29","ayes":74,"noes":46,"democratic_ayes":["Cunningham","Majeed","Willingham"],"url":"https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/H/586"}},"study_section":"6.3"}'),
  ('nc-house-dem-primaries-2026-03-03-sb266-override-democrats',
   'North Carolina Democratic primaries, March 3, 2026: the three SB 266 override Democrats defeated',
   'State Board of Elections precinct results for the March 3, 2026 primary, summed across precincts: House District 106 (Dem) Rodney Sadler 7,727 (69.9%), Carla D. Cunningham 2,404 (21.8%), Vermanno Bowman 916; House District 99 (Dem) Veleria M. Levy 4,966 (68.6%), Nasif Majeed 1,896 (26.2%), Tucker Neal 381; House District 23 (Dem) Patricia Smith 5,231 (55.7%), Shelly Willingham 4,161 (44.3%). Each incumbent had voted on July 29, 2025 to override the veto of SB 266 and had received $5,000 from Duke Energy''s PAC in January 2026 (NCSBE first-quarter reports).',
   'appointment', '2026-03-03', 'enacted', 'https://s3.amazonaws.com/dl.ncsbe.gov/ENRS/2026_03_03/results_pct_20260303.zip',
   '{"state":"NC","kind":"election_result","results":{"house_106_dem":{"Rodney Sadler":7727,"Carla D. Cunningham (incumbent)":2404,"Vermanno Bowman":916},"house_99_dem":{"Veleria M. Levy":4966,"Nasif Majeed (incumbent)":1896,"Tucker Neal":381},"house_23_dem":{"Patricia Smith":5231,"Shelly Willingham (incumbent)":4161}},"results_portal":"https://er.ncsbe.gov/?election_dt=03/03/2026","source_note":"NCSBE ENRS precinct-level file results_pct_20260303.txt, summed by contest and choice","study_section":"6.3"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_178', 'data_center_study', true)
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status, official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true)
from dc_outcomes o
where p.metadata->>'bill_slug' = o.slug;

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text, metadata jsonb) on commit drop;
insert into dc_edges values
  ('nc_sbe_candidate:danny-earl-britt-jr', 'nc-sb266-2025', 'advocated_for', 'Primary sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:tim-moffitt', 'nc-sb266-2025', 'advocated_for', 'Sponsor of SB 266 (2025); moved the Senate veto override (RCS S-431).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:warren-daniel', 'nc-sb266-2025', 'advocated_for', 'Sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:bob-brinson', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:jim-burgin', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:bobby-hanig', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:ralph-hise', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:steve-jarvis', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:norman-sanderson', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:eddie-settle', 'nc-sb266-2025', 'advocated_for', 'Co-sponsor of SB 266 (2025).', '2025-03-11', 'https://www.ncleg.gov/BillLookUp/2025/S266', 'government_record', '{}'),
  ('nc_sbe_candidate:josh-stein', 'nc-sb266-2025', 'shaped_policy', 'Vetoed SB 266 on July 2, 2025; the veto was overridden on July 29, 2025.', '2025-07-02', 'https://governor.nc.gov/news/press-releases/2025/07/02/governor-stein-takes-action-10-bills', 'government_record', '{"action":"veto","overridden":true}'),
  ('nc_sbe_candidate:carla-d-cunningham', 'nc-sb266-2025', 'voted_on', 'Voted aye on the House veto override of SB 266, RCS H-586, July 29, 2025 (74-46); one of three Democratic ayes.', '2025-07-29', 'https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/H/586', 'vote_record', '{"vote":"yea","chamber":"house","roll_call":"H-586"}'),
  ('nc_sbe_candidate:nasif-majeed', 'nc-sb266-2025', 'voted_on', 'Voted aye on the House veto override of SB 266, RCS H-586, July 29, 2025 (74-46); one of three Democratic ayes.', '2025-07-29', 'https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/H/586', 'vote_record', '{"vote":"yea","chamber":"house","roll_call":"H-586"}'),
  ('nc_sbe_candidate:shelly-willingham', 'nc-sb266-2025', 'voted_on', 'Voted aye on the House veto override of SB 266, RCS H-586, July 29, 2025 (74-46); one of three Democratic ayes.', '2025-07-29', 'https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/H/586', 'vote_record', '{"vote":"yea","chamber":"house","roll_call":"H-586"}'),
  ('nc_sbe_candidate:destin-hall', 'nc-sb266-2025', 'voted_on', 'Voted aye on the House veto override of SB 266, RCS H-586, July 29, 2025 (74-46), as Speaker.', '2025-07-29', 'https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/H/586', 'vote_record', '{"vote":"yea","chamber":"house","roll_call":"H-586"}'),
  ('nc_sbe_candidate:phil-berger', 'nc-sb266-2025', 'voted_on', 'Voted aye on the Senate veto override of SB 266, RCS S-431, July 29, 2025 (30-18).', '2025-07-29', 'https://www.ncleg.gov/Legislation/Votes/RollCallVoteTranscript/2025/S/431', 'vote_record', '{"vote":"yea","chamber":"senate","roll_call":"S-431"}'),
  ('nc_sbe_candidate:carla-d-cunningham', 'nc-house-dem-primaries-2026-03-03-sb266-override-democrats', 'is_target_of', 'Incumbent, House District 106; defeated in the Democratic primary 2,404 to 7,727 (Rodney Sadler).', '2026-03-03', 'https://s3.amazonaws.com/dl.ncsbe.gov/ENRS/2026_03_03/results_pct_20260303.zip', 'government_record', '{"result":"defeated","votes":2404,"pct":21.8}'),
  ('nc_sbe_candidate:nasif-majeed', 'nc-house-dem-primaries-2026-03-03-sb266-override-democrats', 'is_target_of', 'Incumbent, House District 99; defeated in the Democratic primary 1,896 to 4,966 (Veleria M. Levy).', '2026-03-03', 'https://s3.amazonaws.com/dl.ncsbe.gov/ENRS/2026_03_03/results_pct_20260303.zip', 'government_record', '{"result":"defeated","votes":1896,"pct":26.2}'),
  ('nc_sbe_candidate:shelly-willingham', 'nc-house-dem-primaries-2026-03-03-sb266-override-democrats', 'is_target_of', 'Incumbent, House District 23; defeated in the Democratic primary 4,161 to 5,231 (Patricia Smith).', '2026-03-03', 'https://s3.amazonaws.com/dl.ncsbe.gov/ENRS/2026_03_03/results_pct_20260303.zip', 'government_record', '{"result":"defeated","votes":4161,"pct":44.3}');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       d.metadata || '{"source":"migration_178","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
);

commit;
