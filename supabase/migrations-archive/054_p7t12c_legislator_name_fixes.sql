-- 054_p7t12c_legislator_name_fixes.sql
--
-- Fix collateral damage from migration 053. The last-name-only
-- matching caused different-state legislators sharing a last name
-- to be merged with the wrong first name. These corrections are
-- anchored on each entity's verified bioguide ID + state.

update entities set name = 'Craig Goldman',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054',
    'correction_reason', 'Goldman (TX) bioguide G000601 is Craig Goldman (R-TX-12), not Daniel Goldman (NY)')
where id = '633f1329-2095-4a3f-92fa-8a47733cecfa';

update entities set name = 'Andy Kim',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054',
    'correction_reason', 'Kim (NJ) bioguide K000394 is Andy Kim (D-NJ-3), not Young Kim (CA)')
where id = '40717f5e-b587-464e-8c75-85a5a3dabe33';

update entities set name = 'Hank Johnson',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = 'c2ac23aa-7d0b-4710-af8d-b74b31749064';

update entities set name = 'Mike Johnson',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = 'e177def7-4763-4930-9623-fe4780ecfc78';

update entities set name = 'Dusty Johnson',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = '4777edcf-aa42-42f7-8bc5-3d850919ee7a';

update entities set name = 'Danny Davis',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = 'e694d2f9-3093-41ac-9666-d156f1526b0b';

update entities set name = 'Chuy Garcia',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = 'e949cd94-9b72-4950-826e-07edc26957a1';

update entities set name = 'Sylvia Garcia',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = 'db42e721-c853-4437-bb39-b305dc785d6f';

update entities set name = 'Norma Torres',
  metadata = metadata || jsonb_build_object('name_corrected_in', '054')
where id = '48ce3190-5a04-4214-a77e-839f26423acd';

update entities set
  metadata = metadata || jsonb_build_object(
    'name_review_needed', true,
    'review_note', 'Timothy Kennedy is a NY state senator not US legislator; bioguide assignment may be incorrect'
  )
where id in ('db07c252-22e4-4678-9a31-1a2d8bfba803', 'f664e717-8d7e-4d78-9b70-ea5d12c93750');
