-- 263_or_data_center_outcomes.sql
--
-- Oregon policy outcomes for the data center study (QPQ-Data-Center-Study.md
-- section 6.3; research notes docs/reports/data-center-study/dc7-or-notes.md).
-- Outcomes keyed by metadata.bill_slug; politicians keyed
-- or_orestar_candidate:<slug>, the key scripts/ingest/or-orestar-contributions.js
-- uses, so the contribution load lands on the same rows.
--
-- Checked against the primary documents on 2026-10-20: the OLIS histories of
-- HB 3546 (2025) and HB 4084 (2026) and their five roll calls (MeasureVotes
-- ids 642280, 651331, 652062, 669630, 670221; tallies 41-16-3, 18-12, 37-17-5,
-- 50-5-5, 21-8-1); PUC Order 26-154 (entered May 7, 2026, signed by Tawney,
-- Perkins and Power); Gov. Kotek's Oct 9, 2026 letter to DEQ. Other PUC orders
-- and the Sept 8, 2026 executive action are from the PUC docket pages and OPB
-- as cited in the notes. OLIS prints no roll-call number, so votes.roll_number
-- carries the OLIS MeasureVotes id, with a note in metadata.

begin;

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('or_orestar_candidate:tina-kotek', 'Tina Kotek', 'person', 'Governor of Oregon (Democrat), 2023-; signed HB 3546 (the POWER Act, Chapter 323, 2025) on Jun 16, 2025 and HB 4084 (Chapter 50, 2026) on Mar 31, 2026; paused state land actions for data centers (Sept 8, 2026) and asked DEQ to pause data center permits until Jul 1, 2027 (Oct 9, 2026).', '{"state":"OR","role":"Governor of Oregon (D)","or_orestar_committees":["4792"]}'),
  ('or_orestar_candidate:rob-wagner', 'Rob Wagner', 'person', 'President of the Oregon Senate (Democrat, SD-19).', '{"state":"OR","role":"Senate President (D)","or_orestar_committees":["18396"]}'),
  ('or_orestar_candidate:julie-fahey', 'Julie Fahey', 'person', 'Speaker of the Oregon House (Democrat, HD-14); sponsor of HB 3546.', '{"state":"OR","role":"House Speaker (D)","or_orestar_committees":["17469"]}'),
  ('or_orestar_candidate:pam-marsh', 'Pam Marsh', 'person', 'Oregon House member (Democrat, HD-5); chief sponsor and House carrier of HB 3546.', '{"state":"OR","role":"HD-5 (D); POWER Act chief sponsor","or_orestar_committees":["17668"]}'),
  ('or_orestar_candidate:mark-owens', 'Mark Owens', 'person', 'Oregon House member (Republican, HD-60); chief sponsor of HB 3546.', '{"state":"OR","role":"HD-60 (R); POWER Act chief sponsor","or_orestar_committees":["20217"]}'),
  ('or_orestar_candidate:janeen-sollman', 'Janeen Sollman', 'person', 'Oregon Senate member (Democrat, SD-15); chief sponsor and Senate carrier of HB 3546; chair of Senate Energy and Environment 2025-26; lost the May 2026 Democratic primary.', '{"state":"OR","role":"SD-15 (D); POWER Act chief sponsor","or_orestar_committees":["17890"]}'),
  ('or_orestar_candidate:dacia-grayber', 'Dacia Grayber', 'person', 'Oregon House member (Democrat, HD-28); chief sponsor of HB 3546.', '{"state":"OR","role":"HD-28 (D); POWER Act chief sponsor","or_orestar_committees":["20290"]}'),
  ('or_orestar_candidate:jeff-golden', 'Jeff Golden', 'person', 'Oregon Senate member (Democrat, SD-3); chief sponsor of HB 3546.', '{"state":"OR","role":"SD-3 (D); POWER Act chief sponsor","or_orestar_committees":["18895"]}'),
  ('or_orestar_candidate:john-lively', 'John Lively', 'person', 'Oregon House member (Democrat, HD-7); chair of House Climate, Energy and Environment 2025-26.', '{"state":"OR","role":"HD-7 (D)","or_orestar_committees":["15519"]}'),
  ('or_orestar_candidate:david-brock-smith', 'David Brock Smith', 'person', 'Oregon Senate member (Republican, SD-1); vice-chair of Senate Energy and Environment 2025-26.', '{"state":"OR","role":"SD-1 (R)","or_orestar_committees":["15377"]}'),
  ('or_orestar_candidate:christine-drazan', 'Christine Drazan', 'person', 'Oregon House member (Republican, HD-51) in 2025 and Senate member (SD-26) in 2026; 2026 Republican nominee for governor.', '{"state":"OR","role":"HD-51 (R) 2025; SD-26 (R) 2026","or_orestar_committees":["19050","22562"]}'),
  ('agency:oregon-public-utility-commission', 'Public Utility Commission of Oregon', 'government_body', 'Oregon''s utility regulator; three appointed commissioners (Chair Letha Tawney, Les Perkins, Karin Power in 2025-26). Implements HB 3546 through PGE''s Schedule 96 (UM 2377) and PacifiCorp''s Schedule 401 (UE 463).', '{"state":"OR","agency_url":"https://www.oregon.gov/puc"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (Oregon)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_263","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('or-hb3546-power-act-2025',
   'HB 3546 (Oregon, 2025): the POWER Act, Chapter 323, Oregon Laws 2025',
   'Requires the PUC to put "large energy use facilities" (20 MW or more, primarily data processing and hosting, NAICS 518210) in a separate customer class with its own tariff, with costs allocated or directly assigned to that class, contracts of 10 years or more and minimum payments, and a PUC report on large loads by Sept 1 of each even year. Chief sponsors Reps. Marsh, Owens and Grayber and Sens. Sollman and Golden. House passed 41-16-3 on Apr 22, 2025 (Democrats 34-0, Republicans 7-16); Senate passed 18-12 on Jun 3, 2025, on party lines; House concurred 37-17-5 on Jun 5, 2025; signed by Gov. Kotek Jun 16, 2025, effective that day.',
   'legislation', '2025-06-16', 'enacted', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546',
   '{"state":"OR","bill_number":"HB 3546","chapter":"Chapter 323, Oregon Laws 2025","session":"2025R1","threshold_mw":20,"naics":"518210","chamber_votes":{"house_passage":{"date":"2025-04-22","yeas":41,"nays":16,"excused":3,"url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280"},"senate_passage":{"date":"2025-06-03","yeas":18,"nays":12,"url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=651331"},"house_concurrence":{"date":"2025-06-05","yeas":37,"nays":17,"excused":5,"url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062"}},"governor_action":{"action":"signed","governor":"Tina Kotek","date":"2025-06-16"},"enrolled_text":"https://olis.oregonlegislature.gov/liz/2025R1/Downloads/MeasureDocument/HB3546/Enrolled","study_section":"6.3","data_center_study":true,"study_role":"or_power_act"}'),
  ('or-puc-um2377-order-26-154',
   'PUC Order 26-154 (UM 2377): PGE Schedule 96, the data center rate class',
   'Order entered May 7, 2026 by Chair Letha Tawney and Commissioners Les Perkins and Karin Power. Creates Schedule 96 for data centers of 20 MW and above under HB 3546: minimum transmission and generation demand of 90% of contracted capacity, a flat distribution charge covering all distribution expansion, exit fees and minimum terms, an interconnection queue tied to available emissions-free supply, and a 1 cent/kWh surcharge for Schedule 96 customers of 100 MW or more; adopts the First Partial Stipulation of Feb 4, 2026 (PGE, Staff, AWEC, Amazon, the Data Center Coalition, CUB and others). Compliance tariff approved by Order 26-239 (Jul 10, 2026); reconsideration decided by Order 26-309 (Aug 31, 2026); AWEC petitioned the Court of Appeals on Sept 10, 2026.',
   'regulation', '2026-05-07', 'challenged', 'https://apps.puc.state.or.us/orders/2026ords/26-154.pdf',
   '{"state":"OR","agency":"Public Utility Commission of Oregon","docket":"UM 2377","order":"26-154","signers":["Letha Tawney","Les Perkins","Karin Power"],"follow_on_orders":{"26-239":{"date":"2026-07-10","url":"https://apps.puc.state.or.us/orders/2026ords/26-239.pdf"},"26-309":{"date":"2026-08-31","url":"https://apps.puc.state.or.us/orders/2026ords/26-309.pdf"}},"appeal":{"by":"AWEC","filed":"2026-09-10"},"docket_url":"https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24470","press":"https://www.oregon.gov/puc/news-events/Documents/PR-202609.pdf","study_section":"6.3","data_center_study":true,"study_role":"or_pge_schedule_96"}'),
  ('or-puc-ue433-order-24-447',
   'PUC Order 24-447 (UE 433): PacifiCorp rate case, initial requirements for very large loads',
   'Order entered Dec 19, 2024 in PacifiCorp''s 2024 general rate case, signed by Megan Decker, Letha Tawney and Les Perkins, setting "firm, albeit initial, requirements for very large load customers". Rehearing denied by Order 25-136 (Apr 11, 2025); PacifiCorp petitioned the Court of Appeals on Apr 21, 2025 (A187388). The Data Center Coalition and Amazon Data Services intervened.',
   'regulation', '2024-12-19', 'challenged', 'https://apps.puc.state.or.us/orders/2024ords/24-447.pdf',
   '{"state":"OR","agency":"Public Utility Commission of Oregon","docket":"UE 433","order":"24-447","signers":["Megan W. Decker","Letha Tawney","Les Perkins"],"rehearing":{"order":"25-136","date":"2025-04-11"},"appeal":{"by":"PacifiCorp","filed":"2025-04-21","case":"A187388"},"docket_url":"https://apps.puc.state.or.us/edockets/docket.asp?DocketID=24006","study_section":"6.3","data_center_study":true,"study_role":"or_pacificorp_ue433"}'),
  ('or-puc-ue463-schedule-401',
   'UE 463: PacifiCorp Schedule 401, service to new large energy use facilities (pending)',
   'PacifiCorp''s HB 3546 tariff (Advice 25-015), filed Oct 2, 2025. Amazon asked the PUC to suspend it, arguing it "does not accurately implement HB 3546"; Order 25-516 (Dec 16, 2025; Tawney, Perkins, Power) suspended it and denied interim rates; Order 26-310 (Aug 31, 2026) extended the suspension to Dec 31, 2026. No final order as of Oct 20, 2026. The Data Center Coalition and Amazon are intervenors.',
   'regulation', '2025-12-16', 'pending', 'https://apps.puc.state.or.us/orders/2025ords/25-516.pdf',
   '{"state":"OR","agency":"Public Utility Commission of Oregon","docket":"UE 463","schedule":"401","filed":"2025-10-02","suspension_orders":{"25-516":"2025-12-16","26-310":"2026-08-31"},"docket_url":"https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24856","study_section":"6.3","data_center_study":true,"study_role":"or_pacificorp_schedule_401"}'),
  ('or-hb4084-2026-enterprise-zone-pause',
   'HB 4084 (Oregon, 2026): pause on new standard enterprise zone authorizations for data centers, Chapter 50',
   'Gov. Kotek''s economic development bill, amended to bar new standard enterprise zone authorizations for data center projects until 90 days after the 2027 session adjourns, and to deny exemption extensions and alternative hiring criteria for data center property. House passed 50-5 on Mar 4, 2026; Senate 21-8 on Mar 6, 2026 (Sens. Golden and Sollman among the nays); signed Mar 31, 2026; effective Jun 5, 2026. It does not change the long-term rural enterprise zone or the strategic investment program.',
   'legislation', '2026-03-31', 'enacted', 'https://olis.oregonlegislature.gov/liz/2026R1/Measures/Overview/HB4084',
   '{"state":"OR","bill_number":"HB 4084","chapter":"Chapter 50, Oregon Laws 2026","session":"2026R1","effective":"2026-06-05","chamber_votes":{"house_passage":{"date":"2026-03-04","yeas":50,"nays":5,"excused":5,"url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630"},"senate_passage":{"date":"2026-03-06","yeas":21,"nays":8,"excused":1,"url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221"}},"governor_action":{"action":"signed","governor":"Tina Kotek","date":"2026-03-31"},"value_context":"OPB (Mar 2, 2026), citing The Oregonian: data centers took more than $45M in standard enterprise zone benefits the prior year and $85M in 2026","press":"https://www.opb.org/article/2026/03/02/data-centers-cut-bill-expanding-oregon-tax-breaks/","study_section":"6.3","data_center_study":true,"study_role":"or_enterprise_zone_pause"}'),
  ('or-kotek-state-land-pause-2026',
   'Gov. Kotek pauses state land actions for data center projects (Sept 8, 2026)',
   'Kotek endorsed a statewide moratorium on new data centers and directed agencies to pause unapproved easements, leases, land-use permits and sales of state-owned property for data center projects.',
   'executive_action', '2026-09-08', 'enacted', 'https://www.opb.org/article/2026/09/08/oregon-data-centers-tina-kotek-politics-climate/',
   '{"state":"OR","date_source":"OPB","study_section":"6.3","data_center_study":true,"study_role":"or_state_land_pause"}'),
  ('or-kotek-deq-permit-pause-request-2026',
   'Gov. Kotek asks DEQ to pause data center air and water permits until Jul 1, 2027 (Oct 9, 2026)',
   'Letter of Oct 9, 2026 to DEQ Director Leah Feldon asking DEQ to use its existing authority to pause processing and issuance of NPDES, WPCF, ACDP and Title V permit applications for new or expanded data centers, and municipal applications to serve them, until Jul 1, 2027. A request to the agency, not an order; whether DEQ has acted is not recorded here.',
   'executive_action', '2026-10-09', 'proposed', 'https://www.opb.org/pdf/100926_GovernorLettertoDEQDataCenterPermitting_1791931532928.pdf',
   '{"state":"OR","instrument":"letter to the DEQ director","pause_until":"2027-07-01","press":"https://www.opb.org/article/2026/10/13/oregon-data-centers-technology-amazon-tina-kotek/","study_section":"6.3","data_center_study":true,"study_role":"or_deq_permit_pause"}'),
  ('or-2025-data-center-reporting-bills',
   'SB 553 and HB 3698 (Oregon, 2025): data center energy study and water/electricity reporting (died in committee)',
   'SB 553 (Sen. Sollman) would have had the Oregon Department of Energy study data center power use; HB 3698 (Rep. Scharf) would have required data center water and electricity reporting. Both were in committee when the 2025 session adjourned on Jun 27, 2025.',
   'legislation', '2025-06-27', 'failed', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/SB553',
   '{"state":"OR","bills":["SB 553","HB 3698"],"session":"2025R1","hb3698_url":"https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3698","study_section":"6.3","data_center_study":true,"study_role":"or_reporting_bills"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_263')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  ('or_orestar_candidate:pam-marsh', 'or-hb3546-power-act-2025', 'advocated_for', 'Chief sponsor and House carrier of HB 3546.', '2025-04-22', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:mark-owens', 'or-hb3546-power-act-2025', 'advocated_for', 'Chief sponsor of HB 3546.', '2025-04-22', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:dacia-grayber', 'or-hb3546-power-act-2025', 'advocated_for', 'Chief sponsor of HB 3546.', '2025-04-22', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:janeen-sollman', 'or-hb3546-power-act-2025', 'advocated_for', 'Chief sponsor and Senate carrier of HB 3546.', '2025-06-03', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:jeff-golden', 'or-hb3546-power-act-2025', 'advocated_for', 'Chief sponsor of HB 3546.', '2025-06-03', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:julie-fahey', 'or-hb3546-power-act-2025', 'advocated_for', 'Sponsor of HB 3546.', '2025-04-22', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/HB3546', 'government_record'),
  ('or_orestar_candidate:janeen-sollman', 'or-2025-data-center-reporting-bills', 'advocated_for', 'Sponsor of SB 553 (data center energy study).', '2025-06-27', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/SB553', 'government_record'),
  ('or_orestar_candidate:tina-kotek', 'or-hb3546-power-act-2025', 'shaped_policy', 'Signed HB 3546 into law on Jun 16, 2025 (Chapter 323).', '2025-06-16', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/Overview/GetHistory/HB3546', 'government_record'),
  ('or_orestar_candidate:tina-kotek', 'or-hb4084-2026-enterprise-zone-pause', 'shaped_policy', 'Requested HB 4084 (a governor''s bill) and signed it on Mar 31, 2026 (Chapter 50).', '2026-03-31', 'https://olis.oregonlegislature.gov/liz/2026R1/Measures/Overview/GetHistory/HB4084', 'government_record'),
  ('or_orestar_candidate:tina-kotek', 'or-kotek-state-land-pause-2026', 'shaped_policy', 'Directed agencies to pause state land actions for data center projects, Sept 8, 2026.', '2026-09-08', 'https://www.opb.org/article/2026/09/08/oregon-data-centers-tina-kotek-politics-climate/', 'news_report'),
  ('or_orestar_candidate:tina-kotek', 'or-kotek-deq-permit-pause-request-2026', 'shaped_policy', 'Asked DEQ by letter of Oct 9, 2026 to pause data center air and water permits until Jul 1, 2027.', '2026-10-09', 'https://www.opb.org/pdf/100926_GovernorLettertoDEQDataCenterPermitting_1791931532928.pdf', 'government_record'),
  ('agency:oregon-public-utility-commission', 'or-puc-um2377-order-26-154', 'issued_rule', 'Entered Order 26-154 in UM 2377 (PGE Schedule 96), May 7, 2026.', '2026-05-07', 'https://apps.puc.state.or.us/orders/2026ords/26-154.pdf', 'government_record'),
  ('agency:oregon-public-utility-commission', 'or-puc-ue433-order-24-447', 'issued_rule', 'Entered Order 24-447 in UE 433 (PacifiCorp very large load requirements), Dec 19, 2024.', '2024-12-19', 'https://apps.puc.state.or.us/orders/2024ords/24-447.pdf', 'government_record'),
  ('agency:oregon-public-utility-commission', 'or-puc-ue463-schedule-401', 'issued_rule', 'Suspended PacifiCorp''s Schedule 401 (Order 25-516, Dec 16, 2025); no final order yet.', '2025-12-16', 'https://apps.puc.state.or.us/orders/2025ords/25-516.pdf', 'government_record'),
  ('lda_client:DATA_CENTER_COALITION', 'or-puc-um2377-order-26-154', 'commented_on', 'Intervenor in UM 2377; signed the Feb 4, 2026 First Partial Stipulation and sought reconsideration (granted in part by Order 26-309).', '2026-05-07', 'https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24470', 'government_record'),
  ('lda_client:DATA_CENTER_COALITION', 'or-puc-ue433-order-24-447', 'commented_on', 'Intervenor in UE 433 (Josh Levi, Aaron Tinjum, Sidney Villanueva).', '2024-12-19', 'https://apps.puc.state.or.us/edockets/docket.asp?DocketID=24006', 'government_record'),
  ('lda_client:DATA_CENTER_COALITION', 'or-puc-ue463-schedule-401', 'commented_on', 'Intervenor in UE 463.', '2025-12-16', 'https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24856', 'government_record'),
  ('regs-org-amazoncom-inc', 'or-puc-um2377-order-26-154', 'commented_on', 'Amazon Data Services, an Amazon subsidiary: signatory to the Feb 4, 2026 First Partial Stipulation in UM 2377; its reconsideration request was denied by Order 26-309.', '2026-05-07', 'https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24470', 'government_record'),
  ('regs-org-amazoncom-inc', 'or-puc-ue433-order-24-447', 'commented_on', 'Amazon Data Services, an Amazon subsidiary: intervenor in UE 433.', '2024-12-19', 'https://apps.puc.state.or.us/edockets/docket.asp?DocketID=24006', 'government_record'),
  ('regs-org-amazoncom-inc', 'or-puc-ue463-schedule-401', 'commented_on', 'Amazon Data Services, an Amazon subsidiary: petitioned on Oct 31, 2025 to suspend Schedule 401, arguing it "does not accurately implement HB 3546"; intervenor.', '2025-10-31', 'https://apps.puc.state.or.us/edockets/DocketNoLayout.asp?DocketID=24856', 'government_record');

create temp table dc_votes (entity_key text, slug text, chamber text, olis_id int, vote_date date, position text, motion text, session text, source_url text) on commit drop;
insert into dc_votes values
  ('or_orestar_candidate:julie-fahey',       'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading (recorded as Speaker Fahey)', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:pam-marsh',         'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:mark-owens',        'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:dacia-grayber',     'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:john-lively',       'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:christine-drazan',  'or-hb3546-power-act-2025', 'house',  642280, '2025-04-22', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=642280'),
  ('or_orestar_candidate:rob-wagner',        'or-hb3546-power-act-2025', 'senate', 651331, '2025-06-03', 'yea', 'Third reading (recorded as President Wagner)', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=651331'),
  ('or_orestar_candidate:janeen-sollman',    'or-hb3546-power-act-2025', 'senate', 651331, '2025-06-03', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=651331'),
  ('or_orestar_candidate:jeff-golden',       'or-hb3546-power-act-2025', 'senate', 651331, '2025-06-03', 'yea', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=651331'),
  ('or_orestar_candidate:david-brock-smith', 'or-hb3546-power-act-2025', 'senate', 651331, '2025-06-03', 'nay', 'Third reading', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=651331'),
  ('or_orestar_candidate:julie-fahey',       'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'yea', 'Concur in Senate amendments and repass (recorded as Speaker Fahey)', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:pam-marsh',         'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'yea', 'Concur in Senate amendments and repass', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:mark-owens',        'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'yea', 'Concur in Senate amendments and repass', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:dacia-grayber',     'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'yea', 'Concur in Senate amendments and repass', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:john-lively',       'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'yea', 'Concur in Senate amendments and repass', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:christine-drazan',  'or-hb3546-power-act-2025', 'house',  652062, '2025-06-05', 'nay', 'Concur in Senate amendments and repass', '2025R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=652062'),
  ('or_orestar_candidate:julie-fahey',       'or-hb4084-2026-enterprise-zone-pause', 'house',  669630, '2026-03-04', 'yea', 'Third reading (recorded as Speaker Fahey)', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630'),
  ('or_orestar_candidate:pam-marsh',         'or-hb4084-2026-enterprise-zone-pause', 'house',  669630, '2026-03-04', 'yea', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630'),
  ('or_orestar_candidate:mark-owens',        'or-hb4084-2026-enterprise-zone-pause', 'house',  669630, '2026-03-04', 'yea', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630'),
  ('or_orestar_candidate:dacia-grayber',     'or-hb4084-2026-enterprise-zone-pause', 'house',  669630, '2026-03-04', 'yea', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630'),
  ('or_orestar_candidate:john-lively',       'or-hb4084-2026-enterprise-zone-pause', 'house',  669630, '2026-03-04', 'yea', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=669630'),
  ('or_orestar_candidate:rob-wagner',        'or-hb4084-2026-enterprise-zone-pause', 'senate', 670221, '2026-03-06', 'yea', 'Third reading (recorded as President Wagner)', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221'),
  ('or_orestar_candidate:david-brock-smith', 'or-hb4084-2026-enterprise-zone-pause', 'senate', 670221, '2026-03-06', 'yea', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221'),
  ('or_orestar_candidate:christine-drazan',  'or-hb4084-2026-enterprise-zone-pause', 'senate', 670221, '2026-03-06', 'yea', 'Third reading (as SD-26)', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221'),
  ('or_orestar_candidate:jeff-golden',       'or-hb4084-2026-enterprise-zone-pause', 'senate', 670221, '2026-03-06', 'nay', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221'),
  ('or_orestar_candidate:janeen-sollman',    'or-hb4084-2026-enterprise-zone-pause', 'senate', 670221, '2026-03-06', 'nay', 'Third reading', '2026R1', 'https://olis.oregonlegislature.gov/liz/2025R1/Measures/MeasureVotes?id=670221');

insert into dc_edges
select entity_key, slug, 'voted_on',
       initcap(position) || ' on ' || motion || ' (' || chamber || ', ' || to_char(vote_date, 'Mon FMDD, YYYY') || ').',
       vote_date, source_url, 'vote_record'
from dc_votes;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_263","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key or e.external_ids->'internal_key_aliases' ? d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
    and coalesce(r.description, '') = coalesce(d.description, '')
);

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select e.id, p.id, v.chamber, 83, null, v.olis_id, v.position, v.vote_date, v.source_url,
       jsonb_build_object('state', 'OR', 'bill', (p.metadata->>'bill_number'), 'motion', v.motion, 'legislative_assembly', '83rd', 'olis_session', v.session, 'source', 'migration_263', 'data_center_study', true,
                          'roll_number_note', 'OLIS prints no roll-call number; roll_number holds the OLIS MeasureVotes id')
from dc_votes v
join entities e on e.external_ids->>'internal_key' = v.entity_key or e.external_ids->'internal_key_aliases' ? v.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = v.slug
where not exists (select 1 from votes x where x.member_entity_id = e.id and x.outcome_id = p.id and x.chamber = v.chamber and x.vote_date = v.vote_date);

commit;
