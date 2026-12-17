# Supabase migration baseline

The Supabase Git integration replays the files in `supabase/migrations/` on a new preview. The first active migration, `20261126230000_qpq_schema_baseline.sql`, rebuilds the tracker’s application schema on an empty Supabase database. Its source is a read-only inspection of the primary database on November 26, 2026. At capture, the primary ledger contained 315 entries and ended at `20261126225039` (`360_firm_lines_with_unlinked_partner_lines`). Git main was `39afcbce0220bfd38ce1ea3568ca3e32b87761f1` and contained historical migrations through `359`. The schema capture includes live definitions that the numbered Git files alone could not reproduce.

The baseline includes schema, functions, views, constraints, indexes, triggers, RLS, grants, and an initialized study cache. The captured 2,050 catalog statements match fingerprint `e908c234118a9159efba0a675bd5cbfa`. The preview seed refreshes that derived cache after later migrations. Preview databases start without ingested production records. No production jobs, credentials, or stored production records are included. Keep one-time historical imports, corrections, and deployment artifacts in [the migration archive](../supabase/migrations-archive/README.md). A separate forward migration protects a historical backup table whose live definition allowed broad access.

## Verify a clean replay

```sh
npm install --prefix /tmp/qpq-postgres --no-audit --no-fund @electric-sql/pglite@0.6.0
node scripts/audit/migration-replay/verify.mjs /tmp/qpq-postgres/node_modules/@electric-sql/pglite
```

The GitHub **Migration replay** check runs this on migration changes. It checks timestamp uniqueness, applies the active SQL in order, exercises required RPCs and cache permissions, and verifies that the baseline refuses a second application to an existing schema. A second CI job exercises the Supabase CLI against its local PostgreSQL 17 image and checks its recorded migration versions. The Supabase Git integration exercises the hosted branch workflow when a preview slot is available.

Use `supabase migration new <name>` for new forward SQL. On rebasing an open branch onto the baseline, retain its pending SQL as a unique timestamped migration later than the baseline and the other active versions. Keep migration IDs already used in production in the historical ledger. Review pending PR #32’s deregulation SQL and PR #33’s data-center and export SQL separately.

## Existing databases and rollout boundary

A database that already has an application schema requires an explicit ledger transition. The Git integration rejects remote migration versions that have no matching active file, and the baseline also raises an error if invoked on an existing application schema. Current manually recovered previews can continue to serve review traffic. A fresh preview gets its own empty database and applies the active chain directly. Recreate an old preview only after preserving any preview-only data that needs to survive.

Before merging or changing production, obtain explicit approval and rehearse the following on a separate authorized staging database with the existing schema and a copied migration ledger:

1. Back up the database and export the old ledger, including versions, names and stored statements, to restricted storage. Validate restoration. Capture a read-only schema diff against a clean database built from the baseline. Account explicitly for schema changes after the capture and separate forward fixes. Confirm the app and database cron jobs are healthy.
2. With automatic production migration delivery paused, reconcile the staged ledger using the Supabase CLI’s migration repair workflow. Preserve a full ledger export before removing archived entries from the active ledger. Record the baseline as applied only after schema equivalence has been verified. Leave each unapplied forward migration pending.
3. Verify the resulting ledger with `supabase migration list` and `supabase db push --dry-run` against the staged connection. The plan should list only reviewed forward migrations. Validate cache refresh, grants and RLS, the deployed application, and the existing cron schedule. Re-enable automatic migration delivery only after the approved production rehearsal has passed.

An existing production ledger and its database can be recovered from their saved snapshots if the transition fails. The schema baseline must never be used to overwrite a populated database. [Supabase Git integration](https://supabase.com/docs/guides/deployment/branching/github-integration)
