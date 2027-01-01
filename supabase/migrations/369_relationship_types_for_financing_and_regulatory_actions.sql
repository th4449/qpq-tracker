-- Migration 369: relationship types for secured financing, loans, regulatory
-- actions, grants, meetings and partnerships, and one more evidence type.
-- 2026-12-04.
--
-- The tracker had no way to state that one company lent money to another, or
-- that an agency issued a decision about a company, without borrowing a type
-- that says something else ("gave_money_to", "benefited"). The types below
-- keep these facts apart from donations and from each other.
--
--   provided_secured_financing_to   lender -> borrower, loan backed by collateral
--   lent_to                         lender -> borrower, any other loan
--   repaid_debt_through             debtor -> trustee or paying agent
--   took_regulatory_action          agency or official -> decision (an outcome)
--   subject_of_regulatory_action    company -> decision (an outcome)
--   awarded_grant_to                government body -> recipient of a grant
--   met_with                        person -> person or office
--   partnered_with                  either direction
--
-- Investment (invested_in), political contributions (donated_to), corporate
-- ownership (subsidiary_of, owned_by, parent_of) and lobbying retainers
-- (employed_by with the text "Hired <firm> to lobby ...", shown on the site
-- as "Retained") already have their own types and are left as they are.
--
-- Evidence type "corporate_disclosure" covers a company's own filing with a
-- regulator, its press release or its website. Until now such sources had to
-- be filed under "news_report" or "government_record".

alter table public.relationships drop constraint relationships_relationship_type_check;
alter table public.relationships add constraint relationships_relationship_type_check
  check (relationship_type = any (array[
    'advocated_for', 'advocated_against', 'affiliated_with', 'appointed', 'benefited',
    'commented_on', 'contracted_with', 'defrauded', 'donated_to', 'employed_by', 'enabled',
    'founded', 'funded_by', 'funded_research_at', 'gave_money_to', 'held_office',
    'instrument_of', 'investigated_by', 'invested_in', 'is_target_of', 'issued_rule',
    'lobbied_for', 'member_of', 'opposed', 'opposed_candidate_due_to_position_on', 'oversees',
    'owned_by', 'owns_stock_in', 'parent_of', 'part_of_coalition_with', 'priority_bill_for',
    'proposed_rule', 'published_research_for', 'rebranded_as', 'shaped_policy', 'subsidiary_of',
    'supported_candidate_due_to_position_on', 'voted_on', 'worked_for',
    -- added by this migration
    'awarded_grant_to', 'lent_to', 'met_with', 'partnered_with',
    'provided_secured_financing_to', 'repaid_debt_through',
    'subject_of_regulatory_action', 'took_regulatory_action'
  ]::text[]));

alter table public.relationships drop constraint relationships_evidence_type_check;
alter table public.relationships add constraint relationships_evidence_type_check
  check (evidence_type = any (array[
    'public_comment', 'lobbying_disclosure', 'committee_oversight', 'vote_record',
    'donation_record', 'government_record', 'sector_inference', 'news_report',
    -- added by this migration
    'corporate_disclosure'
  ]::text[]));

-- Hand-entered records carry a key in metadata so that a migration can be run
-- twice without writing the record twice.
create index if not exists relationships_record_key_idx
  on public.relationships ((metadata->>'record_key'))
  where (metadata->>'record_key') is not null;

-- Returns the id of the record with this name and type, creating it if absent.
-- An existing record is left as it is.
create or replace function public.qpq_record_entity(
  p_name text, p_type text, p_description text,
  p_external_ids jsonb default '{}'::jsonb,
  p_metadata jsonb default '{}'::jsonb,
  p_sectors text[] default '{}'::text[])
returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v uuid;
begin
  select id into v from entities where lower(name) = lower(p_name) and type = p_type;
  if v is null then
    insert into entities (name, type, description, external_ids, metadata, sectors)
    values (p_name, p_type, p_description,
            coalesce(p_external_ids, '{}'::jsonb), coalesce(p_metadata, '{}'::jsonb),
            coalesce(p_sectors, '{}'::text[]))
    returning id into v;
  end if;
  return v;
end;
$fn$;

-- Writes or rewrites the outcome that carries this slug in metadata.
create or replace function public.qpq_record_outcome(
  p_slug text, p_title text, p_description text, p_type text, p_date date,
  p_status text, p_official_url text,
  p_metadata jsonb default '{}'::jsonb,
  p_sectors text[] default '{}'::text[])
returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v uuid;
begin
  select id into v from policy_outcomes where metadata->>'outcome_slug' = p_slug limit 1;
  if v is null then
    insert into policy_outcomes (title, description, type, date, status, official_url, metadata, sectors)
    values (p_title, p_description, p_type, p_date, p_status, p_official_url,
            coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('outcome_slug', p_slug),
            coalesce(p_sectors, '{}'::text[]))
    returning id into v;
  else
    update policy_outcomes
       set title = p_title, description = p_description, type = p_type, date = p_date,
           status = p_status, official_url = p_official_url,
           metadata = metadata || coalesce(p_metadata, '{}'::jsonb),
           sectors = coalesce(p_sectors, '{}'::text[])
     where id = v;
  end if;
  return v;
end;
$fn$;

-- Writes or rewrites the relationship that carries this key in metadata.
create or replace function public.qpq_record_relationship(
  p_key text, p_source uuid, p_target_entity uuid, p_target_outcome uuid,
  p_type text, p_description text, p_date date, p_source_url text,
  p_evidence_type text, p_metadata jsonb default '{}'::jsonb)
returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v uuid;
begin
  if p_source is null or (p_target_entity is null) = (p_target_outcome is null) then
    raise exception 'record %: a source and exactly one target are required', p_key;
  end if;
  select id into v from relationships where metadata->>'record_key' = p_key limit 1;
  if v is null then
    insert into relationships (source_entity_id, target_entity_id, target_outcome_id, relationship_type,
                               description, date, source_url, evidence_type, metadata)
    values (p_source, p_target_entity, p_target_outcome, p_type, p_description, p_date, p_source_url,
            p_evidence_type, coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('record_key', p_key))
    returning id into v;
  else
    update relationships
       set source_entity_id = p_source, target_entity_id = p_target_entity,
           target_outcome_id = p_target_outcome, relationship_type = p_type,
           description = p_description, date = p_date, source_url = p_source_url,
           evidence_type = p_evidence_type,
           metadata = coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('record_key', p_key)
     where id = v;
  end if;
  return v;
end;
$fn$;

revoke all on function public.qpq_record_entity(text, text, text, jsonb, jsonb, text[]) from public, anon, authenticated;
revoke all on function public.qpq_record_outcome(text, text, text, text, date, text, text, jsonb, text[]) from public, anon, authenticated;
revoke all on function public.qpq_record_relationship(text, uuid, uuid, uuid, text, text, date, text, text, jsonb) from public, anon, authenticated;
