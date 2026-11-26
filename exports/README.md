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
named after the version (for example `v1-2026-11-26/`). The bucket is not
public.

To write a new version:

    node scripts/export/versioned-export.js --out <folder> --version v2

The script only reads the database.
