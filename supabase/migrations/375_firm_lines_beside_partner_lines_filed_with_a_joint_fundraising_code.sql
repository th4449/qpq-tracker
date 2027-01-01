-- 375_firm_lines_beside_partner_lines_filed_with_a_joint_fundraising_code.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration.
--
-- Found while giving the weekly loaders the main loader's partner rule. A
-- firm's or a trust's own line that says "see attribution below" is set aside
-- when the partners' memo lines are stored and counted (migrations 356, 360
-- and 373). Sixteen such lines were still counted beside their partner lines:
-- fifteen to the Republican National Committee's convention, headquarters and
-- legal accounts and one to Louisiana Legacy PAC, $1,290,800 in all.
--
-- Why the standing rule (qpq_sort_memo_lines, rule 5) did not reach them: the
-- filer gave the partner lines a receipt code that ends in J (30J, 31J, 32J),
-- the code the FEC also uses for joint fundraising memo lines, and rule 5
-- leaves joint fundraising memo lines alone. Here the line each memo points
-- back at is not a transfer from a joint fundraising committee. It is the
-- trust's own line, and its memo text reads "PARTNERSHIP ATTRIBUTION".
--
-- The rule here: a counted non-memo line from a donor that is not a committee,
-- whose text says "see attribution below" (or "see partner memos"), with
-- counted memo lines to the same recipient on the same day that carry a back
-- reference to that line's own transaction id, come from donors that are not
-- committees, and add up to between 90% and 100.1% of the line. The back
-- reference is the filing's own tie, so the amounts need not match to the
-- cent: Texas Brine Company LLC's $25,000 has seventeen partner lines that add
-- up to $24,450, and the $550 left over is the part the filing does not
-- attribute. The firm's line is set aside and logged. Nothing is removed.

with firm as materialized (
  -- The plain tests come first so the scan stays cheap; the counting function
  -- is asked only about the few lines that pass them.
  select d.id, d.amount, d.donor_id, d.recipient_id, d.date, d.metadata->>'fec_transaction_id' as txn
  from donations d
  where coalesce(d.metadata->>'quarantined', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and upper(coalesce(d.metadata->>'fec_memo_code', '')) <> 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and (coalesce(d.metadata->>'fec_memo_text', '') || ' ' || coalesce(d.metadata->>'fec_receipt_type', ''))
        ~* '\mSEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW\M|\mATTRIBUTED\s+TO\s+PARTNERS\M|\mSEE\s+PARTNER(SHIP)?\s+MEMOS?\M'
), firm_ok as materialized (
  select f.*
  from firm f
  join donations d on d.id = f.id
  join entities fe on fe.id = f.donor_id
  where qpq_donation_countable(d.metadata, 'both')
    and coalesce(d.metadata->>'fec_entity_type', '') not in ('PAC', 'COM', 'CCM', 'PTY')
    and coalesce(fe.external_ids->>'fec_committee_id', '') = ''
    and length(coalesce(f.txn, '')) >= 4
), hit as materialized (
  select f.id, f.amount, f.donor_id, f.recipient_id, k.kid_total, k.kids
  from firm_ok f
  cross join lateral (
    select sum(x.amount) as kid_total, count(*) as kids
    from donations x
    join entities xe on xe.id = x.donor_id
    where x.recipient_id = f.recipient_id
      and x.date = f.date
      and x.metadata->>'fec_back_reference_transaction_id' = f.txn
      and upper(coalesce(x.metadata->>'fec_memo_code', '')) = 'X'
      and qpq_donation_countable(x.metadata, 'both')
      and coalesce(xe.external_ids->>'fec_committee_id', '') = ''
      and coalesce(x.metadata->>'fec_entity_type', '') not in ('PAC', 'COM', 'CCM', 'PTY')
  ) k
  where k.kids > 0 and k.kid_total between f.amount * 0.90 and f.amount * 1.001
), logged as (
  insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
  select id, 'attribution_parent', amount, donor_id, recipient_id, '375' from hit
  on conflict (donation_id) do nothing
  returning donation_id
)
update donations d
set metadata = d.metadata || jsonb_build_object(
  'quarantined', true,
  'quarantine_reason', 'The firm''s or trust''s own line, which says "see attribution below". The filing attributes it to named persons on memo lines that point back at this line; those lines are stored and counted, so this line would count the same money again (loader rule partnership_parent).',
  'quarantine_migration', '375',
  'partner_lines_total', h.kid_total)
from logged l join hit h on h.id = l.donation_id
where d.id = l.donation_id;
