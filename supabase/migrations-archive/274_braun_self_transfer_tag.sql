-- 274_braun_self_transfer_tag.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
--
-- Found in the 2026-10-22 proofing pass: Mike Braun for Indiana, Inc. (Gov.
-- Braun's campaign committee) to Team Braun, $10,000 on 2025-10-27, a move
-- between the governor's own committees that migration 266 missed because the
-- donor name matched none of its patterns. Tagged the same way, so migration
-- 210's money-total functions skip it.

begin;

update donations
set metadata = metadata || jsonb_build_object(
      'self_transfer', true,
      'money_type_label', 'transfer between the politician''s own campaign accounts (not new money; never add to totals)',
      'retagged_at', '2026-10-22', 'retag_reason', 'self-transfer between the politician''s own committees (migration 274 proofing)')
where id = '5415172a-dc69-4997-b985-f6b9a578b034'
  and coalesce(metadata->>'self_transfer', '') <> 'true';

commit;
