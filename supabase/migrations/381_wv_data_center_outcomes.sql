-- 381_wv_data_center_outcomes.sql
--
-- STATUS: applied 2026-12-07 with `supabase db query --linked -f` (begin/commit included); ledger row 20261207153723 inserted by hand.
--
-- West Virginia policy outcomes for the data center study (QPQ-Data-Center-Study.md
-- section 6.3; research notes docs/reports/data-center-study/dc7-wv-notes.md).
-- Outcomes keyed by metadata.bill_slug; politicians keyed wv_cfrs_candidate:<slug>,
-- the key scripts/ingest/wv-cfrs-contributions.js uses (Gov. Morrisey's existing
-- entity carries it as an alias).
--
-- Checked against the primary records on 2026-12-07. Each roll call was read
-- from the Legislature's own PDF (wvlegislature.gov/legisdocs/<year>/RS/votes/),
-- and each member list matches its printed total:
--   HB 2014 (2025): House Roll 308, 88-12; Senate Roll 516, 32-1-1; House Roll
--     575, 82-16-2; Senate Roll 591, 32-1-1.
--   HB 2002 (2025): House Roll 258, 99-0-1; Senate Roll 384, 34-0.
--   HB 4983 (2026): House Roll 108, 78-16-5; Senate Roll 464, 28-6; House Roll
--     500, 82-15-2.
--   HB 5168 (2026): House Roll 164, 94-0-6; Senate Roll 559, 34-0; House Roll
--     693, 96-1-2.
-- Votes are loaded for the politician set only (twelve legislators), as for
-- Minnesota and Oregon. Effective-date and rule-suspension rolls are left out.
-- congress holds the legislature number (87th, 2025-2026).
--
-- The size test for a "high impact data center" is in W. Va. Code 11-6N-2 and is
-- not restated here. The local preemption is quoted from 5B-2-21b(c) and (d) as
-- the code stands after HB 5168.

begin;

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('wv_cfrs_candidate:patrick-morrisey', 'Patrick Morrisey', 'person', 'Governor of West Virginia (R) from January 2025; Attorney General 2013-2025. Signed HB 2014 and HB 2002 on Apr 30, 2025.', '{"state":"WV","role":"Governor of West Virginia (R)","wv_cfrs_committees":["1010002978","1010001737","1010001359","1010002118"]}'),
  ('wv_cfrs_candidate:roger-hanshaw', 'Roger Hanshaw', 'person', 'Speaker of the West Virginia House of Delegates (R); lead sponsor of HB 2014 and HB 2002 (2025); attorney at Bowles Rice.', '{"state":"WV","role":"Speaker of the House (R)","wv_cfrs_committees":["1010003101","1010003822"]}'),
  ('wv_cfrs_candidate:randy-smith', 'Randy Smith', 'person', 'President of the West Virginia Senate (R) from January 2025.', '{"state":"WV","role":"Senate President (R)","wv_cfrs_committees":["1010002571","1010003553"]}'),
  ('wv_cfrs_candidate:clay-riley', 'Clay Riley', 'person', 'Member of the West Virginia House of Delegates (R); HB 2014 sponsor.', '{"state":"WV","role":"House (R); HB 2014 sponsor","wv_cfrs_committees":["1010003092","1010003555"]}'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'Bob Fehrenbacher', 'person', 'Member of the West Virginia House of Delegates (R); HB 2014 sponsor.', '{"state":"WV","role":"House (R); HB 2014 sponsor","wv_cfrs_committees":["1010003035","1010003547"]}'),
  ('wv_cfrs_candidate:jb-akers', 'JB Akers', 'person', 'Member of the West Virginia House of Delegates (R); HB 2014 sponsor.', '{"state":"WV","role":"House (R); HB 2014 sponsor","wv_cfrs_committees":["1010003230","1010003525"]}'),
  ('wv_cfrs_candidate:mark-zatezalo', 'Mark Zatezalo', 'person', 'Member of the West Virginia House of Delegates (R); HB 2014 sponsor.', '{"state":"WV","role":"House (R); HB 2014 sponsor","wv_cfrs_committees":["1010002567","1010003024","1010003658"]}'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'Sean Hornbuckle', 'person', 'Minority Leader of the West Virginia House of Delegates (D); sponsor of HB 2014 and HB 2002 (2025).', '{"state":"WV","role":"House Minority Leader (D)","wv_cfrs_committees":["1010002874","1010003391","1010003726"]}'),
  ('wv_cfrs_candidate:tom-takubo', 'Tom Takubo', 'person', 'Member of the West Virginia Senate (R).', '{"state":"WV","role":"Senate (R)","wv_cfrs_committees":["1010002866","1010003598"]}'),
  ('wv_cfrs_candidate:eric-tarr', 'Eric Tarr', 'person', 'Member of the West Virginia Senate (R).', '{"state":"WV","role":"Senate (R)","wv_cfrs_committees":["1010002980","1010003556"]}'),
  ('wv_cfrs_candidate:patrick-martin', 'Patrick Martin', 'person', 'Member of the West Virginia Senate (R).', '{"state":"WV","role":"Senate (R)","wv_cfrs_committees":["1010002957","1010003656"]}'),
  ('wv_cfrs_candidate:jay-taylor', 'Jay Taylor', 'person', 'Member of the West Virginia Senate (R).', '{"state":"WV","role":"Senate (R)","wv_cfrs_committees":["1010002638","1010003490"]}'),
  ('wv_cfrs_candidate:mike-woelfel', 'Mike Woelfel', 'person', 'Member of the West Virginia Senate (D).', '{"state":"WV","role":"Senate (D)","wv_cfrs_committees":["1010002578"]}'),
  ('agency:west-virginia-public-service-commission', 'West Virginia Public Service Commission', 'government_body', 'West Virginia''s utility regulator; three appointed commissioners. Rules on utility generation certificates, tariffs and the generating-capacity review in W. Va. Code 24-2-1d.', '{"state":"WV","agency_url":"https://www.psc.state.wv.us"}'),
  ('agency:west-virginia-department-of-environmental-protection', 'West Virginia Department of Environmental Protection', 'government_body', 'West Virginia''s environmental agency; its Division of Air Quality issues air permits (R13 permits).', '{"state":"WV","agency_url":"https://dep.wv.gov"}'),
  ('agency:west-virginia-air-quality-board', 'West Virginia Air Quality Board', 'government_body', 'Appointed board that hears appeals of West Virginia air permits.', '{"state":"WV","agency_url":"https://aqb.wv.gov"}'),
  ('agency:west-virginia-department-of-commerce', 'West Virginia Department of Commerce', 'government_body', 'Certifies microgrid districts and high impact data centers under W. Va. Code 5B-2-21 and 5B-2-21a (HB 2014, 2025); home of the Data Economy Office.', '{"state":"WV","agency_url":"https://commerce.wv.gov"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (West Virginia)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_381","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('wv-hb2014-2025-power-generation-microgrids',
   'HB 2014 (West Virginia, 2025): Power Generation and Consumption Act, microgrid districts and high impact data centers',
   'Creates the Certified Microgrid Development Program (W. Va. Code 5B-2-21) and the High Impact Data Center Program (5B-2-21a), both certified by the Secretary of Commerce, who must confirm a high impact data center within 14 days of its notice. Declares the Legislature''s intent "to occupy the whole field" and bars counties and municipalities from enacting or enforcing any ordinance that limits a certified microgrid district or high impact data center; certified sites are exempt from county and municipal zoning, noise, viewshed, lighting, land use, building permit and license rules (5B-2-21b(c), (d)). Amends the Public Service Commission''s review of generating capacity (24-2-1d). Requested by the governor; lead sponsor Speaker Hanshaw, with Riley, Fehrenbacher, Anderson, Zatezalo, Akers and Hornbuckle. House 88-12 on Apr 1, 2025 (Roll 308); Senate 32-1-1 on Apr 11 (Roll 516); final passage House 82-16-2 (Roll 575) and Senate 32-1-1 (Roll 591) on Apr 12, 2025. Signed by Gov. Morrisey on Apr 30, 2025, in Point Pleasant, near Fidelis New Energy''s planned Monarch campus; Chapter 112, Acts 2025; effective Jul 11, 2025.',
   'legislation', '2025-04-30', 'enacted', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS',
   '{"state":"WV","bill_number":"HB 2014","session":"2025 regular","legislature":87,"chamber_votes":{"house_passage":"88-12 (Roll 308, Apr 1, 2025)","senate_passage":"32-1-1 (Roll 516, Apr 11, 2025)","house_final":"82-16-2 (Roll 575, Apr 12, 2025)","senate_final":"32-1-1 (Roll 591, Apr 12, 2025)"},"governor_action":"signed Apr 30, 2025","acts_chapter":112,"study_section":"6.3","data_center_study":true,"study_role":"wv_hb2014"}'),
  ('wv-hb2002-2025-one-stop-permitting',
   'HB 2002 (West Virginia, 2025): One Stop Shop permitting process',
   'Creates a one-stop permitting process in a new article of the Department of Administration chapter (W. Va. Code 5A-13-1 to 5A-13-6). Requested by the governor; lead sponsor Speaker Hanshaw, with Hornbuckle. House 99-0-1 on Mar 31, 2025 (Roll 258); Senate 34-0 on Apr 9 (Roll 384), effective from passage; the House concurred in the effective date 98-1-1 on Apr 10. Signed by Gov. Morrisey on Apr 30, 2025, with HB 2014; Chapter 134, Acts 2025.',
   'legislation', '2025-04-30', 'enacted', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2002&year=2025&sessiontype=RS',
   '{"state":"WV","bill_number":"HB 2002","session":"2025 regular","legislature":87,"chamber_votes":{"house_passage":"99-0-1 (Roll 258, Mar 31, 2025)","senate_passage":"34-0 (Roll 384, Apr 9, 2025)"},"governor_action":"signed Apr 30, 2025","acts_chapter":134,"study_section":"6.3","data_center_study":true,"study_role":"wv_hb2002"}'),
  ('wv-hb4983-2026-microgrid-and-data-center-rule',
   'HB 4983 (West Virginia, 2026): Commerce rule on certifying microgrid districts and high impact data centers',
   'Authorizes the Department of Commerce''s legislative rule on certification of a microgrid district or a high impact data center (145 CSR 20), with the tourism development district rule (145 CSR 16). The Senate added "or access of water" to subsection 2.4. Two House floor amendments failed on Feb 16, 2026: Dillon and Anders 6-87-6 (Roll 99), Hansen and others 23-70-6 (Roll 100). House 78-16-5 on Feb 17 (Roll 108); Senate 28-6 on Mar 11 (Roll 464; Hart, Rose, Helton, Thorne, Phillips and Garcia nay); House concurred 82-15-2 on Mar 13 (Roll 500); in effect from passage. Approved by the governor in March 2026 (LegiScan, citing the Senate Journal, gives Mar 27; the date on the signed scan is not legible).',
   'legislation', '2026-03-13', 'enacted', 'https://www.wvlegislature.gov/Bill_Text_HTML/2026_SESSIONS/RS/bills/hb4983%20enr.pdf',
   '{"state":"WV","bill_number":"HB 4983","session":"2026 regular","legislature":87,"chamber_votes":{"house_passage":"78-16-5 (Roll 108, Feb 17, 2026)","senate_passage":"28-6 (Roll 464, Mar 11, 2026)","house_final":"82-15-2 (Roll 500, Mar 13, 2026)"},"governor_action":"approved March 2026 (LegiScan: Mar 27)","date_source":"final passage; in effect from passage","study_section":"6.3","data_center_study":true,"study_role":"wv_2026_bills"}'),
  ('wv-hb5168-2026-ems-fees-and-data-centers',
   'HB 5168 (West Virginia, 2026): EMS funding; fire, ambulance and police fees for certified data centers',
   'A committee substitute to increase funding for EMS first responders. The enrolled act also amends W. Va. Code 5B-2-21b: certified microgrid districts and high impact data centers pay county and municipal fire, ambulance, police and other service fees and are entitled to police and fire protection. The local preemption in subsections (c) and (d) stays. The data center language was added in the Senate; the House Finance substitute of Feb 17 did not have it. House 94-0-6 on Feb 23, 2026 (Roll 164); Senate 34-0 on Mar 13 (Roll 559); House concurred 96-1-2 on Mar 14 (Roll 693). Presented to the governor Mar 30 and approved Apr 1, 2026 (LegiScan; the signed scan reads "1st"); in effect Jun 12, 2026.',
   'legislation', '2026-04-01', 'enacted', 'https://code.wvlegislature.gov/signed_bills/2026/2026-RS-HB5168-SUB%20ENR_signed.pdf',
   '{"state":"WV","bill_number":"HB 5168","session":"2026 regular","legislature":87,"chamber_votes":{"house_passage":"94-0-6 (Roll 164, Feb 23, 2026)","senate_passage":"34-0 (Roll 559, Mar 13, 2026)","house_final":"96-1-2 (Roll 693, Mar 14, 2026)"},"governor_action":"approved Apr 1, 2026 (LegiScan)","study_section":"6.3","data_center_study":true,"study_role":"wv_2026_bills"}'),
  ('wv-2026-local-control-and-safeguard-bills',
   'West Virginia 2026 data center local-control and safeguard bills (SB 658, HB 4832, HB 4854)',
   'None advanced past referral. SB 658 (Garcia) would have restored local control by amending W. Va. Code 5B-2-21b; introduced Jan 29, 2026, referred to Economic Development. HB 4832 (Hansen and others) would have required data center water reporting; introduced Jan 26, referred to Energy and Public Works. HB 4854 (Dillon) would have barred data center subsidies; introduced Jan 28, referred to Government Organization and then Finance. West Virginia Watch reported on Mar 31, 2026 that no safeguard bill reached a committee agenda. The session ended Mar 14, 2026.',
   'legislation', '2026-03-14', 'failed', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?input=658&sessiontype=RS&year=2026',
   '{"state":"WV","bills":["SB 658","HB 4832","HB 4854"],"session":"2026 regular","legislature":87,"date_source":"end of the 2026 regular session","study_section":"6.3","data_center_study":true,"study_role":"wv_2026_bills"}'),
  ('wv-psc-26-0108-e-cn-fort-martin-gas-plant',
   'West Virginia PSC Case 26-0108-E-CN: Mon Power and Potomac Edison''s 1,200 MW Fort Martin gas plant',
   'Mon Power and Potomac Edison, FirstEnergy''s West Virginia utilities, asked for a certificate to build a 1,200 MW gas combined-cycle plant at Fort Martin in Monongalia County, estimated at $2.48B, and 70 MW of solar ($182M). Their load forecast has data centers rising from 100 MW in 2028 to 1,012 MW in 2033. Filed Feb 13, 2026; public comment Jul 15 and evidentiary hearing Jul 16-17, 2026. The final order of Nov 17, 2026 granted the certificate and a generation surcharge of about $1.18 a month (0.9%) for residential customers, first filing due by Jan 31, 2027, and declined to pre-authorize recovery of abandonment costs. The West Virginia Energy Users Group and the West Virginia Coal Association petitioned for reconsideration on Nov 30, 2026.',
   'regulation', '2026-11-17', 'enacted', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=674307&NotType=WebDocket',
   '{"state":"WV","case_number":"26-0108-E-CN","agency":"West Virginia Public Service Commission","reconsideration":"petitions filed Nov 30, 2026","study_section":"6.3","data_center_study":true,"study_role":"wv_psc"}'),
  ('wv-psc-24-0611-apco-large-load-tariff',
   'West Virginia PSC Case 24-0611-E-T-PW: Appalachian Power and Wheeling Power large load tariff',
   'The Commission accepted a joint stipulation among AEP''s Appalachian Power and Wheeling Power, the West Virginia Energy Users Group, Commission Staff, the Consumer Advocate Division and Google, which had intervened on Jan 10, 2025. New load of 100 MW at one site, or 150 MW aggregated (the companies had proposed 200 MW), takes a contract of at least 12 years plus up to 5 years of ramp, a minimum bill of 80% of contract capacity or of the 11-month peak, and collateral of 24 months of non-fuel bills. Filed Jul 18, 2024; order of Mar 25, 2025.',
   'regulation', '2025-03-25', 'enacted', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=638931&NotType=WebDocket',
   '{"state":"WV","case_number":"24-0611-E-T-PW","agency":"West Virginia Public Service Commission","study_section":"6.3","data_center_study":true,"study_role":"wv_psc"}'),
  ('wv-psc-26-0633-hb2014-generating-capacity-rules',
   'West Virginia PSC Case 26-0633-E-GI: rules on generating capacity and economic dispatch required by HB 2014',
   'The Commission approved amended proposed rules, "Rules Governing Review and Regulation of Generating Capacity and Consumer Economic Dispatch of Electric Utilities" (150 CSR 41), under W. Va. Code 24-2-1d as HB 2014 amended it, for filing with the Secretary of State and submission to the Legislature. Opened Jul 2026; public comment hearing Sep 28, 2026; order of Oct 15, 2026.',
   'regulation', '2026-10-15', 'pending', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=672209&NotType=WebDocket',
   '{"state":"WV","case_number":"26-0633-E-GI","agency":"West Virginia Public Service Commission","next_step":"submission to the Legislature","study_section":"6.3","data_center_study":true,"study_role":"wv_psc"}'),
  ('wv-dep-r13-3713-fundamental-data-ridgeline',
   'West Virginia DEP air permit R13-3713: Fundamental Data''s Ridgeline power plant, Tucker County',
   'The Division of Air Quality issued a synthetic-minor permit for Fundamental Data LLC''s gas and diesel turbine power plant between Davis and Thomas in Tucker County, built to power its Ridgeline data center campus; the application says the plant will not sell electricity to the grid. Application Mar 18, 2025; draft Jun 18; public meetings Jun 30 and Jul 17; permit issued Aug 15, 2025. The Air Quality Board dismissed an appeal of the draft on Sep 4, 2025 and upheld the final permit on Feb 5, 2026 (25-02-AQB, brought by Tucker United, the West Virginia Highlands Conservancy and the Sierra Club; Fundamental Data intervened). On Aug 26, 2026 the Intermediate Court of Appeals dismissed both appeals, one for lack of jurisdiction (it belongs at the Supreme Court of Appeals) and one as moot. The permit stands.',
   'regulation', '2025-08-15', 'enacted', 'https://aqb.wv.gov/AppealsDocuments/2026.02.05.%2025-02-AQB.%20Memorandum%20of%20Decision%20and%20Final%20Order.pdf',
   '{"state":"WV","permit":"R13-3713","appeals":["25-01-AQB","25-02-AQB","25-ICA-391","26-ICA-92"],"agency":"West Virginia Department of Environmental Protection, Division of Air Quality","study_section":"6.3","data_center_study":true,"study_role":"wv_dep"}'),
  ('wv-dep-r13-3708-mgs-cnp1-monarch',
   'West Virginia DEP air permit R13-3708: MGS CNP1 (Fidelis New Energy) biomass boiler, Mason County',
   'The Division of Air Quality issued a permit on Nov 20, 2025 to MGS CNP1, LLC, a Fidelis New Energy affiliate on the Monarch campus at Point Pleasant, for a biomass boiler with carbon capture. West Virginia Citizen Action Group appealed on Dec 22, 2025 (25-04-AQB). Speaker Roger Hanshaw, of Bowles Rice, entered an appearance for MGS CNP1 as intervenor on Feb 12, 2026. MGS CNP1 later surrendered the permit, and the Division marked it inactive (Charleston Gazette-Mail, May 28, 2026).',
   'regulation', '2025-11-20', 'dismissed', 'https://aqb.wv.gov/AppealsDocuments/2026.02.12.%2025-04-AQB.%20Notice%20of%20Appearance%20Roger%20Hanshaw%20for%20Intervenor%20MGS%20CNP1%20LLC.pdf',
   '{"state":"WV","permit":"R13-3708","appeal":"25-04-AQB","agency":"West Virginia Department of Environmental Protection, Division of Air Quality","status_note":"permit surrendered and marked inactive, about May 2026","study_section":"6.3","data_center_study":true,"study_role":"wv_dep"}'),
  ('wv-commerce-2026-fundamental-data-notice-rescinded',
   'West Virginia Department of Commerce rescinds its violation notice to Fundamental Data (2026)',
   'On Jun 18, 2026 Deputy Secretary of Commerce Nicholas Preservati wrote to Fundamental Data that it had not petitioned for high impact data center certification within the 30 days the rule requires. On Jul 1, 2026 the Department rescinded the notice on the ground that the project was in a "conceptual phase". West Virginia Watch reported on Aug 27, 2026 that Fundamental Data still had not applied.',
   'regulation', '2026-07-01', 'dismissed', 'https://www.documentcloud.org/documents/28398957-fundamentall-data-llc-letter-7126/',
   '{"state":"WV","agency":"West Virginia Department of Commerce","study_section":"6.3","data_center_study":true,"study_role":"wv_commerce"}'),
  ('wv-commerce-2026-high-impact-data-center-certifications',
   'West Virginia high impact data center certifications (2026)',
   'Certifications announced by Gov. Morrisey under the program HB 2014 created: the Penzance Bedington campus in Berkeley County, the first, 600 MW of IT load (Feb 26, 2026); Google in Putnam County (Mar 27, 2026); Nscale on the Monarch site in Mason County and Starwood Digital Ventures in Mason County, $12B and 2.16 GW (Sep 3, 2026). The first microgrid district application arrived in June 2026; no certified microgrid district was found.',
   'executive_action', '2026-02-26', 'enacted', 'https://governor.wv.gov/article/governor-morrisey-announces-4-billion-private-investment-west-virginias-first-high-impact',
   '{"state":"WV","agency":"West Virginia Department of Commerce","announcements":["2026-02-26","2026-03-27","2026-09-03"],"study_section":"6.3","data_center_study":true,"study_role":"wv_commerce"}'),
  ('wv-2026-responsible-data-center-development-plan',
   'West Virginia Responsible Data Center Development Plan (Aug 11, 2026)',
   'Gov. Morrisey, Senate President Randy Smith and Speaker Roger Hanshaw announced a 20-year plan run by the Data Economy Office under HB 2014. It says developers must show financial capacity, committed capital and load projections to be certified; half of high impact data center revenue goes to cutting the personal income tax, 30% to host counties, 10% to the other counties and 10% to local water, wastewater and electric upgrades; developers must build, bring or buy their own power; and a Data Center Advisory Council will recommend setback, noise and siting standards.',
   'executive_action', '2026-08-11', 'proposed', 'https://governor.wv.gov/article/governor-morrisey-legislative-leaders-announce-unified-plan-responsible-data-center-0',
   '{"state":"WV","study_section":"6.3","data_center_study":true,"study_role":"wv_governor"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_381')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Lead sponsor of HB 2014.', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Sponsor of HB 2014.', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Sponsor of HB 2014.', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Sponsor of HB 2014.', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Sponsor of HB 2014.', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb2014-2025-power-generation-microgrids', 'advocated_for', 'Sponsor of HB 2014. He voted against it on House passage (Roll 308) and on final passage (Roll 575).', '2025-03-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb2002-2025-one-stop-permitting', 'advocated_for', 'Lead sponsor of HB 2002.', '2025-02-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2002&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb2002-2025-one-stop-permitting', 'advocated_for', 'Sponsor of HB 2002.', '2025-02-18', 'https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2002&year=2025&sessiontype=RS', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-hb2014-2025-power-generation-microgrids', 'shaped_policy', 'Requested HB 2014 and signed it on Apr 30, 2025, in Point Pleasant.', '2025-04-30', 'https://governor.wv.gov/article/governor-patrick-morrisey-signs-power-generation-and-consumption-and-one-stop-shop', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-hb2002-2025-one-stop-permitting', 'shaped_policy', 'Requested HB 2002 and signed it on Apr 30, 2025.', '2025-04-30', 'https://governor.wv.gov/article/governor-patrick-morrisey-signs-power-generation-and-consumption-and-one-stop-shop', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'shaped_policy', 'Approved HB 4983 in March 2026.', '2026-03-27', 'https://code.wvlegislature.gov/signed_bills/2026/2026-RS-HB4983-ENR_signed.pdf', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-hb5168-2026-ems-fees-and-data-centers', 'shaped_policy', 'Approved HB 5168 on Apr 1, 2026.', '2026-04-01', 'https://code.wvlegislature.gov/signed_bills/2026/2026-RS-HB5168-SUB%20ENR_signed.pdf', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-commerce-2026-high-impact-data-center-certifications', 'shaped_policy', 'Announced the 2026 high impact data center certifications.', '2026-02-26', 'https://governor.wv.gov/article/governor-morrisey-announces-4-billion-private-investment-west-virginias-first-high-impact', 'government_record'),
  ('wv_cfrs_candidate:patrick-morrisey', 'wv-2026-responsible-data-center-development-plan', 'advocated_for', 'Announced the plan on Aug 11, 2026.', '2026-08-11', 'https://governor.wv.gov/article/governor-morrisey-legislative-leaders-announce-unified-plan-responsible-data-center-0', 'government_record'),
  ('wv_cfrs_candidate:randy-smith', 'wv-2026-responsible-data-center-development-plan', 'advocated_for', 'Announced the plan with the governor on Aug 11, 2026.', '2026-08-11', 'https://governor.wv.gov/article/governor-morrisey-legislative-leaders-announce-unified-plan-responsible-data-center-0', 'government_record'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-2026-responsible-data-center-development-plan', 'advocated_for', 'Announced the plan with the governor on Aug 11, 2026.', '2026-08-11', 'https://governor.wv.gov/article/governor-morrisey-legislative-leaders-announce-unified-plan-responsible-data-center-0', 'government_record'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-dep-r13-3708-mgs-cnp1-monarch', 'advocated_for', 'Entered an appearance on Feb 12, 2026, as counsel (Bowles Rice) for intervenor MGS CNP1, LLC, the Fidelis New Energy affiliate holding the permit, in Air Quality Board appeal 25-04-AQB.', '2026-02-12', 'https://aqb.wv.gov/AppealsDocuments/2026.02.12.%2025-04-AQB.%20Notice%20of%20Appearance%20Roger%20Hanshaw%20for%20Intervenor%20MGS%20CNP1%20LLC.pdf', 'government_record'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-dep-r13-3713-fundamental-data-ridgeline', 'advocated_for', 'Listed as new counsel (Bowles Rice) for Fundamental Data in a filing of Mar 16, 2026, in the appeal of permit R13-3713 at the Intermediate Court of Appeals, the first business day after the 2026 regular session ended (Charleston Gazette-Mail, Mar 31, 2026).', '2026-03-16', 'https://www.wvgazettemail.com/news/politics/wv-house-speaker-profiting-from-dual-roles-greasing-gas-fired-data-center-momentum/article_9bab283a-e247-456c-88aa-24a0057e59f4.html', 'news_report'),
  ('agency:west-virginia-public-service-commission', 'wv-psc-26-0108-e-cn-fort-martin-gas-plant', 'issued_rule', 'Granted the certificate and the generation surcharge, Nov 17, 2026.', '2026-11-17', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=674307&NotType=WebDocket', 'government_record'),
  ('agency:west-virginia-public-service-commission', 'wv-psc-24-0611-apco-large-load-tariff', 'issued_rule', 'Accepted the joint stipulation on the large load tariff, Mar 25, 2025.', '2025-03-25', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=638931&NotType=WebDocket', 'government_record'),
  ('agency:west-virginia-public-service-commission', 'wv-psc-26-0633-hb2014-generating-capacity-rules', 'proposed_rule', 'Approved the proposed HB 2014 rules for submission to the Legislature, Oct 15, 2026.', '2026-10-15', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=672209&NotType=WebDocket', 'government_record'),
  ('agency:west-virginia-department-of-environmental-protection', 'wv-dep-r13-3713-fundamental-data-ridgeline', 'issued_rule', 'Issued air permit R13-3713, Aug 15, 2025.', '2025-08-15', 'https://www.wboy.com/wp-content/uploads/sites/43/2025/08/WVDEP-Final-Determination.pdf', 'government_record'),
  ('agency:west-virginia-air-quality-board', 'wv-dep-r13-3713-fundamental-data-ridgeline', 'issued_rule', 'Upheld permit R13-3713 in appeal 25-02-AQB, Feb 5, 2026.', '2026-02-05', 'https://aqb.wv.gov/AppealsDocuments/2026.02.05.%2025-02-AQB.%20Memorandum%20of%20Decision%20and%20Final%20Order.pdf', 'government_record'),
  ('agency:west-virginia-department-of-environmental-protection', 'wv-dep-r13-3708-mgs-cnp1-monarch', 'issued_rule', 'Issued air permit R13-3708, Nov 20, 2025.', '2025-11-20', 'https://aqb.wv.gov/AppealsDocuments/2025.12.22.%2025-04-AQB.%20Notice%20of%20Appeal.pdf', 'government_record'),
  ('agency:west-virginia-department-of-commerce', 'wv-commerce-2026-fundamental-data-notice-rescinded', 'took_regulatory_action', 'Sent the violation notice on Jun 18, 2026 and rescinded it on Jul 1, 2026.', '2026-07-01', 'https://www.documentcloud.org/documents/28398957-fundamentall-data-llc-letter-7126/', 'government_record'),
  ('agency:west-virginia-department-of-commerce', 'wv-commerce-2026-high-impact-data-center-certifications', 'issued_rule', 'Certified high impact data centers under W. Va. Code 5B-2-21a.', '2026-02-26', 'https://governor.wv.gov/article/governor-morrisey-announces-4-billion-private-investment-west-virginias-first-high-impact', 'government_record'),
  ('wv_cfrs_payer:fundamental_data', 'wv-dep-r13-3713-fundamental-data-ridgeline', 'advocated_for', 'Applicant for permit R13-3713; intervened to defend it in appeal 25-02-AQB on Oct 13, 2025.', '2025-03-18', 'https://aqb.wv.gov/AppealsDocuments/2026.02.05.%2025-02-AQB.%20Memorandum%20of%20Decision%20and%20Final%20Order.pdf', 'government_record'),
  ('wv_cfrs_payer:fundamental_data', 'wv-commerce-2026-fundamental-data-notice-rescinded', 'subject_of_regulatory_action', 'Recipient of the Jun 18, 2026 violation notice, rescinded Jul 1, 2026.', '2026-07-01', 'https://wvmetronews.com/2026/07/02/state-rescinds-violation-notice-against-fundamental-data-because-project-is-in-conceptual-phase/', 'news_report'),
  ('wv_cfrs_payer:firstenergy_corp', 'wv-psc-26-0108-e-cn-fort-martin-gas-plant', 'advocated_for', 'Its utilities Mon Power and Potomac Edison applied for the Fort Martin certificate, Feb 13, 2026.', '2026-02-13', 'https://www.psc.state.wv.us/press/2026/Press_20260216093254.pdf', 'government_record'),
  ('wv_cfrs_payer:aep_corp', 'wv-psc-24-0611-apco-large-load-tariff', 'advocated_for', 'Its utilities Appalachian Power and Wheeling Power filed the tariff case and signed the stipulation.', '2025-03-25', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=638931&NotType=WebDocket', 'government_record'),
  ('funder_google', 'wv-psc-24-0611-apco-large-load-tariff', 'advocated_for', 'Intervenor from Jan 10, 2025, and a signatory to the joint stipulation the Commission accepted on Mar 25, 2025.', '2025-03-25', 'https://www.psc.state.wv.us/scripts/WebDocket/ViewDocument.cfm?CaseActivityID=638931&NotType=WebDocket', 'government_record'),
  ('funder_google', 'wv-commerce-2026-high-impact-data-center-certifications', 'benefited', 'Its Putnam County data center was approved as a high impact data center, announced Mar 27, 2026.', '2026-03-27', 'https://governor.wv.gov/article/governor-morrisey-announces-google-data-center-project-putnam-county', 'government_record');

create temp table dc_votes (entity_key text, slug text, chamber text, roll int, vote_date date, position text, motion text, source_url text) on commit drop;
insert into dc_votes values
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb2014-2025-power-generation-microgrids', 'house', 308, '2025-04-01', 'nay', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00308.pdf'),
  ('wv_cfrs_candidate:randy-smith', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:tom-takubo', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:eric-tarr', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:patrick-martin', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:jay-taylor', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:mike-woelfel', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 516, '2025-04-11', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-11-0516.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'yea', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'yea', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'yea', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'yea', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'yea', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb2014-2025-power-generation-microgrids', 'house', 575, '2025-04-12', 'nay', 'Concur in Senate amendment with further amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00575.pdf'),
  ('wv_cfrs_candidate:randy-smith', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:tom-takubo', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:eric-tarr', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:patrick-martin', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:jay-taylor', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:mike-woelfel', 'wv-hb2014-2025-power-generation-microgrids', 'senate', 591, '2025-04-12', 'yea', 'Concur in House amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-12-0591.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb2002-2025-one-stop-permitting', 'house', 258, '2025-03-31', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/house/00258.pdf'),
  ('wv_cfrs_candidate:randy-smith', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:tom-takubo', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:eric-tarr', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:patrick-martin', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:jay-taylor', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:mike-woelfel', 'wv-hb2002-2025-one-stop-permitting', 'senate', 384, '2025-04-09', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2025/RS/votes/senate/04-09-0384.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 108, '2026-02-17', 'nay', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00108.pdf'),
  ('wv_cfrs_candidate:randy-smith', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:tom-takubo', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:eric-tarr', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:patrick-martin', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:jay-taylor', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:mike-woelfel', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'senate', 464, '2026-03-11', 'yea', 'Passage (third reading), title amended', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-11-0464.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb4983-2026-microgrid-and-data-center-rule', 'house', 500, '2026-03-13', 'nay', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00500.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 164, '2026-02-23', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00164.pdf'),
  ('wv_cfrs_candidate:randy-smith', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:tom-takubo', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:eric-tarr', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:patrick-martin', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:jay-taylor', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:mike-woelfel', 'wv-hb5168-2026-ems-fees-and-data-centers', 'senate', 559, '2026-03-13', 'yea', 'Passage (third reading)', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/senate/03-13-0559.pdf'),
  ('wv_cfrs_candidate:roger-hanshaw', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf'),
  ('wv_cfrs_candidate:clay-riley', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf'),
  ('wv_cfrs_candidate:bob-fehrenbacher', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf'),
  ('wv_cfrs_candidate:jb-akers', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf'),
  ('wv_cfrs_candidate:mark-zatezalo', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf'),
  ('wv_cfrs_candidate:sean-hornbuckle', 'wv-hb5168-2026-ems-fees-and-data-centers', 'house', 693, '2026-03-14', 'yea', 'Concur in Senate amendment and pass', 'https://www.wvlegislature.gov/legisdocs/2026/RS/votes/house/00693.pdf');

insert into dc_edges
select entity_key, slug, 'voted_on',
       case position when 'not_voting' then 'Not voting' else initcap(position) end || ' on ' || motion || ' (' || chamber || ' Roll ' || roll || ', ' || to_char(vote_date, 'Mon FMDD, YYYY') || ').',
       vote_date, source_url, 'vote_record'
from dc_votes;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_381","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key or e.external_ids->'internal_key_aliases' ? d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
    and coalesce(r.description, '') = coalesce(d.description, '')
);

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select e.id, p.id, v.chamber, 87, null, v.roll, v.position, v.vote_date, v.source_url,
       jsonb_build_object('state', 'WV', 'bill', (p.metadata->>'bill_number'), 'motion', v.motion, 'roll_question', v.motion, 'legislature', '87th',
                          'session', extract(year from v.vote_date)::text || ' regular', 'source', 'migration_381', 'data_center_study', true)
from dc_votes v
join entities e on e.external_ids->>'internal_key' = v.entity_key or e.external_ids->'internal_key_aliases' ? v.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = v.slug
where not exists (select 1 from votes x where x.member_entity_id = e.id and x.outcome_id = p.id and x.roll_number = v.roll);

commit;
