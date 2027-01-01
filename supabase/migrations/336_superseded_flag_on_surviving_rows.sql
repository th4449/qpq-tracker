-- 336: rows an amended filing updated in place were flagged as superseded.
--
-- scripts/ingest/_lib.js insertDonationDeduped(): when a newer filing
-- repeats a contribution already loaded from an older filing, the existing
-- row is updated in place with the newer filing's details. Until
-- 2026-11-23 that update also wrote metadata.superseded_filing on the
-- SURVIVING row, with the replaced filing's date as the value. Every site
-- total reads that key as "an amendment replaced this row" (migration
-- 296 §22, qpq_donation_countable, refresh_leaderboard_cache,
-- get_top_pac_spenders, get_sector_investigation_stats,
-- refresh_homepage_stats_cache, get_hero_donor_cards, money-trail.ts,
-- industry.ts). So the only remaining copy of the contribution was
-- dropped from the totals.
--
-- When the replaced filing had no image number the value was '' and the
-- SQL test `metadata->>'superseded_filing' is null` dropped the row all
-- the same. Migration 296 documented the 40 such rows and worked around
-- them in its own function; the other functions kept dropping them.
--
-- State before this migration (2026-11-23): 48 rows carry the key.
--   40 rows, value '', no other copy of the contribution     $39,654,643
--      Protect Progress 19 ($27.1M, independent expenditures supporting
--      candidates), Defend American Jobs 9 ($7.8M), United Democracy
--      Project 6 ($4.4M), CHC BOLD PAC 1 ($271K), 5 PAC gifts ($35K)
--    3 rows, dated value, no other copy of the contribution     $113,500
--      Soros -> DNC 2022-06-30 $109,500; BANKPAC -> Lucas for Congress
--      $2,500; SouthernPAC -> Blake Moore $1,500
--    5 rows, dated value, a second countable copy of the same contribution
--      (same donor, recipient, date, amount, type) loaded from another
--      filing. Excluding one copy is right; the key saying why was wrong.
--
-- Effect on public figures (from the review of 2026-11-23): homepage crypto
-- card "IE for" $87.4M -> $122.3M; Israel lobby card $9.8M -> $14.2M;
-- leaderboard PAC spenders Protect Progress $8.1M -> $35.2M; Defend
-- American Jobs on the donors leaderboard $53.3M -> $61.0M.
--
-- What this does:
--   1. Backs up the 48 rows' metadata.
--   2. Rows with a countable twin: quarantined as duplicates, with the
--      twin's id in the reason. qpq_donation_countable already excludes
--      quarantined rows, so nothing is double counted.
--   3. All remaining flagged rows: the key is removed; a dated value is
--      kept under amended_from_filing, which no total reads.
--   4. qpq_donation_countable treats '' as not superseded, so a stray
--      empty value can never drop a row again.
--   5. Caches are refreshed by the caller (refresh_homepage_stats_cache()
--      also moves the watermark that invalidates entity_profile_stats_cache).
--
-- To undo: restore metadata from qpq_fix_336_superseded_flag_backup.

create table if not exists qpq_fix_336_superseded_flag_backup as
select d.id, d.metadata, now() as backed_up_at
from donations d
where d.metadata ? 'superseded_filing';

-- 2. Flagged rows that duplicate a countable row from another filing.
with flagged as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.type
  from donations d
  where d.metadata ? 'superseded_filing'
),
twins as (
  select f.id, min(t.id::text) as twin_id
  from flagged f
  join donations t
    on t.id <> f.id
   and t.donor_id = f.donor_id
   and t.recipient_id = f.recipient_id
   and t.amount = f.amount
   and t.date is not distinct from f.date
   and coalesce(t.type, '') = coalesce(f.type, '')
   and not (t.metadata ? 'superseded_filing')
   and qpq_donation_countable(t.metadata)
  group by f.id
)
update donations d
set metadata = (d.metadata - 'superseded_filing')
  || jsonb_build_object(
       'quarantined', 'true',
       'quarantine_reason', 'duplicate of row ' || tw.twin_id
         || ' (same donor, recipient, date, amount and type, loaded from another filing); migration 336',
       'quarantine_migration', '336')
  || case when nullif(d.metadata->>'superseded_filing', '') is null then '{}'::jsonb
          else jsonb_build_object('amended_from_filing', d.metadata->>'superseded_filing') end
from twins tw
where tw.id = d.id;

-- 3. Every other flagged row is the only copy of its contribution.
update donations d
set metadata = (d.metadata - 'superseded_filing')
  || jsonb_build_object('superseded_flag_removed_by_migration', '336')
  || case when nullif(d.metadata->>'superseded_filing', '') is null then '{}'::jsonb
          else jsonb_build_object('amended_from_filing', d.metadata->>'superseded_filing') end
where d.metadata ? 'superseded_filing';

-- 4. An empty value is not a supersession.
create or replace function public.qpq_donation_countable(p_metadata jsonb)
returns boolean
language sql
immutable parallel safe
as $$
  select coalesce(p_metadata->>'is_conduit_memo','') <> 'true'
     and coalesce(p_metadata->>'self_transfer','') <> 'true'
     and coalesce(p_metadata->>'unverified_name_match','') <> 'true'
     and coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
     and coalesce(p_metadata->>'quarantined','') <> 'true'
     and nullif(p_metadata->>'superseded_filing','') is null
     and coalesce(p_metadata->>'type','') not in ('enforcement_fine','federal_subsidy','post_office_investment');
$$;
