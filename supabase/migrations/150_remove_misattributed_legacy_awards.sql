-- 150_remove_misattributed_legacy_awards.sql
--
-- Remove 43 legacy award rows from government_contracts that belong to a
-- different recipient than the entity they were attached to.
--
-- Source: scripts/cleanup/verify-legacy-contract-recipients.js, run
-- 2026-09-23. It looked every award id up on USASpending (disambiguating
-- shared PIIDs like "0001" by amount) and compared the award's recipient
-- with the entity, its resolved USASpending parent, and that parent's
-- alternate names. The old ingest matched awards by a single "distinctive"
-- word of the entity name, which is how:
--
--   Brave Group          got Home of the Brave Foundation, Braverman
--                        Consulting, Bravera and BraveHearts awards
--   AXA                  got Maxar and two state tax-office awards
--   AUTHENTIC            got Authentic8 and Beaty Authentications awards
--   Johnson & Johnson,
--   Solicitors (...)     got Kellogg, Tyson, Campbell Soup, Quaker Oats,
--                        General Mills and Smucker awards (PIIDs 1003-9009)
--   LEIDOS INC           got Kaleidoscope Youth Development grants
--   Moderna              got ModernAg, Modernage Photographic and an Italian
--                        railway (Societa per l'Ammodernamento...) award
--   Walt Disney          got "Thank You Walt Disney, Inc." and Shades of Green
--   Microsoft            got an AECOM award under the shared PIID "0001"
--   Caspian Group, LLC   got a City of Caspian award
--
-- Fifteen flagged rows were reviewed and KEPT because the recipient is a
-- subsidiary, predecessor or joint venture of the entity: ModernaTX (Moderna),
-- Google LLC / Google Public Sector (Alphabet/Google), Bell Boeing Joint
-- Project Office (Boeing), Lockheed Missiles & Space (Lockheed Martin), and
-- Community Mediation Services, Inc (plural of the entity name).
--
-- Deletes are keyed on (entity name, award_id) and the migration verifies
-- the count before committing.

do $$
declare
  n integer;
begin
  with doomed(entity_name, award_id) as (values
    ('AUTHENTIC', 'FA286025P0002'),
    ('AUTHENTIC', 'FA489026C0004'),
    ('AUTHENTIC', 'FA489026C0008'),
    ('AUTHENTIC', 'H9227824P0023'),
    ('AUTHENTIC', 'IND05PC75157'),
    ('AXA', '0704RI4004'),
    ('AXA', '1004RI4004'),
    ('AXA', '140D0420C0077'),
    ('AXA', 'D12AC00006'),
    ('AXA', 'N0017313C6002'),
    ('Brave Group', '19950071DE'),
    ('Brave Group', '28321319FAC071020'),
    ('Brave Group', '28321325FAC071035'),
    ('Brave Group', '28321325FAC071038'),
    ('Brave Group', '28321326FAC071009'),
    ('Brave Group', 'HOTB521-0243-460-SI-18-0'),
    ('Brave Group', 'HOTB521-5125-460-PD-24'),
    ('Brave Group', 'HSFE1108F0183'),
    ('Brave Group', 'N0024405F0682'),
    ('Brave Group', 'SPORTS-19-082'),
    ('Caspian Group, LLC', 'CPAP000000759214'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1003'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1008'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1009'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1012'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1103'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1106'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1112'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1203'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '1206'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '9003'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '9006'),
    ('Johnson & Johnson, Solicitors (through Raffaniello & Associates LLC)', '9009'),
    ('LEIDOS INC', 'S165A220041'),
    ('LEIDOS INC', 'U165A100097'),
    ('Microsoft', '0001'),
    ('Moderna', '12505B21P0117'),
    ('Moderna', '12805B24P0072'),
    ('Moderna', 'AG32SDP160636'),
    ('Moderna', 'F11PO5030000234577'),
    ('Moderna', 'W912PF11P0106'),
    ('Walt Disney', 'B-23-CP-MO-0899'),
    ('Walt Disney', 'W900KK21C0022')
  )
  delete from government_contracts gc
   using doomed d, entities e
   where e.id = gc.recipient_id
     and e.name = d.entity_name
     and gc.award_id = d.award_id;
  get diagnostics n = row_count;
  if n <> 43 then
    raise exception 'Expected to delete 43 misattributed award rows, matched %', n;
  end if;
  raise notice 'Deleted % misattributed legacy award rows', n;
end $$;
