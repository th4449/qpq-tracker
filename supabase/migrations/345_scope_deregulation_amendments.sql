-- 345_scope_deregulation_amendments.sql
-- Retain Federal Register action labels as source data, but do not infer
-- the effect of an amendment from the word "amendment". Apply one cohort
-- definition to all four /deregulation RPCs. No policy records are changed.
-- An editor may set metadata.rule_effect to 'rollback' only after reviewing
-- the source for a final amendment that reduces or removes an existing rule.
-- Proposed changes, technical amendments and codifications are not rollbacks.

create or replace function public.qpq_deregulation_bucket(p_metadata jsonb, p_title text)
returns text
language sql
immutable
security invoker
as $$
  select case
    when p_metadata->>'rule_subtype' = 'initial_de_novo_device_classification'
      then 'technical_or_codifying_amendment'
    when trim(coalesce(p_metadata->>'fr_action_raw', '')) ~* '^(proposed|notice of proposed|supplemental notice of proposed|advance notice of proposed)([[:space:]]|[.;,]|$)'
      and p_metadata->>'rule_action' <> 'withdrawn'
      then case when p_metadata->>'rule_action' = 'amended' then 'unassessed_amendment' end
    when p_metadata->>'rule_action' in ('withdrawn', 'repealed')
      then p_metadata->>'rule_action'
    when p_metadata->>'rule_action' = 'amended' then case
      when coalesce(p_metadata->>'fr_action_raw', '') ~* '(?:^|[[:space:];,:(])(technical amendment(s)?|technical correction(s)?|correction(s)?)(?:[[:space:];,.:)]|$)'
        or coalesce(p_title, '') ~* ';[[:space:]]*(technical amendment(s)?|technical correction(s)?|correction(s)?)[[:space:].]*$'
        then 'technical_or_codifying_amendment'
      when p_metadata->>'rule_effect' = 'rollback' then 'rollback_amendment'
      else 'unassessed_amendment'
    end
  end;
$$;

revoke execute on function public.qpq_deregulation_bucket(jsonb, text) from public, anon, authenticated;
grant execute on function public.qpq_deregulation_bucket(jsonb, text) to service_role;

-- CREATE OR REPLACE keeps the four existing RPC signatures and ACLs.
CREATE OR REPLACE FUNCTION public.get_deregulation_advocates(p_limit integer DEFAULT 20)
 RETURNS TABLE(entity_id uuid, name text, type text, rule_count bigint, named_rule_count bigint, topical_rule_count bigint, edge_count bigint, all_issue_lda_spend numeric, has_filings boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  st as (
    select s.* from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  per_entity as (
    select source_entity_id, count(distinct target_outcome_id) rule_count,
           count(distinct target_outcome_id) filter (where evidence_class = 'named') named_rule_count,
           count(distinct target_outcome_id) filter (where evidence_class = 'topical') topical_rule_count,
           count(*) edge_count
    from st group by 1)
  select p.source_entity_id, e.name, e.type, p.rule_count, p.named_rule_count, p.topical_rule_count,
         p.edge_count, coalesce(l.total, 0), l.client_entity_id is not null
  from per_entity p
  join entities e on e.id = p.source_entity_id
  left join lda_client_all_issue_spend() l on l.client_entity_id = p.source_entity_id
  order by p.named_rule_count desc, p.rule_count desc, coalesce(l.total, 0) desc, e.name
  limit p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_rules(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, title text, status text, rule_action text, issued_by text[], published_on date, effective_on date, sectors text[], named_count bigint, topical_count bigint, lobbied_count bigint, supported_count bigint, opposed_count bigint, commented_count bigint, top_entities jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id, po.title, po.status, po.sectors, po.metadata, po.date
    from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  st as (
    select s.* from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  re as (
    select target_outcome_id, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for') lobbied,
           bool_or(relationship_type = 'advocated_for') supported,
           bool_or(relationship_type in ('opposed', 'advocated_against')) opposed,
           bool_or(relationship_type = 'commented_on') commented
    from st group by 1, 2),
  counts as (
    select target_outcome_id,
           count(*) filter (where named) named_count,
           count(*) filter (where not named) topical_count,
           count(*) filter (where lobbied) lobbied_count,
           count(*) filter (where supported) supported_count,
           count(*) filter (where opposed) opposed_count,
           count(*) filter (where commented) commented_count
    from re group by 1),
  top as (
    select rb.*, coalesce(c.named_count, 0) named_count, coalesce(c.topical_count, 0) topical_count,
           coalesce(c.lobbied_count, 0) lobbied_count, coalesce(c.supported_count, 0) supported_count,
           coalesce(c.opposed_count, 0) opposed_count, coalesce(c.commented_count, 0) commented_count
    from rb left join counts c on c.target_outcome_id = rb.id
    order by coalesce(c.named_count, 0) desc, coalesce(c.topical_count, 0) desc, rb.date desc nulls last, rb.id
    limit p_limit),
  ranked as (
    select re.target_outcome_id, re.source_entity_id, e.name, e.type, re.named,
           case when re.opposed then 'opposed' when re.supported then 'advocated_for'
                when re.commented then 'commented_on' else 'lobbied_for' end rel,
           coalesce(l.total, 0) lda,
           row_number() over (partition by re.target_outcome_id order by
             re.named desc,
             case when re.opposed then 1 when re.supported then 2 when re.commented then 3 else 4 end,
             coalesce(l.total, 0) desc, e.name) rn
    from re join top on top.id = re.target_outcome_id
    join entities e on e.id = re.source_entity_id
    left join lda_client_all_issue_spend() l on l.client_entity_id = re.source_entity_id),
  ents as (
    select target_outcome_id, jsonb_agg(jsonb_build_object('id', source_entity_id, 'name', name, 'type', type,
                 'relationship_type', rel, 'evidence_class', case when named then 'named' else 'topical' end,
                 'lda_spend', lda) order by rn) top_entities
    from ranked where rn <= 6 group by 1),
  agencies as (
    select r.target_outcome_id, array_agg(distinct e.name order by e.name) names
    from relationships r join entities e on e.id = r.source_entity_id
    where r.relationship_type in ('issued_rule', 'proposed_rule', 'shaped_policy')
      and e.type = 'government_body'
      and r.target_outcome_id in (select id from top)
    group by 1)
  select top.id, top.title, top.status, top.metadata->>'rule_action',
         case when jsonb_typeof(top.metadata->'fr_agencies') = 'array' and jsonb_array_length(top.metadata->'fr_agencies') > 0
              then (select array_agg(a) from jsonb_array_elements_text(top.metadata->'fr_agencies') a)
              else coalesce(ag.names, '{}'::text[]) end,
         top.date,
         case when top.metadata->>'fr_effective_on' ~ '^\d{4}-\d{2}-\d{2}$'
              then (top.metadata->>'fr_effective_on')::date end,
         coalesce(top.sectors, '{}'::text[]),
         top.named_count, top.topical_count, top.lobbied_count, top.supported_count,
         top.opposed_count, top.commented_count,
         coalesce(ents.top_entities, '[]'::jsonb)
  from top
  left join ents on ents.target_outcome_id = top.id
  left join agencies ag on ag.target_outcome_id = top.id
  order by top.named_count desc, top.topical_count desc, top.date desc nulls last, top.id;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_sector_breakdown()
 RETURNS TABLE(sector text, rule_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(s, 'untagged'), count(distinct po.id)
  from policy_outcomes po
  left join unnest(po.sectors) s on true
  where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')
  group by 1
  order by 2 desc, 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id, po.date, po.metadata->>'rule_action' action
    from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  other_amendments as (
    select public.qpq_deregulation_bucket(po.metadata, po.title) as bucket
    from policy_outcomes po
    where po.metadata->>'rule_action' = 'amended'
       or po.metadata->>'rule_subtype' = 'initial_de_novo_device_classification'),
  st as (
    select rb.date published_on, s.*
    from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  named_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'named'),
  topical_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'topical'
                 except select source_entity_id from named_cl),
  lda as (select * from lda_client_all_issue_spend())
  select jsonb_build_object(
    'withdrawn', (select count(*) from rb where action = 'withdrawn'),
    'repealed', (select count(*) from rb where action = 'repealed'),
    'amended', (select count(*) from rb where action = 'amended'),
    'technical_or_codifying_amendments', (select count(*) from other_amendments where bucket = 'technical_or_codifying_amendment'),
    'unassessed_amendments', (select count(*) from other_amendments where bucket = 'unassessed_amendment'),
    'scope_version', 2,
    'total', (select count(*) from rb),
    'rules_with_named_positions', (select count(distinct target_outcome_id) from st where evidence_class = 'named'),
    'rules_topical_only', (select count(*) from (select distinct target_outcome_id from st where evidence_class = 'topical'
                                                  except select target_outcome_id from st where evidence_class = 'named') q),
    'named_entities', (select count(distinct source_entity_id) from st where evidence_class = 'named'),
    'topical_only_entities', (select count(*) from (select distinct source_entity_id from st where evidence_class = 'topical'
                                                     except select source_entity_id from st where evidence_class = 'named') q),
    'named_edges', (select count(*) from st where evidence_class = 'named'),
    'topical_edges', (select count(*) from st where evidence_class = 'topical'),
    'edges_dated_before_publication', (select count(*) from st where edge_date is not null and edge_date < published_on),
    'named_clients', (select count(*) from named_cl),
    'named_clients_with_filings', (select count(*) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'named_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients', (select count(*) from topical_cl),
    'topical_clients_with_filings', (select count(*) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id));
$function$;
