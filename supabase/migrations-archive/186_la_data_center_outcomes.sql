-- 186_la_data_center_outcomes.sql
--
-- Louisiana policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 LA and the
-- Louisiana half of DC-6 in docs/reports/WORK-PLAN.md). Every row carries
-- the primary record as official_url; every relationship is an author, a
-- signature, a motion/order or a recorded vote, taken from that record.
--
-- Facts read 2026-10-14 from:
--   HB 827 (2024 RS)  legis.la.gov/Legis/BillInfo.aspx?i=246976, history:
--                     "05/15 H 23 Read third time by title, roll called on
--                     final passage, yeas 83, nays 4"; "05/23 S 67 ... passed
--                     by a vote of 35 yeas and 0 nays"; "06/19 H Signed by
--                     the Governor. Becomes Act No. 730."; "Effective date:
--                     07/01/2024". Roll calls: House sequence 1074
--                     (ViewDocument.aspx?d=1375147) lists Emerson, Hilferty
--                     and Turner among the yeas and McFarland absent; Senate
--                     sequence 1176 (d=1378501, "MOTION BY FOIL") lists
--                     Coussan and Foil among the yeas.
--   LPSC U-37425      Minutes of the Aug 20, 2025 Business and Executive
--                     Session, Ex. 5: "on motion of Commissioner Campbell,
--                     seconded by Chairman Francis, with Vice Chairman
--                     Skrmetta and Commissioner Coussan concurring, and
--                     Commissioner Lewis objecting, the Commission voted to
--                     accept the Settlement Agreement filed into the record
--                     on August 7, 2025. The motion passed 4:1." Larry Hand,
--                     Entergy Louisiana VP Regulatory and Public Affairs,
--                     present.
--   LPSC U-37882      Minutes of Apr 15, 2026, Ex. 14 (Motion for Procedural
--                     Directive): Campbell's motion, seconded by Francis,
--                     Skrmetta and Coussan concurring, Lewis opposing, 4:1,
--                     directing a schedule for Commission consideration at
--                     the Dec 16, 2026 session with the Administrative
--                     Hearings Division compiling the record "without the
--                     issuance of a formal recommendation from the presiding
--                     administrative law judge". Minutes of Aug 12, 2026,
--                     Ex. 20 (Meta's Motion for Immediate Review of
--                     Interlocutory Ruling): on motion of Coussan, seconded
--                     by Skrmetta, Francis concurring, Lewis opposing,
--                     Campbell absent, "voted to reverse the Tribunal's
--                     ruling and vacate the subpoena ... The motion passed
--                     3:1."
-- Generation sizes (2,262 MW, three CCGTs) and the "$21 billion / seven
-- plants" figure for U-37882 are press figures and sit in metadata as such.
--
-- Entity keys follow scripts/ingest/la-ethics-contributions.js so money and
-- outcomes land on the same rows: la_ethics_filer:<portal CAN id>. Rows that
-- already exist (FEC contributor rows for Campbell, Skrmetta and Emerson,
-- the OPM Plum Book row for Landry) get the key here if the ingest has not
-- yet attached it. Numbered 186 (185-192 reserved for this session).

begin;

-- ---------------------------------------------------------------------------
-- 1. Keys onto existing rows (idempotent)
-- ---------------------------------------------------------------------------
update entities e
set external_ids = coalesce(e.external_ids, '{}'::jsonb) || jsonb_build_object('internal_key', v.key, 'la_ethics_filer_can_id', v.can_id),
    metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('state', 'LA', 'la_ethics_filer_can_id', v.can_id, 'data_center_study', true)
from (values
  ('d750d478-a9e4-4218-a375-2009c259ae8d', 'la_ethics_filer:CAN990099', 'CAN990099'),
  ('aa28592d-d7f8-4626-aa8b-fcb3bb5459c3', 'la_ethics_filer:CAN990676', 'CAN990676'),
  ('31ac92ff-5dc9-4120-b074-8ea998487ea6', 'la_ethics_filer:CAN991431', 'CAN991431'),
  ('f1192464-2e3f-432a-84de-f0b6fdb21b1e', 'la_ethics_filer:CAN993234', 'CAN993234')
) as v(id, key, can_id)
where e.id = v.id::uuid
  and coalesce(e.external_ids->>'internal_key', '') in ('', v.key)
  and not exists (select 1 from entities x where x.external_ids->>'internal_key' = v.key and x.id <> e.id);

-- ---------------------------------------------------------------------------
-- 2. People and the regulator
-- ---------------------------------------------------------------------------
create temp table la_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into la_people values
  ('la_ethics_filer:CAN990099', 'Foster Campbell', 'person', 'Louisiana Public Service Commissioner, District 5 (Democrat, 2003-2026); moved the Aug 20, 2025 approval of the Entergy-Meta settlement (U-37425) and the Apr 15, 2026 procedural directive in U-37882.', '{"state":"LA","la_ethics_filer_can_id":"CAN990099","la_ethics_office":"Public Service Commissioner, District 5","la_ethics_party":"Democratic"}'),
  ('la_ethics_filer:CAN990676', 'Eric Skrmetta', 'person', 'Louisiana Public Service Commissioner, District 1 (Republican, 2009-2026); Vice Chairman in 2025, Chairman in 2026.', '{"state":"LA","la_ethics_filer_can_id":"CAN990676","la_ethics_office":"Public Service Commissioner, District 1","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN990821', 'Mike Francis', 'person', 'Louisiana Public Service Commissioner, District 4 (Republican); Chairman in 2025.', '{"state":"LA","la_ethics_filer_can_id":"CAN990821","la_ethics_office":"Public Service Commissioner, District 4","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN993571', 'Craig C. Greene', 'person', 'Louisiana Public Service Commissioner, District 2 (Republican, 2017-2024); did not seek re-election in 2024.', '{"state":"LA","la_ethics_filer_can_id":"CAN993571","la_ethics_office":"Public Service Commissioner, District 2 (2017-2024)","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN994641', 'Davante Lewis', 'person', 'Louisiana Public Service Commissioner, District 3 (Democrat, 2023-); the dissenting vote on the Entergy-Meta settlement (Aug 20, 2025), the U-37882 procedural directive (Apr 15, 2026) and the Meta subpoena reversal (Aug 12, 2026).', '{"state":"LA","la_ethics_filer_can_id":"CAN994641","la_ethics_office":"Public Service Commissioner, District 3","la_ethics_party":"Democratic"}'),
  ('la_ethics_filer:CAN992457', 'Jean-Paul Coussan', 'person', 'Louisiana Public Service Commissioner, District 2 (Republican, 2025-); state senator for District 23 in 2024, when he voted for HB 827; Vice Chairman in 2026.', '{"state":"LA","la_ethics_filer_can_id":"CAN992457","la_ethics_office":"Public Service Commissioner, District 2","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN991431', 'Jeff Landry', 'person', 'Governor of Louisiana (Republican, 2024-); signed HB 827 as Act 730 of 2024 on June 19, 2024.', '{"state":"LA","la_ethics_filer_can_id":"CAN991431","la_ethics_office":"Governor of Louisiana","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN993879', 'Christopher Turner', 'person', 'Louisiana State Representative, District 12 (Republican); author of HB 827 (2024), the data center sales and use tax rebate.', '{"state":"LA","la_ethics_filer_can_id":"CAN993879","la_ethics_office":"State Representative, District 12","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN993234', 'Julie Emerson', 'person', 'Louisiana State Representative, District 39 (Republican); chair of House Ways and Means in 2024, the committee that reported HB 827 12-0.', '{"state":"LA","la_ethics_filer_can_id":"CAN993234","la_ethics_office":"State Representative, District 39","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN993108', 'Jack G. McFarland', 'person', 'Louisiana State Representative, District 13 (Republican); chair of House Appropriations in 2024, the committee that reported HB 827 19-0; recorded absent on final passage.', '{"state":"LA","la_ethics_filer_can_id":"CAN993108","la_ethics_office":"State Representative, District 13","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN991345', 'Franklin Foil', 'person', 'Louisiana State Senator, District 16 (Republican); chair of Senate Revenue and Fiscal Affairs in 2024 and mover of HB 827 on final passage.', '{"state":"LA","la_ethics_filer_can_id":"CAN991345","la_ethics_office":"State Senator, District 16","la_ethics_party":"Republican"}'),
  ('la_ethics_filer:CAN993331', 'Stephanie Hilferty', 'person', 'Louisiana State Representative, District 94 (Republican, 2016-2026); 2026 candidate for Public Service Commission District 1; voted for HB 827.', '{"state":"LA","la_ethics_filer_can_id":"CAN993331","la_ethics_office":"State Representative; 2026 PSC District 1 candidate","la_ethics_party":"Republican"}'),
  ('agency:louisiana-psc', 'Louisiana Public Service Commission', 'government_body', 'Louisiana''s elected utility regulator (five commissioners, six-year terms). Approved Entergy Louisiana''s settlement for generation and transmission serving Meta''s Richland Parish data center (U-37425, Aug 20, 2025, 4-1), set an expedited schedule without an ALJ recommendation for Entergy''s second application (U-37882, Apr 15, 2026, 4-1) and vacated the subpoena for Meta''s project data (Aug 12, 2026, 3-1).', '{"state":"LA","agency_url":"https://lpsc.louisiana.gov","minutes":"https://lpsc.louisiana.gov/Agenda"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type) then p.name || ' (Louisiana)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_186","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from la_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

-- ---------------------------------------------------------------------------
-- 3. Sources
-- ---------------------------------------------------------------------------
insert into sources (title, url, publication, date, type) values
  ('HB 827 (2024 Regular Session) — bill information and history', 'https://legis.la.gov/Legis/BillInfo.aspx?i=246976', 'Louisiana State Legislature', '2024-06-19', 'government_record'),
  ('House vote on HB 827, final passage (sequence 1074), May 15, 2024', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1375147', 'Louisiana House of Representatives', '2024-05-15', 'government_record'),
  ('Senate vote on HB 827, final passage (sequence 1176), May 23, 2024', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1378501', 'Louisiana Senate', '2024-05-23', 'government_record'),
  ('Louisiana Public Service Commission, Minutes of the August 20, 2025 Business and Executive Session', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'Louisiana Public Service Commission', '2025-08-20', 'government_record'),
  ('Louisiana Public Service Commission, Minutes of the April 15, 2026 Business and Executive Session', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'Louisiana Public Service Commission', '2026-04-15', 'government_record'),
  ('Louisiana Public Service Commission, Minutes of the August 12, 2026 Business and Executive Session', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'Louisiana Public Service Commission', '2026-08-12', 'government_record')
on conflict (url) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Outcomes
-- ---------------------------------------------------------------------------
create temp table la_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into la_outcomes values
  ('la-2024-hb827-act730',
   'Louisiana HB 827 / Act 730 of 2024 — data center sales and use tax rebate',
   'Twenty-year state and local sales and use tax rebate (extendable ten years) for data centers investing at least $200 million and creating 50 jobs, with an investment window of July 1, 2024 to July 1, 2029. Authored by Rep. Christopher Turner; House final passage 83-4 (May 15, 2024), Senate 35-0 (May 23, 2024), signed by Gov. Jeff Landry June 19, 2024 as Act No. 730, effective July 1, 2024. The rebate Meta''s Hyperion project in Richland Parish qualifies for.',
   'legislation', '2024-06-19', 'enacted', 'https://legis.la.gov/Legis/BillInfo.aspx?i=246976',
   '{"state":"LA","bill":"HB 827","session":"2024 Regular Session","act":"Act 730","author":"Christopher Turner","effective":"2024-07-01","votes":{"house":{"date":"2024-05-15","sequence":1074,"yeas":83,"nays":4,"absent":18,"url":"https://legis.la.gov/Legis/ViewDocument.aspx?d=1375147"},"senate":{"date":"2024-05-23","sequence":1176,"yeas":35,"nays":0,"absent":4,"url":"https://legis.la.gov/Legis/ViewDocument.aspx?d=1378501"}},"committees":{"house_ways_and_means":"reported with amendments 12-0, 2024-04-23","house_appropriations":"reported with amendments 19-0, 2024-05-13","senate_revenue_and_fiscal_affairs":"reported favorably, 2024-05-20"},"press_estimate":{"value_to_meta":"~$3.3B","source":"Fortune, May 14, 2026 (Sherwood estimate at 9.56% combined rate on ~$35B GPU spend)","url":"https://fortune.com/2026/05/14/meta-data-center-tax-break-hyperion-louisiana/"},"study_section":"6.3"}'),
  ('la-lpsc-u-37425-2025-08-20',
   'LPSC Docket U-37425 — approval of Entergy Louisiana generation and transmission for Meta''s Richland Parish data center (Aug 20, 2025)',
   'The Commission accepted, 4-1, the Settlement Agreement filed August 7, 2025 among Entergy Louisiana, LPSC Staff, Sierra Club, Walmart and the Southern Renewable Energy Association in Docket U-37425 ("Application for approval of generation and transmission resources in connection with service to a single customer for a project in North Louisiana"), authorizing construction of generation and transmission to serve Meta''s data center at Holly Ridge. Motion by Commissioner Campbell, seconded by Chairman Francis; Skrmetta and Coussan concurring; Lewis objecting. Press accounts describe the resources as three combined-cycle gas units of about 2,262 MW plus a 500 kV line and substation.',
   'regulation', '2025-08-20', 'enacted', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf',
   '{"state":"LA","docket":"U-37425","agency":"Louisiana Public Service Commission","vote":"4-1","motion_by":"Foster Campbell","seconded_by":"Mike Francis","concurring":["Eric Skrmetta","Jean-Paul Coussan"],"objecting":["Davante Lewis"],"settlement_filed":"2025-08-07","present_for_entergy":"Larry Hand, Vice President of Regulatory and Public Affairs, Entergy Louisiana","press_description":{"capacity_mw":2262,"units":"three CCGT plus 500 kV line and substation","source":"Louisiana Illuminator, Aug 20, 2025","url":"https://lailluminator.com/2025/08/20/entergy-meta/"},"ghostwriting_report":{"claim":"Campbell''s motion was authored by Entergy VP Larry Hand (Word metadata)","source":"WWNO, Aug 11, 2026","url":"https://www.wwno.org/local-regional-news/2026-08-11/tracked-changes-an-entergy-exec-ghostwrote-louisiana-psc-motions-supporting-meta-hyundai"},"study_section":"6.3"}'),
  ('la-lpsc-u-37882-2026-04-15',
   'LPSC Docket U-37882 — expedited schedule, no ALJ recommendation, for Entergy Louisiana''s second Meta-related certification (Apr 15, 2026)',
   'On Entergy Louisiana''s Motion for Procedural Directive in Docket U-37882 ("Application for certification of generation and transmission resources and for other relief", filed March 26, 2026 under the Commission''s Lightning Directive), the Commission voted 4-1 to direct the Administrative Hearings Division to set a schedule for Commission consideration at the December 16, 2026 Business and Executive Session and to compile the evidentiary record "without the issuance of a formal recommendation from the presiding administrative law judge". Motion by Commissioner Campbell, seconded by Commissioner Francis; Chairman Skrmetta and Vice Chairman Coussan concurring; Commissioner Lewis opposing. Press describes the application as about $21 billion for seven additional gas plants for Meta.',
   'regulation', '2026-04-15', 'pending', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf',
   '{"state":"LA","docket":"U-37882","agency":"Louisiana Public Service Commission","vote":"4-1","motion_by":"Foster Campbell","seconded_by":"Mike Francis","concurring":["Eric Skrmetta","Jean-Paul Coussan"],"opposing":["Davante Lewis"],"application_filed":"2026-03-26","final_vote_scheduled":"2026-12-16","present_for_entergy":"Larry Hand, VP Regulatory Affairs, Entergy Louisiana","press_description":{"claim":"~$21B, seven gas plants for Meta; skips the ALJ recommendation","source":"KPLC, Apr 15, 2026","url":"https://www.kplctv.com/2026/04/15/louisiana-psc-aproves-fast-track-entergy-21b-proposal-tied-meta-data-center/"},"study_section":"6.3"}'),
  ('la-lpsc-u-37882-2026-08-12-subpoena',
   'LPSC Docket U-37882 — subpoena for Meta''s investment, jobs and load data vacated (Aug 12, 2026)',
   'On Meta Platforms, Inc.''s Motion for Immediate Review of Interlocutory Ruling in Docket U-37882, the Commission voted 3-1 to reverse the Tribunal''s ruling and vacate the subpoena, rendering the motion to quash moot. Motion by Vice Chairman Coussan, seconded by Chairman Skrmetta; Commissioner Francis concurring; Commissioner Lewis opposing; Commissioner Campbell absent. Chairman Skrmetta''s earlier motion to defer the item to September was withdrawn.',
   'regulation', '2026-08-12', 'enacted', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf',
   '{"state":"LA","docket":"U-37882","agency":"Louisiana Public Service Commission","vote":"3-1","motion_by":"Jean-Paul Coussan","seconded_by":"Eric Skrmetta","concurring":["Mike Francis"],"opposing":["Davante Lewis"],"absent":["Foster Campbell"],"press":{"source":"WWNO, Aug 12, 2026","url":"https://www.wwno.org/politics/2026-08-12/louisiana-psc-kills-ruling-that-would-force-meta-to-turn-over-key-data-center-information"},"study_section":"6.3"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true, 'source', 'migration_186')
from la_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status, official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true)
from la_outcomes o
where p.metadata->>'bill_slug' = o.slug;

-- ---------------------------------------------------------------------------
-- 5. Relationships from the primary records only: author, signature,
--    motion (as advocated_for), order, recorded votes.
-- ---------------------------------------------------------------------------
create temp table la_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into la_edges values
  ('la_ethics_filer:CAN993879', 'la-2024-hb827-act730', 'advocated_for', 'Author of HB 827 (2024 Regular Session), per the Legislature''s bill page.', '2024-04-02', 'https://legis.la.gov/Legis/BillInfo.aspx?i=246976', 'government_record'),
  ('la_ethics_filer:CAN991431', 'la-2024-hb827-act730', 'enabled', 'Signed HB 827 into law as Act No. 730 on June 19, 2024, effective July 1, 2024.', '2024-06-19', 'https://legis.la.gov/Legis/BillInfo.aspx?i=246976', 'government_record'),
  ('la_ethics_filer:CAN993879', 'la-2024-hb827-act730', 'voted_on', 'Voted yea on final passage of HB 827 in the House, May 15, 2024 (83-4).', '2024-05-15', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1375147', 'vote_record'),
  ('la_ethics_filer:CAN993234', 'la-2024-hb827-act730', 'voted_on', 'Voted yea on final passage of HB 827 in the House, May 15, 2024 (83-4); chaired the Ways and Means committee that reported it 12-0.', '2024-05-15', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1375147', 'vote_record'),
  ('la_ethics_filer:CAN993331', 'la-2024-hb827-act730', 'voted_on', 'Voted yea on final passage of HB 827 in the House, May 15, 2024 (83-4).', '2024-05-15', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1375147', 'vote_record'),
  ('la_ethics_filer:CAN992457', 'la-2024-hb827-act730', 'voted_on', 'Voted yea on final passage of HB 827 in the Senate, May 23, 2024 (35-0), as the senator for District 23.', '2024-05-23', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1378501', 'vote_record'),
  ('la_ethics_filer:CAN991345', 'la-2024-hb827-act730', 'voted_on', 'Moved HB 827 on final passage in the Senate and voted yea, May 23, 2024 (35-0); chaired the Revenue and Fiscal Affairs committee that reported it favorably.', '2024-05-23', 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1378501', 'vote_record'),
  ('agency:louisiana-psc', 'la-lpsc-u-37425-2025-08-20', 'issued_rule', 'Accepted the Settlement Agreement in Docket U-37425, 4-1, August 20, 2025.', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN990099', 'la-lpsc-u-37425-2025-08-20', 'advocated_for', 'Made the motion to accept Staff''s recommendation and approve the Entergy Louisiana settlement in U-37425 (minutes of Aug 20, 2025).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN990099', 'la-lpsc-u-37425-2025-08-20', 'voted_on', 'Yea (mover) on accepting the U-37425 settlement, Aug 20, 2025 (4-1).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990821', 'la-lpsc-u-37425-2025-08-20', 'voted_on', 'Yea (seconded) on accepting the U-37425 settlement, Aug 20, 2025 (4-1).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990676', 'la-lpsc-u-37425-2025-08-20', 'voted_on', 'Yea (concurring) on accepting the U-37425 settlement, Aug 20, 2025 (4-1).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN992457', 'la-lpsc-u-37425-2025-08-20', 'voted_on', 'Yea (concurring) on accepting the U-37425 settlement, Aug 20, 2025 (4-1).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN994641', 'la-lpsc-u-37425-2025-08-20', 'voted_on', 'Nay (objecting) on accepting the U-37425 settlement, Aug 20, 2025 (4-1).', '2025-08-20', 'https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf', 'vote_record'),
  ('agency:louisiana-psc', 'la-lpsc-u-37882-2026-04-15', 'issued_rule', 'Granted Entergy Louisiana''s Motion for Procedural Directive in Docket U-37882, 4-1, April 15, 2026.', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN990099', 'la-lpsc-u-37882-2026-04-15', 'advocated_for', 'Made the motion directing a schedule for Commission consideration on Dec 16, 2026 without a formal ALJ recommendation in U-37882 (minutes of Apr 15, 2026).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN990099', 'la-lpsc-u-37882-2026-04-15', 'voted_on', 'Yea (mover) on the U-37882 procedural directive, Apr 15, 2026 (4-1).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990821', 'la-lpsc-u-37882-2026-04-15', 'voted_on', 'Yea (seconded) on the U-37882 procedural directive, Apr 15, 2026 (4-1).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990676', 'la-lpsc-u-37882-2026-04-15', 'voted_on', 'Yea (concurring) on the U-37882 procedural directive, Apr 15, 2026 (4-1).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN992457', 'la-lpsc-u-37882-2026-04-15', 'voted_on', 'Yea (concurring) on the U-37882 procedural directive, Apr 15, 2026 (4-1).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN994641', 'la-lpsc-u-37882-2026-04-15', 'voted_on', 'Nay (opposing) on the U-37882 procedural directive, Apr 15, 2026 (4-1).', '2026-04-15', 'https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf', 'vote_record'),
  ('agency:louisiana-psc', 'la-lpsc-u-37882-2026-08-12-subpoena', 'issued_rule', 'Reversed the Tribunal''s ruling and vacated the subpoena for Meta''s data in Docket U-37882, 3-1, August 12, 2026.', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN992457', 'la-lpsc-u-37882-2026-08-12-subpoena', 'advocated_for', 'Made the motion to reverse the Tribunal''s ruling and vacate the Meta subpoena in U-37882 (minutes of Aug 12, 2026).', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'government_record'),
  ('la_ethics_filer:CAN992457', 'la-lpsc-u-37882-2026-08-12-subpoena', 'voted_on', 'Yea (mover) on vacating the Meta subpoena, Aug 12, 2026 (3-1).', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990676', 'la-lpsc-u-37882-2026-08-12-subpoena', 'voted_on', 'Yea (seconded) on vacating the Meta subpoena, Aug 12, 2026 (3-1).', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN990821', 'la-lpsc-u-37882-2026-08-12-subpoena', 'voted_on', 'Yea (concurring) on vacating the Meta subpoena, Aug 12, 2026 (3-1).', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'vote_record'),
  ('la_ethics_filer:CAN994641', 'la-lpsc-u-37882-2026-08-12-subpoena', 'voted_on', 'Nay (opposing) on vacating the Meta subpoena, Aug 12, 2026 (3-1).', '2026-08-12', 'https://lpsc.louisiana.gov/docs/minutes/August_12_2026_Minutes.pdf', 'vote_record');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type)
select e.id, p.id, r.relationship_type, r.description, r.date, r.source_url, r.evidence_type
from la_edges r
join entities e on e.external_ids->>'internal_key' = r.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = r.slug
where not exists (
  select 1 from relationships x
  where x.source_entity_id = e.id and x.target_outcome_id = p.id and x.relationship_type = r.relationship_type
);

commit;
