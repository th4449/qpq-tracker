-- 213_oh_dewine_data_center_exemption_pause.sql
--
-- Ticket DC-6, Ohio (docs/reports/WORK-PLAN.md, "Study — Data center
-- money and policy"). Gov. Mike DeWine's May 27, 2026 directive pausing
-- the Ohio Tax Credit Authority's consideration of new data center sales
-- and use tax exemption requests (ORC 122.175).
--
-- This is a different act from the July 1, 2025 line-item veto of the
-- HB 96 provision already loaded by migration 175
-- (oh-hb96-136-data-center-exemption-veto): that veto KEPT the exemption;
-- this 2026 directive pauses new grants of it. Not a duplicate.
--
-- Verified 2026-10-15 against governor.ohio.gov:
--   News release, May 27, 2026, "Governor DeWine Announces Pause of Data
--   Center Tax Exemption": DeWine "has directed the chair of the Ohio Tax
--   Credit Authority to pause consideration of any new data center tax
--   exemption requests while the Ohio General Assembly's Joint Data
--   Center Committee studies the growth of data centers in Ohio"; the TCA
--   "will stop accepting new data center tax exemption proposals after
--   its currently scheduled meeting on Monday"; data centers previously
--   granted the benefit reported $27.2 billion of capital investment in
--   2025; "it is not a data center ban". The short URL
--   governor.ohio.gov/media/news-and-media/... returns 404 to plain
--   HTTP clients; the canonical portal URL
--   governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/...
--   returns 200 with the release text, so that is the cited URL.
--   News release, June 1, 2026 (that Monday's TCA meeting): the TCA
--   approved "a 50 percent, 10-year data center sales tax exemption" for
--   Cologix, Inc. and Cologix US, Inc. (Orange Township, Delaware County
--   and Johnstown, Licking County; 72 MW), the request the May 27 release
--   said would still be considered.
--   Executive order register (governor.ohio.gov/media/executive-orders):
--   2026 orders run 2026-01D through 2026-04D; none concerns data centers
--   (2026-04D is on NCAA eligibility). The pause is a directive announced
--   by news release, not an executive order, so type = executive_action.
-- No later release lifting the pause was found; status 'enacted' means
-- the directive took effect, with the "in force as of" date recorded.
--
-- Edge: issued_rule from Mike DeWine (oh_sos_candidate:mike-dewine,
-- created by migration 175). Idempotent.

begin;

insert into sources (title, url, publication, date, type) values
  ('Governor DeWine Announces Pause of Data Center Tax Exemption', 'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption', 'Office of Ohio Governor Mike DeWine', '2026-05-27', 'press_release'),
  ('Governor DeWine Announces Eight Projects Set to Create 1,618 Jobs, More Than $1.8 Billion in Investments', 'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-eight-projects-set-to-create-1618-jobs-more-than-1-8-billion-in-investments', 'Office of Ohio Governor Mike DeWine', '2026-06-01', 'press_release')
on conflict (url) do nothing;

create temp table oh_rows (
  bill_slug text primary key, title text, description text, type text, date date, status text, official_url text, sectors text[], metadata jsonb
) on commit drop;

insert into oh_rows values
  ('oh-dewine-dc-exemption-pause-2026',
   'Gov. DeWine directs the Ohio Tax Credit Authority to pause new data center sales-tax exemption requests (May 27, 2026)',
   'On May 27, 2026 Ohio Gov. Mike DeWine directed the chair of the Ohio Tax Credit Authority to pause consideration of any new data center sales and use tax exemption requests while the General Assembly''s Joint Data Center Committee studies data center growth in Ohio. Per the release, the Authority would stop accepting new data center exemption proposals after its June 1, 2026 meeting, at which it approved one pending request, a 50 percent, 10-year exemption for Cologix''s Delaware and Licking County projects. The governor said data centers previously granted the exemption reported $27.2 billion of capital investment in 2025 and that the pause "is not a data center ban". The directive was announced by news release; it is not an executive order and does not repeal the exemption in ORC 122.175, which DeWine had preserved by line-item veto in 2025.',
   'executive_action', '2026-05-27', 'enacted',
   'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption',
   array['tech_ai'],
   jsonb_build_object('level','state','state','OH','actor','Governor Mike DeWine','implementing_body','Ohio Tax Credit Authority',
     'statute','ORC 122.175 (data center sales and use tax exemption)',
     'instrument','directive to the Tax Credit Authority chair announced by news release; no executive order (2026 EOs 2026-01D to 2026-04D checked)',
     'announced','2026-05-27',
     'last_tca_meeting_before_pause', jsonb_build_object('date','2026-06-01','approved','Cologix, Inc. and Cologix US, Inc.: 50 percent, 10-year data center sales tax exemption, 72 MW, Orange Township (Delaware County) and Johnstown (Licking County)','source_url','https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-eight-projects-set-to-create-1618-jobs-more-than-1-8-billion-in-investments'),
     'governor_figure', jsonb_build_object('reported_capital_investment_2025_usd',27200000000,'measures','capital investment reported by data centers previously granted the sales and use tax benefit, per the governor''s release'),
     'in_force_as_of','2026-10-15',
     'related_outcomes', jsonb_build_array('oh-hb96-136-data-center-exemption-veto','oh-hb975-136','oh-sb374-136','oh-hb646-136'),
     'not_duplicate_of','oh-hb96-136-data-center-exemption-veto (2025 line-item veto that kept the exemption)',
     'data_center_study', true, 'study_role','oh_exemption_pause'));

update policy_outcomes p
set title = f.title, description = f.description, type = f.type, date = f.date, status = f.status, official_url = f.official_url,
    sectors = (select array(select distinct unnest(coalesce(p.sectors, '{}') || f.sectors))),
    metadata = coalesce(p.metadata, '{}'::jsonb) || f.metadata
from oh_rows f where p.metadata->>'bill_slug' = f.bill_slug;

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select f.title, f.description, f.type, f.date, f.status, f.official_url, f.sectors, f.metadata || jsonb_build_object('bill_slug', f.bill_slug)
from oh_rows f where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = f.bill_slug);

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, o.id, 'issued_rule',
       'Directed the chair of the Ohio Tax Credit Authority on May 27, 2026 to pause consideration of new data center sales and use tax exemption requests while the General Assembly''s Joint Data Center Committee studies data centers.',
       '2026-05-27',
       'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption',
       'government_record',
       '{"source":"governor_news_release","migration":"213","data_center_study":true}'::jsonb
from entities e
join policy_outcomes o on o.metadata->>'bill_slug' = 'oh-dewine-dc-exemption-pause-2026'
where e.external_ids->>'internal_key' = 'oh_sos_candidate:mike-dewine'
  and not exists (
    select 1 from relationships r
    where r.source_entity_id = e.id and r.target_outcome_id = o.id and r.relationship_type = 'issued_rule');

do $$
declare n integer;
begin
  select count(*) into n from relationships r
  join policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'bill_slug' = 'oh-dewine-dc-exemption-pause-2026' and r.relationship_type = 'issued_rule';
  if n <> 1 then
    raise exception 'expected 1 issued_rule edge from DeWine on the 2026 exemption pause, found %', n;
  end if;
end $$;

commit;
