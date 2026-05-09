-- 033_phase0_t1_fairshake_dedup_fec_parent_subitems.sql
--
-- Phase 0 ticket P0-T1: Fairshake data accuracy.
--
-- The 78 NULL-source incoming donations to Fairshake were all FEC
-- schedule A records (every row has a fec_transaction_id and a
-- docquery.fec.gov URL). They got NULL metadata.source because of a
-- seed-script bug, not because they're seed data.
--
-- The real bug is double-counting from FEC's joint-contribution
-- allocation format. When a partnership like AH Capital Management
-- gives jointly, FEC requires it to disclose per-partner allocations
-- as sub-items. We imported BOTH the parent ("AH CAPITAL MANAGEMENT
-- $14M") AND the per-partner sub-items ("Marc Andreessen $7M" plus
-- "Ben Horowitz $7M"), inflating the total.
--
-- Detection: for each (recipient_id, fec_image_number) group with
-- multiple rows, if the largest row's amount exactly equals the sum of
-- the other rows in the group, that's a parent-plus-subitems pattern.
-- Delete the parent row; keep the sub-items because they attribute
-- money to actual humans (more useful for QPQ analysis than the
-- partnership aggregate).

with grouped as (
  select
    metadata->>'fec_image_number' as img,
    array_agg(id order by amount desc) as ids,
    array_agg(amount order by amount desc) as amounts,
    max(amount) as max_amount,
    sum(amount) as sum_amount
  from donations
  where recipient_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
    and metadata->>'fec_image_number' is not null
  group by metadata->>'fec_image_number'
  having count(*) > 1
),
parents_to_delete as (
  select ids[1] as id_to_delete
  from grouped
  where max_amount = sum_amount - max_amount
)
delete from donations
where id in (select id_to_delete from parents_to_delete);

-- Backfill metadata.source = 'fec_seed' on the remaining NULL-source
-- Fairshake rows so future audits can find them.
update donations
set metadata = metadata || jsonb_build_object('source', 'fec_seed')
where recipient_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
  and metadata->>'source' is null
  and metadata ? 'fec_transaction_id';
