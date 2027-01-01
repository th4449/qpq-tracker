-- 203_payer_pac_2024_superseded_rows.sql
--
-- Data center study follow-up (2026-10-15). The 13 study payer PACs that
-- filed in 2024 (Microsoft, Google, Amazon, Meta, Oracle, Dominion, AEP, Duke,
-- Entergy, Southern, Vistra, Constellation CEPAC, NextEra) now carry their
-- complete 2024 Schedule B as payer-side rows (source fec_pac_outflows, one row
-- per FEC sub_id, voided cheques cancelled against their originals). Their
-- Schedule B lines land within 0.0-3.9% of the FEC's 2024 total of
-- contributions to candidates, parties and other committees.
--
-- Their other 2024 giving rows describe the same cheques a second time and
-- were never reconciled against the payer side:
--   * fec_pac_inflows: the recipient committee's Schedule A copy, attached to
--     a different entity for the same committee (a committee twin, the
--     candidate's person row) or booked more than 14 days after the cheque, so
--     the cross-filer rule in insertDonationDeduped could not see it;
--   * fec_pac_disbursements: the legacy loader (one page of Schedule B, no
--     sub_ids, recipients resolved by name), 33 of whose rows for Amazon,
--     Google and Meta sit on FARA foreign-principal entities;
--   * fec_individual_donors and untagged rows from older pulls.
-- With both copies, "all giving" for these PACs ran 6-130% over the FEC total
-- (Amazon +34.7%, Meta +130%, NextEra +31.6%).
--
-- This moves those rows into donations_superseded (reversible: re-insert by
-- id) and deletes them from donations. The payer-side re-ingest is then re-run
-- so lines the cross-filer rule had refused (because a recipient-side copy
-- existed) are stored as payer rows. Scope is deliberately these 13 donors and
-- the 2024 cycle; the same pattern across all PACs is a separate pass.
--
-- STATUS: APPLIED 2026-10-15 on the user's go-ahead, through the Supabase
-- connector in three blocks (ledger version 20261015211037, row inserted by
-- hand). Checked first: every row in scope came from an FEC source or was an
-- untagged FEC gift to a member (no state rows), and no entity_source_links
-- row pointed at them, so the cascade on that foreign key deleted nothing.
-- Moved 1,240 rows / $4,412,300 (fec_pac_inflows 963 / $3,465,800;
-- fec_pac_disbursements 131 / $634,800; fec_individual_donors 111 / $215,200;
-- untagged 35 / $96,500). Row-level security is enabled on the archive table
-- with no policies, so only the service role reads it. The payer-side
-- re-ingest below was then re-run.
--
-- After applying, re-run
--   node scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --only \
--     --committees C00227546,C00428623,C00360354,C00502906,C00323048,C00108209,C00096842,C00083535,C00363879,C00144774,C00226548,C00793711,C00064774
-- so the lines the cross-filer rule had refused are stored payer-side.

create table if not exists donations_superseded (
  like donations including defaults,
  superseded_at     timestamptz not null default now(),
  superseded_reason text not null
);
comment on table donations_superseded is
  'Donation rows removed because another row records the same money from a better source. Reversible: insert back into donations by id.';
alter table donations_superseded enable row level security;

with p as (
  select id from entities
  where type = 'pac'
    and external_ids->>'fec_committee_id' in ('C00227546','C00428623','C00360354','C00502906','C00323048',
                                              'C00108209','C00096842','C00083535','C00363879','C00144774',
                                              'C00226548','C00793711','C00064774')
), moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 203: 2024 giving by a study payer PAC duplicated by its complete payer-side Schedule B (source ' || coalesce(d.metadata->>'source', 'none') || ')'
  from donations d join p on p.id = d.donor_id
  where d.cycle = 2024
    and d.type <> 'independent_expenditure'
    and coalesce(d.metadata->>'source', '') <> 'fec_pac_outflows'
    and not exists (select 1 from donations_superseded s where s.id = d.id)
  returning id
)
delete from donations d using moved m where d.id = m.id;

delete from entity_profile_stats_cache c
using entities e
where c.entity_id = e.id
  and e.external_ids->>'fec_committee_id' in ('C00227546','C00428623','C00360354','C00502906','C00323048',
                                              'C00108209','C00096842','C00083535','C00363879','C00144774',
                                              'C00226548','C00793711','C00064774');
