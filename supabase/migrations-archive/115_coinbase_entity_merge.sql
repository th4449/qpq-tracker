-- 115_coinbase_entity_merge.sql
--
-- Consolidate the five split Coinbase organization rows into one canonical
-- entity, and remove the donation rows that double-counted or misattributed
-- Coinbase's federal political giving. Before this migration it was
-- impossible to state a Coinbase total: the money was spread over
-- "Coinbase, Inc." ($115.5M raw), "COINBASE INC" ($4.5M),
-- "Coinbase Commerce (Exchange)" ($40.5M) and "COINBASE EXCHANGE"
-- ($825,560), with heavy overlap between them.
--
-- ── What the FEC filings actually say ────────────────────────────────
--
-- Verified against OpenFEC Schedule A (api.open.fec.gov, receipts for
-- C00835959 Fairshake, C00848440 Protect Progress, C00836221 Defend
-- American Jobs, C00867937 Trump 47, and the four leadership PACs), and
-- against the docquery.fec.gov images already cited in donations.source_url.
--
-- 1. COINBASE GIVES USDC, NOT DOLLARS. Each contribution to Fairshake is
--    filed TWICE by the recipient:
--      * line 11AI — the contribution itself, e.g. receipt_type_full
--        "IN-KIND - 15,500,000 US DOLLAR COIN (USDC)", contributor
--        "COINBASE";
--      * line 17 — Fairshake then LIQUIDATING that coin, e.g.
--        "15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN",
--        contributor "COINBASE COMMERCE (EXCHANGE)".
--    The line-17 row is the sale, not a second gift. "Coinbase Commerce
--    (Exchange)" is the venue Fairshake sold through — it never
--    contributed anything. Its entire $40.5M is the $15.5M and $25M
--    already recorded on line 11AI, plus $5,000 of *someone else's*
--    USDC sold via Coinbase ("PROCEEDS FROM SALE OF 5,000 USDC VIA
--    COINBASE - PURCHASER UNKNOWN") that was never Coinbase money at all.
--
-- 2. FEC ALSO CARRIES EXPLICIT MEMO DUPLICATES. Two of our rows match
--    Schedule A entries flagged memo_code = 'X', whose own text says so:
--    "15,500,000 USDC. CONTRIBUTION DISCLOSEDON ON LINE 11(A)" and
--    "24,999,995 USDC CONTRIBUTION PREVIOUSLY DISCLOSED". Memo rows are
--    never added to totals.
--
-- 3. TRUMP 47 IS THE SAME LINE-17 PATTERN. All ten "COINBASE EXCHANGE"
--    rows against C00867937 are line 17 "other receipts", i.e. the
--    committee cashing out crypto donated by individuals. They are not
--    corporate gifts — and could not be: C00867937 is a candidate joint
--    fundraising committee, and corporate treasury contributions to one
--    are prohibited outright by 52 U.S.C. 30118. Attributing $825,560 of
--    Trump campaign money to Coinbase was a straightforward misread of
--    FEC's contributor-name field.
--
-- 4. THE REMAINING OVERLAP IS PLAIN CROSS-ENTITY DUPLICATION. Three
--    contributions were ingested once under "COINBASE INC" and again
--    under "Coinbase, Inc." with the SAME FEC image number
--    (202401319618989447, 202401299600583814, 202501319748804085).
--    Migration 082's unique index on fec_sub_id could not catch these:
--    the second copy of each pair came in via the hand-seeded
--    'fec_seed' path, which carries no sub_id.
--
-- ── Reconciled result ────────────────────────────────────────────────
--
-- ORDERING NOTE. Migrations 117/118 were applied to production on
-- 2026-07-27, ahead of this one, so this migration now runs against a
-- deduped table. Verified against live data at that point: 11 of the 12
-- rows it keeps are untouched, and of the 18 it deletes, 117 removed none.
-- The single interaction is the 2024-05-30 $24,999,995 pair, handled at the
-- delete list below. Everything else composes cleanly — the rows kept here
-- are distinct on (donor, recipient, date, amount, type), so 117's rule A
-- cannot group them.
--
-- 12 surviving contribution rows, $75,499,995 total, all inside FEC's
-- 2024 two-year transaction period:
--
--   Fairshake              $68,499,995  (5.0M Nov'23, 15.5M Dec'23,
--                                        24,999,995 May'24, 23.0M Dec'24)
--   Protect Progress        $2,500,000  (1.5M Dec'23, 1.0M Dec'24)
--   Defend American Jobs    $2,500,000  (1.5M Dec'23, 1.0M Dec'24)
--   House Majority PAC        $500,000
--   Senate Leadership Fund    $500,000
--   Senate Majority PAC       $500,000
--   Congressional Leadership  $500,000
--
-- Cross-check: Coinbase -> Fairshake through election day 2024 is
-- $5.0M + $15.5M + $24,999,995 = $45,499,995, which is the ~$45.5M
-- figure independently reported for the 2024 cycle. The extra $23M is
-- post-election (2024-12-20) money aimed at 2026 that FEC still files in
-- the 2024 period. The old "$89.0M into the Fairshake network" figure
-- was inflated by the liquidation and memo rows above.
--
-- ── Scope notes ──────────────────────────────────────────────────────
--
--   * COINBASE, INC. INNOVATION PAC (5984d767, FEC C00804179) stays
--     separate: it is a distinct registered committee with its own
--     candidate contributions, and type='pac' keeps it out of the
--     corporate donor total by construction. Same treatment 112 gave
--     org-vs-its-PAC pairs.
--   * Deleting the line-17 rows lowers the recorded inflow of Fairshake
--     and Trump 47 by the liquidation amounts. That is correct — the
--     underlying money is either already counted on line 11AI or was
--     never Coinbase's. Modelling exchange-liquidation receipts as a
--     first-class receipt kind (rather than dropping them) would need a
--     schema change and is deliberately out of scope here.
--
-- Merge machinery is copied from 112. Idempotent: after the first run
-- the dupe ids and donation ids resolve to zero live rows.

-- ── 1. Entity merge ─────────────────────────────────────────────────

create temporary table _coinbase_merge_pairs as
select dupe_id::uuid, canonical_id::uuid from (values
  -- all four variants -> "Coinbase, Inc." (70e92255)
  ('257620e3-afea-4ffd-b914-83165cbe77ba', '70e92255-099b-4a50-bdcb-fe6ba580af87'), -- COINBASE GLOBAL, INC. (LDA client row)
  ('3063c485-7c53-46a8-a0c9-e97ae24cbb5e', '70e92255-099b-4a50-bdcb-fe6ba580af87'), -- COINBASE INC (old SF ZIP 94104)
  ('2cbb902b-20dd-48ca-b443-db61ea68c7f1', '70e92255-099b-4a50-bdcb-fe6ba580af87'), -- Coinbase Commerce (Exchange)
  ('35ca8892-1ddd-446c-bef1-03311b13bc03', '70e92255-099b-4a50-bdcb-fe6ba580af87')  -- COINBASE EXCHANGE
) as v(dupe_id, canonical_id)
-- Both ends must be live: repointing onto a canonical that is already gone
-- would silently orphan every row instead of merging it.
where exists (select 1 from entities e where e.id = v.dupe_id::uuid)
  and exists (select 1 from entities e where e.id = v.canonical_id::uuid);

-- ── 2. Drop the double-counted / misattributed donation rows ────────
-- Done BEFORE the repoint so the surviving rows are unambiguous.

create temporary table _coinbase_drop_donations as
select id::uuid from (values
  -- (a) FEC memo_code='X' rows: the filing itself says already disclosed
  ('d68016b0-da45-4f2f-90bb-d7b0edb68c91'), -- 2023-12-21 $15.5M Fairshake, img ...84590
  --
  -- NOT LISTED, and it must stay that way: 21a5ac91, the 2024-05-30
  -- $24,999,995 memo copy. Migration 117 (applied 2026-07-27, before this
  -- one) already removed the OTHER half of that pair under its rule A — it
  -- deleted f5c81915, the line-11AI original this migration was written to
  -- keep, because that row carries its image number only in source_url and
  -- not in metadata.fec_image_number, so 117 read it as unfiled and kept the
  -- filed copy instead. 21a5ac91 is therefore now the sole surviving record
  -- of a real $25M contribution. Deleting it as well would erase the gift
  -- outright and leave Coinbase at $65.5M.
  --
  -- The reconciled total is unchanged at $75,499,995 either way: one of the
  -- two rows survives, and which one it is does not affect the sum.
  -- (b) line-17 exchange liquidations booked as Coinbase gifts
  ('67fb9bd7-2d90-41e9-a28c-96708995d450'), -- 2023-12-21 $15.5M  "USDC SOLD VIA COINBASE"
  ('6efaa41e-25c6-4692-8366-e714e45ac00f'), -- 2024-06-03 $25.0M  "USDC SOLD VIA COINBASE"
  ('e80a8baa-beb9-4258-977e-b0fe37eee5e2'), -- 2023-12-20 $5,000  third party's USDC, not Coinbase's
  -- (b cont.) Trump 47 line-17 "other receipts" — committee cashing out
  -- individuals' crypto; corporate gifts to a candidate JFC are illegal
  ('be8e4948-79b9-498a-9a4a-757488f297cd'), -- 2024-09-23 $25,000
  ('80b172f5-77eb-4b01-b56b-2fa60acaa75b'), -- 2024-09-23 $6,560
  ('3de69ba3-9ccb-44f4-8c60-3a4dc760df95'), -- 2024-09-23 $10,000
  ('10d653eb-d5ec-4611-b8f6-56613bc6e0e6'), -- 2024-09-23 $100,000
  ('74a0532f-8ac8-408f-95b5-655d1b8979fa'), -- 2024-09-23 $60,000
  ('57e72489-c148-4be3-a38e-23ba6a6b125c'), -- 2024-09-23 $250,000
  ('43740ca0-165c-4432-b743-2734e882bd16'), -- 2024-09-23 $50,000
  ('bdebde33-0891-44c6-993e-13595853d45d'), -- 2024-09-30 $250,000
  ('82ebf3bf-8055-444e-8722-3bc3de70d21f'), -- 2024-10-15 $50,000
  ('8727d9c1-e526-4338-b81e-3598fb481ebb'), -- 2024-10-24 $24,000
  -- (c) same contribution ingested under both org rows (same FEC image);
  --     keep the copy with the richer metadata / fec_sub_id
  ('fdb80efb-00ec-4fcc-807e-086ef207f26c'), -- 2023-12-22 $1.5M Protect Progress   (keep 66371168, has sub_id)
  ('db03efbb-45f8-4c77-9e62-292298e47cf6'), -- 2023-12-22 $1.5M Defend American Jobs (keep 97504463)
  ('e2ec0186-0580-4ad1-95d5-0843229c1ecd')  -- 2024-12-18 $1.0M Defend American Jobs (keep 38906a22)
) as v(id)
where exists (select 1 from donations d where d.id = v.id::uuid);

delete from donations where id in (select id from _coinbase_drop_donations);

-- ── 3. Repoint everything else onto the canonical row ───────────────
-- (Same table list and collision handling as 112.)

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _coinbase_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Pre-delete rows that would become exact duplicates of the canonical's.
delete from donations d_dupe using donations d_can, _coinbase_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _coinbase_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _coinbase_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _coinbase_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

-- Dupe<->canonical edges become self-loops after repointing (here: the
-- "Coinbase Commerce is the merchant payments subsidiary of Coinbase
-- Global, Inc." subsidiary_of edge, which is internal to the merge).
delete from relationships r using _coinbase_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- Collision-safe repoints for unique-constrained tables.
delete from votes v using votes v_can, _coinbase_merge_pairs mp
where v.member_entity_id = mp.dupe_id and v_can.member_entity_id = mp.canonical_id
  and v.outcome_id = v_can.outcome_id
  and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
update votes set member_entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

delete from election_results er using election_results er_can, _coinbase_merge_pairs mp
where er.candidate_entity_id = mp.dupe_id and er_can.candidate_entity_id = mp.canonical_id
  and er.election_year = er_can.election_year and er.election_type = er_can.election_type
  and er.office = er_can.office and er.state = er_can.state;
update election_results set candidate_entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;

delete from news_watchlist nw using news_watchlist nw_can, _coinbase_merge_pairs mp
where nw.entity_id = mp.dupe_id and nw_can.entity_id = mp.canonical_id;
update news_watchlist set entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where news_watchlist.entity_id = mp.dupe_id;

delete from stock_holdings sh using stock_holdings sh_can, _coinbase_merge_pairs mp
where sh.member_entity_id = mp.dupe_id and sh_can.member_entity_id = mp.canonical_id
  and sh.company_entity_id = sh_can.company_entity_id;
update stock_holdings set member_entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where stock_holdings.member_entity_id = mp.dupe_id;
delete from stock_holdings sh using stock_holdings sh_can, _coinbase_merge_pairs mp
where sh.company_entity_id = mp.dupe_id and sh_can.company_entity_id = mp.canonical_id
  and sh.member_entity_id = sh_can.member_entity_id;
update stock_holdings set company_entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where stock_holdings.company_entity_id = mp.dupe_id;

delete from policy_positions pp using policy_positions pp_can, _coinbase_merge_pairs mp
where pp.entity_id = mp.dupe_id and pp_can.entity_id = mp.canonical_id
  and pp.policy_event_id = pp_can.policy_event_id
  and coalesce(pp.evidence_url, '') = coalesce(pp_can.evidence_url, '');
update policy_positions set entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where policy_positions.entity_id = mp.dupe_id;

-- All five Coinbase rows carry the same BTCUSD/ETHUSD links, so every
-- one of these collides; the delete is what actually does the work.
delete from crypto_asset_links cal using crypto_asset_links cal_can, _coinbase_merge_pairs mp
where cal.entity_id = mp.dupe_id and cal_can.entity_id = mp.canonical_id
  and cal.asset_symbol = cal_can.asset_symbol;
update crypto_asset_links set entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where crypto_asset_links.entity_id = mp.dupe_id;

delete from littlesis_crosswalk_overrides lco using littlesis_crosswalk_overrides lco_can, _coinbase_merge_pairs mp
where lco.entity_id = mp.dupe_id and lco_can.entity_id = mp.canonical_id
  and lco.littlesis_id = lco_can.littlesis_id;
update littlesis_crosswalk_overrides set entity_id = mp.canonical_id
from _coinbase_merge_pairs mp where littlesis_crosswalk_overrides.entity_id = mp.dupe_id;

-- Plain repoints (no unique constraint on the entity column).
update donations set donor_id = mp.canonical_id from _coinbase_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _coinbase_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _coinbase_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _coinbase_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _coinbase_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _coinbase_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update pac_attribution set origin_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where pac_attribution.terminal_entity_id = mp.dupe_id;
update insider_trades set company_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update company_context_scores set company_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
update lobbyview_manual_links set entity_id = mp.canonical_id from _coinbase_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _coinbase_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

-- Rebuildable cache: drop rows pointing at dupes rather than repointing.
delete from leaderboard_cache using _coinbase_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- uuid[] columns: swap dupe for canonical, dedupe the array.
update news_articles na
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _coinbase_merge_pairs mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _coinbase_merge_pairs mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts idr
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _coinbase_merge_pairs mp where idr.entity_ids @> array[mp.dupe_id];
update crypto_policy_events cpe
set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _coinbase_merge_pairs mp where cpe.related_entity_ids @> array[mp.dupe_id];

-- Post-repoint hygiene on relationships.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _coinbase_merge_pairs);
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _coinbase_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

delete from entities where id in (select dupe_id from _coinbase_merge_pairs);

-- ── 4. Fix descriptions that carried the old, wrong numbers ─────────

update entities
set description = 'Cryptocurrency exchange (Coinbase Global, Inc.). Largest single '
               || 'corporate funder of the Fairshake super-PAC network: $75.5M in '
               || 'federal political contributions in the 2024 FEC cycle, of which '
               || '$68.5M went to Fairshake directly.'
where id = '70e92255-099b-4a50-bdcb-fe6ba580af87';

-- The seeded Fairshake edges predate ingestion and understate the total.
update relationships
set description = 'Coinbase contributed $68,499,995 to Fairshake across the 2024 FEC '
               || 'cycle (in-kind USDC): $5M 2023-11-03, $15.5M 2023-12-20, '
               || '$24,999,995 2024-05-30, $23M 2024-12-20.'
where source_entity_id = '70e92255-099b-4a50-bdcb-fe6ba580af87'
  and target_entity_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
  and relationship_type in ('gave_money_to', 'donated_to');

drop table _coinbase_merge_pairs;
drop table _coinbase_drop_donations;

select refresh_homepage_stats_cache();
