# QPQ Tracker preview recovery, November 26, 2026

The Supabase migration ledgers for PRs #32 and #33 stopped after `014`. A clean isolated replay reproduced the failure at `015`. Migration `012` replaced `relationships_relationship_type_check`, while the shorter `relationships_type_check` from `002` still rejected `founded`. Migration `015` also attempted to link two ingested entity IDs absent from clean previews.

The review fix removes the old constraint once the replacement has the required types and limits the `015` relationship inserts to existing endpoints. The regression fixture verifies an empty replay through `015` and eight preserved relationship records, including both `founded` edges, when the prerequisite entities exist. Run it with `node scripts/audit/data-center-release/verify-isolated.mjs /path/to/node_modules/@electric-sql/pglite`.

The legacy chain still depends on work outside Git. A clean run reaches `021`, which expects previously ingested donor IDs. Other blockers include production row-count assertions, objects created outside the migration chain, and duplicate version prefixes including `075`, `079`, and `149`. The current migration history is documented separately. [Migration ledger](migration-ledger.md)

## Hosted preview recovery

Both preview databases had zero entities, donations, outcomes, and relationships before recovery. The recovery captured the deployed public schema definitions using read-only catalog queries. It did not read production table rows. The restore includes tables, views, functions, triggers, indexes, foreign keys, row-level security policies, and object grants. It copies no production data, managed schemas, credentials, or scheduled jobs.

The extracted schema was tested in two isolated PostgreSQL instances. Each test replayed `001`–`014`, applied the schema restore with the corresponding PR's new SQL, verified `get_fara_index()` and the study cache, and confirmed that the anonymous role cannot update the cache.

The same guarded transaction restored the public schema and refreshed the study cache on only these refs.

| GitHub PR | Supabase preview ref | Applied review changes |
| --- | --- | --- |
| #32 | `lyjyldgeqtphedjktpzc` | `345_scope_deregulation_amendments.sql` from PR #32 |
| #33 | `arsjhenofhsolipdjhzh` | `20261126170000_data_center_accuracy.sql` and `20261126190000_export_v1_money_rules.sql` from PR #33 |

The original schemas are retained as `qpq_preview_pre_restore`, with access removed from application roles. To reverse the recovery, target the confirmed preview ref. In one transaction, rename the recovered `public` schema, rename `qpq_preview_pre_restore` back to `public`, move `pg_trgm` back to `public`, restore the preview's original schema grants, and reload the PostgREST schema cache. Coordinate ledger reconciliation separately.

The restored sites have schema-only preview databases. Rolling contribution figures reflect the empty preview inputs. The immutable release downloads on PR #33 retain their published historical amounts. Future disposable previews still depend on a reconciled migration baseline and a clean replay check. The historical production ledger was untouched.

An empty preview cache also exposed a rendering bug. PostgreSQL aggregates can return null when there are no matching rows. Both review branches normalize those aggregate lists when reading the study cache, with a regression test for the empty-preview case.
