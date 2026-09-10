-- 154_agency_official_edges_fix.sql
--
-- Four seeded employed_by rows behind the Regulatory Capture page named the
-- wrong agency or cited Wikipedia (credibility invariant 7):
--   Scott Bessent         -> "Federal Reserve"               (Secretary of the Treasury)
--   Chris Wright          -> "Environmental Protection Agency" (Secretary of Energy)
--   Robert F. Kennedy Jr. -> FDA and CMS, twice              (Secretary of HHS, which oversees both)
--   Brian Brooks          -> OCC, cited en.wikipedia.org
-- Rendered as "Leadership" of the named agency, each read as a false claim.
-- Sources verified 2026-09-09: home.treasury.gov officials page, energy.gov
-- person page, hhs.gov leadership page, occ.gov previous-acting-comptrollers
-- biography ("served as Acting Comptroller of the Currency from May 29, 2020,
-- to January 14, 2021"). Idempotent: every statement is keyed on the wrong
-- state it corrects.

-- Bessent: Federal Reserve -> Department of the Treasury
update relationships r
   set target_entity_id = t.id,
       description = 'Secretary of the Treasury',
       source_url = 'https://home.treasury.gov/about/general-information/officials/scott-bessent',
       metadata = coalesce(r.metadata, '{}'::jsonb)
                  || '{"corrected_by":"migration 154","previous_target":"Federal Reserve"}'::jsonb
  from entities p, entities a, entities t
 where r.source_entity_id = p.id and p.type = 'person' and p.name = 'Scott Bessent'
   and r.target_entity_id = a.id and a.type = 'government_body' and a.name = 'Federal Reserve'
   and t.type = 'government_body' and t.name = 'Department of the Treasury'
   and r.relationship_type = 'employed_by';

-- Wright: Environmental Protection Agency -> Department of Energy
update relationships r
   set target_entity_id = t.id,
       description = 'Secretary of Energy',
       source_url = 'https://www.energy.gov/person/chris-wright',
       metadata = coalesce(r.metadata, '{}'::jsonb)
                  || '{"corrected_by":"migration 154","previous_target":"Environmental Protection Agency"}'::jsonb
  from entities p, entities a, entities t
 where r.source_entity_id = p.id and p.type = 'person' and p.name = 'Chris Wright'
   and r.target_entity_id = a.id and a.type = 'government_body' and a.name = 'Environmental Protection Agency'
   and t.type = 'government_body' and t.name = 'Department of Energy'
   and r.relationship_type = 'employed_by';

-- Kennedy: the FDA row becomes the HHS row; the CMS duplicate goes.
update relationships r
   set target_entity_id = t.id,
       description = 'Secretary of Health and Human Services',
       source_url = 'https://www.hhs.gov/about/leadership/index.html',
       metadata = coalesce(r.metadata, '{}'::jsonb)
                  || '{"corrected_by":"migration 154","previous_target":"Food and Drug Administration"}'::jsonb
  from entities p, entities a, entities t
 where r.source_entity_id = p.id and p.type = 'person' and p.name = 'Robert F. Kennedy Jr.'
   and r.target_entity_id = a.id and a.type = 'government_body' and a.name = 'Food and Drug Administration'
   and t.type = 'government_body' and t.name = 'Department of Health and Human Services'
   and r.relationship_type = 'employed_by';

delete from relationships r
 using entities p, entities a
 where r.source_entity_id = p.id and p.type = 'person' and p.name = 'Robert F. Kennedy Jr.'
   and r.target_entity_id = a.id and a.type = 'government_body'
   and a.name in ('Centers for Medicare and Medicaid Services', 'Centers for Medicare & Medicaid Services')
   and r.relationship_type = 'employed_by';

-- Brooks: replace the Wikipedia citation with the OCC biography.
update relationships r
   set source_url = 'https://www.occ.gov/about/who-we-are/history/previous-comptrollers/previous-acting-comptrollers/bio-brian-brooks.html',
       metadata = coalesce(r.metadata, '{}'::jsonb)
                  || '{"corrected_by":"migration 154","previous_source":"en.wikipedia.org"}'::jsonb
  from entities p
 where r.source_entity_id = p.id and p.type = 'person' and p.name = 'Brian Brooks'
   and r.relationship_type = 'employed_by'
   and r.source_url like '%wikipedia.org%';
