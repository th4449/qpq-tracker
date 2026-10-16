-- 252_fec_committee_id_shared_by_two_rows.sql
--
-- Committee merges, second pass (2026-10-16). After 251, 135 FEC committee ids
-- were still held in external_ids.fec_committee_id by two rows each, mostly a
-- pac row and an organization row created by different loaders (the
-- promotions in 216 and 251 checked only for a pac holder). Found when the
-- Schedule E reconcile met House Majority PAC as two rows splitting its 1,293
-- report lines.
--
-- STATUS: APPLIED 2026-10-16 on the user's go-ahead ("fix the committee
-- merges"), through the Supabase connector in batches (ledger row inserted by
-- hand).
--
-- Plan: in each pair the canonical row is the pac row, else the one with more
-- donation rows. Four organization rows were not the committee but a vendor
-- that had been given the paying committee's id (Switchboard Public Benefit
-- with C00680934, Hotel St Clair with C00494856, Columbia Calling with
-- C00576041, Twenty-First Century with C00637371). They were not merged; the
-- id was moved off them into metadata.fec_committee_id_removed. 131 merges
-- ran with merge_entity_into after archiving same-transaction copies (17
-- rows, $537,510.36) to donations_superseded, as in 251.
--
-- Verified against a baseline of the merge families: incoming 46,750 rows /
-- $714,510,178.44 before and after; outgoing 6,523 / $323,828,778.22 before,
-- 6,506 / $323,291,267.86 after, exactly the 17 archived copies. No FEC
-- committee id is now held by more than one row.

create table twin2_plan as
with m as (
  select e.id, e.type, e.name, e.external_ids->>'fec_committee_id' cid,
         (select count(*) from donations d where d.donor_id = e.id or d.recipient_id = e.id) nrows
  from entities e
  where e.external_ids->>'fec_committee_id' in (
    select external_ids->>'fec_committee_id' from entities
    where external_ids->>'fec_committee_id' is not null group by 1 having count(*) > 1)
), r as (
  select m.*, row_number() over (partition by cid order by (type = 'pac') desc, nrows desc, id) rk from m
)
select d.id dup_id, c.id canon_id, d.cid, d.name dup_name, c.name canon_name, d.type dup_type,
       extensions.similarity(lower(d.name), lower(c.name)) sim, false done
from r d join r c on c.cid = d.cid and c.rk = 1 where d.rk > 1;

-- Vendors, not the committee.
delete from twin2_plan where cid in ('C00680934', 'C00637371', 'C00494856', 'C00576041')
  and dup_type = 'organization' and sim < 0.1;
update entities set external_ids = external_ids - 'fec_committee_id',
  metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_committee_id_removed_in', '252',
    'fec_committee_id_removed', external_ids->>'fec_committee_id',
    'fec_committee_id_removed_reason', 'vendor row carried the paying committee''s FEC id')
where type = 'organization'
  and name in ('HOTEL ST CLAIR', 'COLUMBIA CALLING', 'TWENTY-FIRST CENTURY', 'SWITCHBOARD PUBLIC BENEFIT')
  and external_ids->>'fec_committee_id' in ('C00494856', 'C00576041', 'C00637371', 'C00680934');

-- Then, until every plan row is done: the archive_twin_collisions function from
-- 251 (reason text 'migration 252: ...') and
--   perform merge_entity_into(dup_id, canon_id, 'migration 252: same FEC committee id held by two rows (' || cid || ')');
-- in batches of 35-50, exactly as in 251's block 2.

drop table if exists twin2_plan;
