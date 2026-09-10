-- 153_regulatory_capture_rpc.sql
--
-- /regulatory built its agency view from four PostgREST reads over all 239
-- government_body entities, including one read of every inbound relationship.
-- PostgREST caps a response at 1,000 rows and that read returns ~4,400 (mostly
-- commented_on edges from regulations.gov), so only the first 1,000 were ever
-- seen: 5 of the 22 employed_by edges survived and the page said "5 officials
-- tracked" against 22 in the table.
--
-- The dismissed-enforcement list was also built by sector overlap — every
-- dismissed enforcement outcome carrying a sector tag was listed under every
-- agency carrying the same tag — which put 144 "dismissed actions" on the
-- page against 7 dismissed enforcement outcomes in the database, 2 of them
-- linked to an agency by an edge. Only edge-linked enforcement is kept here.
--
-- The function aggregates everything in SQL and returns per-agency counts so
-- the page can show every agency at once.

create or replace function public.get_regulatory_capture_data()
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with agencies as (
    select e.id, e.name, e.description, coalesce(e.sectors, '{}'::text[]) as sectors,
           e.external_ids->>'fr_agency_slug' as fr_slug
    from entities e
    where e.type = 'government_body'
      and e.name <> 'Virginia State Corporation Commission'
  ),
  leader_edges as (
    select r.target_entity_id as agency_id, r.source_entity_id as person_id,
           r.relationship_type, r.description, r.source_url, r.date,
           coalesce(r.metadata->>'editorial_inference', '') = 'true' as editorial
    from relationships r
    join agencies a on a.id = r.target_entity_id
    join entities p on p.id = r.source_entity_id and p.type = 'person'
    where r.relationship_type in ('employed_by', 'held_office')
  ),
  -- An official's relationships to organizations, PACs, people and industries
  -- (employers, investments, giving). Positions on outcomes are not ties.
  leader_ties as (
    select r.source_entity_id as person_id, r.relationship_type, r.description, r.source_url,
           r.target_entity_id, t.name as target_name
    from relationships r
    join (select distinct person_id from leader_edges) l on l.person_id = r.source_entity_id
    join entities t on t.id = r.target_entity_id
    where t.type not in ('government_body', 'legislative_body')
  ),
  dismissed as (
    select r.source_entity_id as agency_id, po.id as outcome_id, po.title, po.description, po.date
    from relationships r
    join agencies a on a.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where po.type = 'enforcement' and po.status = 'dismissed'
  ),
  inbound as (
    select r.target_entity_id as agency_id, r.source_entity_id, r.relationship_type,
           r.description, e.name, e.type
    from relationships r
    join agencies a on a.id = r.target_entity_id
    join entities e on e.id = r.source_entity_id
    where r.relationship_type not in ('employed_by', 'held_office')
  ),
  outbound_counts as (
    select r.source_entity_id as agency_id,
           count(*) filter (where r.relationship_type in ('issued_rule', 'proposed_rule')) as rules_issued,
           count(*) filter (where r.relationship_type not in ('issued_rule', 'proposed_rule')) as other_actions
    from relationships r
    join agencies a on a.id = r.source_entity_id
    group by r.source_entity_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'name', a.name,
    'description', a.description,
    'sectors', to_jsonb(a.sectors),
    'fr_slug', a.fr_slug,
    'leaders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'role', le.description,
        'relationship_type', le.relationship_type,
        'source_url', le.source_url,
        'editorial', le.editorial,
        'ties', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'type', lt.relationship_type,
            'target_id', lt.target_entity_id,
            'target_name', coalesce(lt.target_name, 'Unknown'),
            'description', lt.description,
            'source_url', lt.source_url
          ) order by lt.relationship_type, lt.target_name), '[]'::jsonb)
          from (select * from leader_ties lt where lt.person_id = p.id limit 25) lt
        )
      ) order by p.name), '[]'::jsonb)
      from leader_edges le
      join entities p on p.id = le.person_id
      where le.agency_id = a.id
    ),
    'dismissed', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.outcome_id, 'name', d.title, 'description', d.description, 'date', d.date
      ) order by d.date desc nulls last), '[]'::jsonb)
      from dismissed d where d.agency_id = a.id
    ),
    'influence', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.source_entity_id, 'name', i.name, 'type', i.type, 'rel_type', i.relationship_type
      ) order by i.name), '[]'::jsonb)
      from (
        select * from inbound i
        where i.agency_id = a.id and i.relationship_type <> 'commented_on'
        order by i.name limit 50
      ) i
    ),
    'influence_count', (
      select count(*) from inbound i
      where i.agency_id = a.id and i.relationship_type <> 'commented_on'
    ),
    'commenters', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.source_entity_id, 'name', c.name, 'type', c.type, 'description', c.description
      ) order by c.name), '[]'::jsonb)
      from (
        select distinct on (i.source_entity_id) i.source_entity_id, i.name, i.type, i.description
        from inbound i
        where i.agency_id = a.id and i.relationship_type = 'commented_on'
        order by i.source_entity_id
        limit 60
      ) c
    ),
    'commenter_count', (
      select count(distinct i.source_entity_id) from inbound i
      where i.agency_id = a.id and i.relationship_type = 'commented_on'
    ),
    'rules_issued', coalesce(oc.rules_issued, 0),
    'other_actions', coalesce(oc.other_actions, 0)
  ) order by a.name), '[]'::jsonb)
  from agencies a
  left join outbound_counts oc on oc.agency_id = a.id;
$function$;

grant execute on function public.get_regulatory_capture_data() to service_role;
