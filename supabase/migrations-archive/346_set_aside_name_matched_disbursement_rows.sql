-- 346: set aside the legacy fec_pac_disbursements rows whose recipient is not
-- a committee, a candidate or a member of Congress. Applied 2026-11-24 on the
-- user's go-ahead.
--
-- The legacy loader (scripts/ingest/fec-pac-disbursements.js) read one page of
-- a committee's Schedule B without line ids and matched the recipient by name
-- (migrations 203 and 254 archived its rows where the payer's own Schedule B
-- was stored). 3,218 of its rows remain, on 154 payers with no stored
-- Schedule B for 2024. Among them the tracker read Friends of Bill Posey to an
-- office of the Democratic Republic of Congo ($200,000), Sanford Bishop for
-- Congress to Georgian Oil and Gas Corporation ($109,780) and Scalise for
-- Congress to the Embassy of the Government of Azerbaijan ($5,000), where the
-- committee's Schedule B for that date lists payments to PACs.
--
-- This flags, and does not delete, the 793 rows ($14,702,972, 139 recipients,
-- 141 payers) that still counted toward a recipient with no FEC committee id,
-- candidate id or bioguide id. Some of them may be real payments to vendors
-- or to groups such as the governors' associations; they come back, with line
-- ids and the recipient the filer named, when the payer's Schedule B is
-- loaded by fec-pac-outflows.js (the next step).
--
-- To undo: remove the three keys from rows where quarantine_migration = '346'.

do $mig$
declare
  n int;
begin
  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', 'Legacy fec_pac_disbursements row: recipient matched by name, no FEC line id, and the recipient is not a committee, candidate or member of Congress. Set aside until the payer''s Schedule B is loaded with line ids',
      'quarantine_migration', '346')
  from entities e
  where e.id = d.recipient_id
    and d.metadata->>'source' = 'fec_pac_disbursements'
    and not (e.external_ids ? 'fec_committee_id' or e.external_ids ? 'fec_candidate_id' or e.external_ids ? 'bioguide')
    and qpq_donation_countable(d.metadata, 'received');
  get diagnostics n = row_count;
  if n <> 793 then
    raise exception '346: expected 793 rows, found %', n;
  end if;
end
$mig$;
