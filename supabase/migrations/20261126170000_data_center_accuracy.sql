-- The study and release exporter use the same row selection. This migration
-- follows numbered migrations 001–354b and preserves the existing cache RPC.
begin;

alter table public.policy_outcomes drop constraint policy_outcomes_type_check;
alter table public.policy_outcomes add constraint policy_outcomes_type_check check (
  type in ('legislation', 'regulation', 'enforcement', 'executive_order', 'executive_action',
           'appointment', 'court_ruling', 'election', 'amendment', 'pledge')
);
alter table public.policy_outcomes drop constraint policy_outcomes_status_check;
alter table public.policy_outcomes add constraint policy_outcomes_status_check check (
  status in ('introduced', 'passed', 'failed', 'enacted', 'dismissed', 'pending', 'vetoed',
             'proposed', 'challenged', 'adopted', 'signed', 'suspended', 'finalized', 'modified')
);

with corrections(slug, title, type, status, details) as (values
  ('hr1-119-blackburn-2814', 'Blackburn Amendment 2814 to H.R. 1: strike the AI preemption provision',
   'amendment', 'adopted', '{"parent_measure":"H.R. 1 (119th Congress)","parent_public_law":"119-21","parent_enacted_on":"2025-07-04","action_kind":"amendment_adopted"}'::jsonb),
  ('hr9340-119', 'Ratepayer Protection Act (H.R. 9340)',
   'legislation', 'passed', '{"action_kind":"house_passage","latest_action":"Senate motion to proceed withdrawn","latest_action_date":"2026-09-30"}'),
  ('nc-ncuc-e7-sub1329-large-load-tariff-settlement-2026-10-06', 'Duke Energy large-load settlement filed October 6 (modified in November order)',
   'regulation', 'modified', '{"action_kind":"proposal","later_event":"nc-ncuc-data-center-schedule-2026-11-16"}'),
  ('or-puc-ue463-schedule-401', 'PacifiCorp Schedule 401 proposal (original advice permanently suspended)',
   'regulation', 'suspended', '{"action_kind":"proposal","later_event":"or-puc-order-26-443"}'),
  ('la-lpsc-u-37882-2026-04-15', 'LPSC U-37882: procedural schedule and direction to compile an evidentiary record',
   'regulation', 'adopted', '{"action_kind":"procedural_schedule","merits_status":"pending","scheduled_consideration":"2026-12-16"}'),
  ('ga-psc-56298-56310-certification-2025', 'Georgia PSC certified a 9,885 MW supply portfolio (dockets 56298 and 56310)',
   'regulation', 'finalized', '{"action_kind":"certification","vote_date":"2025-12-19","order_filed":"2025-12-30","capacity_basis":"certified_supply_portfolio","capacity_mw":9885,"capacity_source":"https://www.sec.gov/Archives/edgar/data/1004155/000009212226000006/R53.htm"}')
)
update public.policy_outcomes as o
set title = c.title, type = c.type, status = c.status,
    metadata = jsonb_set(o.metadata, '{accuracy_audit_prior}',
                  coalesce(o.metadata->'accuracy_audit_prior',
                           jsonb_build_object('title', o.title, 'type', o.type, 'status', o.status, 'official_url', o.official_url)))
               || c.details || '{"verified_on":"2026-11-26"}'
from corrections c
where o.metadata->>'bill_slug' = c.slug;

update public.policy_outcomes
set type = 'pledge', status = 'signed',
    metadata = jsonb_set(metadata, '{accuracy_audit_prior}',
                 coalesce(metadata->'accuracy_audit_prior', jsonb_build_object('type', type, 'status', status)))
               || '{"action_kind":"pledge_signed","binding_force":"voluntary","verified_on":"2026-11-26"}'
where official_url = 'https://www.federalregister.gov/documents/2026/03/09/2026-04645/ratepayer-protection-pledge';

with events(id, slug, state, title, description, type, date, status, url, details) as (values
  ('94c809a4-21f4-41a0-b088-926b8217919b'::uuid, 'nc-ncuc-data-center-schedule-2026-11-16', 'NC',
   'NCUC order establishing a data center schedule in Duke’s two rate cases',
   'On November 16, 2026 the Commission modified the treatment of the October large-load agreement and established a DC Schedule for certain data center customers. The Carolinas order sets an initial term of the greater of 15 years or 10 years plus the load ramp for covered contracts of 100 MW or more. The order also addresses security and exit terms.',
   'regulation', date '2026-11-16', 'finalized',
   'https://www.sec.gov/Archives/edgar/data/17797/000110465926128747/tm2629986d1_ex99-2.htm',
   '{"action_kind":"final_order","order_copy":"https://www.selc.org/wp-content/uploads/2026/11/2026-Duke-Energy-Carolinas-Rate-Adjustment-Order.pdf","locator":"E-7 Sub 1329, Data Centers and Contract Term and Load Ramp, pp. 265–266","prior_event":"nc-ncuc-e7-sub1329-large-load-tariff-settlement-2026-10-06","dockets":{"E-7 Sub 1329":"https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=d316f3c5-2f78-4b6b-9a73-377eca83b980","E-2 Sub 1380":"https://starw1.ncuc.gov/NCUC/page/docket-docs/PSC/DocketDetails.aspx?DocketId=3e964fde-0a73-4c6d-a701-87d81e830304"}}'::jsonb),
  ('f346de7b-a99f-431a-90cc-848842f1f3a8', 'or-puc-order-26-443', 'OR',
   'Oregon PUC Order 26-443: PacifiCorp large-load stipulation and replacement tariffs',
   'Order 26-443 was made, entered and effective November 13. It permanently suspended Advice No. 25-015, adopted the September 16 stipulation and directed replacement tariffs to be effective January 1, 2027. PacifiCorp filed Advice 26-020 on November 24.',
   'regulation', date '2026-11-13', 'finalized', 'https://apps.puc.state.or.us/orders/2026ords/26-443.pdf',
   '{"action_kind":"final_order","order_effective":"2026-11-13","tariff_directed_effective":"2027-01-01","latest_action_date":"2026-11-24","latest_action":"Compliance Advice 26-020 filed","compliance_filing_url":"https://edocs.puc.state.or.us/efdocs/UHR/ue463uhr350945028.pdf","prior_event":"or-puc-ue463-schedule-401","locator":"Ordering paragraphs 1–4"}'),
  ('721aa9c6-0220-4774-acc9-5878bd73b168', 'va-loudoun-legislative-pause-2026-11-17', 'VA',
   'Loudoun Board adopted a pause on covered legislative data center and substation applications',
   'The November 17 resolution is retroactively effective September 15. The pause is limited by each covered application’s decision deadline, up to 12 months. It excludes administrative applications and the Route 28 Tax District. The Board may consider exceptions for grid reliability and expiring statutory decision periods.',
   'executive_action', date '2026-11-17', 'adopted', 'https://www.loudoun.gov/m/NewsFlash/Home/Detail/10993',
   '{"action_kind":"local_resolution","effective_date":"2026-09-15","maximum_months_per_application":12,"jurisdiction":"Loudoun County","locator":"County announcement and linked November 17 staff report"}'),
  ('9f19e0dc-26f3-4c58-97aa-80540dac003a', 'hr2347-119-senate-substitute', 'US',
   'H.R. 2347: Senate passage of the substitute, 62–33',
   'The Senate passed the bill with an amendment November 19 and sent its message to the House November 24. The House had not agreed to the Senate text as of November 26.',
   'legislation', date '2026-11-19', 'passed', 'https://www.congress.gov/bill/119th-congress/house-bill/2347/all-actions',
   '{"action_kind":"senate_passage_with_amendment","latest_action_date":"2026-11-24","latest_action":"Senate message sent to House","roll_call_url":"https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00270.htm"}')
)
insert into public.policy_outcomes (id, title, description, type, date, status, official_url, sectors, metadata)
select id, title, description, type, date, status, url, array['tech_ai','utilities'],
       details || jsonb_build_object('bill_slug', slug, 'state', state, 'data_center_study', true, 'verified_on', '2026-11-26')
from events
on conflict (id) do nothing;

create or replace view public.data_center_study_transaction_scope
with (security_invoker = true) as
with source_states(source, st, state_name) as (values
  ('vpap','VA','Virginia'), ('tx_tec','TX','Texas'), ('ga_gtcfc','GA','Georgia'), ('la_ethics','LA','Louisiana'),
  ('az_sos','AZ','Arizona'), ('oh_sos','OH','Ohio'), ('pa_dos','PA','Pennsylvania'), ('in_ied','IN','Indiana'),
  ('wi_cfis','WI','Wisconsin'), ('nc_sbe','NC','North Carolina'), ('tn_tref','TN','Tennessee'), ('il_isbe','IL','Illinois'),
  ('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')
), payer_entities as (
  select id from public.entities where metadata->>'study_role' in ('payer', 'data_center_payer', 'data_center_payer_pac')
)
select d.id, d.donor_id, d.recipient_id, d.type, d.amount, d.date, s.source, s.st, s.state_name,
       d.source_url, d.metadata, public.data_center_payer_family(donor.name) as family,
       case
         when d.date is null then 'missing_date'
         when d.date < date '2023-01-01' then 'before_study_window'
         when d.metadata->>'selection' = 'counterweight' then 'outside_payer_sample'
         when d.metadata->>'self_transfer' = 'true' then 'internal_transfer'
         when d.recipient_id in (select id from payer_entities) then 'tracked_payer_as_recipient'
         when donor.type = 'person' then 'individual_payer'
         when d.type in ('independent_expenditure', 'electioneering_communication') then 'separate_money_type'
         when not public.qpq_donation_countable(d.metadata, 'given') then 'shared_counting_rule'
       end as exclusion_reason
from public.donations d
join source_states s on s.source = d.metadata->>'source'
join public.entities donor on donor.id = d.donor_id
where d.metadata->>'selection' in ('payer', 'counterweight')
   or d.donor_id in (select id from payer_entities);

revoke all on public.data_center_study_transaction_scope from public, anon, authenticated;
grant select on public.data_center_study_transaction_scope to service_role;

create or replace view public.data_center_study_lobbying_scope
with (security_invoker = true) as
select id, filing_uuid, source_url, filing_type, filing_year, filing_period, amount, client_entity_id, registrant_entity_id,
       metadata->>'superseded_by_amendment' as superseded_by_amendment,
       metadata->>'excluded_reason' as excluded_reason
from public.lobbying_filings
where filing_year >= 2023 and specific_issues::text ilike '%data center%';

revoke all on public.data_center_study_lobbying_scope from public, anon, authenticated;
grant select on public.data_center_study_lobbying_scope to service_role;

CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
with pm as (
  select id, donor_id, recipient_id, amount, date, st, state_name
  from data_center_study_transaction_scope
  where exclusion_reason is null
),
fam as (
  select e.id, e.name, e.type, data_center_payer_family(e.name) family
  from entities e where e.id in (select distinct donor_id from pm)
),
fam_state as (
  select f.family, pm.st, sum(pm.amount) amt, count(*) n from pm join fam f on f.id = pm.donor_id group by 1, 2
),
fam_entities as (
  select family, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type) order by name) entities from fam group by 1
),
families as (
  select fs.family, sum(fs.amt) amt, sum(fs.n) n, count(*) states, jsonb_object_agg(fs.st, fs.amt) by_state, fe.entities
  from fam_state fs join fam_entities fe using (family) group by fs.family, fe.entities
),
dc as (
  select o.id, o.title, o.type, o.status, o.date, o.official_url, coalesce(o.metadata->>'state', 'US') st, o.metadata->>'bill_slug' slug,
         o.metadata->>'action_kind' action_kind, o.metadata->>'binding_force' binding_force,
         o.metadata->>'later_event' later_event, o.metadata->>'verified_on' verified_on
  from policy_outcomes o where o.metadata->>'data_center_study' = 'true'
),
dcv as (
  select v.outcome_id, v.member_entity_id, v.vote_position, v.vote_date, coalesce(v.chamber, 'vote') chamber, v.roll_number,
         coalesce(v.metadata->>'roll_question', v.metadata->>'motion') roll_question,
         coalesce(coalesce(v.metadata->>'roll_question', v.metadata->>'motion')
           ~* 'reading dispensed|reading waived|passed by for the day|voice vote|insisted on|acceded to request|requested (second )?conference', false) procedural
  from votes v join dc on dc.id = v.outcome_id
),
pol as (
  select pm.recipient_id eid, sum(pm.amount) amt, count(*) n, count(distinct pm.donor_id) donors, (array_agg(distinct pm.st))[1] st
  from pm join entities e on e.id = pm.recipient_id where e.type = 'person' group by 1
),
pol_fam as (
  select pm.recipient_id eid, f.family, sum(pm.amount) amt from pm join fam f on f.id = pm.donor_id group by 1, 2
),
pol_votes as (
  select v.member_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'position', v.vote_position,
                                      'date', v.vote_date, 'chamber', v.chamber, 'roll', v.roll_number, 'question', v.roll_question)
                   order by v.vote_date desc nulls last, v.roll_number desc nulls last, v.roll_question) votes,
         count(*) n_votes, count(distinct v.outcome_id) n_outcomes
  from dcv v join dc d on d.id = v.outcome_id where not v.procedural group by 1
),
pol_edges as (
  select r.source_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'type', r.relationship_type,
                                      'date', r.date) order by r.date desc nulls last) edges,
         count(*) n_edges
  from relationships r join dc d on d.id = r.target_outcome_id where r.relationship_type <> 'voted_on' group by 1
),
politicians as (
  select p.eid id, e.name, p.st, p.amt amount, p.n rows, p.donors,
         coalesce(e.metadata->>'office_held', e.metadata->>'office',
                  (select value from jsonb_each_text(e.metadata) where key ~ '^[a-z]{2}_[a-z]+_office$' limit 1),
                  case when e.metadata->>'office_sought' is not null then 'Candidate for ' || (e.metadata->>'office_sought') end,
                  e.description) office,
         (select value from jsonb_each_text(e.metadata) where key ~ '(^|_)party$' limit 1) party,
         (select jsonb_agg(jsonb_build_object('family', pf.family, 'amount', pf.amt) order by pf.amt desc)
          from (select * from pol_fam where eid = p.eid order by amt desc limit 5) pf) payers,
         coalesce(pv.votes, '[]'::jsonb) votes, coalesce(pv.n_votes, 0) n_votes, coalesce(pv.n_outcomes, 0) n_outcomes,
         coalesce(pe.edges, '[]'::jsonb) edges, coalesce(pe.n_edges, 0) n_edges
  from pol p join entities e on e.id = p.eid
  left join pol_votes pv on pv.eid = p.eid left join pol_edges pe on pe.eid = p.eid
),
out_last as (
  select distinct on (outcome_id, chamber) outcome_id, chamber, vote_date, roll_number, roll_question
  from dcv where not procedural order by outcome_id, chamber, vote_date desc nulls last, roll_number desc nulls last
),
out_ch as (
  select v.outcome_id, v.chamber, count(*) n,
         count(*) filter (where v.vote_position = 'yea') yeas, count(*) filter (where v.vote_position = 'nay') nays, l.vote_date, l.roll_question
  from dcv v join out_last l on l.outcome_id = v.outcome_id and l.chamber = v.chamber
       and v.vote_date is not distinct from l.vote_date and v.roll_number is not distinct from l.roll_number
  group by 1, 2, l.vote_date, l.roll_question
),
out_votes as (
  select c.outcome_id,
         sum(c.yeas) yeas, sum(c.nays) nays,
         jsonb_object_agg(c.chamber, jsonb_build_object('n', c.n, 'yea', c.yeas, 'nay', c.nays, 'date', c.vote_date, 'question', c.roll_question)) tallies
  from out_ch c group by 1
),
out_edges as (
  select r.target_outcome_id oid,
         jsonb_agg(jsonb_build_object('entity_id', e.id, 'name', e.name, 'entity_type', e.type, 'type', r.relationship_type, 'date', r.date)
                   order by r.date) actors
  from relationships r join entities e on e.id = r.source_entity_id
  where r.relationship_type <> 'voted_on' and r.target_outcome_id in (select id from dc) group by 1
),
outcomes as (
  select d.id, d.title, d.type, d.status, d.date, d.official_url, d.st, d.slug,
         d.action_kind, d.binding_force, d.later_event, d.verified_on,
         (select count(*) from dcv v where v.outcome_id = d.id) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays,
         coalesce(ov.tallies, '{}'::jsonb) tallies, coalesce(oe.actors, '[]'::jsonb) actors
  from dc d left join out_votes ov on ov.outcome_id = d.id left join out_edges oe on oe.oid = d.id
),
st_rows as (
  select st, state_name, count(*) n, sum(amount) amt, count(distinct donor_id) donors, count(distinct recipient_id) recipients, min(date) d0, max(date) d1
  from pm group by 1, 2
),
st_top_fam as (
  select st, jsonb_agg(jsonb_build_object('family', family, 'amount', amt) order by amt desc) fams
  from (select st, family, amt, row_number() over (partition by st order by amt desc) rn from fam_state) x where rn <= 6 group by 1
),
st_top_rec as (
  select st, jsonb_agg(jsonb_build_object('id', eid, 'name', name, 'type', type, 'amount', amt) order by amt desc) recips
  from (select pm.st, pm.recipient_id eid, e.name, e.type, sum(pm.amount) amt, row_number() over (partition by pm.st order by sum(pm.amount) desc) rn
        from pm join entities e on e.id = pm.recipient_id group by 1, 2, 3, 4) x
  where rn <= 12 group by 1
),
st_out as (
  select st, count(*) n, count(*) filter (where status = 'enacted') enacted,
         count(*) filter (where status in ('failed', 'vetoed', 'dismissed')) blocked,
         count(*) filter (where status not in ('enacted', 'failed', 'vetoed', 'dismissed')) other, sum(n_votes) votes
  from outcomes group by 1
),
states as (
  select r.st, r.state_name, r.n rows, r.amt amount, r.donors, r.recipients, r.d0 first_date, r.d1 last_date,
         coalesce(f.fams, '[]'::jsonb) top_payers, coalesce(tr.recips, '[]'::jsonb) top_recipients,
         coalesce(o.n, 0) outcomes, coalesce(o.enacted, 0) outcomes_enacted, coalesce(o.blocked, 0) outcomes_blocked,
         coalesce(o.other, 0) outcomes_other, coalesce(o.votes, 0) votes,
         (select count(*) from pol where pol.st = r.st) politicians
  from st_rows r left join st_top_fam f using (st) left join st_top_rec tr using (st) left join st_out o using (st)
)
select jsonb_build_object(
  'generated_at', now(),
  'methodology_version', '2026-11-26.1',
  'totals',
    (select jsonb_build_object('states', count(distinct st), 'rows', count(*), 'amount', sum(amount), 'donors', count(distinct donor_id),
                               'recipients', count(distinct recipient_id), 'first_date', min(date), 'last_date', max(date)) from pm)
    || jsonb_build_object('families', (select count(*) from families), 'politicians', (select count(*) from pol))
    || (select jsonb_build_object('outcomes', count(*), 'outcomes_enacted', count(*) filter (where status = 'enacted'),
                                  'votes', (select count(*) from dcv), 'voters', (select count(distinct member_entity_id) from dcv)) from dc)
    || (select jsonb_build_object('lda_filings', count(*), 'lda_amount', coalesce(sum(amount), 0))
        from data_center_study_lobbying_scope where superseded_by_amendment is null and excluded_reason is null),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'state_politicians', (select jsonb_object_agg(s.st, s.pols) from (
      select st, jsonb_agg(to_jsonb(t) - 'rn' order by amount desc) pols
      from (select *, row_number() over (partition by st order by amount desc) rn from politicians) t
      where rn <= 12 group by st) s),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$function$
;

revoke execute on function public.get_data_center_study_compute() from public, anon, authenticated;
grant execute on function public.get_data_center_study_compute() to service_role;
revoke all on public.data_center_study_cache from public, anon, authenticated;
grant select, insert, update on public.data_center_study_cache to service_role;

-- The scheduled refresh will rebuild the cache after deployment. Staging can
-- also call refresh_data_center_study_cache() explicitly after validation.
commit;
