-- 107_finance_policy_positions_from_lobbying.sql
-- Stage 2, Pass 3: record entity positions on policy events from the lobbying
-- data already in the database (the sanctioned migration-041 topical-match
-- pattern), with each position cited to the real Senate LDA filing.
--
-- Precision guardrails (this data is public-facing):
--   * only DISTINCTIVE topic phrases (a phrase generic enough to appear in
--     multi-issue filings is excluded);
--   * the lobbying client must ALSO carry a finance sector tag, which removes
--     multi-issue non-finance lobbyists (clean power, tax-reform groups) that
--     merely mention the phrase in a long specific_issues blob;
--   * one position per (event, client), evidenced by that client's latest
--     matching filing URL;
--   * position = 'unknown' (a lobbying disclosure shows engagement, not a
--     stated support/oppose direction — we do not infer direction);
--   * metadata flags this as an editorial topical inference, per credibility
--     invariant 3 (no relationship without a citation or an inference tag).
--
-- Idempotent via the (policy_event_id, entity_id, evidence_url) unique key.

insert into policy_positions
  (policy_event_id, entity_id, position, evidence_type, evidence_url, evidence_date, taxonomy_slug, metadata)
select distinct on (pe.id, lf.client_entity_id)
  pe.id,
  lf.client_entity_id,
  'unknown',
  'lobbying_disclosure',
  lf.source_url,
  make_date(coalesce(lf.filing_year, 2020), 1, 1),
  (pe.taxonomy_slugs)[1],
  jsonb_build_object('match', 'lobbying_topical_phrase', 'phrase', m.phrase, 'editorial_inference', true)
from (values
  ('basel iii',                  'basel-iii-endgame-proposal'),
  ('volcker',                    'volcker-covered-funds-amendments-2020'),
  ('private fund adviser',       'sec-private-fund-advisers-2023'),
  ('community reinvestment',     'cra-modernization-2023'),
  ('resolution plan',            'fdic-idi-resolution-rule-2024'),
  ('long-term debt requirement', 'long-term-debt-requirements-for-large-bank-holding-comp-2023-26202')
) as m(phrase, slug)
join policy_events pe on pe.slug = m.slug
join lobbying_filings lf
  on lf.specific_issues ilike '%' || m.phrase || '%'
  and lf.client_entity_id is not null
  and lf.source_url is not null
join entities e
  on e.id = lf.client_entity_id
  and e.sectors && array['finance_banking','crypto','insurance']
order by pe.id, lf.client_entity_id, lf.filing_year desc nulls last
on conflict (policy_event_id, entity_id, evidence_url) do nothing;
