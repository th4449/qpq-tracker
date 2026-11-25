-- 347: two things the Schedule B reload of the legacy loader's payers needs.
-- Applied 2026-11-24.
--
-- 1. Seven principal campaign committees were typed 'organization'. The FEC
--    codes each as type H or S, designation P, and fec-pac-outflows.js looks
--    a payer up among 'pac' entities only, so it skipped them. They are
--    retyped like every other committee. No pac of the same name or FEC id
--    exists.
--
-- 2. "NATIONAL REPUBLICAN SENATORIAL COMMITTEE" is a second NRSC record with
--    no FEC id, made by the legacy fec_pac_disbursements loader. Thirteen of
--    its fifteen rows are that loader's name matches (among them $15,000 to
--    "Government of Hungary and the U.S. Embassy of Hungary" and $52,800 to
--    UAW V-CAP). It is merged into NRSC (C00027466) so that its rows are
--    retired with the rest once NRSC's Schedule B is stored.

update entities set
  type = 'pac',
  metadata = metadata || jsonb_build_object(
    'type_previous', 'organization',
    'type_corrected_on', '2026-11-24',
    'type_note', 'FEC principal campaign committee (type H or S, designation P); typed pac like the other committees (migration 347)')
where id in ('d8bd8f0c-8a69-49bf-a897-a300c30b5ead', '75a6df7b-d604-4f9a-afee-e19ffeb148a6', '75ae737a-c90b-4a79-8107-1d049425cc84',
             '5a4c2c7d-7954-40f6-b58a-ab600f9be2a6', '4f41d190-39fb-41db-bb98-fdb6ac41f624', '6f364794-9c02-4766-9c13-2053d79cd317',
             '675c68d0-19e5-4a97-b057-4186d7f8ae85')
  and type = 'organization';

select merge_entity_into('2dbae532-6f28-432c-b1b5-2d0ab1d6f69a', '224c5123-de1e-40ec-9a6f-eb58af7294f1',
  'duplicate NRSC record with no FEC id, created by the legacy fec_pac_disbursements loader (migration 347)');
