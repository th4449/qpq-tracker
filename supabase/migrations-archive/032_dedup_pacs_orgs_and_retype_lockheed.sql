-- 032_dedup_pacs_orgs_and_retype_lockheed.sql
--
-- Three cleanups in one migration. All use the same generic merge logic
-- proven in migration 028 for persons.
--
-- A. Retype Lockheed Martin person -> organization (one row).
-- B. Dedup 14 PAC name clusters using the generic merge.
-- C. Dedup 476 organization name clusters using the generic merge.
--
-- The org clusters are punctuation/case variants only:
--   "Ripple Labs, Inc." vs "RIPPLE LABS INC."
--   "Merck & Co., Inc." vs "MERCK & CO INC"
--   "Bristol Myers Squibb" vs "BRISTOL-MYERS SQUIBB"
--   "Coinbase, Inc." vs "COINBASE INC"
-- and similar. Sample inspection before running showed every cluster was
-- a true duplicate, no false positives.
--
-- Result of running:
--   org dupe clusters:     476 -> 0
--   pac dupe clusters:      14 -> 0
--   lockheed-as-person:      1 -> 0
--   entities total:    ~12,000 -> 11,461 (about 500 dupes merged)
--   untraced money:    $39.22M -> $38.65M (small bump from auto-traceability
--                                          when corporate-PAC variants
--                                          collapsed into already-linked
--                                          canonicals)

-- =============================================================================
-- A. Lockheed Martin retype
-- =============================================================================
update entities
set type = 'organization',
    metadata = metadata || jsonb_build_object(
      'retyped_from','person',
      'retyped_reason','Lockheed Martin is a corporation, not a person'
    )
where type='person' and name ILIKE '%lockheed%';


-- =============================================================================
-- B. PAC dedup
-- =============================================================================

do $$
declare
  cluster record;
  canonical_id uuid;
  loser_id uuid;
  canonical_metadata jsonb;
  canonical_sectors text[];
  loser_metadata jsonb;
  loser_sectors text[];
begin
  for cluster in
    select regexp_replace(upper(name),'[^A-Z0-9]','','g') as norm
    from entities where type='pac'
    group by 1 having count(*) > 1
  loop
    select e.id into canonical_id
    from entities e
    where e.type='pac'
      and regexp_replace(upper(e.name),'[^A-Z0-9]','','g') = cluster.norm
    order by
      (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id)
      desc,
      coalesce(length(e.external_ids->>'fec_committee_id'),0) desc,
      e.created_at asc
    limit 1;

    select metadata, coalesce(sectors,'{}'::text[])
      into canonical_metadata, canonical_sectors
    from entities where id = canonical_id;

    for loser_id, loser_metadata, loser_sectors in
      select id, metadata, coalesce(sectors,'{}'::text[])
      from entities
      where type='pac'
        and regexp_replace(upper(name),'[^A-Z0-9]','','g') = cluster.norm
        and id <> canonical_id
    loop
      delete from donations d_loser
      where d_loser.donor_id = loser_id
        and exists (
          select 1 from donations d_can
          where d_can.donor_id = canonical_id
            and d_can.recipient_id = d_loser.recipient_id
            and d_can.amount = d_loser.amount
            and d_can.date is not distinct from d_loser.date
            and coalesce(d_can.metadata->>'source','') = coalesce(d_loser.metadata->>'source','')
        );
      delete from donations d_loser
      where d_loser.recipient_id = loser_id
        and exists (
          select 1 from donations d_can
          where d_can.recipient_id = canonical_id
            and d_can.donor_id = d_loser.donor_id
            and d_can.amount = d_loser.amount
            and d_can.date is not distinct from d_loser.date
            and coalesce(d_can.metadata->>'source','') = coalesce(d_loser.metadata->>'source','')
        );

      update donations set donor_id = canonical_id where donor_id = loser_id;
      update donations set recipient_id = canonical_id where recipient_id = loser_id;
      update relationships set source_entity_id = canonical_id where source_entity_id = loser_id;
      update relationships set target_entity_id = canonical_id where target_entity_id = loser_id;
      update entity_source_links set entity_id = canonical_id where entity_id = loser_id;

      canonical_sectors := array(select distinct unnest(canonical_sectors || loser_sectors));
      canonical_metadata := loser_metadata || canonical_metadata;
      delete from entities where id = loser_id;
    end loop;

    update entities set sectors = canonical_sectors, metadata = canonical_metadata
    where id = canonical_id;
  end loop;
end $$;


-- =============================================================================
-- C. Organization dedup
-- =============================================================================

do $$
declare
  cluster record;
  canonical_id uuid;
  loser_id uuid;
  canonical_metadata jsonb;
  canonical_sectors text[];
  loser_metadata jsonb;
  loser_sectors text[];
begin
  for cluster in
    select regexp_replace(upper(name),'[^A-Z0-9]','','g') as norm
    from entities where type='organization'
    group by 1 having count(*) > 1
  loop
    select e.id into canonical_id
    from entities e
    where e.type='organization'
      and regexp_replace(upper(e.name),'[^A-Z0-9]','','g') = cluster.norm
    order by
      (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id)
      desc,
      jsonb_array_length(coalesce(jsonb_path_query_array(e.metadata, '$.*'), '[]'::jsonb)) desc,
      length(e.name) desc,
      e.created_at asc
    limit 1;

    select metadata, coalesce(sectors,'{}'::text[])
      into canonical_metadata, canonical_sectors
    from entities where id = canonical_id;

    for loser_id, loser_metadata, loser_sectors in
      select id, metadata, coalesce(sectors,'{}'::text[])
      from entities
      where type='organization'
        and regexp_replace(upper(name),'[^A-Z0-9]','','g') = cluster.norm
        and id <> canonical_id
    loop
      delete from donations d_loser
      where d_loser.donor_id = loser_id
        and exists (
          select 1 from donations d_can
          where d_can.donor_id = canonical_id
            and d_can.recipient_id = d_loser.recipient_id
            and d_can.amount = d_loser.amount
            and d_can.date is not distinct from d_loser.date
            and coalesce(d_can.metadata->>'source','') = coalesce(d_loser.metadata->>'source','')
        );
      delete from donations d_loser
      where d_loser.recipient_id = loser_id
        and exists (
          select 1 from donations d_can
          where d_can.recipient_id = canonical_id
            and d_can.donor_id = d_loser.donor_id
            and d_can.amount = d_loser.amount
            and d_can.date is not distinct from d_loser.date
            and coalesce(d_can.metadata->>'source','') = coalesce(d_loser.metadata->>'source','')
        );

      update donations set donor_id = canonical_id where donor_id = loser_id;
      update donations set recipient_id = canonical_id where recipient_id = loser_id;
      update relationships set source_entity_id = canonical_id where source_entity_id = loser_id;
      update relationships set target_entity_id = canonical_id where target_entity_id = loser_id;
      update entity_source_links set entity_id = canonical_id where entity_id = loser_id;

      canonical_sectors := array(select distinct unnest(canonical_sectors || loser_sectors));
      canonical_metadata := loser_metadata || canonical_metadata;
      delete from entities where id = loser_id;
    end loop;

    update entities set sectors = canonical_sectors, metadata = canonical_metadata
    where id = canonical_id;
  end loop;
end $$;
