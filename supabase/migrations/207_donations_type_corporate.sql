-- 207_donations_type_corporate.sql
--
-- Applied live on 2026-10-14 under the ledger name 158_donations_type_corporate;
-- renumbered from 158 on 2026-10-14 because 158 was also the number of
-- 158_fec_committee_id_dedup.sql (September 2026, origin/main). The live ledger
-- keeps the old name; nothing here needs re-applying. Full map:
-- docs/reports/data-center-study/migration-ledger.md.
--
-- Virginia is one of five states that lets corporations give unlimited
-- sums straight to candidates, and VPAP reports that giving as the
-- corporation's own (not a PAC's). scripts/ingest/vpap-contributions.js
-- (DC-4) writes those rows to donations. Until now donations.type could
-- only say 'individual', 'pac', 'party', 'independent_expenditure' or
-- 'electioneering_communication'; labelling a $200,000 Dominion Energy
-- corporate check as 'pac' would misstate what it is on every page that
-- buckets by type (bill pages, industry totals). Add 'corporate' for
-- direct corporate treasury giving. src/types/database.ts DonationType
-- is widened in the same commit. First numbered 158 because the live
-- supabase_migrations ledger already carried 152-156 from the
-- 2026-09-23 PAC merge work, applied from another checkout; that number
-- turned out to be taken on disk as well (see the note above).

begin;

alter table donations
  drop constraint if exists donations_type_check;

alter table donations
  add constraint donations_type_check
  check (type in (
    'individual',
    'pac',
    'party',
    'independent_expenditure',
    'electioneering_communication',
    'corporate'
  ));

commit;
