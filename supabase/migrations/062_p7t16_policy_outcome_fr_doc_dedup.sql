-- 062_p7t16_policy_outcome_fr_doc_dedup.sql
--
-- Dedup policy_outcomes that share a Federal Register document number.
-- Audit found 3,668 size-2 clusters of policy_outcomes whose
-- metadata.fr_document_number (or metadata.document_id) match. Each
-- cluster is two rows. Both rows usually carry edges in
-- `relationships`, `votes`, and `entity_source_links`, so the
-- migration unions the edges into the canonical row, deduplicates
-- exact-match edges, and deletes the dupe.
--
-- Canonical selection: the smaller UUID (stable, deterministic). Edge
-- counts on the two rows are usually identical because the lobbying
-- cross-link migration stamped the same edges twice, so we cannot use
-- "more edges" as a meaningful tiebreaker.
--
-- Scope note: the 631 FAA/USCG/NMFS recurring-rulemaking clusters
-- discovered in the same audit are NOT touched. Those rows share
-- generic titles like "Airworthiness Directives; Airbus SAS
-- Airplanes" but are distinct rulemakings with different docket
-- numbers, dates, and Federal Register doc IDs.

create temporary table _p7t16_merge_pairs as
with norm as (
  select id, coalesce(metadata->>'fr_document_number', metadata->>'document_id') as fr_doc
  from policy_outcomes
),
ranked as (
  select id, fr_doc,
    row_number() over (partition by fr_doc order by id) as rk
  from norm where fr_doc is not null
)
select r2.id as dupe_id, r1.id as canonical_id, r1.fr_doc
from ranked r1 join ranked r2 on r1.fr_doc = r2.fr_doc
where r1.rk = 1 and r2.rk > 1;

-- ===========================================================================
-- Deduplicate exact-match relationship rows pointing at the two outcomes.
-- A "duplicate" relationship is one where (source_entity_id,
-- relationship_type) matches between the canonical and dupe outcome
-- legs. Delete the dupe-leg row to avoid double-stamping after the
-- repoint.
-- ===========================================================================
delete from relationships r_dupe
using relationships r_can, _p7t16_merge_pairs mp
where r_dupe.target_outcome_id = mp.dupe_id
  and r_can.target_outcome_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id
  and r_dupe.relationship_type = r_can.relationship_type;

-- Same exact-match dedup for votes
delete from votes v_dupe
using votes v_can, _p7t16_merge_pairs mp
where v_dupe.outcome_id = mp.dupe_id
  and v_can.outcome_id = mp.canonical_id
  and v_dupe.member_entity_id = v_can.member_entity_id;

-- And for entity_source_links
delete from entity_source_links e_dupe
using entity_source_links e_can, _p7t16_merge_pairs mp
where e_dupe.outcome_id = mp.dupe_id
  and e_can.outcome_id = mp.canonical_id
  and e_dupe.entity_id = e_can.entity_id;

-- ===========================================================================
-- Repoint surviving edges from dupe outcome to canonical outcome.
-- ===========================================================================
update relationships
set target_outcome_id = mp.canonical_id
from _p7t16_merge_pairs mp
where relationships.target_outcome_id = mp.dupe_id;

update votes
set outcome_id = mp.canonical_id
from _p7t16_merge_pairs mp
where votes.outcome_id = mp.dupe_id;

update entity_source_links
set outcome_id = mp.canonical_id
from _p7t16_merge_pairs mp
where entity_source_links.outcome_id = mp.dupe_id;

-- ===========================================================================
-- Delete dupe policy_outcome rows.
-- ===========================================================================
delete from policy_outcomes where id in (select dupe_id from _p7t16_merge_pairs);

drop table _p7t16_merge_pairs;
