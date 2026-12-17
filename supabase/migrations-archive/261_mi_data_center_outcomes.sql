-- 261_mi_data_center_outcomes.sql
--
-- Michigan policy outcomes for the data center study (docs/reports/
-- QPQ-Data-Center-Study.md section 6.3; ticket DC-7 Michigan). Every row
-- carries its primary record as official_url; every relationship is a
-- sponsorship, a signature, a recorded vote or an agency decision taken from
-- that record. No inferred edges. Research notes:
-- docs/reports/data-center-study/dc7-il-mi-notes.md.
--
-- Facts checked 2026-10-20 against:
--   legislature.mi.gov bill pages for 2024-SB-0237 and 2023-HB-4906; the
--   Senate Journal of Dec 12, 2024 (No. 106), roll calls 572 (SB 237
--   concurrence, 23-12) and 576 (HB 4906 concurrence, 22-13), read from the
--   journal PDF; the House Journal of Sept 25, 2024 (No. 70), roll call 297
--   (SB 237, 56-41), and of Nov 13, 2024 (No. 77), roll call 331 (HB 4906
--   concurrence, 64-45). SB 237 is PA 181 of 2024 (use tax), signed
--   Dec 30, 2024; HB 4906 is PA 207 of 2024 (sales tax), signed
--   Jan 17, 2025. HB 4907 never passed. MPSC releases for U-21990
--   (Dec 18, 2025), U-21859 (Nov 6, 2025) and U-22058 (Oct 1, 2026);
--   Planet Detroit and the Detroit News for Saline Township.
--
-- Entity keys follow scripts/ingest/mi-mitn-contributions.js
-- (mi_mitn_candidate:<slug>) so money and votes meet on the same rows; rows
-- are created only when the key is absent, and a name already used by an
-- unrelated row gets a "(Michigan)" suffix, as the loader does.
--
-- Applied 2026-10-20 with apply_migration. The live run typed the Saline
-- consent judgment as legislation; migration 262 corrected it to court_ruling,
-- which this file now shows.

begin;

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('mi_mitn_candidate:gretchen-whitmer', 'Gretchen Whitmer', 'person', 'Governor of Michigan (Democrat), 2019-; signed SB 237 (PA 181 of 2024) on Dec 30, 2024 and HB 4906 (PA 207 of 2024) on Jan 17, 2025.', '{"state":"MI","role":"Governor of Michigan (D)","mi_mitn_committees":["0518014"]}'),
  ('mi_mitn_candidate:winnie-brinks', 'Winnie Brinks', 'person', 'Michigan Senate Majority Leader (Democrat, District 29).', '{"state":"MI","role":"Senate Majority Leader (D)"}'),
  ('mi_mitn_candidate:joe-tate', 'Joe Tate', 'person', 'Speaker of the Michigan House 2023-2024 (Democrat, District 9).', '{"state":"MI","role":"Speaker of the House 2023-2024 (D)"}'),
  ('mi_mitn_candidate:matt-hall', 'Matt Hall', 'person', 'Michigan House member (Republican, District 42); Minority Leader 2023-2024, Speaker of the House 2025-.', '{"state":"MI","role":"House Minority Leader 2023-2024, Speaker 2025- (R)"}'),
  ('mi_mitn_candidate:aric-nesbitt', 'Aric Nesbitt', 'person', 'Michigan Senate Minority Leader (Republican, District 20).', '{"state":"MI","role":"Senate Minority Leader (R)"}'),
  ('mi_mitn_candidate:ranjeev-puri', 'Ranjeev Puri', 'person', 'Michigan House member (Democrat, District 24); House Minority Leader 2025-.', '{"state":"MI","role":"House Minority Leader 2025- (D)"}'),
  ('mi_mitn_candidate:kevin-hertel', 'Kevin Hertel', 'person', 'Michigan Senate member (Democrat, District 12); sponsor of SB 237 (PA 181 of 2024), the data center use tax exemption.', '{"state":"MI","role":"Senate District 12 (D); SB 237 sponsor"}'),
  ('mi_mitn_candidate:joey-andrews', 'Joey Andrews', 'person', 'Michigan House member (Democrat, District 38); sponsor of HB 4906 (PA 207 of 2024), the data center sales tax exemption, and of HB 6135 (2026), a large-load rate class.', '{"state":"MI","role":"House District 38 (D); HB 4906 and HB 6135 sponsor"}'),
  ('mi_mitn_candidate:jim-runestad', 'Jim Runestad', 'person', 'Michigan Senate member (Republican); voted against both data center exemption acts and announced a repeal bill on Sept 1, 2026.', '{"state":"MI","role":"Senate (R)"}'),
  ('mi_mitn_candidate:sean-mccann', 'Sean McCann', 'person', 'Michigan Senate member (Democrat); chair of the Senate Energy and Environment Committee.', '{"state":"MI","role":"Senate (D); Energy and Environment chair"}'),
  ('mi_mitn_candidate:helena-scott', 'Helena Scott', 'person', 'Michigan House member (Democrat, District 8); chair of the House Energy, Communications and Technology Committee 2023-2024.', '{"state":"MI","role":"House District 8 (D); Energy chair 2023-2024"}'),
  ('mi_mitn_candidate:pauline-wendzel', 'Pauline Wendzel', 'person', 'Michigan House member (Republican, District 39); chair of the House Energy Committee 2025-2026.', '{"state":"MI","role":"House District 39 (R); Energy chair 2025-2026"}'),
  ('agency:michigan-public-service-commission', 'Michigan Public Service Commission', 'government_body', 'Michigan''s utility regulator. Approved DTE Electric''s contracts for the Saline Township Stargate campus ex parte on Dec 18, 2025 (U-21990), Consumers Energy''s large-load terms on Nov 6, 2025 (U-21859) and DTE''s contracts for Google''s Van Buren Township campus on Oct 1, 2026 (U-22058).', '{"state":"MI","agency_url":"https://www.michigan.gov/mpsc"}'),
  ('agency:saline-township-board', 'Saline Township Board of Trustees', 'government_body', 'Governing board of Saline Township, Washtenaw County, Michigan. Denied the rezoning for the Related Digital / Oracle / OpenAI Stargate campus 4-1 on Sept 10, 2025, then voted 4-1 on Oct 1, 2025 to negotiate the settlement entered as a consent judgment on Oct 15, 2025.', '{"state":"MI","jurisdiction":"Saline Township, Washtenaw County"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (Michigan)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_261","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('mi-pa181-2024-sb237',
   'SB 237 (Michigan, 2024): use tax exemption for enterprise data centers, Public Act 181 of 2024',
   'Exempts equipment for qualified "enterprise" data centers (at least $250 million of investment and 30 jobs at 150% of the county median wage) from Michigan''s 6% use tax through 2050, or 2065 on brownfield and former power-plant sites. Sponsor Sen. Kevin Hertel. Senate passed 24-11 on May 9, 2024 (roll call 142); House passed the H-6 substitute 56-41 on Sept 25, 2024 (roll call 297), with Reps. Hood and Wegela recording protests that ratepayer protections had not been addressed; Senate concurred 23-12 on Dec 12, 2024 (roll call 572). Signed by Gov. Gretchen Whitmer on Dec 30, 2024. Companion to HB 4906 (sales tax, PA 207 of 2024).',
   'legislation', '2024-12-30', 'enacted', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2024-SB-0237',
   '{"state":"MI","bill_number":"SB 237","public_act":"PA 181 of 2024","tax":"use tax (MCL 205.94cc)","roll_calls":{"senate_passage":{"roll":142,"date":"2024-05-09","yeas":24,"nays":11},"house_passage":{"roll":297,"date":"2024-09-25","yeas":56,"nays":41,"journal_url":"https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf"},"senate_concurrence":{"roll":572,"date":"2024-12-12","yeas":23,"nays":12,"excused":3,"journal_url":"https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf"}},"governor_action":{"action":"signed","governor":"Gretchen Whitmer","date":"2024-12-30"},"study_section":"6.3","data_center_study":true,"study_role":"mi_exemption_use_tax"}'),
  ('mi-pa207-2024-hb4906',
   'HB 4906 (Michigan, 2023-24): sales tax exemption for enterprise data centers, Public Act 207 of 2024',
   'Exempts equipment for qualified enterprise data centers from Michigan''s 6% sales tax on the same terms as PA 181 of 2024. Sponsor Rep. Joey Andrews. House passed 79-30 on Nov 8, 2023 (roll call 501); Senate passed the S-10 substitute 22-11 on May 16, 2024 (roll call 207); House concurred as substituted (H-3) 64-45 on Nov 13, 2024 (roll call 331); Senate concurred 22-13 on Dec 12, 2024 (roll call 576). Signed by Gov. Gretchen Whitmer on Jan 17, 2025. HB 4907, introduced with it, never passed.',
   'legislation', '2025-01-17', 'enacted', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2023-HB-4906',
   '{"state":"MI","bill_number":"HB 4906","public_act":"PA 207 of 2024","tax":"sales tax (MCL 205.54ee)","roll_calls":{"house_passage":{"roll":501,"date":"2023-11-08","yeas":79,"nays":30},"senate_passage":{"roll":207,"date":"2024-05-16","yeas":22,"nays":11},"house_concurrence":{"roll":331,"date":"2024-11-13","yeas":64,"nays":45,"journal_url":"https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf"},"senate_concurrence":{"roll":576,"date":"2024-12-12","yeas":22,"nays":13,"excused":3,"journal_url":"https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf"}},"governor_action":{"action":"signed","governor":"Gretchen Whitmer","date":"2025-01-17"},"study_section":"6.3","data_center_study":true,"study_role":"mi_exemption_sales_tax"}'),
  ('mi-saline-rezoning-denied-2025',
   'Saline Township Board denies rezoning for the Stargate data center campus (4-1)',
   'On Sept 10, 2025 the Saline Township Board of Trustees voted 4-1 to deny rezoning 575 acres for the Related Digital campus later announced as Oracle and OpenAI''s Stargate site. On Sept 12, 2025 the landowners and Related Digital affiliate RD Michigan Property Owner I sued in Washtenaw County Circuit Court alleging exclusionary zoning.',
   'legislation', '2025-09-10', 'failed', 'https://planetdetroit.org/2025/09/saline-township-data-center-lawsuit/',
   '{"state":"MI","jurisdiction":"Saline Township, Washtenaw County","vote":{"against_rezoning":4,"for":1},"acres":575,"lawsuit":{"filed":"2025-09-12","court":"Washtenaw County Circuit Court","plaintiffs":"RD Michigan Property Owner I and landowners","case_number":"UNVERIFIED"},"study_section":"6.3","data_center_study":true,"study_role":"mi_saline_denial"}'),
  ('mi-saline-consent-judgment-2025',
   'Saline Township settles the exclusionary-zoning suit; consent judgment lets the Stargate campus proceed',
   'After voting 4-1 on Oct 1, 2025 to negotiate, Saline Township entered a consent judgment filed Oct 15, 2025 in Washtenaw County Circuit Court allowing the Related Digital / Oracle / OpenAI campus, with $4 million for a farmland trust, $2 million for a community fund, $8 million for fire services, no evaporative cooling and no expansion. A resident''s motion to intervene was denied Feb 20, 2026. Gov. Whitmer attended the June 1, 2026 groundbreaking.',
   'court_ruling', '2025-10-15', 'enacted', 'https://planetdetroit.org/2025/10/saline-data-center-settlement/',
   '{"state":"MI","jurisdiction":"Saline Township, Washtenaw County","settlement_terms":{"farmland_trust":4000000,"community_fund":2000000,"fire_services":8000000,"evaporative_cooling":"barred","expansion":"barred"},"intervention_denied":{"date":"2026-02-20","source_url":"https://www.detroitnews.com/story/news/local/michigan/2026/02/20/judge-denies-request-to-slow-construction-of-oracle-openai-chatgpt-data-center-saline-michigan/88759349007/"},"study_section":"6.3","data_center_study":true,"study_role":"mi_saline_settlement"}'),
  ('mi-mpsc-u21990-2025',
   'MPSC U-21990: ex parte approval of DTE Electric''s contracts for the Saline Township Stargate campus (1,383 MW)',
   'On Dec 18, 2025 the Michigan Public Service Commission gave conditional ex parte approval to DTE Electric''s supply and storage agreements with Green Chile Ventures LLC, an Oracle subsidiary, for 1,383 MW at the Saline Township campus, and denied requests for a contested case. Terms: a 19-year minimum and an 80% minimum bill; DTE bears costs it cannot recover from the customer; the data center is curtailed first in an emergency; DTE to file a large-load tariff within 90 days. DTE filed Oct 31, 2025, the day after the Stargate announcement. The Attorney General''s rehearing petition was denied Mar 27, 2026; an appeal to the Court of Appeals was pending as of October 2026.',
   'regulation', '2025-12-18', 'enacted', 'https://www.michigan.gov/mpsc/commission/news-releases/2025/12/18/mpsc-approves-dte-electric-energy-contracts-for-data-center',
   '{"state":"MI","agency":"Michigan Public Service Commission","case":"U-21990","customer":"Green Chile Ventures LLC (Oracle)","mw":1383,"procedure":"ex parte; contested case denied","filed":"2025-10-31","rehearing_denied":{"date":"2026-03-27","source_url":"https://www.michigan.gov/ag/news/press-releases/2026/03/27/ag-efforts-to-review-dte-data-center-contracts-rejected-again-at-mpsc"},"appeal":"Court of Appeals, filed 2026-04-16, pending","study_section":"6.3","data_center_study":true,"study_role":"mi_mpsc_stargate"}'),
  ('mi-mpsc-u21859-2025',
   'MPSC U-21859: Consumers Energy large-load terms for data centers (100 MW, 15-year minimum, 80% minimum bill)',
   'On Nov 6, 2025 the Michigan Public Service Commission approved terms of service between Consumers Energy and data centers of 100 MW or more: a 15-year minimum term and a minimum bill of 80% of contracted capacity.',
   'regulation', '2025-11-06', 'enacted', 'https://www.michigan.gov/mpsc/commission/news-releases/2025/11/06/mpsc-approves-terms-of-service-between-consumers-energy-and-data-centers',
   '{"state":"MI","agency":"Michigan Public Service Commission","case":"U-21859","utility":"Consumers Energy","threshold_mw":100,"minimum_term_years":15,"minimum_bill_pct":80,"study_section":"6.3","data_center_study":true,"study_role":"mi_mpsc_consumers_large_load"}'),
  ('mi-mpsc-u22058-2026',
   'MPSC U-22058: DTE Electric''s contracts for Google''s Van Buren Township data center, approved after a contested case',
   'On Oct 1, 2026, after a fully contested case, the Michigan Public Service Commission approved DTE Electric''s contracts for Google''s Van Buren Township campus, with up to 1,600 MW of renewable generation and 480 MW of storage paid for by Google.',
   'regulation', '2026-10-01', 'enacted', 'https://www.michigan.gov/mpsc/commission/news-releases/2026/10/01/mpsc-approves-dte-electric-google-data-center-and-contracts-protects-customers-from-project-cost',
   '{"state":"MI","agency":"Michigan Public Service Commission","case":"U-22058","customer":"Google","procedure":"contested case","renewables_mw":1600,"storage_mw":480,"study_section":"6.3","data_center_study":true,"study_role":"mi_mpsc_google"}'),
  ('mi-repeal-bills-2025',
   'HB 5396-5398 (Michigan, 2025): bills to repeal the data center sales and use tax exemptions',
   'Introduced Dec 17, 2025 by Reps. Wegela (HB 5396, sales tax), DeSana (HB 5397, use tax) and Byrnes (HB 5398, property tax conforming change); referred to the House Economic Competitiveness Committee; no committee vote as of October 2026. Sen. Jim Runestad announced a Senate repeal bill on Sept 1, 2026.',
   'legislation', '2025-12-17', 'introduced', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2025-HB-5396',
   '{"state":"MI","bills":["HB 5396","HB 5397","HB 5398"],"committee":"House Economic Competitiveness","runestad_announcement":{"date":"2026-09-01","source_url":"https://www.misenategop.com/runestad-seeks-to-repeal-data-center-sales-and-use-tax-exemptions/","bill_number":"UNVERIFIED"},"press":"https://bridgemi.com/michigan-environment-watch/michigan-lawmakers-unveil-plan-to-repeal-data-center-tax-breaks/","study_section":"6.3","data_center_study":true,"study_role":"mi_repeal_bills"}'),
  ('mi-large-load-bills-2026',
   'SB 1047 and HB 6135 (Michigan, 2026): bills to create a large-load rate class for data centers',
   'SB 1047 (Sen. McMorrow; co-sponsors include Sens. McCann and Hertel), introduced June 18, 2026 and referred to Senate Energy and Environment; HB 6135 (Rep. Joey Andrews), introduced June 25, 2026, tie-barred to HB 6137-6142 and referred to House Government Operations. Earlier Senate bills SB 761-763 (Dec 18, 2025) would cap data center water use, require MPSC energy and water reports and bar infrastructure costs from residential rates. None had a committee vote as of October 2026.',
   'legislation', '2026-06-18', 'introduced', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2026-SB-1047',
   '{"state":"MI","bills":["SB 1047","HB 6135","SB 761","SB 762","SB 763","SB 1046"],"study_section":"6.3","data_center_study":true,"study_role":"mi_large_load_bills"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_261')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  ('mi_mitn_candidate:kevin-hertel', 'mi-pa181-2024-sb237', 'advocated_for', 'Sponsor of SB 237 (2024).', '2024-05-09', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2024-SB-0237', 'government_record'),
  ('mi_mitn_candidate:joey-andrews', 'mi-pa207-2024-hb4906', 'advocated_for', 'Sponsor of HB 4906 (2023-24).', '2023-11-08', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2023-HB-4906', 'government_record'),
  ('mi_mitn_candidate:joey-andrews', 'mi-large-load-bills-2026', 'advocated_for', 'Sponsor of HB 6135 (2026), a large-load rate class.', '2026-06-25', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2026-SB-1047', 'government_record'),
  ('mi_mitn_candidate:sean-mccann', 'mi-large-load-bills-2026', 'advocated_for', 'Co-sponsor of SB 1047 (2026).', '2026-06-18', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2026-SB-1047', 'government_record'),
  ('mi_mitn_candidate:kevin-hertel', 'mi-large-load-bills-2026', 'advocated_for', 'Co-sponsor of SB 1047 (2026).', '2026-06-18', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2026-SB-1047', 'government_record'),
  ('mi_mitn_candidate:jim-runestad', 'mi-repeal-bills-2025', 'advocated_for', 'Announced a Senate bill to repeal the data center sales and use tax exemptions (Sept 1, 2026).', '2026-09-01', 'https://www.misenategop.com/runestad-seeks-to-repeal-data-center-sales-and-use-tax-exemptions/', 'government_record'),
  ('mi_mitn_candidate:gretchen-whitmer', 'mi-pa181-2024-sb237', 'shaped_policy', 'Signed SB 237 into law on Dec 30, 2024 (PA 181 of 2024).', '2024-12-30', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2024-SB-0237', 'government_record'),
  ('mi_mitn_candidate:gretchen-whitmer', 'mi-pa207-2024-hb4906', 'shaped_policy', 'Signed HB 4906 into law on Jan 17, 2025 (PA 207 of 2024).', '2025-01-17', 'https://www.legislature.mi.gov/Bills/Bill?ObjectName=2023-HB-4906', 'government_record'),
  ('agency:michigan-public-service-commission', 'mi-mpsc-u21990-2025', 'issued_rule', 'Approved DTE Electric''s contracts with Green Chile Ventures (Oracle) ex parte, Dec 18, 2025.', '2025-12-18', 'https://www.michigan.gov/mpsc/commission/news-releases/2025/12/18/mpsc-approves-dte-electric-energy-contracts-for-data-center', 'government_record'),
  ('agency:michigan-public-service-commission', 'mi-mpsc-u21859-2025', 'issued_rule', 'Approved Consumers Energy''s large-load terms, Nov 6, 2025.', '2025-11-06', 'https://www.michigan.gov/mpsc/commission/news-releases/2025/11/06/mpsc-approves-terms-of-service-between-consumers-energy-and-data-centers', 'government_record'),
  ('agency:michigan-public-service-commission', 'mi-mpsc-u22058-2026', 'issued_rule', 'Approved DTE Electric''s contracts for Google''s Van Buren Township campus after a contested case, Oct 1, 2026.', '2026-10-01', 'https://www.michigan.gov/mpsc/commission/news-releases/2026/10/01/mpsc-approves-dte-electric-google-data-center-and-contracts-protects-customers-from-project-cost', 'government_record'),
  ('agency:saline-township-board', 'mi-saline-rezoning-denied-2025', 'shaped_policy', 'Voted 4-1 to deny the rezoning, Sept 10, 2025.', '2025-09-10', 'https://planetdetroit.org/2025/09/saline-township-data-center-lawsuit/', 'news_report'),
  ('agency:saline-township-board', 'mi-saline-consent-judgment-2025', 'shaped_policy', 'Voted 4-1 on Oct 1, 2025 to negotiate the settlement entered as a consent judgment on Oct 15, 2025.', '2025-10-15', 'https://planetdetroit.org/2025/10/saline-data-center-settlement/', 'news_report');

-- Recorded votes of the politician set on the final passage of each act.
create temp table dc_votes (entity_key text, slug text, chamber text, roll int, vote_date date, position text, motion text, source_url text) on commit drop;
insert into dc_votes values
  ('mi_mitn_candidate:winnie-brinks', 'mi-pa181-2024-sb237', 'senate', 572, '2024-12-12', 'yea', 'Concur in House substitute H-6', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:kevin-hertel', 'mi-pa181-2024-sb237', 'senate', 572, '2024-12-12', 'yea', 'Concur in House substitute H-6', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:sean-mccann', 'mi-pa181-2024-sb237', 'senate', 572, '2024-12-12', 'yea', 'Concur in House substitute H-6', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:aric-nesbitt', 'mi-pa181-2024-sb237', 'senate', 572, '2024-12-12', 'nay', 'Concur in House substitute H-6', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:jim-runestad', 'mi-pa181-2024-sb237', 'senate', 572, '2024-12-12', 'nay', 'Concur in House substitute H-6', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:winnie-brinks', 'mi-pa207-2024-hb4906', 'senate', 576, '2024-12-12', 'yea', 'Concur in House substitute H-3 to Senate substitute S-10', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:kevin-hertel', 'mi-pa207-2024-hb4906', 'senate', 576, '2024-12-12', 'yea', 'Concur in House substitute H-3 to Senate substitute S-10', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:sean-mccann', 'mi-pa207-2024-hb4906', 'senate', 576, '2024-12-12', 'yea', 'Concur in House substitute H-3 to Senate substitute S-10', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:aric-nesbitt', 'mi-pa207-2024-hb4906', 'senate', 576, '2024-12-12', 'nay', 'Concur in House substitute H-3 to Senate substitute S-10', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:jim-runestad', 'mi-pa207-2024-hb4906', 'senate', 576, '2024-12-12', 'nay', 'Concur in House substitute H-3 to Senate substitute S-10', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/Senate/pdf/2024-SJ-12-12-106.pdf'),
  ('mi_mitn_candidate:joe-tate', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'yea', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:ranjeev-puri', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'yea', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:joey-andrews', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'yea', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:helena-scott', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'yea', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:pauline-wendzel', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'yea', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:matt-hall', 'mi-pa181-2024-sb237', 'house', 297, '2024-09-25', 'nay', 'Passage (substitute H-6)', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-09-25-070.pdf'),
  ('mi_mitn_candidate:joe-tate', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'yea', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf'),
  ('mi_mitn_candidate:ranjeev-puri', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'yea', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf'),
  ('mi_mitn_candidate:joey-andrews', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'yea', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf'),
  ('mi_mitn_candidate:helena-scott', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'yea', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf'),
  ('mi_mitn_candidate:pauline-wendzel', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'yea', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf'),
  ('mi_mitn_candidate:matt-hall', 'mi-pa207-2024-hb4906', 'house', 331, '2024-11-13', 'nay', 'Concur in Senate substitute S-10 as substituted H-3', 'https://www.legislature.mi.gov/documents/2023-2024/Journal/House/pdf/2024-HJ-11-13-077.pdf');

insert into dc_edges
select entity_key, slug, 'voted_on',
       initcap(position) || ' on ' || motion || ' (' || chamber || ' roll call ' || roll || ', ' || to_char(vote_date, 'Mon FMDD, YYYY') || ').',
       vote_date, source_url, 'vote_record'
from dc_votes;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_261","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key or e.external_ids->'internal_key_aliases' ? d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
    and coalesce(r.description, '') = coalesce(d.description, '')
);

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select e.id, p.id, v.chamber, 102, null, v.roll, v.position, v.vote_date, v.source_url,
       jsonb_build_object('state', 'MI', 'bill', p.metadata->>'bill_number', 'motion', v.motion, 'legislature', '102nd Legislature (2023-2024)', 'source', 'migration_261', 'data_center_study', true)
from dc_votes v
join entities e on e.external_ids->>'internal_key' = v.entity_key or e.external_ids->'internal_key_aliases' ? v.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = v.slug
where not exists (select 1 from votes x where x.member_entity_id = e.id and x.outcome_id = p.id and x.roll_number = v.roll and x.chamber = v.chamber);

commit;
