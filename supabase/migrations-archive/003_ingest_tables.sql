-- 003_ingest_tables.sql
-- Adds three tables needed for automated data ingestion at scale:
--   votes              — individual roll call votes by member
--   financial_transactions — congressional stock trades and financial disclosures
--   lobbying_filings   — structured lobbying disclosure records
--
-- These tables store normalized data from external APIs (Congress.gov, FEC,
-- OpenSecrets, House/Senate eFD). Relationship edges (voted_on, invested_in,
-- lobbied_for) are still stored in the relationships table; these tables
-- hold the granular source data that backs those edges.


-- =============================================================================
-- Table: votes
-- Individual roll call votes by member, linked to both the member entity
-- and the bill policy_outcome.
-- =============================================================================

create table votes (
  id                  uuid          primary key default gen_random_uuid(),
  member_entity_id    uuid          not null
                                    references entities (id) on delete cascade,
  outcome_id          uuid          not null
                                    references policy_outcomes (id) on delete cascade,
  chamber             text          not null
                                    constraint votes_chamber_check
                                    check (chamber in ('house', 'senate')),
  congress            integer       not null,
  session             integer,
  roll_number         integer       not null,
  vote_position       text          not null
                                    constraint votes_position_check
                                    check (vote_position in (
                                      'yea', 'nay', 'not_voting', 'present'
                                    )),
  vote_date           date,
  source_url          text,
  metadata            jsonb         not null default '{}',

  constraint votes_unique_member_outcome_roll
    unique (member_entity_id, outcome_id, roll_number)
);

create index idx_votes_member on votes (member_entity_id);
create index idx_votes_outcome on votes (outcome_id);
create index idx_votes_date on votes (vote_date);

-- RLS: public read, service role write
alter table votes enable row level security;

create policy "Allow public read access on votes"
  on votes for select using (true);

create policy "Allow service role insert on votes"
  on votes for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on votes"
  on votes for update using (auth.role() = 'service_role');

create policy "Allow service role delete on votes"
  on votes for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: financial_transactions
-- Congressional stock trades and financial disclosure items (assets, income,
-- positions, liabilities).
-- =============================================================================

create table financial_transactions (
  id                  uuid          primary key default gen_random_uuid(),
  member_entity_id    uuid          not null
                                    references entities (id) on delete cascade,
  ticker              text,
  asset_name          text          not null,
  transaction_type    text          not null
                                    constraint financial_transactions_type_check
                                    check (transaction_type in (
                                      'purchase', 'sale', 'exchange',
                                      'holding', 'income', 'liability'
                                    )),
  amount_range_low    numeric(15,2),
  amount_range_high   numeric(15,2),
  transaction_date    date,
  disclosure_date     date,
  chamber             text
                                    constraint financial_transactions_chamber_check
                                    check (chamber in ('house', 'senate')),
  source_url          text,
  metadata            jsonb         not null default '{}'
);

create index idx_financial_transactions_member on financial_transactions (member_entity_id);
create index idx_financial_transactions_ticker on financial_transactions (ticker);
create index idx_financial_transactions_date on financial_transactions (transaction_date);

-- RLS
alter table financial_transactions enable row level security;

create policy "Allow public read access on financial_transactions"
  on financial_transactions for select using (true);

create policy "Allow service role insert on financial_transactions"
  on financial_transactions for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on financial_transactions"
  on financial_transactions for update using (auth.role() = 'service_role');

create policy "Allow service role delete on financial_transactions"
  on financial_transactions for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: lobbying_filings
-- Structured lobbying disclosure records from Senate LDA or OpenSecrets bulk.
-- =============================================================================

create table lobbying_filings (
  id                    uuid          primary key default gen_random_uuid(),
  registrant_entity_id  uuid          references entities (id) on delete set null,
  client_entity_id      uuid          references entities (id) on delete set null,
  filing_type           text,
  filing_year           integer,
  filing_period         text,
  amount                numeric(15,2),
  issue_area_codes      text[]        not null default '{}',
  specific_issues       text,
  bills_referenced      text[]        not null default '{}',
  lobbyists             jsonb         not null default '[]',
  source_url            text,
  filing_uuid           text          unique,
  metadata              jsonb         not null default '{}'
);

create index idx_lobbying_filings_registrant on lobbying_filings (registrant_entity_id);
create index idx_lobbying_filings_client on lobbying_filings (client_entity_id);
create index idx_lobbying_filings_year on lobbying_filings (filing_year);

-- RLS
alter table lobbying_filings enable row level security;

create policy "Allow public read access on lobbying_filings"
  on lobbying_filings for select using (true);

create policy "Allow service role insert on lobbying_filings"
  on lobbying_filings for insert with check (auth.role() = 'service_role');

create policy "Allow service role update on lobbying_filings"
  on lobbying_filings for update using (auth.role() = 'service_role');

create policy "Allow service role delete on lobbying_filings"
  on lobbying_filings for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Add entity_source_links support for new tables
-- =============================================================================

alter table entity_source_links
  add column vote_id uuid references votes (id) on delete cascade,
  add column financial_transaction_id uuid references financial_transactions (id) on delete cascade,
  add column lobbying_filing_id uuid references lobbying_filings (id) on delete cascade;
