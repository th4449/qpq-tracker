-- 164_data_center_hr9340_positions_and_turbine_rule.sql
--
-- Ticket DC-6, second pass (after 163 ran, federal-register.js created the
-- EPA turbine final rule row, and congress-votes.js --direct loaded H.R.
-- 9340 with its House roll 312 and Senate cloture vote 254 on 2026-10-14).
--
--   1. Tag the EPA "New Source Performance Standards Review for Stationary
--      Combustion Turbines and Stationary Gas Turbines" final rule
--      (2026-01-15, 91 FR 1910, FR doc 2026-00677) and its July 2026
--      correction as enacted data-center outcomes.
--   2. Tag the H.R. 9340 outcome for the sector pages and record the three
--      industry positions on it that are on the record:
--        Microsoft endorsed the bill ("important step") and Google called it
--        a "positive step" (E&E News, July 2026); the Data Center Coalition
--        backed the original bill and then objected that the committee's
--        narrowed version "single[s] out the data center industry" (E&E
--        News, July 22, 2026).
--      Each edge cites the article; no edge claims lobbying that is not on
--      the LDA record.
-- Idempotent.

-- 1. EPA turbine rule
update policy_outcomes
set status = 'enacted',
    sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object(
      'data_center_study', true,
      'study_note', 'Final rule of January 15, 2026 (91 FR 1910) revising NSPS for stationary combustion turbines; adds a conditional "nonroad engine" path for certified data-center turbines. The 2024 proposal and 2025 reopening are separate rows.')
where metadata->>'fr_document_number' in ('2026-00677', '2026-14371')
  and (metadata->>'data_center_study') is null;

-- 2. H.R. 9340 sector tag
update policy_outcomes
set sectors = (select array(select distinct unnest(sectors || array['tech_ai','utilities']))),
    metadata = metadata || jsonb_build_object('data_center_study', true)
where metadata->>'bill_slug' = 'hr9340-119'
  and (metadata->>'data_center_study') is null;

-- 2b. Positions on H.R. 9340. Pick, for each company, the organization row
-- with the most relationships so the edge lands on the profile readers use.
with target as (
  select id from policy_outcomes where metadata->>'bill_slug' = 'hr9340-119'
),
picks as (
  select 'Microsoft' as who, 'advocated_for' as rel,
         'Endorsed H.R. 9340, calling it an "important step" (E&E News, July 2026). Microsoft had signed the voluntary Ratepayer Protection Pledge the bill codifies.' as descr,
         'https://www.eenews.net/articles/lawmakers-companies-tread-carefully-on-data-center-energy-bill/' as url,
         (select e.id from entities e where e.type = 'organization' and e.name in ('Microsoft', 'Microsoft Corp', 'MICROSOFT CORPORATION')
            order by (select count(*) from relationships r where r.source_entity_id = e.id or r.target_entity_id = e.id) desc limit 1) as eid
  union all
  select 'Google', 'advocated_for',
         'Called H.R. 9340 a "positive step" (E&E News, July 2026). Google had signed the voluntary Ratepayer Protection Pledge the bill codifies.',
         'https://www.eenews.net/articles/lawmakers-companies-tread-carefully-on-data-center-energy-bill/',
         (select e.id from entities e where e.type = 'organization' and e.name in ('Google', 'Alphabet/Google', 'GOOGLE LLC', 'Alphabet')
            order by (select count(*) from relationships r where r.source_entity_id = e.id or r.target_entity_id = e.id) desc limit 1)
  union all
  select 'Data Center Coalition', 'advocated_for',
         'Backed the original H.R. 9340; after the Energy and Commerce Committee narrowed it to data centers, president Josh Levi objected that the bill "single[s] out the data center industry" (E&E News, July 22, 2026). DCC reported $1.45M of LDA lobbying in 2025 and $1.30M in the first half of 2026, all issues.',
         'https://www.eenews.net/articles/data-center-lobby-grumbles-about-reworked-ratepayer-protection-act-2/',
         '5805802c-6ade-4964-b40a-1bce7c8b86b5'::uuid
)
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata)
select p.eid, t.id, p.rel, p.descr, '2026-07-22', p.url,
       jsonb_build_object('source', 'press_statement', 'data_center_study', true, 'position_holder', p.who)
from picks p cross join target t
where p.eid is not null
  and not exists (
    select 1 from relationships r
    where r.source_entity_id = p.eid and r.target_outcome_id = t.id and r.relationship_type = p.rel);
