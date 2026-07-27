-- 117_donations_amendment_dedup.sql
--
-- Global dedup of `donations` (Phase 0 data accuracy, credibility invariant 6).
--
-- WHAT IS WRONG
-- -------------
-- 1,516,384 rows / $16.00B tracked. Grouping on the "same contribution" tuple
-- (donor_id, recipient_id, date, amount, type) leaves 1,407,930 distinct
-- tuples: 48,452 tuples have more than one row, carrying $1.28B of repeats.
-- Those repeats are NOT re-inserts of the same FEC record — `fec_sub_id` is
-- already unique across all 1.5M rows. Every copy is a *different* FEC record
-- describing the same money. Four mechanisms produce them:
--
--   A. Cross-filing re-reports. A committee reports an expenditure on a 24/48
--      hour notice or in a periodic report, then re-files it in an amendment.
--      Both filings itemise it, with different sub_ids, different transaction
--      ids, and different image numbers, so nothing already in the schema
--      catches it. Example: Defend American Jobs -> MORENO, BERNIE, $12,000,000
--      on 2024-08-13, itemised in the filing of 2024-08-24 (SE.4377) and again
--      in the filing of 2024-09-20 (SE.4372).
--      3,779 tuples, 4,060 rows, $572.3M.
--
--   D. The same transfer captured from both sides. Our Schedule A ingest
--      (fec_pac_inflows / fec_individual_donors) records what the recipient
--      reported; our Schedule B/E ingest (fec_pac_outflows,
--      fec_dark_money_f5, fec_pac_disbursements) records what the payer
--      reported. When both committees file on the same day the two rows are
--      one payment counted twice. 483 tuples, 584 rows, $25.2M.
--
--   B. Conduit transfer totals repeated once per earmarked contribution.
--      ActBlue's transfer of $364,875.44 to DEMOCRATIC YOUTH WAVE on
--      2024-09-10 appears 391 times inside one filing — the transfer total
--      written onto every earmark line. 190 tuples, 5,857 rows, $493.9M,
--      almost all ActBlue / ActBlue Technical Services / WinRed.
--
--   C. Migration 036's recovery rows. 036 re-inserted the Andreessen $12.5M
--      and Horowitz $11.5M Fairshake contributions that migration 035 had
--      over-deleted; FEC ingestion has since re-imported both originals, so
--      the synthetic rows (fec_transaction_id 'SA11AI.RECOVERED.*') are now
--      the duplicate. 2 rows, $24.0M.
--
-- WHAT IS DELIBERATELY LEFT ALONE
-- -------------------------------
-- 44,067 tuples / 97,951 rows / $163.5M of same-filing repeats stay. FEC
-- itemisation legitimately produces them and we cannot tell them from
-- duplicates without memo_code and election designation, which we do not
-- store:
--   * primary + general on one day — two $3,300 rows, consecutive transaction
--     ids, same image (SA11AI.5383 / SA11AI.5384);
--   * many small identical earmarks through one conduit on one day — 40
--     people each routing $250 to a committee via ActBlue is ordinary;
--   * Peter Thiel's six $5,800 WINRED rows on 2021-09-15 are six earmarks to
--     six candidates, not one contribution counted six times. Deleting them
--     would *undercount*. This is why rule B requires both a large amount and
--     a non-round one (a transfer total, not a contribution) before it fires.
--
-- RESULT: 10,503 rows deleted (0.69%), $1,115,348,688 removed (6.97%).
--   ANDREESSEN, MARC          $53.4M -> $40.9M   (OpenSecrets 2024 cycle $42.4M)
--   Defend American Jobs -> MORENO  $120.3M -> $40.1M
--   Coinbase, Inc.            $115.5M -> $90.5M
--   Actblue                   $557.0M -> $71.2M
--   SENATE LEADERSHIP FUND    $491.6M -> $297.3M
--
-- Deleted rows are kept in donations_dedup_backup_117 with the rule that
-- removed them. `node scripts/audit/donation-dedup-audit.js` reproduces the
-- numbers above from the live table and can be re-run at any time.

-- ---------------------------------------------------------------------------
-- 0. Backup table for everything this migration deletes
-- ---------------------------------------------------------------------------

create table if not exists donations_dedup_backup_117 as
  select d.*, ''::text as dedup_rule, now() as backed_up_at
  from donations d where false;

-- ---------------------------------------------------------------------------
-- 1. Working copy
--
-- `filing` is the YYYYMMDD prefix of fec_image_number. A single report is
-- spread over many consecutive image pages, so the image number alone does not
-- identify a filing — the filing date does. Empty string, not NULL, so that
-- grouping and comparison never hit NULL semantics; likewise gdate for the
-- handful of dateless filing-level aggregates.
-- ---------------------------------------------------------------------------

drop table if exists _dd_work;
drop table if exists _dd_del;

create temporary table _dd_work as
select
  d.id,
  d.donor_id,
  d.recipient_id,
  coalesce(d.date, date '0001-01-01')                    as gdate,
  d.amount,
  coalesce(d.type, '')                                   as dtype,
  coalesce(d.metadata->>'source', '')                    as src,
  left(coalesce(d.metadata->>'fec_image_number', ''), 8) as filing,
  coalesce(d.metadata->>'fec_transaction_id', '')        as txid,
  false                                                  as deleted
from donations d;

create index on _dd_work (donor_id, recipient_id, gdate, amount, dtype);
create index on _dd_work (id);

create temporary table _dd_del (id uuid primary key, rule text not null);

-- ---------------------------------------------------------------------------
-- 2. Rule C — migration 036 recovery rows whose FEC original is back
-- ---------------------------------------------------------------------------

with t as (
  select
    id,
    txid,
    count(*)                                               over w as copies,
    count(*) filter (where txid like '%RECOVERED%')         over w as recovered
  from _dd_work
  window w as (partition by donor_id, recipient_id, gdate, amount, dtype)
)
insert into _dd_del (id, rule)
select id, 'C' from t
where txid like '%RECOVERED%' and copies > recovered;

update _dd_work set deleted = true where id in (select id from _dd_del);

-- ---------------------------------------------------------------------------
-- 3. Rule A — cross-filing re-reports: keep only the newest filing's rows
--
-- Rows with no image sort below every real filing, so an unsourced or
-- aggregate row is dropped whenever an itemised filed copy of the same tuple
-- exists, and groups where nothing is filed are left untouched.
-- ---------------------------------------------------------------------------

with t as (
  select
    id,
    filing,
    max(filing)                                  over w as newest,
    count(*)                                     over w as copies,
    count(*) filter (where filing <> '')         over w as filed
  from _dd_work
  where not deleted
  window w as (partition by donor_id, recipient_id, gdate, amount, dtype)
)
insert into _dd_del (id, rule)
select id, 'A' from t
where copies > 1 and filed > 0 and filing <> newest;

update _dd_work set deleted = true where id in (select id from _dd_del);

-- ---------------------------------------------------------------------------
-- 4. Rule D — one payment reported by both sides, filed the same day
--
-- Keep the recipient-side Schedule A row where there is one (it names the
-- contributor), then the payer-side itemisation, and drop filing-level
-- aggregates last.
-- ---------------------------------------------------------------------------

with t as (
  select
    id,
    count(*)               over w as copies,
    min(src_rank)          over w as best_rank,
    max(src_rank)          over w as worst_rank,
    row_number() over (
      partition by donor_id, recipient_id, gdate, amount, dtype
      order by src_rank, id
    ) as rn
  from (
    select *, case src
      when 'fec_pac_inflows'        then 0
      when 'fec_individual_donors'  then 1
      when 'fec_pac_outflows'       then 2
      when 'fec_dark_money_f5'      then 3
      when 'fec_seed'               then 4
      when 'fec_pac_disbursements'  then 5
      else 9 end as src_rank
    from _dd_work where not deleted
  ) s
  window w as (partition by donor_id, recipient_id, gdate, amount, dtype)
)
insert into _dd_del (id, rule)
select id, 'D' from t
where copies > 1 and best_rank <> worst_rank and rn > 1;

update _dd_work set deleted = true where id in (select id from _dd_del);

-- ---------------------------------------------------------------------------
-- 5. Rule B — a conduit transfer total written onto every earmark line
--
-- More than four identical copies inside a single filing, of an amount large
-- enough and odd enough ($1,000+, non-round cents) to be a transfer total
-- rather than a contribution. $250 forty times over is left alone.
-- ---------------------------------------------------------------------------

with t as (
  select
    id,
    amount,
    count(*) over w as copies,
    row_number() over (
      partition by donor_id, recipient_id, gdate, amount, dtype order by id
    ) as rn
  from _dd_work
  where not deleted
  window w as (partition by donor_id, recipient_id, gdate, amount, dtype)
)
insert into _dd_del (id, rule)
select id, 'B' from t
where copies > 4
  and amount >= 1000
  and (amount * 100)::bigint % 100 <> 0
  and rn > 1;

-- ---------------------------------------------------------------------------
-- 6. Guard rail, then back up and delete
-- ---------------------------------------------------------------------------

do $$
declare
  n_rows bigint;
  n_dollars numeric;
begin
  select count(*), coalesce(sum(w.amount), 0)
    into n_rows, n_dollars
  from _dd_del x join _dd_work w on w.id = x.id;

  raise notice 'donation dedup: deleting % rows, $%', n_rows, round(n_dollars);

  -- The audited delete set is 10,503 rows / $1.115B. Ingestion between the
  -- audit and this migration moves that a little; an order-of-magnitude jump
  -- means the rules are matching something they should not.
  if n_rows > 25000 then
    raise exception
      'donation dedup aborted: % rows in the delete set, far above the audited 10,503', n_rows;
  end if;
end $$;

insert into donations_dedup_backup_117
select d.*, x.rule, now()
from donations d join _dd_del x on x.id = d.id;

delete from donations d using _dd_del x where d.id = x.id;

drop table _dd_work;
drop table _dd_del;

-- ---------------------------------------------------------------------------
-- 7. Keep it clean
--
-- The FEC-record guards already in place are doing their job and nothing here
-- changes them: migration 082's global unique index on
-- (metadata->>'fec_sub_id') holds over all 1.5M rows without a single
-- violation, and migration 064's donations_txn_id_uniq covers
-- (donor, recipient, amount, date, transaction_id). Neither can stop an
-- amended filing, because the FEC issues a fresh sub_id AND a fresh
-- transaction id for it. That is the ingest-side helper's job —
-- `insertDonationDeduped` in scripts/ingest/_lib.js — which looks the
-- contribution up by tuple and needs the index below. The unique index is
-- restated defensively; on a database that has had 082 it is a no-op.
-- ---------------------------------------------------------------------------

create unique index if not exists donations_fec_sub_id_uniq
  on donations ((metadata->>'fec_sub_id'))
  where metadata->>'fec_sub_id' is not null;

create index if not exists idx_donations_dedup_tuple
  on donations (donor_id, recipient_id, date, amount);

-- ---------------------------------------------------------------------------
-- 8. Rebuild the caches that aggregate donations
--
-- pac_attribution is not rebuilt here: it is a modelled walk over the donation
-- graph, not a straight aggregate. Re-run it after this migration with
--   node scripts/ingest/pac-chain-attribution.js --cycle 2024 --rebuild
-- ---------------------------------------------------------------------------

grant execute on function public.refresh_homepage_stats_cache() to service_role;

select refresh_homepage_stats_cache();

delete from leaderboard_cache;

insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
select 'donors', t.entity_id, e.name, e.type, t.total,
       row_number() over (order by t.total desc), now()
from (
  select donor_id as entity_id, sum(amount) as total
  from donations group by donor_id order by total desc limit 50
) t
join entities e on e.id = t.entity_id;

insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
select 'recipients', t.entity_id, e.name, e.type, t.total,
       row_number() over (order by t.total desc), now()
from (
  select recipient_id as entity_id, sum(amount) as total
  from donations group by recipient_id order by total desc limit 50
) t
join entities e on e.id = t.entity_id;
