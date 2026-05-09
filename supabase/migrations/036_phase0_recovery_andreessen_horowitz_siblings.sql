-- 036_phase0_recovery_andreessen_horowitz_siblings.sql
--
-- Phase 0 recovery: migration 035 had a logic flaw where the parent-
-- plus-subitems dedup re-applied to already-cleaned 2-row leftover
-- pairs and deleted one row from each. Two large Fairshake siblings
-- got over-deleted:
--
--   Marc Andreessen $12.5M on 2024-05-30 (Ben Horowitz $12.5M survived)
--   Ben Horowitz   $11.5M on 2024-11-06 (Marc Andreessen $11.5M survived)
--
-- Both are documented FEC schedule A allocations from AH Capital
-- Management's joint contributions. Re-insert with metadata noting
-- the recovery.

do $$
declare
  marc_id uuid;
  ben_id uuid;
  fairshake_id uuid := '3cdf9a85-2bf8-4d54-9055-8cdf932bda88';
begin
  select id into marc_id from entities where name = 'Marc Andreessen' and type = 'person' limit 1;
  select id into ben_id from entities where name = 'Ben Horowitz' and type = 'person' limit 1;

  insert into donations (donor_id, recipient_id, amount, date, type, source_url, metadata)
  values
    (marc_id, fairshake_id, 12500000.00, '2024-05-30', 'individual',
     'https://docquery.fec.gov/cgi-bin/fecimg/?202406209652010581',
     jsonb_build_object(
       'fec_image_number', '202406209652010581',
       'fec_transaction_id', 'SA11AI.RECOVERED.A',
       'source', 'fec_seed',
       'recovered_from', 'migration_035_overdelete'
     )),
    (ben_id, fairshake_id, 11500000.00, '2024-11-06', 'individual',
     'https://docquery.fec.gov/cgi-bin/fecimg/?202412059731456863',
     jsonb_build_object(
       'fec_image_number', '202412059731456863',
       'fec_transaction_id', 'SA11AI.RECOVERED.B',
       'source', 'fec_seed',
       'recovered_from', 'migration_035_overdelete'
     ));
end $$;
