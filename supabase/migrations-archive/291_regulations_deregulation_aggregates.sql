-- 291_regulations_deregulation_aggregates.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql/apply_migration
-- (a first cut with a RIN-only family key and no evidence class was applied
-- the same day and replaced by this version; the drops below clear it.)
--
-- /regulations (src/lib/queries/regulation-costs.ts) and /deregulation
-- (src/lib/queries/deregulation.ts) read policy_outcomes, relationships and
-- lobbying_filings through PostgREST and aggregated in JavaScript. PostgREST
-- returns at most 1,000 rows per request, so /regulations ranked the first
-- 1,000 regulations alphabetically and summed the first 1,000 filings
-- ("$45.2M / 909 regulations / 7 positions" against 19,890 documents), and
-- /deregulation stopped at .limit(500) of 2,308 rolled-back rules. Both
-- pages also counted a Federal Register rule and each of its corrections as
-- separate regulations, added a client's whole LDA total once per sector it
-- was tagged with, counted inferred advocated_for edges as stances, and
-- treated issuing-agency shaped_policy edges as "advocates".
--
-- These functions do the sums in the database over the full tables:
--   * documents are grouped into a "rule family" by Regulation Identifier
--     Number plus title stem (corrections, correcting amendments, comment
--     period extensions and NPRM withdrawals stripped), so a rule, its
--     proposed/final versions and its corrections count once. A document
--     with no RIN is keyed by its first agency and title stem.
--   * a stance edge is lobbied_for, advocated_for, opposed, advocated_against
--     or commented_on with no editorial_inference / inference_basis tag;
--     lobbied_for is direction-neutral ("lobbied on"). shaped_policy,
--     issued_rule and proposed_rule are issuing-agency edges and never count.
--   * every stance edge carries an evidence class. "named": the LDA filing,
--     docket record or curated stance names the rule (evidence_type
--     lobbying_disclosure / government_record, or source lda_specific_issues,
--     or any non-lobbying stance type). "topical": a lobbied_for edge the
--     federal_register_topical_xref / lobbying_topical_match loaders made by
--     matching a keyword in a filing's issue text to a rule (the "ndaa"
--     keyword alone links 124 clients to 52 unrelated rules). Rankings and
--     dollar figures use named edges; topical matches are reported as counts.
--   * a client's LDA spend is its all-issue total with the site's standard
--     filing exclusions, counted once per card however many documents or
--     sectors it touches.
-- Service role only, like the lobbying page functions (migration 270).

drop function if exists public.get_regulation_lobbying_stats();
drop function if exists public.get_most_lobbied_regulations(integer);
drop function if exists public.get_regulation_sector_lobbying();
drop function if exists public.get_deregulation_stats();
drop function if exists public.get_deregulation_rules(integer);
drop function if exists public.get_deregulation_advocates(integer);
drop function if exists public.get_deregulation_sector_breakdown();
drop function if exists public.outcome_stance_edges();
drop function if exists public.lda_client_all_issue_spend();
drop function if exists public.regulation_family_key(uuid, jsonb);
drop function if exists public.regulation_family_key(uuid, jsonb, text);

-- ---------------------------------------------------------------------------
-- 1. Helpers shared by both pages.
-- ---------------------------------------------------------------------------

-- Family key for a regulation document. RINs arrive as "1018-BF65" and
-- occasionally "7100 AG80"; both normalise to the hyphen form.
create or replace function public.regulation_family_key(p_id uuid, p_metadata jsonb, p_title text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  with rin as (
    select min(upper(regexp_replace(x, '\s+', '-', 'g'))) rin
    from jsonb_array_elements_text(
      case when jsonb_typeof(p_metadata->'fr_regulation_id_numbers') = 'array'
           then p_metadata->'fr_regulation_id_numbers' else '[]'::jsonb end) x
    where upper(regexp_replace(x, '\s+', '-', 'g')) ~ '^[0-9][0-9A-Z]{3}-[A-Z0-9]{4}$'),
  stem as (
    select regexp_replace(regexp_replace(regexp_replace(regexp_replace(
             lower(coalesce(p_title, '')),
             '^\s*withdrawal\s+of\s+(nprm|proposed\s+rule|proposed\s+rulemaking)\s*[:;,-]\s*', '', 'i'),
             '\s*[;:,]\s*((technical\s+)?corrections?(\s+and\s+[^;]*)?|correcting\s+amendments?|technical\s+amendments?|extension\s+of\s+(the\s+)?comment\s+period|delay\s+of\s+(the\s+)?effective\s+date|confirmation\s+of\s+(the\s+)?effective\s+date|withdrawal(\s+of\s+[^;]*)?)\s*\.?\s*$', '', 'i'),
             '\s*[;:,]\s*((technical\s+)?corrections?(\s+and\s+[^;]*)?|correcting\s+amendments?|technical\s+amendments?|extension\s+of\s+(the\s+)?comment\s+period|delay\s+of\s+(the\s+)?effective\s+date|confirmation\s+of\s+(the\s+)?effective\s+date|withdrawal(\s+of\s+[^;]*)?)\s*\.?\s*$', '', 'i'),
             '\s+', ' ', 'g') stem)
  select case
    when rin.rin is not null then rin.rin || '|' || trim(stem.stem)
    when jsonb_typeof(p_metadata->'fr_agencies') = 'array' and jsonb_array_length(p_metadata->'fr_agencies') > 0
         and trim(stem.stem) <> ''
      then 'agency:' || lower(p_metadata->'fr_agencies'->>0) || '|' || trim(stem.stem)
    else 'doc:' || p_id::text end
  from rin, stem;
$$;

-- Stance edges pointing at policy outcomes, with an evidence class.
-- Excludes the circular PAC-donation inferences (editorial_inference /
-- inference_basis) and edges from quarantined entities. lobbied_for is kept
-- but must be rendered as "lobbied on" (direction not disclosed).
create or replace function public.outcome_stance_edges()
returns table(source_entity_id uuid, target_outcome_id uuid, relationship_type text, edge_date date,
              source_type text, evidence_class text)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select r.source_entity_id, r.target_outcome_id, r.relationship_type, r.date, e.type,
         case when r.relationship_type = 'lobbied_for'
                   and coalesce(r.evidence_type, '') = 'sector_inference'
                   and coalesce(r.metadata->>'source', '') <> 'lda_specific_issues'
              then 'topical' else 'named' end
  from relationships r
  join entities e on e.id = r.source_entity_id
  where r.target_outcome_id is not null
    and r.relationship_type in ('lobbied_for', 'advocated_for', 'opposed', 'advocated_against', 'commented_on')
    and coalesce(r.metadata->>'editorial_inference', '') <> 'true'
    and r.metadata->>'inference_basis' is null
    and coalesce(e.metadata->>'quarantined', '') <> 'true';
$$;

-- Each client's all-issue LDA total with the standard filing exclusions.
create or replace function public.lda_client_all_issue_spend()
returns table(client_entity_id uuid, total numeric, filings bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select f.client_entity_id, sum(f.amount), count(*)
  from lobbying_filings f
  where f.client_entity_id is not null and f.amount is not null
    and f.metadata->>'superseded_by_amendment' is null
    and f.metadata->>'excluded_reason' is null
  group by 1;
$$;

-- ---------------------------------------------------------------------------
-- 2. /regulations
-- ---------------------------------------------------------------------------

create or replace function public.get_regulation_lobbying_stats()
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with fam as (
    select po.id, regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  named_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'named'),
  topical_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'topical'
                 except select source_entity_id from named_cl),
  lda as (select * from lda_client_all_issue_spend())
  select jsonb_build_object(
    'document_count', (select count(*) from fam),
    'family_count', (select count(distinct fk) from fam),
    'families_with_named_positions', (select count(distinct fk) from st where evidence_class = 'named'),
    'families_topical_only', (select count(*) from (select distinct fk from st where evidence_class = 'topical'
                                                     except select distinct fk from st where evidence_class = 'named') q),
    'named_entities', (select count(distinct source_entity_id) from st where evidence_class = 'named'),
    'named_edges', (select count(*) from st where evidence_class = 'named'),
    'topical_only_entities', (select count(*) from (select distinct source_entity_id from st where evidence_class = 'topical'
                                                     except select source_entity_id from st where evidence_class = 'named') q),
    'topical_edges', (select count(*) from st where evidence_class = 'topical'),
    'named_clients', (select count(*) from named_cl),
    'named_clients_with_filings', (select count(*) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'named_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients', (select count(*) from topical_cl),
    'topical_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id));
$$;

create or replace function public.get_most_lobbied_regulations(p_limit integer default 30)
returns table(
  family_key text, outcome_id uuid, title text, status text, sectors text[], rule_action text,
  published_on date, document_count bigint, named_count bigint, topical_count bigint,
  lobbied_count bigint, supported_count bigint, opposed_count bigint, commented_count bigint,
  clients_with_filings bigint, clients_all_issue_spend numeric, top_entities jsonb)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with fam as (
    select po.id, po.title, po.status, po.sectors, po.metadata, po.date,
           regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  -- one row per (family, entity): the stance types it holds across the family
  fe as (
    select fk, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for' and evidence_class = 'named') lobbied,
           bool_or(relationship_type = 'advocated_for') supported,
           bool_or(relationship_type in ('opposed', 'advocated_against')) opposed,
           bool_or(relationship_type = 'commented_on') commented
    from st group by 1, 2),
  -- ranked by entities whose filing or record names the rule
  top as (
    select fk, count(*) filter (where named) named_count,
           count(*) filter (where not named) topical_count,
           count(*) filter (where lobbied) lobbied_count,
           count(*) filter (where supported) supported_count,
           count(*) filter (where opposed) opposed_count,
           count(*) filter (where commented) commented_count
    from fe group by 1
    having count(*) filter (where named) > 0
    order by 2 desc, 3 desc, 1
    limit p_limit),
  edges_per_doc as (select target_outcome_id, count(*) filter (where evidence_class = 'named') n from st group by 1),
  -- representative document: not a correction, then most named edges, then earliest
  rep as (
    select distinct on (fam.fk) fam.fk, fam.id, fam.title, fam.status,
           fam.metadata->>'rule_action' rule_action, fam.date
    from fam join top using (fk)
    left join edges_per_doc c on c.target_outcome_id = fam.id
    order by fam.fk, (coalesce(fam.metadata->>'fr_action_raw', '') ilike '%correct%') asc,
             coalesce(c.n, 0) desc, fam.date asc nulls last, fam.id),
  docs as (
    select fam.fk, count(distinct fam.id) n,
           coalesce(array_agg(distinct s order by s) filter (where s is not null), '{}'::text[]) sectors
    from fam join top using (fk) left join unnest(fam.sectors) s on true
    group by 1),
  spend as (
    select fe.fk,
           count(*) filter (where l.client_entity_id is not null) clients_with_filings,
           coalesce(sum(l.total), 0) spend
    from fe join top using (fk)
    left join lda_client_all_issue_spend() l on l.client_entity_id = fe.source_entity_id
    where fe.lobbied
    group by 1),
  ranked as (
    select fe.fk, fe.source_entity_id, e.name, e.type,
           case when fe.opposed then 'opposed' when fe.supported then 'advocated_for'
                when fe.commented then 'commented_on' else 'lobbied_for' end rel,
           coalesce(l.total, 0) lda,
           row_number() over (partition by fe.fk order by
             case when fe.opposed then 1 when fe.supported then 2 when fe.commented then 3 else 4 end,
             coalesce(l.total, 0) desc, e.name) rn
    from fe join top using (fk)
    join entities e on e.id = fe.source_entity_id
    left join lda_client_all_issue_spend() l on l.client_entity_id = fe.source_entity_id
    where fe.named),
  ents as (
    select fk, jsonb_agg(jsonb_build_object('id', source_entity_id, 'name', name, 'type', type,
                 'relationship_type', rel, 'lda_spend', lda) order by rn) top_entities
    from ranked where rn <= 10 group by 1)
  select top.fk, rep.id, rep.title, rep.status, docs.sectors, rep.rule_action, rep.date,
         docs.n, top.named_count, top.topical_count, top.lobbied_count, top.supported_count,
         top.opposed_count, top.commented_count,
         coalesce(spend.clients_with_filings, 0), coalesce(spend.spend, 0),
         coalesce(ents.top_entities, '[]'::jsonb)
  from top
  join rep using (fk)
  join docs using (fk)
  left join spend using (fk)
  left join ents using (fk)
  order by top.named_count desc, top.topical_count desc, top.fk;
$$;

create or replace function public.get_regulation_sector_lobbying()
returns table(
  sector text, family_count bigint, document_count bigint, families_with_named_positions bigint,
  families_topical_only bigint, named_entities bigint, topical_only_entities bigint,
  lobbying_clients bigint, clients_with_filings bigint, clients_all_issue_spend numeric,
  top_family_outcome_id uuid, top_family_title text, top_family_named_count bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with fam as (
    select po.id, po.title, po.sectors, po.metadata, po.date,
           regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  fs as (select fam.fk, fam.id, s sector from fam, unnest(fam.sectors) s),
  sec_fam as (select distinct sector, fk from fs),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  fe as (
    select fk, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for' and evidence_class = 'named') lobbied
    from st group by 1, 2),
  fam_pos as (
    select fk, count(*) filter (where named) named_n, count(*) filter (where not named) topical_n
    from fe group by 1),
  -- one row per (sector, entity): a client is counted once per card
  sec_ent as (
    select sf.sector, fe.source_entity_id, bool_or(fe.named) named, bool_or(fe.lobbied) lobbied
    from sec_fam sf join fe on fe.fk = sf.fk
    group by 1, 2),
  sec_spend as (
    select se.sector,
           count(*) filter (where se.named) named_entities,
           count(*) filter (where not se.named) topical_only_entities,
           count(*) filter (where se.lobbied) lobbying_clients,
           count(*) filter (where se.lobbied and l.client_entity_id is not null) clients_with_filings,
           coalesce(sum(l.total) filter (where se.lobbied), 0) spend
    from sec_ent se
    left join lda_client_all_issue_spend() l on l.client_entity_id = se.source_entity_id
    group by 1),
  sec_counts as (
    select sf.sector, count(distinct sf.fk) family_count, count(distinct sf.id) document_count,
           count(distinct sf.fk) filter (where fp.named_n > 0) families_with_named_positions,
           count(distinct sf.fk) filter (where coalesce(fp.named_n, 0) = 0 and fp.topical_n > 0) families_topical_only
    from fs sf left join fam_pos fp on fp.fk = sf.fk
    group by 1),
  edges_per_doc as (select target_outcome_id, count(*) filter (where evidence_class = 'named') n from st group by 1),
  top_fam as (
    select distinct on (sf.sector) sf.sector, sf.fk, fp.named_n
    from sec_fam sf join fam_pos fp on fp.fk = sf.fk
    where fp.named_n > 0
    order by sf.sector, fp.named_n desc, sf.fk),
  top_doc as (
    select distinct on (tf.sector) tf.sector, fam.id, fam.title, tf.named_n
    from top_fam tf join fam on fam.fk = tf.fk
    left join edges_per_doc c on c.target_outcome_id = fam.id
    order by tf.sector, (coalesce(fam.metadata->>'fr_action_raw', '') ilike '%correct%') asc,
             coalesce(c.n, 0) desc, fam.date asc nulls last, fam.id)
  select sc.sector, sc.family_count, sc.document_count, sc.families_with_named_positions,
         sc.families_topical_only, coalesce(ss.named_entities, 0), coalesce(ss.topical_only_entities, 0),
         coalesce(ss.lobbying_clients, 0), coalesce(ss.clients_with_filings, 0), coalesce(ss.spend, 0),
         td.id, td.title, td.named_n
  from sec_counts sc
  left join sec_spend ss on ss.sector = sc.sector
  left join top_doc td on td.sector = sc.sector
  order by coalesce(ss.spend, 0) desc, coalesce(ss.named_entities, 0) desc, sc.family_count desc, sc.sector;
$$;

-- ---------------------------------------------------------------------------
-- 3. /deregulation
-- ---------------------------------------------------------------------------

-- Rolled-back rules are policy outcomes of any type whose rule_action is
-- withdrawn, repealed or amended (the Federal Register loader's reading of
-- the document action field). Stance edges from government and legislative
-- bodies are left out of the "who lobbied" figures; the issuing agencies
-- are rendered separately from metadata.fr_agencies.
create or replace function public.get_deregulation_stats()
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with rb as (
    select po.id, po.date, po.metadata->>'rule_action' action
    from policy_outcomes po
    where po.metadata->>'rule_action' in ('withdrawn', 'repealed', 'amended')),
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
$$;

create or replace function public.get_deregulation_rules(p_limit integer default 50)
returns table(
  id uuid, title text, status text, rule_action text, issued_by text[], published_on date,
  effective_on date, sectors text[], named_count bigint, topical_count bigint, lobbied_count bigint,
  supported_count bigint, opposed_count bigint, commented_count bigint, top_entities jsonb)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with rb as (
    select po.id, po.title, po.status, po.sectors, po.metadata, po.date
    from policy_outcomes po
    where po.metadata->>'rule_action' in ('withdrawn', 'repealed', 'amended')),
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
    -- fallback for outcomes without fr_agencies: government bodies with an issuing edge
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
$$;

create or replace function public.get_deregulation_advocates(p_limit integer default 20)
returns table(entity_id uuid, name text, type text, rule_count bigint, named_rule_count bigint,
              topical_rule_count bigint, edge_count bigint, all_issue_lda_spend numeric, has_filings boolean)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with rb as (
    select po.id from policy_outcomes po
    where po.metadata->>'rule_action' in ('withdrawn', 'repealed', 'amended')),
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
$$;

create or replace function public.get_deregulation_sector_breakdown()
returns table(sector text, rule_count bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(s, 'untagged'), count(distinct po.id)
  from policy_outcomes po
  left join unnest(po.sectors) s on true
  where po.metadata->>'rule_action' in ('withdrawn', 'repealed', 'amended')
  group by 1
  order by 2 desc, 1;
$$;

-- Service role only, like the lobbying page functions (migration 270).
revoke execute on function public.regulation_family_key(uuid, jsonb, text) from public, anon, authenticated;
revoke execute on function public.outcome_stance_edges() from public, anon, authenticated;
revoke execute on function public.lda_client_all_issue_spend() from public, anon, authenticated;
revoke execute on function public.get_regulation_lobbying_stats() from public, anon, authenticated;
revoke execute on function public.get_most_lobbied_regulations(integer) from public, anon, authenticated;
revoke execute on function public.get_regulation_sector_lobbying() from public, anon, authenticated;
revoke execute on function public.get_deregulation_stats() from public, anon, authenticated;
revoke execute on function public.get_deregulation_rules(integer) from public, anon, authenticated;
revoke execute on function public.get_deregulation_advocates(integer) from public, anon, authenticated;
revoke execute on function public.get_deregulation_sector_breakdown() from public, anon, authenticated;
