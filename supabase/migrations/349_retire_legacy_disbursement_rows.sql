-- 349: retire the remaining legacy fec_pac_disbursements rows. Applied
-- 2026-11-24 on the user's go-ahead ("rebuild that loader's rows from FEC
-- filings").
--
-- Migrations 203 and 254 archived the legacy loader's rows wherever the
-- payer's own Schedule B for the cycle was stored. 3,218 rows stayed, on 154
-- payers with no stored Schedule B for 2024. On 2026-11-24 fec-pac-outflows.js
-- loaded the Schedule B contribution lines of those payers (11,732 lines with
-- FEC line ids; seven campaign committees were retyped and a second NRSC
-- record merged first, migration 347) and Schedule E for the two payers that
-- lacked it. Where a legacy row matched a filed line on donor, recipient,
-- amount and date, the loader updated it in place and it is no longer a
-- legacy row.
--
-- What is left repeats a stored line under a name-matched recipient, or names
-- a recipient the filing does not. Same rule as 254, extended to independent
-- expenditures: a legacy row is moved to donations_superseded (reversible)
-- when the payer's own schedule for the same cycle is stored.

create table legacy349 as
with stored_b as (
  select donor_id, cycle from donations
  where metadata->>'source' = 'fec_pac_outflows' and type <> 'independent_expenditure' group by 1, 2
), stored_e as (
  select donor_id, cycle from donations
  where metadata->>'source' in ('fec_pac_outflows', 'fec_schedule_e_api') and type = 'independent_expenditure' group by 1, 2
)
select d.id, d.donor_id, d.recipient_id
from donations d
left join stored_b b on b.donor_id = d.donor_id and b.cycle = d.cycle
left join stored_e e on e.donor_id = d.donor_id and e.cycle = d.cycle
where d.metadata->>'source' = 'fec_pac_disbursements'
  and case when d.type = 'independent_expenditure' then e.donor_id is not null else b.donor_id is not null end;

with moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 349: legacy fec_pac_disbursements row (one page of the payer''s schedule, recipient matched by name) on a payer whose own schedule for the cycle is stored with FEC line ids'
  from donations d join legacy349 x on x.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

delete from entity_profile_stats_cache c
using (select donor_id as id from legacy349 union select recipient_id from legacy349) t
where c.entity_id = t.id;

drop table if exists legacy349;
