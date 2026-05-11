-- 047_donations_fec_pac_inflows_unique.sql
--
-- Partial unique index on fec_pac_inflows donations keyed on the
-- FEC sub_id which uniquely identifies a Schedule A receipt across
-- the entire FEC dataset. Lets the ingest script use upsert with
-- onConflict to no-op on rows that already exist.
create unique index if not exists donations_fec_pac_inflows_uniq
  on donations ((metadata->>'fec_sub_id'))
  where metadata->>'source' = 'fec_pac_inflows'
    and metadata->>'fec_sub_id' is not null;
