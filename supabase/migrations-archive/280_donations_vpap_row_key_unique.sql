-- 280_donations_vpap_row_key_unique.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left
-- out). Written with the loader fix that followed the 2026-10-22 audit
-- (migrations 277-279); pairs with the fixed
-- scripts/ingest/vpap-contributions.js.
--
-- VPAP exports carry no line or report id, so every re-load of
-- vpap-contributions.js inserted its rows again; migration 279 archived the
-- rows identical on donor, recipient, amount and date. The loader now stamps
-- each row with metadata.vpap_row_key, the hex sha1 of
--
--   'vpap|<VPAP donor id>|<VPAP recipient committee id>|<amount, two decimals>|<YYYY-MM-DD>'
--
-- and inserts a row only when no row carries that key. This partial unique
-- index is the backstop, the same convention as donations_fec_pac_inflows_uniq
-- (migration 047) and donations_fec_sub_id_uniq (migration 117) on
-- metadata->>'fec_sub_id'. VPAP's own ids are used rather than entity ids so
-- the key survives entity merges.
--
-- Rows loaded before the key existed are backfilled below with the same
-- formula (pgcrypto's digest, enabled on this project). After migration 279
-- no two live VPAP rows share (donor, recipient, amount, date), so the
-- backfill cannot collide; the loader also stamps any row the backfill
-- misses when it next sees the same (date, amount) for that committee.

begin;

update donations
   set metadata = metadata || jsonb_build_object('vpap_row_key',
         encode(digest(
           'vpap|' || (metadata->>'vpap_donor_id') || '|' || (metadata->>'vpap_recipient_committee_id')
             || '|' || to_char(amount, 'FM999999999999990.00') || '|' || date::text,
           'sha1'), 'hex'))
 where metadata->>'source' = 'vpap'
   and metadata->>'vpap_row_key' is null
   and metadata->>'vpap_donor_id' is not null
   and metadata->>'vpap_recipient_committee_id' is not null
   and date is not null;

create unique index if not exists donations_vpap_row_key_uniq
  on donations ((metadata->>'vpap_row_key'))
  where metadata->>'source' = 'vpap'
    and metadata->>'vpap_row_key' is not null;

commit;
