-- 116_crypto_donor_name_variant_merges.sql
--
-- Companion to 115. Same problem — one company spread over several
-- entity rows so no per-company total can be stated — but for the other
-- Fairshake-network corporate funders. Unlike Coinbase these are PURE
-- name fragmentation: every donation row across each cluster has a
-- distinct (recipient, amount, date), so nothing here is double-counted
-- and no donation rows are dropped. The merge only consolidates.
--
--   Ripple      2 rows ->  1   $4,000,000 total
--   a16z       11 rows ->  1   $7,250,000.01 total (4 rows carry money)
--
-- Ripple's two rows each hold a $1.5M contribution dated 2023-12-15 —
-- but to DIFFERENT committees (Protect Progress C00848440 and Defend
-- American Jobs C00836221), the same both-affiliates pattern Coinbase
-- used three days later. Genuinely distinct gifts; both survive.
--
-- Survivor rule follows 109/056: most donation rows, then has
-- external_ids, then lowest id.
--   Ripple -> RIPPLE LABS INC. (33c5bea4, 2 rows, FEC ZIP 94104)
--   a16z   -> Ah Capital Management LLC (1db7b62e, 8 rows, ZIP 94025);
--             renamed at the end to the current legal/dba name, which is
--             only safe once the colliding variant rows are gone
--             (entities_name_type_unique).
--
-- DELIBERATELY NOT MERGED HERE — Gemini. "GEMINI TRUST" (581a3ab6,
-- $354,899.60) is the exchange operator, but the separate "GEMINI" row
-- (e8bfb210, $5,884,464.40) is not corporate giving at all: all 15 of
-- its donation rows are Trump 47 Committee (C00867937) line-17 receipts,
-- the same "<amount> SOLD VIA <exchange>, PURCHASER UNKNOWN" crypto
-- liquidation artifact that 115 removed for Coinbase Exchange. Merging
-- them would attribute $5.9M of other people's crypto to Gemini —
-- exactly the error 115 exists to undo. That belongs to the wider
-- exchange/processor-as-donor cleanup (see 115's header; WinRed at
-- ~$11.9M against the same committee is the largest instance), which
-- needs its own verified pass.
--
-- Idempotent: after the first run the dupe ids resolve to zero rows.

create temporary table _crypto_merge_pairs as
select dupe_id::uuid, canonical_id::uuid from (values
  -- Ripple
  ('092ea6b4-fe5a-4f90-ba1a-a895005b5d3b', '33c5bea4-c65c-4cfd-b5bb-a85c90028a18'), -- RIPPLE LABS
  -- a16z / AH Capital Management / Andreessen Horowitz Capital Management
  ('a2ef1922-5d72-4115-a6cc-ed8f20bc4015', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('bff25816-2236-4cf5-af15-89bca4e5efc4', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('0dbd332f-e7ad-4f92-973f-acef01f5949e', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('e25c3fff-a767-4791-8deb-2a1b0af0e1c8', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('2935a298-fb51-4fbe-9c80-9118e6a6bb0e', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('7a7a469a-65ee-42ed-95b5-c0a8a327ad32', '1db7b62e-179f-4cec-9fec-4c750b43a400'),
  ('3d597b03-ef1b-41a6-b359-603a2155f545', '1db7b62e-179f-4cec-9fec-4c750b43a400'), -- AH CAPITAL MANAGEMENT
  ('78acd88c-fe97-4605-8404-8be2fe1312d9', '1db7b62e-179f-4cec-9fec-4c750b43a400'), -- Andreessen Horowitz Capital Management
  ('318ba8e2-412c-4dbc-aca4-207e16ea75aa', '1db7b62e-179f-4cec-9fec-4c750b43a400'), -- ... LLC
  ('3829b7ed-7c2e-4b8a-ac49-28e5e0bc10af', '1db7b62e-179f-4cec-9fec-4c750b43a400')  -- Andreessen Horowitz
) as v(dupe_id, canonical_id)
-- Both ends must be live: repointing onto a canonical that is already gone
-- would silently orphan every row instead of merging it.
where exists (select 1 from entities e where e.id = v.dupe_id::uuid)
  and exists (select 1 from entities e where e.id = v.canonical_id::uuid);

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _crypto_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Pre-delete rows that would become exact duplicates of the canonical's.
delete from donations d_dupe using donations d_can, _crypto_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _crypto_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _crypto_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _crypto_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

delete from relationships r using _crypto_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- Collision-safe repoints for unique-constrained tables.
delete from votes v using votes v_can, _crypto_merge_pairs mp
where v.member_entity_id = mp.dupe_id and v_can.member_entity_id = mp.canonical_id
  and v.outcome_id = v_can.outcome_id
  and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
update votes set member_entity_id = mp.canonical_id
from _crypto_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from election_results er using election_results er_can, _crypto_merge_pairs mp
where er.candidate_entity_id = mp.dupe_id and er_can.candidate_entity_id = mp.canonical_id
  and er.election_year = er_can.election_year and er.election_type = er_can.election_type
  and er.office = er_can.office and er.state = er_can.state;
update election_results set candidate_entity_id = mp.canonical_id
from _crypto_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;

delete from news_watchlist nw using news_watchlist nw_can, _crypto_merge_pairs mp
where nw.entity_id = mp.dupe_id and nw_can.entity_id = mp.canonical_id;
update news_watchlist set entity_id = mp.canonical_id
from _crypto_merge_pairs mp where news_watchlist.entity_id = mp.dupe_id;

delete from stock_holdings sh using stock_holdings sh_can, _crypto_merge_pairs mp
where sh.member_entity_id = mp.dupe_id and sh_can.member_entity_id = mp.canonical_id
  and sh.company_entity_id = sh_can.company_entity_id;
update stock_holdings set member_entity_id = mp.canonical_id
from _crypto_merge_pairs mp where stock_holdings.member_entity_id = mp.dupe_id;
delete from stock_holdings sh using stock_holdings sh_can, _crypto_merge_pairs mp
where sh.company_entity_id = mp.dupe_id and sh_can.company_entity_id = mp.canonical_id
  and sh.member_entity_id = sh_can.member_entity_id;
update stock_holdings set company_entity_id = mp.canonical_id
from _crypto_merge_pairs mp where stock_holdings.company_entity_id = mp.dupe_id;

delete from policy_positions pp using policy_positions pp_can, _crypto_merge_pairs mp
where pp.entity_id = mp.dupe_id and pp_can.entity_id = mp.canonical_id
  and pp.policy_event_id = pp_can.policy_event_id
  and coalesce(pp.evidence_url, '') = coalesce(pp_can.evidence_url, '');
update policy_positions set entity_id = mp.canonical_id
from _crypto_merge_pairs mp where policy_positions.entity_id = mp.dupe_id;

-- crypto_asset_links needs the collision collapsed by DESTINATION entity, not
-- against the canonical's existing rows. 115 could use the simpler form
-- because the Coinbase canonical already carried BTCUSD/ETHUSD, so every dupe
-- row collided with it and the pre-delete cleared them all. Here the a16z
-- canonical (1db7b62e) carries no links at all while eight variants each carry
-- BTCUSD and ETHUSD: nothing collides with the canonical, the pre-delete
-- matches nothing, and the repoint then collides variant-against-variant on
-- entities_asset_symbol_key. Keep one row per (destination entity, symbol),
-- preferring a row the canonical already owns.
delete from crypto_asset_links cal
using (
  select c.ctid as row_ctid,
         row_number() over (
           partition by coalesce(mp.canonical_id, c.entity_id), c.asset_symbol
           order by (mp.canonical_id is null) desc, c.ctid
         ) as rn
  from crypto_asset_links c
  left join _crypto_merge_pairs mp on mp.dupe_id = c.entity_id
) d
where cal.ctid = d.row_ctid and d.rn > 1;

update crypto_asset_links set entity_id = mp.canonical_id
from _crypto_merge_pairs mp where crypto_asset_links.entity_id = mp.dupe_id;

delete from littlesis_crosswalk_overrides lco using littlesis_crosswalk_overrides lco_can, _crypto_merge_pairs mp
where lco.entity_id = mp.dupe_id and lco_can.entity_id = mp.canonical_id
  and lco.littlesis_id = lco_can.littlesis_id;
update littlesis_crosswalk_overrides set entity_id = mp.canonical_id
from _crypto_merge_pairs mp where littlesis_crosswalk_overrides.entity_id = mp.dupe_id;

-- Plain repoints (no unique constraint on the entity column).
update donations set donor_id = mp.canonical_id from _crypto_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _crypto_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _crypto_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _crypto_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _crypto_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _crypto_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _crypto_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _crypto_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _crypto_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _crypto_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _crypto_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _crypto_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _crypto_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update pac_attribution set origin_entity_id = mp.canonical_id from _crypto_merge_pairs mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id from _crypto_merge_pairs mp where pac_attribution.terminal_entity_id = mp.dupe_id;
update insider_trades set company_entity_id = mp.canonical_id from _crypto_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _crypto_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _crypto_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _crypto_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update company_context_scores set company_entity_id = mp.canonical_id from _crypto_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _crypto_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
update lobbyview_manual_links set entity_id = mp.canonical_id from _crypto_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _crypto_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

delete from leaderboard_cache using _crypto_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- uuid[] columns: swap dupe for canonical, dedupe the array.
update news_articles na
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _crypto_merge_pairs mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _crypto_merge_pairs mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts idr
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _crypto_merge_pairs mp where idr.entity_ids @> array[mp.dupe_id];
update crypto_policy_events cpe
set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _crypto_merge_pairs mp where cpe.related_entity_ids @> array[mp.dupe_id];

-- Post-repoint hygiene on relationships.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _crypto_merge_pairs);
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _crypto_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

delete from entities where id in (select dupe_id from _crypto_merge_pairs);

-- Now that the colliding variants are gone, give the survivors their
-- current legal names.
update entities set name = 'Ripple Labs Inc.',
  description = coalesce(description,
    'Blockchain payments company (XRP). Contributed $4,000,000 to the '
    || 'Fairshake network in the 2024 FEC cycle while defending an SEC '
    || 'enforcement action.')
where id = '33c5bea4-c65c-4cfd-b5bb-a85c90028a18';

update entities set name = 'A16Z Capital Management, L.L.C. (Andreessen Horowitz)',
  description = coalesce(description,
    'Venture capital firm, f/k/a AH Capital Management, L.L.C. Contributed '
    || '$7,250,000 to the Fairshake network in the 2024 FEC cycle. Partners '
    || 'Marc Andreessen and Ben Horowitz gave separately as individuals.')
where id = '1db7b62e-179f-4cec-9fec-4c750b43a400';

drop table _crypto_merge_pairs;

select refresh_homepage_stats_cache();
