-- 137_womencount_merge.sql
--
-- The last committee-keyed person-named row, resolved. Closes the >$1M class
-- entirely and reduces the remainder to a review worksheet.
--
-- SCHAUBLE, KAREN (01141ad9, typed pac) carried
-- internal_key = 'fec_committee:C00450098'. FEC resolves C00450098 to
-- WOMENCOUNT PAC (Hybrid PAC, CA). The row's activity confirms it is the
-- committee, not the person: $31,000 received from an individual contributor
-- (money TO the PAC, source fec_individual_donors) and $6,800 given to Caraveo
-- and to Rashida Tlaib for Congress (PAC disbursements, source
-- fec_pac_inflows). The same provenance-key-as-identity defect as MITZNER
-- (migration 128) and CASANOVA (migration 135), at three orders of magnitude
-- less money.
--
-- Unlike those cases a clean canonical existed: WOMENCOUNT PAC (8dce3ee1),
-- already carrying fec_committee_id C00450098 with $192,000 received. Merged
-- dupe into canonical; survivor reads $6,800 given / $223,000 received.
-- Applied to production 2026-07-29.
--
-- WHAT THIS CLOSES. After 123-137, a full sweep finds zero person-named
-- pac/organization rows above $1M that are not either quarantined (127-129,
-- pending the conduit re-ingest) or correctly named (NEWLIN, DAN, a
-- registered individual IE filer). The sub-$1M remainder is 93 rows totalling
-- roughly $0.7M given, exported with evidence columns to
-- docs/reports/QPQ-PersonNamed-SmallRows-Review.csv — 23 are corporate-suffix
-- names the LAST-COMMA regex catches by accident and are correctly typed
-- already; 70 carry name-only evidence and are left for review rather than
-- guessed at, per the standing rule.
--
-- Idempotent: every statement keys on the dupe id, which a first run deletes.

delete from donations a using donations b
where a.recipient_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b'
  and b.recipient_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  and a.donor_id = b.donor_id and a.amount = b.amount and a.date = b.date;
delete from donations a using donations b
where a.donor_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b'
  and b.donor_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
update donations set recipient_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  where recipient_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';
update donations set donor_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  where donor_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';
update relationships set source_entity_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  where source_entity_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';
update relationships set target_entity_id = '8dce3ee1-5d64-41ac-8205-db01abb16941'
  where target_entity_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';
delete from leaderboard_cache where entity_id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';
delete from entities where id = '01141ad9-303b-43ad-9c2a-0f36d624fd7b';

select refresh_homepage_stats_cache();
