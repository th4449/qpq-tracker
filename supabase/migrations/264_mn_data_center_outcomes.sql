-- 264_mn_data_center_outcomes.sql
--
-- Minnesota policy outcomes for the data center study (QPQ-Data-Center-Study.md
-- section 6.3; research notes docs/reports/data-center-study/dc7-mn-notes.md).
-- Outcomes keyed by metadata.bill_slug; politicians keyed
-- mn_cfb_candidate:<slug>, the key scripts/ingest/mn-cfb-contributions.js uses.
--
-- Checked against the primary records on 2026-10-21: the House roll calls for
-- HF 16 (85-43) and HF 9 (93-39) on house.mn.gov, and the Senate Journal of
-- Jun 9, 2025 (HF 16 urgency 46-19, passage 40-26; HF 9 urgency 46-20,
-- passage 34-33) and of Apr 25, 2025 (amendment A41 to S.F. 3045, 32-32).
-- Minnesota roll calls carry no number: House votes use the House Journal page
-- (38 for HF 16, 42 for HF 9) as roll_number and Senate votes use 0, each with
-- a note in metadata. The PUC's Xcel order is read from a copy filed in a
-- Washington UTC docket (the Minnesota eDockets site returned 403) and the
-- PUC's own release.
--
-- Correction carried here: the electricity sales-tax exemption was repealed
-- by HF 9 (Chapter 13, Art. 3, Sec. 4), not by HF 16 (Chapter 12).

begin;

create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('mn_cfb_candidate:tim-walz', 'Tim Walz', 'person', 'Governor of Minnesota (DFL), 2019-; signed HF 16 (Chapter 12) and HF 9 (Chapter 13) of the 2025 First Special Session on Jun 14, 2025.', '{"state":"MN","role":"Governor of Minnesota (DFL)","mn_cfb_committees":["18135"]}'),
  ('mn_cfb_candidate:lisa-demuth', 'Lisa Demuth', 'person', 'Speaker of the Minnesota House (Republican, HD-13A), 2025-; 2026 Republican candidate for governor.', '{"state":"MN","role":"House Speaker (R)","mn_cfb_committees":["18334","19287"]}'),
  ('mn_cfb_candidate:melissa-hortman', 'Melissa Hortman', 'person', 'Speaker Emerita and House DFL leader (HD-34B); killed Jun 14, 2025.', '{"state":"MN","role":"House DFL leader (DFL)","mn_cfb_committees":["15677"]}'),
  ('mn_cfb_candidate:zack-stephenson', 'Zack Stephenson', 'person', 'Minnesota House DFL leader from Sept 2025 (HD-35A).', '{"state":"MN","role":"House DFL leader (DFL)","mn_cfb_committees":["18129"]}'),
  ('mn_cfb_candidate:erin-murphy', 'Erin Murphy', 'person', 'Minnesota Senate Majority Leader (DFL, SD-64); moved urgency on HF 16.', '{"state":"MN","role":"Senate Majority Leader (DFL)","mn_cfb_committees":["18443"]}'),
  ('mn_cfb_candidate:mark-johnson', 'Mark Johnson', 'person', 'Minnesota Senate Minority Leader (Republican, SD-1).', '{"state":"MN","role":"Senate Minority Leader (R)","mn_cfb_committees":["18011"]}'),
  ('mn_cfb_candidate:greg-davids', 'Greg Davids', 'person', 'Minnesota House member (Republican, HD-26B); House Taxes co-chair; chief author of HF 16 and HF 9 (2025).', '{"state":"MN","role":"HD-26B (R); HF 16 chief author","mn_cfb_committees":["12604"]}'),
  ('mn_cfb_candidate:john-huot', 'John Huot', 'person', 'Minnesota House member (DFL, HD-56B); HF 16 co-author.', '{"state":"MN","role":"HD-56B (DFL)","mn_cfb_committees":["17962"]}'),
  ('mn_cfb_candidate:ann-rest', 'Ann Rest', 'person', 'Minnesota Senate member (DFL, SD-43); Senate Taxes chair; Senate author of HF 16 and HF 9 (2025).', '{"state":"MN","role":"SD-43 (DFL); Senate Taxes chair","mn_cfb_committees":["15163"]}'),
  ('mn_cfb_candidate:aisha-gomez', 'Aisha Gomez', 'person', 'Minnesota House member (DFL, HD-62A); House Taxes co-chair; HF 9 co-author.', '{"state":"MN","role":"HD-62A (DFL)","mn_cfb_committees":["18210"]}'),
  ('mn_cfb_candidate:chris-swedzinski', 'Chris Swedzinski', 'person', 'Minnesota House member (Republican, HD-15A); House Energy Finance and Policy co-chair.', '{"state":"MN","role":"HD-15A (R)","mn_cfb_committees":["17075"]}'),
  ('mn_cfb_candidate:patty-acomb', 'Patty Acomb', 'person', 'Minnesota House member (DFL, HD-45B); House Energy Finance and Policy co-chair.', '{"state":"MN","role":"HD-45B (DFL)","mn_cfb_committees":["18272"]}'),
  ('mn_cfb_candidate:nick-frentz', 'Nick Frentz', 'person', 'Minnesota Senate member (DFL, SD-18); chair of Senate Energy, Utilities, Environment, and Climate.', '{"state":"MN","role":"SD-18 (DFL)","mn_cfb_committees":["17919"]}'),
  ('mn_cfb_candidate:andrew-mathews', 'Andrew Mathews', 'person', 'Minnesota Senate member (Republican, SD-27); ranking member of Senate Energy.', '{"state":"MN","role":"SD-27 (R)","mn_cfb_committees":["17876"]}'),
  ('mn_cfb_candidate:erin-maye-quade', 'Erin Maye Quade', 'person', 'Minnesota Senate member (DFL, SD-56); moved the Apr 25, 2025 data center NDA amendment; 2026 repeal bill SF 5231.', '{"state":"MN","role":"SD-56 (DFL)","mn_cfb_committees":["18724"]}'),
  ('mn_cfb_candidate:grant-hauschild', 'Grant Hauschild', 'person', 'Minnesota Senate member (DFL, SD-3); Senate Taxes vice chair; 2026 NDA bill SF 4548.', '{"state":"MN","role":"SD-3 (DFL)","mn_cfb_committees":["18873"]}'),
  ('mn_cfb_candidate:jen-mcewen', 'Jen McEwen', 'person', 'Minnesota Senate member (DFL, SD-8); 2026 moratorium bill SF 4298.', '{"state":"MN","role":"SD-8 (DFL)","mn_cfb_committees":["18581"]}'),
  ('mn_cfb_candidate:leigh-finke', 'Leigh Finke', 'person', 'Minnesota House member (DFL, HD-66A); 2026 moratorium bill HF 4888.', '{"state":"MN","role":"HD-66A (DFL)","mn_cfb_committees":["18807"]}'),
  ('mn_cfb_candidate:samantha-sencer-mura', 'Samantha Sencer-Mura', 'person', 'Minnesota House member (DFL, HD-63A); 2026 repeal bill HF 5125.', '{"state":"MN","role":"HD-63A (DFL)","mn_cfb_committees":["18768"]}'),
  ('agency:minnesota-public-utilities-commission', 'Minnesota Public Utilities Commission', 'government_body', 'Minnesota''s utility regulator; five appointed commissioners (Chair Katie Sieben, Joseph Sullivan, Hwikwon Ham, Audrey Partridge, John Tuma in 2026). Must define a very large customer class for each public utility by Dec 15, 2026 (Minn. Stat. 216B.1622).', '{"state":"MN","agency_url":"https://mn.gov/puc"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (Minnesota)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_264","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key
                  or e.external_ids->'internal_key_aliases' ? p.internal_key);

create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('mn-hf16-2025-ch12-data-centers',
   'HF 16 (Minnesota, 2025 1st Special Session): data centers, Chapter 12',
   'Adds the "qualified large-scale data center" ($250M within 60 months) to the sales tax exemption on equipment, now running 35 years from the first qualifying purchase for centers certified before Jul 1, 2042; requires prevailing wage and a green-building certification (or repayment); an annual fee of $2M-$5M by peak demand from 100 MW, which also exempts fee payers from utility conservation charges; requires the PUC to define a very large customer class for each public utility by Dec 15, 2026, with all costs assigned to it (new Minn. Stat. 216B.1622); a clean energy and capacity tariff; and water permit terms under which closed-loop cooling must be "reasonably considered". Authors Davids and Huot; Senate author Rest. House 85-43 on Jun 9, 2025; Senate urgency 46-19 and passage 40-26 the same day; signed by Gov. Walz Jun 14, 2025. It did not repeal the electricity exemption; HF 9 did.',
   'legislation', '2025-06-14', 'enacted', 'https://www.revisor.mn.gov/laws/2025/1/Session+Law/Chapter/12/',
   '{"state":"MN","bill_number":"HF 16","chapter":"Laws 2025, 1st Special Session, Chapter 12","legislature":94,"chamber_votes":{"house_passage":{"date":"2025-06-09","yeas":85,"nays":43,"journal_page":38,"url":"https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304"},"senate_urgency":{"date":"2025-06-09","yeas":46,"nays":19},"senate_passage":{"date":"2025-06-09","yeas":40,"nays":26,"url":"https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf"}},"governor_action":{"action":"signed","governor":"Tim Walz","date":"2025-06-14"},"bill_status":"https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025","house_research_summary":"https://www.house.mn.gov/hrd/as/94/2025-1/as012.pdf","study_section":"6.3","data_center_study":true,"study_role":"mn_hf16"}'),
  ('mn-hf9-2025-ch13-electricity-exemption-repeal',
   'HF 9 (Minnesota, 2025 1st Special Session): omnibus tax bill, repeal of the data center electricity exemption, Chapter 13',
   'Article 3, Section 4 strikes the sales tax exemption for electricity used by qualified and refurbished data centers, effective for sales after Jun 30, 2025 (the Minnesota Reformer put the revenue at about $140M over four years). Authors Davids and Gomez; Senate author Rest. House 93-39 on Jun 9, 2025; Senate urgency 46-20 and passage 34-33 the same day; signed Jun 14, 2025.',
   'legislation', '2025-06-14', 'enacted', 'https://www.revisor.mn.gov/laws/2025/1/Session+Law/Chapter/13/',
   '{"state":"MN","bill_number":"HF 9","chapter":"Laws 2025, 1st Special Session, Chapter 13, Art. 3, Sec. 4","legislature":94,"chamber_votes":{"house_passage":{"date":"2025-06-09","yeas":93,"nays":39,"journal_page":42,"url":"https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304"},"senate_urgency":{"date":"2025-06-09","yeas":46,"nays":20},"senate_passage":{"date":"2025-06-09","yeas":34,"nays":33,"url":"https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf"}},"governor_action":{"action":"signed","governor":"Tim Walz","date":"2025-06-14"},"revenue_estimate":"https://minnesotareformer.com/2025/06/11/minnesota-lawmakers-extend-tax-breaks-for-big-tech-data-centers/","study_section":"6.3","data_center_study":true,"study_role":"mn_electricity_exemption_repeal"}'),
  ('mn-sf3045-a41-data-center-nda-amendment-2025',
   'Amendment A41 to S.F. 3045 (Minnesota Senate, 2025): ban on local data center nondisclosure agreements (failed 32-32)',
   'Sen. Erin Maye Quade moved to add a new section 471.372 barring counties, cities and towns from signing nondisclosure agreements that keep officials from disclosing a potential data center development, voiding such terms and requiring existing ones to be posted. Failed on a 32-32 tie on Apr 25, 2025. Murphy, Maye Quade and McEwen voted yes; Johnson, Rest, Frentz, Hauschild and Mathews no.',
   'legislation', '2025-04-25', 'failed', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf',
   '{"state":"MN","bill_number":"S.F. 3045 amendment A41","legislature":94,"chamber_votes":{"senate_amendment":{"date":"2025-04-25","yeas":32,"nays":32,"journal_pages":"4038-4040"}},"correction":"NCSL called it Amendment 41 to SF 4035; the Senate Journal shows S.F. 3045","study_section":"6.3","data_center_study":true,"study_role":"mn_nda_amendment"}'),
  ('mn-puc-e002-m25-289-xcel-very-large-customer',
   'Minnesota PUC, Docket E-002/M-25-289: Xcel Energy very large customer class (order of Jun 12, 2026)',
   'Order Approving Tariffs, Creating the Very Large Customer Class, and Establishing Other Requirements, decided May 15, 2026 and issued Jun 12, 2026: a standalone class for new loads of 100 MW or more (and 20-100 MW "system intensive" loads), all attributable costs assigned to it, 15-year default service agreements, a 24-month exit notice, a minimum bill and exit fee at 80% of contracted capacity, transmission and distribution upgrades paid by the customer, and a voluntary clean energy tariff to be filed by Dec 1, 2026. Commenters included Google, Tract, CloudHQ, the Data Center Coalition, the Attorney General and the Citizens Utility Board.',
   'regulation', '2026-06-12', 'enacted', 'https://content.govdelivery.com/accounts/MNPUBUC/bulletins/417d139',
   '{"state":"MN","agency":"Minnesota Public Utilities Commission","docket":"E-002/M-25-289","decided":"2026-05-15","order_copy":"https://apiproxy.utc.wa.gov/cases/GetDocument?docID=499&year=2026&docketNumber=260008","commissioners_in_caption":["Katie J. Sieben","Joseph K. Sullivan","Hwikwon Ham","Audrey C. Partridge","John A. Tuma"],"per_commissioner_votes":"UNVERIFIED","origin":"Xcel IRP order E-002/RP-24-67 (Apr 21, 2025)","study_section":"6.3","data_center_study":true,"study_role":"mn_xcel_vlc_tariff"}'),
  ('mn-puc-e002-m26-170-google-pine-island-esa',
   'Minnesota PUC, Docket E-002/M-26-170: Xcel service agreement with Google (Echo Zone LLC) for the Pine Island data center (pending)',
   'Xcel petitioned Apr 14, 2026 for an electric service agreement with Echo Zone, LLC, a Google subsidiary. The Attorney General''s Residential Utilities Division said on Oct 1, 2026 that Xcel had not shown Google would pay all attributable costs, putting the agreement nearer $1 billion in net costs to other customers against Xcel''s claim of more than $1.1 billion in net benefits. No Commission decision as of Oct 21, 2026. A Goodhue County judge halted construction in May 2026 pending an environmental-review suit.',
   'regulation', '2026-04-14', 'pending', 'https://www.ag.state.mn.us/Office/Communications/2026/10/01_XCEL-Energy.asp',
   '{"state":"MN","agency":"Minnesota Public Utilities Commission","docket":"E-002/M-26-170","counterparty":"Echo Zone, LLC (Google)","oag_comments":"https://cdn.forumcomm.com/6c/c9/908a04f4492bafb67ab205f0d34b/17-20269-236874-02-public.pdf","construction_halt":"https://www.mprnews.org/story/2026/05/26/pine-island-hyperscale-data-center-construction-halted-by-judge","study_section":"6.3","data_center_study":true,"study_role":"mn_google_pine_island"}'),
  ('mn-puc-cn24-435-amazon-becker-generators',
   'Minnesota PUC, Docket PT7151/CN-24-435: certificate of need required for Amazon''s Becker data center backup generators',
   'On Feb 28, 2025 the Commission voted 4-0 that Amazon Data Services needs a certificate of need for about 250 emergency diesel generators at its proposed data center in Becker. Which commissioners voted is UNVERIFIED.',
   'regulation', '2025-02-28', 'enacted', 'https://www.publicpower.org/periodical/article/minnesota-regulators-rule-certificate-need-required-backup-generators-data-center',
   '{"state":"MN","agency":"Minnesota Public Utilities Commission","docket":"PT7151/CN-24-435","vote":"4-0","applicant":"Amazon Data Services","press":"https://www.eenews.net/articles/amazon-needs-permit-for-minnesota-data-center-backup-power/","study_section":"6.3","data_center_study":true,"study_role":"mn_amazon_becker"}'),
  ('mn-2026-data-center-bills',
   'Minnesota 2026 session: data center moratorium, repeal, water and NDA bills (none enacted)',
   'Moratorium (HF 4888 Finke / SF 4298 McEwen), repeal of the exemption (HF 5125 Sencer-Mura / SF 5231 Maye Quade), water permits and environmental review (HF 3793, SF 3852, HF 2928, SF 3968, SF 4816) and local NDA bans (SF 4548, SF 4379, HF 4077, HF 4814, SF 5062, HF 4915) all stalled; MPR reported on Jun 12, 2026 that lawmakers adjourned without passing new restrictions.',
   'legislation', '2026-06-12', 'failed', 'https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry',
   '{"state":"MN","bills":["HF 4888","SF 4298","HF 5125","SF 5231","HF 3793","SF 3852","HF 2928","SF 3968","SF 4816","SF 4548","SF 4379","HF 4077","HF 4814","SF 5062","HF 4915"],"legislature":94,"date_source":"MPR report date","study_section":"6.3","data_center_study":true,"study_role":"mn_2026_bills"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_264')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into dc_edges values
  ('mn_cfb_candidate:greg-davids', 'mn-hf16-2025-ch12-data-centers', 'advocated_for', 'Chief author of HF 16.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:john-huot', 'mn-hf16-2025-ch12-data-centers', 'advocated_for', 'Co-author of HF 16.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:ann-rest', 'mn-hf16-2025-ch12-data-centers', 'advocated_for', 'Senate author of HF 16.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:greg-davids', 'mn-hf9-2025-ch13-electricity-exemption-repeal', 'advocated_for', 'Chief author of HF 9.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF9&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:aisha-gomez', 'mn-hf9-2025-ch13-electricity-exemption-repeal', 'advocated_for', 'Co-author of HF 9.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF9&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:ann-rest', 'mn-hf9-2025-ch13-electricity-exemption-repeal', 'advocated_for', 'Senate author of HF 9.', '2025-06-09', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF9&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:erin-maye-quade', 'mn-sf3045-a41-data-center-nda-amendment-2025', 'advocated_for', 'Moved amendment A41 to S.F. 3045 (data center NDA ban), Apr 25, 2025.', '2025-04-25', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf', 'government_record'),
  ('mn_cfb_candidate:leigh-finke', 'mn-2026-data-center-bills', 'advocated_for', 'Chief author of HF 4888 (data center moratorium), 2026.', '2026-04-09', 'https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry', 'government_record'),
  ('mn_cfb_candidate:jen-mcewen', 'mn-2026-data-center-bills', 'advocated_for', 'Chief author of SF 4298 (data center moratorium), 2026.', '2026-03-09', 'https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry', 'government_record'),
  ('mn_cfb_candidate:samantha-sencer-mura', 'mn-2026-data-center-bills', 'advocated_for', 'Chief author of HF 5125 (repeal of the data center exemption), 2026.', '2026-05-07', 'https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry', 'government_record'),
  ('mn_cfb_candidate:erin-maye-quade', 'mn-2026-data-center-bills', 'advocated_for', 'Chief author of SF 5231 (repeal of the data center exemption), 2026.', '2026-04-27', 'https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry', 'government_record'),
  ('mn_cfb_candidate:tim-walz', 'mn-hf16-2025-ch12-data-centers', 'shaped_policy', 'Signed HF 16 into law on Jun 14, 2025 (Chapter 12).', '2025-06-14', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025', 'government_record'),
  ('mn_cfb_candidate:tim-walz', 'mn-hf9-2025-ch13-electricity-exemption-repeal', 'shaped_policy', 'Signed HF 9 into law on Jun 14, 2025 (Chapter 13).', '2025-06-14', 'https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF9&ssn=1&y=2025', 'government_record'),
  ('agency:minnesota-public-utilities-commission', 'mn-puc-e002-m25-289-xcel-very-large-customer', 'issued_rule', 'Issued the order creating Xcel''s very large customer class, Jun 12, 2026 (decided May 15, 2026).', '2026-06-12', 'https://content.govdelivery.com/accounts/MNPUBUC/bulletins/417d139', 'government_record'),
  ('agency:minnesota-public-utilities-commission', 'mn-puc-cn24-435-amazon-becker-generators', 'issued_rule', 'Voted 4-0 on Feb 28, 2025 that Amazon''s Becker backup generators need a certificate of need.', '2025-02-28', 'https://www.publicpower.org/periodical/article/minnesota-regulators-rule-certificate-need-required-backup-generators-data-center', 'news_report'),
  ('lda_client:DATA_CENTER_COALITION', 'mn-puc-e002-m25-289-xcel-very-large-customer', 'commented_on', 'Commenter in Docket E-002/M-25-289 (Xcel very large customer tariff).', '2026-05-15', 'https://content.govdelivery.com/accounts/MNPUBUC/bulletins/417d139', 'government_record'),
  ('funder_google', 'mn-puc-e002-m25-289-xcel-very-large-customer', 'commented_on', 'Commenter in Docket E-002/M-25-289 (Xcel very large customer tariff).', '2026-05-15', 'https://content.govdelivery.com/accounts/MNPUBUC/bulletins/417d139', 'government_record');

create temp table dc_votes (entity_key text, slug text, chamber text, roll int, vote_date date, position text, motion text, source_url text) on commit drop;
insert into dc_votes values
  ('mn_cfb_candidate:lisa-demuth',          'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:melissa-hortman',      'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:zack-stephenson',      'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:greg-davids',          'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:john-huot',            'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:aisha-gomez',          'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'nay', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:chris-swedzinski',     'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'nay', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:patty-acomb',          'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:leigh-finke',          'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'nay', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:samantha-sencer-mura', 'mn-hf16-2025-ch12-data-centers', 'house', 38, '2025-06-09', 'nay', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304'),
  ('mn_cfb_candidate:erin-murphy',          'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:mark-johnson',         'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:ann-rest',             'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:nick-frentz',          'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:andrew-mathews',       'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'nay', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:erin-maye-quade',      'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'nay', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:grant-hauschild',      'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:jen-mcewen',           'mn-hf16-2025-ch12-data-centers', 'senate', 0, '2025-06-09', 'nay', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:lisa-demuth',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:melissa-hortman',      'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:zack-stephenson',      'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:greg-davids',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:john-huot',            'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:aisha-gomez',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:chris-swedzinski',     'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'nay', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:patty-acomb',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:leigh-finke',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:samantha-sencer-mura', 'mn-hf9-2025-ch13-electricity-exemption-repeal', 'house', 42, '2025-06-09', 'yea', 'Passage', 'https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304'),
  ('mn_cfb_candidate:erin-murphy',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:mark-johnson',         'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'nay', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:ann-rest',             'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:nick-frentz',          'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:andrew-mathews',       'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'nay', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:erin-maye-quade',      'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:grant-hauschild',      'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:jen-mcewen',           'mn-hf9-2025-ch13-electricity-exemption-repeal', 'senate', 0, '2025-06-09', 'yea', 'Final passage', 'https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf'),
  ('mn_cfb_candidate:erin-murphy',          'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'yea', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:mark-johnson',         'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'nay', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:ann-rest',             'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'nay', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:nick-frentz',          'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'nay', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:andrew-mathews',       'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'nay', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:erin-maye-quade',      'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'yea', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:grant-hauschild',      'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'nay', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf'),
  ('mn_cfb_candidate:jen-mcewen',           'mn-sf3045-a41-data-center-nda-amendment-2025', 'senate', 0, '2025-04-25', 'yea', 'Adopt amendment A41 to S.F. 3045', 'https://www.senate.mn/journals/2025-2026/20250425025.pdf');

insert into dc_edges
select entity_key, slug, 'voted_on',
       initcap(position) || ' on ' || motion || ' (' || chamber || ', ' || to_char(vote_date, 'Mon FMDD, YYYY') || ').',
       vote_date, source_url, 'vote_record'
from dc_votes;

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, d.evidence_type,
       '{"source":"migration_264","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key or e.external_ids->'internal_key_aliases' ? d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
    and coalesce(r.description, '') = coalesce(d.description, '')
);

insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select e.id, p.id, v.chamber, 94, null, v.roll, v.position, v.vote_date, v.source_url,
       jsonb_build_object('state', 'MN', 'bill', (p.metadata->>'bill_number'), 'motion', v.motion, 'legislature', '94th', 'source', 'migration_264', 'data_center_study', true,
                          'roll_number_note', case when v.chamber = 'house' then 'Minnesota roll calls carry no number; roll_number holds the House Journal page' else 'Minnesota roll calls carry no number; 0 stands in (Senate Journal cited)' end)
from dc_votes v
join entities e on e.external_ids->>'internal_key' = v.entity_key or e.external_ids->'internal_key_aliases' ? v.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = v.slug
where not exists (select 1 from votes x where x.member_entity_id = e.id and x.outcome_id = p.id and x.chamber = v.chamber and x.vote_date = v.vote_date);

commit;
