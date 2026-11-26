-- 185_la_pa_official_name_collisions.sql
--
-- DC-7 Louisiana / Pennsylvania (docs/reports/WORK-PLAN.md). Two FEC
-- contributor rows carry the plain names of officials the Louisiana and
-- Pennsylvania ingests (scripts/ingest/la-ethics-contributions.js,
-- scripts/ingest/pa-dos-contributions.js) need, and entities has a unique
-- (lower(name), type) index. The Wisconsin fix (migration 176) suffixed the
-- newcomer; for a sitting governor and a bill author the plain name belongs
-- to the official, so the FEC rows take the place suffix instead. Both were
-- checked by hand on 2026-10-14 against the FEC city / employer / occupation
-- the row carries:
--
--   "Josh Shapiro"        ca56bb30  Jupiter, FL, retired            -> not the Governor of Pennsylvania
--   "Christopher Turner"  936013af  Louisville, KY, Yum Brands      -> not Rep. Christopher Turner (La. House District 12)
--
-- Rows that are the same person keep their names and get the state key from
-- the scripts (Foster Campbell, Eric Skrmetta, Julie Emerson: FEC rows whose
-- employer/occupation is the office; Jeff Landry: the OPM Plum Book row,
-- governors sit on the Advisory Council on Historic Preservation).
-- Numbered 185: the live ledger holds 157-176 from the sibling sessions of
-- 2026-10-14; 185-192 are reserved for this one.

begin;

update entities
set name = 'Josh Shapiro (Jupiter, FL)',
    metadata = metadata || jsonb_build_object('renamed_in', '185', 'rename_reason', 'FEC contributor (Jupiter, FL, retired) shares the name of the Governor of Pennsylvania, whose row scripts/ingest/pa-dos-contributions.js creates as pa_dos_candidate:josh-shapiro')
where id = 'ca56bb30-a2fa-4e91-9c16-42d75c28bbbc' and name = 'Josh Shapiro';

update entities
set name = 'Christopher Turner (Louisville, KY)',
    metadata = metadata || jsonb_build_object('renamed_in', '185', 'rename_reason', 'FEC contributor (Louisville, KY, Yum Brands) shares the name of Louisiana Rep. Christopher Turner, author of HB 827 (2024), whose row scripts/ingest/la-ethics-contributions.js creates as la_ethics_filer:CAN993879')
where id = '936013af-8592-42e9-b184-dad64973e169' and name = 'Christopher Turner';

commit;
