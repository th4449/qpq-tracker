-- 314_lock_20261023_backup_tables.sql
--
-- STATUS: APPLIED 2026-11-02 15:35 UTC through apply_migration
-- (ledger version 20261102153504, name 314_lock_20261023_backup_tables)
--
-- Migrations 292, 294 and 297 (site accuracy review, 2026-10-23) copied rows
-- into six rollback tables with `create table ... as select` and did not
-- enable row level security. A new table in public carries full anon and
-- authenticated grants in this project, so anyone holding the site's public
-- anon key could read, change or empty these tables through PostgREST. The
-- security advisor listed all six as rls_disabled_in_public (ERROR) on
-- 2026-11-02. The other qpq_fix_ backups from the same review have RLS on.
--
--   qpq_fix_20261023_elections_backup_election_results      1,664 rows  292
--   qpq_fix_20261023_tracker_pages_backup_insider_trades         2 rows  294
--   qpq_fix_20261023_tracker_pages_backup_relationships          5 rows  294
--   qpq_fix_20261023_tracker_pages_backup_policy_outcomes        1 row   294
--   qpq_fix_20261023_newsroom_backup_donations                   1 row   297
--   qpq_fix_20261023_newsroom_backup_relationships               2 rows  297
--
-- Nothing reads them: no view, function, trigger or foreign key depends on
-- them, and nothing in src/ or scripts/ names them. Every fix they back is
-- still in the live rows (checked 2026-11-02). They are locked, not dropped.
-- The 292 copy is the only record of the pre-292 won and total_pac_money
-- values on 301 election_results rows; the full backup 299 took later was
-- made after 292 had changed them.
--
-- RLS with no policy shuts out anon and authenticated; the revoke removes
-- their grants too. postgres owns the tables and service_role keeps its
-- grants and bypasses RLS, so a rollback still works.
--
-- Checked after applying: RLS on for all six; the ACL is postgres and
-- service_role only; `set role anon` and `set role authenticated` both get
-- 42501 permission denied on each table; the security advisor no longer
-- reports rls_disabled_in_public.

alter table public.qpq_fix_20261023_elections_backup_election_results enable row level security;
alter table public.qpq_fix_20261023_tracker_pages_backup_insider_trades enable row level security;
alter table public.qpq_fix_20261023_tracker_pages_backup_relationships enable row level security;
alter table public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes enable row level security;
alter table public.qpq_fix_20261023_newsroom_backup_donations enable row level security;
alter table public.qpq_fix_20261023_newsroom_backup_relationships enable row level security;

revoke all on table
  public.qpq_fix_20261023_elections_backup_election_results,
  public.qpq_fix_20261023_tracker_pages_backup_insider_trades,
  public.qpq_fix_20261023_tracker_pages_backup_relationships,
  public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes,
  public.qpq_fix_20261023_newsroom_backup_donations,
  public.qpq_fix_20261023_newsroom_backup_relationships
from anon, authenticated;
