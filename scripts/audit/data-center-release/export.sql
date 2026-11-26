-- One read-only MVCC snapshot for all tables and the expected study totals.
-- Invoke with psql -X -qAt -v ON_ERROR_STOP=1 -f <this file>.
begin transaction isolation level repeatable read read only;

with computed as (
  select public.get_data_center_study_compute() as payload
)
select jsonb_build_object('table', 'context', 'data', jsonb_build_object(
 'totals', computed.payload->'totals',
 'scope', jsonb_build_object(
  'read_at', transaction_timestamp(),
  'cache_refreshed_at', case
    when (c.payload - 'generated_at') = (computed.payload - 'generated_at') then c.refreshed_at
  end,
  'methodology_version', '2026-11-26.1',
  'window_start_inclusive', '2023-01-01',
  'window_end', 'latest date in the selected rows visible to this snapshot',
  'contribution_scope', 'Tracked all-issue contributions by selected companies and PACs in 16 states',
  'lobbying_scope', 'Whole-filing client amounts on loaded filings since 2023 mentioning data centers',
  'vote_scope', 'Loaded member rows; coverage varies by roll and jurisdiction'
)))
from computed left join public.data_center_study_cache c on c.id = 1;

-- Only explicit public locators and reporting details are exported. The
-- ingestion metadata can contain contact details outside the study scope.
with tx as (
  select id, donor_id, recipient_id, family, st, date, amount::text as amount, source, source_url,
         type as stored_type, metadata->>'reported_by' as reporting_side,
         case
           when exclusion_reason in ('internal_transfer','tracked_payer_as_recipient') then exclusion_reason
           when type in ('independent_expenditure','electioneering_communication') then type
           when amount < 0 then 'negative_adjustment'
           when type in ('corporate','pac') then type || '_contribution'
           else 'unclassified_contribution'
         end as money_type,
         coalesce(metadata->>'purpose_evidence_id', '') as purpose_evidence_id,
         coalesce(metadata->>(source || '_transaction_id'), metadata->>(source || '_tran_id'),
                  metadata->>(source || '_row_key'), metadata->>'tec_contribution_id') as source_row_key,
         coalesce(metadata->>(source || '_report_guid'), metadata->>(source || '_report_id'),
                  metadata->>(source || '_filing_id'), metadata->>(source || '_report_no'),
                  metadata->>'tec_report_id') as filing_id,
         coalesce(metadata->>(source || '_report_version'), metadata->>(source || '_amend_id'),
                  metadata->>(source || '_submitted')) as filing_version,
         coalesce(metadata->>(source || '_recipient_committee_id'), metadata->>(source || '_recipient_committee'),
                  case when metadata->>'reported_by' = 'recipient'
                       then coalesce(metadata->>(source || '_filer_id'), metadata->>(source || '_filer_entity_id'))
                  end) as reported_recipient_account,
         metadata->>(source || '_filer_name') as reported_filer_name,
         metadata->>'superseded_filing' as superseded_filing,
         metadata->>(source || '_efile_twin_transaction_id') as mirror_source_row_key,
         exclusion_reason
  from public.data_center_study_transaction_scope
)
select jsonb_build_object('table', 'transactions', 'data', coalesce(jsonb_agg(to_jsonb(tx) order by id), '[]')) from tx;

with filings as (
  select distinct source, source_url, metadata->>'reported_by' as reporting_side,
         coalesce(metadata->>(source || '_report_guid'), metadata->>(source || '_report_id'),
                  metadata->>(source || '_filing_id'), metadata->>(source || '_report_no'),
                  metadata->>'tec_report_id') as filing_id,
         coalesce(metadata->>(source || '_report_version'), metadata->>(source || '_amend_id'),
                  metadata->>(source || '_submitted')) as filing_version,
         metadata->>'superseded_filing' as superseded_filing
  from public.data_center_study_transaction_scope
)
select jsonb_build_object('table', 'filings', 'data',
         coalesce(jsonb_agg(to_jsonb(filings) order by to_jsonb(filings)::text), '[]'))
from filings where filing_id is not null;

with entities_in_study as (
  select donor_id as id from public.data_center_study_transaction_scope
  union select recipient_id from public.data_center_study_transaction_scope
  union select v.member_entity_id from public.votes v join public.policy_outcomes o on o.id = v.outcome_id
    where o.metadata->>'data_center_study' = 'true'
), actors as (
  select e.id, e.name, e.type, e.external_ids->>'fec_committee_id' as fec_committee_id,
         public.data_center_payer_family(e.name) as payer_family
  from public.entities e join entities_in_study s using (id)
)
select jsonb_build_object('table', 'entities', 'data', coalesce(jsonb_agg(to_jsonb(actors) order by id), '[]')) from actors;

with affiliation as (
  select r.id, r.source_entity_id, r.target_entity_id, r.relationship_type, r.date, r.source_url
  from public.relationships r
  where r.relationship_type in ('affiliated_with', 'committee_for', 'employed_by')
    and r.source_url is not null
    and (
      r.source_entity_id in (select donor_id from public.data_center_study_transaction_scope)
      or r.target_entity_id in (select recipient_id from public.data_center_study_transaction_scope)
    )
)
select jsonb_build_object('table','affiliations','data', coalesce(jsonb_agg(to_jsonb(affiliation) order by id),'[]'))
from affiliation;

with outcome as (
  select id, title, type, date, status, official_url, coalesce(metadata->>'state', 'US') as jurisdiction,
         metadata->>'bill_slug' as slug, metadata->>'action_kind' as action_kind,
         metadata->>'binding_force' as binding_force, metadata->>'latest_action_date' as latest_action_date,
         metadata->>'latest_action' as latest_action, metadata->>'verified_on' as verified_on,
         metadata->>'prior_event' as prior_event, metadata->>'later_event' as later_event,
         metadata->>'locator' as evidence_locator
  from public.policy_outcomes where metadata->>'data_center_study' = 'true'
)
select jsonb_build_object('table', 'outcomes', 'data', coalesce(jsonb_agg(to_jsonb(outcome) order by id),'[]')) from outcome;

with evidence as (
  select r.id, r.source_entity_id, r.target_outcome_id, r.relationship_type, r.date, r.source_url, r.evidence_type
  from public.relationships r join public.policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'data_center_study' = 'true' and r.source_url is not null
)
select jsonb_build_object('table', 'outcome-evidence', 'data', coalesce(jsonb_agg(to_jsonb(evidence) order by id),'[]'))
from evidence;

with member_vote as (
  select v.id, v.outcome_id, v.member_entity_id, v.chamber, v.congress, v.session, v.roll_number,
         v.vote_date, v.vote_position, v.source_url,
         coalesce(v.metadata->>'roll_question', v.metadata->>'motion') as question
  from public.votes v join public.policy_outcomes o on o.id = v.outcome_id
  where o.metadata->>'data_center_study' = 'true'
)
select jsonb_build_object('table', 'member-votes', 'data', coalesce(jsonb_agg(to_jsonb(member_vote) order by id),'[]'))
from member_vote;

select jsonb_build_object('table', 'lobbying-filings', 'data',
         coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('amount', l.amount::text) order by id), '[]'))
from public.data_center_study_lobbying_scope l;

commit;
