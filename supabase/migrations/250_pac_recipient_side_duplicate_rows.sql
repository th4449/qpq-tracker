-- 250_pac_recipient_side_duplicate_rows.sql
--
-- STATUS: APPLIED 2026-10-15 on the user's explicit go-ahead (after the
-- session's permission check first refused the archive step), through the
-- Supabase connector in the blocks below (ledger version 20261015232111, row
-- inserted by hand). Moved exactly 4,338 rows / $46,582,823.98; the profile
-- cache was cleared for 461 PACs. Afterwards, of 188 PACs whose own Schedule B
-- lines reconcile (void report), 110 have stored 2024 giving within 10% of
-- the FEC (38 before). Three were left more than 3% short (C00128231,
-- C00151019, C00428052); a Schedule B re-run did not close the gap, because
-- the loader's cross-filer rule refuses a payer line when a recipient-side
-- copy within 14 days was loaded first (see the study's open items).
--
-- What it does. Migration 203 fixed this pattern for the 13 study payer PACs.
-- This applies the same fix to every other PAC, row by row instead of
-- wholesale: a PAC's giving can be stored twice, once from its own Schedule B
-- (source fec_pac_outflows) and once from the recipient's Schedule A copy
-- (fec_pac_inflows), the legacy disbursement loader (fec_pac_disbursements),
-- the individual-donor loader, or an untagged older pull. The loader's
-- cross-filer rule only catches copies within 14 days, and recipients
-- typically report 15-60 days after the cheque.
--
-- Match rule (dry run 2026-10-15): a non-payer row is a duplicate when the
-- same PAC has a payer-side row in the same cycle to the same recipient family
-- (same entity, or the committee and person that share an FEC candidate id,
-- or the same FEC committee id) for the same amount, dated within 60 days.
-- Pairing is one-to-one, nearest date first, so two same-size cheques (primary
-- and general) never collapse into one. Non-payer rows with no such partner
-- (transfers, joint fundraising, gifts the PAC's own lines do not cover) stay.
--
-- Dry-run result: 4,338 rows, $46,582,824, across 469 PACs (fec_pac_inflows
-- 3,687 / $44,458,174; untagged 307 / $1,121,800; fec_pac_disbursements
-- 195 / $715,850; fec_individual_donors 149 / $287,000). Gap distribution of
-- the recipient-side copies: 88 within 14 days (the loader's window), then a
-- smooth fall from 1,176 at 15-19 days to 91 at 55-59 days, the shape of
-- reporting lag rather than coincidence. Check against the FEC: of 183 PACs
-- whose own Schedule B lines already reconcile (void report, lines within
-- 10%), 38 have stored 2024 giving within 10% of the FEC today and 104 would
-- after this migration; none would fall below 90% of the FEC total; 3 move
-- slightly further off because their own lines are still incomplete (a
-- Schedule B re-run closes that, as it did after 203). No
-- entity_source_links row points at any of the 4,338.
--
-- Reversible: every row is copied to donations_superseded (primary key from
-- migration 249) with the id of the payer-side row that replaces it.

-- Block 1: stage the candidate rows and the payer rows they could duplicate.
drop table if exists dup_payer_donors, dup_np, dup_py, dup_fam, dup_cand, dup_greedy;
create table dup_payer_donors as
  select donor_id, cycle from donations
  where metadata->>'source' = 'fec_pac_outflows' and type <> 'independent_expenditure' group by 1, 2;
create table dup_np as
  select d.id, d.donor_id, d.cycle, d.recipient_id, d.amount, d.date, coalesce(d.metadata->>'source', 'none') src
  from donations d join dup_payer_donors p on p.donor_id = d.donor_id and p.cycle = d.cycle
  where d.type <> 'independent_expenditure' and coalesce(d.metadata->>'source', '') <> 'fec_pac_outflows';
create table dup_py as
  select d.id, d.donor_id, d.cycle, d.recipient_id, d.amount, d.date
  from donations d join (select distinct donor_id, cycle from dup_np) p on p.donor_id = d.donor_id and p.cycle = d.cycle
  where d.type <> 'independent_expenditure' and d.metadata->>'source' = 'fec_pac_outflows';

-- Block 2: recipient family key (candidate id, else committee id, else entity).
create table dup_fam as
select e.id, coalesce(
  'C:' || nullif(e.external_ids->>'fec_candidate_id', ''),
  case when jsonb_typeof(e.external_ids->'fec_candidate_ids') = 'array'
        and jsonb_array_length(e.external_ids->'fec_candidate_ids') = 1
       then 'C:' || (e.external_ids->'fec_candidate_ids'->>0) end,
  'M:' || nullif(e.external_ids->>'fec_committee_id', ''),
  'E:' || e.id::text) fam
from entities e where e.id in (select recipient_id from dup_np union select recipient_id from dup_py);
create index on dup_fam(id);
alter table dup_np add column fam text;
alter table dup_py add column fam text;
update dup_np n set fam = f.fam from dup_fam f where f.id = n.recipient_id;
update dup_py p set fam = f.fam from dup_fam f where f.id = p.recipient_id;
create index on dup_py(donor_id, fam, amount);

-- Block 3: one-to-one nearest-date pairing within 60 days.
create table dup_cand as
select n.id np_id, p.id py_id, n.src, n.amount, abs(n.date - p.date) gap
from dup_np n join dup_py p
  on p.donor_id = n.donor_id and p.cycle = n.cycle and p.fam = n.fam and p.amount = n.amount
where abs(n.date - p.date) <= 60;
create table dup_greedy (np_id uuid primary key, py_id uuid unique, src text, amount numeric, gap int);
do $$
declare r record;
begin
  for r in select * from dup_cand order by gap, np_id, py_id loop
    insert into dup_greedy values (r.np_id, r.py_id, r.src, r.amount, r.gap) on conflict do nothing;
  end loop;
end $$;

-- Block 4: archive and delete (the step that waits for approval).
with moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 250: recipient-side or legacy copy of a PAC''s own filed Schedule B line (kept row '
         || g.py_id || ', same PAC, recipient family and amount, ' || g.gap || ' days apart; source '
         || coalesce(d.metadata->>'source', 'none') || ')'
  from donations d join dup_greedy g on g.np_id = d.id
  on conflict (id) do nothing
  returning id
)
delete from donations d using moved m where d.id = m.id;

-- Block 5: clear the profile cache for the touched PACs and the scratch tables.
delete from entity_profile_stats_cache c using (select distinct d.donor_id from dup_np d join dup_greedy g on g.np_id = d.id) t where c.entity_id = t.donor_id;
drop table if exists dup_payer_donors, dup_np, dup_py, dup_fam, dup_cand, dup_greedy;
