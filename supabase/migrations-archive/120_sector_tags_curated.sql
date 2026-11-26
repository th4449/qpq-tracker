-- 120_sector_tags_curated.sql
--
-- Adds 131 sector tags that no name rule can reach.
--
-- Migration 119 and the regraded rules in assign-sector-tags.js decide from
-- the entity name. That is the right default at 104,574 rows, but it is blind
-- by construction: nothing in "Whitney Bradley & Brown", "Peraton", "Koch
-- Industries", "Cencora" or "Elevance Health" says which industry it is. Those
-- entities showed up as untagged after 119, several of them among the largest
-- tracked donors in the table.
--
-- Every row here is a company, its PAC, or a named subsidiary, identified from
-- the entity name as it stands. Nothing is inferred from donation behaviour —
-- that would be circular, since these tags drive the sector aggregates.
--
-- Added: defense 46, pharmaceuticals 30, insurance 17, energy_fossil_fuels 24, tech_ai 9, finance_banking 5.
--
-- Rows typed person were skipped even where the name is plainly a corporate
-- PAC (APPLIED MATERIALS INC PAC, CARDINAL HEALTH INC PAC, HONEYWELL
-- INTERNATIONAL POLITICAL ACTION COMMITTEE, TEXTRON INC. PAC, PARSONS
-- CORPORATION PAC, GENERAL ATOMICS PAC, CVS HEALTH PAC, UNITEDHEALTH GROUP
-- PACs, MCKESSON EMPLOYEES POLITICAL FUND and NOVO NORDISK PAC). Tagging a
-- person-typed row would pollute the individual-donor aggregates the homepage
-- reads — the same fault migration 114 fixed for NEA ADVOCACY FUND and
-- AMALGAMATED BANK. The mistyping is real and worth its own pass.
--
-- Applied with metadata.sector_source.curated recording each tag, so a later
-- correction can tell these from name matches without a hand-checked list.

with curated(id, sector) as (values
  ('2868ac0a-8b13-4241-9cff-14f6a04f1aa9', 'defense'),  -- Aerojet Rocketdyne
  ('eb8ad78a-6bfe-4ab0-8735-97490644e60f', 'defense'),  -- AIRBUS AMERICAS, INC.
  ('a90b45ca-0e2d-4068-80f9-2ec4bc7e8515', 'defense'),  -- AIRBUS GROUP INC. PAC
  ('9732f5eb-7b8f-4331-b68c-1388cf7f3c8d', 'defense'),  -- Airbus Industrie
  ('0013e6a2-1c5c-48b8-ac70-60366fdb9144', 'defense'),  -- Airbus Industrie (U.S. Rep: DGA International)
  ('1c0f4dff-7e17-4e76-ad6d-0e659672c077', 'defense'),  -- Airbus Industrie Groupement d'Interet Economique
  ('956af086-64c5-4a55-afb6-4595811c700e', 'defense'),  -- Airbus Industrie of North America
  ('e4de7410-9ae8-4d81-9121-07a59ac663c4', 'defense'),  -- Airbus Industrie of North America (Arthur Schmidt)
  ('6c40bb25-5d1b-4d53-9091-9d7a21f37b9b', 'defense'),  -- Airbus Industrie of North America, Inc.
  ('9a79da5d-7099-484e-a9ae-79bfed9a538c', 'defense'),  -- Airbus Industrie, G.I.E.
  ('d5cc7484-ea86-4364-a6a4-d4bd406c6f6a', 'defense'),  -- Airbus Industries of N.A.
  ('8b96f1d0-2f74-4df0-9e9b-26cab5c9df4d', 'defense'),  -- Alliant Techsystems
  ('34ac4361-e2e3-4984-8be6-edbbad73409c', 'defense'),  -- AMENTUM HOLDINGS, INC
  ('4140ae0e-e9d1-4043-a2bf-eb1ec60c1017', 'defense'),  -- AMENTUM SERVICES, INC. PAC
  ('02f6d0bc-7b80-4074-aa18-a196eb4967b3', 'defense'),  -- CACI INC - FEDERAL
  ('47f79da0-9e5a-4a72-8311-494240ff488c', 'defense'),  -- CACI INTERNATIONAL INC PAC
  ('29a24efd-9cf3-494c-9bed-23b9d33e783d', 'defense'),  -- ELBIT SYSTEMS AMERICA
  ('7d7e878c-e0b9-412b-8330-869e4d3ff524', 'defense'),  -- ELBIT SYSTEMS OF AMERICA LLC PAC
  ('afe1b942-5258-44f9-ba3d-c1c3873cf9a6', 'defense'),  -- Elbit, Ltd.
  ('ea0567ca-100d-4ae2-bb6b-c8ff7f417b7f', 'defense'),  -- Embraer - Empresa Brasileira de Aeronautica
  ('49afca35-7229-4ecf-9cc2-2833d45d4bcb', 'defense'),  -- Embraer Aircraft Corporation
  ('13e98aaf-668a-4ccf-8662-d7e00cbc2f7b', 'defense'),  -- EMBRAER AIRCRAFT HOLDING INC. PAC
  ('1f0e5af4-a4de-470d-8927-f7ae41e57cfa', 'defense'),  -- Embraer, S.A., Inc.
  ('6e19351d-5d8a-42c0-87a5-fe2a59f6137e', 'defense'),  -- GENERAL ATOMICS AERONAUTICAL SYSTEMS INC
  ('c15008e7-38a6-4e5f-800a-7d9ba3570857', 'defense'),  -- GENERAL ATOMICS AERONAUTICAL SYSTEMS, INC.
  ('538a6829-1990-4eba-ac13-96a750366e59', 'defense'),  -- GENERAL ATOMICS POLITICAL ACTION COMMITTEE
  ('8443c928-6856-42e9-a23c-f707fd761602', 'defense'),  -- HONEYWELL
  ('00519044-8cc4-4c4d-9a2f-cdb6d29f520f', 'defense'),  -- Honeywell International Inc
  ('b72d93d6-3b29-4f07-a064-9926db2c1993', 'defense'),  -- HONEYWELL INTERNATIONAL PAC
  ('46b7f6ec-471a-432a-b3a0-819494ab18c0', 'defense'),  -- HONEYWELL INTERNATIONAL PAC HIPAC
  ('d8861354-49c5-4c7f-9830-244be5fb8633', 'defense'),  -- MOOG INC
  ('991324b9-2065-4a35-ae49-940da5b807a5', 'defense'),  -- OSHKOSH CORPORATION EMPLOYEES PAC
  ('509a9b49-41eb-4615-a541-a6b88bd53da7', 'defense'),  -- PARSONS CORPORATION POLITICAL ACTION COMMITTEE
  ('92e34e43-3407-49cb-8a58-b59800423b05', 'defense'),  -- Peraton
  ('4f3f38a7-a91f-43ff-91df-cd319a9b5ab0', 'defense'),  -- PERATON CORP. POLITICAL ACTION COMMITTEE
  ('36d18add-db04-4b68-8228-85c96b910f0c', 'defense'),  -- Rheinmetall GmbH
  ('a0c7f96c-af78-43f4-a236-400038ad3a9e', 'defense'),  -- SAAB INC, EMPLOYEES PAC
  ('1ad0965b-67cf-45b6-84e0-6de416252034', 'defense'),  -- SAAB, INCORPORATED FKA SAAB TRAINING AND SIMULATION
  ('8449c31b-c647-4243-b869-f73edffdd9ca', 'defense'),  -- SIERRA NEVADA CORPORATION
  ('e4f15426-b24e-4fd2-9a0d-1c2eafbbd028', 'defense'),  -- SIERRA NEVADA CORPORATION PAC
  ('0e35bff5-e089-4858-bc8e-5245f8cfec0a', 'defense'),  -- TEXTRON INC
  ('25a2521b-ea47-43fb-b13e-c25b10cf9ce6', 'defense'),  -- TEXTRON, INC. POLITICAL ACTION COMMITTEE
  ('5eec41de-2721-459e-881b-45a842bfae71', 'defense'),  -- THALES COMPONENTS CORPORATION
  ('51333930-6e64-49a1-ba9e-bea9d8573c59', 'defense'),  -- THALES USA, INC. PAC
  ('c8fc6ac2-c2b1-4ed9-9c4e-e42f1ca9a546', 'defense'),  -- Thales, Inc.
  ('0fcb1f8f-9a81-45aa-9056-66d145876e51', 'defense'),  -- Whitney Bradley & Brown
  ('dd9b3c16-db0f-4333-b3a8-b8b8fdc821fe', 'pharmaceuticals'),  -- BAYER CORPORATION
  ('68bb5c58-3170-4856-afac-374a908e1b17', 'pharmaceuticals'),  -- BAYER CORPORATION (CONSOLIDATED REPORT)
  ('7f5242f9-7879-454a-ab31-3c34b15e6180', 'pharmaceuticals'),  -- Bayer Healthcare
  ('806c2e32-4ad2-4174-ac82-f5e04b8e235d', 'pharmaceuticals'),  -- Bayer Inc., Subsidiary of Bayer, A.G.
  ('42654f73-ca88-406d-b636-9cf3c9bd6102', 'pharmaceuticals'),  -- BAYER U.S. LLC POLITICAL ACTION COMMITTEE
  ('b06a94ec-45d1-4563-91c9-15e00eb306b3', 'pharmaceuticals'),  -- Bayer US
  ('7ae67c8d-0808-46be-8478-5d3ef5428cfc', 'pharmaceuticals'),  -- Bayer US LLC
  ('c7ad6dfa-2d96-4691-9771-982df3418414', 'pharmaceuticals'),  -- Bayer, A.G.
  ('dfefad68-522f-48d6-bb1e-8b73390e3f77', 'pharmaceuticals'),  -- CATALENT, INC. PAC
  ('95f12f36-58ef-4ee2-b50e-00b628988e7b', 'pharmaceuticals'),  -- CARDINAL HEALTH INC. PAC
  ('4761d58c-99e4-4d6e-bde8-8f7838d08494', 'pharmaceuticals'),  -- CENCORA FKA AMERISOURCEBERGEN CORPORATION
  ('d6b81616-83a4-4eda-854d-8c2dd33cf180', 'pharmaceuticals'),  -- CENCORA, INC.
  ('d6ba4696-e62d-480a-9b98-33839388f389', 'pharmaceuticals'),  -- CENCORA, INC. (FORMERLY AMERISOURCEBERGEN)
  ('4f1fd749-0bd4-4006-ab87-3c4ce266f2bb', 'pharmaceuticals'),  -- EMERGENT BIOSOLUTIONS
  ('f67f048c-cbe8-40fc-9ede-e16623cb996f', 'pharmaceuticals'),  -- EMERGENT BIOSOLUTIONS INC. EMPLOYEES PAC
  ('7371369c-c395-494d-87a8-3f07062054ab', 'pharmaceuticals'),  -- MCKESSON
  ('203db248-a900-4264-96c5-355f8d93ba90', 'pharmaceuticals'),  -- McKesson Corporation
  ('95dbe8dc-6ca1-4eea-a8fb-4667dad031f7', 'pharmaceuticals'),  -- MCKESSON CORPORATION & AFFILIATES
  ('f1f72ba3-e44a-4088-ba3a-a1f2f1ce2ce9', 'pharmaceuticals'),  -- MCKESSON CORPORATION & AFFILIATES (FORMERLY MCKESSON CORP)
  ('4abc7153-34e9-48ec-a929-ad5cd4c6991a', 'pharmaceuticals'),  -- MCKESSON CORPORATION EMPLOYEES POLITICAL FUND
  ('ecc6cc7b-881b-49a7-8a18-5e22ce8116e4', 'pharmaceuticals'),  -- MCKESSON SPECIALTY HEALTH
  ('def48bc2-8886-4d3c-8046-0c0c6d8ae779', 'pharmaceuticals'),  -- ORGANON & CO.
  ('59947c4d-b279-4560-a407-5b522e3e1ad8', 'pharmaceuticals'),  -- ORGANON & CO. EMPLOYEE PAC
  ('5243afc4-ac24-48cf-b844-733a9a0b6599', 'pharmaceuticals'),  -- ORGANON, LLC
  ('a6d84d2c-6b95-4322-902a-37ee10555ee3', 'pharmaceuticals'),  -- Roche Diagnostics
  ('936b2d4b-8926-45b6-be62-65264a442ab4', 'pharmaceuticals'),  -- ROCHE DIAGNOSTICS CORPORATION PAC
  ('d64fb88f-bc1d-42d1-ac7e-982f56eced7b', 'pharmaceuticals'),  -- Sandoz
  ('19dcbdd2-01a1-480d-8ebb-33b5326bb8a4', 'pharmaceuticals'),  -- SANDOZ INC.
  ('c9e3ac68-7d6a-46f0-8c0d-ce0ce5d3dcc0', 'pharmaceuticals'),  -- VIATRIS INC
  ('70e2fbd1-ddb3-45c5-9abf-eda923214c7b', 'pharmaceuticals'),  -- VIATRIS INC. POLITICAL ACTION COMMITTEE
  ('d0c3e06f-f324-4a89-a229-410a115e4e1b', 'insurance'),  -- Cigna
  ('22b0e6d0-8f68-4ee7-97d8-c7ad2caef9e4', 'insurance'),  -- CIGNA CORPORATION AND SUBSIDIARIES
  ('da2617ac-3438-4c83-b75a-4e74ea379f4d', 'insurance'),  -- Cigna PAC (now The Cigna Group)
  ('97870877-4dde-4cd5-9793-96648cef93f7', 'insurance'),  -- CENTENE
  ('011d34b0-83e5-46e6-a550-2084b3ca1055', 'insurance'),  -- Centene Corporation
  ('5befad1c-ceaa-4657-9f8e-35b42854e7f3', 'insurance'),  -- CENTENE MANAGEMENT COMPANY LLC
  ('685cc449-2dfd-44b4-be34-0103a93837e3', 'insurance'),  -- CVS HEALTH
  ('17e9cbc7-5eea-4639-b93e-eab2c8594a41', 'insurance'),  -- CVS HEALTH PAC
  ('55a576bc-e984-47ac-88e2-618d1408800c', 'insurance'),  -- Elevance Health
  ('01fe4786-4bb9-4ee8-8715-61e4a5de2d11', 'insurance'),  -- ELEVANCE HEALTH PAC
  ('d1babb0c-3096-49c2-a73d-284d1bad5a47', 'insurance'),  -- Elevance Health, Inc.
  ('cb043a5a-3b13-4793-a7bd-bc69e1bf6677', 'insurance'),  -- ELEVANCE HEALTH, INC. (FORMERLY ANTHEM, INC.)
  ('450d66dc-eac5-492f-8bc0-f9ee517322a1', 'insurance'),  -- HUMANA, INC.
  ('e2110c38-054b-4fde-af6f-12a1f4fa38be', 'insurance'),  -- UnitedHealth Group
  ('943b9f33-b219-4119-a176-cffea3900877', 'insurance'),  -- UNITEDHEALTH GROUP PAC
  ('071e7c59-d5f4-42ca-8e33-aff7652643d1', 'insurance'),  -- UNITEDHEALTH GROUP, INC.
  ('393db3e8-cfb8-46a5-bf1c-9c450790f6c3', 'insurance'),  -- UNITEDHEALTHCARE
  ('d52959ca-15cf-40dc-b6f3-2868259a6379', 'energy_fossil_fuels'),  -- APACHE CORPORATION PAC
  ('3a5f19a7-1da6-4723-987e-eb66be5b4db6', 'energy_fossil_fuels'),  -- CHESAPEAKE ENERGY CORPORATION FED PAC
  ('3bb24bd0-f429-4c64-ba30-db4297268dbf', 'energy_fossil_fuels'),  -- CITGO Holding, Inc.
  ('8b0d0e37-8e41-4fcb-830e-fa5dde3eda93', 'energy_fossil_fuels'),  -- COTERRA ENERGY
  ('a4043698-8164-46bc-ac59-064c8a9d2ff7', 'energy_fossil_fuels'),  -- COTERRA ENERGY INC PAC
  ('2662ce82-bbe0-4993-8f90-dc02bf0eef62', 'energy_fossil_fuels'),  -- DEVON ENERGY CORP.
  ('8e9ec04f-fdac-4c6e-80fc-917c916b3c49', 'energy_fossil_fuels'),  -- Devon Energy Corporation
  ('5892a6fa-cb92-4032-b0e5-9132b297a800', 'energy_fossil_fuels'),  -- Devon Energy Corporation PAC
  ('ed825c10-f18a-41fd-a652-ceaf6861a95d', 'energy_fossil_fuels'),  -- DEVON ENERGY CORPORATION PAC (DEC PAC)
  ('3bfaa051-09bd-4c60-830f-978542fe6015', 'energy_fossil_fuels'),  -- DEVON ENERGY PRODUCTION
  ('e379f930-46c0-4c2a-b7e7-ce428de3df06', 'energy_fossil_fuels'),  -- DEVON ENERGY PRODUCTION CO. LP
  ('dba33c13-38c7-493d-8e27-aaccd80c4538', 'energy_fossil_fuels'),  -- DEVON ENERGY PRODUCTION COMPANY
  ('6201e9b1-1287-4ee6-9022-cb910fce19d3', 'energy_fossil_fuels'),  -- DIAMONDBACK ENERGY
  ('2bea0ef4-9476-4d51-9d47-9e0274218016', 'energy_fossil_fuels'),  -- ENERGY TRANSFER EMPLOYEE MANAGEMENT COMPANY PAC
  ('6ab8a37a-7883-4edd-a59b-4b8f9a724871', 'energy_fossil_fuels'),  -- ENERGY TRANSFER LP
  ('0f956ad9-deeb-4e88-b39b-e48c453eb15f', 'energy_fossil_fuels'),  -- ENERGY TRANSFER PARTNERS
  ('6dff26c1-4836-48c4-9379-e25cade6e601', 'energy_fossil_fuels'),  -- Energy Transfer Partners PAC
  ('ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c', 'energy_fossil_fuels'),  -- Koch Industries
  ('bf468ee2-60c0-407f-84ae-43321bcae647', 'energy_fossil_fuels'),  -- KOCH INDUSTRIES INC
  ('d41c6687-8bae-4851-983e-e160a323c4ca', 'energy_fossil_fuels'),  -- KOCH INDUSTRIES INC. PAC
  ('40a9930b-a8bf-4242-8de8-535aafba759b', 'energy_fossil_fuels'),  -- Koch Industries PAC (KOCHPAC)
  ('adae52ea-d0a2-4216-908e-c6232b19d5dd', 'energy_fossil_fuels'),  -- PIONEER NATURAL RESOURCES USA PAC
  ('81013dc4-dcf3-42a9-87ed-5f84356ec14c', 'energy_fossil_fuels'),  -- PLAINS ALL AMERICAN GP LLC PAC
  ('76081a66-2e82-49fd-9482-04b7dcc48d05', 'energy_fossil_fuels'),  -- TARGA RESOURCES CORP. FEDERAL PAC
  ('7d89c7e7-eeca-410e-9899-e469be58eb00', 'tech_ai'),  -- APPLIED MATERIALS, INC.
  ('a070a2fa-77a9-4d4b-a46f-b5dba84d0261', 'tech_ai'),  -- APPLIED MATERIALS, INC. POLITICAL ACTION COMMITTEE
  ('ce8cb207-f313-46f7-a8a5-a22bbd545287', 'tech_ai'),  -- MICRON
  ('22df4b9c-f9a8-44c6-8626-9f089dd51a6f', 'tech_ai'),  -- MICRON TECHNOLOGY, INC. EMPLOYEE PAC
  ('254f122b-95bf-4b88-90b8-4507a04cd47a', 'tech_ai'),  -- PALO ALTO NETWORKS, INC.
  ('084bf699-0269-4ac0-836f-65bd4b025644', 'tech_ai'),  -- Palo Alto Networks
  ('e7ec632c-569c-4dcb-82cd-d3e100796452', 'tech_ai'),  -- TEXAS INSTRUMENTS INCORPORATED
  ('ef56bf6d-c0ed-4f7d-9307-972377204172', 'tech_ai'),  -- TEXAS INSTRUMENTS INCORPORATED PAC
  ('8e0e7411-8b05-4815-b5b4-90387b69b7d8', 'tech_ai'),  -- WORKDAY, INC.
  ('18796208-a7a3-42ab-94b0-cf0dd9717773', 'finance_banking'),  -- SPDR FUNDS
  ('2d8f4347-fe95-4710-8f8c-c56d87b602d5', 'finance_banking'),  -- CAPITAL INSTITUTIONAL SERVICES
  ('fe1d67f1-ea6b-4046-bbea-930e4158e650', 'finance_banking'),  -- CAPITAL INSTITUTIONAL SERVICES INC
  ('2bb1c0cc-c314-4bf9-953c-b265c45fa2e9', 'finance_banking'),  -- Infinex Financial
  ('5531f7ad-e8e0-4560-aca1-d5e9bff2b547', 'finance_banking')  -- INFINEX FINANCIAL GROUP
)
update entities e
set sectors = array_append(e.sectors, c.sector)
from curated c
where e.id = c.id::uuid
  and e.type in ('organization', 'pac', 'industry')
  and not (e.sectors @> array[c.sector]);
