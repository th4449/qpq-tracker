-- 015_enrich_bernie_moreno.sql
-- Task #21: deep-profile enrichment for Bernie Moreno (R-OH).
--
-- The QPQ pattern: Moreno is a Cleveland car dealer turned blockchain
-- entrepreneur (Champ Titles, est. 2018) who unseated Senate Banking Chair
-- Sherrod Brown in November 2024 in an upset powered by approximately $40M
-- in independent expenditures from crypto-industry PACs Fairshake and
-- Defend American Jobs (funded primarily by Coinbase and Ripple). He now
-- sits on the Senate Banking, Housing, and Urban Affairs Committee
-- including the Subcommittee on Digital Assets, directly overseeing the
-- industry that funded his election.
--
-- This migration mirrors the Rick Scott enrichment playbook from earlier
-- in the project. It updates the Bernie Moreno entity, creates related
-- career and committee entities, adds the relationships, and dedupes
-- duplicate donation rows that were inserted by re-running the
-- fec-pac-disbursements ingestion.
--
-- Sources: Wikipedia, congress.gov, FEC, CNBC, Bloomberg, CoinDesk, Axios.


-- =============================================================================
-- 1. Update Bernie Moreno's description and sectors
-- =============================================================================

update entities
set description = 'U.S. Senator from Ohio (R, 2025-present). Born February 14, 1967 in Bogota, Colombia; grew up in Florida after family immigrated. University of Michigan graduate. Built Bernie Moreno Companies, a network of more than a dozen car dealerships in Greater Cleveland from 2005 onward. Founded Champ Titles in 2018, a blockchain company digitizing vehicle title and registration records. Defeated three-term Democratic Senator Sherrod Brown (the chair of Senate Banking) in November 2024 in an upset powered by approximately $40M in independent expenditures from crypto-industry PACs Fairshake and Defend American Jobs (funded primarily by Coinbase and Ripple). Sits on the Senate Banking, Housing, and Urban Affairs Committee, including the Subcommittee on Digital Assets, which oversees the industry that funded his election.',
    sectors = ARRAY['pep','crypto','finance_banking']::text[]
where id = '22c4448a-da80-497d-9b61-eff27185b4a2';


-- =============================================================================
-- 2. Create related career and institutional entities
-- =============================================================================

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Champ Titles, Inc.', 'organization',
  'Cleveland-based blockchain company founded by Bernie Moreno in 2018 that digitizes vehicle title and registration records. The company sells the technology to U.S. states and dealers.',
  jsonb_build_object('internal_key', 'org:champ_titles'),
  jsonb_build_object('source', 'enrichment_moreno', 'founded_year', 2018),
  ARRAY['crypto']::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'org:champ_titles');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Bernie Moreno Companies', 'organization',
  'A Cleveland-area network of more than a dozen automobile dealerships built and run by Bernie Moreno after he moved to Ohio in 2005. He largely divested before his 2024 Senate run.',
  jsonb_build_object('internal_key', 'org:bernie_moreno_companies'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'org:bernie_moreno_companies');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Senate Committee on Banking, Housing, and Urban Affairs', 'legislative_body',
  'United States Senate committee with jurisdiction over banking, financial institutions, securities, urban development, and digital assets.',
  jsonb_build_object('internal_key', 'cmte:senate_banking'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'cmte:senate_banking');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Senate Banking Subcommittee on Digital Assets', 'legislative_body',
  'Subcommittee of the Senate Banking Committee with jurisdiction over cryptocurrency, stablecoin, blockchain, and central bank digital currency policy. Created in the 119th Congress.',
  jsonb_build_object('internal_key', 'cmte:senate_banking_digital_assets'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'cmte:senate_banking_digital_assets');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Senate Committee on Commerce, Science, and Transportation', 'legislative_body',
  'United States Senate committee with jurisdiction over interstate commerce, science, technology, telecommunications, and transportation policy.',
  jsonb_build_object('internal_key', 'cmte:senate_commerce'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'cmte:senate_commerce');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Senate Committee on Homeland Security and Governmental Affairs', 'legislative_body',
  'United States Senate committee with jurisdiction over homeland security, federal workforce, government oversight, and the District of Columbia.',
  jsonb_build_object('internal_key', 'cmte:senate_hsgac'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'cmte:senate_hsgac');

insert into entities (name, type, description, external_ids, metadata, sectors)
select 'Senate Committee on the Budget', 'legislative_body',
  'United States Senate committee with jurisdiction over the federal budget and budget reconciliation.',
  jsonb_build_object('internal_key', 'cmte:senate_budget'),
  jsonb_build_object('source', 'enrichment_moreno'),
  ARRAY[]::text[]
where not exists (select 1 from entities where external_ids->>'internal_key' = 'cmte:senate_budget');


-- =============================================================================
-- 3. Add relationships
-- =============================================================================

do $$
declare
  moreno_id uuid := '22c4448a-da80-497d-9b61-eff27185b4a2';
  cmte_id uuid := '0c2c2e46-2f59-4edb-9a53-1702a77a3f0c';
  champ uuid;
  bmc uuid;
  banking uuid;
  banking_da uuid;
  commerce uuid;
  hsgac uuid;
  budget uuid;
begin
  select id into champ from entities where external_ids->>'internal_key' = 'org:champ_titles';
  select id into bmc from entities where external_ids->>'internal_key' = 'org:bernie_moreno_companies';
  select id into banking from entities where external_ids->>'internal_key' = 'cmte:senate_banking';
  select id into banking_da from entities where external_ids->>'internal_key' = 'cmte:senate_banking_digital_assets';
  select id into commerce from entities where external_ids->>'internal_key' = 'cmte:senate_commerce';
  select id into hsgac from entities where external_ids->>'internal_key' = 'cmte:senate_hsgac';
  select id into budget from entities where external_ids->>'internal_key' = 'cmte:senate_budget';

  -- On a fresh preview the two ingested source entities are absent.
  -- Apply each edge only when both of its endpoints exist.
  insert into relationships (source_entity_id, target_entity_id, relationship_type, description, date, source_url)
  select edge.source_id, edge.target_id, edge.kind, edge.description, edge.date::date, edge.url
  from (values
    (moreno_id, champ, 'founded', 'Founded Champ Titles in 2018, a blockchain company digitizing vehicle title and registration records.', '2018-01-01', 'https://en.wikipedia.org/wiki/Bernie_Moreno'),
    (moreno_id, bmc, 'founded', 'Built Bernie Moreno Companies, a network of more than a dozen car dealerships in Greater Cleveland, after moving to Ohio in 2005.', '2005-01-01', 'https://en.wikipedia.org/wiki/Bernie_Moreno'),
    (cmte_id, moreno_id, 'advocated_for', 'BERNIE MORENO FOR SENATE is the principal campaign committee (FEC C00837484) that supported Bernie Moreno 2024 Senate campaign.', null, 'https://www.fec.gov/data/committee/C00837484/'),
    (moreno_id, banking, 'employed_by', 'Member of the Senate Banking, Housing, and Urban Affairs Committee in the 119th Congress.', '2025-01-03', 'https://www.congress.gov/member/bernie-moreno/M001242/committees'),
    (moreno_id, banking_da, 'employed_by', 'Member of the Senate Banking Subcommittee on Digital Assets in the 119th Congress, which directly oversees the cryptocurrency industry that funded his election with approximately $40M in independent expenditures.', '2025-01-03', 'https://www.congress.gov/member/bernie-moreno/M001242/committees'),
    (moreno_id, commerce, 'employed_by', 'Member of the Senate Committee on Commerce, Science, and Transportation in the 119th Congress.', '2025-01-03', 'https://www.congress.gov/member/bernie-moreno/M001242/committees'),
    (moreno_id, hsgac, 'employed_by', 'Member of the Senate Committee on Homeland Security and Governmental Affairs in the 119th Congress.', '2025-01-03', 'https://www.congress.gov/member/bernie-moreno/M001242/committees'),
    (moreno_id, budget, 'employed_by', 'Member of the Senate Committee on the Budget in the 119th Congress.', '2025-01-03', 'https://www.congress.gov/member/bernie-moreno/M001242/committees')
  ) as edge(source_id, target_id, kind, description, date, url)
  join entities source on source.id = edge.source_id
  join entities target on target.id = edge.target_id;
end $$;


-- =============================================================================
-- 4. Dedupe Moreno donation rows
-- The fec-pac-disbursements ingestion was rerun multiple times and inserted
-- duplicate $12M and $7.6M Defend American Jobs rows. Using row_number
-- (uuid-safe; min(uuid) is not defined in Postgres) keep one row per
-- (donor_id, recipient_id, amount, date) tuple.
-- =============================================================================

with ranked as (
  select id, row_number() over (
    partition by donor_id, recipient_id, amount, date
    order by id
  ) as rn
  from donations
  where recipient_id in ('22c4448a-da80-497d-9b61-eff27185b4a2','0c2c2e46-2f59-4edb-9a53-1702a77a3f0c')
    and metadata->>'source' = 'fec_pac_disbursements'
)
delete from donations
where id in (select id from ranked where rn > 1);
