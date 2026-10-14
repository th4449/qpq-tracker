-- 187_pa_data_center_outcomes.sql
--
-- Pennsylvania policy outcomes for the data center study
-- (docs/reports/QPQ-Data-Center-Study.md section 6.3; ticket DC-7 PA and the
-- Pennsylvania line of DC-6 in docs/reports/WORK-PLAN.md). Primary records
-- read 2026-10-14:
--   Executive Order 2026-05, "Protecting Pennsylvania Consumers from Data
--   Center Impacts", dated August 18, 2026, "By Direction of: Josh Shapiro,
--   Governor" (pa.gov PDF, 8 pages); the Governor's press release of the
--   same day names the order number.
--   PA PUC Docket M-2025-3054271, Final Order establishing the large-load
--   model tariff framework (puc.pa.gov/pcdocs/1929842.pdf), adopted at the
--   April 30, 2026 public meeting and released May 13, 2026 per the PUC
--   press release of May 13, 2026 (tentative order Nov 24, 2025).
-- Entity key for the governor follows scripts/ingest/pa-dos-contributions.js
-- (pa_dos_candidate:josh-shapiro); the FEC contributor row that carried the
-- plain name was renamed in migration 185. Numbered 187 (185-192 reserved).

begin;

create temp table pa_people (internal_key text, name text, type text, description text, metadata jsonb) on commit drop;
insert into pa_people values
  ('pa_dos_candidate:josh-shapiro', 'Josh Shapiro', 'person', 'Governor of Pennsylvania (Democrat, 2023-); signed Executive Order 2026-05 on data center development on August 18, 2026. Principal committee: Shapiro for Pennsylvania (DOS filer 20160016).', '{"state":"PA","pa_dos_filer_ids":["20160016","2026C0403"],"pa_dos_committee":"Shapiro for Pennsylvania","pa_dos_office":"Governor of Pennsylvania (2023-)","pa_dos_party":"Democratic"}'),
  ('agency:pennsylvania-puc', 'Pennsylvania Public Utility Commission', 'government_body', 'Pennsylvania''s utility regulator (five commissioners appointed by the governor). Adopted the first-of-its-kind large-load model tariff framework (Docket M-2025-3054271) on April 30, 2026, released May 13, 2026.', '{"state":"PA","agency_url":"https://www.puc.pa.gov","docket_search":"https://www.puc.pa.gov/search/document-search/"}');

insert into entities (name, type, description, external_ids, metadata, sectors)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(p.name) and e2.type = p.type) then p.name || ' (Pennsylvania)' else p.name end,
       p.type, p.description, jsonb_build_object('internal_key', p.internal_key), p.metadata || '{"source":"migration_187","data_center_study":true}'::jsonb,
       case when p.type = 'government_body' then array['utilities','tech_ai'] else array[]::text[] end
from pa_people p
where not exists (select 1 from entities e where e.external_ids->>'internal_key' = p.internal_key);

insert into sources (title, url, publication, date, type) values
  ('Executive Order 2026-05 — Protecting Pennsylvania Consumers from Data Center Impacts', 'https://www.pa.gov/content/dam/copapwp-pagov/en/governor/documents/eo2026_05_protecting%20pennsylvania%20consumers%20from%20data%20center%20impacts_final_executed.pdf', 'Office of the Governor of Pennsylvania', '2026-08-18', 'government_record'),
  ('Governor Shapiro Signs Executive Order on Data Center Development', 'https://www.pa.gov/governor/newsroom/2026-press-releases/governor-shapiro-signs-executive-order-on-data-center-developmen', 'Office of the Governor of Pennsylvania', '2026-08-18', 'press_release'),
  ('PA PUC Final Order, Docket M-2025-3054271 — Large Load Model Tariff Framework', 'https://www.puc.pa.gov/pcdocs/1929842.pdf', 'Pennsylvania Public Utility Commission', '2026-05-13', 'government_record'),
  ('PUC Releases Final Order Establishing First-of-its-Kind Large Load Model Tariff Framework', 'https://www.puc.pa.gov/press-release/2026/puc-releases-final-order-establishing-first-of-its-kind-large-load-model-tariff-framework-05132026', 'Pennsylvania Public Utility Commission', '2026-05-13', 'press_release')
on conflict (url) do nothing;

create temp table pa_outcomes (slug text, title text, description text, type text, date date, status text, official_url text, metadata jsonb) on commit drop;
insert into pa_outcomes values
  ('pa-eo-2026-05',
   'Pennsylvania Executive Order 2026-05 — Protecting Pennsylvania Consumers from Data Center Impacts',
   'Signed by Gov. Josh Shapiro on August 18, 2026. Directs Commonwealth agencies to require data center proposals seeking state permits to comply with the Governor''s Responsible Infrastructure Development (GRID) Requirements (announced Feb 3, 2026; standards released May 27, 2026): the Department of Environmental Protection reviews permit applications only with an executed consent agreement, data center projects are removed from the PA Permit Fast Track Program, developers must pay for grid upgrades and bring or buy new power supply, nondisclosure agreements with state agencies are barred, and the computer data center sales-tax exemption is tied to GRID compliance, with annual reporting from July 1, 2027. The order recites that DEP had received permit applications for 20 proposed facilities and that 14 locations held an active certificate of exemption under Article XXIX-D of the Tax Reform Code.',
   'executive_order', '2026-08-18', 'enacted', 'https://www.pa.gov/content/dam/copapwp-pagov/en/governor/documents/eo2026_05_protecting%20pennsylvania%20consumers%20from%20data%20center%20impacts_final_executed.pdf',
   '{"state":"PA","eo_number":"2026-05","signed_by":"Josh Shapiro","press_release":"https://www.pa.gov/governor/newsroom/2026-press-releases/governor-shapiro-signs-executive-order-on-data-center-developmen","grid_requirements_announced":"2026-02-03","grid_standards_released":"2026-05-27","study_section":"6.3"}'),
  ('pa-puc-m-2025-3054271',
   'PA PUC Docket M-2025-3054271 — Large Load Model Tariff Framework (final order Apr 30, 2026)',
   'Final Order adopted at the Commission''s April 30, 2026 public meeting and released May 13, 2026 (tentative order Nov 24, 2025), establishing a model tariff framework for large electric loads (a single customer over 50 MW or 100 MW in aggregate): a "but-for" cost standard so that interconnection and system-upgrade costs caused by a large load are borne by that customer, self-construction of facilities allowed, no bring-your-own-generation mandate. Electric distribution companies file conforming tariffs in their own dockets.',
   'regulation', '2026-04-30', 'enacted', 'https://www.puc.pa.gov/pcdocs/1929842.pdf',
   '{"state":"PA","docket":"M-2025-3054271","agency":"Pennsylvania Public Utility Commission","adopted":"2026-04-30","released":"2026-05-13","tentative_order":"2025-11-24","docket_url":"https://www.puc.pa.gov/docket/M-2025-3054271","press_release":"https://www.puc.pa.gov/press-release/2026/puc-releases-final-order-establishing-first-of-its-kind-large-load-model-tariff-framework-05132026","study_section":"6.3"}');

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select o.title, o.description, o.type, o.date, o.status, o.official_url, array['tech_ai','utilities'],
       o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true, 'source', 'migration_187')
from pa_outcomes o
where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = o.slug);

update policy_outcomes p
set title = o.title, description = o.description, type = o.type, date = o.date, status = o.status, official_url = o.official_url,
    sectors = (select array_agg(distinct s) from unnest(p.sectors || array['tech_ai','utilities']) s),
    metadata = p.metadata || o.metadata || jsonb_build_object('bill_slug', o.slug, 'data_center_study', true)
from pa_outcomes o
where p.metadata->>'bill_slug' = o.slug;

create temp table pa_edges (entity_key text, slug text, relationship_type text, description text, date date, source_url text, evidence_type text) on commit drop;
insert into pa_edges values
  ('pa_dos_candidate:josh-shapiro', 'pa-eo-2026-05', 'issued_rule', 'Signed Executive Order 2026-05 on August 18, 2026 ("By Direction of: Josh Shapiro, Governor").', '2026-08-18', 'https://www.pa.gov/content/dam/copapwp-pagov/en/governor/documents/eo2026_05_protecting%20pennsylvania%20consumers%20from%20data%20center%20impacts_final_executed.pdf', 'government_record'),
  ('agency:pennsylvania-puc', 'pa-puc-m-2025-3054271', 'issued_rule', 'Final Order establishing the large-load model tariff framework, adopted April 30, 2026 and released May 13, 2026.', '2026-04-30', 'https://www.puc.pa.gov/pcdocs/1929842.pdf', 'government_record');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type)
select e.id, p.id, r.relationship_type, r.description, r.date, r.source_url, r.evidence_type
from pa_edges r
join entities e on e.external_ids->>'internal_key' = r.entity_key
join policy_outcomes p on p.metadata->>'bill_slug' = r.slug
where not exists (
  select 1 from relationships x
  where x.source_entity_id = e.id and x.target_outcome_id = p.id and x.relationship_type = r.relationship_type
);

commit;
