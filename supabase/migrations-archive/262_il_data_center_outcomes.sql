-- 262_il_data_center_outcomes.sql
--
-- Illinois policy outcomes for the data center study (docs/reports/
-- QPQ-Data-Center-Study.md section 6.3; ticket DC-7 Illinois). Every row
-- carries its primary record as official_url; every relationship is a
-- sponsorship, a signature, a recorded vote or an agency decision taken from
-- that record. No inferred edges. Research notes:
-- docs/reports/data-center-study/dc7-il-mi-notes.md.
--
-- Facts checked 2026-10-20 against:
--   ILGA bill status XML (ftp.ilga.gov) for SB 690 (101st GA), SB 25,
--   HB 5513, SB 4016 and SB 2181 (104th GA); the ILGA roll-call PDFs for
--   SB 25: House third reading Oct 29, 2025, 70-37-0
--   (10400SB0025_10292025_003000T.pdf), and Senate concurrence in House
--   Amendment 4, Oct 30, 2025, 37-22-0 (vote no. 24,
--   10400SB0025ham004_10302025_024000C.pdf), read name by name; the
--   Governor's Jun 5, 2026 release pausing new Data Center Investment
--   Program agreements; Capitol News Illinois on the ICC's ComEd large-load
--   order (ICC dockets 25-0677 and 25-0679).
--
-- Entity keys follow scripts/ingest/il-isbe-contributions.js
-- (il_isbe_candidate:<slug>). Rows are created only when the key is absent;
-- a name already used by an unrelated row gets an "(Illinois)" suffix.

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('il_isbe_candidate:jb-pritzker', 'JB Pritzker', 'person', 'Governor of Illinois (Democrat), 2019-; signed SB 690 (Public Act 101-0031, the 2019 data center investment incentive) on Jun 28, 2019 and SB 25 (Public Act 104-0458, CRGA) on Jan 8, 2026; paused new Data Center Investment Program agreements effective Jul 1, 2026.', '{"state":"IL","role":"Governor of Illinois (D)","il_isbe_committees":["32762"]}'),
  ('il_isbe_candidate:don-harmon', 'Don Harmon', 'person', 'President of the Illinois Senate (Democrat, District 39).', '{"state":"IL","role":"Senate President (D)"}'),
  ('il_isbe_candidate:chris-welch', 'Emanuel "Chris" Welch', 'person', 'Speaker of the Illinois House (Democrat, District 7).', '{"state":"IL","role":"Speaker of the House (D)"}'),
  ('il_isbe_candidate:john-curran', 'John Curran', 'person', 'Illinois Senate Republican Leader (District 41).', '{"state":"IL","role":"Senate Republican Leader (R)"}'),
  ('il_isbe_candidate:tony-mccombie', 'Tony McCombie', 'person', 'Illinois House Republican Leader (District 89).', '{"state":"IL","role":"House Republican Leader (R)"}'),
  ('il_isbe_candidate:steve-stadelman', 'Steve Stadelman', 'person', 'Illinois Senate member (Democrat, District 34); chief Senate sponsor of SB 25 (CRGA); chair of Senate Energy and Public Utilities; sponsor of SB 2181.', '{"state":"IL","role":"Senate District 34 (D); CRGA chief Senate sponsor"}'),
  ('il_isbe_candidate:bill-cunningham', 'Bill Cunningham', 'person', 'Illinois Senate member (Democrat, District 18); chief co-sponsor of SB 25 (CRGA).', '{"state":"IL","role":"Senate District 18 (D)"}'),
  ('il_isbe_candidate:michael-hastings', 'Michael Hastings', 'person', 'Illinois Senate member (Democrat, District 19); filed SB 25 as a shell bill in January 2025 and voted against concurrence in the CRGA amendments.', '{"state":"IL","role":"Senate District 19 (D)"}'),
  ('il_isbe_candidate:jay-hoffman', 'Jay Hoffman', 'person', 'Illinois House member (Democrat, District 113); chief House sponsor of SB 25 (CRGA).', '{"state":"IL","role":"House District 113 (D); CRGA chief House sponsor"}'),
  ('il_isbe_candidate:ann-williams', 'Ann M. Williams', 'person', 'Illinois House member (Democrat, District 11); chair of House Energy and Environment in 2025; alternate chief co-sponsor of SB 25 (CRGA).', '{"state":"IL","role":"House District 11 (D)"}'),
  ('il_isbe_candidate:ram-villivalam', 'Ram Villivalam', 'person', 'Illinois Senate member (Democrat, District 8); sponsor of the POWER Act (SB 4016, 2026).', '{"state":"IL","role":"Senate District 8 (D); POWER Act sponsor"}'),
  ('il_isbe_candidate:robyn-gabel', 'Robyn Gabel', 'person', 'Illinois House Majority Leader (Democrat, District 18); sponsor of the POWER Act (HB 5513, 2026).', '{"state":"IL","role":"House Majority Leader (D); POWER Act sponsor"}'),
  ('agency:illinois-commerce-commission', 'Illinois Commerce Commission', 'government_body', 'Illinois''s utility regulator. Approved ComEd''s large-load tariff (dockets 25-0677 and 25-0679, consolidated) in March 2026 and ordered staff to open an investigation into protecting other customers from data center costs.', '{"state":"IL","agency_url":"https://www.icc.illinois.gov"}'),
  ('agency:illinois-dceo', 'Illinois Department of Commerce and Economic Opportunity', 'government_body', 'Administers the Data Center Investment Program (20 ILCS 605/605-1025), created in 2019: 34 agreements, $10.67 billion committed and $666.6 million in estimated benefits by its 2025 report.', '{"state":"IL","agency_url":"https://dceo.illinois.gov","program_report_2025":"https://dceo.illinois.gov/content/dam/soi/en/web/dceo/aboutdceo/reportsrequiredbystatute/2025-data-centers-annual-report.pdf"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (Illinois)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_262","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('il-pa101-0031-2019-data-center-incentive',
   'SB 690 (Illinois, 2019): the Data Center Investment Program, Public Act 101-0031',
   'The Rebuild Illinois revenue package created the Data Center Investment Program (20 ILCS 605/605-1025): sales and use tax exemptions on equipment and an income tax credit for qualifying data centers under agreements with the Department of Commerce and Economic Opportunity. Senate sponsors Terry Link and Toi Hutchinson; House sponsor Robert Rita. House passed 87-27-0 on Jun 1, 2019; Senate concurred 46-10-2 on Jun 2, 2019; signed by Gov. JB Pritzker on Jun 28, 2019. By the department''s 2025 report the program had 34 agreements, $10.67 billion committed and $666.6 million in estimated benefits.',
   'legislation', '2019-06-28', 'enacted', 'https://ftp.ilga.gov/legislation/101/BillStatus/XML/10100SB0690.xml',
   '{"state":"IL","bill_number":"SB 690","public_act":"101-0031","general_assembly":101,"statute":"20 ILCS 605/605-1025","chamber_votes":{"house_passage":{"date":"2019-06-01","yeas":87,"nays":27,"present":0},"senate_concurrence":{"date":"2019-06-02","yeas":46,"nays":10,"present":2}},"governor_action":{"action":"signed","governor":"JB Pritzker","date":"2019-06-28"},"program_report_2025":"https://dceo.illinois.gov/content/dam/soi/en/web/dceo/aboutdceo/reportsrequiredbystatute/2025-data-centers-annual-report.pdf","study_section":"6.3","data_center_study":true,"study_role":"il_incentive_2019"}'),
  ('il-crga-pa104-0458',
   'SB 25 (Illinois, 2025): Clean and Reliable Grid Affordability Act, Public Act 104-0458',
   'A shell bill filed by Sen. Michael Hastings in January 2025, turned into the energy omnibus by House Floor Amendments 4 and 5: a 3 GW storage procurement, an end to the nuclear construction moratorium and other grid measures funded through customer bills. Its data center content is limited to backup-generator air requirements; demands that data centers bring their own power were left out. House passed 70-37-0 on Oct 29, 2025; Senate concurred 37-22-0 on Oct 30, 2025 (vote no. 24); signed by Gov. JB Pritzker on Jan 8, 2026, effective Jun 1, 2026. Chief sponsors Sen. Steve Stadelman and Rep. Jay Hoffman.',
   'legislation', '2026-01-08', 'enacted', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml',
   '{"state":"IL","bill_number":"SB 25","public_act":"104-0458","general_assembly":104,"effective":"2026-06-01","chamber_votes":{"house_third_reading":{"date":"2025-10-29","yeas":70,"nays":37,"present":0,"url":"https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf"},"senate_concurrence_hfa4":{"date":"2025-10-30","vote_no":24,"yeas":37,"nays":22,"present":0,"url":"https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf"},"senate_concurrence_hfa5":{"date":"2025-10-30","url":"https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham005_10302025_024001C.pdf"}},"governor_action":{"action":"signed","governor":"JB Pritzker","date":"2026-01-08"},"data_center_content":"backup-generator air requirements only","press":"https://www.nprillinois.org/government-politics/2025-10-31/lawmakers-ok-sweeping-energy-reform-package-that-governor-pledges-to-sign","study_section":"6.3","data_center_study":true,"study_role":"il_crga"}'),
  ('il-power-act-2026',
   'POWER Act (Illinois, 2026): HB 5513 / SB 4016, clean-energy and cost rules for large data center loads',
   'Filed in February 2026 by House Majority Leader Robyn Gabel (HB 5513) and Sen. Ram Villivalam (SB 4016). Missed the May 31, 2026 deadline: HB 5513 was re-referred to Rules on Mar 27, 2026 and SB 4016 to Assignments on May 22, 2026. The Data Center Coalition opposed it. Both bills are the vehicles for the November-December 2026 veto session, for which Gov. Pritzker said on Oct 16, 2026 he was optimistic.',
   'legislation', '2026-02-06', 'introduced', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400HB5513.xml',
   '{"state":"IL","bills":["HB 5513","SB 4016"],"general_assembly":104,"status_detail":"re-referred to Rules (HB 5513, 2026-03-27) and Assignments (SB 4016, 2026-05-22)","dcc_opposition":"https://www.nprillinois.org/illinois/2026-04-13/negotiations-over-data-center-legislation-have-yet-to-ramp-up-as-environmental-groups-cite-favorable-poll","press":["https://www.stlpr.org/government-politics-issues/2026-05-31/illinois-power-act-data-center-regulation-wont-move-forward-this-spring","https://www.wandtv.com/2026/10/16/pritzker-optimistic-lawmakers-will-pass-data-center-regulations-bears-bill-during-veto-session/"],"study_section":"6.3","data_center_study":true,"study_role":"il_power_act"}'),
  ('il-sb2181-2025',
   'SB 2181 (Illinois, 2025-26): data center energy and water reporting',
   'Sen. Steve Stadelman''s bill requiring data centers to report energy and water use. Re-referred to Assignments on May 22, 2026; no floor vote.',
   'legislation', '2026-05-22', 'introduced', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB2181.xml',
   '{"state":"IL","bill_number":"SB 2181","general_assembly":104,"study_section":"6.3","data_center_study":true,"study_role":"il_reporting_bill"}'),
  ('il-icc-comed-large-load-2026',
   'ICC dockets 25-0677 / 25-0679: ComEd large-load tariff for data centers',
   'ComEd filed large-load tariffs on Jun 23, 2025. The Illinois Commerce Commission approved them in March 2026 (Capitol News Illinois, about Mar 19, 2026): deposits of $1 million for 50-200 MW projects plus $500,000 for each additional 100 MW, against a ComEd pipeline of more than 75 projects and 28,000 MW. The Commission ordered staff to open an investigation into protecting other customers from data center costs by Apr 23, 2026. NRG, environmental groups and consumer advocates intervened. The order''s exact date, the investigation docket and the commissioners'' vote are UNVERIFIED (the ICC e-docket is behind a CAPTCHA).',
   'regulation', '2026-03-19', 'enacted', 'https://capitolnewsillinois.com/news/regulators-ok-comeds-plan-to-increase-deposit-costs-for-large-load-projects-like-data-centers/',
   '{"state":"IL","agency":"Illinois Commerce Commission","dockets":["25-0677","25-0679"],"filed":"2025-06-23","date_precision":"approximate (press report)","deposits":{"50_to_200_mw":1000000,"per_additional_100_mw":500000},"pipeline":{"projects":"75+","mw":"28,000+"},"investigation":{"ordered_by":"2026-04-23","source_url":"https://pv-magazine-usa.com/2026/03/23/illinois-regulators-launch-investigation-into-consumer-protection-against-data-center-costs/","docket":"UNVERIFIED"},"study_section":"6.3","data_center_study":true,"study_role":"il_icc_large_load"}'),
  ('il-data-center-incentive-pause-2026',
   'Gov. Pritzker pauses new Data Center Investment Program agreements (effective Jul 1, 2026)',
   'Announced Jun 5, 2026 with a seven-point framework for data center legislation: no new agreements under the Data Center Investment Program from Jul 1, 2026; existing agreements are honored. Speaker Welch said the pause lacked caucus support.',
   'executive_action', '2026-07-01', 'enacted', 'https://gov-pritzker-newsroom.prezly.com/gov-pritzker-pauses-new-data-center-tax-incentives',
   '{"state":"IL","announced":"2026-06-05","effective":"2026-07-01","press":"https://www.wifr.com/2026/06/05/gov-jb-pritzker-suspends-tax-breaks-data-centers-urges-more-discussion/","study_section":"6.3","data_center_study":true,"study_role":"il_incentive_pause"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_262')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  ('il_isbe_candidate:steve-stadelman', 'il-crga-pa104-0458', 'advocated_for', 'Chief Senate sponsor of SB 25 (CRGA).', '2025-10-30', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml', 'government_record'),
  ('il_isbe_candidate:bill-cunningham', 'il-crga-pa104-0458', 'advocated_for', 'Chief co-sponsor of SB 25 (CRGA).', '2025-10-30', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml', 'government_record'),
  ('il_isbe_candidate:jay-hoffman', 'il-crga-pa104-0458', 'advocated_for', 'Chief House sponsor of SB 25 (CRGA).', '2025-10-29', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml', 'government_record'),
  ('il_isbe_candidate:ann-williams', 'il-crga-pa104-0458', 'advocated_for', 'Alternate chief co-sponsor of SB 25 (CRGA).', '2025-10-29', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml', 'government_record'),
  ('il_isbe_candidate:steve-stadelman', 'il-sb2181-2025', 'advocated_for', 'Sponsor of SB 2181 (data center energy and water reporting).', '2026-05-22', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB2181.xml', 'government_record'),
  ('il_isbe_candidate:robyn-gabel', 'il-power-act-2026', 'advocated_for', 'Sponsor of the POWER Act, HB 5513 (2026).', '2026-02-06', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400HB5513.xml', 'government_record'),
  ('il_isbe_candidate:ram-villivalam', 'il-power-act-2026', 'advocated_for', 'Sponsor of the POWER Act, SB 4016 (2026).', '2026-02-06', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB4016.xml', 'government_record'),
  ('il_isbe_candidate:jb-pritzker', 'il-pa101-0031-2019-data-center-incentive', 'shaped_policy', 'Signed SB 690 into law on Jun 28, 2019 (Public Act 101-0031).', '2019-06-28', 'https://ftp.ilga.gov/legislation/101/BillStatus/XML/10100SB0690.xml', 'government_record'),
  ('il_isbe_candidate:jb-pritzker', 'il-crga-pa104-0458', 'shaped_policy', 'Signed SB 25 into law on Jan 8, 2026 (Public Act 104-0458).', '2026-01-08', 'https://ftp.ilga.gov/legislation/104/BillStatus/XML/10400SB0025.xml', 'government_record'),
  ('il_isbe_candidate:jb-pritzker', 'il-data-center-incentive-pause-2026', 'shaped_policy', 'Announced the pause of new Data Center Investment Program agreements on Jun 5, 2026, effective Jul 1, 2026.', '2026-06-05', 'https://gov-pritzker-newsroom.prezly.com/gov-pritzker-pauses-new-data-center-tax-incentives', 'government_record'),
  ('agency:illinois-commerce-commission', 'il-icc-comed-large-load-2026', 'issued_rule', 'Approved ComEd''s large-load tariff (dockets 25-0677 and 25-0679), March 2026.', '2026-03-19', 'https://capitolnewsillinois.com/news/regulators-ok-comeds-plan-to-increase-deposit-costs-for-large-load-projects-like-data-centers/', 'news_report'),
  ('agency:illinois-dceo', 'il-pa101-0031-2019-data-center-incentive', 'issued_rule', 'Administers the Data Center Investment Program created by Public Act 101-0031: 34 agreements by its 2025 report.', '2025-12-31', 'https://dceo.illinois.gov/content/dam/soi/en/web/dceo/aboutdceo/reportsrequiredbystatute/2025-data-centers-annual-report.pdf', 'government_record');

-- Recorded CRGA votes of the politician set, read from the ILGA roll-call PDFs.
create temp table dc_votes (entity_key text, slug text, chamber text, roll int, vote_date date, position text, motion text, source_url text) on commit drop;
insert into dc_votes values
  ('il_isbe_candidate:chris-welch', 'il-crga-pa104-0458', 'house', null, '2025-10-29', 'yea', 'Third reading (recorded as Mr. Speaker)', 'https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf'),
  ('il_isbe_candidate:jay-hoffman', 'il-crga-pa104-0458', 'house', null, '2025-10-29', 'yea', 'Third reading', 'https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf'),
  ('il_isbe_candidate:ann-williams', 'il-crga-pa104-0458', 'house', null, '2025-10-29', 'yea', 'Third reading', 'https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf'),
  ('il_isbe_candidate:robyn-gabel', 'il-crga-pa104-0458', 'house', null, '2025-10-29', 'yea', 'Third reading', 'https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf'),
  ('il_isbe_candidate:tony-mccombie', 'il-crga-pa104-0458', 'house', null, '2025-10-29', 'nay', 'Third reading', 'https://www.ilga.gov/Documents/legislation/votehistory/104/house/10400SB0025_10292025_003000T.pdf'),
  ('il_isbe_candidate:don-harmon', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'yea', 'Concur in House Amendment 4 (recorded as Mr. President)', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf'),
  ('il_isbe_candidate:steve-stadelman', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'yea', 'Concur in House Amendment 4', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf'),
  ('il_isbe_candidate:bill-cunningham', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'yea', 'Concur in House Amendment 4', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf'),
  ('il_isbe_candidate:ram-villivalam', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'yea', 'Concur in House Amendment 4', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf'),
  ('il_isbe_candidate:john-curran', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'nay', 'Concur in House Amendment 4', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf'),
  ('il_isbe_candidate:michael-hastings', 'il-crga-pa104-0458', 'senate', 24, '2025-10-30', 'nay', 'Concur in House Amendment 4', 'https://www.ilga.gov/Documents/legislation/votehistory/104/senate/10400SB0025ham004_10302025_024000C.pdf');

insert into dc_edges
select entity_key, slug, 'voted_on',
       initcap(position) || ' on ' || motion || ' (' || chamber || coalesce(' vote no. ' || roll, '') || ', ' || to_char(vote_date, 'Mon FMDD, YYYY') || ').',
       vote_date, source_url, 'vote_record'
from dc_votes;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_262","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key or e.external_ids->'internal_key_aliases' ? d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
    and coalesce(r.description, '') = coalesce(d.description, '')
);

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select e.id, p.id, v.chamber, 104, null, coalesce(v.roll, 0), v.position, v.vote_date, v.source_url,
       jsonb_build_object('state', 'IL', 'bill', 'SB 25', 'motion', v.motion, 'general_assembly', '104th', 'source', 'migration_262', 'data_center_study', true)
       || case when v.roll is null then '{"roll_number_note":"the ILGA House roll-call PDF prints no roll number; 0 stands in"}'::jsonb else '{}'::jsonb end
from dc_votes v
join entities e on e.external_ids->>'internal_key' = v.entity_key or e.external_ids->'internal_key_aliases' ? v.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = v.slug
where not exists (select 1 from votes x where x.member_entity_id = e.id and x.outcome_id = p.id and x.chamber = v.chamber and x.vote_date = v.vote_date);

-- Correction to migration 261: the Saline Township consent judgment is a
-- court ruling, not legislation.
update policy_outcomes set type = 'court_ruling'
where metadata->>'bill_slug' = 'mi-saline-consent-judgment-2025' and type = 'legislation';
