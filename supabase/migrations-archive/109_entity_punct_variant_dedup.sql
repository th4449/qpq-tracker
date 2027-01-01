-- 109_entity_punct_variant_dedup.sql
--
-- Merge entity rows that are punctuation/whitespace variants of the same
-- name within the same type ("MERCK & CO INC" / "MERCK & CO., INC." /
-- "MERCK & CO, INC."). Migration 056's normalization strips trailing
-- corporate suffixes but does not collapse interior whitespace or all
-- punctuation, so this class survived every deploy: 5,691 groups /
-- 5,850 excess rows as of 2026-07-18. One such pair (two "AMERICAN
-- CANCER SOCIETY CANCER ACTION NETWORK" rows linked to each other by
-- employed_by) caused the money-trail infinite recursion fixed in
-- b06fb84, and the rest fragment donations/relationships across
-- duplicate profiles (e.g. NABPAC split 5,169 donations over two rows;
-- Rep. Morgan Griffith's profile split votes over two rows).
--
-- Normalization here: uppercase, every non-alphanumeric run -> single
-- space, trim. Deliberately does NOT strip suffixes ("X INC" never
-- merges with "X GROUP"); 056 continues to own the suffix class.
--
-- Safety guards (lessons from 053/056 + this pass's own audit):
--   * person clusters that differ on metadata.state are excluded
--     (51 groups) — same-name-different-state people are distinct;
--   * clusters with more than one distinct fec_committee_id,
--     littlesis_id, or lei are excluded (2 groups: ABC Inc's separate
--     C3/C9 committee registrations, and the two distinct Bob Casey
--     for Senate committees C00431056/C00661405);
--   * person clusters mixing comma and comma-less name forms are
--     excluded (363 groups): "JOYCE, THOMAS" is Thomas Joyce but
--     "Joyce Thomas" may be a different person whose FIRST name is
--     Joyce — the normalized string cannot tell them apart;
--   * org-vs-its-PAC pairs are naturally out of scope (different type).
--
-- Survivor rule (as in 056): most donation+relationship edges, then
-- has external_ids, then lowest id. Canonical absorbs the dupes'
-- external_ids keys (its own values win).
--
-- Idempotent: re-running finds no clusters and no-ops. DML only.

create temporary table _punct_merge_pairs as
with normalized as (
  select e.id, e.name, e.type, e.external_ids, e.metadata,
    trim(regexp_replace(upper(regexp_replace(e.name, '[^a-zA-Z0-9]+', ' ', 'g')), '\s+', ' ', 'g')) as nname
  from entities e
),
clusters as (
  select type, nname from normalized
  where nname != '' and length(nname) >= 3
  group by type, nname
  having count(*) > 1
),
members as (
  select n.*
  from normalized n
  where exists (select 1 from clusters c where c.type = n.type and c.nname = n.nname)
),
-- Exclude clusters whose members carry conflicting hard identifiers or
-- (for persons) different states.
unsafe as (
  select type, nname from members
  group by type, nname
  having count(distinct external_ids->>'fec_committee_id')
           filter (where external_ids->>'fec_committee_id' is not null) > 1
      or count(distinct external_ids->>'littlesis_id')
           filter (where external_ids->>'littlesis_id' is not null) > 1
      or count(distinct external_ids->>'lei')
           filter (where external_ids->>'lei' is not null) > 1
      or (min(type) = 'person'
          and count(distinct coalesce(metadata->>'state', '')) > 1)
      or (min(type) = 'person'
          and count(distinct (position(',' in name) > 0)) > 1)
),
safe_members as (
  select m.*,
    (select count(*) from donations where donor_id = m.id) +
      (select count(*) from donations where recipient_id = m.id) +
      (select count(*) from relationships where source_entity_id = m.id) +
      (select count(*) from relationships where target_entity_id = m.id) as edges,
    case when m.external_ids != '{}'::jsonb then 1 else 0 end as has_ext_ids
  from members m
  where not exists (select 1 from unsafe u where u.type = m.type and u.nname = m.nname)
),
ranked as (
  select id, type, nname, edges, has_ext_ids,
    row_number() over (
      partition by type, nname
      order by edges desc, has_ext_ids desc, id
    ) as rk
  from safe_members
)
select r2.id as dupe_id, r1.id as canonical_id
from ranked r1
join ranked r2 on r1.type = r2.type and r1.nname = r2.nname
where r1.rk = 1 and r2.rk > 1;

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _punct_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- ── Pre-delete rows that would become exact duplicates of rows the
-- canonical already has (same pattern as 056). ──────────────────────
delete from donations d_dupe using donations d_can, _punct_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _punct_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _punct_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _punct_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

-- Relationships BETWEEN a dupe and its canonical would become self-loops
-- after repointing (the ACS CAN employed_by edge). Delete them outright.
delete from relationships r using _punct_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- ── Collision-safe repoints for unique-constrained tables (056 missed
-- these; votes in particular can collide when a split legislator
-- profile has the same roll call on both rows). ─────────────────────
delete from votes v using votes v_can, _punct_merge_pairs mp
where v.member_entity_id = mp.dupe_id and v_can.member_entity_id = mp.canonical_id
  and v.outcome_id = v_can.outcome_id
  and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
update votes set member_entity_id = mp.canonical_id
from _punct_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from election_results er using election_results er_can, _punct_merge_pairs mp
where er.candidate_entity_id = mp.dupe_id and er_can.candidate_entity_id = mp.canonical_id
  and er.election_year = er_can.election_year and er.election_type = er_can.election_type
  and er.office = er_can.office and er.state = er_can.state;
update election_results set candidate_entity_id = mp.canonical_id
from _punct_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;

delete from news_watchlist nw using news_watchlist nw_can, _punct_merge_pairs mp
where nw.entity_id = mp.dupe_id and nw_can.entity_id = mp.canonical_id;
update news_watchlist set entity_id = mp.canonical_id
from _punct_merge_pairs mp where news_watchlist.entity_id = mp.dupe_id;

delete from stock_holdings sh using stock_holdings sh_can, _punct_merge_pairs mp
where sh.member_entity_id = mp.dupe_id and sh_can.member_entity_id = mp.canonical_id
  and sh.company_entity_id = sh_can.company_entity_id;
update stock_holdings set member_entity_id = mp.canonical_id
from _punct_merge_pairs mp where stock_holdings.member_entity_id = mp.dupe_id;
delete from stock_holdings sh using stock_holdings sh_can, _punct_merge_pairs mp
where sh.company_entity_id = mp.dupe_id and sh_can.company_entity_id = mp.canonical_id
  and sh.member_entity_id = sh_can.member_entity_id;
update stock_holdings set company_entity_id = mp.canonical_id
from _punct_merge_pairs mp where stock_holdings.company_entity_id = mp.dupe_id;

delete from policy_positions pp using policy_positions pp_can, _punct_merge_pairs mp
where pp.entity_id = mp.dupe_id and pp_can.entity_id = mp.canonical_id
  and pp.policy_event_id = pp_can.policy_event_id
  and coalesce(pp.evidence_url, '') = coalesce(pp_can.evidence_url, '');
update policy_positions set entity_id = mp.canonical_id
from _punct_merge_pairs mp where policy_positions.entity_id = mp.dupe_id;

delete from crypto_asset_links cal using crypto_asset_links cal_can, _punct_merge_pairs mp
where cal.entity_id = mp.dupe_id and cal_can.entity_id = mp.canonical_id
  and cal.asset_symbol = cal_can.asset_symbol;
update crypto_asset_links set entity_id = mp.canonical_id
from _punct_merge_pairs mp where crypto_asset_links.entity_id = mp.dupe_id;

delete from littlesis_crosswalk_overrides lco using littlesis_crosswalk_overrides lco_can, _punct_merge_pairs mp
where lco.entity_id = mp.dupe_id and lco_can.entity_id = mp.canonical_id
  and lco.littlesis_id = lco_can.littlesis_id;
update littlesis_crosswalk_overrides set entity_id = mp.canonical_id
from _punct_merge_pairs mp where littlesis_crosswalk_overrides.entity_id = mp.dupe_id;

-- ── Plain repoints (no unique constraints on the entity column). ────
update donations set donor_id = mp.canonical_id from _punct_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _punct_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _punct_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _punct_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _punct_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _punct_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _punct_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _punct_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _punct_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _punct_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _punct_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _punct_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _punct_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update pac_attribution set origin_entity_id = mp.canonical_id from _punct_merge_pairs mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id from _punct_merge_pairs mp where pac_attribution.terminal_entity_id = mp.dupe_id;
-- (pac_attribution_summary is a GROUP BY view over pac_attribution; it
-- follows the base-table repoint automatically.)
update insider_trades set company_entity_id = mp.canonical_id from _punct_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _punct_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _punct_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _punct_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update company_context_scores set company_entity_id = mp.canonical_id from _punct_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _punct_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
-- (donation_traceability and littlesis_entity_map are views over tables
-- repointed above.)
update lobbyview_manual_links set entity_id = mp.canonical_id from _punct_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _punct_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

-- leaderboard_cache is a rebuildable cache: drop rows pointing at dupes
-- rather than repointing (repointing could produce duplicate ranks).
delete from leaderboard_cache using _punct_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- ── uuid[] columns: swap dupe for canonical, dedupe the array. ──────
update news_articles na
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _punct_merge_pairs mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _punct_merge_pairs mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts idr
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _punct_merge_pairs mp where idr.entity_ids @> array[mp.dupe_id];
update crypto_policy_events cpe
set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _punct_merge_pairs mp where cpe.related_entity_ids @> array[mp.dupe_id];

-- ── Post-repoint hygiene on relationships. ──────────────────────────
-- A dupe↔dupe edge inside one cluster becomes a self-loop once both
-- ends repoint to the canonical. Scoped to merged entities: production
-- carries ~336 pre-existing self-loop rows that are out of scope here.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _punct_merge_pairs);
-- Repointing can leave byte-identical edge pairs; keep the lowest id.
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _punct_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

-- Finally remove the duplicate entity rows.
delete from entities where id in (select dupe_id from _punct_merge_pairs);
drop table _punct_merge_pairs;
