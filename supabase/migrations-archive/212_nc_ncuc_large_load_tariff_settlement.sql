-- 212_nc_ncuc_large_load_tariff_settlement.sql
--
-- Ticket DC-6, North Carolina (docs/reports/WORK-PLAN.md, "Study — Data
-- center money and policy"). The Duke Energy large load (data center)
-- tariff settlement now before the North Carolina Utilities Commission.
--
-- NEGATIVE FINDING. There is no NCUC order of October 7, 2026 approving
-- a large-load settlement. Checked 2026-10-15 against the live NCUC
-- docket listings (starw1.ncuc.gov):
--   Docket E-7, Sub 1329 (DEC rate case and PBR application,
--     DocketId d316f3c5-2f78-4b6b-9a73-377eca83b980, 452 documents)
--   Docket E-2, Sub 1380 (DEP rate case and PBR application,
--     DocketId 3e964fde-0a73-4c6d-a701-87d81e830304, 342 documents)
-- The last Commission orders in either docket are procedural (Order
-- Granting Further Extension of Time to File Reply Comments, Oct 1,
-- 2026). What happened on October 6, 2026 is a FILING: Duke Energy
-- Carolinas and Duke Energy Progress filed the "Agreement and Stipulation
-- of Settlement on Large Load Tariff" in both dockets (press coverage of
-- October 7 reported the filing). The newest document in either docket
-- is Walmart's Oct 12, 2026 motion for leave to file supplemental
-- comments. Duke's Oct 7 news release says the Commission's decision is
-- "expected by mid-November". This row therefore records the settlement
-- as a pending regulatory outcome (status 'pending'), with no
-- issued_rule edge and no 'benefited' edge until the Commission rules.
--
-- Settlement terms verified in the filed PDF (ViewFile Id
-- d99c2303-cda7-44f5-8a0b-02ff74c60a90, 25 pp., filed Oct 6, 2026):
--   Stipulating parties: DEC, DEP, the Public Staff, Amazon Data
--     Services, Inc., Andale LLC, CIGFUR II and III, U.S. Department of
--     Defense and all other Federal Executive Agencies, Google LLC,
--     Microsoft Corporation. (Duke's news release also lists Meta; Meta
--     is NOT a signatory to the filed settlement, so it gets no edge.)
--   Applicability: LAs/ESAs executed on and after June 1, 2026 for
--     customers with (a) contract demand >= 50 MW and expected 12-month
--     load factor >= 80%, or (b) contract demand >= 150 MW at any load
--     factor. Service on Schedule HLF.
--   Dedicated facilities: advance funds equal to estimated cost as CIAC
--     within 60 days of the LA. Transmission network upgrades: letter of
--     credit equal to estimated cost within 60 days of the ESA.
--   Minimum term: < 100 MW, greater of 10 years or 5 years plus ramp;
--     >= 100 MW, greater of 15 years or 10 years plus ramp.
--   Minimum billing demand 75% of contract demand. Notice for
--     termination/reduction: 24 months (< 250 MW), 36 (250-499 MW),
--     48 (>= 500 MW). Liquidated damages and security equal to them.
--   Reliability: interruptibility of 95% of load up to 50 h/yr or 50% up
--     to 100 h/yr during ramp plus one year (max 6 h/day, uncompensated).
--   Duke to file a report on network-upgrade direct-assignment
--     methodologies in Docket E-100, Sub 208 within 12 months of approval.
--   Tariff sheets: "Effective for service rendered on and after
--     January 1, 2027".
--
-- Edges: commented_on (party of record that signed and asked the
-- Commission to approve the settlement) for the stipulating parties that
-- already exist as entities, plus the Public Staff, created here as a
-- government_body. Duke's two utilities have no separate rows; the edge
-- goes to the existing Duke Energy parent row and says so. Andale LLC
-- and CIGFUR have no rows and are not created. Idempotent.

begin;

insert into sources (title, url, publication, date, type) values
  ('Agreement and Stipulation of Settlement on Large Load Tariff, Docket Nos. E-7, Sub 1329 and E-2, Sub 1380 (filed Oct. 6, 2026)', 'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90', 'North Carolina Utilities Commission (filing by Duke Energy Carolinas and Duke Energy Progress)', '2026-10-06', 'government_record'),
  ('Docket E-7, Sub 1329 documents (Duke Energy Carolinas rate case and PBR application)', 'https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=d316f3c5-2f78-4b6b-9a73-377eca83b980', 'North Carolina Utilities Commission', '2026-10-12', 'government_record'),
  ('Docket E-2, Sub 1380 documents (Duke Energy Progress rate case and PBR application)', 'https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=3e964fde-0a73-4c6d-a701-87d81e830304', 'North Carolina Utilities Commission', '2026-10-12', 'government_record'),
  ('Duke Energy protects customers from data center costs', 'https://news.duke-energy.com/releases/duke-energy-protects-customers-from-data-center-costs', 'Duke Energy News Center', '2026-10-07', 'press_release')
on conflict (url) do nothing;

-- 1. The Public Staff (statutory consumer advocate before the NCUC).
insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Public Staff - North Carolina Utilities Commission', 'government_body',
       'The independent North Carolina state agency that represents the using and consuming public in proceedings before the North Carolina Utilities Commission (N.C.G.S. 62-15). Lead stipulating party with Duke Energy Carolinas and Duke Energy Progress on the large load tariff settlement filed October 6, 2026 in Dockets E-7, Sub 1329 and E-2, Sub 1380.',
       jsonb_build_object('internal_key', 'agency:nc-public-staff'),
       '{"state":"NC","agency_url":"https://www.ncuc.gov/","source":"migration_212"}'::jsonb,
       array['utilities']
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = 'agency:nc-public-staff');

-- 2. The outcome (keyed by metadata.bill_slug).
create temp table nc_rows (
  bill_slug text primary key, title text, description text, type text, date date, status text, official_url text, sectors text[], metadata jsonb
) on commit drop;

insert into nc_rows values
  ('nc-ncuc-e7-sub1329-large-load-tariff-settlement-2026-10-06',
   'Duke Energy large load (data center) tariff settlement filed with the NC Utilities Commission, pending (Dockets E-7, Sub 1329 and E-2, Sub 1380)',
   'On October 6, 2026 Duke Energy Carolinas and Duke Energy Progress filed with the North Carolina Utilities Commission an Agreement and Stipulation of Settlement on Large Load Tariff, signed with the Public Staff, Amazon Data Services, Andale LLC, the Carolina Industrial Group for Fair Utility Rates II and III, the U.S. Department of Defense and other federal agencies, Google and Microsoft. The proposed tariff applies to service agreements signed on or after June 1, 2026 by customers of 50 MW or more at an 80% or higher load factor, or of 150 MW or more at any load factor: dedicated facilities paid up front as a contribution in aid of construction, a letter of credit for transmission network upgrades, minimum contract terms of 10 to 15 years, minimum billing at 75% of contract demand, 24- to 48-month exit notice with liquidated damages, and interruptibility during the load ramp. It would be effective for service on and after January 1, 2027. The Commission had not ruled as of October 15, 2026; no order approving the settlement exists yet.',
   'regulation', '2026-10-06', 'pending',
   'https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=d316f3c5-2f78-4b6b-9a73-377eca83b980',
   array['tech_ai','utilities'],
   jsonb_build_object('level','state','state','NC','agency','North Carolina Utilities Commission',
     'dockets', jsonb_build_array('E-7, Sub 1329','E-2, Sub 1380'),
     'docket_urls', jsonb_build_object(
        'E-7, Sub 1329','https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=d316f3c5-2f78-4b6b-9a73-377eca83b980',
        'E-2, Sub 1380','https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=3e964fde-0a73-4c6d-a701-87d81e830304'),
     'settlement_filed','2026-10-06',
     'settlement_url','https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90',
     'commission_order', jsonb_build_object('exists', false, 'checked', '2026-10-15',
        'note', 'No NCUC order of Oct 7, 2026 (or any later date) on the settlement; latest Commission orders in both dockets are procedural (Oct 1, 2026). Duke''s Oct 7 release says a decision is expected by mid-November.'),
     'stipulating_parties', jsonb_build_array('Duke Energy Carolinas, LLC','Duke Energy Progress, LLC','Public Staff - North Carolina Utilities Commission','Amazon Data Services, Inc.','Andale LLC','Carolina Industrial Group for Fair Utility Rates II and III','United States Department of Defense and all other Federal Executive Agencies','Google LLC','Microsoft Corporation'),
     'press_release_discrepancy','Duke''s Oct 7, 2026 release lists Meta among parties; Meta is not a signatory to the filed settlement.',
     'key_terms', jsonb_build_object(
        'applicability','ESAs/LAs executed on or after 2026-06-01; contract demand >= 50 MW with >= 80% expected load factor, or >= 150 MW at any load factor',
        'rate_schedule','HLF',
        'dedicated_facilities','advance CIAC equal to estimated cost within 60 days of LA',
        'network_upgrades','letter of credit equal to estimated cost within 60 days of ESA',
        'min_term','< 100 MW: greater of 10 yrs or 5 yrs + ramp; >= 100 MW: greater of 15 yrs or 10 yrs + ramp',
        'min_billing_demand_pct',75,
        'notice_months', jsonb_build_object('below_250_mw',24,'250_to_499_mw',36,'500_mw_plus',48),
        'reliability','interruptible 95% of load up to 50 h/yr or 50% up to 100 h/yr for ramp + 1 yr, max 6 h/day',
        'network_upgrade_methodology_report','within 12 months of approval, in Docket E-100, Sub 208',
        'tariff_effective','service on and after 2027-01-01'),
     'data_center_study', true, 'study_role','nc_large_load_tariff'));

update policy_outcomes p
set title = f.title, description = f.description, type = f.type, date = f.date, status = f.status, official_url = f.official_url,
    sectors = (select array(select distinct unnest(coalesce(p.sectors, '{}') || f.sectors))),
    metadata = coalesce(p.metadata, '{}'::jsonb) || f.metadata
from nc_rows f where p.metadata->>'bill_slug' = f.bill_slug;

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select f.title, f.description, f.type, f.date, f.status, f.official_url, f.sectors, f.metadata || jsonb_build_object('bill_slug', f.bill_slug)
from nc_rows f where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = f.bill_slug);

-- 3. Edges. Entities are looked up by internal_key.
create temp table nc_edges (internal_key text, relationship_type text, description text, source_url text) on commit drop;

insert into nc_edges values
  ('org_duke_energy', 'commented_on',
   'Through its subsidiaries Duke Energy Carolinas, LLC and Duke Energy Progress, LLC (the applicants in Dockets E-7, Sub 1329 and E-2, Sub 1380), filed the Agreement and Stipulation of Settlement on Large Load Tariff on October 6, 2026 and asked the Commission to approve it. Pending; no Commission order yet.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90'),
  ('agency:nc-public-staff', 'commented_on',
   'Stipulating party: signed the October 6, 2026 large load tariff settlement with Duke Energy Carolinas and Duke Energy Progress and asked the Commission to approve it.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90'),
  ('company_ticker_AMZN', 'commented_on',
   'Stipulating party as Amazon Data Services, Inc.: signed the October 6, 2026 large load tariff settlement in Dockets E-7, Sub 1329 and E-2, Sub 1380 and asked the Commission to approve it.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90'),
  ('org_google', 'commented_on',
   'Stipulating party as Google LLC: signed the October 6, 2026 large load tariff settlement in Dockets E-7, Sub 1329 and E-2, Sub 1380 and asked the Commission to approve it.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90'),
  ('company_ticker_MSFT', 'commented_on',
   'Stipulating party as Microsoft Corporation: signed the October 6, 2026 large load tariff settlement and asked the Commission to approve it. Microsoft''s June 8, 2026 motion asked the Commission to address the large load tariff in a separate docket.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90'),
  ('agency:dod', 'commented_on',
   'Stipulating party as the United States Department of Defense and all other Federal Executive Agencies: signed the October 6, 2026 large load tariff settlement and asked the Commission to approve it.',
   'https://starw1.ncuc.gov/NCUC/ViewFile.aspx?Id=d99c2303-cda7-44f5-8a0b-02ff74c60a90');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, o.id, x.relationship_type, x.description, '2026-10-06', x.source_url, 'government_record',
       jsonb_build_object('source', 'ncuc_docket', 'dockets', 'E-7, Sub 1329; E-2, Sub 1380', 'role', 'stipulating_party', 'migration', '212', 'data_center_study', true)
from nc_edges x
join entities e on e.external_ids->>'internal_key' = x.internal_key
join policy_outcomes o on o.metadata->>'bill_slug' = 'nc-ncuc-e7-sub1329-large-load-tariff-settlement-2026-10-06'
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = o.id and r.relationship_type = x.relationship_type);

do $$
declare n integer;
begin
  select count(*) into n from relationships r
  join policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'bill_slug' = 'nc-ncuc-e7-sub1329-large-load-tariff-settlement-2026-10-06';
  if n < 6 then
    raise exception 'expected 6 stipulating-party edges on the NC large load settlement, found %', n;
  end if;
end $$;

commit;
