-- 013_government_contracts.sql
-- Task #19: Separate government contracts into their own table.
--
-- Background. The donations table was being used for two semantically different
-- things at once: actual political money (PAC contributions, individual donations,
-- independent expenditures) AND federal contract / grant awards from USASpending.gov.
-- The latter accounted for $817B and was distorting every leaderboard, network, and
-- aggregation in the app, forcing every query to add a metadata->>'source' filter.
--
-- This migration:
--   1. Creates a dedicated government_contracts table modeled on USASpending fields.
--   2. Retypes 3,894 rows that were mistyped as type='government_contract' but were
--      actually FEC PAC disbursements (direct_contribution -> pac, IE -> IE).
--   3. Moves the remaining 489 rows where type='government_contract' (450 from
--      USASpending, 39 from various seed scripts) into the new table.
--   4. Deletes those rows from donations.
--   5. Tightens the donations.type CHECK to remove 'government_contract', so future
--      ingestion can't pollute the donations table again.


-- =============================================================================
-- 1. Create government_contracts table
-- =============================================================================

create table if not exists government_contracts (
  id              uuid          primary key default gen_random_uuid(),
  agency_id       uuid          references entities (id) on delete cascade,
  recipient_id    uuid          not null
                                references entities (id) on delete cascade,
  amount          numeric(15,2) not null,
  award_date      date,
  end_date        date,
  award_id        text,
  award_type      text,
  description     text,
  funding_agency  text,
  source_url      text,
  cycle           integer,
  metadata        jsonb         not null default '{}',
  created_at      timestamptz   not null default now()
);

create index if not exists idx_government_contracts_agency_id
  on government_contracts (agency_id);

create index if not exists idx_government_contracts_recipient_id
  on government_contracts (recipient_id);

create index if not exists idx_government_contracts_award_date
  on government_contracts (award_date);

create unique index if not exists idx_government_contracts_award_id_unique
  on government_contracts (award_id)
  where award_id is not null;


-- =============================================================================
-- 2. Retype mistyped FEC PAC disbursements
-- These rows have type='government_contract' but are actually PAC contributions
-- captured from FEC disbursement data. Their metadata->>'type' tells us which
-- of the legitimate donations.type values they should be.
-- =============================================================================

update donations
set type = case
  when metadata->>'type' = 'independent_expenditure' then 'independent_expenditure'
  else 'pac'
end
where type = 'government_contract'
  and metadata->>'source' = 'fec_pac_disbursements';


-- =============================================================================
-- 3. Move remaining government_contract rows into the new table
-- After step 2, what is left is genuine contract data (USASpending) plus a few
-- dozen seed-script rows that were seeded with type='government_contract'.
-- =============================================================================

insert into government_contracts (
  id,
  agency_id,
  recipient_id,
  amount,
  award_date,
  end_date,
  award_id,
  award_type,
  description,
  funding_agency,
  source_url,
  cycle,
  metadata,
  created_at
)
select
  id,
  donor_id,
  recipient_id,
  amount,
  date,
  case
    when metadata ? 'end_date' and metadata->>'end_date' ~ '^\d{4}-\d{2}-\d{2}$'
      then (metadata->>'end_date')::date
    else null
  end,
  metadata->>'award_id',
  metadata->>'award_type',
  metadata->>'description',
  metadata->>'funding_agency',
  source_url,
  cycle,
  metadata,
  now()
from donations
where type = 'government_contract'
on conflict do nothing;


-- =============================================================================
-- 4. Delete the moved rows from donations
-- =============================================================================

delete from donations
where type = 'government_contract';


-- =============================================================================
-- 5. Tighten the donations.type CHECK constraint
-- Drop the existing constraint and recreate without 'government_contract'.
-- This ensures future ingestion writes contracts to the new table only.
-- =============================================================================

alter table donations
  drop constraint if exists donations_type_check;

alter table donations
  add constraint donations_type_check
  check (type in (
    'individual',
    'pac',
    'party',
    'independent_expenditure'
  ));


-- =============================================================================
-- 6. Row-Level Security on the new table
-- Public read, service-role write (matches every other table).
-- =============================================================================

alter table government_contracts enable row level security;

create policy "Allow public read access on government_contracts"
  on government_contracts for select
  using (true);

create policy "Allow service role insert on government_contracts"
  on government_contracts for insert
  with check (auth.role() = 'service_role');

create policy "Allow service role update on government_contracts"
  on government_contracts for update
  using (auth.role() = 'service_role');

create policy "Allow service role delete on government_contracts"
  on government_contracts for delete
  using (auth.role() = 'service_role');
