-- 266_state_load_proofing_tags.sql
--
-- Proofing pass over the state campaign-finance loads (2026-10-21). Nothing is
-- deleted here; rows are tagged, retyped or re-pointed. Deletions and entity
-- merges found in the same pass are in migration 267, applied only on the
-- user's approval.
--
-- 1. Self-transfers. A politician's own committee giving to another of the
--    same politician's committees is not new money. Following the Texas
--    loader's convention (migration 220) these rows get
--    metadata.self_transfer = true, which migration 210's money-total
--    functions already exclude. Found by matching the donor committee's name
--    to the recipient politician and checked by name, 50 rows, $4,235,780:
--    Newsom's 2022 committee to his ballot measure committee ($2,600,000);
--    Macedo's 2024 to her 2026 committee; Nesbitt's and Matt Hall's own funds
--    (Michigan); Demuth's House committee to her governor's committee
--    (Minnesota); Team Braun's federal, state and SOS committees (Indiana);
--    Friends for Tim Echols (Georgia); For-Ward PAC to Kim Ward (Pennsylvania;
--    Spotlight PA, Oct 2023, calls it Ward's fundraising committee). Texas's
--    self-transfers were already tagged. Coussan PAC to Jean-Paul Coussan
--    (Louisiana, $5,000) is left untagged: no source ties the PAC to him.
-- 2. Candidates' own money. JB Pritzker's five transfers to his campaign
--    ($115,500,000) and Don Harmon's three ($268,153) are real contributions,
--    tagged metadata.self_funded = true with a label so they are never read
--    as outside money.
-- 3. California donation types. Recipients often give a corporation's
--    major-donor filer id as the contributor's committee id, which the loader
--    read as a committee: 77 payer rows ($2,627,563) from the corporations' own filer ids
--    are retyped from pac to corporate.
-- 4. California PAC money. Gifts from the payers' PACs (federal PACs giving in
--    California, and the state employee PACs) were credited to the
--    corporations (70 rows, $293,900). They are re-pointed to the PAC entities (federal: by FEC
--    committee id; state: new entities keyed ca_calaccess_committee:<filer
--    id>), keeping metadata.payer_key and recording the old donor.
-- 5. Michigan counterweight: the two gifts from No Data Centers in Mason, a
--    committee, are retyped from corporate to pac.

begin;

-- 1. Self-transfers
update donations
set metadata = metadata || jsonb_build_object(
      'self_transfer', true,
      'money_type_label', 'transfer between the politician''s own campaign accounts (not new money; never add to totals)',
      'retagged_at', '2026-10-21', 'retag_reason', 'self-transfer between the politician''s own committees (migration 266 proofing)')
where id in (
  'e21228b6-86f4-4324-aa88-46ef08da0bf3','d1654b23-e5e3-4236-89fe-427105f436c9','af7dba0e-4f4a-4588-8d81-a452fcdb899a','9f49ec85-9db5-4acd-9d61-7efed042bd50',
  '64aa9c47-9a72-40dc-813e-8f006d953e2d','88bbae9c-867b-4160-934a-8c9057acce8f','d02c3db6-8247-46d3-9491-bee944c342c0',
  'c0a119cc-49dc-41f4-b8f7-4639458ceb71','9323c45b-d343-49d3-909d-a3d9fa4a6fea','d5cac02c-ef90-4c9e-bf2b-5f821bb34f72','019f8208-e033-430f-b381-0a038f91f3fc',
  '4185d604-63b9-45b5-9e4b-59085485788f','2b847d76-b115-4b8f-a35a-69931a8fcc81','77ba7613-64a6-46c5-a8a6-21a2aa3002ed','f57dbbbc-df6b-4b8c-a053-001e84b6811a',
  'f9c08330-1c89-45f6-9155-1b1bae12f471','7e8c6aea-7d83-47a8-92be-a5fe5f4b5cd2','e34022dc-528f-4047-af74-0b2e58f4c7b3','6726ec0f-c352-4a2c-8af8-07334b70a129',
  '022d40a5-47a5-44d6-aa39-c4a5282df1ea','c4d79002-c7a5-410f-9fec-7b52dfcbe12c','89b6ba3c-437b-42ac-ae5c-a7219bf139de','469675c2-3259-4fb5-bcbe-c1cd91e973be',
  '82c6f043-8b26-4f58-b78f-86b320d136ba',
  'bff7c819-1445-4e8d-be3d-211067d72975','0abe2afd-e957-46c6-ad2d-a1e293e343be','9d4715c6-db7d-40a6-9342-98b27ecb235a','a34fb5cb-f949-42f3-9fdd-f2b4a68266fd',
  '55f5f31a-6f59-4ba5-9777-75a64fdbcf71','11383900-671c-4ded-8d10-8154decb0e42','e18799b7-4ede-4d05-9b39-2d3047bba464','28cb5fd3-f791-46b1-98f1-9efc410ac201',
  '35fa57c7-65f5-4dd6-89b9-27c6915b3949','a5a1748a-ae27-4876-8693-10b9d55b1447','31c370cd-64e8-473d-9776-efa8a95eec2f','a761485b-0743-49ce-b9f3-4ca0bf60c9f3',
  'fd364996-3906-462a-b9e5-1908ad612732','ce347723-45b4-4524-91a2-fe5801be339c','6bed4e6d-439e-4553-813c-9948a20fded1','67824514-e712-4367-9153-d768064fae66',
  'a8e86e0f-8e64-4c51-8149-f7b18724434b',
  '4ae9561d-54f5-41fb-adf9-1ac9828c33f7','3d4b4f35-b08c-4ed9-a42a-a6e4aa849141','ff3973d2-de31-4d54-8d41-5872166bd2aa','99305f9d-616c-4b59-8eec-99ecdc0a1ede',
  '5d69e189-9a07-4db4-b11e-29bec625b042','e6d009a4-8f7d-43f2-a594-4be331a2ac65','153e45fb-0db5-48f0-9e4a-d308d66c5360',
  'a8491300-a8fe-40d5-ad0b-2351bb2557a8','dc2a810f-5780-45c7-92fe-594070e8ecde')
  and coalesce(metadata->>'self_transfer', '') <> 'true';

-- 2. Candidates' own money
update donations
set metadata = metadata || jsonb_build_object(
      'self_funded', true,
      'money_type_label', 'the candidate''s own money to his campaign (real money, not from an outside donor)',
      'retagged_at', '2026-10-21')
where id in (
  'ed7c6b30-84e2-4101-aa26-4653a2f22ea8','c10472d4-2f41-43d9-b001-10c857cef660','5c357200-fac9-48dc-940c-8e5e8f6e982d',
  '88b0dd65-e692-4e0d-b33d-b953f21d4b7f','70701d0d-92b3-457f-b3ef-df5b9f3716ef','cb101a7e-3131-4595-8c0a-8616cdac651a',
  '30353938-7cf1-4362-a6c2-23e0da8dd115','34acc9d9-6943-466e-a520-9f51391aaff8');

-- 3. California: corporations' own filer ids are corporate money
update donations
set type = 'corporate',
    metadata = metadata || jsonb_build_object('type_corrected_from', type, 'type_corrected_at', '2026-10-21',
      'type_note', 'contributor committee id is the corporation''s own major-donor filer id')
where metadata->>'source' = 'ca_calaccess' and metadata->>'selection' = 'payer' and type = 'pac'
  and metadata->>'ca_calaccess_contributor_cmte_id' in ('478163','478008','488235','478159','1278416','1333198','1344499','496492','496171');

-- 4. California: PAC money to the PAC entities
create temp table ca_pac_map (cmte text, fec text, internal_key text, name text, payer text) on commit drop;
insert into ca_pac_map values
  ('1263106',   'C00227546', null, null, 'microsoft'),
  ('C00227546', 'C00227546', null, null, 'microsoft'),
  ('C00428623', 'C00428623', null, null, 'google'),
  ('C00502906', 'C00502906', null, null, 'meta'),
  ('C00177469', 'C00177469', null, null, 'pge'),
  ('C00019653', 'C00019653', null, null, 'edison'),
  ('C00008748', 'C00008748', null, null, 'sempra'),
  ('840409',  null, 'ca_calaccess_committee:840409',  'We Power California - Pacific Gas and Electric Company Employees PAC', 'pge'),
  ('742227',  null, 'ca_calaccess_committee:742227',  'Edison International Civic Action Committee', 'edison'),
  ('842008',  null, 'ca_calaccess_committee:842008',  'Sempra Energy Employees Political Action Committee - State', 'sempra'),
  ('1260882', null, 'ca_calaccess_committee:1260882', 'Amazon Corporate LLC Separate Segregated Fund (Amazon.com PAC)', 'amazon');

insert into entities (name, type, description, external_ids, metadata, sectors)
select m.name, 'pac',
       'California state PAC, Cal-Access filer ' || m.cmte || '; employees'' or corporate PAC of the study payer ' || m.payer || '.',
       jsonb_build_object('internal_key', m.internal_key, 'cal_access_filer_id', m.cmte),
       jsonb_build_object('state', 'CA', 'cal_access_filer_id', m.cmte, 'source', 'migration_266', 'study_role', 'data_center_payer_pac', 'data_center_study', true),
       case when m.payer in ('pge','edison','sempra') then array['utilities'] else array['tech_ai'] end
from ca_pac_map m
where m.internal_key is not null
  and not exists (select 1 from entities e where e.external_ids->>'internal_key' = m.internal_key
                  or e.external_ids->>'internal_key' = 'cal_access_filer:' || m.cmte);

update donations d
set donor_id = t.id,
    metadata = d.metadata || jsonb_build_object('donor_repointed_from', d.donor_id, 'donor_repointed_at', '2026-10-21',
      'donor_repoint_note', 'PAC money re-pointed from the corporation to the PAC entity (migration 266)')
from ca_pac_map m
join lateral (
  select e.id from entities e
  where (m.fec is not null and e.external_ids->>'fec_committee_id' = m.fec)
     or (m.internal_key is not null and (e.external_ids->>'internal_key' = m.internal_key or e.external_ids->>'internal_key' = 'cal_access_filer:' || m.cmte))
  order by (e.type = 'pac') desc limit 1) t on true
where d.metadata->>'source' = 'ca_calaccess' and d.metadata->>'selection' = 'payer'
  and d.metadata->>'ca_calaccess_contributor_cmte_id' = m.cmte
  and d.donor_id <> t.id;

-- 5. Michigan counterweight committee
update donations
set type = 'pac', metadata = metadata || jsonb_build_object('type_corrected_from', type, 'type_corrected_at', '2026-10-21')
where metadata->>'source' = 'mi_mitn' and metadata->>'selection' = 'counterweight' and type = 'corporate';

commit;
