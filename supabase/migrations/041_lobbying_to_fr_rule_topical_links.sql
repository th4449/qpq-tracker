-- 041_lobbying_to_fr_rule_topical_links.sql
--
-- Backfill the lobbying -> regulation cross-link that the
-- federal-register.js ingestion script attempted but produced zero
-- results for. The script was matching bills_referenced against the
-- rule's RIN or FR citation. But bills_referenced almost never holds
-- those — instead it carries topical labels ("methane rule",
-- "Basel III", "prior authorization") and bill numbers ("H.R. 1",
-- "S. 1409"). This migration runs a curated topic -> regex match
-- between bills_referenced and the FR rule's title/abstract.
--
-- Conservative bias: vague single-word topics (sugar, corn, late fee)
-- are dropped. Each topic must hit a specific, contextual phrase in
-- the FR rule. Sample inspection during build flagged "late fee" ->
-- phonorecord royalty rule and "sugar" -> chlorpyrifos rule as false
-- positives; both are excluded by tightening the regex.
--
-- This produces ~13,700 lobbied_for relationships across ~744
-- distinct lobbying clients linked to ~160 distinct FR rules.

with topic_map(topic_term, kw_regex) as (values
  ('NDAA', '\mNDAA\M'),
  ('AUKUS', '\mAUKUS\M'),
  ('methane rule', '\mmethane\M'),
  ('LNG export', '\m(LNG|liquefied natural gas)\M'),
  ('Basel III', '\mBasel\s*(III|3)\M'),
  ('renewable fuel standard', '\m(RFS|renewable fuel standard)\M'),
  ('E15', '\mE15\M'),
  ('CHIPS', '\mCHIPS\s+(Act|funding|program)?\M'),
  ('prior authorization', 'prior authorization'),
  ('insulin', '\minsulin\M'),
  ('overdraft', '\moverdraft\M'),
  ('march-in', '\mmarch[- ]in\M'),
  ('1071', 'section\s+1071'),
  ('star rating', 'star rating'),
  ('TikTok', '\mTikTok\M'),
  ('Vogtle', '\mVogtle\M'),
  ('PBM', '\m(PBM|pharmacy benefit manager)\M'),
  ('grid reliability', '\mgrid reliability\M'),
  ('grid modernization', '\mgrid modernization\M'),
  ('clean energy credit', '\mclean energy (tax )?credit\M'),
  ('sugar program', '\msugar\s+(program|allocation|quota|import)\M'),
  ('sugar quota', '\msugar\s+(program|allocation|quota|import)\M'),
  ('sugar import', '\msugar\s+(program|allocation|quota|import)\M'),
  ('Farm Bill', '\m(farm bill|conservation reserve program)\M'),
  ('Medicare Advantage', '\mMedicare Advantage\M')
),
matched as (
  select distinct on (client_id, outcome_id)
    coalesce(lf.client_entity_id, lf.registrant_entity_id) as client_id,
    po.id as outcome_id,
    tm.topic_term,
    lf.id as filing_id,
    lf.source_url,
    po.date as rule_date,
    po.official_url
  from lobbying_filings lf
  cross join lateral unnest(lf.bills_referenced) as br
  join topic_map tm on lower(br) = lower(tm.topic_term)
  join policy_outcomes po on po.metadata->>'source' = 'federal_register'
    and (po.title ~* tm.kw_regex or po.description ~* tm.kw_regex)
  where coalesce(lf.client_entity_id, lf.registrant_entity_id) is not null
)
insert into relationships (
  source_entity_id, target_outcome_id, relationship_type,
  description, date, source_url, metadata
)
select
  m.client_id,
  m.outcome_id,
  'lobbied_for',
  'Lobbied on ' || m.topic_term || ' — matched LDA filing topic to Federal Register rule.',
  m.rule_date,
  coalesce(m.source_url, m.official_url),
  jsonb_build_object(
    'source', 'lobbying_topical_match_041',
    'topic_term', m.topic_term,
    'lobbying_filing_id', m.filing_id
  )
from matched m
where not exists (
  select 1 from relationships r
  where r.source_entity_id = m.client_id
    and r.target_outcome_id = m.outcome_id
    and r.relationship_type = 'lobbied_for'
);
