-- 124_orgshaped_person_committee_merges.sql
--
-- STAGE 3 of the org-shaped-person cleanup. Companion to 123.
--
-- Merges person-typed rows that duplicate an existing committee/organisation
-- row into that row. Two admissible bases, both requiring a twin that already
-- exists as a non-person entity:
--
--   cmte_id  (8)   The person row's external_ids->>'fec_committee_id' matches a
--                  pac row's external_ids->>'internal_key' = 'fec_committee:<id>'.
--                  Decisive identifier, same rule that made the 109/112 dedups safe.
--   name_pac (218) Exact case-insensitive name equality with a pac row.
--   name_org (12)  Exact case-insensitive name equality with an organization row,
--                  only where no pac twin exists.
--
-- 238 pairs on first run. Verified 1:1 against production 2026-07-27: 238
-- distinct dupes, 238 distinct canonicals, no dupe resolving to two canonicals,
-- and no canonical that is itself a dupe (so there are no merge chains and the
-- repoint order cannot matter).
--
-- WHY THE cmte_id BASIS IS NARROWER THAN IT LOOKS. internal_key
-- 'fec_committee:<id>' is not universally an identity claim. For C00797670
-- (AIPAC) the ingest stamped that key onto 26 rows, 24 of which are individual
-- human contributors to the committee (David Zalik, Tony Davis, ...), i.e. it
-- records provenance — "sourced from this committee's filing" — not identity.
-- Treating it as identity there would fold two dozen people into the PAC. The
-- basis therefore requires the key to be held by exactly one row, and
-- C00797670 is excluded outright below; that cluster is a three-row committee
-- tangle plus a mis-keyed contributor set and is left for review, not guessed at.
--
-- DELIBERATELY NOT MERGED — the money is mostly not here. The three largest
-- org-shaped person rows carry no committee id and no twin at all:
--   NATIONAL EDUCATION, ASSOCIATION    $20.0M
--   ASSOCIATION, NATIONAL EDUCATION    $12.2M
--   ASSOCIATION OF REALTORS, NATIONAL  $10.2M
-- Each is a comma-rotated FEC "LAST, FIRST" parse of a union or trade body, and
-- each has several plausible destinations that are DIFFERENT legal entities —
-- for NEA: the union (organization, $12.1M), NEA FUND FOR CHILDREN AND PUBLIC
-- EDUCATION (pac, $4.5M) and NEA ADVOCACY FUND (pac, $93.8M). Picking wrong
-- moves eight figures between a union treasury and its separate segregated
-- fund. These are exported for human review instead (stage 4).
--
-- Collision handling is keyed on the DESTINATION entity throughout, per the
-- corrected form in 116 — collapsing one row per (destination, key) rather than
-- pre-deleting only against the canonical's existing rows. With a 1:1 pair set
-- the simpler form would also work, but the destination-keyed form stays correct
-- if the pair set ever becomes many-to-one.
--
-- Idempotent: after the first run the dupe rows are gone, so the pair set is
-- empty and every statement is a no-op. Migrations here re-run in full on every
-- deploy, so the hard cap below is a backstop: if a future ingest ever pushed
-- this set past a sane size, the migration aborts rather than mass-merging
-- silently.

create temporary table _orgshaped_cand as
select e.id, e.name, lower(e.name) as lname, e.external_ids
from entities e
where e.type = 'person'
  and e.name ~* '(\m(PAC|COMMITTEE|ASSOCIATION|ASSN|CORPORATION|CORP|INC|LLC|LTD|COMPANY|UNION|FEDERATION|FUND|SOCIETY|INSTITUTE|ALLIANCE|COALITION|COUNCIL|LEAGUE|FOUNDATION|PARTNERS|GROUP|HOLDINGS|ENTERPRISES|SERVICES|SYSTEMS|INDUSTRIES|BROTHERHOOD|LOCAL|LODGE|CHAPTER|NETWORK|PROJECT|ACTION|VICTORY|LEADERSHIP)\M|\mPAC\M)'
  -- AIPAC's committee key is corrupted (see header); handled by review, not here.
  and coalesce(e.external_ids->>'fec_committee_id', '') <> 'C00797670';
create index on _orgshaped_cand (lname);

-- Committee-key holders, precomputed: the correlated form scans entities once
-- per candidate and is far too slow on a 520k-row table.
create temporary table _cmte_keys as
select external_ids->>'internal_key' as ik, id, type
from entities where external_ids->>'internal_key' like 'fec_committee:%';
create index on _cmte_keys (ik);

create temporary table _orgshaped_merge_pairs as
with uniq_keys as (select ik from _cmte_keys group by ik having count(*) = 1),
pairs as (
  select o.id as dupe, h.id as canon, 'cmte_id' as basis
  from _orgshaped_cand o
  join uniq_keys u on u.ik = 'fec_committee:' || (o.external_ids->>'fec_committee_id')
  join _cmte_keys h on h.ik = u.ik and h.type = 'pac'
  where o.external_ids ? 'fec_committee_id'
  union
  select o.id, x.id, 'name_pac'
  from _orgshaped_cand o join entities x on x.type = 'pac' and lower(x.name) = o.lname
  union
  select o.id, x.id, 'name_org'
  from _orgshaped_cand o join entities x on x.type = 'organization' and lower(x.name) = o.lname
  where not exists (select 1 from entities y where y.type = 'pac' and lower(y.name) = o.lname)
)
select distinct on (dupe) dupe as dupe_id, canon as canonical_id, basis
from pairs
order by dupe, case basis when 'cmte_id' then 1 when 'name_pac' then 2 else 3 end;

alter table _orgshaped_merge_pairs add primary key (dupe_id);

do $$
declare n int;
begin
  select count(*) into n from _orgshaped_merge_pairs;
  if n > 400 then
    raise exception 'orgshaped merge pair set = % (expected <= 400); refusing to mass-merge', n;
  end if;
  -- A canonical that is itself a dupe would make the result order-dependent.
  if exists (select 1 from _orgshaped_merge_pairs
             where canonical_id in (select dupe_id from _orgshaped_merge_pairs)) then
    raise exception 'orgshaped merge pair set contains a chain (a canonical that is also a dupe)';
  end if;
end $$;

-- Canonical absorbs external_ids keys it lacks (canonical's own values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _orgshaped_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Donations: drop rows that would duplicate one the canonical already has.
-- This (donor, recipient, amount, date) form also covers donations_txn_id_uniq,
-- whose key is strictly narrower. Verified 2026-07-27: 4 such rows on the donor
-- side (2 of which would also have tripped the txn-id index), 0 on the recipient side.
delete from donations d_dupe using donations d_can, _orgshaped_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _orgshaped_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _orgshaped_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _orgshaped_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

delete from relationships r using _orgshaped_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- ── Unique-constrained tables: collapse one row per (destination, key). ──
-- Production currently has zero rows on the dupe side of every table in this
-- block, but the merge must stay correct if that changes, so the guards stand.

delete from votes v using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.member_entity_id), t.outcome_id, coalesce(t.roll_number, -1)
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from votes t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.member_entity_id) d
where v.ctid = d.row_ctid and d.rn > 1;
update votes set member_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from election_results er using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.candidate_entity_id), t.election_year, t.election_type, t.office, t.state
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from election_results t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.candidate_entity_id) d
where er.ctid = d.row_ctid and d.rn > 1;
update election_results set candidate_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;

delete from news_watchlist nw using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.entity_id)
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from news_watchlist t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.entity_id) d
where nw.ctid = d.row_ctid and d.rn > 1;
update news_watchlist set entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where news_watchlist.entity_id = mp.dupe_id;

delete from stock_holdings sh using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.member_entity_id), t.company_entity_id
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from stock_holdings t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.member_entity_id) d
where sh.ctid = d.row_ctid and d.rn > 1;
update stock_holdings set member_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where stock_holdings.member_entity_id = mp.dupe_id;
delete from stock_holdings sh using (
  select ctid as row_ctid, row_number() over (
    partition by t.member_entity_id, coalesce(mp.canonical_id, t.company_entity_id)
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from stock_holdings t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.company_entity_id) d
where sh.ctid = d.row_ctid and d.rn > 1;
update stock_holdings set company_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where stock_holdings.company_entity_id = mp.dupe_id;

delete from policy_positions pp using (
  select ctid as row_ctid, row_number() over (
    partition by t.policy_event_id, coalesce(mp.canonical_id, t.entity_id), coalesce(t.evidence_url, '')
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from policy_positions t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.entity_id) d
where pp.ctid = d.row_ctid and d.rn > 1;
update policy_positions set entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where policy_positions.entity_id = mp.dupe_id;

delete from crypto_asset_links cal using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.entity_id), t.asset_symbol
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from crypto_asset_links t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.entity_id) d
where cal.ctid = d.row_ctid and d.rn > 1;
update crypto_asset_links set entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where crypto_asset_links.entity_id = mp.dupe_id;

delete from littlesis_crosswalk_overrides lco using (
  select ctid as row_ctid, row_number() over (
    partition by t.littlesis_id, coalesce(mp.canonical_id, t.entity_id)
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from littlesis_crosswalk_overrides t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.entity_id) d
where lco.ctid = d.row_ctid and d.rn > 1;
update littlesis_crosswalk_overrides set entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where littlesis_crosswalk_overrides.entity_id = mp.dupe_id;

-- These three carry unique keys on an entity column that 116's template
-- repointed without a guard; production has no dupe-side rows today, but the
-- collapse is cheap and removes the latent abort.
delete from company_context_scores ccs using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.company_entity_id)
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from company_context_scores t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.company_entity_id) d
where ccs.ctid = d.row_ctid and d.rn > 1;
update company_context_scores set company_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;

delete from lobbyview_manual_links lml using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mp.canonical_id, t.entity_id), t.client_name
    order by (mp.canonical_id is null) desc, t.ctid) as rn
  from lobbyview_manual_links t left join _orgshaped_merge_pairs mp on mp.dupe_id = t.entity_id) d
where lml.ctid = d.row_ctid and d.rn > 1;
update lobbyview_manual_links set entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;

delete from pac_attribution pa using (
  select ctid as row_ctid, row_number() over (
    partition by coalesce(mo.canonical_id, t.origin_entity_id),
                 coalesce(mt.canonical_id, t.terminal_entity_id),
                 t.attributed_amount, t.cycle, md5(t.path::text)
    order by (mo.canonical_id is null and mt.canonical_id is null) desc, t.ctid) as rn
  from pac_attribution t
  left join _orgshaped_merge_pairs mo on mo.dupe_id = t.origin_entity_id
  left join _orgshaped_merge_pairs mt on mt.dupe_id = t.terminal_entity_id) d
where pa.ctid = d.row_ctid and d.rn > 1;
update pac_attribution set origin_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id
from _orgshaped_merge_pairs mp where pac_attribution.terminal_entity_id = mp.dupe_id;

-- ── Plain repoints (no unique constraint on the entity column). ──
update donations set donor_id = mp.canonical_id from _orgshaped_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _orgshaped_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _orgshaped_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _orgshaped_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update insider_trades set company_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _orgshaped_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

delete from leaderboard_cache using _orgshaped_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- uuid[] columns: swap dupe for canonical, dedupe the array.
update news_articles na
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _orgshaped_merge_pairs mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _orgshaped_merge_pairs mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts idr
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _orgshaped_merge_pairs mp where idr.entity_ids @> array[mp.dupe_id];
update crypto_policy_events cpe
set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _orgshaped_merge_pairs mp where cpe.related_entity_ids @> array[mp.dupe_id];

-- Post-repoint hygiene on relationships. Scoped to merged entities: production
-- carries pre-existing self-loops that are out of scope here.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _orgshaped_merge_pairs);
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _orgshaped_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

delete from entities where id in (select dupe_id from _orgshaped_merge_pairs);

drop table _orgshaped_merge_pairs;
drop table _cmte_keys;
drop table _orgshaped_cand;

-- ── Stage 5: caches that reference entity ids or per-entity totals. ──
select refresh_homepage_stats_cache();

delete from leaderboard_cache;

insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
select 'donors', t.entity_id, e.name, e.type, t.total,
       row_number() over (order by t.total desc), now()
from (
  select donor_id as entity_id, sum(amount) as total
  from donations group by donor_id order by total desc limit 50
) t
join entities e on e.id = t.entity_id;

insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
select 'recipients', t.entity_id, e.name, e.type, t.total,
       row_number() over (order by t.total desc), now()
from (
  select recipient_id as entity_id, sum(amount) as total
  from donations group by recipient_id order by total desc limit 50
) t
join entities e on e.id = t.entity_id;

-- pac_attribution rows were repointed above but their `path` arrays still
-- encode the old ids, so the chain totals must be rebuilt out of band:
--   node scripts/ingest/pac-chain-attribution.js --rebuild
