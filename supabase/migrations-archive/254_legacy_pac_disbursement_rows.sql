-- 254_legacy_pac_disbursement_rows.sql
--
-- STATUS: APPLIED 2026-10-17 on the user's explicit go-ahead, through the
-- Supabase connector (ledger row inserted by hand).
--
-- The legacy loader (scripts/ingest/fec-pac-disbursements.js) read one page of
-- a PAC's Schedule B, without line ids, and matched recipients by name. Where
-- the PAC's own complete Schedule B for the same cycle is now stored (source
-- fec_pac_outflows), every legacy row repeats one of those lines, and many name
-- the wrong recipient (Majority Committee PAC: $350,000 recorded to "Central
-- Bank of Nigeria", $15,000 to the Trump Organization, gifts to the
-- Azerbaijani embassy and a Japanese ministry). Migration 203 archived this
-- pattern for the 13 study payer PACs; this does it for every other PAC.
--
-- Result: 1,080 rows / $10,451,880 on 41 PACs moved to donations_superseded
-- (reversible). No entity_source_links row pointed at any of them. Majority
-- Committee PAC's 2024 giving is now $1,600,000 against the FEC's $1,730,800
-- (7.6% under). Legacy rows on PACs with no stored Schedule B for the cycle
-- are untouched: for those PACs they are the only record.

create table legacy254 as
with pd as (
  select donor_id, cycle from donations
  where metadata->>'source' = 'fec_pac_outflows' and type <> 'independent_expenditure' group by 1, 2
)
select d.id, d.donor_id, d.amount
from donations d join pd on pd.donor_id = d.donor_id and pd.cycle = d.cycle
where d.metadata->>'source' = 'fec_pac_disbursements' and d.type <> 'independent_expenditure';

with moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 254: legacy fec_pac_disbursements row (one page of Schedule B, recipient matched by name) on a PAC whose own complete Schedule B for the cycle is stored'
  from donations d join legacy254 x on x.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

delete from entity_profile_stats_cache c using (select distinct donor_id from legacy254) t where c.entity_id = t.donor_id;
drop table if exists legacy254;
