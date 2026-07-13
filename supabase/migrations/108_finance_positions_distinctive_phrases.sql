-- 108_finance_positions_distinctive_phrases.sql
-- Stage 2, Pass 3 (supplement): positions for events whose topic phrase is
-- distinctive enough that a finance-sector filter is unnecessary and would only
-- drop legitimate but un-tagged lobbyists (e.g. Managed Funds Association,
-- KeyCorp). Restricted to organization/pac clients on very specific phrases,
-- so precision stays high. Same citation + inference-tag discipline as 107.

insert into policy_positions
  (policy_event_id, entity_id, position, evidence_type, evidence_url, evidence_date, taxonomy_slug, metadata)
select distinct on (pe.id, lf.client_entity_id)
  pe.id, lf.client_entity_id, 'unknown', 'lobbying_disclosure', lf.source_url,
  make_date(coalesce(lf.filing_year, 2020), 1, 1), (pe.taxonomy_slugs)[1],
  jsonb_build_object('match', 'lobbying_topical_phrase', 'phrase', m.phrase, 'editorial_inference', true)
from (values
  ('private fund adviser', '%private fund advisers%'),
  ('resolution plan',      '%resolution plans required%'),
  ('security-based swap',  '%security-based swap%')
) as m(phrase, title_pattern)
join policy_events pe on pe.title ilike m.title_pattern
join lobbying_filings lf
  on lf.specific_issues ilike '%' || m.phrase || '%'
  and lf.client_entity_id is not null
  and lf.source_url is not null
join entities e on e.id = lf.client_entity_id and e.type in ('organization','pac')
order by pe.id, lf.client_entity_id, lf.filing_year desc nulls last
on conflict (policy_event_id, entity_id, evidence_url) do nothing;
