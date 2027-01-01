-- 053_p7t12b_legislator_name_dedup.sql
--
-- Merge FEC-rep format legislator duplicates (LASTNAME, FIRSTNAME REP.)
-- into their bioguide-keyed canonical entities. Update the canonical
-- name from short forms ("Ryan", "Peltola", "Caraveo", "Kim (NJ)")
-- to proper "Firstname Lastname" form parsed from the FEC alias.
--
-- KNOWN ISSUE: this migration matched on last name only, which caused
-- cross-state collisions (Goldman TX got Daniel Goldman's first name
-- from NY; Kim NJ got Young Kim's from CA). Migration 054 corrects
-- the specific known cases. Future ingests should match by name+state.

create temporary table _legislator_merge_pairs as
with fec_rep as (
  select id as fec_id, name as fec_name,
    upper(split_part(name, ',', 1)) as last_upper,
    initcap(split_part(trim(regexp_replace(split_part(name, ',', 2), '\s+(REP|SEN)\.?$', '')), ' ', 1))
      || ' ' || initcap(replace(split_part(name, ',', 1), '  ', ' ')) as proposed_full_name
  from entities
  where type='person' and external_ids->>'bioguide' is null
    and name ~ '^[A-Z]+(?:[A-Z\- ]+)?,\s+[A-Z][A-Z\. ]*\s+(REP|SEN)\.?$'
),
bio as (
  select id as bio_id, name as bio_name,
    upper(regexp_replace(name, '\s*\(.+\)$', '')) as upper_strip_state
  from entities e where type='person' and external_ids->>'bioguide' is not null
)
select bio.bio_id as canonical_id, fec.fec_id as dupe_id,
       fec.fec_name as dupe_name, fec.proposed_full_name as proposed_name
from bio
join fec_rep fec
  on upper(split_part(bio.upper_strip_state, ' ', -1)) = fec.last_upper
  or bio.upper_strip_state = fec.last_upper;

update entities e
set name = mp.proposed_name,
    metadata = e.metadata || jsonb_build_object(
      'name_normalized_in', '053', 'previous_short_name', e.name,
      'fec_alias', mp.dupe_name
    )
from _legislator_merge_pairs mp
where e.id = mp.canonical_id
  and (e.name !~ ' ' or e.name ~ '\(.{2,3}\)$' or e.name = upper(e.name));

-- Remove duplicates that would violate the donations unique constraint
delete from donations d_dupe using donations d_can, _legislator_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _legislator_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _legislator_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _legislator_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

update donations set donor_id = mp.canonical_id from _legislator_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _legislator_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _legislator_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _legislator_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _legislator_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _legislator_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _legislator_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update election_results set candidate_entity_id = mp.canonical_id from _legislator_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _legislator_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _legislator_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _legislator_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _legislator_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _legislator_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _legislator_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update votes set member_entity_id = mp.canonical_id from _legislator_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from entities where id in (select dupe_id from _legislator_merge_pairs);
drop table _legislator_merge_pairs;
