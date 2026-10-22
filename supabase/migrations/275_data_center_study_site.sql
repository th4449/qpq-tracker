-- 275_data_center_study_site.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
--
-- Backs the site's data center pages (/data-centers). The study's money,
-- politicians, outcomes and votes are summarised once into
-- data_center_study_cache, refreshed with the nightly stats caches, and the
-- pages read the one cached row.
--
-- 1. The twelve Virginia data center bills the study follows (section 4.4)
--    are tagged data_center_study like every other study outcome; only the
--    two SCC orders carried the tag.
-- 2. Dominion Energy, CloudHQ, the Data Center Coalition PAC, STACK and
--    Vantage, the Virginia payers loaded before the study_role convention,
--    get study_role = payer like Amazon, Google and Meta. Clean Virginia
--    Fund stays a counterweight.
-- 3. Payer money is every row from the sixteen state loads and VPAP whose
--    donor is a study payer (or that the loader selected as payer money),
--    minus transfers between a politician's own committees, conduit memo
--    lines and counterweight gifts. Payers are grouped into families
--    (Google's five state filer rows are one family) by name.

begin;

update policy_outcomes
set metadata = metadata || jsonb_build_object('data_center_study', true, 'state', 'VA')
where metadata->>'bill_slug' in ('va-hb1601-20251','va-sb1449-20251','va-sb960-20251','va-hb338-20241','va-hb153-20261','va-sb94-20261',
                                 'va-hb507-20261','va-hb496-20261','va-sb553-20261','va-sb253-20261','va-hb1393-20261','va-sb336-20261')
  and coalesce(metadata->>'data_center_study', '') <> 'true';

update entities
set metadata = metadata || jsonb_build_object('study_role', 'payer', 'data_center_study', true)
where id in ('d16a74ba-38f5-4791-bed7-8584adf8590b', 'd14ce38d-3244-42be-a564-74f821d417e7', 'b11d2065-499b-4d0a-98aa-38cb24e0ce84',
             'bf6c2a58-10c4-479b-920d-7e2e14b2430b', '0ed493fe-48cd-4101-a1c1-34258c8c9625')
  and metadata->>'study_role' is null;

create table if not exists public.data_center_study_cache (
  id integer primary key default 1 check (id = 1),
  payload jsonb not null,
  refreshed_at timestamptz not null default now()
);
alter table public.data_center_study_cache enable row level security;
revoke all on public.data_center_study_cache from anon, authenticated;
grant select on public.data_center_study_cache to service_role;

-- A payer's family: the company behind its state filer rows and PACs.
create or replace function public.data_center_payer_family(p_name text)
returns text language sql immutable as $f$
  select case
    when n like '%google%' or n like '%alphabet%' then 'Google'
    when n like '%amazon%' then 'Amazon'
    when n like '%meta platforms%' or n like '%facebook%' then 'Meta'
    when n like '%microsoft%' then 'Microsoft'
    when n like '%oracle%' then 'Oracle'
    when n like '%tesla%' then 'Tesla'
    when n like '%dominion%' then 'Dominion Energy'
    when n like '%duke energy%' then 'Duke Energy'
    when n like '%american electric power%' or n like '%indiana michigan power%' or n like 'aep %' then 'AEP'
    when n like '%entergy%' or n like '%enpac%' then 'Entergy'
    when n like '%georgia power%' or n like '%southern company%' then 'Southern Company / Georgia Power'
    when n like 'pg&e%' or n like '%pacific gas%' or n like '%we power california%' then 'PG&E'
    when n like '%edison international%' or n like '%southern california edison%' then 'Edison International'
    when n like '%sempra%' then 'Sempra'
    when n like '%xcel%' then 'Xcel Energy'
    when n like '%dte energy%' then 'DTE Energy'
    when n like '%cms energy%' or n like '%consumers energy%' then 'CMS / Consumers Energy'
    when n like '%ameren%' then 'Ameren'
    when n like '%commonwealth edison%' or n like '%comed%' or n like '%peco%' or n like '%exelon%' then 'Exelon (ComEd, PECO)'
    when n like '%constellation%' then 'Constellation Energy'
    when n like '%ppl corp%' then 'PPL'
    when n like '%nextera%' then 'NextEra'
    when n like '%vistra%' then 'Vistra'
    when n like 'nrg %' or n like 'nrg,%' then 'NRG Energy'
    when n like '%oncor%' then 'Oncor'
    when n like '%centerpoint%' then 'CenterPoint Energy'
    when n like '%cleco%' then 'Cleco'
    when n like '%nisource%' or n like '%nipsco%' or n like '%northern indiana public service%' then 'NiSource / NIPSCO'
    when n like '%wec energy%' then 'WEC Energy Group'
    when n like '%alliant%' then 'Alliant Energy'
    when n like '%madison gas%' then 'Madison Gas & Electric'
    when n like '%portland general%' then 'Portland General Electric'
    when n like '%pacificorp%' then 'PacifiCorp'
    when n like '%arizona public service%' or n like '%pinnacle west%' then 'APS / Pinnacle West'
    when n like '%salt river project%' then 'Salt River Project'
    when n like '%allete%' or n like '%minnesota power%' then 'ALLETE (Minnesota Power)'
    when n like '%great river%' then 'Great River Energy'
    when n like '%ottertail%' or n like '%otter tail%' then 'Otter Tail Power'
    when n like '%itc holdings%' then 'ITC Holdings'
    when n like '%energy transfer%' then 'Energy Transfer'
    when n like '%el paso electric%' then 'El Paso Electric'
    when n like '%midamerican%' then 'MidAmerican Energy'
    when n like '%umatilla%' then 'Umatilla Electric Cooperative'
    when n like '%gas south%' then 'Gas South'
    when n like '%troutman%' then 'Troutman Pepper Locke'
    when n like 'switch%' or n like '%georgia digital infrastructure%' then 'Switch'
    when n like '%qts%' then 'QTS Data Centers'
    when n like '%digital realty%' then 'Digital Realty'
    when n like '%data center coalition%' then 'Data Center Coalition'
    when n like '%cloud hq%' or n like '%cloudhq%' then 'CloudHQ'
    when n like '%vantage%' then 'Vantage Data Centers'
    when n like '%stack infrastructure%' then 'STACK Infrastructure'
    when n like '%lifeline data%' then 'Lifeline Data Centers'
    when n like '%skybox%' then 'Skybox Datacenters'
    when n like '%crow holdings%' then 'Crow Holdings'
    when n like '%black mountain%' then 'Black Mountain Power'
    when n like '%bernhard%' then 'Bernhard Capital Partners'
    when n like '%walbridge%' then 'Walbridge'
    when n like '%kiewit%' then 'Kiewit'
    when n like '%burns & mcdonnell%' then 'Burns & McDonnell'
    when n like '%cozen%' then 'Cozen O''Connor'
    when n like '%georgia utility contractors%' then 'Georgia Utility Contractors Association'
    when n like '%regulators roundtable%' then 'Regulators Roundtable PAC'
    else p_name end
  from (select lower(p_name) n) x;
$f$;

create or replace function public.get_data_center_study_compute()
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
set statement_timeout to '0'
as $f$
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
  where coalesce(d.metadata->>'self_transfer', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(d.metadata->>'selection', '') <> 'counterweight'
    and (d.metadata->>'selection' = 'payer' or d.donor_id in (select id from payer_entities))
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
  select v.outcome_id, v.member_entity_id, v.vote_position, v.vote_date, v.chamber from votes v join dc on dc.id = v.outcome_id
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
                                      'date', v.vote_date, 'chamber', v.chamber) order by v.vote_date desc nulls last) votes,
         count(*) n_votes, count(distinct v.outcome_id) n_outcomes
  from dcv v join dc d on d.id = v.outcome_id group by 1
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
                  e.metadata->>'office_sought', e.description) office,
         (select value from jsonb_each_text(e.metadata) where key ~ '(^|_)party$' limit 1) party,
         (select jsonb_agg(jsonb_build_object('family', pf.family, 'amount', pf.amt) order by pf.amt desc)
          from (select * from pol_fam where eid = p.eid order by amt desc limit 5) pf) payers,
         coalesce(pv.votes, '[]'::jsonb) votes, coalesce(pv.n_votes, 0) n_votes, coalesce(pv.n_outcomes, 0) n_outcomes,
         coalesce(pe.edges, '[]'::jsonb) edges, coalesce(pe.n_edges, 0) n_edges
  from pol p join entities e on e.id = p.eid
  left join pol_votes pv on pv.eid = p.eid left join pol_edges pe on pe.eid = p.eid
),
out_votes as (
  select outcome_id, count(*) n, count(*) filter (where vote_position = 'yea') yeas, count(*) filter (where vote_position = 'nay') nays
  from dcv group by 1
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
         coalesce(ov.n, 0) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays, coalesce(oe.actors, '[]'::jsonb) actors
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
  where rn <= 6 group by 1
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
        from lobbying_filings where metadata->>'superseded_by_amendment' is null and filing_year >= 2023 and specific_issues::text ilike '%data center%'),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$f$;

create or replace function public.refresh_data_center_study_cache()
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '0'
as $f$
begin
  insert into data_center_study_cache (id, payload, refreshed_at)
  values (1, get_data_center_study_compute(), now())
  on conflict (id) do update set payload = excluded.payload, refreshed_at = now();
end;
$f$;

revoke execute on function public.get_data_center_study_compute() from public, anon, authenticated;
revoke execute on function public.refresh_data_center_study_cache() from public, anon, authenticated;
revoke execute on function public.data_center_payer_family(text) from public, anon, authenticated;
grant execute on function public.get_data_center_study_compute() to service_role;
grant execute on function public.refresh_data_center_study_cache() to service_role;
grant execute on function public.data_center_payer_family(text) to service_role;

create or replace function public.refresh_all_stats_caches()
returns void
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $function$
begin
  perform refresh_homepage_stats_cache();
  perform refresh_entity_profile_stats_cache();
  perform refresh_policy_event_spending_cache();
  perform refresh_page_payload_caches();
  perform refresh_data_center_study_cache();
end;
$function$;

commit;
