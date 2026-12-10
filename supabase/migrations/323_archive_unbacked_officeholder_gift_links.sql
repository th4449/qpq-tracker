-- 323_archive_unbacked_officeholder_gift_links.sql
--
-- Applied 2026-11-16 through the connector in the blocks below (ledger row
-- inserted by hand).
--
-- The Relationships table on an entity page printed "Received donation from
-- Katie Porter: Donated $77,748 to TRUMP 47 COMMITTEE, INC.", and the same
-- for Adam Schiff, Ro Khanna, Dean Phillips and 45 other sitting or former
-- members on that one page. None of them gave. An early loader matched FEC
-- contributor names to officeholder records by name alone and wrote a
-- donated_to relationship with the dollar figure frozen in its description.
--
-- Migration 144 dealt with the donation rows: 79,139 of them are flagged
-- unverified_name_match and left out of every total. The relationship rows
-- were not touched, so the claim stayed on the page with no money behind it.
--
-- Rule: a donated_to relationship whose source is a person record carrying a
-- party (an officeholder or candidate) is archived when no donation row
-- between the two is verified, that is, every row is flagged
-- unverified_name_match or quarantined, or there is no row at all.
-- 19,637 rows matched, from 212 records to 3,421 recipients. All carry
-- evidence_type donation_record and none is cited by entity_source_links.
--
-- Kept: 135 rows where the recipient's name carries the member's own surname
-- (David Trone to David Trone for Maryland). A candidate funding their own
-- committee is plausible and needs a row-by-row FEC check, the open item from
-- migration 144. Kept as well: any link with one verified donation row
-- (Kelly Loeffler's $924,600 to Trump 47).
--
-- 19,502 rows moved to relationships_archive_323. To undo, insert them back
-- from that table (drop archived_at and archived_reason).

-- Block 1: stage.
drop table if exists relationships_archive_323;
create table relationships_archive_323 as
select r.*, now() as archived_at,
       'migration 323: donated_to link from an officeholder record with no verified donation row behind it (name-matched contributor)'::text as archived_reason
from relationships r
join entities s on s.id = r.source_entity_id
where r.relationship_type = 'donated_to'
  and r.target_entity_id is not null
  and s.type = 'person' and s.metadata->>'party' is not null
  and not exists (
    select 1 from donations d
    where d.donor_id = r.source_entity_id and d.recipient_id = r.target_entity_id
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true');
alter table relationships_archive_323 add primary key (id);
alter table relationships_archive_323 enable row level security;
revoke all on relationships_archive_323 from anon, authenticated;

-- Block 2: keep links to a committee that carries the member's own surname.
delete from relationships_archive_323 a
using entities s, entities t
where s.id = a.source_entity_id and t.id = a.target_entity_id
  and length(lower(regexp_replace(split_part(regexp_replace(s.name, '\s+(jr\.?|sr\.?|ii|iii|iv)$', '', 'i'), ',', 1), '^.*\s', ''))) >= 4
  and position(lower(regexp_replace(split_part(regexp_replace(s.name, '\s+(jr\.?|sr\.?|ii|iii|iv)$', '', 'i'), ',', 1), '^.*\s', '')) in lower(t.name)) > 0;

-- Block 3: remove the archived rows from the live table.
delete from relationships r using relationships_archive_323 a where a.id = r.id;
