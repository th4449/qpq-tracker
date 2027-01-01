-- 001_initial_schema.sql
-- Quid Pro Quo Tracker - Initial Database Schema
-- Creates all core tables, indexes, and row-level security policies.
-- Run this migration against your Supabase project to set up the database.


-- =============================================================================
-- Extensions
-- =============================================================================

-- pg_trgm enables fuzzy text search using trigram matching.
-- This powers the search bar that finds entities even with typos or partial names.
create extension if not exists pg_trgm with schema public;


-- =============================================================================
-- Table: entities
-- The central table. Every person, organization, PAC, government body, and
-- legislative body is stored here. All other tables reference back to this one.
-- =============================================================================

create table entities (
  id            uuid        primary key default gen_random_uuid(),
  name          text        not null,
  type          text        not null
                            constraint entities_type_check
                            check (type in (
                              'person',
                              'organization',
                              'pac',
                              'government_body',
                              'legislative_body'
                            )),
  description   text,
  external_ids  jsonb       not null default '{}',
  metadata      jsonb       not null default '{}',
  image_url     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Speed up filtering by entity type (person, organization, etc.)
create index idx_entities_type on entities (type);

-- Trigram index on name for fuzzy search (handles typos and partial matches)
create index idx_entities_name_trgm on entities using gin (name gin_trgm_ops);


-- =============================================================================
-- Table: donations
-- Every financial transaction from a donor entity to a recipient entity.
-- Tracks campaign contributions, PAC spending, and independent expenditures.
-- =============================================================================

create table donations (
  id              uuid          primary key default gen_random_uuid(),
  donor_id        uuid          not null
                                references entities (id) on delete cascade,
  recipient_id    uuid          not null
                                references entities (id) on delete cascade,
  amount          numeric(15,2) not null,
  date            date          not null,
  fec_filing_id   text,
  cycle           integer,
  type            text
                                constraint donations_type_check
                                check (type in (
                                  'individual',
                                  'pac',
                                  'party',
                                  'independent_expenditure'
                                )),
  source_url      text,
  metadata        jsonb         not null default '{}'
);

-- Speed up queries like "show all donations FROM this entity"
create index idx_donations_donor_id on donations (donor_id);

-- Speed up queries like "show all donations TO this entity"
create index idx_donations_recipient_id on donations (recipient_id);

-- Speed up date-range filtering on the timeline view
create index idx_donations_date on donations (date);


-- =============================================================================
-- Table: policy_outcomes
-- Legislative votes, regulatory actions, executive orders, enforcement
-- decisions, appointments, and court rulings linked to the money pipeline.
-- =============================================================================

create table policy_outcomes (
  id            uuid  primary key default gen_random_uuid(),
  title         text  not null,
  description   text,
  type          text
                      constraint policy_outcomes_type_check
                      check (type in (
                        'legislation',
                        'regulation',
                        'enforcement',
                        'executive_order',
                        'appointment',
                        'court_ruling'
                      )),
  date          date,
  status        text
                      constraint policy_outcomes_status_check
                      check (status in (
                        'introduced',
                        'passed',
                        'failed',
                        'enacted',
                        'dismissed',
                        'pending'
                      )),
  official_url  text,
  metadata      jsonb not null default '{}'
);

-- Speed up filtering outcomes by type (legislation, regulation, etc.)
create index idx_policy_outcomes_type on policy_outcomes (type);

-- Speed up date-range filtering on the timeline view
create index idx_policy_outcomes_date on policy_outcomes (date);


-- =============================================================================
-- Table: relationships
-- Connects any entity to any other entity OR to a policy outcome.
-- The check constraint ensures each relationship points to exactly one target,
-- either another entity or a policy outcome, but never both and never neither.
-- =============================================================================

create table relationships (
  id                  uuid  primary key default gen_random_uuid(),
  source_entity_id    uuid  not null
                            references entities (id) on delete cascade,
  target_entity_id    uuid
                            references entities (id) on delete cascade,
  target_outcome_id   uuid
                            references policy_outcomes (id) on delete cascade,
  relationship_type   text  not null
                            constraint relationships_type_check
                            check (relationship_type in (
                              'donated_to',
                              'lobbied_for',
                              'voted_on',
                              'employed_by',
                              'appointed',
                              'advocated_for',
                              'opposed',
                              'enabled'
                            )),
  description         text,
  date                date,
  source_url          text,
  metadata            jsonb not null default '{}',

  -- Exactly one of the two target columns must be populated.
  -- This prevents dangling relationships that point nowhere
  -- and relationships that ambiguously point to two things at once.
  constraint relationships_exactly_one_target
    check (
      (target_entity_id is not null and target_outcome_id is null)
      or
      (target_entity_id is null and target_outcome_id is not null)
    )
);

-- Speed up queries like "show all relationships FROM this entity"
create index idx_relationships_source_entity_id on relationships (source_entity_id);

-- Speed up queries like "show all relationships TO this entity"
create index idx_relationships_target_entity_id on relationships (target_entity_id);

-- Speed up queries like "show all relationships TO this policy outcome"
create index idx_relationships_target_outcome_id on relationships (target_outcome_id);


-- =============================================================================
-- Table: sources
-- Every article, filing, or document cited in the database.
-- The unique constraint on url prevents duplicate source entries.
-- =============================================================================

create table sources (
  id                  uuid  primary key default gen_random_uuid(),
  title               text  not null,
  url                 text  not null unique,
  publication         text,
  date                date,
  type                text
                            constraint sources_type_check
                            check (type in (
                              'article',
                              'filing',
                              'court_document',
                              'press_release',
                              'government_record'
                            )),
  extracted_entities  jsonb not null default '{}'
);


-- =============================================================================
-- Table: entity_source_links
-- Join table that connects entities, donations, outcomes, and relationships
-- back to their source citations. This ensures every data point in the
-- database is traceable to its origin document or filing.
-- =============================================================================

create table entity_source_links (
  id                uuid  primary key default gen_random_uuid(),
  entity_id         uuid  references entities (id) on delete cascade,
  donation_id       uuid  references donations (id) on delete cascade,
  outcome_id        uuid  references policy_outcomes (id) on delete cascade,
  relationship_id   uuid  references relationships (id) on delete cascade,
  source_id         uuid  not null
                          references sources (id) on delete cascade
);


-- =============================================================================
-- Trigger: auto-update the updated_at timestamp on entities
-- Fires whenever a row in the entities table is modified, so the updated_at
-- column always reflects the most recent change.
-- =============================================================================

create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger set_entities_updated_at
  before update on entities
  for each row
  execute function update_updated_at_column();


-- =============================================================================
-- Row-Level Security (RLS)
-- All tables allow public read access (anyone can query the data).
-- Write operations (insert, update, delete) are restricted to the
-- authenticated service role, which is used only by server-side scripts
-- and is never exposed to the browser.
-- =============================================================================

-- Enable RLS on every table
alter table entities            enable row level security;
alter table donations           enable row level security;
alter table policy_outcomes     enable row level security;
alter table relationships       enable row level security;
alter table sources             enable row level security;
alter table entity_source_links enable row level security;

-- Public read access: anyone can SELECT from these tables
create policy "Allow public read access on entities"
  on entities for select
  using (true);

create policy "Allow public read access on donations"
  on donations for select
  using (true);

create policy "Allow public read access on policy_outcomes"
  on policy_outcomes for select
  using (true);

create policy "Allow public read access on relationships"
  on relationships for select
  using (true);

create policy "Allow public read access on sources"
  on sources for select
  using (true);

create policy "Allow public read access on entity_source_links"
  on entity_source_links for select
  using (true);

-- Service role write access: only the service role key can insert data.
-- The service role bypasses RLS entirely in Supabase, so these policies
-- exist as documentation and defense-in-depth. The anon key cannot write.
create policy "Allow service role insert on entities"
  on entities for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on entities"
  on entities for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on entities"
  on entities for delete
  using (auth.role() = 'service_role');

create policy "Allow service role insert on donations"
  on donations for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on donations"
  on donations for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on donations"
  on donations for delete
  using (auth.role() = 'service_role');

create policy "Allow service role insert on policy_outcomes"
  on policy_outcomes for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on policy_outcomes"
  on policy_outcomes for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on policy_outcomes"
  on policy_outcomes for delete
  using (auth.role() = 'service_role');

create policy "Allow service role insert on relationships"
  on relationships for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on relationships"
  on relationships for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on relationships"
  on relationships for delete
  using (auth.role() = 'service_role');

create policy "Allow service role insert on sources"
  on sources for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on sources"
  on sources for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on sources"
  on sources for delete
  using (auth.role() = 'service_role');

create policy "Allow service role insert on entity_source_links"
  on entity_source_links for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on entity_source_links"
  on entity_source_links for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on entity_source_links"
  on entity_source_links for delete
  using (auth.role() = 'service_role');
