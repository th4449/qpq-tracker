-- 383_wv_utility_pac_rows.sql
--
-- STATUS: written 2026-12-07; data only (no DDL).
--
-- West Virginia recipients often report a utility PAC's cheque under the
-- company's name ("American Electric Power", "AEP", "Appalachian Power",
-- "FirstEnergy", "Dominion Energy"). The CFRS loader
-- (scripts/ingest/wv-cfrs-contributions.js) put those rows on the company
-- entity and typed them corporate. W. Va. Code 3-8-8(a) bars a corporation
-- from giving to a candidate or a candidate's campaign committee, and each
-- row below matches a line on the PAC's own FEC Schedule B: same amount, the
-- candidate's surname in the FEC recipient name, dates within 60 days (the
-- FEC sub_id is kept on the row). These rows move to the PAC entity and are
-- typed pac. Payer totals do not change: company and PAC are one payer family.
--
-- Matched: 129 rows, $81,650
--   aep_corp: 113 rows, $70,850
--   dominion_corp: 12 rows, $8,050
--   firstenergy_corp: 4 rows, $2,750
-- Left on the company, as reported: the gifts to the inaugural committee
-- (AEP $5,000, Dominion $5,000) and to the Republican State Executive
-- Committee's Building Committee (Appalachian Power $2,500), which 3-8-8(a)
-- does not reach, and 13 company-named rows to candidates ($9,900) with no
-- Schedule B line found.

do $mig$
declare
  v_ok int;
begin
  create temp table wv_route (donation_id uuid primary key, family text, fec_sub_id text, amount numeric) on commit drop;
  insert into wv_route values
  ('1f815b90-c197-4dfa-942c-98ea21aab988'::uuid, 'aep', '4072520231757159489', 2800.00),
  ('ccdec612-4229-4b85-83c3-0cdfb5101014'::uuid, 'aep', '4081620231788353614', 1000.00),
  ('5c05f26d-d5a2-4f14-9ba8-49b524c05bd0'::uuid, 'aep', '4081620231788353610', 1000.00),
  ('27355719-fca6-4952-b725-50ab0cf402b8'::uuid, 'aep', '4081620231788353625', 1000.00),
  ('b1d23b69-b577-4b65-a95f-a0e8c1dafa05'::uuid, 'aep', '4081620231788353623', 2000.00),
  ('28046853-6116-4d24-ae1c-cefd5000a8f6'::uuid, 'aep', '4081620231788353608', 1000.00),
  ('ea9efd70-2fa6-431c-8a48-ca3355bfdb5d'::uuid, 'aep', '4050220241921402053', 500.00),
  ('7468ee91-f7dd-4997-b1f8-b29fce8b66cf'::uuid, 'aep', '4050220241921402083', 500.00),
  ('e586b753-98d8-4292-ab48-123f19c0e081'::uuid, 'aep', '4050220241921402098', 250.00),
  ('0e12ba66-ff37-4cd7-980a-015dc58389fd'::uuid, 'aep', '4050220241921402075', 500.00),
  ('b4290acb-8206-4741-ad76-01880d95f031'::uuid, 'aep', '4050220241921402064', 250.00),
  ('a9985d9c-048a-4770-a735-75985754f83d'::uuid, 'aep', '4050220241921402078', 1000.00),
  ('ff01d336-68c0-4e68-9764-4dd3f8c188a7'::uuid, 'aep', '4050220241921402091', 1000.00),
  ('88ca7b39-7d93-41f2-bb19-a936043b0d50'::uuid, 'aep', '4050220241921402061', 250.00),
  ('e678a53d-284f-4e6c-8d79-7f654cdd4878'::uuid, 'aep', '4050220241921402071', 500.00),
  ('8da7f4f7-feb0-4b5f-8354-18c6bf39ee66'::uuid, 'aep', '4050220241921402086', 500.00),
  ('4aa55919-bddf-48e3-a6e3-8dffc7795d8a'::uuid, 'aep', '4050220241921402065', 250.00),
  ('9b278d82-ecab-4c55-a7ed-df6337dffe5b'::uuid, 'aep', '4050220241921402076', 250.00),
  ('942083a0-7ef6-4c3e-b873-6cb99332be8e'::uuid, 'aep', '4050220241921402082', 250.00),
  ('687ffed2-f4dc-4daa-9fb9-2162113a0b55'::uuid, 'aep', '4050220241921402059', 500.00),
  ('a124ba04-d768-419d-84d4-9119112300eb'::uuid, 'aep', '4051620241949515731', 250.00),
  ('1ed55979-d988-4774-94f6-544e5ea2b058'::uuid, 'aep', '4050220241921402067', 250.00),
  ('9bc163cf-906a-4c01-babd-2d35193666c4'::uuid, 'aep', '4051620241949515728', 500.00),
  ('92a96112-cf30-483f-9ab7-c1ea32227770'::uuid, 'aep', '4051620241949515737', 500.00),
  ('f38b783e-bfd5-4b11-a920-4e3ecba3403e'::uuid, 'aep', '4051620241949515715', 250.00),
  ('28a02266-0223-42ea-83f6-14b88e075685'::uuid, 'aep', '4051620241949515711', 250.00),
  ('36258b77-1f0d-4e6d-8b05-9a5293c1b597'::uuid, 'aep', '4051620241949515724', 500.00),
  ('13bf125e-5009-4a0c-a253-b80cc4de8c54'::uuid, 'aep', '4051620241949515745', 250.00),
  ('54a0fdc0-e8ee-4b95-a3ad-939f280f0db6'::uuid, 'aep', '4050220241921402089', 1000.00),
  ('1d7c2aa8-033c-49a4-ade2-46dd250940c3'::uuid, 'aep', '4051620241949515753', 1000.00),
  ('55b782f0-f7c8-4d5a-a52d-2f68926d4b82'::uuid, 'aep', '4051620241949515730', 250.00),
  ('6e1ff4fa-3d5f-46fc-ba1c-4619b6dd7c04'::uuid, 'aep', '4051620241949515754', 1000.00),
  ('b408597c-f5a9-412e-90ad-d75beff402d5'::uuid, 'aep', '4051620241949515725', 500.00),
  ('97316c81-b983-48c3-8f3e-21cf4b7f0a57'::uuid, 'aep', '4051620241949515741', 500.00),
  ('f8c07c20-5bd5-469e-8289-2ccec9d98c2e'::uuid, 'aep', '4051620241949515722', 500.00),
  ('1627c225-338c-4c62-b7b6-046a3bdcf6ca'::uuid, 'aep', '4051620241949515749', 500.00),
  ('224fc7b6-10f6-4570-9785-5371114c5a60'::uuid, 'aep', '4051620241949515751', 250.00),
  ('f0015457-1186-480b-9070-cb2b36a6056a'::uuid, 'aep', '4111420241068879088', 1000.00),
  ('bb8b7eaa-ec5b-4a0a-a8a5-b51e73d124db'::uuid, 'aep', '4111420241068879072', 1000.00),
  ('0b9f6552-6022-4e01-bb64-adde7df932e2'::uuid, 'aep', '4111420241068879010', 500.00),
  ('360bcb83-aac9-4a02-ac65-00163400986c'::uuid, 'aep', '4111420241068879052', 1000.00),
  ('e883ef88-390a-4436-a141-2dae688e584c'::uuid, 'aep', '4111420241068879080', 250.00),
  ('0761cf07-e675-45e0-b8d9-37f5bacd357c'::uuid, 'aep', '4111420241068879046', 500.00),
  ('9be326ec-1844-4a5b-ab1d-8a81d54c558b'::uuid, 'aep', '4111420241068879095', 1000.00),
  ('ed6becdf-39c7-432e-be8a-6213fe35ed2d'::uuid, 'aep', '4111420241068879017', 250.00),
  ('150bc93a-a660-4326-9bb4-459c6be38008'::uuid, 'aep', '4111420241068879057', 500.00),
  ('8d24d3a2-68b6-45b1-8e48-adf193a1606b'::uuid, 'aep', '4111420241068879051', 250.00),
  ('c4f64055-37ea-4618-88e1-f6aa5f8af857'::uuid, 'aep', '4091920242041077731', 500.00),
  ('b8ee6590-9d58-4728-80cb-b79f460f06a1'::uuid, 'aep', '4091920242041077718', 1000.00),
  ('a99157c1-e74c-4e38-825a-26417c403e0c'::uuid, 'aep', '4111420241068879027', 250.00),
  ('a04e2bfd-d579-42db-9461-6175ea679b6b'::uuid, 'aep', '4111420241068879093', 2000.00),
  ('ecc89419-52b5-4f54-8614-fed2baf9b135'::uuid, 'aep', '4111420241068879059', 1000.00),
  ('31bd9c1c-e71f-43b0-9bd4-a48090523cfb'::uuid, 'aep', '4111420241068879082', 250.00),
  ('eb2e3aca-318e-4f78-9c32-a201c0d0b94f'::uuid, 'aep', '4111420241068879032', 250.00),
  ('58804985-799b-42ac-bc56-39e066076336'::uuid, 'aep', '4111420241068879036', 500.00),
  ('f173fb92-b43e-4611-a9f4-b9bf2f14ab2b'::uuid, 'aep', '4111420241068879048', 250.00),
  ('3702687d-2ddd-4fcf-97e6-65a9440c3d3c'::uuid, 'aep', '4111420241068879071', 1000.00),
  ('fbccfb96-61e9-4472-beac-d6f1ab88cc82'::uuid, 'aep', '4111420241068879064', 250.00),
  ('80da4fa8-188c-4fae-a91a-d3264a2a06a7'::uuid, 'aep', '4111420241068879097', 500.00),
  ('52bcbf69-08a2-476e-b1bb-8aaab31fba93'::uuid, 'aep', '4111420241068879034', 500.00),
  ('765f3f36-3e12-4397-a397-af53a587d211'::uuid, 'aep', '4111420241068879023', 500.00),
  ('8195c6e3-0bca-41e1-9351-7a422ac587d7'::uuid, 'aep', '4111420241068879065', 500.00),
  ('be27e729-af96-40fc-bdba-1c222f876346'::uuid, 'aep', '4111420241068879078', 500.00),
  ('67015d2f-a083-4e26-b9e4-4930524a875f'::uuid, 'aep', '4072220251210143188', 1500.00),
  ('fdfd3c15-7e14-4aec-9535-79a793923971'::uuid, 'aep', '4081520251218427161', 500.00),
  ('281abd6d-be57-46b6-8a72-5cf4d82cee2f'::uuid, 'aep', '4081520251218427163', 1000.00),
  ('3389f59f-ff35-43c0-a4bf-f03b2b2cc299'::uuid, 'aep', '4072220251210143179', 500.00),
  ('736c5583-802f-43ae-bde3-39ea0faa3c3b'::uuid, 'aep', '4081520251218427169', 2800.00),
  ('0ddc10ac-052c-4982-8fcc-caf705c22833'::uuid, 'aep', '4120320251296870091', 500.00),
  ('4470ec7b-4fb2-4a7f-9544-4fbd5b9e35da'::uuid, 'aep', '4120320251296870089', 500.00),
  ('73a52423-a026-4d9d-b1c8-330361002ec1'::uuid, 'aep', '4120320251296870070', 500.00),
  ('3c80f95f-cd52-43fb-b1de-5abfc00ead39'::uuid, 'aep', '4011520261302489786', 500.00),
  ('43d99ffc-710d-4aed-8fbd-06bcd16f0f89'::uuid, 'aep', '4120320251296870072', 1500.00),
  ('e50c5f18-4229-4bff-81c5-f309241da360'::uuid, 'aep', '4120320251296870071', 250.00),
  ('17093222-1237-472a-a53c-4bb0aafeabe7'::uuid, 'aep', '4120320251296870068', 500.00),
  ('9a6f0565-6987-4301-8597-8d99e721263d'::uuid, 'aep', '4120320251296870079', 1500.00),
  ('2d473369-48c9-4b71-abe2-39c62e105ae4'::uuid, 'aep', '4120320251296870094', 500.00),
  ('a204c98f-40d9-447d-8658-b685a0d09fb7'::uuid, 'aep', '4120320251296870097', 500.00),
  ('dc1943b4-258e-432f-a600-3ed68e6ea23e'::uuid, 'aep', '4011520261302489798', 250.00),
  ('ea9a52c3-3750-4f87-b5e5-93c453835ff7'::uuid, 'aep', '4011520261302489784', 250.00),
  ('85611ff2-e8ab-41cf-b6ab-b7ee06a59d6f'::uuid, 'aep', '4011520261302489797', 1000.00),
  ('f7f68216-6587-4906-9370-32173368af54'::uuid, 'aep', '4011520261302489800', 500.00),
  ('8c9bf43c-a2fa-4087-a4c8-5aca3a70a6cd'::uuid, 'aep', '4061120261521215463', 1000.00),
  ('292545e9-4796-4027-a7b7-51ea1899826c'::uuid, 'aep', '4061120261521215479', 1000.00),
  ('e6d01dc9-1cf2-4e9e-8522-de84e1ab6a16'::uuid, 'aep', '4061120261521215476', 250.00),
  ('2592184d-5507-4f00-b483-b905b3b89462'::uuid, 'aep', '4061120261521215458', 250.00),
  ('5a9b3770-a3ec-4f4a-8cf6-ee6248739418'::uuid, 'aep', '4061120261521215481', 250.00),
  ('9bcfa43e-1251-46df-bc49-138932ba5713'::uuid, 'aep', '4061120261521215466', 250.00),
  ('0eab66f5-bb18-43ba-99e4-2817e02b02cd'::uuid, 'aep', '4061120261521215480', 250.00),
  ('620b765b-676d-48be-a617-d5c18ba6b999'::uuid, 'aep', '4061120261521215470', 250.00),
  ('854f918c-0dbc-4b0d-90f4-5384a2f3ba37'::uuid, 'aep', '4061120261521215482', 500.00),
  ('562ce1a0-4b55-4f70-8c24-c2f705fbf8f6'::uuid, 'aep', '4061120261521215462', 250.00),
  ('038b3465-3726-42f6-a601-0512a8fbfb53'::uuid, 'aep', '4081820261582143383', 500.00),
  ('aedd1750-941d-4fc3-9099-ff7d14d2c3a9'::uuid, 'aep', '4081820261582143368', 500.00),
  ('4865bfdb-c6e8-4a93-a1b0-00e930b367b0'::uuid, 'aep', '4091720261598793334', 500.00),
  ('e764a8ae-110b-4a66-a9ce-1e6848881785'::uuid, 'aep', '4091720261598793330', 500.00),
  ('ec07d877-c89d-4539-88db-18ddc830d584'::uuid, 'aep', '4103020261616051861', 1000.00),
  ('450d808a-3287-4a89-8046-347ceaf4939b'::uuid, 'aep', '4103020261616051884', 250.00),
  ('a76e8813-1aac-47b2-9803-faec9340811f'::uuid, 'aep', '4103020261616051867', 1000.00),
  ('dc3f22ae-2e2e-4a2e-8a95-7ee3193845d7'::uuid, 'aep', '4103020261616051883', 1000.00),
  ('af002ee2-a829-46f9-904d-c6e9295061b3'::uuid, 'aep', '4103020261616051922', 1000.00),
  ('3f8eb3bc-66d0-4e39-a516-d130e992dd29'::uuid, 'aep', '4103020261616051897', 500.00),
  ('9662a0f8-44b4-4483-928d-76eb2aabb49b'::uuid, 'aep', '4103020261616051903', 500.00),
  ('792a454b-4899-4fe1-ae82-373af4fddf7d'::uuid, 'aep', '4103020261616051874', 1000.00),
  ('f173d294-24b7-4d94-832f-c13a2bda1b30'::uuid, 'aep', '4103020261616051863', 500.00),
  ('e8946772-04cb-4f81-95d7-79a8edb16c1f'::uuid, 'aep', '4111420261681247921', 500.00),
  ('c3d4763c-2707-415d-a9c7-d5f14a7af7fc'::uuid, 'aep', '4111420261681247917', 500.00),
  ('a0c08ca3-807a-4433-8e8a-f089c9ce8dd7'::uuid, 'aep', '4111420261681247908', 500.00),
  ('f1de9fd0-d867-4e9d-a7c1-c64555740943'::uuid, 'aep', '4111420261681247912', 250.00),
  ('1bdf2e6e-3c72-4ad2-a5aa-d7b9eb1cc4a4'::uuid, 'aep', '4103020261616051918', 500.00),
  ('b97839b3-dbc0-4582-988b-c28477284ae4'::uuid, 'aep', '4103020261616051924', 500.00),
  ('4ba8f9c8-7014-4896-af37-ab59fa516946'::uuid, 'aep', '4111420261681247925', 250.00),
  ('60ab8bd4-91de-4b51-abff-f5a04d36ab26'::uuid, 'aep', '4111420261681247950', 250.00),
  ('7d70f585-ac5f-4069-984c-f795146cc7bf'::uuid, 'firstenergy', '4121920231812857883', 1000.00),
  ('2e0890a3-cf1a-456c-907d-8667eed1e915'::uuid, 'firstenergy', '4101020242069429934', 1000.00),
  ('a4fe109b-5789-4bd0-bcfe-07e830c560c1'::uuid, 'firstenergy', '4121220241076073777', 250.00),
  ('161cbd2e-ff4d-43e4-b734-eb31e0c55aa8'::uuid, 'firstenergy', '4121220241076073761', 500.00),
  ('fb9f6c2b-9152-428b-b43c-042070a21984'::uuid, 'dominion', '4091220231802076959', 500.00),
  ('b0f5fcb9-5428-478e-9324-700a24894a20'::uuid, 'dominion', '4091220231802076963', 1000.00),
  ('4e2904de-ac50-4ac7-881d-9c77e30b9d25'::uuid, 'dominion', '4031420241884817083', 500.00),
  ('69ca82bc-f1f0-4c10-8a35-c15fbe1e15cb'::uuid, 'dominion', '4081320251217076890', 500.00),
  ('72896a58-2af8-4ac4-97eb-5bfb163410e2'::uuid, 'dominion', '4070920251208078167', 500.00),
  ('01906d44-c22c-4c6b-a903-10098a949ad6'::uuid, 'dominion', '4011220261301169214', 250.00),
  ('2fb26487-46cc-4c19-8973-e36c9ca9a717'::uuid, 'dominion', '4011220261301169221', 250.00),
  ('eac22460-0705-4e7a-bb89-107586e4db57'::uuid, 'dominion', '4061720261521564082', 2800.00),
  ('cb7a4ee3-fa81-45b1-bc2b-767a254d7782'::uuid, 'dominion', '4061720261521564083', 250.00),
  ('f2165e9b-4b1c-49fd-8b2d-a0b17c2eb5a5'::uuid, 'dominion', '4061720261521564049', 250.00),
  ('8f99f456-440e-429f-98b3-74f79db450ed'::uuid, 'dominion', '4061720261521564056', 1000.00),
  ('5469c402-a870-4743-b3de-4d918aa415b6'::uuid, 'dominion', '4061720261521564045', 250.00);

  create temp table wv_pac on commit drop as
    select split_part(metadata->>'payer_key', '_', 1) family, min(donor_id::text)::uuid pac_id, count(distinct donor_id) n_ids
    from donations where metadata->>'source' = 'wv_cfrs' and metadata->>'payer_key' in ('aep_pac', 'firstenergy_pac', 'dominion_pac')
    group by 1;
  if (select count(*) from wv_pac where n_ids = 1) <> 3 then
    raise exception 'expected one PAC entity per family';
  end if;

  -- Every listed row must still be the company row as loaded.
  select count(*) into v_ok from wv_route w join donations d on d.id = w.donation_id
   where d.metadata->>'payer_key' = w.family || '_corp' and d.amount = w.amount and d.type = 'corporate';
  if v_ok <> (select count(*) from wv_route) then
    if (select count(*) from donations d join wv_route w on w.donation_id = d.id where d.metadata->>'payer_key' = w.family || '_pac') = (select count(*) from wv_route) then
      raise notice '383 already applied';
      return;
    end if;
    raise exception 'only % of % rows are the company rows as loaded', v_ok, (select count(*) from wv_route);
  end if;

  update donations d set
    donor_id = p.pac_id,
    type = 'pac',
    metadata = d.metadata || jsonb_build_object(
      'payer_key', w.family || '_pac',
      'wv_cfrs_filed_as_company', true,
      'fec_schedule_b_sub_id', w.fec_sub_id,
      'routed_to_pac_by', 'migration_383')
  from wv_route w join wv_pac p on p.family = w.family
  where d.id = w.donation_id;
end
$mig$;
