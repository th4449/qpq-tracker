-- 018_global_donation_dedup.sql
--
-- Global donation dedup. The fec_pac_disbursements ingest was rerun
-- without unique-constraint protection, producing 357 duplicate groups
-- (401 extra rows representing $120M of fake/inflated money) across the
-- whole donations table. The Moreno-specific dedup earlier in the
-- project fixed his rows; this applies the same logic everywhere.
--
-- Approach: row_number partitioned by (donor_id, recipient_id, amount,
-- date) within fec_pac_disbursements rows. Keep the lowest id per
-- partition, delete the rest. row_number is uuid-safe; min(uuid) is not
-- defined in Postgres.
--
-- After this migration the donations table drops from 9,371 rows
-- ($1,777M) to 8,970 rows ($1,657M) — exactly $120M of fake money
-- removed. Companion migration 019 adds a partial unique index so
-- future reruns cannot reintroduce dupes.

with ranked as (
  select id, row_number() over (
    partition by donor_id, recipient_id, amount, date
    order by id
  ) as rn
  from donations
  where metadata->>'source' = 'fec_pac_disbursements'
)
delete from donations
where id in (select id from ranked where rn > 1);
