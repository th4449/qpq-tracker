-- 208_dc1_merge_pairs_table.sql
--
-- Applied live on 2026-10-14 under the ledger name 159_dc1_merge_pairs_table;
-- renumbered from 159 on 2026-10-14 because 159 was also the number of
-- 159_page_payload_cache.sql (September 2026, origin/main). The live ledger
-- keeps the old name; nothing here needs re-applying. Full map:
-- docs/reports/data-center-study/migration-ledger.md.
--
-- DC-1 (data center study, 2026-10-14). Staging table for entity twin merges
-- computed by scripts/ingest/fec-committee-candidate-map.js. The script
-- upserts one row per (twin, canonical) pair here, and migration 209 (formerly 160)
-- applies every pair whose applied_at is null. The table comment below
-- still says "migration 160": it is the text that ran live and is left
-- as is. Keeping the pair list in a table rather than inline in the
-- migration (the 136/143 form) lets a 400-pair merge be reviewed as data
-- (docs/reports/DC1-merge-pairs.json carries the same list) and re-run
-- after the generator adds pairs, without editing SQL.

create table if not exists dc1_merge_pairs (
  dup_id      uuid primary key,          -- the twin row, deleted by the merge
  canon_id    uuid not null,             -- the row it is merged into
  dup_name    text,
  dup_key     text,                      -- the twin's external_ids.internal_key
  reason      text not null,             -- how the pair was established (crosswalk id, never name guesswork except stock-watcher rows)
  created_at  timestamptz not null default now(),
  applied_at  timestamptz
);

comment on table dc1_merge_pairs is
  'Entity twin merges for members of Congress / federal candidates (DC-1). Rows with applied_at null are pending; migration 160 applies them.';
