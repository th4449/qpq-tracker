-- 236_la_ethics_non_contribution_receipts.sql
--
-- The Louisiana analogue of migration 255 (non-contribution receipts), found
-- 2026-10-20 while finishing the Louisiana ingest. The Ethics
-- Administration's e-filed contribution file mixes three ContributionType
-- values: CONTRIB, IN-KIND and OTHER. scripts/ingest/la-ethics-contributions.js
-- stored all three. Two groups are not contributions:
--
--   A. ContributionType OTHER, Louisiana's "other receipts": 16 rows,
--      $80,181 (bank interest $64,983; a check reversal; a stop payment; Cleco
--      Corporation's $3,000 "Offset to PAC penalty" to its own PAC; ENPAC
--      Louisiana's $1,510 "pro-rata refund" of an uncleared 2012 check;
--      Entergy expense refunds).
--   B. ContributionType CONTRIB whose filed description says the money is a
--      refund, rebate, reimbursement, return, interest, dividend, deposit
--      refund, credit, overpayment, reversal, stop payment, void, returned
--      check or accidental charge (the 255 text rule, plus the words
--      Louisiana filers use: DEPOSIT, CREDIT, VOID, OVERPAYMENT). Every match
--      was read on 2026-10-20 (60 distinct descriptions): media and ad-buy
--      refunds (Jamestown Associates $22,111, Landslide Political $12,918,
--      Tegna, the RGA's Facebook "media placement refund" $6,571), utility
--      deposit refunds (Entergy, Cleco), Legislature reimbursements of
--      office expenses, a reimbursement from the candidate's own PAC
--      (Coussan PAC $8,668), a returned contribution, two voided checks and
--      a bounced one. No gift matched. IN-KIND rows are left alone (they are
--      gifts of goods, whatever the description says).
--
-- Payer-set effect: Entergy corporate, Cleco corporate, Meta/Facebook and
-- ENPAC lose their refund rows (ENPAC 1 row, $1,510; see the report in
-- docs/reports/data-center-study/dc7-la-pa-notes.md). Rows are archived to
-- donations_superseded (reversible), not deleted. The loader now skips
-- these rows on re-runs (nonContribution() in la-ethics-contributions.js).
-- Numbered 236 (235-239 assigned to the Louisiana / Pennsylvania session).

begin;

with c as (
  select id from donations
  where metadata->>'source' = 'la_ethics'
    and (
      metadata->>'la_ethics_contribution_type' = 'OTHER'
      or (metadata->>'la_ethics_contribution_type' = 'CONTRIB'
          and coalesce(metadata->>'la_ethics_description', '')
              ~* '\m(REFUND|REBATE|REIMBURS|RETURN|INTEREST|DIVIDEND|DEPOSIT|CREDIT|OVER ?PAYMENT|EXCESS PAYMENT|REVERSAL|STOP PAYMENT|ACCIDENTAL|INSUFFICIENT|NSF|CHARGEBACK|VOID)')
    )
), moved as (
  insert into donations_superseded
  select d.*, now(),
         'migration 236: Louisiana Ethics ' || coalesce(d.metadata->>'la_ethics_contribution_type', '')
         || ' line is not a contribution (' || coalesce(left(d.metadata->>'la_ethics_description', 80), 'other receipt') || ')'
  from donations d join c on c.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

commit;
