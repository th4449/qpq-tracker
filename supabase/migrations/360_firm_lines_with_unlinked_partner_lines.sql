-- 360: a firm's line that says "see attribution below", on a filing that
-- gives its partner lines no back reference. Written 2026-11-26.
--
-- Migration 356 sets a firm's line aside only where the filing ties the
-- partners' memo lines to it by back reference. Two firm lines on Fairshake
-- that I had checked by hand were not reached, because their filing carries
-- no back reference: Electric Capital Partners, $500,000 on 2024-01-26
-- (partners Avichal Garg and Curtis Spencer, $250,000 each), and Blockchain
-- Capital, $100,000 on 2024-01-22.
--
-- The rule here is narrow on purpose. A firm's line is set aside only when
--   * its text says "see attribution below" (the loader's own wording test),
--   * it is the one such firm line to that recipient that day,
--   * the memo lines from individuals to that recipient that day carry no
--     back reference and are not joint fundraising memos, and
--   * they add up to the firm's line within 0.1%.
-- Exactly those two lines meet it. Firm lines whose partners are not stored
-- (Elon Musk Revocable Trust's $3,000,000 to MAHA Alliance, for one) stay
-- counted: they are the only record of the money. Nothing is removed.
with firm as (
  select d.id, d.recipient_id, d.donor_id, d.date, d.amount
  from donations d
  where d.metadata->>'source' in ('fec_pac_inflows','fec_individual_donors')
    and coalesce(d.metadata->>'fec_memo_code','') <> 'X'
    and (coalesce(d.metadata->>'fec_receipt_type','') || ' ' || coalesce(d.metadata->>'fec_memo_text','')) ~* 'SEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW|ATTRIBUTED\s+TO\s+PARTNERS'
    and d.metadata->>'fec_entity_type' not in ('PAC','COM','CCM','PTY')
    and qpq_donation_countable(d.metadata, 'both')
), one as (
  select f.* from firm f where (select count(*) from firm x where x.recipient_id = f.recipient_id and x.date = f.date) = 1
), kid as (
  select o.id as firm_id, sum(k.amount) as kid_total,
         count(*) filter (where nullif(k.metadata->>'fec_back_reference_transaction_id','') is not null) as with_backref
  from one o
  join donations k on k.recipient_id = o.recipient_id and k.date = o.date
  join entities ke on ke.id = k.donor_id
  where k.metadata->>'fec_memo_code' = 'X'
    and k.metadata->>'fec_entity_type' = 'IND'
    and coalesce(ke.external_ids->>'fec_committee_id','') = ''
    and coalesce(k.metadata->>'fec_receipt_type_code', k.metadata->>'fec_receipt_type', '') !~* '^\d{2}[JF]$'
    and qpq_donation_countable(k.metadata, 'both')
  group by o.id
), hit as (
  select o.id, o.amount, o.donor_id, o.recipient_id
  from one o join kid k on k.firm_id = o.id
  where k.with_backref = 0 and k.kid_total between o.amount * 0.999 and o.amount * 1.001
), logged as (
  insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
  select id, 'attribution_parent', amount, donor_id, recipient_id, '360' from hit
  on conflict (donation_id) do nothing
  returning donation_id
)
update donations d
set metadata = d.metadata || jsonb_build_object(
  'quarantined', true,
  'quarantine_reason', 'The firm''s own line, which says "see attribution below". Its partners are named on memo lines the same day that add up to it; those lines are stored and counted, so the firm''s line would count the same money again (loader rule partnership_parent).',
  'quarantine_migration', '360')
from logged l
where d.id = l.donation_id;
