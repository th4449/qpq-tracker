# Versioned exports

Each folder holds the rules and the manifest of one export of the tracker's
money records, written by `scripts/export/versioned-export.js`.

- `RULES.md` states how records are included, excluded, archived and merged
  under that version, with that version's counts.
- `MANIFEST.json` gives the snapshot times, the code commit, the row count and
  SHA-256 checksum of every file of the export, and every count the rules quote.
- `fec_id_corrections.csv` and `repeated_rows_log.csv` are small enough to keep
  here.

The record files themselves (`donations-0.csv.gz` to `donations-f.csv.gz`,
`archived-records.csv.gz`, `entities.csv.gz`, `entity_merges.csv`) are too
large for the repository. Their checksums are in the manifest. Each version
is kept whole in the private Supabase Storage bucket `exports`, in a folder
named after the version (`v1-2026-11-26/`, `v2-2026-11-27/`). The bucket is not
public.

To write a new version:

    node scripts/export/versioned-export.js --out <folder> --version v2

The script only reads the database.

## Versions

| Version | Snapshot (UTC) | Latest migration | Counted records | Counted money |
| --- | --- | --- | --- | --- |
| v1 | 2026-11-26 17:25 to 17:34 | 354 | 1,731,928 | $16,097,399,075 |
| v2 | 2026-11-27 05:13 to 05:23 | 364 | 1,704,125 | $15,646,469,752 |

Between v1 and v2, migrations 355 to 364 sorted the memo lines that name a
person, set aside memo lines that name a committee or a conduit, pointed
name-matched rows at the committee the filing names, and set aside receipts
that are not gifts. `docs/reports/QPQ-FEC-Reconciliation-2026-11-16.md` has
the detail.
