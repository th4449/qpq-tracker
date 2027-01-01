-- 105_finance_policy_events_expansion.sql
-- Stage 2, Pass 1: curated event expansion.
--
-- Promotes a curated, high-signal set of finance rulemakings and enforcement
-- actions that already live in policy_outcomes into policy_events, auto-linking
-- each via outcome_id so it inherits the existing issuing-agency / stance /
-- lobbying edges. This is a promotion of existing, already-sourced rows (each
-- carries an official_url from the Federal Register / regulations.gov ingest) —
-- not new external ingestion.
--
-- Selection (matches the design's "high-signal, well-covered" bar):
--   * financial regulators only (OCC/FDIC/SEC/CFTC/CFPB/FinCEN/Treasury/Fed)
--   * deduped to one row per rule (proposal/final/correction versions collapse)
--   * a noise blocklist drops routine notices (appraisal waivers, threshold
--     adjustments, agendas, procedure/paperwork notices)
--   * kept if finalized/enforcement, OR it already carries a stance edge, OR its
--     title matches a core capital/markets/consumer/crypto rulemaking pattern
--   * skips outcomes already promoted (the Phase 1 seeds)
--
-- Idempotent: ON CONFLICT (slug) DO NOTHING, deterministic slugs.

insert into policy_events
  (slug, event_type, regulator, title, event_date, docket_or_bill_id,
   official_url, plain_language_summary, taxonomy_slugs, outcome_id, metadata)
select
  left(trim(both '-' from regexp_replace(lower(c.title), '[^a-z0-9]+', '-', 'g')), 55)
    || '-' || lower(regexp_replace(coalesce(c.fr_num, left(c.id::text, 8)), '[^a-z0-9]+', '-', 'g')) as slug,
  c.event_type,
  c.regulator,
  c.title,
  c.date,
  coalesce(c.fr_num, c.docket_id) as docket_or_bill_id,
  c.official_url,
  c.description,
  c.taxonomy_slugs,
  c.id as outcome_id,
  jsonb_build_object('source', 'stage2_promoted_from_outcome', 'agency_id', c.agency_id)
from (
  with fin as (
    select po.id, po.title, po.type, po.status, po.date, po.official_url, po.description,
      po.metadata->>'agency_id' as agency_id,
      (po.metadata->'fr_agencies')::text as fr_agencies_txt,
      po.metadata->>'docket_id' as docket_id,
      po.metadata->>'rule_action' as rule_action, po.sectors,
      coalesce(po.metadata->>'fr_document_number', po.metadata->>'document_id', po.metadata->>'fr_doc_num') as fr_num,
      regexp_replace(lower(regexp_replace(po.title,'(reopening|correction|supplemental|proposed|final|extension of comment period|;.*)','','gi')),'\s+',' ','g') as rule_key,
      (select count(*) from relationships r where r.target_outcome_id = po.id
         and r.relationship_type not in ('issued_rule','proposed_rule')) as stance_edges
    from policy_outcomes po
    where po.type in ('regulation','enforcement')
      and (po.metadata->>'agency_id' in ('OCC','FDIC','SEC','CFTC','CFPB','FINCEN','TREAS')
           or (po.metadata->'fr_agencies')::text ilike '%federal reserve%'
           or (po.metadata->>'agency_id' is null and po.sectors && array['finance_banking','crypto','insurance']))
      and not exists (select 1 from policy_events pe where pe.outcome_id = po.id)
      and po.title !~* '(appraisal|semiannual agenda|asset-size threshold|rules of practice|exemption threshold|economic growth and regulatory|reconsiderations of value|temporary exceptions|regulation m\)|regulation z\)|meeting|information collection|privacy act|paperwork reduction|sunshine act|delegation of authority|technical amendment)'
  ),
  classified as (
    select *,
      case type when 'enforcement' then 'enforcement' else 'rulemaking' end as event_type,
      case when agency_id='OCC' then 'occ' when agency_id='FDIC' then 'fdic' when agency_id='SEC' then 'sec'
        when agency_id='CFTC' then 'cftc' when agency_id='CFPB' then 'cfpb' when agency_id='FINCEN' then 'fincen'
        when agency_id='TREAS' then 'treasury' when fr_agencies_txt ilike '%federal reserve%' then 'fed' else 'other' end as regulator,
      -- Title-first classification: a rule's subject-matter title is a more
      -- reliable sector signal than the outcome's (sometimes noisy) sector tags,
      -- so e.g. a bank capital rule is not misfiled as insurance.
      case
        when title ~* 'digital asset|virtual currency|crypto' then array['crypto']
        when title ~* 'systemically important|surcharge|g-?sib' then array['gsib']
        when title ~* 'capital rule|leverage ratio|long-term debt|resolution|liquidity|stress test|brokered deposit|deposit insurance|community reinvestment|incentive-based compensation|bank holding|safety and soundness' then array['large_bank']
        when title ~* 'swap|derivativ|commodit|security-based|broker-dealer|clearing|designated contract market' then array['broker_dealer']
        when title ~* 'hedge fund|private fund|adviser|accredited investor|exchange-traded fund|custody|safeguarding' then array['hedge_fund']
        when sectors @> array['insurance'] and title ~* 'insurance' then array['insurance']
        when sectors @> array['crypto'] then array['crypto']
        when sectors @> array['insurance'] then array['insurance']
        else array['large_bank'] end as taxonomy_slugs,
      (rule_action='finalized' or status in ('enacted','passed') or type='enforcement') as high_signal
    from fin
  ),
  ranked as (
    select *, row_number() over (partition by coalesce(nullif(rule_key,''), fr_num)
      order by (rule_action='finalized' or status in ('enacted','passed') or type='enforcement') desc, stance_edges desc, date desc nulls last) as rn
    from classified
  )
  select * from ranked
  where rn = 1 and regulator <> 'other'
    and (high_signal or stance_edges >= 1
      or title ~* '(capital rule|resolution|long-term debt|brokered deposit|systemically important|swap|hedge fund|private fund|digital asset|virtual currency|custody|money market|incentive-based compensation|climate|beneficial owner|open banking|1071|section 1033|cybersecurity|operational resilience)')
) c
on conflict (slug) do nothing;
