-- 045_p7t5_pac_dedup_phase2_fix_misclassified.sql
--
-- Phase 2 of 3. Fix entities that are mistakenly typed.
--
-- Persons with PAC type and a recipient committee's FEC ID:
--   PACHULSKI, RICHARD M -> AIPAC PAC's C00797670
--   KORNACKER, MELODEE   -> J Street PAC's C00441949
--   PACE, GARY           -> fec_contributor record (handled in 046)
-- Re-type to person and drop the misleading fec_committee internal_key.
--
-- DNC PAC had Ripple of Hope's FEC ID (C00307991) in its internal_key.
-- Strip the wrong key. The correct DNC FEC ID is unknown here so the
-- row is left without an FEC linkage; safer than asserting a wrong one.

update entities
set type = 'person',
    external_ids = external_ids - 'internal_key',
    metadata = metadata || jsonb_build_object(
      'retyped_in', '045',
      'retype_reason', 'individual donor mistakenly imported as PAC with recipient committee ID'
    )
where id = '5183ee0c-6bfb-403e-9541-4899db0fa4d8';  -- PACHULSKI, RICHARD M

update entities
set type = 'person',
    external_ids = external_ids - 'internal_key',
    metadata = metadata || jsonb_build_object(
      'retyped_in', '045',
      'retype_reason', 'individual donor mistakenly imported as PAC with recipient committee ID'
    )
where id = '2c4f743c-e568-42ca-a376-9da49a5731fd';  -- KORNACKER, MELODEE

update entities
set external_ids = external_ids - 'internal_key',
    metadata = metadata || jsonb_build_object(
      'fec_id_review_needed', 'wrong internal_key fec_committee:C00307991 was Ripple of Hope PAC, not DNC',
      'cleaned_in', '045'
    )
where id = '24267459-29e7-4ec3-801a-afcd1b4afef9';  -- DNC PAC

update entities
set type = 'person',
    external_ids = external_ids - 'internal_key',
    metadata = metadata || jsonb_build_object(
      'retyped_in', '045',
      'retype_reason', 'individual donor mistakenly imported as PAC'
    )
where type = 'pac'
  and name ~ '^[A-Z]+(?:[A-Z\- ]+)?,\s+[A-Z][A-Z\. ]*$'
  and (external_ids->>'internal_key' like 'fec_committee:%' or external_ids->>'internal_key' is null);
