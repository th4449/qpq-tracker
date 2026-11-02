-- 312_dc_map_money_kinds.sql
--
-- STATUS: APPLIED TO LOCAL STAGING 2026-11-02. Not applied to production.
-- Staging copy; see 311 for where it goes when applied to production.
--
-- Money kinds for the data center money map (PLAN.md section 3). A local
-- contribution counts as project-party money when its contributor holds a
-- documented role on the project on the contribution date. Its kind comes
-- from the contributor's class and roles:
--
--   union                 a union or union PAC, or any contributor whose
--                         role on the project is union
--   pac                   a PAC
--   corporate             a company or other organization (treasury money)
--   landowner_personal    an individual who owns project land
--   executive_personal    an individual who is an officer or manager of a
--                         party entity
--   other_party_personal  an individual party in any other role (applicant,
--                         developer, attorney, agent, consultant ...)
--
-- An unclassified contributor or one with no role gets no kind and is not
-- project-party money. Kinds are never summed together: the views return
-- one row per kind and form and carry no cross-kind total.
-- src/lib/dc-map/money-kinds.ts mirrors dc_money_kind, and both run the
-- cases in src/lib/dc-map/money-kind-cases.json.

begin;

create or replace function public.dc_money_kind(p_class text, p_roles text[])
returns text language sql immutable set search_path = '' as $f$
  select case
    when p_class is null or coalesce(cardinality(p_roles), 0) = 0 then null
    when p_class in ('union', 'union_pac') or 'union' = any(p_roles) then 'union'
    when p_class = 'pac' then 'pac'
    when p_class = 'organization' then 'corporate'
    when p_class = 'individual' and 'landowner' = any(p_roles) then 'landowner_personal'
    when p_class = 'individual' and 'officer' = any(p_roles) then 'executive_personal'
    when p_class = 'individual' then 'other_party_personal'
  end
$f$;

-- The weakest label in a chain: one lead link makes the chain lead.
create or replace function public.dc_weakest_label(p_labels text[])
returns text language sql immutable set search_path = '' as $f$
  select case
    when p_labels is null or cardinality(p_labels) = 0 then 'lead'
    when 'lead' = any(p_labels) or array_position(p_labels, null) is not null then 'lead'
    when 'partial' = any(p_labels) then 'partial'
    else 'documented'
  end
$f$;

-- One row per contribution and project where the contributor was a party
-- to the project on the contribution date. The recipient official comes
-- from dc_official_committees on the same date.
create or replace view public.dc_party_contribution_lines with (security_invoker = true) as
with roles as (
  select c.id as contribution_id, p.project_id,
         array_agg(distinct p.role order by p.role) as roles,
         array_agg(distinct p.id) as party_ids,
         -- a documented role is enough to make the contributor a party
         case when bool_or(p.evidence_label = 'documented') then 'documented'
              when bool_or(p.evidence_label = 'partial') then 'partial'
              else 'lead' end as party_label
  from public.dc_local_contributions c
  join public.dc_project_parties p
    on p.entity_id = c.contributor_entity_id
   and (p.start_date is null or p.start_date <= c.contribution_date)
   and (p.end_date is null or p.end_date >= c.contribution_date)
  group by c.id, p.project_id
)
select
  c.id as contribution_id,
  r.project_id,
  oc.official_entity_id,
  oc.kind as committee_kind,
  c.committee_code,
  c.committee_name,
  c.contributor_entity_id,
  c.contributor_class,
  r.roles,
  public.dc_money_kind(c.contributor_class, r.roles) as money_kind,
  c.form,
  c.amount,
  c.contribution_date,
  c.report_id,
  c.schedule,
  c.line_id,
  public.dc_weakest_label(array[r.party_label, coalesce(oc.evidence_label, 'lead')]) as evidence_label,
  array(
    select distinct t.key
    from public.dc_verification_tags t
    join public.dc_verification_items v on v.key = t.key and v.status = 'open'
    where (t.subject_table = 'dc_local_contributions' and t.subject_id = c.id)
       or (t.subject_table = 'dc_project_parties' and t.subject_id = any(r.party_ids))
       or (t.subject_table = 'dc_official_committees' and t.subject_id = oc.id)
    order by t.key
  ) as open_keys
from public.dc_local_contributions c
join roles r on r.contribution_id = c.id
left join public.dc_official_committees oc
  on oc.committee_code = c.committee_code
 and (oc.start_date is null or oc.start_date <= c.contribution_date)
 and (oc.end_date is null or oc.end_date >= c.contribution_date);

-- Project-party money by project, official, kind and form. No column adds
-- kinds or forms together.
create or replace view public.dc_project_party_money with (security_invoker = true) as
select
  l.project_id,
  l.official_entity_id,
  l.money_kind,
  l.form,
  sum(l.amount) as amount,
  count(*) as n,
  min(l.contribution_date) as first_date,
  max(l.contribution_date) as last_date,
  array_agg(l.contribution_id order by l.contribution_date) as contribution_ids,
  public.dc_weakest_label(array_agg(l.evidence_label)) as evidence_label,
  coalesce((
    select array_agg(distinct k order by k)
    from public.dc_party_contribution_lines l2, unnest(l2.open_keys) k
    where l2.project_id = l.project_id
      and l2.official_entity_id is not distinct from l.official_entity_id
      and l2.money_kind = l.money_kind
      and l2.form = l.form
  ), '{}') as open_keys
from public.dc_party_contribution_lines l
where l.money_kind is not null
group by l.project_id, l.official_entity_id, l.money_kind, l.form;

revoke all on public.dc_party_contribution_lines, public.dc_project_party_money from anon, authenticated;
grant select on public.dc_party_contribution_lines, public.dc_project_party_money to service_role;
revoke execute on function public.dc_money_kind(text, text[]), public.dc_weakest_label(text[]) from public, anon, authenticated;
grant execute on function public.dc_money_kind(text, text[]), public.dc_weakest_label(text[]) to service_role;

commit;
