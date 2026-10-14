-- 163_data_center_federal_outcomes.sql
--
-- Ticket DC-6 (docs/reports/WORK-PLAN.md, "Study — Data center money and
-- policy"). The Federal Register feed had already created rows for the two
-- executive orders and the EPA permitting documents that the data center
-- study (docs/reports/QPQ-Data-Center-Study.md §6.1) turns on, but left
-- them untagged, with status 'introduced', and with no edge to any payer.
-- This migration:
--   1. Marks the orders enacted (an executive order takes effect on signing),
--      stores the EO number and signing date, and tags sectors so the
--      sector pages can find them.
--   2. Tags the EPA on-site-generation permitting documents and the
--      Ratepayer Protection Pledge proclamation the same way.
--   3. Adds lobbied_for edges from every LDA client whose filing names
--      E.O. 14318 or E.O. 14365 in its specific-issues text (Oracle,
--      Anthropic, Business Roundtable, …), each citing the filing URL.
--      These are "lobbied on this order" edges, not endorsements; the
--      description says so.
--   4. Adds one advocated_for edge from Leading the Future to E.O. 14365,
--      citing the super PAC's own stated goal of a national framework that
--      pre-empts state-by-state AI rules (Axios, May 8, 2026).
--
-- Verified 2026-10-14 against the Federal Register API:
--   E.O. 14365 "Ensuring a National Policy Framework for Artificial
--   Intelligence", signed 2025-12-11, published 2025-12-16, 90 FR 58499,
--   FR doc 2025-23092.
--   E.O. 14318 "Accelerating Federal Permitting of Data Center
--   Infrastructure", signed 2025-07-23, published 2025-07-28, 90 FR 35385,
--   FR doc 2025-14212.
--   EPA "New Source Performance Standards Review for Stationary Combustion
--   Turbines and Stationary Gas Turbines", final rule 2026-01-15, 91 FR 1910,
--   FR doc 2026-00677 (row created by federal-register.js if absent; this
--   migration only tags it when present).
-- Idempotent: every statement is a no-op on re-run.

begin;

-- ── 1. Executive orders ─────────────────────────────────────────────────
update policy_outcomes
set type = 'executive_order',
    status = 'enacted',
    sectors = (select array(select distinct unnest(sectors || array['tech_ai']))),
    metadata = metadata || jsonb_build_object(
      'eo_number', 14365,
      'signing_date', '2025-12-11',
      'fr_citation', '90 FR 58499',
      'data_center_study', true,
      'study_note', 'Created the DOJ AI Litigation Task Force and conditioned BEAD funds on state AI laws after Congress twice refused to pre-empt them (Senate 99-1, July 1, 2025; FY2026 NDAA). Carves out AI compute and data-center infrastructure from its own scope.')
where id = '978a2dda-72cb-4a36-8536-4f5cbc6ff588'
  and (metadata->>'eo_number') is null;

update policy_outcomes
set type = 'executive_order',
    status = 'enacted',
    sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'eo_number', 14318,
      'signing_date', '2025-07-23',
      'fr_citation', '90 FR 35385',
      'data_center_study', true,
      'study_note', 'NEPA categorical exclusions, federal land and Commerce financing for data centers above 100 MW or $500M; issued with the AI Action Plan. DOE opened Idaho, Oak Ridge, Paducah and Savannah River to private AI campuses the next day.')
where id = '692c847e-762f-4851-9462-75af3725eeff'
  and (metadata->>'eo_number') is null;

-- ── 2. EPA on-site generation permitting and the Pledge ─────────────────
-- Ratepayer Protection Pledge proclamation (FR 2026-04645, 2026-03-09)
update policy_outcomes
set status = 'enacted',
    sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'data_center_study', true,
      'study_note', 'Voluntary pledge signed at the White House on March 4, 2026 by Amazon, Google, Meta, Microsoft, OpenAI, Oracle and xAI to "build, bring, or buy" power and pay for grid upgrades; no enforcement. H.R. 9340 later codified it as a standard states must "consider".')
where id = 'e2c8648d-8c49-4443-945e-7acfad2f5ef7'
  and (metadata->>'data_center_study') is null;

-- Begin Actual Construction in NSR (proposed, 2026-05-13, 91 FR 26958)
update policy_outcomes
set sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'data_center_study', true,
      'study_note', 'Would let a source begin construction of non-emitting components before its Clean Air Act permit issues; the industry use case is data center campuses with on-site gas generation.')
where id = '9df71c03-bbb0-4330-99e6-b1ec3596b1a4'
  and (metadata->>'data_center_study') is null;

-- Minor NSR public participation (proposed, regulations.gov, 2026-07-07)
update policy_outcomes
set sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'data_center_study', true,
      'study_note', 'Would drop the mandatory public-comment step for minor-source air permits, the permit class under which most data center backup and self-generation turbines are approved.')
where id = '5742be78-992e-4e54-8142-bc46085772fe'
  and (metadata->>'data_center_study') is null;

-- NSPS stationary combustion turbines: the 2024 proposal, the 2025
-- reopening, and (if the feed has created it) the 2026-01-15 final rule.
update policy_outcomes
set sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'data_center_study', true,
      'study_note', 'New Source Performance Standards for stationary combustion turbines; the final rule of January 15, 2026 (91 FR 1910) added a conditional "nonroad engine" path for certified data-center turbines.')
where (id in ('aa00653f-fe0e-43cc-bdf4-42a308f967e4', 'd28dcb2f-6193-45ce-9cac-5472b6cca23c')
       or metadata->>'fr_document_number' in ('2026-00677', '2026-14371'))
  and (metadata->>'data_center_study') is null;

-- ── 3. lobbied_for edges from filings that cite the orders by number ────
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata)
select distinct on (lf.client_entity_id, lf.filing_uuid)
  lf.client_entity_id,
  '692c847e-762f-4851-9462-75af3725eeff'::uuid,
  'lobbied_for',
  'Lobbied on E.O. 14318 (Accelerating Federal Permitting of Data Center Infrastructure): the client''s LDA filing for ' || lf.filing_period || ' ' || lf.filing_year || ' names the order in its specific issues. Filing amount covers every issue on the filing.',
  case
    when lf.filing_period like '1st%' then make_date(lf.filing_year, 3, 31)
    when lf.filing_period like '2nd%' then make_date(lf.filing_year, 6, 30)
    when lf.filing_period like '3rd%' then make_date(lf.filing_year, 9, 30)
    else make_date(lf.filing_year, 12, 31) end,
  lf.source_url,
  jsonb_build_object('source', 'lda_specific_issues', 'filing_uuid', lf.filing_uuid, 'cites', 'E.O. 14318', 'data_center_study', true, 'methodology_label', 'lobbying client spend on a filing that names the order (LDA)')
from lobbying_filings lf
where lf.client_entity_id is not null
  and lf.specific_issues ilike '%14318%'
  and not exists (
    select 1 from relationships r
    where r.source_entity_id = lf.client_entity_id
      and r.target_outcome_id = '692c847e-762f-4851-9462-75af3725eeff'
      and r.metadata->>'filing_uuid' = lf.filing_uuid);

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata)
select distinct on (lf.client_entity_id, lf.filing_uuid)
  lf.client_entity_id,
  '978a2dda-72cb-4a36-8536-4f5cbc6ff588'::uuid,
  'lobbied_for',
  'Lobbied on E.O. 14365 (Ensuring a National Policy Framework for Artificial Intelligence): the client''s LDA filing for ' || lf.filing_period || ' ' || lf.filing_year || ' names the order in its specific issues. Filing amount covers every issue on the filing.',
  case
    when lf.filing_period like '1st%' then make_date(lf.filing_year, 3, 31)
    when lf.filing_period like '2nd%' then make_date(lf.filing_year, 6, 30)
    when lf.filing_period like '3rd%' then make_date(lf.filing_year, 9, 30)
    else make_date(lf.filing_year, 12, 31) end,
  lf.source_url,
  jsonb_build_object('source', 'lda_specific_issues', 'filing_uuid', lf.filing_uuid, 'cites', 'E.O. 14365', 'data_center_study', true, 'methodology_label', 'lobbying client spend on a filing that names the order (LDA)')
from lobbying_filings lf
where lf.client_entity_id is not null
  and (lf.specific_issues ilike '%14365%' or lf.specific_issues ilike '%National Policy Framework for Artificial%')
  and not exists (
    select 1 from relationships r
    where r.source_entity_id = lf.client_entity_id
      and r.target_outcome_id = '978a2dda-72cb-4a36-8536-4f5cbc6ff588'
      and r.metadata->>'filing_uuid' = lf.filing_uuid);

-- ── 4. Leading the Future → E.O. 14365 ──────────────────────────────────
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata)
select e.id, '978a2dda-72cb-4a36-8536-4f5cbc6ff588'::uuid, 'advocated_for',
  'Editorial inference, sourced: the super PAC''s stated purpose is a "national regulatory framework" for AI that avoids state-by-state rules, the policy the order pursues through DOJ litigation and funding conditions. The PAC did not lobby the White House on the record; this edge records the alignment of its announced goal with the order.',
  '2026-05-08',
  'https://www.axios.com/2026/05/08/ai-super-pac-endorsement-democrats',
  jsonb_build_object('source', 'editorial_inference', 'data_center_study', true)
from entities e
where e.metadata->>'fec_committee_id' = 'C00916114'
  and not exists (
    select 1 from relationships r
    where r.source_entity_id = e.id and r.target_outcome_id = '978a2dda-72cb-4a36-8536-4f5cbc6ff588' and r.relationship_type = 'advocated_for');

commit;
