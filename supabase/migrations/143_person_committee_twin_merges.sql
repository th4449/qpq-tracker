-- 143_person_committee_twin_merges.sql
--
-- The Klobuchar class, swept database-wide. A person-typed row whose EXACT
-- name already exists as a pac/organization entity, where the shared name is
-- itself organization-shaped (candidate committees, tribal governments, law
-- firms, PACs), is the committee mistyped person by the FEC entity_type=IND
-- misfiling - and the identical registered name makes the merge decisive
-- without name-similarity guesswork. Found via KLOBUCHAR FOR MINNESOTA,
-- which the item-7 worksheet missed because "FOR MINNESOTA" contains no
-- org keyword. 76 pairs merged, ~$6.7M of giving moved onto
-- the canonical committee/organization rows.
--
-- Deliberately EXCLUDED, parked in QPQ-PersonTwin-Parked.csv for the FEC
-- verification pass (156 pairs, ~$10.9M given / ~$1.8M received):
-- pairs whose shared name is PERSON-shaped. The NEWLIN lesson applies - a
-- person-shaped name can legitimately exist as both a real person and an
-- IE filer or family vehicle, and for several (RUFFIN, PHIL at $3.0M) the
-- correct merge direction is probably the REVERSE (org row into person).
-- Exact-name matching is not decisive there.
-- Also excluded: VAN BUREN, DEBRA - a real person (the space in the
-- surname broke the person-shape regex; she is the same Debra van Buren
-- documented in punchlist item 4).
--
-- DCCC had two twins (pac and organization); its target is pinned to the
-- pac row.
--
-- Machinery is the 136 form, parameterized by the pair list: external_ids
-- absorbed with canonical winning shared keys, exact-duplicate donations
-- pre-deleted, both donation directions repointed, collision-safe
-- relationship repoints, dupes deleted last. Verified before applying: zero
-- pac_attribution endpoints or path interiors reference any merged id, zero
-- anomalies/news_articles/company_context_scores/lobbyview_manual_links/
-- leaderboard_cache references. Verified after: zero surviving person rows,
-- zero dangling donations. Applied to production 2026-07-30.
--
-- Idempotent: keys on person ids a first run deletes.

create temp table _ptm (person_id uuid, twin_id uuid) on commit drop;
insert into _ptm values
  ('815565e2-853f-4f77-85d7-b5ab5a7b2037'::uuid,'aa531c41-6279-4904-af78-1cb2a03fe197'::uuid),
  ('b46aebfa-1910-482f-ae6b-df5030a4a2ca'::uuid,'351e5774-50f9-4852-a7fe-4fb67a61203c'::uuid),
  ('b6dd5070-ee5d-46b2-8eab-0f3d8a272476'::uuid,'cab22c95-c939-4415-9dda-0a54edb102e9'::uuid),
  ('bc0f81e8-26a0-4f10-ae9d-62c7c94ab998'::uuid,'53817ae7-9375-4728-95a9-ecbd0b8d87cd'::uuid),
  ('bdb3dabe-79d3-4213-bda4-a87fc8357678'::uuid,'a6d48a8c-723d-47e8-a699-bcabc5f3e3c0'::uuid),
  ('0021e744-789f-477c-9dff-f1a641d3e59e'::uuid,'9302bd8d-8568-4815-9400-9f062a847cb4'::uuid),
  ('0a15fc61-7a55-44bd-ba88-8fee580b4f1b'::uuid,'44ab5027-c408-4e56-b5cf-7531c41d2cb1'::uuid),
  ('0e81049f-2ae0-4277-aab8-cabe941968e5'::uuid,'4f99079c-eaf5-4968-81c3-db455f949778'::uuid),
  ('1122973a-a885-4c22-a96c-ded6fbbd0d7c'::uuid,'e65117a9-9584-43e5-a3cd-8bb77c013392'::uuid),
  ('135be08a-8d02-429c-acdc-83262d8591a4'::uuid,'6809efd9-579a-4564-a713-bb73eecdcffd'::uuid),
  ('1daa30c5-177e-4456-8554-bd578912e2ff'::uuid,'b05fc51a-b424-4a6f-89f1-afc1c41c512e'::uuid),
  ('23e7ec36-eed1-4f96-b7d5-1bc0c9af6355'::uuid,'ff75d628-bba1-4c19-b3a7-4203478de908'::uuid),
  ('25541bf4-4d16-475b-8c28-9e07db907ca8'::uuid,'5cc2602d-5e3d-41de-9401-dd96089aaeb5'::uuid),
  ('2ab567fa-b5bc-4543-9a3b-c055af2bb2da'::uuid,'a30cbe67-e988-4f48-8977-0c3a57fe7a0a'::uuid),
  ('2f2a05ac-1b95-475d-969c-1ecb87aa9a1b'::uuid,'a924f3a7-3193-4b28-b8fc-b9499000077f'::uuid),
  ('2f76d2ed-7057-47a9-93ab-68599bf0e999'::uuid,'d50dd801-ff94-4987-b2d3-4e222370d3b2'::uuid),
  ('32fdad8c-b4f4-44c5-95f7-a41b21483948'::uuid,'beb9c089-5e5e-4c2c-a13c-fd8e0eba9f7d'::uuid),
  ('339ccea1-0b1e-4077-91a6-e77b5ec99b35'::uuid,'747d09d7-23c8-48e2-950d-73468723933b'::uuid),
  ('3936028b-2e3a-4a81-ad2b-5d1fb0d31450'::uuid,'e72742c6-20e9-4604-b932-6b0df4291156'::uuid),
  ('3be2690d-f6fd-4b7e-aef5-cfd99545c0cb'::uuid,'6d193d26-a3f3-429b-94c8-d1e3857cc989'::uuid),
  ('3fd48ea0-e84b-4dce-94ca-292f22d2f5da'::uuid,'94471e6a-5274-4187-9ed4-46b0f874bb28'::uuid),
  ('41d8aa7d-e841-4940-bb5f-28681b115358'::uuid,'0592f98d-53e7-49a0-a337-6b78c2551ad1'::uuid),
  ('4438b05f-3cfd-4b38-a621-225d66839c22'::uuid,'0595d5cc-05b7-4af8-9472-7d40ed1ae21e'::uuid),
  ('4533bbc1-18a2-4405-b3bd-5caa195c9fb6'::uuid,'b48e4be8-6b4a-4af8-b820-9024b158a244'::uuid),
  ('47291517-654e-40d8-a85f-c1d7f5804a4b'::uuid,'72c9a7f3-7854-443d-858c-951495d8ebf3'::uuid),
  ('498dfbe4-b68d-44e6-9515-80a21637d361'::uuid,'f7060797-c0c8-4d19-86d7-340319a09aae'::uuid),
  ('4d5eec22-6569-4bf3-926f-8a569e8aec33'::uuid,'fda61416-1083-4a59-8cda-164280aa0b3d'::uuid),
  ('565e6282-4521-4270-ad72-02bd39d1d579'::uuid,'b8c3aec1-e615-423d-845c-ab1540083901'::uuid),
  ('581988df-cb22-4294-b78d-06c12d6038a3'::uuid,'5a3864ce-6f4d-4ed2-b3b2-31852300f40f'::uuid),
  ('602d144f-4754-45d5-9a15-854245b7cb5d'::uuid,'ffa5efc3-cc70-480a-815b-2ff20133b72f'::uuid),
  ('63f5a693-429c-4897-a3a1-1143529860af'::uuid,'6cfd6826-7887-4f67-a0a4-991d02d5de0c'::uuid),
  ('6ea9b4cc-5628-43ea-ae8f-5c008a947c2e'::uuid,'7aeecb3f-603c-4305-afd9-e1a7ceef86b8'::uuid),
  ('717561ad-3016-48f6-a4a1-eccb7a63d604'::uuid,'5f6707b6-494b-4191-b216-e7bb49881440'::uuid),
  ('71f185b2-d02e-4604-b421-77ae92a2bcac'::uuid,'3e6197a4-3845-4876-94be-6db697b38c92'::uuid),
  ('78b426f9-f7e7-4f18-b426-98c7bbe16b1c'::uuid,'530019ac-3a4c-41fd-8719-4e2f3fd77504'::uuid),
  ('7ede4235-5ea3-4081-9530-90c0208c5279'::uuid,'b7ef98ea-d8b9-40c7-a36d-8e4c4496d678'::uuid),
  ('828d13f6-3a91-48d8-95c8-4645950a966c'::uuid,'54e175af-7076-4157-8668-db14eb5bd381'::uuid),
  ('895f7881-8f49-4e4d-b43d-9950b6213358'::uuid,'037f7394-ad60-44dc-83b6-3e99226d82eb'::uuid),
  ('8b882019-a30d-4fd2-9c35-38f2a6b91dc7'::uuid,'962eb128-f453-42af-870c-da8347ded235'::uuid),
  ('8ccc42e5-221b-4a15-9536-ccc45132def4'::uuid,'08f1e3b1-64bb-4d34-8e34-4ac4fead71d3'::uuid),
  ('8dd527fe-393d-44da-b9e2-d8d98d533e5e'::uuid,'0bdc12e6-f346-4e6c-be70-06451d137af8'::uuid),
  ('8f13f470-d7d7-401c-a52e-b9c40c69e17f'::uuid,'b8e7b868-75c8-4690-93b1-3c9e4a351398'::uuid),
  ('8fe8c9d7-14da-41c1-813a-647a9a45da08'::uuid,'3c3a60f6-04aa-42bd-a5e6-f5380bab2072'::uuid),
  ('91a3b727-f97a-4826-ad5e-2e112e41c69a'::uuid,'e3a4e5f3-aaf4-4314-a84b-c2b176293974'::uuid),
  ('95097af3-3365-4238-8c97-ddd1ce3c263c'::uuid,'f9337d18-9783-4210-93e9-20495c7846cb'::uuid),
  ('9683172a-a76c-444a-98df-34104a89e28a'::uuid,'a7a03f83-83a2-4926-8673-697a1d7038db'::uuid),
  ('9724ee93-14f0-49fd-9ab7-2cd1b54ca2b5'::uuid,'20b9defd-e0e9-4957-b1ba-a7bf49a98949'::uuid),
  ('9ae5b3fc-a767-4dc1-ac5a-e0e674d3eb38'::uuid,'4adfdfe6-cd5e-44cc-a704-911eb605e3a9'::uuid),
  ('9c34ff57-838e-4983-8d72-74dfe97d8836'::uuid,'af8559a0-fc37-4277-ac53-85cb6a9a4c34'::uuid),
  ('9cc9997c-dd1e-4d84-920f-d11594cfee9c'::uuid,'8ebda897-c440-4405-81a7-90d200a78d9b'::uuid),
  ('9e43da38-0c13-4cd5-9e1d-788e70323cc3'::uuid,'394aa255-9d52-4c2f-aa3f-ae26311e669d'::uuid),
  ('a18d445a-4f0a-4e83-959b-888941855a5d'::uuid,'c2877a09-8cf1-4482-95d1-1b31ef6faa5e'::uuid),
  ('a9c4b8f5-3cee-47d9-9ef3-6ae56f743049'::uuid,'84af9636-25f5-4685-9c64-1a162d6c4ca0'::uuid),
  ('aa898884-dea4-47d2-baaa-25f45d9ffbf8'::uuid,'56f19604-624b-4e14-bec5-6a6fc16d2bdc'::uuid),
  ('ae64b2e0-18e6-4345-9b68-fc82910ce526'::uuid,'1f21c770-29b2-4edc-a7cb-efe2ae010421'::uuid),
  ('af0c64ad-d702-42e8-b9b8-484b55cce3eb'::uuid,'8dc491a3-20cc-4f9d-bc9f-858c9c8df6ab'::uuid),
  ('b34ee776-5ea6-4a8e-ba67-a7ec725a4f42'::uuid,'868b2a9c-26fd-411e-aa3e-bd1a7fb85ca8'::uuid),
  ('c64f67a3-c638-448c-a7ef-399a4ed5e8f5'::uuid,'9c8eab9c-1d1a-48ef-9666-c0546a4a2822'::uuid),
  ('c8463d69-cd4c-4bab-a13c-f7e82fd58fda'::uuid,'c2936793-7a80-4b7c-b25a-5073757b93ed'::uuid),
  ('ca10c9f1-393d-43b2-a127-a7633eced545'::uuid,'3a84d6dd-dbc5-41db-b537-a57a9c59e4c8'::uuid),
  ('cbb3bc52-b8f1-4f33-8d12-d30982b6c378'::uuid,'c491ff7b-f97b-4423-b5af-0bb5d20cd380'::uuid),
  ('cc8f9ab3-31d0-4d20-948f-591f053734e4'::uuid,'312d1ff0-f4cd-4c1c-bade-c3178f0a9639'::uuid),
  ('cef05d20-213a-4fe2-84ae-4fd8601af0d9'::uuid,'51bb5c8d-7062-4a3b-86ef-0b65a61b7320'::uuid),
  ('d0ef4518-8758-4e21-bb50-5a75efd78a6f'::uuid,'9b96bfd4-837f-4816-8a30-329e6eb10543'::uuid),
  ('d13bad99-3fc3-42ea-8940-2d84b57dd623'::uuid,'124f6aea-15eb-4912-b078-a03566e840a6'::uuid),
  ('d484e3a5-fbeb-4d5d-a0c6-a8d66578b37d'::uuid,'fcf675f7-7c7b-407a-943a-c1a2cf4fa82b'::uuid),
  ('d79841c0-415d-41ac-9f79-f63d3157f65b'::uuid,'0273591f-6046-4836-b052-162f73e42d93'::uuid),
  ('d8144ea5-a015-400a-b2d9-4c9895e34871'::uuid,'cda22441-8a3f-4388-a449-44889d943a3b'::uuid),
  ('d98242f1-c88f-46fa-9245-10771f8eaa5d'::uuid,'e2c01ebb-ce7e-4738-8be8-898801432451'::uuid),
  ('e2812f9f-5f19-487b-8325-b2c400646e7e'::uuid,'28ad897e-f2e2-4c4a-beae-8cb288b2e67c'::uuid),
  ('eb45b12a-b50d-4106-8bd2-448c28d4a5b3'::uuid,'f3daf87c-6e74-4d74-a436-a75e6652cd64'::uuid),
  ('eb507299-9626-42d0-8e69-925d234c27d6'::uuid,'5e02fec2-e740-4055-9b94-086c68d6e8e1'::uuid),
  ('f1f432ea-9a6d-4168-bcac-50555e70df75'::uuid,'770b60ba-4cb2-4431-b6f4-4129d4874b4d'::uuid),
  ('f99d6316-16b3-4d44-b43e-f1d111a5a035'::uuid,'63cceab9-5fb5-477b-a6e3-0ac5306504b1'::uuid),
  ('fb7c3888-0404-4c07-ae5f-9b1ea77a6b90'::uuid,'d56dec9e-3c70-41cb-840b-784d27514a37'::uuid),
  ('fdf4848a-a094-44ed-a1ef-4a6b84cd57ec'::uuid,'d1d7aa81-1c6c-44b5-af52-2ba8025b4071'::uuid);

begin;

update entities t
set external_ids = coalesce(p.external_ids,'{}'::jsonb) || coalesce(t.external_ids,'{}'::jsonb)
from _ptm s join entities p on p.id = s.person_id
where t.id = s.twin_id;

delete from donations a using _ptm s, donations b
where a.donor_id = s.person_id and b.donor_id = s.twin_id
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
delete from donations a using _ptm s, donations b
where a.recipient_id = s.person_id and b.recipient_id = s.twin_id
  and a.donor_id = b.donor_id and a.amount = b.amount and a.date = b.date;

update donations d set donor_id = s.twin_id from _ptm s where d.donor_id = s.person_id;
update donations d set recipient_id = s.twin_id from _ptm s where d.recipient_id = s.person_id;

delete from relationships r using _ptm s, relationships k
where r.source_entity_id = s.person_id and k.source_entity_id = s.twin_id
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = k.relationship_type;
delete from relationships r using _ptm s, relationships k
where r.target_entity_id = s.person_id and k.target_entity_id = s.twin_id
  and r.source_entity_id = k.source_entity_id and r.relationship_type = k.relationship_type;
delete from relationships r using _ptm s
where (r.source_entity_id = s.person_id and r.target_entity_id = s.twin_id)
   or (r.target_entity_id = s.person_id and r.source_entity_id = s.twin_id);
update relationships r set source_entity_id = s.twin_id from _ptm s where r.source_entity_id = s.person_id;
update relationships r set target_entity_id = s.twin_id from _ptm s where r.target_entity_id = s.person_id;

delete from entities e using _ptm s where e.id = s.person_id;

commit;
