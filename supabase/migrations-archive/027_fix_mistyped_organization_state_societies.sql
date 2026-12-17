-- 027_fix_mistyped_organization_state_societies.sql
--
-- Two state-society organizations were mistakenly typed as type='person'
-- in the entities table. Their names contained a comma (", D.C.") so the
-- person-name normalization in migrations 025 and 026 mangled them.
-- Restore the proper names and retype as 'organization'.

update entities set
  name = 'The Georgia State Society of Washington, D.C.',
  type = 'organization',
  metadata = metadata || jsonb_build_object(
    'retyped_from', 'person',
    'retyped_reason', 'state society organization, not a person'
  )
where id = 'fb20c443-1c1a-45e5-880a-5e90b87853ed';

update entities set
  name = 'Texas State Society of Washington, D.C.',
  type = 'organization',
  metadata = metadata || jsonb_build_object(
    'retyped_from', 'person',
    'retyped_reason', 'state society organization, not a person'
  )
where id = '4a0d4efc-403f-4126-b139-e743059cb6f5';
