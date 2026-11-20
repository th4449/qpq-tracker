-- 331_inaugural_rows_from_form_13.sql
--
-- The entity "Trump Inaugural Committee (2025)" (d6970167) holds 13 rows, each
-- $1,000,000, dated one day apart from 2024-12-08 to 2024-12-20. Twelve had
-- no source. Checked 2026-11-20 against the committee's donor report: Trump
-- Vance Inaugural Committee, Inc. (C00894162), FEC Form 13, last amended
-- 2025-08-07 (file 1910509; supplement, file 1910510). It itemizes 946
-- gifts, $247.7M.
--
-- Seven rows match the filing on donor and amount and are not touched here
-- (Boeing, Goldman Sachs, Google, Meta Platforms, Pfizer, Toyota Motor North
-- America, Uber). Their dates and missing sources are still open.
--
-- 1. David Sacks, $1,000,000, 2024-12-20. The filing holds no gift from
--    anyone named Sacks and none from Craft Ventures. Quarantined.
--
-- 2. Five rows differ from the filing and are corrected to it:
--      Bank of America   $1,000,000 -> $500,000.01, 2025-01-16
--      Chevron           $1,000,000 -> $2,000,000, 2024-12-13 (filed as
--                        Chevron Products Company)
--      Ford Motor        $1,000,000 -> $199,000, 2025-01-10 (in-kind:
--                        transportation)
--      Microsoft         $1,000,000 -> $750,000: $500,000 on 2025-01-13 and
--                        $250,000 on 2025-01-28, kept as one row dated
--                        2025-01-13
--      OpenAI            the filing has no gift from OpenAI. It has
--                        $1,000,000 from Samuel Harris Altman on 2024-12-13.
--                        The row moves to the entity Sam Altman (f879ca45).
--
-- Each corrected row keeps its earlier values in metadata.corrected_from.
-- The cycle column is left at 2024 on all of them. No row is deleted.
--
-- After applying: delete the entity_profile_stats_cache rows for the donors
-- and the committee, then run refresh_leaderboard_cache(),
-- refresh_leaderboard_panel_cache() and refresh_trump_inc_cache() one at a
-- time.

-- Block 1: the row with no record.
update donations
set metadata = metadata || jsonb_build_object(
  'quarantined', 'true',
  'quarantined_in', '331_inaugural_rows_from_form_13',
  'quarantined_reason', 'no matching record in the committee''s FEC Form 13',
  'quarantine_check', 'FEC Form 13 of Trump Vance Inaugural Committee, Inc. (C00894162), file 1910509 (amended 2025-08-07) and supplement 1910510: 946 itemized gifts, none from a contributor named Sacks and none from Craft Ventures.',
  'quarantine_checked_on', '2026-11-20')
where id = '702fae45-f493-4781-99e8-a6099074ed56' and source_url is null and coalesce(metadata->>'quarantined', '') <> 'true';

-- Block 2: the five rows that differ.
with fix(id, new_amount, new_date, new_donor, txn, filed_name, note) as (values
  ('26a2186b-04dd-4da4-9e40-c7450efb6808'::uuid, 500000.01::numeric, date '2025-01-16', null::uuid, 'F132.148250565', 'BANK OF AMERICA', null),
  ('8ee80f4f-76b4-4134-8159-f61ea2d16221'::uuid, 2000000.00, date '2024-12-13', null, 'F132.147276737', 'CHEVRON PRODUCTS COMPANY', null),
  ('e31ea82a-e0c5-401c-abc7-a40bb334e9e7'::uuid, 199000.00, date '2025-01-10', null, 'F132.154442298', 'FORD MOTOR COMPANY', 'In-kind: transportation.'),
  ('c267addc-7f84-4c68-8c1b-05ee923a013b'::uuid, 750000.00, date '2025-01-13', null, 'F132.148073605, F132.149709825', 'MICROSOFT CORPORATION', 'Two gifts: $500,000 on 2025-01-13 and $250,000 on 2025-01-28.'),
  ('d9053a64-55f2-4df7-9f31-6b627f26242e'::uuid, 1000000.00, date '2024-12-13', 'f879ca45-be2d-47ba-be98-467fc62c3f69'::uuid, 'F132.147298331', 'ALTMAN, SAMUEL HARRIS', 'The filing has no gift from OpenAI. The gift is Samuel Harris Altman''s own.')
)
update donations d
set amount = f.new_amount,
    date = f.new_date,
    donor_id = coalesce(f.new_donor, d.donor_id),
    source_url = 'https://docquery.fec.gov/pdf/295/202508079789419295/202508079789419295.pdf',
    metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
      'source', 'fec_form_13',
      'fec_committee_id', 'C00894162',
      'fec_file_number', '1910509',
      'fec_transaction_id', f.txn,
      'fec_original_name', f.filed_name,
      'fec_committee_url', 'https://www.fec.gov/data/committee/C00894162/?tab=filings',
      'form_13_note', f.note,
      'corrected_in', '331_inaugural_rows_from_form_13',
      'corrected_on', '2026-11-20',
      'corrected_from', jsonb_build_object('amount', d.amount, 'date', d.date, 'donor_id', d.donor_id, 'source_url', d.source_url, 'source', d.metadata->>'source')))
from fix f
where d.id = f.id
  and d.recipient_id = 'd6970167-cd4a-4216-9483-04dbc2162951'
  and d.amount = 1000000
  and coalesce(d.metadata->>'corrected_in', '') = '';
