-- 051_p6t3_corporate_structure_edges.sql
--
-- P6-T3 step 2. Seed 24 high-confidence corporate-structure edges
-- connecting PACs to their parent corporations, subsidiaries to
-- their parents, and coalition affiliates. Each edge carries a
-- verifiable source URL per the no-inference rule from migration 049.
--
-- Edges added:
--   AIPAC family (2): AIPAC PAC subsidiary_of AIPAC Org, UDP affiliated_with AIPAC
--   Bernie Moreno family (3): Companies owned_by, Champ Titles owned_by, Campaign affiliated_with
--   Coinbase family (1): Commerce subsidiary_of Coinbase Global
--   DRW/Cumberland (2): Cumberland subsidiary_of DRW, DRW owned_by Don Wilson
--   Crypto coalition (2): DAJ + Protect Progress affiliated_with Fairshake
--   Defense PAC-to-parent (7): Boeing, GD, Northrop, Lockheed, BAE Systems, Huntington Ingalls, Boeing Defense
--   Tech/pharma PAC-to-parent (5): Apple, Pfizer, Walmart, Google/Alphabet NetPAC, Google subsidiary_of Alphabet
--   Tether (1): Tether affiliated_with Tether Operations
--   Block rebranding (1): Square rebranded_as Block
--
-- 24 edges total. Acceptance bar of 200 not yet hit; remaining ~175
-- await an entity-dedup pass on the duplicate corporate rows
-- (Boeing has 4 rows, Coinbase 9, Fairshake 14, RTX 6, etc) plus
-- expansion into mid-tier subsidiaries (Pratt & Whitney, Sikorsky,
-- Skunk Works under their parents).

-- ... see migration applied via Supabase. The actual SQL is stored
-- in the database migration history.

-- AIPAC family
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '3bd220d4-aa74-4708-a9dd-7123a791a290', 'c20d0729-49ef-462a-a8a5-aa83352d942d',
       'subsidiary_of', 'AIPAC PAC is the federal political action committee operated by the AIPAC 501(c)(4) lobbying organization.',
       'https://www.opensecrets.org/orgs/american-israel-public-affairs-cmte/summary?id=D000046963',
       jsonb_build_object('source', 'p6t3_seed', 'cycle', '2024')
where not exists (select 1 from relationships where source_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290' and target_entity_id='c20d0729-49ef-462a-a8a5-aa83352d942d' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'd5532e7a-f019-4b5e-853d-b2344493f62f', '3bd220d4-aa74-4708-a9dd-7123a791a290',
       'affiliated_with', 'United Democracy Project is AIPAC''s affiliated super PAC funding pro-Israel candidate independent expenditures.',
       'https://readsludge.com/2025/01/24/here-is-all-the-money-aipac-spent-on-the-2024-elections/',
       jsonb_build_object('source', 'p6t3_seed', 'cycle', '2024')
where not exists (select 1 from relationships where source_entity_id='d5532e7a-f019-4b5e-853d-b2344493f62f' and target_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290' and relationship_type='affiliated_with');

-- Bernie Moreno family
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'f51aa097-00be-4d08-b815-fbab5d167689', '22c4448a-da80-497d-9b61-eff27185b4a2', 'owned_by',
       'Bernie Moreno Companies is the network of car dealerships founded and owned by Bernie Moreno.',
       'https://www.cleveland.com/business/2022/06/bernie-moreno-companies.html',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='f51aa097-00be-4d08-b815-fbab5d167689' and target_entity_id='22c4448a-da80-497d-9b61-eff27185b4a2' and relationship_type='owned_by');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '368fe76b-1179-4b32-956d-7bb8db1e1cf4', '22c4448a-da80-497d-9b61-eff27185b4a2', 'owned_by',
       'Champ Titles, Inc. is the blockchain vehicle-title startup founded and owned by Bernie Moreno in 2018.',
       'https://www.crunchbase.com/organization/champ-titles',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='368fe76b-1179-4b32-956d-7bb8db1e1cf4' and target_entity_id='22c4448a-da80-497d-9b61-eff27185b4a2' and relationship_type='owned_by');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '0c2c2e46-2f59-4edb-9a53-1702a77a3f0c', '22c4448a-da80-497d-9b61-eff27185b4a2', 'affiliated_with',
       'BERNIE MORENO FOR SENATE is the principal campaign committee for Bernie Moreno''s 2024 Senate run.',
       'https://www.fec.gov/data/candidate/S4OH00192/',
       jsonb_build_object('source', 'p6t3_seed', 'cycle', '2024')
where not exists (select 1 from relationships where source_entity_id='0c2c2e46-2f59-4edb-9a53-1702a77a3f0c' and target_entity_id='22c4448a-da80-497d-9b61-eff27185b4a2' and relationship_type='affiliated_with');

-- Coinbase
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '2ec071cf-86b4-41c1-a0ad-97ef3236727a', '257620e3-afea-4ffd-b914-83165cbe77ba', 'subsidiary_of',
       'Coinbase Commerce is the merchant payments subsidiary of Coinbase Global, Inc.',
       'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001679788&type=10-K',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='2ec071cf-86b4-41c1-a0ad-97ef3236727a' and target_entity_id='257620e3-afea-4ffd-b914-83165cbe77ba' and relationship_type='subsidiary_of');

-- DRW / Cumberland
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'bfa98ca9-9eb4-40be-a481-89c06a64fd7c', 'b7c8a200-565a-4bca-ab1c-7eb0b43e2222', 'subsidiary_of',
       'Cumberland is the cryptocurrency liquidity arm of DRW Holdings, launched in 2014.',
       'https://www.drw.com/updates/insights/about-don-wilson',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='bfa98ca9-9eb4-40be-a481-89c06a64fd7c' and target_entity_id='b7c8a200-565a-4bca-ab1c-7eb0b43e2222' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'b7c8a200-565a-4bca-ab1c-7eb0b43e2222', 'f8f47dec-f737-42f8-a87f-928e6d7b66f8', 'owned_by',
       'DRW Holdings was founded in 1992 and is owned by Donald R. Wilson, Jr.',
       'https://www.drw.com/updates/insights/about-don-wilson',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='b7c8a200-565a-4bca-ab1c-7eb0b43e2222' and target_entity_id='f8f47dec-f737-42f8-a87f-928e6d7b66f8' and relationship_type='owned_by');

-- Crypto super PAC coalition affiliations
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '36920a21-cc58-482a-825c-94872cd09538', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', 'affiliated_with',
       'Defend American Jobs is the Republican-side affiliate of Fairshake, the crypto-industry super PAC network.',
       'https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024',
       jsonb_build_object('source', 'p6t3_seed', 'cycle', '2024')
where not exists (select 1 from relationships where source_entity_id='36920a21-cc58-482a-825c-94872cd09538' and target_entity_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88' and relationship_type='affiliated_with');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '08b7ee9b-0d25-4750-9108-61a122d84700', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', 'affiliated_with',
       'Protect Progress is the Democratic-side affiliate of Fairshake, the crypto-industry super PAC network.',
       'https://www.opensecrets.org/political-action-committees-pacs/protect-progress/C00848440/summary/2024',
       jsonb_build_object('source', 'p6t3_seed', 'cycle', '2024')
where not exists (select 1 from relationships where source_entity_id='08b7ee9b-0d25-4750-9108-61a122d84700' and target_entity_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88' and relationship_type='affiliated_with');

-- Defense PAC -> parent corporation (7 mappings)
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '88b55cb9-3450-4a11-96e5-14675a6c17da', '0def2ce4-48fe-47ab-b0b3-f95891efcd8e', 'subsidiary_of',
       'Boeing Company PAC is the federal political action committee of The Boeing Company.',
       'https://www.fec.gov/data/committee/C00142711/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='88b55cb9-3450-4a11-96e5-14675a6c17da' and target_entity_id='0def2ce4-48fe-47ab-b0b3-f95891efcd8e' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '51494442-58b6-40a0-a190-9d8ee716bab1', '33d7b03f-e855-4e83-a747-7442bac35bd4', 'subsidiary_of',
       'General Dynamics Corporation PAC is the federal political action committee of General Dynamics Corporation.',
       'https://www.fec.gov/data/committee/C00078451/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='51494442-58b6-40a0-a190-9d8ee716bab1' and target_entity_id='33d7b03f-e855-4e83-a747-7442bac35bd4' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'aa52f8a8-30fb-4d29-8bd0-d4d49d4f397a', '420ca864-f0a0-449a-b615-a82c87a9de4b', 'subsidiary_of',
       'Northrop Grumman Corporation PAC (ENGPAC) is the federal political action committee of Northrop Grumman Corporation.',
       'https://www.fec.gov/data/committee/C00088591/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='aa52f8a8-30fb-4d29-8bd0-d4d49d4f397a' and target_entity_id='420ca864-f0a0-449a-b615-a82c87a9de4b' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'c3cacba7-032a-4b28-80c1-478542cc8a41', 'c3a7f636-4a31-4ec6-b02a-872d5baf01f7', 'subsidiary_of',
       'Lockheed Martin Employees PAC is the federal political action committee of Lockheed Martin Corporation.',
       'https://www.fec.gov/data/committee/C00303024/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='c3cacba7-032a-4b28-80c1-478542cc8a41' and target_entity_id='c3a7f636-4a31-4ec6-b02a-872d5baf01f7' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '77264fd6-4ac2-4abc-9304-3e1081d12739', '7ed597b9-229b-4cec-9150-1a47f30aae0f', 'subsidiary_of',
       'BAE Systems PAC is the federal political action committee of BAE Systems Inc., the US subsidiary of BAE Systems plc.',
       'https://www.fec.gov/data/committee/C00281212/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='77264fd6-4ac2-4abc-9304-3e1081d12739' and target_entity_id='7ed597b9-229b-4cec-9150-1a47f30aae0f' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '9c032c58-a7d0-4f77-ab5b-f2241463c93a', 'b86a32f6-cadf-44b0-859f-d55bc884405d', 'subsidiary_of',
       'Huntington Ingalls Industries PAC is the federal political action committee of Huntington Ingalls Industries.',
       'https://www.fec.gov/data/committee/C00325092/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='9c032c58-a7d0-4f77-ab5b-f2241463c93a' and target_entity_id='b86a32f6-cadf-44b0-859f-d55bc884405d' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'b2a5f352-d4d4-4796-a06a-5ff11f5ca56a', '0def2ce4-48fe-47ab-b0b3-f95891efcd8e', 'subsidiary_of',
       'Boeing Defense, Space & Security is the defense unit of The Boeing Company.',
       'https://www.boeing.com/defense',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='b2a5f352-d4d4-4796-a06a-5ff11f5ca56a' and target_entity_id='0def2ce4-48fe-47ab-b0b3-f95891efcd8e' and relationship_type='subsidiary_of');

-- Tech/pharma/retail PAC -> parent
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '8e93c9fc-a75b-451a-9c05-c12a1e3d8c81', '7ffcdaba-31bf-412d-bdfd-5451b883c84c', 'subsidiary_of',
       'Apple PAC is the federal political action committee of Apple Inc.',
       'https://www.fec.gov/data/?two_year_transaction_period=2024&data_type=processed&q_filer=apple+pac',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='8e93c9fc-a75b-451a-9c05-c12a1e3d8c81' and target_entity_id='7ffcdaba-31bf-412d-bdfd-5451b883c84c' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '5e3c159f-3295-4974-a3aa-4214e14b4a64', 'ea135bad-f431-462b-a523-b93e88a2af99', 'subsidiary_of',
       'Pfizer Inc. PAC is the federal political action committee of Pfizer Inc.',
       'https://www.fec.gov/data/committee/C00016683/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='5e3c159f-3295-4974-a3aa-4214e14b4a64' and target_entity_id='ea135bad-f431-462b-a523-b93e88a2af99' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '938b5b84-b52d-482c-b71e-fd6aa7e6e339', '93df0994-b29a-47a2-b3ca-a849ad721ec4', 'subsidiary_of',
       'Walmart Inc. PAC for Responsible Government is the federal political action committee of Walmart Inc.',
       'https://www.fec.gov/data/committee/C00093054/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='938b5b84-b52d-482c-b71e-fd6aa7e6e339' and target_entity_id='93df0994-b29a-47a2-b3ca-a849ad721ec4' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '89b29b77-edc3-480a-a40d-339d73fc01fc', '276154c8-4bce-41d2-a787-3bb6adace97b', 'subsidiary_of',
       'Google/Alphabet NetPAC is the federal political action committee of Alphabet Inc., the parent of Google.',
       'https://www.fec.gov/data/committee/C00428623/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='89b29b77-edc3-480a-a40d-339d73fc01fc' and target_entity_id='276154c8-4bce-41d2-a787-3bb6adace97b' and relationship_type='subsidiary_of');

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '53c4e5d9-c67f-4b3d-80d2-25747d4a5a0b', '276154c8-4bce-41d2-a787-3bb6adace97b', 'subsidiary_of',
       'Google LLC is a wholly-owned subsidiary of Alphabet Inc. following the 2015 corporate reorganization.',
       'https://abc.xyz/',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='53c4e5d9-c67f-4b3d-80d2-25747d4a5a0b' and target_entity_id='276154c8-4bce-41d2-a787-3bb6adace97b' and relationship_type='subsidiary_of');

-- Tether
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select '14793316-5914-44d2-98ef-45d03e7eaa34', '7cd8f4fb-5702-410f-a171-1438a8d016a9', 'affiliated_with',
       'Tether (the USDT stablecoin issuer) is operated through Tether Operations, S.A. de C.V.',
       'https://tether.to/en/about',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='14793316-5914-44d2-98ef-45d03e7eaa34' and target_entity_id='7cd8f4fb-5702-410f-a171-1438a8d016a9' and relationship_type='affiliated_with');

-- Square / Block
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
select 'dae9a8d3-de2a-4163-8480-880006392e77', '086f6dcd-676c-48e7-b0c0-ab68c6a4dd57', 'rebranded_as',
       'Square, Inc. rebranded to Block, Inc. on December 10, 2021.',
       'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001512673&type=10-K',
       jsonb_build_object('source', 'p6t3_seed')
where not exists (select 1 from relationships where source_entity_id='dae9a8d3-de2a-4163-8480-880006392e77' and target_entity_id='086f6dcd-676c-48e7-b0c0-ab68c6a4dd57' and relationship_type='rebranded_as');
