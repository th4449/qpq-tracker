-- 156_merge_entities_and_think_tank_cleanup.sql
--
-- Part 1: merge_entities(duplicate, canonical), a reusable helper. Every
-- earlier dedup (046, 052, the May 26 sweep, 149) re-listed the foreign-key
-- columns by hand and drifted as tables were added; this one reads them from
-- pg_constraint, so a new table that references entities is covered the day
-- it is created. Rows that would collide with one the canonical entity
-- already holds (a member's vote on the same roll call, an identical
-- relationship) are dropped rather than left dangling. The duplicate's
-- internal_key joins the survivor's internal_key_aliases (migration 149) so
-- the next ingest resolves to the survivor; the duplicate's row is recorded
-- in metadata.merged_from for audit.
--
-- Part 2: think-tank cleanup. propublica-schedule-i.js typed every IRS 990
-- grantee whose name contained "INSTITUTE" or "POLICY" as a think_tank:
-- 1,326 rows of which 1,318 were sports institutes, convents, museums and
-- NIST. The 18 real think tanks among them also existed as `organization`
-- rows (from LDA clients and regulations.gov commenters) — those pairs are
-- merged into the think_tank row here; everything else that is not on the
-- curated EIN list goes back to `organization` with the change recorded.
--
-- Part 3: get_think_tank_data() now selects think tanks by type or sector
-- tag, and separates funding by provenance: IRS 990 Schedule I grants
-- (relationships, primary-sourced) versus the seeded press estimates in
-- donations (uncited; never mixed into a headline figure). It also exposes
-- each think tank's own IRS 990 revenue from the ProPublica enrichment.

create or replace function public.merge_entities(p_duplicate uuid, p_canonical uuid)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  dup entities%rowtype;
  canon entities%rowtype;
  fk record;
  r record;
  moved jsonb := '{}'::jsonb;
  n bigint;
  aliases jsonb;
begin
  if p_duplicate = p_canonical then
    raise exception 'merge_entities: duplicate and canonical are the same row';
  end if;
  select * into dup from entities where id = p_duplicate;
  select * into canon from entities where id = p_canonical;
  if dup.id is null or canon.id is null then
    raise exception 'merge_entities: row not found (% / %)', p_duplicate, p_canonical;
  end if;

  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.entities'::regclass
  loop
    begin
      execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col)
        using p_canonical, p_duplicate;
      get diagnostics n = row_count;
    exception when unique_violation then
      n := 0;
      for r in execute format('select ctid as t from %s where %I = $1', fk.tbl, fk.col) using p_duplicate loop
        begin
          execute format('update %s set %I = $1 where ctid = $2', fk.tbl, fk.col) using p_canonical, r.t;
          n := n + 1;
        exception when unique_violation then
          execute format('delete from %s where ctid = $1', fk.tbl) using r.t;
        end;
      end loop;
    end;
    if n > 0 then
      moved := moved || jsonb_build_object(fk.tbl::text || '.' || fk.col, n);
    end if;
  end loop;

  select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) into aliases
  from (
    select jsonb_array_elements_text(coalesce(canon.external_ids->'internal_key_aliases', '[]'::jsonb)) as x
    union
    select jsonb_array_elements_text(coalesce(dup.external_ids->'internal_key_aliases', '[]'::jsonb))
    union
    select dup.external_ids->>'internal_key' where dup.external_ids->>'internal_key' is not null
  ) t;

  update entities set
    description = coalesce(canon.description, dup.description),
    image_url = coalesce(canon.image_url, dup.image_url),
    sectors = coalesce((select array_agg(distinct s) from unnest(coalesce(canon.sectors, '{}'::text[]) || coalesce(dup.sectors, '{}'::text[])) s), '{}'::text[]),
    external_ids = coalesce(dup.external_ids, '{}'::jsonb) || coalesce(canon.external_ids, '{}'::jsonb)
                   || jsonb_build_object('internal_key_aliases', aliases),
    metadata = coalesce(dup.metadata, '{}'::jsonb) || coalesce(canon.metadata, '{}'::jsonb)
               || jsonb_build_object('merged_from',
                    coalesce(canon.metadata->'merged_from', '[]'::jsonb)
                    || jsonb_build_array(jsonb_build_object(
                         'id', dup.id, 'name', dup.name, 'type', dup.type,
                         'external_ids', dup.external_ids, 'merged_at', now())))
  where id = p_canonical;

  delete from entities where id = p_duplicate;

  return jsonb_build_object('duplicate', dup.name, 'canonical', canon.name, 'moved', moved);
end;
$function$;

grant execute on function public.merge_entities(uuid, uuid) to service_role;

-- Part 2a: the same-name think_tank / organization pairs. The think_tank
-- row is canonical; the organization row's edges move onto it.
do $$
declare
  pair record;
begin
  for pair in
    select t.id as tt_id, o.id as org_id
    from entities t
    join entities o on o.type = 'organization' and lower(o.name) = lower(t.name)
    where t.type = 'think_tank'
  loop
    perform merge_entities(pair.org_id, pair.tt_id);
  end loop;
end $$;

-- Part 2b: grantees mis-typed as think tanks. Real think tanks are kept by
-- EIN (the curated list in scripts/ingest/think-tanks.js) or by sector tag.
update entities e
   set type = 'organization',
       metadata = coalesce(e.metadata, '{}'::jsonb)
                  || '{"retyped_from":"think_tank","retyped_by":"migration 156"}'::jsonb
 where e.type = 'think_tank'
   and coalesce(e.external_ids->>'internal_key', '') like 'irs990_%'
   and not ('think_tanks' = any(coalesce(e.sectors, '{}'::text[])))
   and coalesce(e.external_ids->>'ein', e.metadata->>'ein', '') not in (
     '237327730','530196577','520834693','412113062','530218495','132912529','941156365',
     '956055064','131628168','530213689','520880000','521667728','363235550','237336960',
     '363309812','521351785','520923831','311750342','540503502','474712115','832358641',
     '812096367','521527294','522154037',
     '854202763','521162185','541436224','953298239','263477125','942197343','521744337',
     '742524057','860597661','382701547','570952531','521703065','760149778','452637507',
     '521449368','521601976','134174402','262117013','943008370','270567765','521226614',
     '521289734','810393444','521902264','844031579','821470217','521376034','521233683',
     '872508858','541770524','942528433','743160646','205835776','472239840','881567390',
     '541880642','521930922','731628382','521226967','840399006','521640938','954240775',
     '521231278','201734070','455308952','204403497','530204608','842285143','131641075',
     '530220900','522279789','133839293','237213592','134105066','520788947','522204029',
     '474464400','822529375','843989657','042688165','521257057','352182224'
   )
   and not exists (
     select 1 from entities o where o.type = 'organization' and lower(o.name) = lower(e.name)
   );

-- Part 3: the page RPC. Restated in full (077 holds the earlier body).
create or replace function public.get_think_tank_data()
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  result jsonb;
begin
  with think_tanks as (
    select id, name, type, description, sectors, metadata, external_ids
    from entities
    where type = 'think_tank' or 'think_tanks' = any(coalesce(sectors, '{}'::text[]))
  ),
  -- IRS 990 Schedule I grants to think tanks (primary-sourced relationships)
  grants as (
    select r.source_entity_id as donor_id, r.target_entity_id as tt_id,
           (r.metadata->>'amount')::numeric as amount,
           r.metadata->>'tax_year' as tax_year
    from relationships r
    join think_tanks tt on tt.id = r.target_entity_id
    where r.relationship_type = 'gave_money_to'
      and r.metadata->>'source_type' = 'irs_990_schedule_i'
      and coalesce(r.metadata->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  -- Seeded funding figures in donations: press-reported estimates (uncited)
  estimates as (
    select d.donor_id, d.recipient_id as tt_id, d.amount,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then 'press_estimate' else 'tracked_donation' end as source
    from donations d
    join think_tanks tt on tt.id = d.recipient_id
  ),
  funding as (
    select donor_id, tt_id, amount, 'irs_990_schedule_i'::text as source, tax_year from grants
    union all
    select donor_id, tt_id, amount, source, null from estimates
  ),
  donor_entities as (
    select distinct on (e.id) e.id, e.name, e.type
    from entities e
    join funding f on f.donor_id = e.id
  ),
  tt_summaries as (
    select
      tt.id, tt.name, tt.description, tt.sectors,
      coalesce(tt.external_ids->>'ein', tt.metadata->>'ein') as ein,
      coalesce(
        nullif(tt.metadata->>'latest_total_revenue', '')::numeric,
        nullif(tt.metadata->>'pp_total_revenue', '')::numeric,
        nullif(tt.metadata->>'total_revenue', '')::numeric) as revenue_990,
      coalesce(tt.metadata->>'latest_filing_year', tt.metadata->>'pp_tax_year', tt.metadata->>'tax_period') as revenue_year,
      coalesce((select sum(g.amount) from grants g where g.tt_id = tt.id), 0) as schedule_i_total,
      (select count(*) from grants g where g.tt_id = tt.id) as schedule_i_grants,
      (select min(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_from,
      (select max(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_to,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'press_estimate'), 0) as estimated_funding,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'tracked_donation'), 0) as tracked_donations,
      (select count(distinct f.donor_id) from funding f where f.tt_id = tt.id) as funder_count
    from think_tanks tt
  ),
  policy_rels as (
    select r.source_entity_id as tt_id, tt.name as tt_name,
           po.id as outcome_id, po.title as outcome_title, po.status as outcome_status,
           r.description
    from relationships r
    join think_tanks tt on tt.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where r.target_outcome_id is not null
  ),
  funder_agg as (
    select de.id, de.name, de.type,
           coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) as grants_total,
           coalesce(sum(f.amount) filter (where f.source = 'press_estimate'), 0) as estimated_total,
           coalesce(sum(f.amount) filter (where f.source = 'tracked_donation'), 0) as donations_total,
           jsonb_agg(jsonb_build_object(
             'name', tt.name, 'id', tt.id, 'amount', f.amount, 'source', f.source, 'tax_year', f.tax_year
           ) order by f.amount desc) as think_tanks_funded
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.id, de.name, de.type
    order by coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) desc,
             coalesce(sum(f.amount) filter (where f.source <> 'irs_990_schedule_i'), 0) desc
    limit 100
  ),
  chains as (
    select de.name as funder_name, de.id as funder_id, tt.name as tt_name, tt.id as tt_id,
           f.source, sum(f.amount) as amount,
           coalesce((
             select jsonb_agg(distinct jsonb_build_object(
               'outcomeTitle', pr.outcome_title, 'outcomeId', pr.outcome_id, 'outcomeStatus', pr.outcome_status))
             from policy_rels pr where pr.tt_id = tt.id
           ), '[]'::jsonb) as policy_links
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.name, de.id, tt.name, tt.id, f.source
    order by amount desc
    limit 300
  )
  select jsonb_build_object(
    'thinkTanks', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description, 'sectors', sectors, 'ein', ein,
      'revenue990', revenue_990, 'revenueYear', revenue_year,
      'scheduleITotal', schedule_i_total, 'scheduleIGrants', schedule_i_grants,
      'scheduleIFrom', schedule_i_from, 'scheduleITo', schedule_i_to,
      'estimatedFunding', estimated_funding, 'trackedDonations', tracked_donations,
      'totalFunding', schedule_i_total + tracked_donations,
      'funderCount', funder_count, 'publicationCount', 0,
      'policyLinkCount', (select count(*) from policy_rels pr where pr.tt_id = tt_summaries.id)
    ) order by (schedule_i_total + tracked_donations) desc, coalesce(revenue_990, 0) desc, name), '[]'::jsonb) from tt_summaries),
    'funders', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type,
      'totalDonated', grants_total + donations_total,
      'grantsTotal', grants_total, 'estimatedTotal', estimated_total, 'donationsTotal', donations_total,
      'thinkTanks', think_tanks_funded
    )), '[]'::jsonb) from funder_agg),
    'policyLinks', (select coalesce(jsonb_agg(jsonb_build_object(
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'outcomeTitle', outcome_title, 'outcomeId', outcome_id,
      'outcomeStatus', outcome_status, 'description', description
    )), '[]'::jsonb) from policy_rels),
    'chains', (select coalesce(jsonb_agg(jsonb_build_object(
      'funderName', funder_name, 'funderId', funder_id,
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'amount', amount, 'source', source, 'policyLinks', policy_links
    )), '[]'::jsonb) from chains)
  ) into result;

  return result;
end;
$function$;
