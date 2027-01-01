-- 193_in_az_tn_data_center_outcomes.sql
--
-- Indiana, Arizona and Tennessee policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 IN/AZ/TN
-- and the Tennessee and Arizona lines of DC-6 in docs/reports/WORK-PLAN.md).
-- Every row carries the primary record as official_url; every relationship
-- is an author/sponsor, a signature, a recorded vote or an agency decision,
-- taken from that record. No inferred edges.
--
-- Facts checked 2026-10-14 against:
--   Indiana   iga.in.gov bill page and conference committee page for
--             HB 1210 (2026); roll call PDFs HB1210.175_H (Feb 2, 82-1),
--             HB1210.197_S (Feb 19, amendment 8 failed 9-38),
--             HB1210.242_S (Feb 24, 38-10), HB1210.415_H and
--             HB1210.324_S (Feb 27, conference report 91-3 and 48-0);
--             the enrolled act HB1210.06.ENRS.pdf, SECTION 100 (new
--             IC 6-2.5-15-15.5): a qualified data center user with a
--             local permit and a specific transaction award certificate
--             issued after June 30, 2026 "shall submit to the county
--             treasurer or fiscal officer of a municipality ... an amount
--             equal to not more than one percent (1%) of the state gross
--             retail and use taxes not paid on the data center's total
--             amount of electricity billed each calendar quarter".
--             Signed March 12, 2026, Public Law 157.
--   Arizona   apps.azleg.gov Bill Status Inquiry and its /api/Bill and
--             /api/BillSponsor endpoints for HB 4168 (57th Leg., 2nd
--             Reg. Sess.): "taxation; omnibus; 2026-2027", substituted for
--             SB 1861, House third read 47-11 and Senate third read 23-5
--             on June 11, 2026, signed June 13, 2026, Laws 2026 Ch. 140;
--             azgovernor.gov release of June 13, 2026 ("a three year data
--             center tax credit moratorium"); Tucson City Clerk's agenda
--             for the August 6, 2025 study session (item 3, Project Blue
--             annexation) and Pima County Administrator Jan Lesher's
--             September 17, 2025 memorandum to the Board of Supervisors
--             ("On August 6, 2025, the City of Tucson Mayor and Council
--             voted to not proceed with annexation of the project site").
--   Tennessee capitol.tn.gov bill page for HB 1847 / SB 2128 (114th GA):
--             House passed as amended 76-14 (April 21, 2026), Senate
--             substituted and passed 28-0 (April 22), signed May 7, 2026,
--             Public Chapter 961 (publications.tnsosfiles.com/acts/114/pub/pc0961.pdf,
--             new T.C.A. title 7, chapter 70: "a municipality or electric
--             utility shall not pay, or otherwise absorb, the cost of
--             electrical infrastructure incurred to serve a data center"
--             of 50 MW or more, and independent power producers may serve
--             data centers); SELC's July 2, 2025 release linking the
--             Shelby County Health Department permit 01156-01PC (the
--             department's DocumentCenter copy returned 404 on
--             2026-10-14); the NAACP / Young, Gifted & Green appeal of
--             July 15, 2025; the Memphis and Shelby County Air Pollution
--             Control Board's 6-1 dismissal on December 15, 2025 as
--             reported by The Commercial Appeal and Action News 5 (the
--             board's order is not posted online).
--
-- Entity keys follow the three ingest scripts so money attaches to the
-- same rows: in_ied_candidate:<Indiana file number>
-- (scripts/ingest/in-ied-contributions.js), az_sos_candidate:<slug>
-- (az-seethemoney-contributions.js) and tn_tref_candidate:<slug>
-- (tn-tref-contributions.js). Gov. Braun is the existing Congress.gov row
-- (bioguide:B001310), which the Indiana script keys as in_ied_candidate:7771.
-- Rows are created only when the key is absent. Numbered 193: numbers
-- 193-200 were reserved for the IN/AZ/TN session on 2026-10-14.

begin;

-- ---------------------------------------------------------------------------
-- 1. Entities (people, bodies) referenced below
-- ---------------------------------------------------------------------------
create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  -- Indiana
  ('in_ied_candidate:7342', 'Craig Snow', 'person', 'Indiana House member (Republican, District 22); author of HB 1210 (2026) and chair of its conference committee.', '{"state":"IN","in_ied_file_number":"7342","role":"Indiana House District 22 (R); author of HB 1210 (2026) and chair of its conference committee"}'),
  ('in_ied_candidate:5479', 'Ed Soliday', 'person', 'Indiana House member (Republican, District 4); chair of the House Utilities, Energy and Telecommunications Committee; author of the 2019 data center sales-tax exemption and of the local-payment idea that became IC 6-2.5-15-15.5.', '{"state":"IN","in_ied_file_number":"5479","role":"Indiana House District 4 (R); chair, House Utilities, Energy and Telecommunications"}'),
  ('in_ied_candidate:7332', 'Scott Baldwin', 'person', 'Indiana Senate member (Republican, District 20); Senate sponsor of HB 1210 (2026) and Senate conferee.', '{"state":"IN","in_ied_file_number":"7332","role":"Indiana Senate District 20 (R); HB 1210 Senate sponsor and conferee"}'),
  ('in_ied_candidate:5752', 'Travis Holdman', 'person', 'Indiana Senate member (Republican, District 19); Senate sponsor of HB 1210 (2026), carried the bill on the Senate floor, Senate advisor on the conference committee.', '{"state":"IN","in_ied_file_number":"5752","role":"Indiana Senate District 19 (R); HB 1210 Senate sponsor"}'),
  ('in_ied_candidate:5034', 'Ryan Mishler', 'person', 'Indiana Senate member (Republican, District 9); Senate sponsor of HB 1210 (2026) and Senate advisor.', '{"state":"IN","in_ied_file_number":"5034","role":"Indiana Senate District 9 (R); HB 1210 Senate sponsor"}'),
  ('in_ied_candidate:6971', 'Linda Rogers', 'person', 'Indiana Senate member (Republican, District 11); Senate sponsor of HB 1210 (2026).', '{"state":"IN","in_ied_file_number":"6971","role":"Indiana Senate District 11 (R); HB 1210 Senate sponsor"}'),
  ('in_ied_candidate:5719', 'Lonnie Randolph', 'person', 'Indiana Senate member (Democrat, District 2); Senate sponsor of HB 1210 (2026).', '{"state":"IN","in_ied_file_number":"5719","role":"Indiana Senate District 2 (D); HB 1210 Senate sponsor"}'),
  ('in_ied_candidate:5729', 'Cherrish Pryor', 'person', 'Indiana House member (Democrat, District 94); co-author of HB 1210 (2026) and House conferee.', '{"state":"IN","in_ied_file_number":"5729","role":"Indiana House District 94 (D); HB 1210 co-author and conferee"}'),
  ('in_ied_candidate:7583', 'Andrea Hunley', 'person', 'Indiana Senate member (Democrat, District 46); Senate conferee on HB 1210 (2026).', '{"state":"IN","in_ied_file_number":"7583","role":"Indiana Senate District 46 (D); HB 1210 Senate conferee"}'),
  ('in_ied_candidate:6234', 'Harold Slager', 'person', 'Indiana House member (Republican, District 15); co-author of HB 1210 (2026).', '{"state":"IN","in_ied_file_number":"6234","role":"Indiana House District 15 (R); HB 1210 co-author"}'),
  -- Arizona
  ('az_sos_candidate:katie-hobbs', 'Katie Hobbs', 'person', 'Governor of Arizona (Democrat), 2023-; proposed repealing the data center transaction privilege tax exemption in her FY2027 executive budget and signed the budget that paused new applications for three years (HB 4168, Laws 2026, Ch. 140) on June 13, 2026.', '{"state":"AZ","az_sos_filer_name":"Hobbs, Katie","az_sos_committee_id":"201800057","role":"Governor of Arizona (D)"}'),
  ('az_sos_candidate:david-livingston', 'David Livingston', 'person', 'Arizona House member (Republican, District 28); chair of House Appropriations; prime sponsor of HB 4168 (2026), the taxation omnibus carrying the data center exemption pause.', '{"state":"AZ","az_sos_filer_name":"Livingston, David","az_sos_committee_id":"201600197","role":"Arizona House District 28 (R); Appropriations chair; HB 4168 prime sponsor"}'),
  ('az_sos_candidate:david-farnsworth', 'David Farnsworth', 'person', 'Arizona Senate member (Republican); prime sponsor of SB 1861 (2026), the Senate companion for which HB 4168 was substituted.', '{"state":"AZ","az_sos_filer_name":"Farnsworth, David","role":"Arizona Senate (R); SB 1861 prime sponsor"}'),
  ('az_sos_candidate:steve-montenegro', 'Steve Montenegro', 'person', 'Speaker of the Arizona House (Republican); co-sponsor of HB 4168 (2026).', '{"state":"AZ","az_sos_filer_name":"MONTENEGRO, STEVE","az_sos_committee_id":"100932","role":"Speaker of the Arizona House (R); HB 4168 co-sponsor"}'),
  ('az_sos_candidate:michael-carbone', 'Michael Carbone', 'person', 'Arizona House member (Republican); co-sponsor of HB 4168 (2026).', '{"state":"AZ","az_sos_filer_name":"Carbone, Michael","role":"Arizona House (R); HB 4168 co-sponsor"}'),
  ('az_sos_candidate:neal-carter', 'Neal Carter', 'person', 'Arizona House member (Republican); co-sponsor of HB 4168 (2026) and sponsor of HB 2820 (2026) to repeal the data center exemption outright, which did not advance.', '{"state":"AZ","az_sos_filer_name":"Carter, Neal","role":"Arizona House (R); HB 4168 co-sponsor; HB 2820 sponsor"}'),
  ('az_sos_candidate:julie-willoughby', 'Julie Willoughby', 'person', 'Arizona House member (Republican, District 13); co-sponsor of HB 4168 (2026).', '{"state":"AZ","az_sos_filer_name":"Willoughby, Julie","az_sos_committee_id":"101383","role":"Arizona House District 13 (R); HB 4168 co-sponsor"}'),
  ('agency:tucson-mayor-and-council', 'Tucson Mayor and Council', 'government_body', 'The City of Tucson''s elected governing body (the mayor and six ward council members). On August 6, 2025 it voted unanimously not to proceed with the annexation and development agreement for Project Blue, the Beale Infrastructure data center campus on Pima County land.', '{"state":"AZ","agency_url":"https://www.tucsonaz.gov/Departments/City-Clerk","jurisdiction":"City of Tucson"}'),
  -- Tennessee
  ('tn_tref_candidate:brent-taylor', 'Brent Taylor', 'person', 'Tennessee Senate member (Republican, District 31, Memphis); prime sponsor of SB 2128 (2026), the Senate companion of HB 1847 (Public Chapter 961), which he described as modelled on "the xAI way".', '{"state":"TN","tn_tref_recipient_name":"TAYLOR, BRENT","role":"Tennessee Senate District 31 (R); SB 2128 prime sponsor"}'),
  ('tn_tref_candidate:ed-butler', 'Ed Butler', 'person', 'Tennessee House member (Republican, District 41, Rickman); prime sponsor of HB 1847 (2026), Public Chapter 961.', '{"state":"TN","tn_tref_recipient_name":"BUTLER, ED","role":"Tennessee House District 41 (R); HB 1847 prime sponsor"}'),
  ('tn_tref_candidate:bill-lee', 'Bill Lee', 'person', 'Governor of Tennessee (Republican), 2019-2027; signed HB 1847 on May 7, 2026 (Public Chapter 961).', '{"state":"TN","tn_tref_recipient_name":"LEE, BILL","role":"Governor of Tennessee (R)"}'),
  ('tn_tref_candidate:paul-bailey', 'Paul Bailey', 'person', 'Tennessee Senate member (Republican, District 15); chair of the Senate Commerce and Labor Committee, which recommended SB 2128 9-0 on April 7, 2026; co-sponsor of SB 2128.', '{"state":"TN","tn_tref_recipient_name":"BAILEY, PAUL","role":"Tennessee Senate District 15 (R); Commerce and Labor chair"}'),
  ('tn_tref_candidate:kevin-vaughan', 'Kevin Vaughan', 'person', 'Tennessee House member (Republican, District 95); chair of the House Commerce Committee, which advanced HB 1847 in March 2026.', '{"state":"TN","tn_tref_recipient_name":"VAUGHAN, KEVIN","role":"Tennessee House District 95 (R); Commerce chair"}'),
  ('tn_tref_candidate:bo-watson', 'Bo Watson', 'person', 'Tennessee Senate member (Republican, District 11); chair of Senate Finance, Ways and Means, which recommended SB 2128 10-1 on April 21, 2026.', '{"state":"TN","tn_tref_recipient_name":"WATSON, BO","role":"Tennessee Senate District 11 (R); Finance chair"}'),
  ('tn_tref_candidate:randy-mcnally', 'Randy McNally', 'person', 'Lieutenant Governor and Speaker of the Tennessee Senate (Republican).', '{"state":"TN","tn_tref_recipient_name":"MCNALLY, RANDY","role":"Lieutenant Governor of Tennessee (R)"}'),
  ('tn_tref_candidate:cameron-sexton', 'Cameron Sexton', 'person', 'Speaker of the Tennessee House (Republican).', '{"state":"TN","tn_tref_recipient_name":"SEXTON, CAMERON","role":"Speaker of the Tennessee House (R)"}'),
  ('tn_tref_candidate:william-lamberth', 'William Lamberth', 'person', 'Tennessee House Majority Leader (Republican, District 44).', '{"state":"TN","tn_tref_recipient_name":"LAMBERTH, WILLIAM","role":"Tennessee House Majority Leader (R)"}'),
  ('agency:shelby-county-health-department', 'Shelby County Health Department', 'government_body', 'The local air pollution control agency for Memphis and Shelby County, Tennessee (Air Pollution Control Branch). Issued construction air permit 01156-01PC to CTC Property LLC (xAI) on July 2, 2025 for 15 gas turbines at the Paul R. Lowry Road data center.', '{"state":"TN","agency_url":"https://www.shelbytnhealth.com/170/Air-Pollution-Control","jurisdiction":"Shelby County, Tennessee"}'),
  ('agency:memphis-shelby-county-air-pollution-control-board', 'Memphis and Shelby County Air Pollution Control Board', 'government_body', 'The appointed board that hears appeals from Shelby County Health Department air permit decisions under City of Memphis Code 16-71 and Shelby County Air Code 3-35. On December 15, 2025 it voted 6-1 to dismiss the NAACP / Young, Gifted & Green appeal of the xAI permit as moot.', '{"state":"TN","agency_url":"https://www.shelbytnhealth.com/306/Air-Pollution-Control-Board","jurisdiction":"Memphis and Shelby County, Tennessee"}');

-- entities has a unique (lower(name), type) index; an unrelated FEC
-- contributor row can already carry a politician's name, so a colliding
-- name gets a state suffix rather than being merged into a stranger (the
-- ingest scripts apply the same rule, so the rows meet on internal_key).
insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (' || case when p.internal_key like 'in_%' then 'Indiana' when p.internal_key like 'az_%' or p.internal_key like 'agency:tucson%' then 'Arizona' else 'Tennessee' end || ')'
            else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_193"}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

-- Gov. Braun: the Congress.gov row, keyed by the Indiana script as its
-- candidate committee 7771 (MIKE BRAUN FOR INDIANA, INC.).
update entities set metadata = metadata || '{"role":"Governor of Indiana (R), 2025-; signed HEA 1210 on March 12, 2026","in_ied_file_number":"7771"}'::jsonb
where external_ids->>'internal_key' = 'bioguide:B001310';

-- ---------------------------------------------------------------------------
-- 2. Outcomes (keyed by metadata.bill_slug)
-- ---------------------------------------------------------------------------
create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('in-hea1210-2026',
   'HEA 1210 (Indiana, 2026): local payment of not more than 1% of a data center''s electricity sales-tax exemption',
   'Public Law 157-2026, signed by Gov. Mike Braun on March 12, 2026. SECTION 100 adds IC 6-2.5-15-15.5: a qualified data center user whose local permit and specific transaction award certificate are issued after June 30, 2026 must pay the county treasurer or municipal fiscal officer "an amount equal to not more than one percent (1%) of the state gross retail and use taxes not paid on the data center''s total amount of electricity billed each calendar quarter" for the life of the certificate. The Senate-passed version of February 24 (roll call 242, 38-10) required at least 1% of the exemption on both equipment and electricity, about $5 million a year on a $500 million power bill by the Indiana Capital Chronicle''s estimate; the conference committee report of February 27 (House roll call 415, 91-3; Senate roll call 324, 48-0) capped it at "not more than" 1% of the electricity exemption alone, about $350,000 a year by the same estimate, prospective only. Author Rep. Craig Snow; Senate sponsors Holdman, Baldwin, Mishler, Rogers, Randolph; the local-payment idea originated with Rep. Ed Soliday. Conferees Snow (chair), Pryor, Baldwin, Hunley.',
   'legislation', '2026-03-12', 'enacted', 'https://iga.in.gov/legislative/2026/bills/house/1210/details',
   '{"state":"IN","bill_number":"HB 1210","session":"124th General Assembly, 2nd Regular Session (2026)","public_law":"P.L. 157-2026","enrolled_act_url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/HB1210.06.ENRS.pdf","code_section":"IC 6-2.5-15-15.5 (SECTION 100)","effective":"2026-07-01","roll_calls":{"house_third_reading":{"roll":175,"date":"2026-02-02","yea":82,"nay":1,"url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.175_H.pdf"},"senate_amendment_8_failed":{"roll":197,"date":"2026-02-19","yea":9,"nay":38,"url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.197_S.pdf"},"senate_third_reading":{"roll":242,"date":"2026-02-24","yea":38,"nay":10,"url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.242_S.pdf"},"house_conference_report":{"roll":415,"date":"2026-02-27","yea":91,"nay":3,"url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf"},"senate_conference_report":{"roll":324,"date":"2026-02-27","yea":48,"nay":0,"url":"https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf"}},"conference_committee_url":"https://iga.in.gov/2026/committees/house/conference-committee-for-hb-1210","governor_action":{"action":"signed","governor":"Mike Braun","date":"2026-03-12","source_url":"https://iga.in.gov/legislative/2026/bills/house/1210/details"},"local_payment_estimates":{"senate_version_per_year":5000000,"final_per_year":350000,"source":"Indiana Capital Chronicle, March 26, 2026 (press estimate, not in the act)","source_url":"https://indianacapitalchronicle.com/2026/03/26/that-1-incentive-to-encourage-data-center-approvals-final-deal-watered-it-down/"},"study_section":"6.3","data_center_study":true,"study_role":"in_hea1210"}'),
  ('az-hb4168-2026-data-center-exemption-pause',
   'HB 4168 (Arizona, 2026): taxation omnibus pausing new data center tax-exemption applications, July 1, 2026 to June 30, 2029',
   'Laws 2026, Chapter 140, signed by Gov. Katie Hobbs on June 13, 2026 as part of the FY2027 budget (substituted for SB 1861). Bars the Arizona Commerce Authority from accepting new applications for the computer data center transaction privilege and use tax exemption (A.R.S. 41-1519) from July 1, 2026 through June 30, 2029; existing certifications continue. Hobbs had proposed repealing the exemption, which the Department of Revenue put at $38.5 million in FY2025. Prime sponsor Rep. David Livingston (Appropriations chair); co-sponsors Carbone, Carter, Montenegro, Willoughby. House third reading 47-11 and Senate third reading 23-5, both June 11, 2026. Axios Phoenix reported on July 8, 2026 that the Commerce Authority received 113 applications between June 15 and June 30, 2026, before the freeze took effect (an agency count reported by the press; the Department of Revenue has not published one).',
   'legislation', '2026-06-13', 'enacted', 'https://apps.azleg.gov/BillStatus/BillOverview/85758',
   '{"state":"AZ","bill_number":"HB 4168","companion":"SB 1861 (BillStatus 85736, prime sponsor Sen. David Farnsworth)","session":"57th Legislature, 2nd Regular Session (2026)","chapter":"Laws 2026, Ch. 140","chapter_version":"House Engrossed","statute":"A.R.S. 41-1519","pause":{"from":"2026-07-01","to":"2029-06-30"},"chamber_votes":{"house_third_read":{"date":"2026-06-11","ayes":47,"nays":11,"not_voting":2},"senate_third_read":{"date":"2026-06-11","ayes":23,"nays":5,"not_voting":2}},"governor_action":{"action":"signed","governor":"Katie Hobbs","date":"2026-06-13","source_url":"https://azgovernor.gov/office-arizona-governor/news/2026/06/pool-footage-governor-katie-hobbs-signs-arizona-first-budget"},"applications_before_pause":{"count":113,"window":"2026-06-15 to 2026-06-30","counted_by":"Arizona Commerce Authority","source":"Axios Phoenix, July 8, 2026 (press report of an agency figure)","source_url":"https://www.axios.com/local/phoenix/2026/07/08/data-center-tax-break-applications-double-moratorium"},"exemption_cost_fy2025":{"amount":38500000,"source":"Arizona Department of Revenue figure as reported by the Arizona Capitol Times, July 9, 2026"},"study_section":"6.3","data_center_study":true,"study_role":"az_exemption_pause"}'),
  ('az-tucson-project-blue-annexation-rejected-2025',
   'Tucson Mayor and Council vote not to proceed with the Project Blue annexation and development agreement',
   'On August 6, 2025 the Tucson Mayor and Council, after a study-session presentation on the Project Blue economic analysis and annexation steps (agenda item 3, requested by Council Member Lee), voted unanimously to direct staff to stop work on the annexation of the Brekke and Harrison parcels and the development agreement for Beale Infrastructure''s proposed data center campus on 290 acres of Pima County land at the Southeast Employment and Logistics Center, ending the city''s reclaimed-water supply plan for the project. Pima County''s June 17, 2025 rezoning and purchase agreement with Beale remained in force; Beale returned in September 2025 with an air-cooled design served by a Tucson Electric Power energy supply agreement filed with the Corporation Commission on August 25, 2025.',
   'legislation', '2025-08-06', 'failed', 'https://www.tucsonaz.gov/files/sharedassets/public/v/1/clerks/documents/agenda-committee/20250806acmtg1.min.pdf',
   '{"state":"AZ","jurisdiction":"City of Tucson","vote":{"result":"unanimous, 7-0","source":"Pima County Administrator memorandum of September 17, 2025 (official_url is the City Clerk agenda for the meeting; the county memo records the vote)","source_url":"https://content.civicplus.com/api/assets/2192e865-fe7e-48f4-8a0c-7c1c8b5cd32c","press":"https://azluminaria.org/2025/08/06/tucson-city-council-rejects-project-blue-amid-intense-community-pressure/"},"county_record":"https://www.pima.gov/project-blue-faq","developer":"Beale Infrastructure (Humphrey''s Peak Properties, LLC)","study_section":"6.3","data_center_study":true,"study_role":"az_project_blue"}'),
  ('tn-hb1847-2026',
   'HB 1847 / SB 2128 (Tennessee, 2026): data centers of 50 MW or more pay for their own electrical infrastructure; independent power producers may serve them',
   'Public Chapter 961, signed by Gov. Bill Lee on May 7, 2026 (effective May 18, 2026). Adds T.C.A. title 7, chapter 70: "a municipality or electric utility shall not pay, or otherwise absorb, the cost of electrical infrastructure incurred to serve a data center" projected to draw 50 MW or more in its first three years, and defines independent power producers that may generate for and sell to data center owners outside the utility system. Sen. Brent Taylor, the Senate prime sponsor, described the bill as modelled on "the xAI way" of self-supplied generation in Memphis. House sponsor Rep. Ed Butler (with Barrett, Reneau, Howell, Hawk); Senate sponsor Taylor (with Walley, Yager, Bailey, Bowling, Crowe, Gardenhire, Lowe, Powers, Stevens). House passed as amended 76-14-1 on April 21, 2026; the Senate substituted HB 1847 for SB 2128 and passed it 28-0-2 on April 22, 2026, after Senate Commerce and Labor (9-0, April 7) and Senate Finance (10-1, April 21).',
   'legislation', '2026-05-07', 'enacted', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114',
   '{"state":"TN","bill_number":"HB 1847","companion":"SB 2128","general_assembly":114,"public_chapter":961,"public_chapter_url":"https://publications.tnsosfiles.com/acts/114/pub/pc0961.pdf","code":"T.C.A. 7-70-101 et seq.","effective":"2026-05-18","chamber_votes":{"house_third_consideration":{"date":"2026-04-21","ayes":76,"noes":14,"pnv":1},"senate_third_consideration":{"date":"2026-04-22","ayes":28,"noes":0,"pnv":2},"senate_commerce_and_labor":{"date":"2026-04-07","ayes":9,"noes":0},"senate_finance":{"date":"2026-04-21","ayes":10,"noes":1}},"governor_action":{"action":"signed","governor":"Bill Lee","date":"2026-05-07","source_url":"https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114"},"study_section":"6.3","data_center_study":true,"study_role":"tn_hb1847"}'),
  ('tn-schd-xai-permit-01156-01pc-2025',
   'Shelby County Health Department air permit 01156-01PC for 15 gas turbines at xAI''s Memphis data center',
   'Construction air permit issued July 2, 2025 to CTC Property LLC (xAI) for 15 natural-gas combustion turbines at 3231 Paul R. Lowry Road, South Memphis, after a January 2025 application, an April 25, 2025 public hearing and hundreds of comments in opposition. In its response to comments the department treated the 35 "temporary" turbines the company had run since June 2024 as exempt nonroad engines, a reading the appellants contested. The department''s DocumentCenter copy of the permit (View/7174/01156-01PC-070225Permit) returned 404 on October 14, 2026; the permit number, date and terms are taken from SELC''s release of July 2, 2025 and the appellants'' July 15, 2025 filing with the Air Pollution Control Board.',
   'regulation', '2025-07-02', 'enacted', 'https://www.shelbytnhealth.com/170/Air-Pollution-Control',
   '{"state":"TN","agency":"Shelby County Health Department, Air Pollution Control Branch","permit_number":"01156-01PC","permittee":"CTC Property LLC (xAI)","site":"3231 Paul R. Lowry Road, Memphis","turbines_permitted":15,"permit_document_url":"https://www.shelbytnhealth.com/DocumentCenter/View/7174/01156-01PC-070225Permit","permit_document_status":"404 on 2026-10-14","sources":{"selc_release":"https://www.selc.org/press-release/memphis-health-leaders-grant-air-permit-for-xai-data-center/","appeal_filing":"https://cdn.arstechnica.net/wp-content/uploads/2025/07/NAACP-and-YGGs-xAI-Air-Permit-Appeal-7-15-2025.pdf"},"study_section":"6.3","data_center_study":true,"study_role":"tn_xai_permit"}'),
  ('tn-apcb-xai-permit-appeal-dismissed-2025',
   'Memphis and Shelby County Air Pollution Control Board dismissal of the appeal of xAI''s turbine permit (6-1)',
   'On December 15, 2025, after a seven-hour hearing at the University of Memphis, the Memphis and Shelby County Air Pollution Control Board voted 6-1 to grant the health department''s and xAI''s motions to dismiss as moot the appeal filed July 15, 2025 by the NAACP and Young, Gifted & Green (represented by the Southern Environmental Law Center) against permit 01156-01PC and the department''s "nonroad engine" decision exempting temporary turbines from permitting. The permit stands. The board''s written order is not posted on the health department''s site; the vote is taken from The Commercial Appeal and Action News 5 reports of December 15-16, 2025.',
   'regulation', '2025-12-15', 'dismissed', 'https://www.shelbytnhealth.com/306/Air-Pollution-Control-Board',
   '{"state":"TN","body":"Memphis and Shelby County Air Pollution Control Board","vote":{"to_dismiss":6,"against":1},"appeal":{"filed":"2025-07-15","appellants":"NAACP; Young, Gifted & Green","counsel":"Southern Environmental Law Center","filing_url":"https://cdn.arstechnica.net/wp-content/uploads/2025/07/NAACP-and-YGGs-xAI-Air-Permit-Appeal-7-15-2025.pdf"},"press":["https://www.commercialappeal.com/story/money/business/2025/12/15/xai-turbines-permit-in-memphis-tn-appeal/87514353007/","https://www.actionnews5.com/2025/12/16/shelby-co-air-pollution-control-board-denies-appeal-over-xais-turbine-use-citing-mootness/"],"study_section":"6.3","data_center_study":true,"study_role":"tn_xai_appeal"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_193')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status,
    official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug)
from dc_outcomes o
where p.metadata->>'bill_slug' = o.slug;

-- ---------------------------------------------------------------------------
-- 3. Sources
-- ---------------------------------------------------------------------------
insert into sources (title, url, publication, date, type) values
  ('House Bill 1210 (2026) - Indiana General Assembly bill page', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'Indiana General Assembly', '2026-03-12', 'government_record'),
  ('HEA 1210 (2026), enrolled act', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/HB1210.06.ENRS.pdf', 'Indiana General Assembly', '2026-03-12', 'government_record'),
  ('House Conference Committee for HB 1210 (2026)', 'https://iga.in.gov/2026/committees/house/conference-committee-for-hb-1210', 'Indiana General Assembly', '2026-02-25', 'government_record'),
  ('HB 4168 - Bill Status Inquiry (Arizona Legislature)', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'Arizona Legislature', '2026-06-13', 'government_record'),
  ('Governor Katie Hobbs Signs Arizona First Budget', 'https://azgovernor.gov/office-arizona-governor/news/2026/06/pool-footage-governor-katie-hobbs-signs-arizona-first-budget', 'Office of the Arizona Governor', '2026-06-13', 'government_record'),
  ('Tucson Mayor and Council agenda, August 6, 2025 (Project Blue annexation, study session item 3)', 'https://www.tucsonaz.gov/files/sharedassets/public/v/1/clerks/documents/agenda-committee/20250806acmtg1.min.pdf', 'City of Tucson, City Clerk', '2025-08-06', 'government_record'),
  ('Update on Project Blue (Pima County Administrator memorandum)', 'https://content.civicplus.com/api/assets/2192e865-fe7e-48f4-8a0c-7c1c8b5cd32c', 'Pima County', '2025-09-17', 'government_record'),
  ('HB 1847 / SB 2128 (114th General Assembly) - bill information', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'Tennessee General Assembly', '2026-05-07', 'government_record'),
  ('Public Chapter 961 (2026), HB 1847', 'https://publications.tnsosfiles.com/acts/114/pub/pc0961.pdf', 'Tennessee Secretary of State', '2026-05-18', 'government_record'),
  ('Memphis health leaders grant air permit for xAI data center', 'https://www.selc.org/press-release/memphis-health-leaders-grant-air-permit-for-xai-data-center/', 'Southern Environmental Law Center', '2025-07-02', 'press_release'),
  ('Appeal of Air Permit No. 01156-01PC for CTC Property LLC (NAACP and Young, Gifted & Green)', 'https://cdn.arstechnica.net/wp-content/uploads/2025/07/NAACP-and-YGGs-xAI-Air-Permit-Appeal-7-15-2025.pdf', 'Memphis and Shelby County Air Pollution Control Board filing', '2025-07-15', 'government_record'),
  ('Memphis board dismisses appeal of xAI turbines permit at Colossus 1', 'https://www.commercialappeal.com/story/money/business/2025/12/15/xai-turbines-permit-in-memphis-tn-appeal/87514353007/', 'The Commercial Appeal', '2025-12-15', 'article')
on conflict (url) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Relationships: authors / sponsors, signatures, agency decisions, votes
-- ---------------------------------------------------------------------------
create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  -- Indiana HEA 1210
  ('in_ied_candidate:7342', 'in-hea1210-2026', 'advocated_for', 'Author of HB 1210 (2026) and chair of its conference committee.', '2026-01-13', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:5729', 'in-hea1210-2026', 'advocated_for', 'Co-author of HB 1210 (2026) and House conferee.', '2026-01-13', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:6234', 'in-hea1210-2026', 'advocated_for', 'Co-author of HB 1210 (2026).', '2026-01-13', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:5752', 'in-hea1210-2026', 'advocated_for', 'Senate sponsor of HB 1210 (2026); carried the bill on the Senate floor.', '2026-02-02', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:7332', 'in-hea1210-2026', 'advocated_for', 'Senate sponsor of HB 1210 (2026) and Senate conferee.', '2026-02-02', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:5034', 'in-hea1210-2026', 'advocated_for', 'Senate sponsor of HB 1210 (2026).', '2026-02-02', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:6971', 'in-hea1210-2026', 'advocated_for', 'Senate sponsor of HB 1210 (2026).', '2026-02-02', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:5719', 'in-hea1210-2026', 'advocated_for', 'Senate sponsor of HB 1210 (2026).', '2026-02-02', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('bioguide:B001310', 'in-hea1210-2026', 'shaped_policy', 'Signed HEA 1210 into law on March 12, 2026 (P.L. 157-2026).', '2026-03-12', 'https://iga.in.gov/legislative/2026/bills/house/1210/details', 'government_record'),
  ('in_ied_candidate:5479', 'in-hea1210-2026', 'voted_on', 'Yea on third reading (House roll call 175, Feb 2, 2026) and on the conference committee report (roll call 415, Feb 27, 2026).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf', 'vote_record'),
  ('in_ied_candidate:7342', 'in-hea1210-2026', 'voted_on', 'Yea on third reading (House roll call 175) and on the conference committee report (roll call 415).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf', 'vote_record'),
  ('in_ied_candidate:5729', 'in-hea1210-2026', 'voted_on', 'Yea on third reading (House roll call 175) and on the conference committee report (roll call 415).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf', 'vote_record'),
  ('in_ied_candidate:6234', 'in-hea1210-2026', 'voted_on', 'Yea on third reading (House roll call 175) and on the conference committee report (roll call 415).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.415_H.pdf', 'vote_record'),
  ('in_ied_candidate:7332', 'in-hea1210-2026', 'voted_on', 'Nay on Amendment 8 (Senate roll call 197, Feb 19, 2026); Yea on third reading (roll call 242, Feb 24) and on the conference committee report (roll call 324, Feb 27).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  ('in_ied_candidate:5752', 'in-hea1210-2026', 'voted_on', 'Yea on third reading (Senate roll call 242) and on the conference committee report (roll call 324); not voting on Amendment 8 (roll call 197).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  ('in_ied_candidate:5034', 'in-hea1210-2026', 'voted_on', 'Nay on Amendment 8 (roll call 197); Yea on third reading (roll call 242) and on the conference committee report (roll call 324).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  ('in_ied_candidate:6971', 'in-hea1210-2026', 'voted_on', 'Nay on Amendment 8 (roll call 197); Yea on third reading (roll call 242) and on the conference committee report (roll call 324).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  ('in_ied_candidate:5719', 'in-hea1210-2026', 'voted_on', 'Nay on Amendment 8 (roll call 197); Yea on third reading (roll call 242) and on the conference committee report (roll call 324).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  ('in_ied_candidate:7583', 'in-hea1210-2026', 'voted_on', 'Yea on Amendment 8 (roll call 197, failed 9-38); Yea on third reading (roll call 242) and on the conference committee report (roll call 324).', '2026-02-27', 'https://iga.in.gov/pdf-documents/124/2026/house/bills/HB1210/rollcalls/HB1210.324_S.pdf', 'vote_record'),
  -- Arizona HB 4168 and Tucson
  ('az_sos_candidate:david-livingston', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Prime sponsor (with permission of Rules) of HB 4168 (2026).', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'government_record'),
  ('az_sos_candidate:michael-carbone', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Co-sponsor of HB 4168 (2026).', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'government_record'),
  ('az_sos_candidate:neal-carter', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Co-sponsor of HB 4168 (2026).', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'government_record'),
  ('az_sos_candidate:steve-montenegro', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Co-sponsor of HB 4168 (2026).', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'government_record'),
  ('az_sos_candidate:julie-willoughby', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Co-sponsor of HB 4168 (2026).', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85758', 'government_record'),
  ('az_sos_candidate:david-farnsworth', 'az-hb4168-2026-data-center-exemption-pause', 'advocated_for', 'Prime sponsor of SB 1861 (2026), the Senate companion for which HB 4168 was substituted.', '2026-06-09', 'https://apps.azleg.gov/BillStatus/BillOverview/85736', 'government_record'),
  ('az_sos_candidate:katie-hobbs', 'az-hb4168-2026-data-center-exemption-pause', 'shaped_policy', 'Signed HB 4168 (Laws 2026, Ch. 140) on June 13, 2026 after proposing a full repeal of the exemption in her executive budget.', '2026-06-13', 'https://azgovernor.gov/office-arizona-governor/news/2026/06/pool-footage-governor-katie-hobbs-signs-arizona-first-budget', 'government_record'),
  ('agency:tucson-mayor-and-council', 'az-tucson-project-blue-annexation-rejected-2025', 'shaped_policy', 'Voted unanimously on August 6, 2025 not to proceed with the Project Blue annexation and development agreement.', '2025-08-06', 'https://content.civicplus.com/api/assets/2192e865-fe7e-48f4-8a0c-7c1c8b5cd32c', 'government_record'),
  -- Tennessee HB 1847 and the xAI permit
  ('tn_tref_candidate:ed-butler', 'tn-hb1847-2026', 'advocated_for', 'Prime sponsor of HB 1847 (2026).', '2026-01-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'government_record'),
  ('tn_tref_candidate:brent-taylor', 'tn-hb1847-2026', 'advocated_for', 'Prime sponsor of SB 2128 (2026), the Senate companion substituted by HB 1847.', '2026-01-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'government_record'),
  ('tn_tref_candidate:paul-bailey', 'tn-hb1847-2026', 'advocated_for', 'Co-sponsor of SB 2128 (2026); chaired the Senate Commerce and Labor Committee that recommended it 9-0.', '2026-04-07', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'government_record'),
  ('tn_tref_candidate:bill-lee', 'tn-hb1847-2026', 'shaped_policy', 'Signed HB 1847 on May 7, 2026 (Public Chapter 961).', '2026-05-07', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'government_record'),
  ('tn_tref_candidate:brent-taylor', 'tn-hb1847-2026', 'voted_on', 'Aye on Senate third consideration, April 22, 2026 (28-0-2).', '2026-04-22', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:paul-bailey', 'tn-hb1847-2026', 'voted_on', 'Aye on Senate third consideration, April 22, 2026 (28-0-2).', '2026-04-22', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:bo-watson', 'tn-hb1847-2026', 'voted_on', 'Aye on Senate third consideration, April 22, 2026 (28-0-2).', '2026-04-22', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:randy-mcnally', 'tn-hb1847-2026', 'voted_on', 'Aye on Senate third consideration, April 22, 2026 (28-0-2), recorded as Mr. Speaker McNally.', '2026-04-22', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:ed-butler', 'tn-hb1847-2026', 'voted_on', 'Aye on House third consideration as amended, April 21, 2026 (76-14-1).', '2026-04-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:kevin-vaughan', 'tn-hb1847-2026', 'voted_on', 'Aye on House third consideration as amended, April 21, 2026 (76-14-1).', '2026-04-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:gary-hicks', 'tn-hb1847-2026', 'voted_on', 'Aye on House third consideration as amended, April 21, 2026 (76-14-1), recorded as Hicks G.', '2026-04-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:william-lamberth', 'tn-hb1847-2026', 'voted_on', 'Aye on House third consideration as amended, April 21, 2026 (76-14-1).', '2026-04-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('tn_tref_candidate:cameron-sexton', 'tn-hb1847-2026', 'voted_on', 'Aye on House third consideration as amended, April 21, 2026 (76-14-1), recorded as Mr. Speaker Sexton.', '2026-04-21', 'https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=HB1847&GA=114', 'vote_record'),
  ('agency:shelby-county-health-department', 'tn-schd-xai-permit-01156-01pc-2025', 'issued_rule', 'Issued construction air permit 01156-01PC to CTC Property LLC (xAI) for 15 gas turbines, July 2, 2025.', '2025-07-02', 'https://www.selc.org/press-release/memphis-health-leaders-grant-air-permit-for-xai-data-center/', 'government_record'),
  ('agency:memphis-shelby-county-air-pollution-control-board', 'tn-apcb-xai-permit-appeal-dismissed-2025', 'issued_rule', 'Voted 6-1 on December 15, 2025 to dismiss the appeal of permit 01156-01PC as moot.', '2025-12-15', 'https://www.commercialappeal.com/story/money/business/2025/12/15/xai-turbines-permit-in-memphis-tn-appeal/87514353007/', 'news_report');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_193","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
);

commit;
