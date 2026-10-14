-- 175_oh_wi_data_center_outcomes.sql
--
-- Ohio and Wisconsin policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 OH/WI and
-- the state half of DC-6 in docs/reports/WORK-PLAN.md). Every row carries
-- the primary record as official_url; every relationship is a sponsor, a
-- signature/veto or an order, taken from that record. No inferred edges.
--
-- Facts checked 2026-10-14 against legislature.ohio.gov status pages, the
-- PUCO docket (dis.puc.state.oh.us, case 24-0508-EL-ATA, 327 documents),
-- the PSC of Wisconsin docket pages (apps.psc.wi.gov) and press release,
-- and Ozaukee County's April 7, 2026 results.
--
-- Entity keys follow the two ingest scripts so later runs attach money to
-- the same rows: oh_sos_candidate:<slug> (scripts/ingest/oh-sos-contributions.js)
-- and wi_cfis_candidate:<slug of the Ethics Commission's candidate name>
-- (scripts/ingest/wi-cfis-contributions.js). Rows are created only when
-- the key is absent. Numbered 175: the live ledger holds 157-174 from the
-- sibling sessions of 2026-10-14.

begin;

-- ---------------------------------------------------------------------------
-- 1. Entities (people, regulators) referenced below
-- ---------------------------------------------------------------------------
create temp table dc_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into dc_people values
  ('oh_sos_candidate:mike-dewine', 'Mike DeWine', 'person', 'Governor of Ohio (Republican), 2019-2027; signed HB 15 (May 15, 2025) and line-item vetoed the HB 96 provision ending the data center sales-tax exemption (July 1, 2025).', '{"state":"OH","oh_sos_office":"GOVERNOR","oh_sos_party":"REPUBLICAN","role":"Governor of Ohio"}'),
  ('oh_sos_candidate:roy-klopfenstein', 'Roy Klopfenstein', 'person', 'Ohio House member (Republican, District 82); primary sponsor of HB 15 (136th General Assembly).', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"82","oh_sos_party":"REPUBLICAN"}'),
  ('oh_sos_candidate:tristan-rader', 'Tristan Rader', 'person', 'Ohio House member (Democrat, District 13); primary sponsor of HB 706 (136th General Assembly), which would extend AEP Ohio''s data center tariff terms statewide.', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"13","oh_sos_party":"DEMOCRAT"}'),
  ('oh_sos_candidate:kent-smith', 'Kent Smith', 'person', 'Ohio Senate member (Democrat, District 21); primary sponsor of SB 374 (136th General Assembly) to bar new data center sales-tax exemptions.', '{"state":"OH","oh_sos_office":"SENATE","oh_sos_district":"21","oh_sos_party":"DEMOCRAT"}'),
  ('oh_sos_candidate:louis-blessing', 'Louis Blessing', 'person', 'Ohio Senate member (Republican, District 8); primary sponsor of SB 374 (136th General Assembly) with Sen. Kent Smith.', '{"state":"OH","oh_sos_office":"SENATE","oh_sos_district":"8","oh_sos_party":"REPUBLICAN"}'),
  ('oh_sos_candidate:gary-click', 'Gary Click', 'person', 'Ohio House member (Republican, District 88); primary sponsor of HB 646 (136th General Assembly), which caps the data center sales-tax exemption at 50%.', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"88","oh_sos_party":"REPUBLICAN"}'),
  ('oh_sos_candidate:kellie-deeter', 'Kellie Deeter', 'person', 'Ohio House member (Republican, District 54); primary sponsor of HB 646 (136th General Assembly) with Rep. Gary Click.', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"54","oh_sos_party":"REPUBLICAN"}'),
  ('oh_sos_candidate:phil-plummer', 'Phil Plummer', 'person', 'Ohio House member (Republican, District 39); primary sponsor of HB 975 (136th General Assembly) to end the data center sales-tax exemption.', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"39","oh_sos_party":"REPUBLICAN"}'),
  ('oh_sos_candidate:cindy-abrams', 'Cindy Abrams', 'person', 'Ohio House member (Republican, District 29); primary sponsor of HB 975 (136th General Assembly) with Rep. Phil Plummer.', '{"state":"OH","oh_sos_office":"HOUSE","oh_sos_district":"29","oh_sos_party":"REPUBLICAN"}'),
  ('wi_cfis_candidate:andre-m-jacque', 'Andre M Jacque', 'person', 'Wisconsin State Senator (Republican, District 1); co-author of LRB 6903/1 (October 2026) to repeal the data center sales and use tax exemption.', '{"state":"WI","wi_cfis_office":"State Senate","wi_cfis_district":"State Senate, District No. 01","wi_cfis_party":"Republican"}'),
  ('wi_cfis_candidate:lindee-rae-brill', 'Lindee Rae Brill', 'person', 'Wisconsin Assembly member (Republican, District 27); co-author of LRB 6903/1 (October 2026) to repeal the data center sales and use tax exemption.', '{"state":"WI","wi_cfis_office":"State Assembly","wi_cfis_district":"State Assembly, District No. 27","wi_cfis_party":"Republican"}'),
  ('wi_cfis_candidate:dean-r-kaufert', 'Dean R Kaufert', 'person', 'Wisconsin Assembly member (Republican, District 53); co-author of LRB 6903/1 (October 2026) to repeal the data center sales and use tax exemption.', '{"state":"WI","wi_cfis_office":"State Assembly","wi_cfis_district":"State Assembly, District No. 53","wi_cfis_party":"Republican"}'),
  ('wi_cfis_candidate:shae-sortwell', 'Shae Sortwell', 'person', 'Wisconsin Assembly member (Republican, District 2); co-author of LRB 6903/1 (October 2026) to repeal the data center sales and use tax exemption.', '{"state":"WI","wi_cfis_office":"State Assembly","wi_cfis_district":"State Assembly, District No. 02","wi_cfis_party":"Republican"}'),
  ('agency:ohio-puco', 'Public Utilities Commission of Ohio', 'government_body', 'Ohio''s utility regulator (five commissioners appointed by the governor). Approved AEP Ohio''s data center tariff (case 24-0508-EL-ATA) on July 9, 2025 and denied rehearing on September 3, 2025.', '{"state":"OH","agency_url":"https://puco.ohio.gov","docket_search":"https://dis.puc.state.oh.us"}'),
  ('agency:wisconsin-psc', 'Public Service Commission of Wisconsin', 'government_body', 'Wisconsin''s utility regulator (three commissioners appointed by the governor). Approved We Energies'' Very Large Customer tariff with modifications (docket 6630-TE-113, April 24, 2026) and Alliant''s Beaver Dam data center contract with conditions (docket 6680-TE-115, May 7, 2026).', '{"state":"WI","agency_url":"https://psc.wi.gov","docket_search":"https://apps.psc.wi.gov"}');

-- entities has a unique (lower(name), type) index; an unrelated FEC
-- contributor row can already carry a legislator's name, so a colliding
-- name gets a state suffix rather than being merged into a stranger.
insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type)
            then p.name || ' (' || case when p.internal_key like 'oh_%' then 'Ohio' else 'Wisconsin' end || ')'
            else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_175"}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from dc_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

-- ---------------------------------------------------------------------------
-- 2. Outcomes (keyed by metadata.bill_slug, the convention upsertOutcome uses)
-- ---------------------------------------------------------------------------
create temp table dc_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into dc_outcomes values
  ('oh-hb15-136',
   'HB 15 (Ohio, 136th GA): energy overhaul; behind-the-meter generation for data centers',
   'Energy law signed May 15, 2025 (effective August 14, 2025). Lets "mercantile customer self-power systems" supply large customers such as data centers from shared private generation, sets Ohio Power Siting Board shot clocks and ends the HB 6 coal-plant subsidy. AEP and FirstEnergy opposed the self-power provisions. Primary sponsor Rep. Roy Klopfenstein; House passed 3-26-2025, Senate 4-30-2025.',
   'legislation', '2025-05-15', 'enacted', 'https://www.legislature.ohio.gov/legislation/136/hb15',
   '{"state":"OH","bill_number":"HB 15","general_assembly":136,"chamber_votes":{"house_passed":"2025-03-26","senate_passed":"2025-04-30"},"governor_action":{"action":"signed","governor":"Mike DeWine","date":"2025-05-15","effective":"2025-08-14","source_url":"https://www.legislature.ohio.gov/legislation/136/hb15/status"},"study_section":"6.3"}'),
  ('oh-hb96-136-data-center-exemption-veto',
   'HB 96 (Ohio, 136th GA): budget provision ending new data center sales-tax exemption agreements (line-item vetoed)',
   'The FY2026-27 budget as passed barred the Ohio Tax Credit Authority from entering new computer data center sales and use tax exemption agreements. Gov. DeWine line-item vetoed that item on July 1, 2025, keeping the exemption (ORC 122.175), which cost about $1.6 billion in 2025 per the Department of Taxation. The veto message calls the exemption "important as Ohio competes ... for technology jobs".',
   'legislation', '2025-07-01', 'vetoed', 'https://www.legislature.ohio.gov/assets/legislation/legislation-documents/136/VetoMessageAmSubHB96.pdf',
   '{"state":"OH","bill_number":"HB 96","general_assembly":136,"bill_url":"https://www.legislature.ohio.gov/legislation/136/hb96","governor_action":{"action":"line_item_veto","governor":"Mike DeWine","date":"2025-07-01","source_url":"https://www.legislature.ohio.gov/assets/legislation/legislation-documents/136/VetoMessageAmSubHB96.pdf"},"note":"The rest of HB 96 was signed into law on 2025-06-30; this row is the vetoed data center item only.","study_section":"6.3"}'),
  ('oh-puco-24-0508-el-ata',
   'PUCO order approving AEP Ohio data center tariff (case 24-0508-EL-ATA)',
   'Opinion and Order of July 9, 2025 approving the stipulated data center tariff for Ohio Power Company (AEP Ohio): customers of 25 MW or more pay for at least 85% of contracted capacity, with a four-year ramp, an eight-year minimum term and an exit fee, over the objections of Amazon, Google, Meta, Microsoft, the Data Center Coalition and the Ohio Manufacturers'' Association Energy Group. Rehearing denied September 3, 2025; OMAEG appealed to the Ohio Supreme Court (2025-1458) on November 3, 2025.',
   'regulation', '2025-07-09', 'challenged', 'https://dis.puc.state.oh.us/CaseRecord.aspx?CaseNo=24-0508-EL-ATA',
   '{"state":"OH","docket":"24-0508-EL-ATA","agency":"Public Utilities Commission of Ohio","order_date":"2025-07-09","rehearing_denied":"2025-09-03","appeal":{"court":"Supreme Court of Ohio","case":"2025-1458","filed":"2025-11-03","appellant":"Ohio Manufacturers Association Energy Group"},"study_section":"6.3"}'),
  ('oh-hb706-136',
   'HB 706 (Ohio, 136th GA): minimum requirements on data center customers statewide',
   'Introduced February 17, 2026 by Rep. Tristan Rader: would require large data center customers of every Ohio utility to sign contracts with minimum billing demand, long-term service terms, exit fees and collateral, mirroring the AEP Ohio tariff, and bar utilities from shifting data-center-caused costs to other customers. Referred to committee; no further action by October 2026.',
   'legislation', '2026-02-17', 'introduced', 'https://www.legislature.ohio.gov/legislation/136/hb706',
   '{"state":"OH","bill_number":"HB 706","general_assembly":136,"study_section":"6.3"}'),
  ('oh-sb374-136',
   'SB 374 (Ohio, 136th GA): bar new data center sales-tax exemptions',
   'Introduced March 11, 2026 by Sens. Kent Smith and Louis Blessing; referred to Senate Finance March 25, 2026. Would prohibit the Tax Credit Authority from granting new data center sales and use tax exemptions.',
   'legislation', '2026-03-11', 'introduced', 'https://www.legislature.ohio.gov/legislation/136/sb374',
   '{"state":"OH","bill_number":"SB 374","general_assembly":136,"study_section":"6.3"}'),
  ('oh-hb646-136',
   'HB 646 (Ohio, 136th GA): cap data center sales-tax exemption at 50%',
   'Introduced January 14, 2026 by Reps. Gary Click and Kellie Deeter; passed the House as amended March 18, 2026; the Senate Energy Committee reported a substitute and the Senate recommitted it on June 10, 2026 after the chambers failed to agree. Would reduce the maximum data center exemption from 100% to 50% of price.',
   'legislation', '2026-06-10', 'pending', 'https://www.legislature.ohio.gov/legislation/136/hb646',
   '{"state":"OH","bill_number":"HB 646","general_assembly":136,"chamber_votes":{"house_passed":"2026-03-18"},"last_action":"2026-06-10 Senate recommitted to Energy","study_section":"6.3"}'),
  ('oh-hb975-136',
   'HB 975 (Ohio, 136th GA): end the data center sales-tax exemption',
   'Introduced July 13, 2026 by Reps. Phil Plummer and Cindy Abrams; would end the data center sales and use tax exemption effective October 1. No committee action by October 2026.',
   'legislation', '2026-07-13', 'introduced', 'https://www.legislature.ohio.gov/legislation/136/hb975',
   '{"state":"OH","bill_number":"HB 975","general_assembly":136,"study_section":"6.3"}'),
  ('wi-psc-6630-te-113',
   'PSC of Wisconsin order on We Energies Very Large Customer tariff (docket 6630-TE-113)',
   'Order of April 24, 2026 approving Wisconsin Electric Power Company''s (We Energies'') Very Large Customer tariff for data centers with substantial modifications: a 15-year minimum term (the utility asked for 10), a 100 MW threshold, mandatory enrollment for qualifying loads, and removal of the capacity-only bespoke track.',
   'regulation', '2026-04-24', 'enacted', 'https://apps.psc.wi.gov/APPS/dockets/content/detail.aspx?id=6630&case=TE&num=113',
   '{"state":"WI","docket":"6630-TE-113","agency":"Public Service Commission of Wisconsin","order_date":"2026-04-24","utility":"Wisconsin Electric Power Company (We Energies, WEC Energy Group)","study_section":"6.3"}'),
  ('wi-psc-6680-te-115',
   'PSC of Wisconsin approval of Alliant-Degas LLC (Meta) Beaver Dam data center contract (docket 6680-TE-115)',
   'Order of May 7, 2026 approving, with conditions, Wisconsin Power and Light''s (Alliant Energy''s) individual contract rate agreement with Degas LLC, the Meta affiliate building a 220 MW data center campus in Beaver Dam, and directing Alliant to file a standard tariff for customers of 100 MW or more. Commissioners criticized the "black box" of a negotiated one-off contract.',
   'regulation', '2026-05-07', 'enacted', 'https://apps.psc.wi.gov/APPS/dockets/content/detail.aspx?id=6680&case=TE&num=115',
   '{"state":"WI","docket":"6680-TE-115","agency":"Public Service Commission of Wisconsin","order_date":"2026-05-07","press_release":"https://psc.wi.gov/Documents/PressReleases/05.08.26PressRelease.PDF","utility":"Wisconsin Power and Light (Alliant Energy)","customer":"Degas LLC (Meta Platforms)","study_section":"6.3"}'),
  ('wi-port-washington-tid-referendum-2026',
   'Port Washington, Wisconsin referendum requiring voter approval of tax incremental districts over $10 million',
   'Initiative ordinance approved April 7, 2026 (2,710 yes, 1,371 no; 66.4%) after Great Lakes Neighbors United petitioned following the city council''s November 2025 approval of a $458 million TID for the Vantage Data Centers campus (OpenAI/Oracle Stargate). Future TIDs with a base value or project costs of $10 million or more need voter approval; the existing TID is unaffected. The first data-center-driven referendum in the country; challenged in court by the Metropolitan Milwaukee Association of Commerce.',
   'legislation', '2026-04-07', 'enacted', 'https://www.ozaukeecounty.gov/DocumentCenter/View/27127/April-7-2026---Municipality',
   '{"state":"WI","jurisdiction":"City of Port Washington","vote":{"yes":2710,"no":1371,"yes_pct":66.41,"source":"Ozaukee County unofficial results, April 7, 2026 Spring Election"},"study_section":"6.3"}'),
  ('wi-lrb-6903-data-center-exemption-repeal',
   'LRB 6903/1 (Wisconsin, 2025-26): repeal of the data center sales and use tax exemption (proposed)',
   'Draft legislation announced October 6, 2026 by Sen. Andre Jacque and Reps. Lindee Brill, Dean Kaufert and Shae Sortwell to repeal the sales and use tax exemption for qualified data centers created by 2023 Wisconsin Act 19. Circulated for co-sponsors weeks before the November 3, 2026 election with the Legislature out of session; not yet introduced as a numbered bill.',
   'legislation', '2026-10-06', 'proposed', 'https://www.wispolitics.com/wp-content/uploads/10.6.26-LEGISLATIVE-REPUBLICANS-PROPOSE-ELIMINATING-DATA-CENTER-SALES-TAX-EXEMPTION.pdf',
   '{"state":"WI","lrb_draft":"LRB 6903/1","session":"2025-26","note":"official_url is the authors joint press release as posted by WisPolitics; replace with the docs.legis.wisconsin.gov bill page once introduced","study_section":"6.3"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'source', 'migration_175')
from dc_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

-- Keep existing rows (if a re-run or an earlier seed created them) current.
update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status,
    official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug)
from dc_outcomes o
where p.metadata->>'bill_slug' = o.slug;

-- ---------------------------------------------------------------------------
-- 3. Relationships from the primary records only: sponsors, signature/veto,
--    orders. Husted's existing person row is the merged Congress.gov row.
-- ---------------------------------------------------------------------------
create temp table dc_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text) on commit drop;
insert into dc_edges values
  ('oh_sos_candidate:roy-klopfenstein', 'oh-hb15-136', 'advocated_for', 'Primary sponsor of HB 15 (136th General Assembly).', '2025-01-23', 'https://www.legislature.ohio.gov/legislation/136/hb15/status'),
  ('oh_sos_candidate:mike-dewine', 'oh-hb15-136', 'shaped_policy', 'Signed HB 15 into law on May 15, 2025.', '2025-05-15', 'https://www.legislature.ohio.gov/legislation/136/hb15/status'),
  ('oh_sos_candidate:mike-dewine', 'oh-hb96-136-data-center-exemption-veto', 'shaped_policy', 'Line-item vetoed the HB 96 provision barring new data center sales-tax exemption agreements, July 1, 2025.', '2025-07-01', 'https://www.legislature.ohio.gov/assets/legislation/legislation-documents/136/VetoMessageAmSubHB96.pdf'),
  ('agency:ohio-puco', 'oh-puco-24-0508-el-ata', 'issued_rule', 'Opinion and Order approving the AEP Ohio data center tariff, July 9, 2025; rehearing denied September 3, 2025.', '2025-07-09', 'https://dis.puc.state.oh.us/CaseRecord.aspx?CaseNo=24-0508-EL-ATA'),
  ('oh_sos_candidate:tristan-rader', 'oh-hb706-136', 'advocated_for', 'Primary sponsor of HB 706 (136th General Assembly).', '2026-02-17', 'https://www.legislature.ohio.gov/legislation/136/hb706/status'),
  ('oh_sos_candidate:kent-smith', 'oh-sb374-136', 'advocated_for', 'Primary sponsor of SB 374 (136th General Assembly).', '2026-03-11', 'https://www.legislature.ohio.gov/legislation/136/sb374/status'),
  ('oh_sos_candidate:louis-blessing', 'oh-sb374-136', 'advocated_for', 'Primary sponsor of SB 374 (136th General Assembly).', '2026-03-11', 'https://www.legislature.ohio.gov/legislation/136/sb374/status'),
  ('oh_sos_candidate:gary-click', 'oh-hb646-136', 'advocated_for', 'Primary sponsor of HB 646 (136th General Assembly).', '2026-01-14', 'https://www.legislature.ohio.gov/legislation/136/hb646/status'),
  ('oh_sos_candidate:kellie-deeter', 'oh-hb646-136', 'advocated_for', 'Primary sponsor of HB 646 (136th General Assembly).', '2026-01-14', 'https://www.legislature.ohio.gov/legislation/136/hb646/status'),
  ('oh_sos_candidate:phil-plummer', 'oh-hb975-136', 'advocated_for', 'Primary sponsor of HB 975 (136th General Assembly).', '2026-07-13', 'https://www.legislature.ohio.gov/legislation/136/hb975/status'),
  ('oh_sos_candidate:cindy-abrams', 'oh-hb975-136', 'advocated_for', 'Primary sponsor of HB 975 (136th General Assembly).', '2026-07-13', 'https://www.legislature.ohio.gov/legislation/136/hb975/status'),
  ('agency:wisconsin-psc', 'wi-psc-6630-te-113', 'issued_rule', 'Order approving the We Energies Very Large Customer tariff with modifications, April 24, 2026.', '2026-04-24', 'https://apps.psc.wi.gov/APPS/dockets/content/detail.aspx?id=6630&case=TE&num=113'),
  ('agency:wisconsin-psc', 'wi-psc-6680-te-115', 'issued_rule', 'Order approving the Alliant-Degas LLC contract with conditions and directing a standard large-customer tariff, May 7, 2026.', '2026-05-07', 'https://apps.psc.wi.gov/APPS/dockets/content/detail.aspx?id=6680&case=TE&num=115'),
  ('wi_cfis_candidate:andre-m-jacque', 'wi-lrb-6903-data-center-exemption-repeal', 'advocated_for', 'Co-author of LRB 6903/1, announced October 6, 2026.', '2026-10-06', 'https://www.wispolitics.com/wp-content/uploads/10.6.26-LEGISLATIVE-REPUBLICANS-PROPOSE-ELIMINATING-DATA-CENTER-SALES-TAX-EXEMPTION.pdf'),
  ('wi_cfis_candidate:lindee-rae-brill', 'wi-lrb-6903-data-center-exemption-repeal', 'advocated_for', 'Co-author of LRB 6903/1, announced October 6, 2026.', '2026-10-06', 'https://www.wispolitics.com/wp-content/uploads/10.6.26-LEGISLATIVE-REPUBLICANS-PROPOSE-ELIMINATING-DATA-CENTER-SALES-TAX-EXEMPTION.pdf'),
  ('wi_cfis_candidate:dean-r-kaufert', 'wi-lrb-6903-data-center-exemption-repeal', 'advocated_for', 'Co-author of LRB 6903/1, announced October 6, 2026.', '2026-10-06', 'https://www.wispolitics.com/wp-content/uploads/10.6.26-LEGISLATIVE-REPUBLICANS-PROPOSE-ELIMINATING-DATA-CENTER-SALES-TAX-EXEMPTION.pdf'),
  ('wi_cfis_candidate:shae-sortwell', 'wi-lrb-6903-data-center-exemption-repeal', 'advocated_for', 'Co-author of LRB 6903/1, announced October 6, 2026.', '2026-10-06', 'https://www.wispolitics.com/wp-content/uploads/10.6.26-LEGISLATIVE-REPUBLICANS-PROPOSE-ELIMINATING-DATA-CENTER-SALES-TAX-EXEMPTION.pdf');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, p.id, d.relationship_type, d.description, d.date, d.source_url, 'government_record',
       '{"source":"migration_175","study":"data_center"}'::jsonb
from dc_edges d
join entities e on e.external_ids->>'internal_key' = d.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = d.slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = p.id and r.relationship_type = d.relationship_type
);

commit;
