-- 352: the 35 countable rows that had no FEC line id and no source (or a seed
-- source), checked against the filings on 2026-11-25 and applied 2026-11-26
-- on the user's go-ahead ("check the 35 unsourced rows against FEC filings and set aside
-- any the filings do not support").
--
-- What the filings show:
--
--   7 rows  Trump Vance Inaugural Committee, Inc. (C00894162), FEC Form 13,
--           file 1910509 (amended 2025-08-07): each $1,000,000 gift is
--           there (946 gift lines, $247,699,313.67, which is the filed
--           total; 28 refund lines, none to these seven). The dates on the
--           rows were not the filed dates. Block 1 sets the filed date and
--           records the source. Migration 331 had left these open.
--
--   1 row   DonorsTrust -> Federalist Society, $3,500,000, 2023-03-01. Not an
--           FEC matter. DonorsTrust's Form 990 for 2023 (EIN 52-2166327,
--           Schedule I, 779 recipients) lists $5,167,200 for general
--           operations and $25,000 for the Stanford Law School Student
--           Chapter. Block 2 corrects the row to the filed $5,192,200, dated
--           to the tax year end, and keeps the earlier values.
--
--   27 rows The filings do not support them. Block 3 quarantines each with
--           the reason. Nothing is deleted.
--
-- After applying: refresh_all_stats_caches() through pg_cron. It moves the
-- watermark the entity profile cache is read against and rebuilds that cache
-- and the page payloads, so no cache row is deleted here.

-- Block 1: the seven inaugural gifts.
with fix(id, new_date, txn, filed_name, note) as (values
  ('f7416c90-29b8-4253-b9a2-f13b52d14eba'::uuid, date '2025-02-25', 'F132.152506513', 'THE BOEING COMPANY', null),
  ('c2a7445d-cbf7-4fe9-85e8-ae09b11a2176'::uuid, date '2024-12-18', 'F132.147435564, F132.147465073', 'GOLDMAN SACHS & CO. LLC', 'Two gifts: $500,000 on 2024-12-18 and $500,000 on 2024-12-19.'),
  ('04dc5c3d-c329-4b87-8eff-c1741feac870'::uuid, date '2024-12-30', 'F132.147648427', 'META', null),
  ('a792e3e1-5f81-4d79-9ab4-d88b132dccdb'::uuid, date '2025-01-06', 'F132.147823649', 'GOOGLE', null),
  ('9db655e7-8710-491c-95c8-51752381187f'::uuid, date '2024-11-19', 'F132.143008822', 'UBER TECHNOLOGIES, INC.', null),
  ('f08ca58d-88c7-4faf-9e79-7b8e2934d890'::uuid, date '2024-12-23', 'F132.147526931', 'TOYOTA MOTOR NORTH AMERICA INC', null),
  ('7f0e0715-3985-4933-a73b-3e938074b176'::uuid, date '2024-12-24', 'F132.147531486', 'PFIZER INC', null)
)
update donations d
set date = f.new_date,
    source_url = 'https://docquery.fec.gov/pdf/295/202508079789419295/202508079789419295.pdf',
    metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
      'source', 'fec_form_13',
      'fec_committee_id', 'C00894162',
      'fec_file_number', '1910509',
      'fec_transaction_id', f.txn,
      'fec_original_name', f.filed_name,
      'fec_committee_url', 'https://www.fec.gov/data/committee/C00894162/?tab=filings',
      'form_13_note', f.note,
      'corrected_in', '352_unsourced_rows_checked_against_filings',
      'corrected_on', '2026-11-25',
      'corrected_from', jsonb_build_object('amount', d.amount, 'date', d.date, 'source_url', d.source_url, 'source', d.metadata->>'source')))
from fix f
where d.id = f.id
  and d.recipient_id = 'd6970167-cd4a-4216-9483-04dbc2162951'
  and d.amount = 1000000
  and coalesce(d.metadata->>'corrected_in', '') = '';

-- Block 2: the grant the tax return shows at a different figure.
update donations d
set amount = 5192200.00,
    date = date '2023-12-31',
    source_url = 'https://projects.propublica.org/nonprofits/organizations/522166327/202423189349304787/full',
    metadata = d.metadata || jsonb_build_object(
      'source', 'irs_form_990',
      'irs_filer_ein', '522166327',
      'irs_recipient_ein', '363235550',
      'irs_object_id', '202423189349304787',
      'tax_year', '2023',
      'form_990_note', 'Schedule I lists two grants to the Federalist Society: $5,167,200 for general operations and $25,000 for the Stanford Law School Student Chapter. The return gives the total for the year, not payment dates, so the row is dated to the tax year end.',
      'corrected_in', '352_unsourced_rows_checked_against_filings',
      'corrected_on', '2026-11-25',
      'corrected_from', jsonb_build_object('amount', d.amount, 'date', d.date, 'source_url', d.source_url, 'source', d.metadata->>'source'))
where d.id = '73eea646-d2c5-4591-a099-be654210e831'
  and d.amount = 3500000
  and coalesce(d.metadata->>'corrected_in', '') = '';

-- Block 3: the rows the filings do not support.
with q(id, reason) as (values
  ('f2d67010-4f82-4f76-90fc-4b46a6a122a6'::uuid, 'Unsourced row. NORPAC (C00247403) itemizes no receipt from Bernard Marcus in the 2022 or 2024 periods (FEC Schedule A). The one contributor named Marcus gave $100.'),
  ('8c3345d7-6543-4e22-a0a4-2787e6387193'::uuid, 'Seed row. The Charles Koch Foundation''s Form 990-PF for 2023 (EIN 48-0918408, IRS object 202413209349102936) lists 141 grants paid, $74,707,416, and 11 approved for future payment. None is to the Cato Institute.'),
  ('367fac42-dd61-4bd5-8c02-e7467ef1a066'::uuid, 'Seed row for trade association dues. It cites a general industry page, not a record of this payment, and no public filing reports the dues a member company pays.'),
  ('25e2a0fd-1227-43d3-99a0-dd4b8051a0b7'::uuid, 'Seed row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('528cdc07-4501-4844-b7a5-86918888d380'::uuid, 'Seed row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('54515ef6-67d5-4b22-930f-8465410d75c2'::uuid, 'Seed row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('348c6480-d5a3-40c5-bcd9-29d914651b84'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('f41a1dd0-9760-44ea-81f6-95becffc4ae2'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('eeeaf98b-56b7-46ca-bbaa-3344a3138c91'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC. Only state Farm Bureau PACs are registered (FEC committee search).'),
  ('f353926b-3948-4ac0-873f-150ad71037d4'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC, so no such committee reports this payment.'),
  ('0cee586b-1e06-4b26-a736-108417eee019'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC, so no such committee reports this payment.'),
  ('3db53f1a-0fa1-4c07-85a7-0cb03fc56f0b'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC, so no such committee reports this payment.'),
  ('e59a077e-403a-45d2-a9ff-91fe8ee8a70d'::uuid, 'Unsourced row. The FEC lists no committee named American Farm Bureau Federation PAC, so no such committee reports this payment.'),
  ('9332045e-4d57-4b9c-9a1d-6b148fdf4c6f'::uuid, 'Seed row. NCBA-PAC (C00028787) itemizes no receipt from Tyson Foods or a Tyson PAC in the 2024 period (FEC Schedule A). The only contributor named Tyson is an individual who gave $1,200.'),
  ('037d3301-7435-468b-840b-1c9a703ae30d'::uuid, 'Unsourced row. NCBA-PAC (C00028787) itemizes no receipt from Monsanto or Bayer in the 2024 period (FEC Schedule A).'),
  ('e065a4aa-31b6-43ce-861a-8194aacb4ba2'::uuid, 'Unsourced row. NCBA-PAC (C00028787) itemizes no receipt from Dairy Farmers of America in the 2024 period (FEC Schedule A).'),
  ('23dc3328-7154-42a1-9f7c-0ec3595672a9'::uuid, 'Unsourced row. NORPAC (C00247403) reports no payment to any committee of Charles Schumer in the 2024 period (FEC Schedule B, checked by committee id).'),
  ('a5ce8578-29dc-4c2d-bf90-e432c299923c'::uuid, 'Unsourced row. NORPAC (C00247403) reports $45,100 in earmarked donations passed to Jeffries for Congress (C00503052) in the 2024 period: $44,100 on 2023-12-19 and $1,000 on 2024-06-05. Not $120,000.'),
  ('876d6cd1-f319-48a2-91e8-b52f941b092b'::uuid, 'Unsourced row. NORPAC (C00247403) reports $11,250 passed to Fetterman for PA on 2024-11-25, which is stored as a filed line. Not $95,000.'),
  ('7e017205-e9fc-42e4-ad6f-c385757ed023'::uuid, 'Unsourced row. JStreetPAC (C00441949) reports no payment to any committee of Charles Schumer in the 2024 period (FEC Schedule B, checked by committee id).'),
  ('748a480a-ed33-4d76-8bd7-2f46ceb22642'::uuid, 'Unsourced row. JStreetPAC (C00441949) reports 18 conduit contributions totalling $1,386 to Fetterman for PA in the 2024 period. Not $40,000.'),
  ('33f552a0-a6dc-47fc-bb88-69e7c1480fcb'::uuid, 'Seed row. None of the five committees of Nancy Pelosi itemizes a receipt from NVIDIA in the 2024 period (FEC Schedule A). NVIDIA''s PAC (C00960070) first appears in the 2026 cycle.'),
  ('16ecf672-f2f7-4894-93a5-7cb33d048622'::uuid, 'Seed row. Pfizer Inc. PAC (C00016683) reports $1,000 to Mark Green for Congress on 2023-03-21, which is stored as a filed line. Not $20,000.'),
  ('afae3c3a-144d-4abd-8d0e-19fef63cdbf6'::uuid, 'Unsourced row. NCBA-PAC (C00028787) reports no payment to any committee of Joni Ernst in the 2024 period (FEC Schedule B, checked by committee id).'),
  ('9f9d5886-08a0-40e4-aac0-1b1a14a482ea'::uuid, 'Unsourced row. NCBA-PAC (C00028787) reports no payment to any committee of Chuck Grassley in the 2024 period (FEC Schedule B, checked by committee id).'),
  ('4a92c605-3935-4031-aa9e-170748b7e325'::uuid, 'Unsourced row. NCBA-PAC (C00028787) reports $5,000 to ARKPAC, John Boozman''s leadership PAC, on 2024-05-07 and nothing to his campaign committee in the 2024 period. Not $10,000 on 2023-08-12.'),
  ('02833f59-7ade-4fc1-96b1-3a2a0043dcb7'::uuid, 'Unsourced row. NCBA-PAC (C00028787) reports $10,000 to Friends of Glenn Thompson on 2023-03-21, which is stored as two filed lines. This row repeats that money under the member''s own record with another date.')
)
update donations d
set metadata = d.metadata || jsonb_build_object(
  'quarantined', true,
  'quarantine_reason', q.reason,
  'quarantine_migration', '352',
  'quarantine_checked_on', '2026-11-25')
from q
where d.id = q.id
  and d.metadata->>'fec_sub_id' is null
  and coalesce(d.metadata->>'quarantined', '') <> 'true';
