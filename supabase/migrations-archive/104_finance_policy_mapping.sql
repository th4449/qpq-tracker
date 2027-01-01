-- 104_finance_policy_mapping.sql
-- Finance -> policy mapping (Phase 1).
--
-- Connects financial-sector political spending to specific capital-requirements
-- votes, enforcement decisions, and rulemakings, integrated with the tracker's
-- existing datasets rather than duplicating them:
--
--   * policy_events link to existing policy_outcomes (via outcome_id), so the
--     positions, votes, and lobbying edges already attached to a regulation
--     row come through for free.
--   * financial_sector_taxonomy maps its slugs onto the sector slugs already on
--     entities (finance_banking, crypto, insurance) and onto LDA lobbying issue
--     codes (BAN, FIN, INS, CPI), so the money side joins to real tagged rows.
--   * get_policy_event_spending() aggregates donations and lobbying for an event
--     the same way get_sector_dashboard aggregates for a sector.
--
-- Conventions follow 003_ingest_tables.sql: uuid PKs, text + CHECK in place of
-- enums, jsonb metadata, and the public-read / service-role-write RLS quartet.
-- The whole migration is idempotent (IF NOT EXISTS, drop-then-create policies,
-- ON CONFLICT upserts) so it is safe to run more than once.


-- =============================================================================
-- Table: financial_sector_taxonomy
-- Controlled vocabulary of firm categories, mapped onto the sector slugs that
-- already tag entities and onto LDA lobbying issue codes.
-- =============================================================================

create table if not exists financial_sector_taxonomy (
  id                    uuid        primary key default gen_random_uuid(),
  slug                  text        not null unique,
  label                 text        not null,
  category              text        not null
                                    constraint fst_category_check
                                    check (category in (
                                      'banking', 'markets', 'asset_management',
                                      'insurance', 'nonbank_credit', 'digital_assets'
                                    )),
  description           text,
  naics_codes           text[]      not null default '{}',
  sic_codes             text[]      not null default '{}',
  -- OpenSecrets/CRP FIRE catcodes (F1000 commercial banks, F2000 securities &
  -- investment, F3000 insurance).
  opensecrets_codes     text[]      not null default '{}',
  -- Sector slugs already used on entities.sectors, so aggregation lands on the
  -- rows the FEC/LDA ingest already tagged (finance_banking, crypto, insurance).
  entity_sector_slugs   text[]      not null default '{}',
  -- LDA lobbying general-issue-area codes relevant to this category.
  lda_issue_codes       text[]      not null default '{}',
  metadata              jsonb       not null default '{}',
  created_at            timestamptz not null default now()
);

create index if not exists idx_fst_category on financial_sector_taxonomy (category);
create index if not exists idx_fst_naics on financial_sector_taxonomy using gin (naics_codes);
create index if not exists idx_fst_entity_sectors on financial_sector_taxonomy using gin (entity_sector_slugs);

alter table financial_sector_taxonomy enable row level security;

drop policy if exists "Allow public read access on financial_sector_taxonomy" on financial_sector_taxonomy;
drop policy if exists "Allow service role insert on financial_sector_taxonomy" on financial_sector_taxonomy;
drop policy if exists "Allow service role update on financial_sector_taxonomy" on financial_sector_taxonomy;
drop policy if exists "Allow service role delete on financial_sector_taxonomy" on financial_sector_taxonomy;
create policy "Allow public read access on financial_sector_taxonomy" on financial_sector_taxonomy for select using (true);
create policy "Allow service role insert on financial_sector_taxonomy" on financial_sector_taxonomy for insert with check (auth.role() = 'service_role');
create policy "Allow service role update on financial_sector_taxonomy" on financial_sector_taxonomy for update using (auth.role() = 'service_role');
create policy "Allow service role delete on financial_sector_taxonomy" on financial_sector_taxonomy for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: policy_events
-- One vote, enforcement decision, or rulemaking. Optionally linked to an
-- existing policy_outcomes row so it inherits that row's edges.
-- =============================================================================

create table if not exists policy_events (
  id                      uuid        primary key default gen_random_uuid(),
  slug                    text        not null unique,
  event_type              text        not null
                                      constraint policy_events_type_check
                                      check (event_type in ('vote', 'enforcement', 'rulemaking')),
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
  docket_or_bill_id       text,
  official_url            text,
  plain_language_summary  text,
  -- financial_sector_taxonomy slugs this event bears on.
  taxonomy_slugs          text[]      not null default '{}',
  -- Optional per-event override of the LDA issue codes used for the lobbying
  -- join; when empty the aggregation falls back to the taxonomy's codes.
  lda_issue_codes         text[]      not null default '{}',
  -- Link to the existing regulation/enforcement catalogue.
  outcome_id              uuid        references policy_outcomes (id) on delete set null,
  metadata                jsonb       not null default '{}',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists idx_policy_events_type on policy_events (event_type);
create index if not exists idx_policy_events_regulator on policy_events (regulator);
create index if not exists idx_policy_events_date on policy_events (event_date);
create index if not exists idx_policy_events_taxonomy on policy_events using gin (taxonomy_slugs);
create index if not exists idx_policy_events_outcome on policy_events (outcome_id);

alter table policy_events enable row level security;

drop policy if exists "Allow public read access on policy_events" on policy_events;
drop policy if exists "Allow service role insert on policy_events" on policy_events;
drop policy if exists "Allow service role update on policy_events" on policy_events;
drop policy if exists "Allow service role delete on policy_events" on policy_events;
create policy "Allow public read access on policy_events" on policy_events for select using (true);
create policy "Allow service role insert on policy_events" on policy_events for insert with check (auth.role() = 'service_role');
create policy "Allow service role update on policy_events" on policy_events for update using (auth.role() = 'service_role');
create policy "Allow service role delete on policy_events" on policy_events for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Table: policy_positions
-- Curated stances with explicit evidence. This complements (does not replace)
-- the stance edges already in relationships (advocated_for, opposed,
-- lobbied_for, commented_on); the detail view unions both. evidence_url is
-- required, enforcing the no-position-without-a-citation rule.
-- =============================================================================

create table if not exists policy_positions (
  id                  uuid        primary key default gen_random_uuid(),
  policy_event_id     uuid        not null references policy_events (id) on delete cascade,
  entity_id           uuid        not null references entities (id) on delete cascade,
  position            text        not null
                                  constraint policy_positions_position_check
                                  check (position in ('support', 'oppose', 'neutral', 'unknown')),
  evidence_type       text        not null
                                  constraint policy_positions_evidence_type_check
                                  check (evidence_type in (
                                    'public_statement', 'lobbying_disclosure',
                                    'trade_association_filing', 'regulatory_comment',
                                    'testimony', 'press_release'
                                  )),
  evidence_url        text        not null,
  evidence_date       date,
  taxonomy_slug       text        references financial_sector_taxonomy (slug),
  metadata            jsonb       not null default '{}',
  created_at          timestamptz not null default now(),
  constraint policy_positions_unique_event_entity_evidence
    unique (policy_event_id, entity_id, evidence_url)
);

create index if not exists idx_policy_positions_event on policy_positions (policy_event_id);
create index if not exists idx_policy_positions_entity on policy_positions (entity_id);
create index if not exists idx_policy_positions_position on policy_positions (position);

alter table policy_positions enable row level security;

drop policy if exists "Allow public read access on policy_positions" on policy_positions;
drop policy if exists "Allow service role insert on policy_positions" on policy_positions;
drop policy if exists "Allow service role update on policy_positions" on policy_positions;
drop policy if exists "Allow service role delete on policy_positions" on policy_positions;
create policy "Allow public read access on policy_positions" on policy_positions for select using (true);
create policy "Allow service role insert on policy_positions" on policy_positions for insert with check (auth.role() = 'service_role');
create policy "Allow service role update on policy_positions" on policy_positions for update using (auth.role() = 'service_role');
create policy "Allow service role delete on policy_positions" on policy_positions for delete using (auth.role() = 'service_role');


-- =============================================================================
-- Tag existing transactional rows, and extend the citation join table.
-- Mirrors entities.sectors[] (GIN indexed).
-- =============================================================================

alter table donations        add column if not exists financial_sector_tags text[] not null default '{}';
alter table lobbying_filings add column if not exists financial_sector_tags text[] not null default '{}';
create index if not exists idx_donations_fin_sector_tags on donations using gin (financial_sector_tags);
create index if not exists idx_lobbying_filings_fin_sector_tags on lobbying_filings using gin (financial_sector_tags);

alter table entity_source_links add column if not exists policy_event_id    uuid references policy_events (id) on delete cascade;
alter table entity_source_links add column if not exists policy_position_id uuid references policy_positions (id) on delete cascade;
create index if not exists idx_esl_policy_event on entity_source_links (policy_event_id);
create index if not exists idx_esl_policy_position on entity_source_links (policy_position_id);


-- =============================================================================
-- Function: get_policy_event_spending
-- Aggregates the tracked political spending and lobbying attributable to an
-- event's sectors, in the window around the event. Mirrors get_sector_dashboard.
-- Donations are filtered by the DONOR's existing sector tags; lobbying by LDA
-- issue code. Support/oppose split uses donations.metadata->>'support_oppose'.
-- Returns 0s (not fabricated numbers) when nothing matches.
-- =============================================================================

create or replace function get_policy_event_spending(p_event_slug text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with ev as (
    select * from policy_events where slug = p_event_slug limit 1
  ),
  codes as (
    select
      ev.id,
      ev.event_date,
      (select array_agg(distinct s)
         from financial_sector_taxonomy t, unnest(t.entity_sector_slugs) s
        where t.slug = any(ev.taxonomy_slugs)) as sector_slugs,
      case when array_length(ev.lda_issue_codes, 1) is not null
           then ev.lda_issue_codes
           else (select array_agg(distinct c)
                   from financial_sector_taxonomy t, unnest(t.lda_issue_codes) c
                  where t.slug = any(ev.taxonomy_slugs))
      end as issue_codes
    from ev
  ),
  win_don as (
    select d.amount, d.metadata->>'support_oppose' as so
    from donations d
    join entities e on e.id = d.donor_id
    join codes c on true
    where c.sector_slugs is not null
      and e.sectors && c.sector_slugs
      and (c.event_date is null
           or d.date between (c.event_date - interval '365 days') and c.event_date)
  ),
  win_lob as (
    select lf.amount
    from lobbying_filings lf
    join codes c on true
    where c.issue_codes is not null
      and lf.issue_area_codes && c.issue_codes
      and (c.event_date is null
           or lf.filing_year between (extract(year from c.event_date)::int - 1)
                                 and extract(year from c.event_date)::int)
  )
  select jsonb_build_object(
    'sector_slugs',    coalesce((select sector_slugs from codes), '{}'),
    'issue_codes',     coalesce((select issue_codes from codes), '{}'),
    'total_giving',    coalesce((select sum(amount) from win_don where so is distinct from 'O'), 0),
    'support_giving',  coalesce((select sum(amount) from win_don where so = 'S'), 0),
    'oppose_spending', coalesce((select sum(amount) from win_don where so = 'O'), 0),
    'donation_count',  (select count(*) from win_don),
    'lobbying_total',  coalesce((select sum(amount) from win_lob), 0),
    'lobbying_count',  (select count(*) from win_lob)
  );
$$;

grant execute on function get_policy_event_spending(text) to anon, authenticated, service_role;


-- =============================================================================
-- Seed the controlled vocabulary (schema-definitional reference data).
-- =============================================================================

insert into financial_sector_taxonomy
  (slug, label, category, description, naics_codes, opensecrets_codes, entity_sector_slugs, lda_issue_codes)
values
  ('gsib',           'Global systemically important bank', 'banking',        'US bank holding companies designated GSIBs, subject to the highest capital surcharges.', '{522110,522190}', '{F1000}', '{finance_banking}', '{BAN,FIN}'),
  ('large_bank',     'Large bank',                         'banking',        'Bank holding companies at or above the large-bank asset thresholds in capital and stress-test rules.', '{522110}', '{F1000}', '{finance_banking}', '{BAN,FIN}'),
  ('regional_bank',  'Regional bank',                      'banking',        'Mid-size regional bank holding companies below the largest-bank thresholds.', '{522110}', '{F1000}', '{finance_banking}', '{BAN,FIN}'),
  ('community_bank', 'Community bank',                     'banking',        'Small community banks and thrifts.', '{522110,522120}', '{F1000}', '{finance_banking}', '{BAN}'),
  ('idi',            'Insured depository institution',     'banking',        'FDIC-insured depository institutions as defined for deposit-insurance and resolution rules.', '{522110,522120}', '{F1000}', '{finance_banking}', '{BAN,FIN}'),
  ('nonbank_sifi',   'Non-bank systemically important financial institution', 'nonbank_credit', 'Non-bank firms designated, or considered, as systemically important by FSOC.', '{523,525}', '{F2000}', '{finance_banking}', '{FIN,BAN}'),
  ('broker_dealer',  'Broker-dealer',                      'markets',        'Registered securities broker-dealers subject to SEC net-capital and market rules.', '{523120}', '{F2000}', '{finance_banking}', '{FIN}'),
  ('hedge_fund',     'Hedge fund',                         'asset_management','Private funds pursuing hedge strategies, subject to private-fund adviser rules.', '{523910,525990}', '{F2000}', '{finance_banking}', '{FIN}'),
  ('private_equity', 'Private equity',                     'asset_management','Private equity fund managers and their advisers.', '{523910,525990}', '{F2000}', '{finance_banking}', '{FIN}'),
  ('private_credit', 'Private credit',                     'nonbank_credit', 'Non-bank direct lenders and private-credit fund managers.', '{522298,523910}', '{F2000}', '{finance_banking}', '{FIN,BAN}'),
  ('insurance',      'Insurance',                          'insurance',      'Life, property, and casualty insurers and insurance holding companies.', '{524113,524126}', '{F3000}', '{insurance}', '{INS}'),
  ('crypto',         'Crypto',                             'digital_assets', 'Digital-asset exchanges, issuers, and service providers.', '{523999}', '{}', '{crypto}', '{FIN}'),
  ('fintech',        'Fintech',                            'digital_assets', 'Technology-first financial services firms and non-bank payment providers.', '{522320,522390}', '{}', '{finance_banking,crypto}', '{FIN}')
on conflict (slug) do update set
  label = excluded.label,
  category = excluded.category,
  description = excluded.description,
  naics_codes = excluded.naics_codes,
  opensecrets_codes = excluded.opensecrets_codes,
  entity_sector_slugs = excluded.entity_sector_slugs,
  lda_issue_codes = excluded.lda_issue_codes;


-- =============================================================================
-- Seed the launch policy events. Each is a verified real event (see the design
-- doc). outcome_id self-links to an existing policy_outcomes row where one
-- exists, matched on the Federal Register document number (coalescing the three
-- metadata keys used across ingest passes) or, for a curated row, on title.
-- Events with no matching row (older than the FR ingest window, or enforcement
-- actions not catalogued) link to null and stand on their official_url.
-- =============================================================================

insert into policy_events
  (slug, event_type, regulator, title, event_date, comment_period_start, comment_period_end,
   docket_or_bill_id, official_url, plain_language_summary, taxonomy_slugs, lda_issue_codes, outcome_id)
values
  ('basel-iii-endgame-proposal', 'rulemaking', 'fed',
   'Regulatory Capital Rule: Large Banking Organizations and Banking Organizations With Significant Trading Activity',
   '2023-09-18', '2023-09-18', '2023-11-30',
   'FR 2023-19200 / RIN 7100-AG64',
   'https://www.federalregister.gov/documents/2023/09/18/2023-19200/regulatory-capital-rule-large-banking-organizations-and-banking-organizations-with-significant',
   'The Basel III endgame proposal would raise capital requirements for the largest US banks by overhauling how they measure credit, market, and operational risk. The agencies re-proposed it in 2026 and have not finalized it.',
   '{gsib,large_bank}', '{BAN,FIN}',
   (select id from policy_outcomes where coalesce(metadata->>'fr_document_number', metadata->>'document_id', metadata->>'fr_doc_num') = '2023-19200' order by date desc nulls last limit 1)),

  ('volcker-covered-funds-amendments-2020', 'rulemaking', 'fed',
   'Prohibitions and Restrictions on Proprietary Trading and Certain Interests in, and Relationships With, Hedge Funds and Private Equity Funds',
   '2020-06-25', null, null,
   '85 FR 46422',
   'https://www.sec.gov/newsroom/press-releases/2020-143',
   'The 2020 Volcker Rule amendments loosened the restrictions on banks investing in and sponsoring hedge funds and private equity funds.',
   '{large_bank,broker_dealer}', '{BAN,FIN}',
   null),

  ('cfpb-payday-lending-rule-2017', 'rulemaking', 'cfpb',
   'Payday, Vehicle Title, and Certain High-Cost Installment Loans',
   '2017-11-17', null, null,
   'RIN 3170-AA40 / FR 2017-21808',
   'https://www.federalregister.gov/documents/2017/11/17/2017-21808/payday-vehicle-title-and-certain-high-cost-installment-loans',
   'The 2017 payday rule required lenders to verify that borrowers could repay high-cost small-dollar loans before issuing them.',
   '{private_credit}', '{CPI,BAN}',
   null),

  ('cfpb-payday-lending-revocation-2020', 'rulemaking', 'cfpb',
   'Payday, Vehicle Title, and Certain High-Cost Installment Loans (Revocation Rule)',
   '2020-07-22', null, null,
   'RIN 3170-AA80 / FR 2020-14935',
   'https://www.federalregister.gov/documents/2020/07/22/2020-14935/payday-vehicle-title-and-certain-high-cost-installment-loans',
   'The 2020 revocation rule rescinded the 2017 mandatory-underwriting provisions, leaving the payment-withdrawal limits in place.',
   '{private_credit}', '{CPI,BAN}',
   null),

  ('sec-private-fund-advisers-2023', 'rulemaking', 'sec',
   'Private Fund Advisers; Documentation of Registered Investment Adviser Compliance Reviews',
   '2023-08-23', null, null,
   'Release IA-6383',
   'https://www.sec.gov/rules-regulations/2023/08/s7-03-22',
   'The private-fund-adviser rules imposed new disclosure, audit, and fairness requirements on advisers to hedge funds and private equity funds. The Fifth Circuit vacated them in 2024.',
   '{hedge_fund,private_equity}', '{FIN}',
   (select id from policy_outcomes where coalesce(metadata->>'fr_document_number', metadata->>'document_id', metadata->>'fr_doc_num') = '2023-18660' order by date desc nulls last limit 1)),

  ('cra-modernization-2023', 'rulemaking', 'occ',
   'Community Reinvestment Act',
   '2023-10-24', null, null,
   '89 FR 6574 / FR 2023-25797',
   'https://www.federalreserve.gov/newsevents/pressreleases/bcreg20231024a.htm',
   'The 2023 CRA modernization updated how bank lending to lower-income communities is assessed for the era of mobile and online banking.',
   '{large_bank,community_bank}', '{BAN}',
   (select id from policy_outcomes where coalesce(metadata->>'fr_document_number', metadata->>'document_id', metadata->>'fr_doc_num') = '2023-25797' order by date desc nulls last limit 1)),

  ('fdic-idi-resolution-rule-2024', 'rulemaking', 'fdic',
   'Resolution Plans Required for Insured Depository Institutions With $100 Billion or More in Total Assets',
   '2024-06-20', null, null,
   'FR 2024-13982 / RIN 3064-AF90',
   'https://www.federalregister.gov/documents/2024/07/09/2024-13982/resolution-plans-required-for-insured-depository-institutions-with-100-billion-or-more-in-total',
   'The 2024 FDIC rule requires large insured depository institutions to file detailed plans for how they could be wound down without disrupting the financial system.',
   '{idi,large_bank}', '{BAN,FIN}',
   (select id from policy_outcomes where coalesce(metadata->>'fr_document_number', metadata->>'document_id', metadata->>'fr_doc_num') = '2024-13982' order by date desc nulls last limit 1)),

  ('cftc-swap-execution-facility-2013', 'rulemaking', 'cftc',
   'Core Principles and Other Requirements for Swap Execution Facilities',
   '2013-05-16', null, null,
   '78 FR 33476 / 17 CFR Part 37',
   'https://www.federalregister.gov/documents/2013/06/04/2013-12242/core-principles-and-other-requirements-for-swap-execution-facilities',
   'The 2013 swap-execution-facility rules implemented the Dodd-Frank requirement to move standardized swaps onto regulated trading platforms.',
   '{broker_dealer}', '{FIN}',
   null),

  ('wells-fargo-sales-practices-2020', 'enforcement', 'doj',
   'Wells Fargo Sales-Practices Resolution',
   '2020-02-21', null, null,
   'DOJ OPA, 2020-02-21',
   'https://www.justice.gov/archives/opa/pr/wells-fargo-agrees-pay-3-billion-resolve-criminal-and-civil-investigations-sales-practices',
   'Wells Fargo agreed to pay 3 billion dollars to resolve criminal and civil investigations into the opening of millions of unauthorized customer accounts.',
   '{large_bank}', '{BAN,CPI}',
   null),

  ('credit-suisse-guilty-plea-2014', 'enforcement', 'doj',
   'Credit Suisse Guilty Plea',
   '2014-05-19', null, null,
   'DOJ OPA, 2014-05-19',
   'https://www.justice.gov/archives/opa/pr/credit-suisse-pleads-guilty-conspiracy-aid-and-assist-us-taxpayers-filing-false-returns',
   'Credit Suisse pleaded guilty and paid 2.6 billion dollars for conspiring to help US taxpayers hide assets and evade taxes.',
   '{large_bank}', '{BAN,FIN}',
   null),

  ('deutsche-bank-fcpa-fraud-2021', 'enforcement', 'doj',
   'Deutsche Bank FCPA and Commodities-Fraud Resolution',
   '2021-01-08', null, null,
   'DOJ OPA, 2021-01-08',
   'https://www.justice.gov/archives/opa/pr/deutsche-bank-agrees-pay-over-130-million-resolve-foreign-corrupt-practices-act-and-fraud',
   'Deutsche Bank entered a deferred prosecution agreement and paid more than 130 million dollars to resolve foreign-bribery and commodities-fraud charges.',
   '{large_bank}', '{BAN,FIN}',
   null),

  ('sec-climate-disclosure-2024', 'rulemaking', 'sec',
   'The Enhancement and Standardization of Climate-Related Disclosures for Investors',
   '2024-03-06', null, null,
   'Release 33-11275',
   'https://www.sec.gov/rules-regulations/2024/03/s7-10-22',
   'The SEC climate-disclosure rule would have required public companies to report climate-related risks and, for larger filers, some greenhouse-gas emissions. The SEC stayed it weeks later.',
   '{large_bank}', '{FIN}',
   (select id from policy_outcomes where title = 'SEC Climate Disclosure Rule' order by date desc nulls last limit 1)),

  ('fsoc-nonbank-determinations-2023', 'rulemaking', 'fsoc',
   'Guidance on Nonbank Financial Company Determinations',
   '2023-11-03', null, null,
   'FR 2023-25053',
   'https://www.federalregister.gov/documents/2023/11/17/2023-25053/guidance-on-nonbank-financial-company-determinations',
   'The 2023 FSOC guidance restored a more direct path for designating non-bank financial companies as systemically important and subjecting them to Federal Reserve supervision.',
   '{nonbank_sifi}', '{FIN,BAN}',
   (select id from policy_outcomes where coalesce(metadata->>'fr_document_number', metadata->>'document_id', metadata->>'fr_doc_num') = '2023-25053' order by date desc nulls last limit 1))

on conflict (slug) do update set
  event_type = excluded.event_type,
  regulator = excluded.regulator,
  title = excluded.title,
  event_date = excluded.event_date,
  comment_period_start = excluded.comment_period_start,
  comment_period_end = excluded.comment_period_end,
  docket_or_bill_id = excluded.docket_or_bill_id,
  official_url = excluded.official_url,
  plain_language_summary = excluded.plain_language_summary,
  taxonomy_slugs = excluded.taxonomy_slugs,
  lda_issue_codes = excluded.lda_issue_codes,
  outcome_id = excluded.outcome_id,
  updated_at = now();
