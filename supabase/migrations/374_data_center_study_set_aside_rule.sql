-- 374_data_center_study_set_aside_rule.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration. The statement sent took the
-- live function text, added the one line, and replaced the function; the result
-- was checked against the text below (same md5 of the body,
-- 0409649c8468f0b45ba45a0e212a95b4). The cache rebuild at the end was run from a
-- one-off pg_cron job together with refresh_all_stats_caches().
--
-- The data center study figure, get_data_center_study_compute(), left out rows
-- flagged as memo lines (is_conduit_memo) but did not leave out rows that have
-- been set aside (metadata.quarantined = 'true'). Every other counted figure on
-- the site applies both tests. This migration adds the missing test to the one
-- place in the function that picks the study's rows (the "pm" list), and changes
-- nothing else in the function, which is otherwise the text of migration 318.
--
-- Checked before applying: of the 16,389 rows ($148,392,560.43) the function
-- picks today, none is set aside, so the published study figures do not move.
-- The test guards against a later set-aside row being counted.

CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
with src(source, st, state_name) as (values
  ('vpap','VA','Virginia'), ('tx_tec','TX','Texas'), ('ga_gtcfc','GA','Georgia'), ('la_ethics','LA','Louisiana'),
  ('az_sos','AZ','Arizona'), ('oh_sos','OH','Ohio'), ('pa_dos','PA','Pennsylvania'), ('in_ied','IN','Indiana'),
  ('wi_cfis','WI','Wisconsin'), ('nc_sbe','NC','North Carolina'), ('tn_tref','TN','Tennessee'), ('il_isbe','IL','Illinois'),
  ('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')),
payer_entities as (
  select id from entities where metadata->>'study_role' in ('payer', 'data_center_payer', 'data_center_payer_pac')
),
pm as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, s.st, s.state_name
  from donations d join src s on s.source = d.metadata->>'source'
  join entities dn on dn.id = d.donor_id
  where coalesce(d.metadata->>'self_transfer', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(d.metadata->>'quarantined', '') <> 'true'
    and coalesce(d.metadata->>'selection', '') <> 'counterweight'
    and (d.metadata->>'selection' = 'payer' or d.donor_id in (select id from payer_entities))
    and dn.type <> 'person'
    and d.recipient_id not in (select id from payer_entities)
    and d.date >= '2023-01-01'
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
  select o.id, o.title, o.type, o.status, o.date, o.official_url, coalesce(o.metadata->>'state', 'US') st, o.metadata->>'bill_slug' slug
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
  select c.outcome_id, (select count(*) from dcv v where v.outcome_id = c.outcome_id) n,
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
         coalesce(ov.n, 0) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays,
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
  'totals',
    (select jsonb_build_object('states', count(distinct st), 'rows', count(*), 'amount', sum(amount), 'donors', count(distinct donor_id),
                               'recipients', count(distinct recipient_id), 'first_date', min(date), 'last_date', max(date)) from pm)
    || jsonb_build_object('families', (select count(*) from families), 'politicians', (select count(*) from pol))
    || (select jsonb_build_object('outcomes', count(*), 'outcomes_enacted', count(*) filter (where status = 'enacted'),
                                  'votes', (select count(*) from dcv), 'voters', (select count(distinct member_entity_id) from dcv)) from dc)
    || (select jsonb_build_object('lda_filings', count(*), 'lda_amount', coalesce(sum(amount), 0))
        from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null
          and filing_year >= 2023 and specific_issues::text ilike '%data center%'),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'state_politicians', (select jsonb_object_agg(s.st, s.pols) from (
      select st, jsonb_agg(to_jsonb(t) - 'rn' order by amount desc) pols
      from (select *, row_number() over (partition by st order by amount desc) rn from politicians) t
      where rn <= 12 group by st) s),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$function$;

select refresh_data_center_study_cache();
