-- 035_phase0_t2_apply_dedup_to_other_top_pacs.sql
--
-- Phase 0 ticket P0-T2: extend the FEC parent-plus-subitems dedup
-- across the other top PACs (Defend American Jobs, Protect Progress,
-- Pro-Israel America, DMFI, UDP).
--
-- WARNING: this migration's heuristic re-applied to already-cleaned
-- 2-row leftover pairs (after migration 033 deleted the parent in a
-- 3+ row group) and incorrectly deleted one row from each remaining
-- 2-equal-amount pair. Migration 036 recovers two large Fairshake
-- siblings (Marc Andreessen $12.5M and Ben Horowitz $11.5M) that
-- were over-deleted.
--
-- Future use: tighten the heuristic to require count(*) >= 3 in the
-- HAVING clause before triggering deletion.

with grouped as (
  select
    recipient_id,
    metadata->>'fec_image_number' as img,
    array_agg(id order by amount desc) as ids,
    max(amount) as max_amount,
    sum(amount) as sum_amount
  from donations
  where recipient_id in (
    '36920a21-cc58-482a-825c-94872cd09538',  -- Defend American Jobs
    '08b7ee9b-0d25-4750-9108-61a122d84700',  -- Protect Progress
    'ba716ba3-8ac2-4b1a-ae3d-0eece3b36683',  -- Pro-Israel America PAC
    '4c5cd686-2221-4f6c-a528-d03c1a19f87b',  -- Democratic Majority for Israel PAC
    'd5532e7a-f019-4b5e-853d-b2344493f62f',  -- United Democracy Project
    '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'   -- Fairshake (idempotent)
  )
    and metadata->>'fec_image_number' is not null
  group by recipient_id, metadata->>'fec_image_number'
  having count(*) > 1
),
parents_to_delete as (
  select ids[1] as id_to_delete
  from grouped
  where max_amount = sum_amount - max_amount
)
delete from donations
where id in (select id_to_delete from parents_to_delete);

update donations
set metadata = metadata || jsonb_build_object('source', 'fec_seed')
where recipient_id in (
    '36920a21-cc58-482a-825c-94872cd09538',
    '08b7ee9b-0d25-4750-9108-61a122d84700',
    'ba716ba3-8ac2-4b1a-ae3d-0eece3b36683',
    '4c5cd686-2221-4f6c-a528-d03c1a19f87b',
    'd5532e7a-f019-4b5e-853d-b2344493f62f'
  )
  and metadata->>'source' is null
  and metadata ? 'fec_transaction_id';
