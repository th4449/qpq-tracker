-- 104_finance_policy_mapping.sql
-- Finance -> policy mapping feature (Stage 1 stubs).
--
-- Adds the tables needed to connect financial-sector political spending to the
-- specific capital-requirements votes, enforcement decisions, and rulemakings
-- that particular entities are positioned to benefit from:
--
--   financial_sector_taxonomy — controlled vocabulary of firm categories
--                               (GSIB, IDI, broker-dealer, hedge fund, etc.)
--   policy_events             — a single vote / enforcement action / rulemaking
--   policy_positions          — one entity's stance on one policy_event, with
--                               a citation to the evidence for that stance
--
-- It also tags the existing donations and lobbying_filings rows with the
-- financial-sector taxonomy so the money side of the join is queryable.
--
-- This migration is idempotency-friendly (slug/unique keys on ingested rows)
-- and follows the established conventions in this repo:
--   * uuid primary keys (gen_random_uuid())
--   * text + CHECK constraints instead of Postgres enums
--   * metadata jsonb not null default '{}'
--   * the four-policy RLS quartet (public read, service-role write)
--
-- NO external financial or policy data is ingested here. The only rows
-- inserted are the controlled vocabulary in financial_sector_taxonomy, which
-- is schema-definitional reference data (the enumerated firm categories), not
-- scraped data. policy_events and policy_positions ship empty; ingestion is
-- Stage 2.


-- =============================================================================
-- Table: financial_sector_taxonomy
-- A controlled vocabulary of NAICS/SIC codes and firm categories relevant to
-- capital-requirements votes, enforcement, and rulemaking. Rows here are the
-- canonical slugs that get attached to donations, lobbying, entities, and
-- policy_events so the finance side of the join is consistent.
-- =============================================================================

create table financial_sector_taxonomy (
  id                        uuid        primary key default gen_random_uuid(),
  slug                      text        not null unique,
  label                     text        not null,
  -- Broad grouping: 'banking', 'markets', 'asset_management', 'insurance',
  -- 'nonbank_credit', 'digital_assets'. Kept as free text (with a CHECK) so a
  -- future category is one constraint edit, not a data migration.
  category                  text        not null
                                        constraint fst_category_check
                                        check (category in (
                                          'banking', 'markets', 'asset_management',
                                          'insurance', 'nonbank_credit', 'digital_assets'
                                        )),
  description               text,
  -- Codes that let us tag transactional rows from bulk data by industry code.
  naics_codes               text[]      not null default '{}',
  sic_codes                 text[]      not null default '{}',
  -- OpenSecrets/CRP industry "catcodes" in the Finance/Insurance/Real Estate
  -- (FIRE) sector: F1000 commercial banks, F2000 securities & investment,
  -- F3000 insurance, F4000 real estate. Refined against CRP_Categories.txt
  -- in Stage 2.
  opensecrets_codes         text[]      not null default '{}',
  metadata                  jsonb       not null default '{}',
  created_at                timestamptz not null default now()
);

create index idx_fst_category on financial_sector_taxonomy (category);
create index idx_fst_naics on financial_sector_taxonomy using gin (naics_codes);
create index idx_fst_opensecrets on financial_sector_taxonomy using gin (opensecrets_codes);

alter table financial_sector_taxonomy enable row level security;

create policy "Allow public read access on financial_sector_taxonomy"
  on financial_sector_taxonomy for select using (true);

create policy "Allow service role insert on financial_sector_taxonomy"
  on financial_sector_taxonomy for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on financial_sector_taxonomy"
  on financial_sector_taxonomy for update using (auth.role() = 'service_role');

create policy "Allow service role delete on financial_sector_taxonomy"
  on financial_sector_taxonomy for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: policy_events
-- One vote, enforcement decision, or rulemaking issued or opposed by a US
-- financial regulator. This is the spine of the feature: every position and
-- every dollar aggregation hangs off a policy_event.
--
-- policy_events is deliberately distinct from the existing policy_outcomes
-- table. policy_outcomes is a broad editorial catalogue of outcomes across all
-- sectors; policy_events is a narrow, docket-anchored record with a comment
-- window and a regulator, purpose-built for the finance mapping. When a
-- policy_event corresponds to an existing outcome, outcome_id links them.
-- =============================================================================

create table policy_events (
  id                      uuid        primary key default gen_random_uuid(),
  -- Stable, human-readable key used in URLs (/policy/basel-iii-endgame-proposal)
  -- and as the idempotency key for re-ingestion.
  slug                    text        not null unique,
  event_type              text        not null
                                      constraint policy_events_type_check
                                      check (event_type in (
                                        'vote', 'enforcement', 'rulemaking'
                                      )),
  regulator               text        not null
                                      constraint policy_events_regulator_check
                                      check (regulator in (
                                        'fed', 'occ', 'fdic', 'sec', 'cftc',
                                        'cfpb', 'doj', 'treasury', 'fincen',
                                        'fsoc', 'congress', 'other'
                                      )),
  title                   text        not null,
  event_date              date,
  comment_period_start    date,
  comment_period_end      date,
  -- Docket number, RIN, bill number, release number, or litigation-release id.
  docket_or_bill_id       text,
  official_url            text,
  plain_language_summary  text,
  -- The financial-sector taxonomy slugs this event bears on. Denormalized
  -- text[] (mirrors entities.sectors) so "events touching GSIBs" is one filter.
  taxonomy_slugs          text[]      not null default '{}',
  -- Optional link to the broader editorial outcome catalogue.
  outcome_id              uuid        references policy_outcomes (id) on delete set null,
  metadata                jsonb       not null default '{}',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index idx_policy_events_type on policy_events (event_type);
create index idx_policy_events_regulator on policy_events (regulator);
create index idx_policy_events_date on policy_events (event_date);
create index idx_policy_events_taxonomy on policy_events using gin (taxonomy_slugs);
create index idx_policy_events_outcome on policy_events (outcome_id);

alter table policy_events enable row level security;

create policy "Allow public read access on policy_events"
  on policy_events for select using (true);

create policy "Allow service role insert on policy_events"
  on policy_events for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on policy_events"
  on policy_events for update using (auth.role() = 'service_role');

create policy "Allow service role delete on policy_events"
  on policy_events for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: policy_positions
-- One entity's stance on one policy_event, with the evidence that establishes
-- the stance. Per credibility invariant #3, no position without a citation:
-- evidence_url is required.
-- =============================================================================

create table policy_positions (
  id                  uuid        primary key default gen_random_uuid(),
  policy_event_id     uuid        not null
                                  references policy_events (id) on delete cascade,
  entity_id           uuid        not null
                                  references entities (id) on delete cascade,
  position            text        not null
                                  constraint policy_positions_position_check
                                  check (position in (
                                    'support', 'oppose', 'neutral', 'unknown'
                                  )),
  evidence_type       text        not null
                                  constraint policy_positions_evidence_type_check
                                  check (evidence_type in (
                                    'public_statement', 'lobbying_disclosure',
                                    'trade_association_filing', 'regulatory_comment',
                                    'testimony', 'press_release'
                                  )),
  -- Required: every position must cite the document that establishes it.
  evidence_url        text        not null,
  evidence_date       date,
  -- The taxonomy slug describing the position-taker's sector for this event,
  -- so "how did GSIBs line up on Basel III endgame" is a direct query.
  taxonomy_slug       text        references financial_sector_taxonomy (slug),
  metadata            jsonb       not null default '{}',
  created_at          timestamptz not null default now(),

  -- Idempotency: one row per (event, entity, evidence document).
  constraint policy_positions_unique_event_entity_evidence
    unique (policy_event_id, entity_id, evidence_url)
);

create index idx_policy_positions_event on policy_positions (policy_event_id);
create index idx_policy_positions_entity on policy_positions (entity_id);
create index idx_policy_positions_position on policy_positions (position);
create index idx_policy_positions_taxonomy on policy_positions (taxonomy_slug);

alter table policy_positions enable row level security;

create policy "Allow public read access on policy_positions"
  on policy_positions for select using (true);

create policy "Allow service role insert on policy_positions"
  on policy_positions for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on policy_positions"
  on policy_positions for update using (auth.role() = 'service_role');

create policy "Allow service role delete on policy_positions"
  on policy_positions for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Tag existing transactional rows with the financial-sector taxonomy.
-- These arrays hold financial_sector_taxonomy.slug values. Mirrors the
-- entities.sectors[] pattern (GIN indexed, union-merged on update), so the
-- money side of the finance->policy join is filterable the same way.
-- =============================================================================

alter table donations
  add column financial_sector_tags text[] not null default '{}';

alter table lobbying_filings
  add column financial_sector_tags text[] not null default '{}';

create index idx_donations_fin_sector_tags on donations using gin (financial_sector_tags);
create index idx_lobbying_filings_fin_sector_tags on lobbying_filings using gin (financial_sector_tags);


-- =============================================================================
-- Extend the citation join table so policy_events and policy_positions can be
-- backed by sources the same way donations, votes, and lobbying filings are.
-- =============================================================================

alter table entity_source_links
  add column policy_event_id    uuid references policy_events (id) on delete cascade;

alter table entity_source_links
  add column policy_position_id uuid references policy_positions (id) on delete cascade;

create index idx_esl_policy_event on entity_source_links (policy_event_id);
create index idx_esl_policy_position on entity_source_links (policy_position_id);


-- =============================================================================
-- Seed the controlled vocabulary. This is schema-definitional reference data
-- (the enumerated firm categories the feature is built around), not ingested
-- external data. The codes are conservative starting points; Stage 2 will
-- refine the exact NAICS/SIC/OpenSecrets mappings against the source manuals.
-- =============================================================================

insert into financial_sector_taxonomy (slug, label, category, description, naics_codes, opensecrets_codes) values
  ('gsib',            'Global systemically important bank', 'banking',        'US bank holding companies designated GSIBs, subject to the highest capital surcharges.', '{522110,522190}', '{F1000}'),
  ('large_bank',      'Large bank',                         'banking',        'Bank holding companies at or above the large-bank asset thresholds used in capital and stress-test rules.', '{522110}', '{F1000}'),
  ('regional_bank',   'Regional bank',                      'banking',        'Mid-size regional bank holding companies below the largest-bank thresholds.', '{522110}', '{F1000}'),
  ('community_bank',  'Community bank',                     'banking',        'Small community banks and thrifts.', '{522110,522120}', '{F1000}'),
  ('idi',             'Insured depository institution',     'banking',        'FDIC-insured depository institutions as defined for deposit-insurance and resolution rules.', '{522110,522120}', '{F1000}'),
  ('nonbank_sifi',    'Non-bank systemically important financial institution', 'nonbank_credit', 'Non-bank firms designated, or considered for designation, as systemically important by FSOC.', '{523,525}', '{F2000}'),
  ('broker_dealer',   'Broker-dealer',                      'markets',        'Registered securities broker-dealers subject to SEC net-capital and market rules.', '{523120}', '{F2000}'),
  ('hedge_fund',      'Hedge fund',                         'asset_management','Private funds pursuing hedge strategies, subject to private-fund adviser rules.', '{523910,525990}', '{F2000}'),
  ('private_equity',  'Private equity',                     'asset_management','Private equity fund managers and their advisers.', '{523910,525990}', '{F2000}'),
  ('private_credit',  'Private credit',                     'nonbank_credit', 'Non-bank direct lenders and private-credit fund managers.', '{522298,523910}', '{F2000}'),
  ('insurance',       'Insurance',                          'insurance',      'Life, property, and casualty insurers and insurance holding companies.', '{524113,524126}', '{F3000}'),
  ('crypto',          'Crypto',                             'digital_assets', 'Digital-asset exchanges, issuers, and service providers.', '{523999}', '{}'),
  ('fintech',         'Fintech',                            'digital_assets', 'Technology-first financial services firms and non-bank payment providers.', '{522320,522390}', '{}');
