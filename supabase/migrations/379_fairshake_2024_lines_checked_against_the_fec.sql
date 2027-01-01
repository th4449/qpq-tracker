-- 379_fairshake_2024_lines_checked_against_the_fec.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration.
--
-- Fairshake's (C00835959) 2024 cycle receipts were compared line by line
-- with the FEC's Schedule A lines for the committee, read 2026-12-05
-- (https://www.fec.gov/data/receipts/?committee_id=C00835959&two_year_transaction_period=2024).
-- Four rows were stored by an early run of the receipts loader without the
-- FEC line number, so the non-gift rules never judged them.
--
-- 1. Ark Invest, $522.62, 2023-12-13, FEC line id 4021420241824800149. A
--    line 17 memo entry ("0.0123 BITCOINS (BTC). CONTRIBUTION DISCLOSED ON
--    LINE 11(A)"). The gift itself is the line 11AI entry of 2023-12-12
--    (line id 4021420241824800110), which is stored and counted. The memo
--    entry restates it, so it is set aside. The same filing's larger Ark
--    Invest restatement ($156,915.82) was set aside on 2026-11-21.
-- 2. Main Street Media, $11,607.05, 2024-02-13, FEC line id
--    4032220241885595663. A line 15 entry, "REFUND OF MEDIA BUYS". A vendor
--    returning money is not a gift, so it is set aside, as the committee's
--    other line 15 refunds already are.
-- 3. Phil Potter ($997,971.14, 2023-07-01) and Jesse Pollak ($5,000,
--    2023-12-20). Each gift was stored once, but under the line id of the
--    line 17 memo entry that restates it. The row now carries the id of the
--    line 11AI entry, the gift itself, and keeps the old id beside it. No
--    total changes.
-- 4. Three rows of Fairshake spending against candidates in the 2026
--    Illinois primaries (Robert Peters, Juliana Stratton, La Shawn Ford)
--    are dated 2026 and were labelled cycle 2024. The label is corrected to
--    2026. The amounts are early running totals and are left as they are.
--    The FEC's lines for the 2026 cycle add up to more ($13,311,807.01 over
--    47 lines, read 2026-12-05); loading those lines is a separate job.
--
-- After this migration Fairshake's counted 2024 receipts are 71 rows,
-- $218,466,374.11. The FEC's line 11AI total is $217,419,084.11. The
-- tracker reads $1,047,290.00 higher: it counts Fred Wilson's gift of 6,500
-- shares of Coinbase stock ($1,047,540.00, 2023-12-19, a memo entry because
-- the shares were not yet sold, line id 4021420241824800137), and it does
-- not hold two small lines (George Dolan $150.00 and Ryan Dierker $100.00).

-- 1 and 2. Set aside.
with target(id, line_number, memo_code, receipt_type, back_ref, reason, kind, duplicate_of) as (
  values
    ('ff7ca997-40aa-4d47-bfaa-c2c4f55d9870'::uuid, '17', 'X',
     '0.0123 BITCOINS (BTC). CONTRIBUTION DISCLOSED ON LINE 11(A)', 'SA17.4460',
     'Not a gift: FEC Schedule A line 17 (restatement): 0.0123 BITCOINS (BTC). CONTRIBUTION DISCLOSED ON LINE 11(A)',
     'restatement', '3e1a5d0d-f61b-4712-9fb5-5eec865ea39e'::uuid),
    ('7562218e-be99-42ce-9396-110a43f6c86b'::uuid, '15', null,
     'REFUND OF MEDIA BUYS', null,
     'Not a gift: FEC Schedule A line 15 (non_contribution_line): REFUND OF MEDIA BUYS',
     'not_a_gift', null::uuid)
),
flagged as (
  update public.donations d
     set metadata = d.metadata || jsonb_build_object(
           'quarantined', 'true',
           'quarantined_reason', t.reason,
           'quarantine_reason', t.reason,
           'quarantined_on', '2026-12-05',
           'quarantine_migration', '379',
           'fec_line_number', t.line_number,
           'fec_memo_code', t.memo_code,
           'fec_receipt_type', t.receipt_type,
           'fec_back_reference_transaction_id', t.back_ref,
           'fec_filing_form', 'F3X')
    from target t
   where d.id = t.id
     and d.recipient_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
     and coalesce(d.metadata->>'quarantined', '') <> 'true'
  returning d.id, d.amount, d.donor_id, d.recipient_id, t.kind, t.duplicate_of
)
insert into public.qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
select id, kind, duplicate_of, amount, donor_id, recipient_id, '379' from flagged;

-- 3. The gift's own line id on the two rows stored under the restatement's id.
update public.donations d
   set source_url = v.url,
       metadata = d.metadata || jsonb_build_object(
         'fec_sub_id', v.new_sub,
         'fec_transaction_id', v.new_txn,
         'fec_image_number', v.new_image,
         'fec_line_number', '11AI',
         'fec_receipt_type', v.receipt_type,
         'fec_receipt_type_code', '10',
         'fec_filing_form', 'F3X',
         'fec_report_type', 'YE',
         'fec_file_number', '1752853',
         'fec_committee_id', 'C00835959',
         'line_17_restatement_sub_id', v.old_sub,
         'line_17_restatement_transaction_id', v.old_txn,
         'line_id_corrected_by', '379',
         'line_id_corrected_on', '2026-12-05')
  from (values
    ('3477b73b-fe94-4d8a-8248-45f2c86462e2'::uuid, '4021420241824800145', 'SA17.4456.0',
     '4021420241824800133', 'SA11AI.4379', '202401319618984586', 'IN-KIND 33.0 BITCOINS',
     'https://docquery.fec.gov/cgi-bin/fecimg/?202401319618984586'),
    ('2e1421c1-ffb4-4e7b-8260-965874964286'::uuid, '4021420241824800141', 'SA17.4463.0',
     '4021420241824800132', 'SA11AI.4323', '202401319618984585', 'IN-KIND - 5,000 US DOLLAR COIN (USDC)',
     'https://docquery.fec.gov/cgi-bin/fecimg/?202401319618984585')
  ) v(id, old_sub, old_txn, new_sub, new_txn, new_image, receipt_type, url)
 where d.id = v.id
   and d.metadata->>'fec_sub_id' = v.old_sub
   and not exists (select 1 from public.donations x where x.metadata->>'fec_sub_id' = v.new_sub);

-- 4. The cycle label on three rows of 2026 spending.
update public.donations d
   set cycle = 2026,
       metadata = d.metadata || jsonb_build_object(
         'cycle_corrected_from', 2024,
         'cycle_corrected_by', '379',
         'cycle_corrected_on', '2026-12-05',
         'cycle_correction_note', 'Dated 2026, a 2026 Illinois primary. An early loader labelled every row 2024.')
 where d.id in ('390ff590-2886-4210-9cc7-e1b99108180e',
                'e6281937-444a-4ee7-864d-f2a90c264f27',
                '293321f2-fac2-40c6-afc9-3fd55bc22dad')
   and d.donor_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
   and d.type = 'independent_expenditure'
   and d.cycle = 2024
   and d.date >= '2025-01-01';

-- The stored page totals are rebuilt by refresh_all_stats_caches() after this
-- migration, so no cache row is removed here.
