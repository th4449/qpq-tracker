-- 151_remove_misattributed_legacy_awards_round2.sql
--
-- Second pass of migration 150. The first run of
-- scripts/cleanup/verify-legacy-contract-recipients.js lost 247 rows to
-- transient network failures; the re-run (2026-09-23, after adding network
-- retry) verified 487 of the remaining 527 rows and found 37 more that
-- belong to a different recipient than the entity they sit on. One of
-- those, "COMMUNITY MEDIATION SERVICES" (plural of the entity's own name),
-- was reviewed and kept. The other 36 are removed here:
--
--   Brave Group              BraveHearts Therapeutic Riding, Braverman
--                            Consulting, Home of the Brave Foundation (13)
--   PLUS Communications, LLC A Plus Communications, Inc. (9)
--   AXA                      Rhode Island and New Mexico tax departments,
--                            MultimaxArray HITSS JV (4)
--   IBM                      CribMaster, Paul Hibma Farms (3)
--   Tesla                    Batesland Volunteer Fire Department, Inovacijski
--                            Centar Nikola Tesla (2)
--   Caspian Group, LLC       City of Caspian (2)
--   Williams Group           Brandon Williams Group, K R Williams Group (2)
--   AUTHENTIC                Armark Authentication Technologies (1)
--
-- 40 rows could not be looked up (USASpending 400 on the award-id search or
-- a network failure on the retry) and are left in place; they are all on
-- entities that passed the check for their other rows.

do $$
declare
  n integer;
begin
  with doomed(entity_name, award_id) as (values
    ('AUTHENTIC', 'AG6395D090390'),
    ('AXA', '1104RI4004'),
    ('AXA', '1204RI4005'),
    ('AXA', 'D18AC00004'),
    ('AXA', 'SAQMMA10F4505'),
    ('Brave Group', '2019-ASG-10'),
    ('Brave Group', '28321322FAC071046'),
    ('Brave Group', '28321323FAC071010'),
    ('Brave Group', '28321323FAC071061'),
    ('Brave Group', '28321324FAC071009'),
    ('Brave Group', '28321324FAC071043'),
    ('Brave Group', 'HOTB521-0242-460-LD-18-0'),
    ('Brave Group', 'HOTB521-1244-460-PD-21'),
    ('Brave Group', 'SPORTS-20-113'),
    ('Brave Group', 'SPORTS-21-030'),
    ('Brave Group', 'SPORTS-22-031'),
    ('Brave Group', 'SPORTS-23-024'),
    ('Brave Group', 'SPORTS-24-027'),
    ('Caspian Group, LLC', '0000C26071G88953'),
    ('Caspian Group, LLC', '1137783939180191'),
    ('IBM', 'BP873328'),
    ('IBM', 'N0010410CQA03'),
    ('IBM', 'W911RQ08F0073'),
    ('PLUS Communications, LLC', 'FA810212C0009'),
    ('PLUS Communications, LLC', 'FA810512C0002'),
    ('PLUS Communications, LLC', 'FA877309C0099'),
    ('PLUS Communications, LLC', 'FA877310C0109'),
    ('PLUS Communications, LLC', 'FA877310C0118'),
    ('PLUS Communications, LLC', 'FA877310C0120'),
    ('PLUS Communications, LLC', 'W9124L10P0223'),
    ('PLUS Communications, LLC', 'W9124L11P0146'),
    ('PLUS Communications, LLC', 'W9124L11P0193'),
    ('Tesla', 'A14AC00056'),
    ('Tesla', 'SHR90024GR0068'),
    ('Williams Group', 'AM22PRSOH3993'),
    ('Williams Group', 'V689C90132')
  )
  delete from government_contracts gc
   using doomed d, entities e
   where e.id = gc.recipient_id
     and e.name = d.entity_name
     and gc.award_id = d.award_id;
  get diagnostics n = row_count;
  if n <> 36 then
    raise exception 'Expected to delete 36 misattributed award rows, matched %', n;
  end if;
  raise notice 'Deleted % misattributed legacy award rows', n;
end $$;
