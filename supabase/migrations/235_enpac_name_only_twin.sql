-- 235_enpac_name_only_twin.sql
--
-- Follow-up to migration 202 for Entergy's ENPAC (FEC C00363879), checked
-- 2026-10-20 for the Louisiana / Pennsylvania session. After 202 the family
-- is one row, 9be99451 "ENTERGY CORPORATION EMPLOYEE POLITICAL ACTION
-- COMMITTEE (ENPAC)": it carries fec_committee_id C00363879, the old key
-- fec_committee:C00363879 as an alias, the 2026 Schedule A receipts (3,646
-- rows, $1,203,914) and the Louisiana Ethics lines (1,691 rows,
-- $1,441,950.51, one row per la_ethics_row_key).
--
-- One name-only twin was left: 4854c917 "ENTERGY CORPORATION PAC (ENPAC)",
-- no external ids, Little Rock AR (ENPAC's address, 425 West Capitol Ave.),
-- created by fec-pac-inflows.js from the DSCC's Schedule A and retyped from
-- person to pac by migration 142. It holds five gifts to the DSCC, 2015-2018,
-- $20,000. 202 could not see it because it keyed on committee ids. The
-- canonical row has no DSCC rows for 2015-2018, so folding the twin in moves
-- money without double counting. The five rows were stored as type
-- 'individual' (the Schedule A line had no entity type); the contributor is
-- a PAC, so they become 'pac'.

begin;

update donations
set type = 'pac',
    metadata = metadata || jsonb_build_object('type_corrected_in', '235', 'type_was', type)
where donor_id = '4854c917-3ca9-4091-8ee1-11a05d95a8cd'
  and type = 'individual';

select merge_entity_into(
  '4854c917-3ca9-4091-8ee1-11a05d95a8cd'::uuid,
  '9be99451-1102-4abc-9534-2c86e565977c'::uuid,
  'migration 235: name-only ENPAC twin (Little Rock AR, DSCC Schedule A 2015-2018) folded into C00363879'
)
where exists (select 1 from entities where id = '4854c917-3ca9-4091-8ee1-11a05d95a8cd');

commit;
