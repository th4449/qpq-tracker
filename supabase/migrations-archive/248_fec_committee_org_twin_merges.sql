-- 248_fec_committee_org_twin_merges.sql
--
-- Proofing follow-up to migration 214, 2026-10-15. Two federal committees
-- exist twice, as a pac row and an organization row carrying the same FEC
-- committee id (the evidence; no name judgement):
--   C00896688  Jobs Opportunity Now PAC (Sen. Jon Husted's leadership PAC):
--              organization 006938cf (1 receipt, $5,000) -> pac a28df45c
--   C00677773  Unite America PAC Inc.: organization bc70d3fc (5 receipts,
--              $160,500; 4 relationships) -> pac edeec134
-- Unite America Institute (EIN 273001286) is a different organization and is
-- not touched.
--
-- Every foreign key that points at entities is repointed (found from the
-- catalog, as in migration 209), relationships that become identical in
-- every field are collapsed, no donation row is deleted, the dup's keys are
-- kept in the canonical row's internal_key_aliases, an entity_redirects row
-- is written, and the dup is deleted last. Idempotent: a dup already gone
-- matches nothing.

do $$
declare
  pair record;
  fk record;
  n_before numeric; n_after numeric;
begin
  for pair in
    select * from (values
      ('006938cf-7621-4d2b-9f3a-b3dd0e45d587'::uuid, 'a28df45c-3853-4413-a7b8-383e0f16c1d9'::uuid, 'C00896688'),
      ('bc70d3fc-c76d-4e6a-a50c-7eeed07b39e3'::uuid, 'edeec134-e883-481b-97d1-69f8cb7aafc5'::uuid, 'C00677773')
    ) v(dup_id, canon_id, fec_id)
  loop
    if not exists (select 1 from entities where id = pair.dup_id) then
      raise notice 'dup % already merged; skipped', pair.dup_id;
      continue;
    end if;
    if (select external_ids->>'fec_committee_id' from entities where id = pair.dup_id) is distinct from pair.fec_id
       or (select external_ids->>'fec_committee_id' from entities where id = pair.canon_id) is distinct from pair.fec_id then
      raise exception 'FEC id mismatch for pair % -> %', pair.dup_id, pair.canon_id;
    end if;

    select coalesce(sum(amount), 0) into n_before from donations
    where donor_id in (pair.dup_id, pair.canon_id) or recipient_id in (pair.dup_id, pair.canon_id);

    for fk in
      select tc.table_name, kcu.column_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'
        and ccu.table_name = 'entities' and ccu.column_name = 'id'
    loop
      execute format('update %I set %I = $1 where %I = $2', fk.table_name, fk.column_name, fk.column_name)
        using pair.canon_id, pair.dup_id;
    end loop;

    -- relationships that became identical in every field
    delete from relationships r using relationships k
    where r.id > k.id
      and r.source_entity_id = k.source_entity_id
      and r.target_entity_id is not distinct from k.target_entity_id
      and r.target_outcome_id is not distinct from k.target_outcome_id
      and r.relationship_type = k.relationship_type
      and r.date is not distinct from k.date
      and r.description is not distinct from k.description
      and r.source_url is not distinct from k.source_url
      and pair.canon_id in (r.source_entity_id, r.target_entity_id);

    update entities c
    set external_ids = c.external_ids || jsonb_build_object('internal_key_aliases',
          (select coalesce(jsonb_agg(distinct a), '[]'::jsonb) from (
             select jsonb_array_elements_text(coalesce(c.external_ids->'internal_key_aliases', '[]'::jsonb)) a
             union select d.external_ids->>'internal_key' from entities d where d.id = pair.dup_id and d.external_ids->>'internal_key' is not null
           ) x)),
        metadata = c.metadata || jsonb_build_object('merged_from',
          coalesce(c.metadata->'merged_from', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('id', pair.dup_id, 'reason', 'same FEC committee id ' || pair.fec_id || ' (migration 248)')))
    where c.id = pair.canon_id;

    insert into entity_redirects (old_id, new_id, old_name, reason)
    select d.id, pair.canon_id, d.name, 'organization twin of FEC committee ' || pair.fec_id || ' merged into its pac row (migration 248)'
    from entities d where d.id = pair.dup_id
    on conflict do nothing;

    delete from entities where id = pair.dup_id;

    select coalesce(sum(amount), 0) into n_after from donations
    where donor_id = pair.canon_id or recipient_id = pair.canon_id;
    if n_after <> n_before then
      raise exception 'money changed for % (before %, after %)', pair.fec_id, n_before, n_after;
    end if;
  end loop;
end $$;
