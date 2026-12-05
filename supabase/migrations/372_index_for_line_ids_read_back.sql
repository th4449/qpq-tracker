-- Migration 372: an index for FEC line ids read back onto early rows.
-- 2026-12-04.
--
-- The two weekly loaders (src/lib/ingest/fec-all-candidates.ts and
-- fec-crypto-pacs.ts) asked only whether the same donor record already had a
-- row for the same recipient, day and amount. Between the 27 November export
-- and 4 December the member loader added 247 rows for three members
-- (George Whitesides, Gerald E. Connolly, Glenn Ivey) with no FEC line id;
-- 54 of them repeated a filed line already stored and were set aside by
-- migration 366.
--
-- The loaders now ask by the line's own FEC id first, in both places a line
-- id can sit: metadata->>'fec_sub_id' (the main loader, unique index
-- donations_fec_sub_id_uniq) and metadata->>'fec_line_id_read' (ids read back
-- onto early rows, and ids the weekly loaders now store). The second key had
-- no index, so each lookup would have read the whole table.

create index if not exists donations_fec_line_id_read_idx
  on public.donations ((metadata->>'fec_line_id_read'))
  where metadata->>'fec_line_id_read' is not null;
