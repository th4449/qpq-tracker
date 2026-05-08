-- 028_dedup_persons_outcomes_clean_gov_contracts.sql
--
-- Three cleanups in one pass.
--
-- A. Merge 78 duplicate person entity clusters (84 extra rows).
--    The person dupe count grew from 12 to 78 after the name normalization
--    in migrations 025-027 unified the casing and format, surfacing
--    previously-hidden duplicates.
--
-- B. Merge 8 duplicate policy_outcome clusters (8 extra rows).
--    Same playbook as migration 020, generic across all clusters this time.
--
-- C. Clean 38 misc seed rows out of government_contracts.
--    13 rows are donation-flavored (corporate PAC contributions, campaign
--    contributions, trade association dues, think tank funding, inaugural
--    donations) and get moved back to donations with proper type. 21 rows
--    are genuinely wrong (enforcement fines belong in policy_outcomes;
--    "post office investment" was a one-off seed; stock purchases aren't
--    donations or contracts; bare seed_trump_inc / seed_thin_sectors rows
--    with no metadata.type) and get deleted. The 4 remaining federal_subsidy
--    rows stay in government_contracts because subsidies legitimately fit
--    that table.

-- =============================================================================
-- A. Person entity dedup
-- =============================================================================
-- For each cluster (entities with the same normalized name), pick canonical
-- (most donations + relationships, then most metadata, then earliest
-- created_at), repoint donations, relationships, entity_source_links to
-- canonical, merge sectors and metadata, delete the duplicate.
--
-- Special handling: before repointing donations, delete loser donations
-- that would conflict with canonical's existing donations under the
-- donations_fec_pac_uniq partial unique index from migration 019.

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
    from entities where type='person'
    group by 1 having count(*) > 1
  loop
    select e.id into canonical_id
    from entities e
    where e.type='person'
      and regexp_replace(upper(e.name),'[^A-Z0-9]','','g') = cluster.norm
    order by
      (select count(*) from donations where donor_id = e.id) +
      (select count(*) from donations where recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id) +
      (select count(*) from relationships where target_entity_id = e.id)
      desc,
      jsonb_array_length(coalesce(jsonb_path_query_array(e.metadata, '$.*'), '[]'::jsonb)) desc,
      e.created_at asc
    limit 1;

    select metadata, coalesce(sectors, '{}'::text[])
      into canonical_metadata, canonical_sectors
    from entities where id = canonical_id;

    for loser_id, loser_metadata, loser_sectors in
      select id, metadata, coalesce(sectors,'{}'::text[])
      from entities
      where type='person'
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

    update entities
    set sectors = canonical_sectors,
        metadata = canonical_metadata
    where id = canonical_id;
  end loop;
end $$;


-- =============================================================================
-- B. Policy outcome dedup
-- =============================================================================

do $$
declare
  cluster record;
  canonical_id uuid;
  loser_id uuid;
begin
  for cluster in
    select regexp_replace(upper(title),'[^A-Z0-9]','','g') as norm
    from policy_outcomes
    group by 1 having count(*) > 1
  loop
    select po.id into canonical_id
    from policy_outcomes po
    where regexp_replace(upper(po.title),'[^A-Z0-9]','','g') = cluster.norm
    order by
      (select count(*) from relationships where target_outcome_id = po.id) +
      (select count(*) from votes where outcome_id = po.id)
      desc,
      length(po.title) desc
    limit 1;

    for loser_id in
      select id from policy_outcomes
      where regexp_replace(upper(title),'[^A-Z0-9]','','g') = cluster.norm
        and id <> canonical_id
    loop
      update relationships set target_outcome_id = canonical_id where target_outcome_id = loser_id;
      update votes set outcome_id = canonical_id where outcome_id = loser_id;
      update entity_source_links set outcome_id = canonical_id where outcome_id = loser_id;
      delete from policy_outcomes where id = loser_id;
    end loop;
  end loop;
end $$;


-- =============================================================================
-- C. Government contracts misc cleanup
-- =============================================================================

insert into donations (donor_id, recipient_id, amount, date, type, source_url, metadata)
select
  agency_id,
  recipient_id,
  amount,
  award_date,
  case
    when metadata->>'type' in ('corporate_pac_contribution','trade_assoc_dues','think_tank_funding') then 'pac'
    when metadata->>'type' in ('campaign_contribution','inaugural_donation') then 'individual'
    else 'pac'
  end,
  source_url,
  metadata
from government_contracts
where metadata->>'type' in (
  'corporate_pac_contribution','campaign_contribution','inaugural_donation',
  'trade_assoc_dues','think_tank_funding'
)
on conflict do nothing;

delete from government_contracts
where metadata->>'type' in (
  'corporate_pac_contribution','campaign_contribution','inaugural_donation',
  'trade_assoc_dues','think_tank_funding',
  'enforcement_fine','post_office_investment','stock_purchase'
)
  or (
    coalesce(metadata->>'source','') in ('seed_trump_inc','seed_thin_sectors')
    and metadata->>'type' is null
  );
