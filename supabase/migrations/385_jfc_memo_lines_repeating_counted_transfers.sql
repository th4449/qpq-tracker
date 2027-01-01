-- Migration 385: joint fundraising memo lines (receipt type 15J) that count
-- money already counted elsewhere.
--
-- STATUS. Applied 2026-12-07 through the database tool (tagged 382 at
-- first, retagged 385 on 2026-12-08 because the West Virginia migrations took
-- 382 on main). This file records what was run. Running it again changes
-- nothing, because it only touches rows that still count.
--
-- What was counted. 882 rows filed as receipt type 15J counted, $3,179,472.72.
-- 880 of them, $2,531,061.80, are memo lines: a donor's share of a gift made
-- through a joint fundraising committee, listed under the transfer that
-- carried it. They sit on the member's person record. The transfer itself
-- sits on the member's principal campaign committee. Member pages add the
-- two together, so where both count, the same money counts twice.
--
-- Why migration 356's rule missed them. Its jfc_memo_repeat rule matches the
-- memo's back reference to a transfer filed in the same image (first eight
-- digits of the image number), because transaction ids can repeat from one
-- report to the next. These transfers came from the fec_pac_inflows loader,
-- which stored no image number, so no match was found.
--
-- What this migration does.
--   A. A 15J memo line whose FEC back reference names a line from the same
--      filing committee, in the same cycle, that is stored (following
--      duplicate_of to the copy that counts), is not itself a memo, and
--      counts on the receiving side, is set aside with duplicate_of pointing
--      at that line. 536 rows, $1,518,889.53, under 128 transfers.
--      Memo shares can add up to a little more than the transfer, because
--      the memo shows each donor's gross share and the transfer is net of the
--      fund's costs (for example SHP Victory Fund, $26,400 of shares under a
--      $26,292.29 transfer). Twelve rows sit more than 180 days from their
--      transfer; each names the same fund in its memo text or back reference
--      (Warnock Victory Fund passed on runoff money in September 2023).
--   B. A 15J memo line whose transfer is left out as money between the
--      member's own committees (migration 384), where the same donor's own
--      gift to that joint fundraising committee is stored and counts, is set
--      aside with duplicate_of pointing at that gift. 4 rows, $13,200.00
--      (Rishi Dutt and Gurnam Bhandal through Slotkin Victory Fund 2024, John
--      Eddie Williams through Friends of Lizzie Fletcher, Asher Raphael
--      through Booker Victory Fund).
--
-- Left counted (342 rows).
--   290 memo lines, $842,707.27, whose transfer is left out by migration 384
--     and whose donor has no stored gift to the fund. They are the only record
--     of that money reaching the member.
--   42 memo lines, $127,665.00, whose transfer is not stored.
--   7 memo lines, $26,100.00, with no back reference on the filing.
--   1 memo line, $2,500.00, whose back reference names another memo line
--     (Dilworth Paxson, LLP), not a transfer.
--   2 lines that are not memos, $648,410.92: line 12 transfers from Team
--     Elise ($616,784.93) and House GOP Battleground Fund ($31,625.99) to
--     Elise for Congress, stored with receipt type 15J. They are transfers,
--     and both funds are in migration 384's pending list.

with j as materialized (
  select d.id, d.amount, d.donor_id, d.recipient_id, d.cycle,
         d.metadata->>'fec_committee_id' filer,
         d.metadata->>'fec_back_reference_transaction_id' bref
  from donations d
  where public.qpq_donation_countable(d.metadata)
    and d.metadata->>'fec_receipt_type_code' = '15J'
    and d.metadata->>'fec_memo_code' = 'X'
    and d.metadata->>'fec_back_reference_transaction_id' is not null),
p as materialized (
  select p.id, p.metadata from donations p
  where p.recipient_id in (select distinct recipient_id from j)
    and p.metadata->>'fec_committee_id' in (select distinct filer from j)),
jp as (
  select distinct on (j.id) j.*, pp.id pid, pp.metadata pmeta
  from j join p pp on pp.metadata->>'fec_committee_id' = j.filer
                  and pp.metadata->>'fec_transaction_id' = j.bref and pp.id <> j.id
  order by j.id, public.qpq_donation_countable(pp.metadata) desc),
real as (
  select jp.id, jp.donor_id, jp.cycle, r.id rid, r.cycle rcycle, r.donor_id jfc_id, r.metadata rmeta
  from jp join donations r on r.id = coalesce((jp.pmeta->>'duplicate_of')::uuid, jp.pid)),
a as (
  select id, rid dup, 'transfer' k from real
  where public.qpq_donation_countable(rmeta, 'received')
    and coalesce(rmeta->>'fec_memo_code', '') <> 'X'
    and rcycle is not distinct from cycle),
b as (
  select distinct on (real.id) real.id, x.id dup, 'jfc_gift' k
  from real join donations x on x.donor_id = real.donor_id and x.recipient_id = real.jfc_id
                            and public.qpq_donation_countable(x.metadata)
  where real.rmeta->>'self_transfer' = 'true' and real.id not in (select id from a)
  order by real.id, x.date),
s as (select * from a union all select * from b)
update donations d set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantined_on', '2026-12-07',
    'quarantine_migration', '385',
    'duplicate_of', s.dup,
    'quarantine_reason', case s.k
      when 'transfer' then 'Joint fundraising memo line (receipt type 15J, memo). Its FEC back reference names the transfer it describes, and that transfer is stored and counted on the member''s campaign committee, so this line counts the same money again (the rule of migrations 256 and 356, matched by back reference, filing committee and cycle because the transfer was stored without an image number).'
      else 'Joint fundraising memo line (receipt type 15J, memo). The donor''s own gift to the joint fundraising committee is stored and counted, and this line is the share of that gift passed on to the member, so it counts the same money again. The transfer itself is left out as money between the member''s own committees (migration 384).' end)
from s
where d.id = s.id and public.qpq_donation_countable(d.metadata);

-- Afterwards. Rebuild the totals.
--   set statement_timeout = 0;
--   select public.refresh_all_stats_caches();
