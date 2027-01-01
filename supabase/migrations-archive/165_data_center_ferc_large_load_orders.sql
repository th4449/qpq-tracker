-- 165_data_center_ferc_large_load_orders.sql
--
-- Ticket DC-6, third pass (docs/reports/WORK-PLAN.md, "Study — Data center
-- money and policy"). The federal orders that are not in the Federal
-- Register and so were never reached by federal-register.js: FERC's
-- co-location proceeding for PJM and its June 2026 large-load show-cause
-- orders, plus the DOE Section 403 directive that opened the large-load
-- rulemaking docket. Each row is an upsert keyed on metadata.bill_slug.
--
-- Verified 2026-10-14 against ferc.gov (news releases and the RM26-4 docket
-- page) and the eLibrary docket sheet for EL25-49-000:
--   Feb 20, 2025   Order instituting a section 206 proceeding on PJM
--                  co-location (190 FERC ¶ 61,115; accession 20250220-3091).
--   Dec 18, 2025   Order finding PJM's tariff unjust and unreasonable for
--                  co-located load and directing new transmission service
--                  options (193 FERC ¶ 61,217; Item E-1, EL25-49-000 et al.;
--                  compliance filing due Feb 16, 2026).
--   Apr 16, 2026   Order on compliance and directing further compliance
--                  (195 FERC ¶ 61,030; accession 20260416-3024).
--   Oct 23, 2025   Secretary of Energy's section 403 directive; FERC opened
--                  RM26-4-000 (ANOPR, accession 20251027-4001).
--   Jun 18, 2026   Six section 206 show-cause orders, Items E-7 to E-12:
--                  PJM EL26-67, SPP EL26-68, NYISO EL26-69, MISO EL26-70,
--                  CAISO EL26-71, ISO-NE EL26-72; responses due in 60 days
--                  (Aug 17, 2026), generation-adequacy reports in 30 days.
--
-- lobbied_for edges: only from LDA filings whose specific-issues text names
-- the docket number (EL25-49 or RM26-4). The phrase "co-location" is not
-- used as a trigger because it also appears in telecom-tower filings.
-- Idempotent.

begin;

insert into sources (title, url, publication, date, type) values
  ('FERC Directs Nation''s Largest Grid Operator to Create New Rules to Embrace Innovation and Protect Consumers (Item E-1, Docket Nos. EL25-49-000 et al.)', 'https://www.ferc.gov/news-events/news/ferc-directs-nations-largest-grid-operator-create-new-rules-embrace-innovation-and', 'Federal Energy Regulatory Commission', '2025-12-18', 'press_release'),
  ('eLibrary docket sheet, EL25-49-000 (PJM Interconnection, L.L.C. et al. v. Constellation Energy Generation, LLC)', 'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=el25-49-000', 'Federal Energy Regulatory Commission', '2025-02-20', 'government_record'),
  ('FERC Launches Aggressive Targeted Action to Speed Large Load Integration (Items E-7 to E-12, Docket Nos. EL26-67-000 to EL26-72-000)', 'https://www.ferc.gov/news-events/news/ferc-launches-aggressive-targeted-action-speed-large-load-integration', 'Federal Energy Regulatory Commission', '2026-06-18', 'press_release'),
  ('Interconnection of Large Loads to the Interstate Transmission System (Docket No. RM26-4-000)', 'https://www.ferc.gov/rm26-4', 'Federal Energy Regulatory Commission', '2025-10-23', 'government_record')
on conflict (url) do nothing;

create temp table ferc_rows (
  bill_slug text primary key, title text, description text, type text, date date, status text, official_url text, sectors text[], metadata jsonb
) on commit drop;

insert into ferc_rows values
  ('ferc-el25-49-colocation-order-2025-12-18',
   'FERC order on co-located large load in PJM (Docket EL25-49-000, 193 FERC ¶ 61,217)',
   'On December 18, 2025 FERC found PJM''s tariff unjust and unreasonable for lack of clear and consistent rates, terms and conditions for interconnection customers serving co-located load (AI data centers sited at generating plants) and for eligible customers taking transmission service on their behalf, and directed PJM to offer new transmission service options, including an interim service subject to curtailment while network upgrades are built. Compliance filing due February 16, 2026; PJM also ordered to report by January 19, 2026 on expedited interconnection for shovel-ready generation, its reliability backstop and load forecasting. The proceeding began with the show-cause order of February 20, 2025 (190 FERC ¶ 61,115); the order on compliance issued April 16, 2026 (195 FERC ¶ 61,030).',
   'regulation', '2025-12-18', 'enacted',
   'https://www.ferc.gov/news-events/news/ferc-directs-nations-largest-grid-operator-create-new-rules-embrace-innovation-and',
   array['tech_ai','utilities'],
   jsonb_build_object('level','federal','agency','FERC','docket','EL25-49-000','citation','193 FERC ¶ 61,217',
     'order_url','https://www.ferc.gov/media/e-1-el25-49-000-0',
     'elibrary_docket','https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=el25-49-000',
     'show_cause_order', jsonb_build_object('date','2025-02-20','citation','190 FERC ¶ 61,115','accession','20250220-3091'),
     'compliance_order', jsonb_build_object('date','2026-04-16','citation','195 FERC ¶ 61,030','accession','20260416-3024'),
     'data_center_study', true, 'study_role','ferc_colocation')),
  ('ferc-rm26-4-large-load-anopr',
   'DOE Section 403 directive and FERC large-load interconnection ANOPR (Docket RM26-4-000)',
   'On October 23, 2025 the Secretary of Energy, under section 403 of the DOE Organization Act, directed FERC to consider an advance notice of proposed rulemaking on the interconnection of large loads (above 20 MW) to the interstate transmission system, proposing principles that include expedited studies for flexible and co-located loads, full upgrade-cost responsibility and partial plant retirements to serve on-site load. FERC opened RM26-4-000, took more than 3,500 pages of comment, and on June 18, 2026 chose six RTO-specific show-cause orders over a generic rule, leaving the ANOPR docket open for non-RTO regions.',
   'regulation', '2025-10-23', 'proposed',
   'https://www.ferc.gov/rm26-4',
   array['tech_ai','utilities'],
   jsonb_build_object('level','federal','agency','FERC','docket','RM26-4-000','accession','20251027-4001',
     'directed_by','Secretary of Energy, DOE Organization Act section 403',
     'data_center_study', true, 'study_role','ferc_anopr')),
  ('ferc-large-load-show-cause-orders-2026-06-18',
   'FERC large-load show-cause orders to the six RTOs/ISOs (Dockets EL26-67-000 to EL26-72-000)',
   'On June 18, 2026 FERC issued section 206 show-cause orders to PJM (EL26-67), SPP (EL26-68), NYISO (EL26-69), MISO (EL26-70), CAISO (EL26-71) and ISO-NE (EL26-72) and their transmission owners, preliminarily finding their tariffs unjust and unreasonable for loads above 50 MW interconnecting above 69 kV. Five categories of reform: transmission-service application and study processes (60 to 90 days, alternative transmission technologies), cost-recovery agreements with minimum contributions and credit support so stranded upgrade costs fall on the large-load customer, co-location and behind-the-meter netting rules, new services for flexible loads, and expedited study of generation serving electrically proximate load. Responses due in 60 days; generation-adequacy reports in 30 days. Existing negotiated agreements are not disturbed.',
   'regulation', '2026-06-18', 'pending',
   'https://www.ferc.gov/news-events/news/ferc-launches-aggressive-targeted-action-speed-large-load-integration',
   array['tech_ai','utilities'],
   jsonb_build_object('level','federal','agency','FERC',
     'dockets', jsonb_build_object('PJM','EL26-67-000','SPP','EL26-68-000','NYISO','EL26-69-000','MISO','EL26-70-000','CAISO','EL26-71-000','ISO-NE','EL26-72-000'),
     'order_urls', jsonb_build_object('PJM','https://www.ferc.gov/media/e-7-el26-67-000','SPP','https://www.ferc.gov/media/e-9-el26-68-000','NYISO','https://www.ferc.gov/media/e12-el26-69-000','MISO','https://www.ferc.gov/media/e-8-el26-70-000','CAISO','https://www.ferc.gov/media/e-10-el26-71-000','ISO-NE','https://www.ferc.gov/media/e11-el26-72-000'),
     'fact_sheet','https://www.ferc.gov/news-events/news/fact-sheet-ferc-takes-action-supercharge-americas-grid-efficiency-reliability-and',
     'response_due','2026-08-17','data_center_study', true, 'study_role','ferc_show_cause'));

update policy_outcomes p
set title = f.title, description = f.description, type = f.type, date = f.date, status = f.status, official_url = f.official_url,
    sectors = (select array(select distinct unnest(coalesce(p.sectors, '{}') || f.sectors))),
    metadata = coalesce(p.metadata, '{}'::jsonb) || f.metadata
from ferc_rows f where p.metadata->>'bill_slug' = f.bill_slug;

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select f.title, f.description, f.type, f.date, f.status, f.official_url, f.sectors, f.metadata || jsonb_build_object('bill_slug', f.bill_slug)
from ferc_rows f where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = f.bill_slug);

-- lobbied_for edges from LDA filings that name the docket numbers.
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata)
select distinct on (lf.client_entity_id, lf.filing_uuid, d.slug)
  lf.client_entity_id, t.id, 'lobbied_for',
  'Lobbied on FERC docket ' || d.docket || ': the client''s LDA filing for ' || lf.filing_period || ' ' || lf.filing_year || ' names the docket in its specific issues. Filing amount covers every issue on the filing.',
  case when lf.filing_period like '1st%' then make_date(lf.filing_year, 3, 31)
       when lf.filing_period like '2nd%' then make_date(lf.filing_year, 6, 30)
       when lf.filing_period like '3rd%' then make_date(lf.filing_year, 9, 30)
       else make_date(lf.filing_year, 12, 31) end,
  lf.source_url,
  jsonb_build_object('source', 'lda_specific_issues', 'filing_uuid', lf.filing_uuid, 'cites', d.docket, 'data_center_study', true, 'methodology_label', 'lobbying client spend on a filing that names the docket (LDA)')
from (values ('ferc-el25-49-colocation-order-2025-12-18', 'EL25-49'), ('ferc-rm26-4-large-load-anopr', 'RM26-4')) d(slug, docket)
join policy_outcomes t on t.metadata->>'bill_slug' = d.slug
join lobbying_filings lf on lf.client_entity_id is not null and lf.filing_year >= 2025 and lf.specific_issues ilike '%' || d.docket || '%'
where not exists (select 1 from relationships r where r.source_entity_id = lf.client_entity_id and r.target_outcome_id = t.id and r.metadata->>'filing_uuid' = lf.filing_uuid);

commit;
