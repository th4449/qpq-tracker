-- 064_p7t18_donations_txn_id_dedup.sql
--
-- Catches a 9,473-row, $1.47B credibility violation discovered when
-- auditing Bernie Moreno's incoming-money figure on the live site.
-- The existing partial unique index on metadata->>'fec_sub_id' only
-- prevents exact sub_id duplicates. But FEC publishes amended filings
-- under NEW sub_ids while keeping the same fec_transaction_id, and
-- multiple legacy ingest paths (fec-pac-disbursements, seed scripts,
-- editorial seeds) stamp the same transaction with no sub_id at all.
--
-- This migration deduplicates by (donor_id, recipient_id, amount,
-- date, fec_transaction_id), keeping the row with the most metadata
-- fields populated (richer-source-prefers semantics).

create temporary table _p7t18_dupe_pairs as
with grouped as (
  select donor_id, recipient_id, amount, date,
    metadata->>'fec_transaction_id' as txn_id,
    array_agg(
      id order by
        case when metadata->>'fec_sub_id' is not null then 0 else 1 end,
        case when metadata->>'fec_image_number' is not null then 0 else 1 end,
        case when metadata->>'source' = 'fec_pac_outflows' then 0
             when metadata->>'source' = 'fec_pac_inflows' then 0
             when metadata->>'source' = 'fec_pac_disbursements' then 1
             else 2 end,
        id
    ) as ids
  from donations
  where metadata->>'fec_transaction_id' is not null
  group by donor_id, recipient_id, amount, date, metadata->>'fec_transaction_id'
  having count(*) > 1
)
select unnest(ids[2:array_length(ids, 1)]) as dupe_id, ids[1] as canonical_id
from grouped;

-- Repoint anything that references the duplicate donation rows.
-- donations is the leaf table — no FKs reference its id elsewhere in
-- the schema, so we can delete the dupes directly. (Confirmed by
-- inspecting the schema FK list. If a future table adds a donation_id
-- FK, repoint here.)

delete from donations
where id in (select dupe_id from _p7t18_dupe_pairs);

drop table _p7t18_dupe_pairs;

-- Strengthen the unique constraint so future ingest cannot recreate
-- this pattern. The existing donations_fec_pac_uniq partial index
-- (migration 047) is kept for cases where fec_sub_id is present.
-- This new index covers the broader case where the same FEC
-- transaction is reported in multiple filings.

create unique index if not exists donations_txn_id_uniq
  on donations (
    donor_id,
    recipient_id,
    amount,
    date,
    (metadata->>'fec_transaction_id')
  )
  where metadata->>'fec_transaction_id' is not null;
