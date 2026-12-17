# Historical Supabase SQL

This directory preserves the numbered migrations and associated files from the pre-baseline repository. The original filenames are evidence for the old deployment ledger, including duplicate numeric prefixes. Supabase's automatic replay reads `supabase/migrations/`. Add future migrations there with a unique fourteen-digit timestamp.

The numbered SQL includes one-time cleanup, backfills, and imports that assumed a populated production database. Reproduce a historical audit against its recorded snapshot and version. For current development and preview setup, use the [baseline guide](../../docs/SUPABASE-MIGRATION-BASELINE.md).
