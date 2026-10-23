-- 297_newsroom_data_fixes.sql
-- STATUS: APPLIED 2026-10-23 through execute_sql/apply_migration
--
-- Small data fixes from the 2026-10-23 newsroom accuracy audit (findings B5,
-- B6). Every changed row was copied to a qpq_fix_20261023_newsroom_backup_*
-- table first. Nothing is deleted.
--
-- NOT applied: finding B1 asked to flag the 19 Chain Bridge Bank receipts on
-- the United Democracy Project profile (donor 712ea711-7fa0-4626-8833-
-- d137d9ac4abb, $1,347,559.69 of month-end amounts) as non-contribution
-- lines. Their source_url is a generic FEC search link, the FEC data page
-- renders client-side, and the OpenFEC API was rate-limited, so the FEC line
-- type could not be confirmed from the source. Per the common rules they
-- were left untouched; the article footnote now says they are not listed as
-- contributions pending review.

-- ---------------------------------------------------------------------------
-- B6: the $300,000 Center Forward Committee receipt from ConocoPhillips
-- (2023-08-29, FEC SA17.4821, fec_entity_type ORG) was typed 'individual'.
-- The donor is a corporation; the row is retyped 'corporate' with the same
-- correction keys the 2026-10-22 audit used.
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_newsroom_backup_donations as
  select * from donations where id = '0ddb7487-5969-4740-89b2-40883a1a2900';
-- 1 row backed up

update donations
   set type = 'corporate',
       metadata = metadata || jsonb_build_object(
         'type_corrected_on', '2026-10-23',
         'type_corrected_from', 'individual',
         'type_correction_note', 'newsroom audit B6: FEC entity type ORG; ConocoPhillips is a corporation')
 where id = '0ddb7487-5969-4740-89b2-40883a1a2900' and type = 'individual';
-- 1 row updated

-- ---------------------------------------------------------------------------
-- B5: the two American Independent Foundation Schedule I grants cited in the
-- Michigan companion analysis ($11,000,000 to Democracy Matters and
-- $10,100,000 to Democracy Matters Foundation, tax year 2024, IRS object id
-- 202522879349301317) carried evidence_type 'sector_inference'. They are
-- itemized IRS 990 transactions. 'donation_record' is the transactional
-- value allowed by relationships_evidence_type_check.
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_newsroom_backup_relationships as
  select * from relationships
   where id in ('0a6c51f5-d6d8-4f32-8eb1-3cfd40bf9c36',
                '69e6e889-9a7a-4431-a7ed-9116144c72b4');
-- 2 rows backed up

update relationships
   set evidence_type = 'donation_record',
       metadata = metadata || jsonb_build_object(
         'evidence_type_corrected_on', '2026-10-23',
         'evidence_type_corrected_from', 'sector_inference',
         'evidence_type_correction_note', 'newsroom audit B5: itemized IRS 990 Schedule I grant, a transaction not an inference')
 where id in ('0a6c51f5-d6d8-4f32-8eb1-3cfd40bf9c36',
              '69e6e889-9a7a-4431-a7ed-9116144c72b4')
   and evidence_type = 'sector_inference';
-- 2 rows updated
--
-- Note for a later package: every irs_990_schedule_i relationship in the
-- table (metadata->>'source_type') appears to carry 'sector_inference'; the
-- loader should write 'donation_record'. Only the two rows the article cites
-- were corrected here.
