-- 170_tx_data_center_outcomes.sql
--
-- DC-7 (Texas) and the Texas rows of DC-6 in docs/reports/WORK-PLAN.md,
-- "Study — Data center money and policy". Seeds the Texas policy outcomes
-- the study follows (docs/reports/QPQ-Data-Center-Study.md section 6.3,
-- docs/reports/data-center-study/evidence-states.md, TEXAS) and links the
-- politicians whose TEC money scripts/ingest/tx-tec-contributions.js
-- ingests, using only primary records:
--
--   SB 6 (89R)      Texas Legislature Online bill history, read 2026-10-14:
--                   "Author: King | Schwertner", "Sponsor: King" (House),
--                   Senate Business & Commerce 10-0, House State Affairs
--                   12-0, House passed 05/27/2025 (RV#3643), Senate
--                   concurred 05/29/2025, signed 06/20/2025, effective
--                   immediately.
--   SB 1015 (88R)   TLO: "Author: King  Sponsor: Spiller", signed
--                   06/18/2023, effective immediately.
--   Tax Code        statutes.capitol.texas.gov, read 2026-10-14:
--   §151.359        "Added by Acts 2013, 83rd Leg., R.S., Ch. 1274
--                   (H.B. 1223), Sec. 1, eff. September 1, 2013. Amended
--                   by Acts 2017, 85th Leg., R.S., Ch. 378 (H.B. 4038)".
--   §151.3595       "Added by Acts 2015, 84th Leg., R.S., Ch. 412
--                   (H.B. 2712), Sec. 1, eff. June 10, 2015. Amended by
--                   Acts 2025, 89th Leg., R.S., Ch. 204 (H.B. 1620)".
--   Aug 3, 2026     gov.texas.gov press release and the directive letter
--                   to PUCT chairman Thomas Gleeson and ERCOT CEO Pablo
--                   Vegas (uploads/files/press/...August_2026_.pdf).
--   Sept 21, 2026   gov.texas.gov press release "Governor Abbott Directs
--                   TCEQ To Halt Data Center Permits" and the letter
--                   uploads/files/press/TCEQ_Data_Center.pdf.
--   Abilene         City of Abilene Resolution No. 171-2025 (adopted
--                   Aug 28, 2025), which recites that the Second Amended
--                   and Restated Tax Abatement Agreements with Lancium,
--                   LLC and Abilene DC 1–8, LLC were approved by the
--                   City Council on February 13, 2025 (effective March
--                   17, 2025) and that the original Lancium agreements
--                   date to December 17, 2021.
--
-- The dollar figures the study quotes for the exemptions ($1.3B+ in FY2026,
-- $3.2B over FY2026–27) are Comptroller estimates reported by the Texas
-- Tribune and are recorded in metadata as such, not in titles. The 85% /
-- ten-year terms of the Abilene abatement are from Business Insider's
-- reading of the agreements and are likewise labelled press-sourced.
--
-- Relationship rows are inserted only when the person entity already
-- exists (tx-tec-contributions.js creates Greg Abbott, Phil King, Charles
-- Schwertner and Ken King keyed tec:filer:<id>), so the migration is safe
-- to apply before or after the ingest and is idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------

insert into sources (title, url, publication, date, type) values
  ('89(R) SB 6 — bill history (Texas Legislature Online)', 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6', 'Texas Legislature Online', '2025-06-20', 'government_record'),
  ('88(R) SB 1015 — bill history (Texas Legislature Online)', 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=88R&Bill=SB1015', 'Texas Legislature Online', '2023-06-18', 'government_record'),
  ('Texas Tax Code §151.359, Property used in certain data centers; temporary exemption', 'https://statutes.capitol.texas.gov/Docs/TX/htm/TX.151.htm#151.359', 'Texas Constitution and Statutes', '2013-09-01', 'government_record'),
  ('Texas Tax Code §151.3595, Property used in certain large data center projects; temporary exemption', 'https://statutes.capitol.texas.gov/Docs/TX/htm/TX.151.htm#151.3595', 'Texas Constitution and Statutes', '2015-06-10', 'government_record'),
  ('Governor Abbott Directs Comprehensive Data Center Audit', 'https://gov.texas.gov/news/post/governor-abbott-directs-comprehensive-data-center-audit', 'Office of the Texas Governor', '2026-08-03', 'press_release'),
  ('Directive letter to PUCT Chairman Thomas Gleeson and ERCOT CEO Pablo Vegas, August 3, 2026', 'https://gov.texas.gov/uploads/files/press/Thomas_Gleeson_Pablo_Vegas_Data_Centers_Directive_Letter_to_PUCT_ERCOT_August_2026_.pdf', 'Office of the Texas Governor', '2026-08-03', 'government_record'),
  ('Governor Abbott Directs TCEQ To Halt Data Center Permits', 'https://gov.texas.gov/news/post/governor-abbott-directs-tceq-to-halt-data-center-permits', 'Office of the Texas Governor', '2026-09-21', 'press_release'),
  ('Directive letter to TCEQ on data center permits, September 21, 2026', 'https://gov.texas.gov/uploads/files/press/TCEQ_Data_Center.pdf', 'Office of the Texas Governor', '2026-09-21', 'government_record'),
  ('City of Abilene Resolution No. 171-2025 approving tax abatement agreements with Lancium LLC and Abilene DC 1–8 LLC (phases 1–8)', 'https://abilenetx.gov/DocumentCenter/View/39459', 'City of Abilene', '2025-08-28', 'government_record'),
  ('Texas Ethics Commission campaign finance database (bulk CSV export)', 'https://www.ethics.state.tx.us/search/cf/', 'Texas Ethics Commission', '2026-10-14', 'database')
on conflict (url) do nothing;

-- ---------------------------------------------------------------------------
-- Policy outcomes (upsert by metadata.bill_slug)
-- ---------------------------------------------------------------------------

create temp table tx_outcomes (
  bill_slug text primary key,
  title text, description text, type text, date date, status text, official_url text, sectors text[], metadata jsonb
) on commit drop;

insert into tx_outcomes values
  ('tx-89r-sb6',
   'SB 6 (Texas, 89R): Large-load interconnection, curtailment and co-location rules for ERCOT',
   'Relating to the planning for, interconnection and operation of, and costs related to providing service for certain electrical loads (large loads of 75 MW or more) in the ERCOT region. Requires interconnection disclosure and a study fee, lets ERCOT order curtailment of large loads and deployment of backup generation in emergencies, and gives the PUC review of new co-location and net-metering arrangements. Author Sen. Phil King, joint author Sen. Charles Schwertner; House sponsor Rep. Ken King. Senate Business & Commerce 10-0, House State Affairs 12-0; signed by Gov. Abbott June 20, 2025, effective immediately.',
   'legislation', '2025-06-20', 'enacted',
   'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6',
   array['tech_ai','utilities'],
   jsonb_build_object('state','TX','level','state','session','89R','bill','SB 6',
     'author','Phil King','joint_author','Charles Schwertner','house_sponsor','Ken King',
     'coauthors', array['Alvarado','Blanco','Campbell','Creighton','Eckhardt','Hagenbuch','Hughes','Middleton'],
     'senate_committee','Business & Commerce','senate_committee_vote','10-0',
     'house_committee','State Affairs','house_committee_vote','12-0',
     'house_passed','2025-05-27','senate_concurred','2025-05-29','signed','2025-06-20','effective','2025-06-20',
     'subjects', array['Utilities--Electric','ERCOT','Public Utility Commission'],
     'data_center_study', true, 'study_role','tx_sb6')),
  ('tx-88r-sb1015',
   'SB 1015 (Texas, 88R): Periodic (semiannual) rate adjustments by electric utilities',
   'Relating to periodic rate adjustments by electric utilities: lets transmission and distribution utilities such as Oncor file for distribution-cost recovery twice a year. Author Sen. Phil King; House sponsor Rep. Spiller. Signed by Gov. Abbott June 18, 2023, effective immediately. Texas Monthly (Oct 31, 2024) reported the bill was worth more than $50 million to Oncor in 2023 and that Oncor had paid $31 million since 2018 to Select Mat, a company King co-founded.',
   'legislation', '2023-06-18', 'enacted',
   'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=88R&Bill=SB1015',
   array['utilities'],
   jsonb_build_object('state','TX','level','state','session','88R','bill','SB 1015',
     'author','Phil King','house_sponsor','Spiller','signed','2023-06-18','effective','2023-06-18',
     'subjects', array['Utilities--Electric'],
     'press_context', jsonb_build_object('publication','Texas Monthly','date','2024-10-31',
       'url','https://www.texasmonthly.com/news-politics/state-senator-phil-king-oncor-select-mat/',
       'claim','>$50M value to Oncor in 2023; Oncor paid $31M since 2018 to Select Mat, co-founded by King'),
     'data_center_study', true, 'study_role','tx_sb1015')),
  ('tx-tax-code-151-359',
   'Texas Tax Code §151.359: Sales-tax exemption for property used in certain data centers (2013)',
   'Temporary state sales and use tax exemption for tangible personal property used in qualifying data centers ($200 million capital investment and 20 jobs; 10 or 15 years). Added by Acts 2013, 83rd Leg., R.S., Ch. 1274 (H.B. 1223), effective September 1, 2013; amended by Acts 2017, 85th Leg., R.S., Ch. 378 (H.B. 4038). The Comptroller estimated the data center exemptions (this section and §151.3595) would forgo more than $1.3 billion in FY2026 and $3.2 billion over FY2026–27 (Texas Tribune, Apr 8, 2026).',
   'legislation', '2013-09-01', 'enacted',
   'https://statutes.capitol.texas.gov/Docs/TX/htm/TX.151.htm#151.359',
   array['tech_ai','utilities'],
   jsonb_build_object('state','TX','level','state','statute','Tax Code §151.359',
     'enacted_by','H.B. 1223 (83R, 2013), Acts 2013 Ch. 1274','effective','2013-09-01',
     'amended_by', array['H.B. 4038 (85R, 2017), Acts 2017 Ch. 378'],
     'fiscal_estimate', jsonb_build_object('label','Comptroller estimate of forgone state sales tax (press-reported)',
       'fy2026','>$1.3B','fy2026_27','$3.2B','publication','Texas Tribune','date','2026-04-08',
       'url','https://www.texastribune.org/2026/04/08/texas-data-centers-sales-tax-break-billion-dollars/'),
     'data_center_study', true, 'study_role','tx_exemption')),
  ('tx-tax-code-151-3595',
   'Texas Tax Code §151.3595: Sales-tax exemption for property used in certain large data center projects (2015)',
   'Temporary state and local sales and use tax exemption for tangible personal property used in qualifying large data center projects ($500 million capital investment, 40 jobs, 20 MW; 20 years). Added by Acts 2015, 84th Leg., R.S., Ch. 412 (H.B. 2712), effective June 10, 2015; amended by Acts 2025, 89th Leg., R.S., Ch. 204 (H.B. 1620), effective September 1, 2025.',
   'legislation', '2015-06-10', 'enacted',
   'https://statutes.capitol.texas.gov/Docs/TX/htm/TX.151.htm#151.3595',
   array['tech_ai','utilities'],
   jsonb_build_object('state','TX','level','state','statute','Tax Code §151.3595',
     'enacted_by','H.B. 2712 (84R, 2015), Acts 2015 Ch. 412','effective','2015-06-10',
     'amended_by', array['H.B. 1620 (89R, 2025), Acts 2025 Ch. 204, eff. 2025-09-01'],
     'data_center_study', true, 'study_role','tx_exemption')),
  ('tx-gov-directive-2026-08-03',
   'Gov. Abbott directive: PUCT/ERCOT verification and audit of all data centers in the interconnection queue',
   'On August 3, 2026 Governor Greg Abbott directed the Public Utility Commission of Texas and ERCOT to conduct a comprehensive verification and audit of all data centers advancing through ERCOT''s interconnection process, to be completed before any data center project moves forward, with projects that fail PUCT/ERCOT requirements denied connection to the grid. The directive cites roughly 474 GW of interconnection requests, about 90 percent of them data centers, and builds on the June 10, 2026 directive to shield residential ratepayers from data center infrastructure costs.',
   'executive_action', '2026-08-03', 'enacted',
   'https://gov.texas.gov/news/post/governor-abbott-directs-comprehensive-data-center-audit',
   array['tech_ai','utilities'],
   jsonb_build_object('state','TX','level','state','issuer','Greg Abbott','agencies', array['PUCT','ERCOT'],
     'directive_letter_url','https://gov.texas.gov/uploads/files/press/Thomas_Gleeson_Pablo_Vegas_Data_Centers_Directive_Letter_to_PUCT_ERCOT_August_2026_.pdf',
     'related_directive','https://gov.texas.gov/news/post/governor-abbott-directs-puc-and-ercot-to-shield-texans-from-data-center-infrastructure-costs',
     'data_center_study', true, 'study_role','tx_audit')),
  ('tx-gov-directive-2026-09-21',
   'Gov. Abbott directive: TCEQ to halt data center permits pending the ERCOT and TWDB audits',
   'On September 21, 2026 Governor Greg Abbott directed the Texas Commission on Environmental Quality to halt all permits sought by data centers until ERCOT completes its audit, stating that no state agency shall move forward with regulatory approvals related to data center development until the PUCT, ERCOT and Texas Water Development Board audits supply the needed information.',
   'executive_action', '2026-09-21', 'enacted',
   'https://gov.texas.gov/news/post/governor-abbott-directs-tceq-to-halt-data-center-permits',
   array['tech_ai','utilities'],
   jsonb_build_object('state','TX','level','state','issuer','Greg Abbott','agencies', array['TCEQ'],
     'directive_letter_url','https://gov.texas.gov/uploads/files/press/TCEQ_Data_Center.pdf',
     'data_center_study', true, 'study_role','tx_permit_halt')),
  ('tx-abilene-lancium-abatement-2025',
   'City of Abilene: property-tax abatement agreements with Lancium LLC for the Stargate data center site (2025)',
   'The Abilene City Council approved the Second Amended and Restated Tax Abatement Agreement and Second Tax Abatement Agreement with Lancium, LLC and Abilene DC 1–8, LLC on February 13, 2025 (effective March 17, 2025), covering up to eight data center buildings in Reinvestment Zone RZ21-1, and on August 28, 2025 by Resolution No. 171-2025 split them into separate per-building agreements (phases 1–8). The original Lancium abatement agreements date to December 17, 2021. Business Insider reported the terms as an 85 percent abatement for ten years on a $3.5 billion project.',
   'legislation', '2025-02-13', 'enacted',
   'https://abilenetx.gov/DocumentCenter/View/39459',
   array['tech_ai'],
   jsonb_build_object('state','TX','level','municipal','body','Abilene City Council',
     'resolution','171-2025','resolution_adopted','2025-08-28',
     'agreements_approved','2025-02-13','agreements_effective','2025-03-17','original_agreements','2021-12-17',
     'beneficiaries', array['Lancium, LLC','Abilene DC 1, LLC','Abilene DC 3, LLC','Abilene DC 4, LLC','Abilene DC 5, LLC','Abilene DC 6, LLC','Abilene DC 7, LLC','Abilene DC 8, LLC'],
     'abatement_listing_url','https://abilenetx.gov/2476/Tax-Abatements',
     'terms_press', jsonb_build_object('label','abatement terms as reported by press, not read from the agreement',
       'claim','85% property-tax abatement for 10 years on a $3.5B targeted investment','publication','Business Insider','date','2025-04',
       'url','https://www.businessinsider.com/crusoes-project-stargate-data-center-tax-break-in-abilene-texas-2025-4'),
     'data_center_study', true, 'study_role','tx_abilene_abatement'));

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select t.title, t.description, t.type, t.date, t.status, t.official_url, t.sectors, t.metadata || jsonb_build_object('bill_slug', t.bill_slug)
from tx_outcomes t
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = t.bill_slug);

update policy_outcomes p
set title = t.title, description = t.description, type = t.type, date = t.date, status = t.status,
    official_url = t.official_url, sectors = t.sectors,
    metadata = p.metadata || t.metadata || jsonb_build_object('bill_slug', t.bill_slug)
from tx_outcomes t
where p.metadata->>'bill_slug' = t.bill_slug;

-- ---------------------------------------------------------------------------
-- Relationships from primary records only
-- ---------------------------------------------------------------------------

-- Lancium entity for the abatement (the ingest creates the same key if it
-- finds Lancium contributions; the key makes the two paths meet).
insert into entities (name, type, description, sectors, external_ids, metadata)
select 'Lancium LLC', 'organization',
       'Houston-based data center developer; holder of the City of Abilene Stargate-site tax abatements (2025).',
       array['tech_ai'], jsonb_build_object('internal_key','tec:contributor:LANCIUM'),
       jsonb_build_object('state','TX','data_center_study', true)
where not exists (select 1 from entities where external_ids->>'internal_key' = 'tec:contributor:LANCIUM');

create temp table tx_rels (entity_key text, bill_slug text, relationship_type text, description text, date date, source_url text) on commit drop;
insert into tx_rels values
  ('tec:filer:00036483', 'tx-89r-sb6', 'advocated_for', 'Author of SB 6 (89R), per the Texas Legislature Online bill history.', null, 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6'),
  ('tec:filer:00065996', 'tx-89r-sb6', 'advocated_for', 'Joint author of SB 6 (89R) and chair of the Senate Business & Commerce committee that reported it 10-0, per the Texas Legislature Online bill history.', null, 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6'),
  ('tec:filer:00067681', 'tx-89r-sb6', 'advocated_for', 'House sponsor of SB 6 (89R) and chair of the House State Affairs committee that reported it 12-0, per the Texas Legislature Online bill history.', null, 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6'),
  ('tec:filer:00019652', 'tx-89r-sb6', 'enabled', 'Signed SB 6 (89R) into law on June 20, 2025, effective immediately, per the Texas Legislature Online bill history.', '2025-06-20', 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB6'),
  ('tec:filer:00036483', 'tx-88r-sb1015', 'advocated_for', 'Author of SB 1015 (88R), per the Texas Legislature Online bill history.', null, 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=88R&Bill=SB1015'),
  ('tec:filer:00019652', 'tx-88r-sb1015', 'enabled', 'Signed SB 1015 (88R) into law on June 18, 2023, effective immediately, per the Texas Legislature Online bill history.', '2023-06-18', 'https://capitol.texas.gov/BillLookup/History.aspx?LegSess=88R&Bill=SB1015'),
  ('tec:filer:00019652', 'tx-gov-directive-2026-08-03', 'issued_rule', 'Issued the August 3, 2026 directive ordering the PUCT and ERCOT to verify and audit every data center in the interconnection queue before any project moves forward.', '2026-08-03', 'https://gov.texas.gov/news/post/governor-abbott-directs-comprehensive-data-center-audit'),
  ('tec:filer:00019652', 'tx-gov-directive-2026-09-21', 'issued_rule', 'Issued the September 21, 2026 directive ordering TCEQ to halt all data center permits until the ERCOT and TWDB audits are complete.', '2026-09-21', 'https://gov.texas.gov/news/post/governor-abbott-directs-tceq-to-halt-data-center-permits'),
  ('tec:contributor:LANCIUM', 'tx-abilene-lancium-abatement-2025', 'benefited', 'Named party to the City of Abilene tax abatement agreements approved February 13, 2025 and restated by Resolution No. 171-2025 (August 28, 2025).', '2025-02-13', 'https://abilenetx.gov/DocumentCenter/View/39459');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type)
select e.id, p.id, r.relationship_type, r.description, r.date, r.source_url, 'government_record'
from tx_rels r
join entities e on e.external_ids->>'internal_key' = r.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = r.bill_slug
where not exists (
  select 1 from relationships x
  where x.source_entity_id = e.id and x.target_outcome_id = p.id and x.relationship_type = r.relationship_type
);

commit;
