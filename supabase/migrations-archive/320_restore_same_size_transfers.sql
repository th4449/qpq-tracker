-- 320_restore_same_size_transfers.sql
--
-- Three real transfers were archived as duplicates. Restore them.
--
-- Migration 250 paired a recipient-side copy with the payer's own Schedule B
-- line of the same amount within 60 days. That rule fails when the payer made
-- two transfers of the same size inside the window and only one of its own
-- lines was loaded: the second transfer's recipient-side row is read as a late
-- copy of the first. Checked against the FEC API on 2026-11-16:
--
--   Leading the Future (C00916114) -> American Mission (C00916692)
--     Schedule B lines SB23.I34049 (2026-05-19) and SB23.I34050 (2026-06-08),
--     $5,000,000 each. American Mission's Schedule A carries both
--     (SA11C.792312 and SA11C.908031). Five transfers, $22,500,000.
--   Leading the Future -> Think Big (C00923417)
--     SB23.I34077 (2026-05-19) and SB23.I34078 (2026-06-08), $5,000,000 each.
--     Think Big's Schedule A carries both (SA11C.4520 and SA11C.4555).
--     Six transfers through 2026-09-14, $24,500,000.
--   Whitehouse for Senate (C00410803) -> DSCC
--     Two $250,000 transfers, 2024-10-03 (500545468) and 2024-10-18
--     (500556109), on two reports.
--
-- The site showed $17.5M to American Mission and $14.5M to Think Big. The
-- second figure was also short because Think Big's 2026-02-24 receipt
-- (SA11C.4101) carried a superseded_filing stamp copied from the payer row it
-- replaced, and every site total skips rows with that stamp.
--
-- Of the 4,338 rows migration 250 moved, four were $250,000 or more with a
-- gap of 15 days or longer. Three are restored here. The fourth (Arkansas for
-- Leadership -> Senate Leadership Fund, $275,000) is a true copy: the payer
-- filed one line. The smaller rows have not been re-checked one by one.
--
-- Reversible: the rows keep their ids and carry restored_by_migration.

insert into donations (id, donor_id, recipient_id, amount, date, fec_filing_id, cycle, type, source_url, metadata, financial_sector_tags)
select id, donor_id, recipient_id, amount, date, fec_filing_id, cycle, type, source_url,
       coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
         'restored_by_migration', '320',
         'restored_note', 'Archived by migration 250 as a copy of a same-size transfer made within 60 days. The FEC carries it as its own Schedule B line.'),
       financial_sector_tags
from donations_superseded
where id in ('1d77ccfc-c9e0-4079-8a6d-a649a10f78d9',
             '7ac0f643-4d0d-464d-978d-e6f9826a419c',
             '303d338f-dfae-4c5c-9919-c1035e39e5aa')
  and superseded_reason like 'migration 250:%'
on conflict (id) do nothing;

delete from donations_superseded
where id in ('1d77ccfc-c9e0-4079-8a6d-a649a10f78d9',
             '7ac0f643-4d0d-464d-978d-e6f9826a419c',
             '303d338f-dfae-4c5c-9919-c1035e39e5aa')
  and exists (select 1 from donations d where d.id = donations_superseded.id);

-- Think Big's 2026-02-24 receipt is the only stored row for that transfer.
-- The two restored 2026-06-08 rows carry the same copied stamp. (Applied live
-- in two steps on 2026-11-16: the first id with the migration, the other two
-- in a follow-up statement once the restored rows showed the stamp.)
update donations
set metadata = (metadata - 'superseded_filing') || jsonb_build_object(
      'superseded_filing_cleared', metadata->>'superseded_filing',
      'superseded_filing_cleared_by', '320')
where id in ('21689a3d-50c1-4580-a967-c8453349404c',
             '1d77ccfc-c9e0-4079-8a6d-a649a10f78d9',
             '7ac0f643-4d0d-464d-978d-e6f9826a419c')
  and metadata->>'superseded_filing' is not null;

-- Profiles recompute on the next read.
delete from entity_profile_stats_cache
where entity_id in (
  select donor_id from donations where id in ('1d77ccfc-c9e0-4079-8a6d-a649a10f78d9','7ac0f643-4d0d-464d-978d-e6f9826a419c','303d338f-dfae-4c5c-9919-c1035e39e5aa','21689a3d-50c1-4580-a967-c8453349404c')
  union
  select recipient_id from donations where id in ('1d77ccfc-c9e0-4079-8a6d-a649a10f78d9','7ac0f643-4d0d-464d-978d-e6f9826a419c','303d338f-dfae-4c5c-9919-c1035e39e5aa','21689a3d-50c1-4580-a967-c8453349404c'));
