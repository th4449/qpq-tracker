-- Match the FEC's 2024 cn24 candidate master by ID, office and jurisdiction.
-- https://www.fec.gov/files/bulk-downloads/2024/cn24.zip
do $$
declare
  item record;
  candidate uuid;
begin
  for item in select * from (values
    ('45a4ed90-593c-4989-a993-dcca518f472b'::uuid,'3b16c50e-6fe9-4b11-9e74-fa1367f0a816'::uuid,'S4CA00647','Jacob Farmos','US Senate',null::text),
    ('9b15d04f-0917-45ef-9440-5e58228d4467','3b16c50e-6fe9-4b11-9e74-fa1367f0a816','H4CA19118','Sean Jacob Dougherty','US House','19'),
    ('74b6f741-14d4-4ade-8509-7f805e2b0954','0be37730-f551-468b-b662-7508b81f6a9a','S4CA00712','John David Rose','US Senate',null),
    ('febd37b0-3cd0-4d07-823c-85bb724d6178','5bb59a58-9670-4d8b-9f2c-dee52678eec0','H2CA06184','Anna Nevenic','US House','41')
  ) v(row_id,old_id,fec,name,office,district) loop
    if not exists (select from public.election_results where id=item.row_id) then continue; end if;
    select id into candidate from public.entities
    where type='person' and name=item.name and external_ids->>'fec_candidate_id'=item.fec;
    if candidate is null then
      insert into public.entities(name,type,external_ids,metadata)
      values (item.name,'person',jsonb_build_object('fec_candidate_id',item.fec,'internal_key','fec_candidate:'||item.fec),
        jsonb_build_object('state','CA','fec_candidate_id',item.fec,'source_url','https://www.fec.gov/data/candidate/'||item.fec||'/'))
      returning id into candidate;
    end if;
    update public.election_results set candidate_entity_id=candidate,
      total_pac_money=null,
      metadata=(metadata - 'total_pac_money_item_count') || jsonb_build_object(
        'identity_previous_entity_id',item.old_id,'identity_source_url','https://www.fec.gov/data/candidate/'||item.fec||'/',
        'identity_verified_on','2026-12-05','total_pac_money_basis','Prior calculation belonged to the previous entity.'),
      updated_at=now()
    where id=item.row_id and fec_candidate_id=item.fec and candidate_entity_id=item.old_id
      and election_year=2024 and state='CA' and office=item.office and district is not distinct from item.district;
    if not exists(select from public.election_results where id=item.row_id and fec_candidate_id=item.fec and candidate_entity_id=candidate)
      then raise exception 'Candidate verification failed for %',item.fec; end if;
  end loop;
end $$;
