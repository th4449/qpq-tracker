-- 345: the seven largest of the entities that hold 2024 money under an FEC id
-- with no 2024 totals (full FEC check of 2026-11-24). In each case the
-- tracker already had a second record under the committee's current id, so
-- the fix is a merge or a move of rows, checked line by line against FEC
-- filings on 2026-11-24. Nothing is deleted except the duplicate entity
-- records that merge_entity_into folds into the kept ones (each is kept in
-- merged_from and entity_redirects).
--
--   REPUBLICAN MAJORITY FUND   carried C00300483 (New Republican Majority
--     Fund, last filed 2008). Its rows cite C00296640, Sen. Cotton's
--     leadership PAC, and the recipients of its gifts name C00296640 on 19 of
--     20 Schedule A lines. Merged into the C00296640 record.
--   ONDER FOR CONGRESS         carried C00446799 (the 2008 to 2012 committee).
--     Its rows cite C00870238, the 2024 committee. Merged into that record.
--   CHRIS CHRISTIE FOR PRESIDENT  carried C00580399 (the 2016 committee). All
--     109 rows are dated in 2023; recipients name C00842237 on 12 of 14
--     lines. Merged into the C00842237 record.
--   NRCC BUILDING FUND         carried C00002931, the NRCC's former
--     contributions account, which last filed in 2012. PACs still write that
--     id for gifts to the NRCC. 13 of its 22 receipt rows for 2024 repeat a
--     receipt the NRCC itself itemized. Merged into NRCC (C00075820); the
--     nine countable recipient-side copies are set aside so each payment is
--     counted once, the payer's line kept (the loader's cross-filer rule).
--   Farm Credit Council PAC    carried C00255281 (a district PAC of 1992 to
--     1994). Its six rows are unsourced seed rows. The real PAC, C00193631,
--     reports no receipt from Deere, Syngenta or Dairy Farmers of America in
--     the 2024 period, and its gifts to Boozman, Glenn Thompson and Lucas are
--     other amounts on other dates and are already loaded. The six rows are
--     quarantined and the record is merged into the real PAC.
--   NRSC TARGETED STATE VICTORY  keeps C00724344 and its 2020 rows. Its 89
--     giving rows for 2024 belong elsewhere: 88 are transfers from NRSC
--     VICTORY (C00837518), named by id on 73 lines and matched to NRSC
--     Victory's own Schedule B on the other 15; one, $75,000 to the Kansas
--     Republican Party on 2024-09-20, is from the NRCC on the FEC's current
--     record. One receipt (INSURPAC, $30,000) is the payment NRSC Victory
--     itemized on 2023-11-16. Four receipts from the old fec_pac_disbursements
--     loader were matched by name: one is CHC BOLD PAC's $50,000 to VICTORY
--     PAC (C00869321); for the other three the FEC shows several possible
--     recipients, so they are flagged as unverified recipient matches.
--   BIDEN ACTION FUND          keeps C00746651 and its 2020 row. Its eight
--     transfers to Harris for President ($4.9M) are line for line the
--     transfers HARRIS ACTION FUND (C00838912, the 2024 committee, formerly
--     Biden Action Fund) reports on its Schedule B.
--
-- Run refresh_all_stats_caches() afterwards.

do $guard$
begin
  if (select count(*) from entities where id in (
        '593ad703-2036-4179-8b28-21e0d86b343f', '5fd65251-2a4b-4413-bb41-ebb824bdba1f',
        'a5f3e242-49de-4a36-85df-0116890c23c5', 'ae5a72da-5cdd-4a6b-a37f-83b8766e1560',
        '46ad40d4-8740-40bd-86a7-422618ce983b', '9aeffc1d-09e8-433b-944d-e846367e0acb',
        '2e73bbd6-c52f-4e82-abf3-c6b1fe47755d', '6c287e65-1695-43a9-b8c1-297de677c101',
        'e95302d2-1b73-439d-8e6e-add75315ecc6', '4b166328-8121-4bc3-82eb-c24e0c97d3fa',
        '1d63cf38-c942-4c3f-aab0-fa8d6693e051', 'dd7a281e-f8ab-4e30-9095-59c8c94dd9d1',
        '0511e81a-4ce2-495e-8d9b-d5d44abea97f', '87d33b92-8e6a-4434-bffc-85c23c88931a',
        '8a99e721-59c3-4dfd-8006-df7e620f1895')) <> 15 then
    raise exception '345: expected the fifteen entities to exist';
  end if;
end
$guard$;

-- 1. Farm Credit seed rows: no FEC record supports them.
update donations set
  metadata = metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Unsourced seed row. The Farm Credit Council PAC (C00193631) reports no such receipt or gift in the 2024 period (FEC Schedules A and B, checked 2026-11-24)',
    'quarantine_migration', '345')
where id in ('6485c33f-4ee9-42b9-9263-7854c8cf25e0', '44b82e33-c4ab-4f17-9061-1f539a165325', '2ad0e6aa-f33c-4b17-9284-f903cbc760db',
             'bb528f59-a0bf-48fc-8921-aae538110454', 'a4ee03b3-4f60-4cbd-992b-b1b8b3758efd', '02e6d983-ab34-4d9c-b6f2-d04ad266efc5')
  and 'e95302d2-1b73-439d-8e6e-add75315ecc6' in (donor_id, recipient_id);

-- 2. NRCC: recipient-side copies of payments whose payer line arrives with
--    the building fund record.
update donations d set
  metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line was filed under the NRCC''s former id C00002931 and is now on this entity (cross-filer rule, payer line kept)',
    'quarantine_migration', '345',
    'duplicate_of', p.payer)
from (values
  ('6a84204a-523c-4f6c-ad6b-70290c2cae1c'::uuid, '4700f4be-aa31-4113-a5ad-31bafac151dc'),
  ('6b0c4fc3-d8e2-49df-ae4a-fc4195d5aac8', 'ec66b488-4653-4118-a785-49bdb9f42813'),
  ('9d1e6466-1aea-4d03-b7cf-194e3b908a42', 'bc37ff05-623e-4f8e-8ffd-5a3adcd821c5'),
  ('3d75b29d-d5d5-4d8c-a26c-f3b6e5d11b2c', '8febb10d-6133-4b54-9bb9-070cf60fafac'),
  ('1f53cf9a-7a59-44fe-8f63-931e6469ccdc', 'd8263bae-d065-46ef-b113-b07b2bcd7e71'),
  ('f66e076a-9407-46f4-acc7-131aba3be636', 'b8c55118-cad6-4caf-ad64-ac73179301a7'),
  ('f6b1b51c-cc1a-4a85-8779-27e7923d8422', '97a66abb-9c3d-42a0-8307-83c78449c45d'),
  ('42a27acc-beb1-4d37-807a-32bb4948939c', '30ef5833-4bd9-4c39-ba1e-149bfd004917'),
  ('681d0ce8-a9e8-45d8-b44f-65d8c6a480f3', '66af4f8b-68d9-49d1-8f3f-26bd25a9dded')
) as p(copy, payer)
where d.id = p.copy and d.recipient_id = '6c287e65-1695-43a9-b8c1-297de677c101';

-- 3. NRSC TARGETED STATE VICTORY: 2024 rows to the committees the FEC names.
update donations set
  donor_id = '6c287e65-1695-43a9-b8c1-297de677c101',
  metadata = metadata || jsonb_build_object(
    'donor_repointed_from', '1d63cf38-c942-4c3f-aab0-fa8d6693e051',
    'donor_repointed_on', '2026-11-24',
    'donor_repoint_reason', 'The FEC''s current record of this receipt names the NRCC (C00075820) as contributor (Kansas Republican Party, Schedule A line 11B, 2024-09-20); the loader had matched it to NRSC TARGETED STATE VICTORY')
where id = 'c06d6c99-55ab-4956-ae42-5db7b7159143' and donor_id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051';

update donations set
  donor_id = 'dd7a281e-f8ab-4e30-9095-59c8c94dd9d1',
  metadata = metadata || jsonb_build_object(
    'donor_repointed_from', '1d63cf38-c942-4c3f-aab0-fa8d6693e051',
    'donor_repointed_on', '2026-11-24',
    'donor_repoint_reason', 'Transfer from NRSC VICTORY (C00837518): the recipient names that committee id on its Schedule A line, or wrote the earlier joint fundraising name and the transfer is on NRSC Victory''s own Schedule B (checked 2026-11-24). C00724344 last filed in March 2021')
where donor_id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051' and cycle = 2024;

update donations set
  recipient_id = 'dd7a281e-f8ab-4e30-9095-59c8c94dd9d1',
  metadata = metadata || jsonb_build_object(
    'recipient_repointed_from', '1d63cf38-c942-4c3f-aab0-fa8d6693e051',
    'recipient_repointed_on', '2026-11-24',
    'recipient_repoint_reason', 'INSURPAC wrote the earlier joint fundraising committee (C00724344) on its Schedule B; NRSC VICTORY (C00837518) itemized the $30,000 on 2023-11-16 (FEC sub_id 4020120241818599684)')
where id = '5d33cb38-1185-4eb5-b9e2-2b7ccd2e264e' and recipient_id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051';

update donations set
  recipient_id = '8a99e721-59c3-4dfd-8006-df7e620f1895',
  source_url = 'https://www.fec.gov/data/disbursements/?committee_id=C00365536&recipient_name=VICTORY%20PAC',
  metadata = metadata || jsonb_build_object(
    'recipient_repointed_from', '1d63cf38-c942-4c3f-aab0-fa8d6693e051',
    'recipient_repointed_on', '2026-11-24',
    'recipient_repoint_reason', 'CHC BOLD PAC''s Schedule B names VICTORY PAC (C00869321) for this $50,000 on 2024-07-23 (FEC sub_id 4112120241072124964); the fec_pac_disbursements loader had matched the name to NRSC TARGETED STATE VICTORY',
    'fec_recipient_committee_id', 'C00869321')
where id = '80a55c40-fd20-4481-977f-720b3bd80b17' and recipient_id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051';

update donations set
  metadata = metadata || jsonb_build_object(
    'unverified_recipient_match', 'true',
    'recipient_match_flagged_by', 'migration 345',
    'recipient_match_note', 'fec_pac_disbursements loader matched the recipient by name. The payer''s Schedule B shows more than one $5,000 payment on this date and none to NRSC TARGETED STATE VICTORY, which last filed in March 2021 (checked 2026-11-24)')
where id in ('991aa19d-a0ef-48a2-91eb-2040285675b5', '61195c5c-3da0-4f72-9d89-d191991f1e22', '536345e9-f78b-494f-a185-32f926c1705a')
  and recipient_id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051';

update entities set
  metadata = metadata || jsonb_build_object(
    'fec_id_note', 'C00724344 is the joint fundraising committee of the 2020 and 2022 cycles (last filed 2021-03-10). Its 2024 rows were NRSC VICTORY (C00837518) and NRCC transfers and were moved in migration 345')
where id = '1d63cf38-c942-4c3f-aab0-fa8d6693e051';

-- 4. BIDEN ACTION FUND: the 2024 transfers are HARRIS ACTION FUND's.
update donations set
  donor_id = '87d33b92-8e6a-4434-bffc-85c23c88931a',
  metadata = metadata || jsonb_build_object(
    'donor_repointed_from', '0511e81a-4ce2-495e-8d9b-d5d44abea97f',
    'donor_repointed_on', '2026-11-24',
    'donor_repoint_reason', 'Harris for President wrote the 2020 committee id (C00746651) for this transfer; it is on the Schedule B of HARRIS ACTION FUND (C00838912, formerly Biden Action Fund), same date and amount (checked 2026-11-24)')
where donor_id = '0511e81a-4ce2-495e-8d9b-d5d44abea97f' and cycle = 2024;

update entities set
  metadata = metadata || jsonb_build_object(
    'fec_id_note', 'C00746651 is the Biden Action Fund of the 2020 cycle (last filed 2020-12-18). The 2024 committee of that name is C00838912, now HARRIS ACTION FUND; its transfers were moved there in migration 345')
where id = '0511e81a-4ce2-495e-8d9b-d5d44abea97f';

-- 5. Merges into the record that carries the committee's current id.
select merge_entity_into('593ad703-2036-4179-8b28-21e0d86b343f', '5fd65251-2a4b-4413-bb41-ebb824bdba1f',
  'FEC check 2026-11-24: the record carried C00300483 (New Republican Majority Fund, last filed 2008); its rows cite C00296640');
select merge_entity_into('a5f3e242-49de-4a36-85df-0116890c23c5', 'ae5a72da-5cdd-4a6b-a37f-83b8766e1560',
  'FEC check 2026-11-24: the record carried C00446799 (the 2008 to 2012 committee); its rows cite C00870238');
select merge_entity_into('46ad40d4-8740-40bd-86a7-422618ce983b', '9aeffc1d-09e8-433b-944d-e846367e0acb',
  'FEC check 2026-11-24: the record carried C00580399 (the 2016 committee); its rows are the 2024 campaign''s, C00842237');
select merge_entity_into('2e73bbd6-c52f-4e82-abf3-c6b1fe47755d', '6c287e65-1695-43a9-b8c1-297de677c101',
  'FEC check 2026-11-24: C00002931 is the NRCC''s former contributions account (last filed 2012); PACs still write it for gifts to the NRCC');
select merge_entity_into('e95302d2-1b73-439d-8e6e-add75315ecc6', '4b166328-8121-4bc3-82eb-c24e0c97d3fa',
  'FEC check 2026-11-24: the record carried C00255281 (a district PAC of 1992 to 1994) and held six unsourced seed rows, quarantined');

-- 6. After the merges: clean names, drop the earlier ids as lookup keys where
--    they belong to another committee, and keep industry tags off leadership
--    and party committees (migrations 342 and 344).
update entities set
  name = 'REPUBLICAN MAJORITY FUND',
  sectors = '{}'::text[],
  external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements_text(external_ids->'internal_key_aliases') x where x <> 'fec_committee:C00300483'), '[]'::jsonb)),
  metadata = jsonb_set(metadata, '{aliases}',
      coalesce((select jsonb_agg(x) from jsonb_array_elements_text(metadata->'aliases') x where x <> 'REPUBLICAN MAJORITY FUND'), '[]'::jsonb)
      || '["REPUBLICAN MAJORITY FUND (C00296640)"]'::jsonb)
    || jsonb_build_object(
      'name_previous', name, 'name_corrected_on', '2026-11-24',
      'sectors_previous', to_jsonb(sectors), 'sectors_removed_in', '345',
      'fec_id_note', 'A duplicate record carried C00300483, the New Republican Majority Fund (last filed 2008). Merged here in migration 345')
where id = '5fd65251-2a4b-4413-bb41-ebb824bdba1f';

update entities set
  name = 'ONDER FOR CONGRESS',
  external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements_text(external_ids->'internal_key_aliases') x where x <> 'fec_committee:C00446799'), '[]'::jsonb)),
  metadata = jsonb_set(metadata, '{aliases}',
      coalesce((select jsonb_agg(x) from jsonb_array_elements_text(metadata->'aliases') x where x <> 'ONDER FOR CONGRESS'), '[]'::jsonb)
      || '["ONDER FOR CONGRESS (C00870238)"]'::jsonb)
    || jsonb_build_object(
      'name_previous', name, 'name_corrected_on', '2026-11-24',
      'fec_id_note', 'A duplicate record carried C00446799, the Onder for Congress committee of 2008 to 2012. Merged here in migration 345')
where id = 'ae5a72da-5cdd-4a6b-a37f-83b8766e1560';

update entities set
  external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements_text(external_ids->'internal_key_aliases') x where x <> 'fec_committee:C00580399'), '[]'::jsonb)),
  metadata = metadata || jsonb_build_object(
    'fec_id_note', 'A duplicate record carried C00580399, the 2016 campaign committee. Merged here in migration 345')
where id = '9aeffc1d-09e8-433b-944d-e846367e0acb';

update entities set
  sectors = '{}'::text[],
  metadata = metadata || jsonb_build_object(
    'fec_id_note', 'Rows filed under C00002931, the NRCC''s former contributions account (last filed 2012), are held here. The "building fund" record was merged in migration 345 and its industry tags were not carried over')
where id = '6c287e65-1695-43a9-b8c1-297de677c101';

update entities set
  metadata = metadata || jsonb_build_object(
    'fec_id_note', 'A duplicate record carried C00255281, a district Farm Credit PAC of 1992 to 1994, and held six unsourced seed rows. Merged here in migration 345 with the rows quarantined')
where id = '4b166328-8121-4bc3-82eb-c24e0c97d3fa';
