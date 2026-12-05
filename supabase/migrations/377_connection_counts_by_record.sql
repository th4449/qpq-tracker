-- 377_connection_counts_by_record.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration.
--
-- The "Connections" figure on a record's page counted relationship rows. Two
-- records tied by several rows (a gift row, a board seat and a lobbying row,
-- say) were counted once for each row, so the figure read as more connections
-- than the record has.
--
-- This function returns both numbers for one record: the relationship rows it
-- appears in, and the distinct other records those rows tie it to (other
-- entities, plus bills and other outcomes). The page shows the second as
-- "Connections" and states the first beside it.

create or replace function public.get_entity_connection_counts(p_entity_id uuid)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $fn$
  with r as (
    select case when source_entity_id = p_entity_id then target_entity_id else source_entity_id end as other_entity,
           target_outcome_id
    from relationships
    where source_entity_id = p_entity_id or target_entity_id = p_entity_id
  )
  select jsonb_build_object(
    'rows', (select count(*) from r),
    'entities', (select count(distinct other_entity) from r where other_entity is not null and other_entity <> p_entity_id),
    'outcomes', (select count(distinct target_outcome_id) from r where target_outcome_id is not null),
    'records', (select count(distinct other_entity) from r where other_entity is not null and other_entity <> p_entity_id)
             + (select count(distinct target_outcome_id) from r where target_outcome_id is not null)
  );
$fn$;

grant execute on function public.get_entity_connection_counts(uuid) to anon, authenticated, service_role;
