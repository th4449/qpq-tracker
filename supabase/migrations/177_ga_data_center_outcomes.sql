-- 177_ga_data_center_outcomes.sql
--
-- Georgia policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 GA and the
-- Georgia line of DC-6 in docs/reports/WORK-PLAN.md). Every row carries the
-- primary record as official_url; every relationship is a sponsor, a veto, an
-- order or a recorded vote taken from that record. No inferred edges.
--
-- Records read 2026-10-14:
--   HB 1192 (2023-2024)   legis.ga.gov/legislation/66812: sponsors Carson
--                         (46th), Martin (49th), Blackmon (146th), Senate
--                         sponsor Albers; House Vote #580 96-71 (2024-02-27),
--                         Senate Vote #659 32-22 (2024-03-14); "05/07/2024
--                         Veto V7". Veto message: gov.georgia.gov 2024 Veto
--                         Messages, Veto 7 ("Only two years ago the
--                         legislature extended these tax exemptions ...
--                         through 2031").
--   PSC docket 44280      Order Approving Revisions to Georgia Power
--                         Company's Rules and Regulations (document 221165,
--                         dated 2025-01-28): "At its January 23, 2025
--                         Administrative Session, the Commission voted
--                         unanimously to approve Staff's recommendation";
--                         100 MW threshold, minimum bills, longer terms.
--   PSC dockets 56298 &   Order Adopting Stipulation and Granting
--   56310                 Certification (document 224953, filed 2025-12-30):
--                         "The above by action of the Commission in
--                         Administrative Session on the 19th of December,
--                         2025" ... "unanimously voted in favor of adopting
--                         the Stipulation"; Bowen 7-8, Wansley 10-11,
--                         McIntosh 12, BESS and PPAs certified; $8.50/month
--                         downward-pressure backstop 2029-2031.
--                         Order Denying ... Joint Petition for
--                         Reconsideration (document 225550, filed
--                         2026-02-23): "The Motion passed 3-2, with
--                         Commissioners Pridemore, Shaw, and McDonald voting
--                         for and Commissioners Hubbard and Johnson voting
--                         against" at the February 18, 2026 Administrative
--                         Session.
--   Nov 4, 2025 election  Georgia Secretary of State, "Contest Results
--                         Comparison" (post-audit, updated 2025-11-21):
--                         District 2 Alicia M. Johnson 980,471 - Tim Echols
--                         582,400; District 3 Peter Hubbard 982,158 - Fitz
--                         Johnson 578,475.
--
-- Entity keys follow scripts/ingest/ga-gtcfc-contributions.js
-- (ga_gtcfc_candidate:<key>) so the money lands on the same rows. Two
-- commissioners already exist as FEC contributor rows whose occupation is
-- the PSC itself (Timothy Echols a300b84f, Tricia Pridemore 8f004c9c); they
-- get the key rather than a twin. Numbered 177: the live ledger holds
-- 157-176 from the sibling sessions of 2026-10-14.

begin;

-- ---------------------------------------------------------------------------
-- 1. Entities
-- ---------------------------------------------------------------------------
update entities set external_ids = external_ids || '{"internal_key":"ga_gtcfc_candidate:tim-echols"}'::jsonb,
  metadata = metadata || '{"state":"GA","ga_gtcfc_candidate_name":"Tim Echols","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"2","ga_gtcfc_party":"Republican","role":"PSC commissioner 2011-2025; voted for the 2025-01-23 large-load rules and the 2025-12-19 certification; defeated 2025-11-04","identity_note":"FEC contributor row (Hoschton GA, State of Georgia / PSC Commissioner) and GTCFC filer judged the same person (migration 177)"}'::jsonb
where id = 'a300b84f-4021-4c64-90fc-de42ea7cd584' and coalesce(external_ids->>'internal_key','') = '';
update entities set external_ids = external_ids || '{"internal_key":"ga_gtcfc_candidate:tricia-pridemore"}'::jsonb,
  metadata = metadata || '{"state":"GA","ga_gtcfc_candidate_name":"Tricia Pridemore","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"5","ga_gtcfc_party":"Republican","role":"PSC commissioner since 2018; voted for the 2025-01-23 rules and the 2025-12-19 certification, and against reconsideration 2026-02-18","identity_note":"FEC contributor row (Marietta GA, Georgia Public Service Commission / Commissioner) and GTCFC filer judged the same person (migration 177)"}'::jsonb
where id = '8f004c9c-b654-4623-8390-04918c13f3b8' and coalesce(external_ids->>'internal_key','') = '';

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('ga_gtcfc_candidate:fitz-johnson', 'Fitz Johnson', 'person', 'Georgia Public Service Commissioner, District 3, 2021-2025 (Republican); voted for the January 23, 2025 large-load rules and the December 19, 2025 certification; defeated November 4, 2025; 2026 rematch candidate.', '{"state":"GA","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"3","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:jason-shaw', 'Jason Shaw', 'person', 'Chairman of the Georgia Public Service Commission (Republican, District 1); voted for the January 23, 2025 rules and the December 19, 2025 certification, and moved to deny reconsideration on February 18, 2026.', '{"state":"GA","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"1","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:lauren-bubba-mcdonald', 'Lauren "Bubba" McDonald', 'person', 'Vice Chairman of the Georgia Public Service Commission (Republican, District 4); voted for the January 23, 2025 rules and the December 19, 2025 certification, and against reconsideration on February 18, 2026.', '{"state":"GA","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"4","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:peter-hubbard', 'Peter Hubbard', 'person', 'Georgia Public Service Commissioner, District 3, since January 2026 (Democrat); defeated Fitz Johnson on November 4, 2025; moved to reconsider the data center certification on February 18, 2026.', '{"state":"GA","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"3","ga_gtcfc_party":"Democrat"}'),
  ('ga_gtcfc_candidate:alicia-m-johnson', 'Alicia M. Johnson', 'person', 'Georgia Public Service Commissioner, District 2, since January 2026 (Democrat); defeated Tim Echols on November 4, 2025; voted to reconsider the data center certification on February 18, 2026.', '{"state":"GA","ga_gtcfc_office":"Public Service Commission","ga_gtcfc_district":"2","ga_gtcfc_party":"Democrat"}'),
  ('ga_gtcfc_candidate:brian-kemp', 'Brian Kemp', 'person', 'Governor of Georgia since 2019 (Republican); vetoed HB 1192 (2024), the two-year pause on new data center sales-tax exemption certificates, on May 7, 2024 (Veto 7).', '{"state":"GA","ga_gtcfc_office":"Governor","ga_gtcfc_party":"Republican","role":"Governor of Georgia"}'),
  ('ga_gtcfc_candidate:john-carson', 'John Carson', 'person', 'Georgia House member (Republican, District 46); lead sponsor of HB 1192 (2023-2024 session).', '{"state":"GA","ga_gtcfc_office":"State House","ga_gtcfc_district":"46","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:chuck-martin', 'Chuck Martin', 'person', 'Georgia House member (Republican, District 49); sponsor of HB 1192 (2023-2024 session).', '{"state":"GA","ga_gtcfc_office":"State House","ga_gtcfc_district":"49","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:shaw-blackmon', 'Shaw Blackmon', 'person', 'Georgia House member (Republican, District 146), chair of House Ways and Means; sponsor of HB 1192 (2023-2024 session).', '{"state":"GA","ga_gtcfc_office":"State House","ga_gtcfc_district":"146","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:john-albers', 'John Albers', 'person', 'Georgia Senate member (Republican, District 56); Senate sponsor of HB 1192 (2023-2024 session).', '{"state":"GA","ga_gtcfc_office":"State Senate","ga_gtcfc_district":"56","ga_gtcfc_party":"Republican"}'),
  ('ga_gtcfc_candidate:chuck-hufstetler', 'Chuck Hufstetler', 'person', 'Georgia Senate member (Republican, District 52); chair of Senate Finance, which favorably reported HB 1192 on March 11, 2024.', '{"state":"GA","ga_gtcfc_office":"State Senate","ga_gtcfc_district":"52","ga_gtcfc_party":"Republican"}'),
  ('agency:georgia-psc', 'Georgia Public Service Commission', 'government_body', 'Georgia''s elected five-member utility regulator. Approved Georgia Power''s large-load rules (docket 44280, January 23, 2025), certified the 2029-2031 All-Source RFP and supplemental resources for data center load (dockets 56298 and 56310, December 19, 2025) and denied reconsideration 3-2 (February 18, 2026).', '{"state":"GA","agency_url":"https://psc.ga.gov","docket_search":"https://psc.ga.gov/search/facts-advanced-search/"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type) then p.name || ' (Georgia)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_177"}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

-- ---------------------------------------------------------------------------
-- 2. Outcomes
-- ---------------------------------------------------------------------------
create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('ga-hb1192-2023-2024',
   'HB 1192 (Georgia, 2023-2024): two-year pause on new data center sales-tax exemption certificates (vetoed)',
   'Would have barred the issuance of new certificates of exemption for high-technology data center equipment (O.C.G.A. 48-8-3(68.1)) from July 1, 2024 to June 30, 2026, raised the new-quality-job wage test, and created a Special Commission on Data Center Energy Planning. Sponsors John Carson, Chuck Martin and Shaw Blackmon; Senate sponsor John Albers. House passed 96-71 (Vote #580, February 27, 2024); Senate passed 32-22 (Vote #659, March 14, 2024). Vetoed by Gov. Brian Kemp on May 7, 2024 (Veto 7): the legislature had extended the exemption through 2031 two years earlier and the July 1, 2024 cutoff would undermine projects already in development. The exemption remains in force.',
   'legislation', '2024-05-07', 'vetoed', 'https://www.legis.ga.gov/legislation/66812',
   '{"state":"GA","bill_number":"HB 1192","session":"2023-2024","sponsors":["John Carson (46th)","Chuck Martin (49th)","Shaw Blackmon (146th)"],"senate_sponsor":"John Albers","committees":{"house":"Ways & Means","senate":"Finance"},"chamber_votes":{"house_vote_580":{"date":"2024-02-27","yea":96,"nay":71,"nv":6,"exc":7},"senate_vote_659":{"date":"2024-03-14","yea":32,"nay":22,"exc":2}},"governor_action":{"action":"vetoed","governor":"Brian Kemp","date":"2024-05-07","veto_number":"Veto 7","source_url":"https://gov.georgia.gov/document/2024-vetoed-legislation/2024-veto-messages/download"},"study_section":"6.3"}'),
  ('ga-psc-44280-large-load-rules-2025',
   'Georgia PSC order approving Georgia Power large-load rules (docket 44280, January 2025)',
   'Order dated January 28, 2025 approving Georgia Power''s December 11, 2024 revisions to its Rules and Regulations for new customers of 100 MW or more: minimum billing requirements and longer contract terms, with Staff''s conditions that the discretion be exercised to protect existing customers from the costs of adding large customers, that terms be shown to Staff before contracting, and that every executed contract be filed within 30 days. "At its January 23, 2025 Administrative Session, the Commission voted unanimously to approve Staff''s recommendation."',
   'regulation', '2025-01-28', 'enacted', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362',
   '{"state":"GA","docket":"44280","agency":"Georgia Public Service Commission","vote_date":"2025-01-23","vote":"5-0","order_date":"2025-01-28","document_id":221165,"document_page":"https://psc.ga.gov/search/facts-document/?documentId=221165","threshold_mw":100,"study_section":"6.3"}'),
  ('ga-psc-56298-56310-certification-2025',
   'Georgia PSC order certifying Georgia Power capacity from the 2029-2031 All-Source RFP and supplemental resources (dockets 56298 and 56310)',
   'Order Adopting Stipulation and Granting Certification, by action of the Commission in Administrative Session on December 19, 2025 (filed December 30, 2025): adopts the December 9, 2025 stipulation between Georgia Power and the Public Interest Advocacy Staff and grants certificates for Bowen Units 7-8, Wansley Units 10-11, McIntosh Unit 12, battery storage at South Hall and Bowen and the RFP power purchase agreements, the capacity Georgia Power sought for forecast large-load (data center) growth. The Commission "unanimously voted in favor of adopting the Stipulation." Georgia Power must backstop large-load revenue so residential rates see at least $8.50 per month of downward pressure in 2029-2031. Southern Company''s Form 8-K of December 19, 2025 puts the certified capacity at 9,885 MW and the company-owned capital at $16.3 billion (press-reported figures, not in the order).',
   'regulation', '2025-12-19', 'enacted', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427',
   '{"state":"GA","docket":"56298, 56310","agency":"Georgia Public Service Commission","vote_date":"2025-12-19","vote":"5-0","order_filed":"2025-12-30","document_id":224953,"document_page":"https://psc.ga.gov/search/facts-document/?documentId=224953","stipulation_document_id":224772,"capacity_mw_press":{"value":9885,"label":"Southern Company Form 8-K, 2025-12-19 (press/SEC figure, not in the order)"},"study_section":"6.3"}'),
  ('ga-psc-56298-56310-reconsideration-denied-2026',
   'Georgia PSC order denying reconsideration of the data center capacity certification (dockets 56298 and 56310, February 2026)',
   'Order Denying GIPL, Southface Institute, Sierra Club and Southern Alliance for Clean Energy''s Joint Petition for Reconsideration, filed February 23, 2026. At the February 18, 2026 Administrative Session Chairman Shaw moved to deny the petitioners access to the trade-secret large-load revenue workpapers; "The Motion passed 3-2, with Commissioners Pridemore, Shaw, and McDonald voting for and Commissioners Hubbard and Johnson voting against," and the Commission adopted Advisory Staff''s recommendation to deny reconsideration on the same 3-2 vote.',
   'regulation', '2026-02-18', 'dismissed', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853',
   '{"state":"GA","docket":"56298, 56310","agency":"Georgia Public Service Commission","vote_date":"2026-02-18","vote":"3-2","votes":{"for_denial":["Jason Shaw","Tricia Pridemore","Lauren McDonald"],"against":["Peter Hubbard","Alicia M. Johnson"]},"order_filed":"2026-02-23","document_id":225550,"companion_order_document_id":225549,"document_page":"https://psc.ga.gov/search/facts-document/?documentId=225550","study_section":"6.3"}'),
  ('ga-psc-election-2025-11-04',
   'Georgia Public Service Commission general election, November 4, 2025: Districts 2 and 3',
   'Statewide special general election for two PSC seats. District 2: Alicia M. Johnson (D) 980,471, Tim Echols (R, incumbent) 582,400. District 3: Peter Hubbard (D) 982,158, Fitz Johnson (R, incumbent) 578,475 (Secretary of State post-audit Contest Results Comparison, updated November 21, 2025; 1,581,077 ballots cast). Both incumbents, who had voted for the January 2025 large-load rules, were removed; the outgoing commission certified the data center capacity on December 19, 2025 before the winners took office in January 2026.',
   'appointment', '2025-11-04', 'enacted', 'https://sos.ga.gov/sites/default/files/2025-12/nov_2025_contest_results_comparison.pdf',
   '{"state":"GA","kind":"election_result","results":{"district_2":{"Alicia M. Johnson (D)":980471,"Tim Echols (R, incumbent)":582400},"district_3":{"Peter Hubbard (D)":982158,"Fitz Johnson (R, incumbent)":578475},"ballots_cast":1581077},"source_note":"Georgia Secretary of State post-audit contest results comparison","study_section":"6.3"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_177', 'data_center_study', true)
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status, official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true)
from dc_outcomes o
where p.metadata->>'bill_slug' = o.slug;

-- ---------------------------------------------------------------------------
-- 3. Relationships from the records: sponsors, the veto, the orders, the
--    recorded votes, and the election result for the two incumbents.
-- ---------------------------------------------------------------------------
create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text, metadata jsonb) on commit drop;
insert into dc_edges values
  ('ga_gtcfc_candidate:john-carson', 'ga-hb1192-2023-2024', 'advocated_for', 'Lead sponsor of HB 1192 (2023-2024 session).', '2024-02-08', 'https://www.legis.ga.gov/legislation/66812', 'government_record', '{}'),
  ('ga_gtcfc_candidate:chuck-martin', 'ga-hb1192-2023-2024', 'advocated_for', 'Sponsor of HB 1192 (2023-2024 session).', '2024-02-08', 'https://www.legis.ga.gov/legislation/66812', 'government_record', '{}'),
  ('ga_gtcfc_candidate:shaw-blackmon', 'ga-hb1192-2023-2024', 'advocated_for', 'Sponsor of HB 1192 (2023-2024 session); chair of House Ways and Means, which reported the bill by substitute on February 21, 2024.', '2024-02-08', 'https://www.legis.ga.gov/legislation/66812', 'government_record', '{}'),
  ('ga_gtcfc_candidate:john-albers', 'ga-hb1192-2023-2024', 'advocated_for', 'Senate sponsor of HB 1192 (2023-2024 session).', '2024-02-29', 'https://www.legis.ga.gov/legislation/66812', 'government_record', '{}'),
  ('ga_gtcfc_candidate:brian-kemp', 'ga-hb1192-2023-2024', 'shaped_policy', 'Vetoed HB 1192 on May 7, 2024 (Veto 7), keeping the data center sales-tax exemption in force through 2031.', '2024-05-07', 'https://gov.georgia.gov/document/2024-vetoed-legislation/2024-veto-messages/download', 'government_record', '{"action":"veto"}'),
  ('agency:georgia-psc', 'ga-psc-44280-large-load-rules-2025', 'issued_rule', 'Order approving Georgia Power''s large-load rules revisions, January 28, 2025 (vote January 23, 2025, unanimous).', '2025-01-28', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'government_record', '{}'),
  ('agency:georgia-psc', 'ga-psc-56298-56310-certification-2025', 'issued_rule', 'Order adopting the stipulation and certifying the 2029-2031 All-Source RFP and supplemental capacity (vote December 19, 2025, unanimous; order filed December 30, 2025).', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'government_record', '{}'),
  ('agency:georgia-psc', 'ga-psc-56298-56310-reconsideration-denied-2026', 'issued_rule', 'Order denying the joint petition for reconsideration (vote February 18, 2026, 3-2; order filed February 23, 2026).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'government_record', '{}'),
  -- January 23, 2025: unanimous (Shaw, Echols, Fitz Johnson, McDonald, Pridemore per the order's letterhead)
  ('ga_gtcfc_candidate:jason-shaw', 'ga-psc-44280-large-load-rules-2025', 'voted_on', 'Voted to approve the large-load rules, January 23, 2025 (unanimous).', '2025-01-23', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:tim-echols', 'ga-psc-44280-large-load-rules-2025', 'voted_on', 'Voted to approve the large-load rules, January 23, 2025 (unanimous).', '2025-01-23', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:fitz-johnson', 'ga-psc-44280-large-load-rules-2025', 'voted_on', 'Voted to approve the large-load rules, January 23, 2025 (unanimous).', '2025-01-23', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:lauren-bubba-mcdonald', 'ga-psc-44280-large-load-rules-2025', 'voted_on', 'Voted to approve the large-load rules, January 23, 2025 (unanimous).', '2025-01-23', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:tricia-pridemore', 'ga-psc-44280-large-load-rules-2025', 'voted_on', 'Voted to approve the large-load rules, January 23, 2025 (unanimous).', '2025-01-23', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/221165/102362', 'vote_record', '{"vote":"yea"}'),
  -- December 19, 2025: unanimous (same five commissioners)
  ('ga_gtcfc_candidate:jason-shaw', 'ga-psc-56298-56310-certification-2025', 'voted_on', 'Voted to adopt the stipulation and certify the capacity, December 19, 2025 (unanimous).', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:tim-echols', 'ga-psc-56298-56310-certification-2025', 'voted_on', 'Voted to adopt the stipulation and certify the capacity, December 19, 2025 (unanimous), six weeks after losing re-election.', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:fitz-johnson', 'ga-psc-56298-56310-certification-2025', 'voted_on', 'Voted to adopt the stipulation and certify the capacity, December 19, 2025 (unanimous), six weeks after losing re-election.', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:lauren-bubba-mcdonald', 'ga-psc-56298-56310-certification-2025', 'voted_on', 'Voted to adopt the stipulation and certify the capacity, December 19, 2025 (unanimous).', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'vote_record', '{"vote":"yea"}'),
  ('ga_gtcfc_candidate:tricia-pridemore', 'ga-psc-56298-56310-certification-2025', 'voted_on', 'Voted to adopt the stipulation and certify the capacity, December 19, 2025 (unanimous).', '2025-12-19', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427', 'vote_record', '{"vote":"yea"}'),
  -- February 18, 2026: 3-2
  ('ga_gtcfc_candidate:jason-shaw', 'ga-psc-56298-56310-reconsideration-denied-2026', 'voted_on', 'Moved to deny, and voted to deny, reconsideration of the certification, February 18, 2026 (3-2).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'vote_record', '{"vote":"yea","motion":"deny reconsideration"}'),
  ('ga_gtcfc_candidate:tricia-pridemore', 'ga-psc-56298-56310-reconsideration-denied-2026', 'voted_on', 'Voted to deny reconsideration of the certification, February 18, 2026 (3-2).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'vote_record', '{"vote":"yea","motion":"deny reconsideration"}'),
  ('ga_gtcfc_candidate:lauren-bubba-mcdonald', 'ga-psc-56298-56310-reconsideration-denied-2026', 'voted_on', 'Voted to deny reconsideration of the certification, February 18, 2026 (3-2).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'vote_record', '{"vote":"yea","motion":"deny reconsideration"}'),
  ('ga_gtcfc_candidate:peter-hubbard', 'ga-psc-56298-56310-reconsideration-denied-2026', 'voted_on', 'Voted against denying reconsideration (for reopening the certification), February 18, 2026 (3-2).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'vote_record', '{"vote":"nay","motion":"deny reconsideration"}'),
  ('ga_gtcfc_candidate:alicia-m-johnson', 'ga-psc-56298-56310-reconsideration-denied-2026', 'voted_on', 'Voted against denying reconsideration (for reopening the certification), February 18, 2026 (3-2).', '2026-02-18', 'https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/225550/106853', 'vote_record', '{"vote":"nay","motion":"deny reconsideration"}'),
  -- November 4, 2025 election
  ('ga_gtcfc_candidate:tim-echols', 'ga-psc-election-2025-11-04', 'is_target_of', 'Incumbent, District 2; defeated 582,400 to 980,471 (Secretary of State post-audit results).', '2025-11-04', 'https://sos.ga.gov/sites/default/files/2025-12/nov_2025_contest_results_comparison.pdf', 'government_record', '{"result":"defeated","votes":582400}'),
  ('ga_gtcfc_candidate:fitz-johnson', 'ga-psc-election-2025-11-04', 'is_target_of', 'Incumbent, District 3; defeated 578,475 to 982,158 (Secretary of State post-audit results).', '2025-11-04', 'https://sos.ga.gov/sites/default/files/2025-12/nov_2025_contest_results_comparison.pdf', 'government_record', '{"result":"defeated","votes":578475}'),
  ('ga_gtcfc_candidate:alicia-m-johnson', 'ga-psc-election-2025-11-04', 'benefited', 'Won District 2 with 980,471 votes (Secretary of State post-audit results).', '2025-11-04', 'https://sos.ga.gov/sites/default/files/2025-12/nov_2025_contest_results_comparison.pdf', 'government_record', '{"result":"elected","votes":980471}'),
  ('ga_gtcfc_candidate:peter-hubbard', 'ga-psc-election-2025-11-04', 'benefited', 'Won District 3 with 982,158 votes (Secretary of State post-audit results).', '2025-11-04', 'https://sos.ga.gov/sites/default/files/2025-12/nov_2025_contest_results_comparison.pdf', 'government_record', '{"result":"elected","votes":982158}');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       d.metadata || '{"source":"migration_177","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
);

commit;
