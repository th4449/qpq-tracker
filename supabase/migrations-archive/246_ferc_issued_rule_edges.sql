-- 246_ferc_issued_rule_edges.sql
--
-- Proofing fix, 2026-10-15. Migration 165 loaded three FERC outcomes for the
-- data center study but gave them no edge from the Commission itself: the
-- Dec 18, 2025 co-location order (EL25-49) and the Jun 18, 2026 show-cause
-- orders had no edges at all, and the RM26-4 ANOPR had only lobbied_for
-- edges. Every study outcome names its issuer, so this adds an issued_rule
-- edge from the existing "Federal Energy Regulatory Commission" entity
-- (internal_key agency:ferc) to each, citing the FERC page migration 165
-- verified. Idempotent.

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select f.id, o.id, 'issued_rule', x.description, x.date::date, x.url, 'government_record',
       jsonb_build_object('source', 'ferc', 'data_center_study', true)
from (values
  ('ferc-el25-49-colocation-order-2025-12-18', '2025-12-18',
   'Issued the order of Dec 18, 2025 in Docket EL25-49-000 (193 FERC ¶ 61,217) finding PJM''s tariff unjust and unreasonable for co-located load and directing new transmission services.',
   'https://www.ferc.gov/news-events/news/ferc-directs-nations-largest-grid-operator-create-new-rules-embrace-innovation-and'),
  ('ferc-rm26-4-large-load-anopr', '2025-10-23',
   'Opened Docket RM26-4-000 on large-load interconnection after the Secretary of Energy''s section 403 directive of Oct 23, 2025.',
   'https://www.ferc.gov/rm26-4'),
  ('ferc-large-load-show-cause-orders-2026-06-18', '2026-06-18',
   'Issued six section 206 show-cause orders on large-load interconnection to PJM, SPP, NYISO, MISO, CAISO and ISO-NE (Dockets EL26-67-000 to EL26-72-000), Jun 18, 2026.',
   'https://www.ferc.gov/news-events/news/ferc-launches-aggressive-targeted-action-speed-large-load-integration')
) as x(slug, date, description, url)
join policy_outcomes o on o.metadata->>'bill_slug' = x.slug
join entities f on f.external_ids->>'internal_key' = 'agency:ferc'
where not exists (
  select 1 from relationships r
  where r.source_entity_id = f.id and r.target_outcome_id = o.id and r.relationship_type = 'issued_rule');
