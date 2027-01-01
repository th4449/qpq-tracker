-- 113_michigan_newsroom_data_fixes.sql
--
-- Data hygiene + freshness pass behind the Newsroom republication of
-- OpenSecrets' July 22, 2026 Michigan Senate super-PAC story and the
-- companion QPQ Tracker analysis. Four things happen here:
--
--   1. DELETE one unsourced, false seed row: "Miriam Adelson ->
--      United Democracy Project $25,000,000 (2024-01-15)". FEC
--      Schedule A for C00799031 shows ZERO Adelson receipts in any
--      cycle (checked 2026-07-23 via api.open.fec.gov). The row had
--      no source_url and metadata {"note": "Adelson to UDP"} —
--      exactly the credibility-invariant violation docs/ENGINEERING.md warns
--      about, and it rendered as UDP's largest funder site-wide.
--
--   2. Repoint the $300,000 Center Forward Committee receipt
--      (fec_sub_id 4022120241825551319) from the conflated bare
--      "Phillips" person bucket to the existing CONOCOPHILLIPS
--      organization. The FEC record is contributor
--      "CONOCO PHILLIPS COMPANY", entity_type ORG, state TX. The
--      wider "Phillips" bucket (1,762 donations mixing Dean
--      Phillips' self-funding, ConocoPhillips, and hundreds of
--      individual Phillipses) still needs its own split pass.
--
--   3. Insert four 2026-cycle Schedule A receipts into United
--      Democracy Project (C00799031), itemized straight from FEC
--      with sub_ids: AIPAC $25,000,000 (2025-09-25) and $5,000,000
--      (2025-12-23), Haim Saban $1,000,000 (2025-12-26), Marc Rowan
--      $1,000,000 (2026-03-04). These are the war chest behind
--      UDP's ~$20M Michigan Senate primary blitz. (Paul Singer's
--      $2.5M 2026 receipt is deliberately NOT inserted: both
--      existing "Paul Singer" entities are multi-person conflations
--      pending a manual split.)
--
--   4. Merge 10 duplicate pairs among entities this story touches,
--      using the same repoint machinery as 109/111/112. Every pair
--      was checked for surname consistency AND contributor-state
--      consistency in donation metadata. Deliberately left split:
--      SINGER, PAUL / Paul Singer (both buckets conflate multiple
--      humans across FL/MA/DC/TX/NY), the bare "Bowman" bucket, and
--      "Latimer, George" (its donor side spans 29 states — a
--      multi-person surname bucket, NOT the NY-16 candidate).
--
-- Idempotent: deletes/inserts are guarded, merge pairs resolve to
-- zero live rows after the first run.

-- ────────────────────────────────────────────────────────────────
-- 1. Remove the false Adelson -> UDP seed row
-- ────────────────────────────────────────────────────────────────
delete from donations d
using entities donor
where d.donor_id = donor.id
  and donor.name = 'Miriam Adelson'
  and d.recipient_id = 'd5532e7a-f019-4b5e-853d-b2344493f62f'  -- United Democracy Project
  and d.amount = 25000000
  and d.source_url is null;

-- ────────────────────────────────────────────────────────────────
-- 2. ConocoPhillips receipt out of the "Phillips" person bucket
-- ────────────────────────────────────────────────────────────────
update donations
set donor_id = '17f70cbd-370f-4a37-b533-fbe71e5d6214'  -- CONOCOPHILLIPS (organization)
where donor_id = 'b4a5389d-3e03-4d06-b3ff-64c54e188475'  -- Phillips (person bucket)
  and metadata->>'fec_sub_id' = '4022120241825551319';

-- ────────────────────────────────────────────────────────────────
-- 3. 2026-cycle UDP inflows (FEC Schedule A, C00799031)
-- ────────────────────────────────────────────────────────────────
insert into donations (donor_id, recipient_id, amount, date, cycle, type, source_url, metadata)
select v.donor_id::uuid, 'd5532e7a-f019-4b5e-853d-b2344493f62f', v.amount, v.date::date, 2026, 'individual',
       'https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00799031&contributor_name=' || v.url_name || '&two_year_transaction_period=2026',
       jsonb_build_object(
         'source', 'fec_pac_inflows',
         'fec_sub_id', v.sub_id,
         'fec_entity_type', v.entity_type,
         'fec_image_number', v.image_number,
         'fec_transaction_id', v.transaction_id,
         'fec_contributor_state', v.state
       ) || case when v.entity_type = 'ORG' then '{"dark_money_route": "c4_to_superpac"}'::jsonb else '{}'::jsonb end
from (values
  -- AIPAC (c4) -> UDP: $30M this cycle
  ('a6421c1a-7f0f-450f-ac30-8b61d9699060', 25000000, '2025-09-25', '4022620261359400930', '202601309795049980', 'AF90DE9BB215E4985838', 'DC', 'ORG', 'AMERICAN%20ISRAEL%20PUBLIC%20AFFAIRS%20COMMITTEE'),
  ('a6421c1a-7f0f-450f-ac30-8b61d9699060',  5000000, '2025-12-23', '4022620261359400931', '202601309795049981', 'AB8B951E662E04ABB8C6', 'DC', 'ORG', 'AMERICAN%20ISRAEL%20PUBLIC%20AFFAIRS%20COMMITTEE'),
  -- Haim Saban -> UDP (canonical entity, post-merge below still same id)
  ('db890e85-d8eb-48f0-9942-4579ac5d19c7',  1000000, '2025-12-26', '4022620261359401405', '202601309795050139', 'A268E799C375745FC91F', 'CA', 'IND', 'SABAN%2C%20HAIM'),
  -- Marc Rowan -> UDP
  ('fe877a48-0021-4f5e-9ff1-527e988bb10b',  1000000, '2026-03-04', '4042420261482841982', '202604209866594871', 'A25C7AB0191DD4A1AA28', 'NY', 'IND', 'ROWAN%2C%20MARC')
) as v(donor_id, amount, date, sub_id, image_number, transaction_id, state, entity_type, url_name)
where not exists (
  select 1 from donations d where d.metadata->>'fec_sub_id' = v.sub_id
);

-- ────────────────────────────────────────────────────────────────
-- 4. Story-scoped duplicate merges (109/111/112 machinery)
-- ────────────────────────────────────────────────────────────────
create temporary table _curated_merge_pairs as
select dupe_id::uuid, canonical_id::uuid from (values
  -- persons: comma twins, surname + contributor-state consistent
  ('c3ce31ba-bfb8-4809-8196-ed1c4e5f413e', 'dde871b0-88d7-48d2-a0c2-e1436c17aed4'), -- TAYEB, JUKAKU -> Jukaku Tayeb (both MI)
  ('eba43c07-5045-4c16-a78b-4c270e06bd7d', '5e78ac7e-0039-4848-b24f-7a4c03d766b5'), -- JACOBSON, JONATHON -> Jonathon Jacobson (both MA, both UDP-only)
  ('08f85145-071b-4f1e-bb4b-f77e3e4762c6', '2b935e23-4ab4-46a7-8191-ec256263a535'), -- LERNER, HELAINE -> Helaine Lerner (both NY, both UDP-only)
  ('75a6559d-7af1-41c0-bf93-f656a8181739', '3d31c140-5454-4201-b2c6-3c430bfef9b7'), -- KOUM, JAN -> Jan Koum (both CA)
  ('b7bd56af-1e2e-4c2e-8135-8377d6811f68', '1d9589ba-e8e0-44dc-b605-39d745813203'), -- MARCUS, BERNARD -> Bernard Marcus (both GA)
  ('8444ea68-cc82-40ed-9d1f-e8f619ac67f9', 'db890e85-d8eb-48f0-9942-4579ac5d19c7'), -- SABAN, HAIM -> Haim Saban (both CA)
  ('02ebe5ba-5cfa-4588-934e-71161735a772', 'fe877a48-0021-4f5e-9ff1-527e988bb10b'), -- ROWAN, MARC -> Marc Rowan (NY/CT mix on both sides)
  ('3676c6e8-30b4-4a75-a647-ae6d334a699f', '2cc9a83e-5ac8-4d72-80c5-86b36ab82492'), -- Elfreth, Sarah -> Sarah Kelly Elfreth (MD-03 candidate, donor rows MD-consistent)
  ('fa9d37ac-3a38-4208-ab9a-c9927be1cb01', 'a2e98b1b-1284-488c-8110-98d8d37e9f29'), -- LUBETZKY, DANIEL -> Daniel Lubetzky
  -- org: ±Inc variant
  ('826a7535-35e4-45b3-80f4-d60a8b5494b2', 'dea0e95b-9020-43bd-951a-e0e95a057d4f')  -- Waterfront Strategies Inc. -> Waterfront Strategies
) as v(dupe_id, canonical_id)
where exists (select 1 from entities e where e.id = v.dupe_id::uuid);

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _curated_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Pre-delete rows that would become exact duplicates of rows the
-- canonical already has.
delete from donations d_dupe using donations d_can, _curated_merge_pairs mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _curated_merge_pairs mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _curated_merge_pairs mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _curated_merge_pairs mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;

-- Dupe<->canonical edges become self-loops after repoint; delete.
delete from relationships r using _curated_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- Collision-safe repoints for unique-constrained tables.
delete from votes v using votes v_can, _curated_merge_pairs mp
where v.member_entity_id = mp.dupe_id and v_can.member_entity_id = mp.canonical_id
  and v.outcome_id = v_can.outcome_id
  and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
update votes set member_entity_id = mp.canonical_id
from _curated_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

-- election_results: normalize the long-form state strings on merged
-- candidates first, so the duplicate guard actually matches
-- ('New York' vs 'NY' on the two Latimer rows).
update election_results er set state = 'NY'
from _curated_merge_pairs mp
where er.candidate_entity_id in (mp.dupe_id, mp.canonical_id) and er.state = 'New York';
delete from election_results er using election_results er_can, _curated_merge_pairs mp
where er.candidate_entity_id = mp.dupe_id and er_can.candidate_entity_id = mp.canonical_id
  and er.election_year = er_can.election_year and er.election_type = er_can.election_type
  and er.office = er_can.office and er.state = er_can.state;
update election_results set candidate_entity_id = mp.canonical_id
from _curated_merge_pairs mp where election_results.candidate_entity_id = mp.dupe_id;

delete from news_watchlist nw using news_watchlist nw_can, _curated_merge_pairs mp
where nw.entity_id = mp.dupe_id and nw_can.entity_id = mp.canonical_id;
update news_watchlist set entity_id = mp.canonical_id
from _curated_merge_pairs mp where news_watchlist.entity_id = mp.dupe_id;

delete from stock_holdings sh using stock_holdings sh_can, _curated_merge_pairs mp
where sh.member_entity_id = mp.dupe_id and sh_can.member_entity_id = mp.canonical_id
  and sh.company_entity_id = sh_can.company_entity_id;
update stock_holdings set member_entity_id = mp.canonical_id
from _curated_merge_pairs mp where stock_holdings.member_entity_id = mp.dupe_id;
delete from stock_holdings sh using stock_holdings sh_can, _curated_merge_pairs mp
where sh.company_entity_id = mp.dupe_id and sh_can.company_entity_id = mp.canonical_id
  and sh.member_entity_id = sh_can.member_entity_id;
update stock_holdings set company_entity_id = mp.canonical_id
from _curated_merge_pairs mp where stock_holdings.company_entity_id = mp.dupe_id;

delete from policy_positions pp using policy_positions pp_can, _curated_merge_pairs mp
where pp.entity_id = mp.dupe_id and pp_can.entity_id = mp.canonical_id
  and pp.policy_event_id = pp_can.policy_event_id
  and coalesce(pp.evidence_url, '') = coalesce(pp_can.evidence_url, '');
update policy_positions set entity_id = mp.canonical_id
from _curated_merge_pairs mp where policy_positions.entity_id = mp.dupe_id;

delete from crypto_asset_links cal using crypto_asset_links cal_can, _curated_merge_pairs mp
where cal.entity_id = mp.dupe_id and cal_can.entity_id = mp.canonical_id
  and cal.asset_symbol = cal_can.asset_symbol;
update crypto_asset_links set entity_id = mp.canonical_id
from _curated_merge_pairs mp where crypto_asset_links.entity_id = mp.dupe_id;

delete from littlesis_crosswalk_overrides lco using littlesis_crosswalk_overrides lco_can, _curated_merge_pairs mp
where lco.entity_id = mp.dupe_id and lco_can.entity_id = mp.canonical_id
  and lco.littlesis_id = lco_can.littlesis_id;
update littlesis_crosswalk_overrides set entity_id = mp.canonical_id
from _curated_merge_pairs mp where littlesis_crosswalk_overrides.entity_id = mp.dupe_id;

-- Plain repoints.
update donations set donor_id = mp.canonical_id from _curated_merge_pairs mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _curated_merge_pairs mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _curated_merge_pairs mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _curated_merge_pairs mp where relationships.target_entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _curated_merge_pairs mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _curated_merge_pairs mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _curated_merge_pairs mp where entity_source_links.entity_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _curated_merge_pairs mp where financial_transactions.member_entity_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _curated_merge_pairs mp where government_contracts.agency_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _curated_merge_pairs mp where government_contracts.recipient_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _curated_merge_pairs mp where news_events.entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _curated_merge_pairs mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _curated_merge_pairs mp where featured_stories.case_study_entity_id = mp.dupe_id;
update pac_attribution set origin_entity_id = mp.canonical_id from _curated_merge_pairs mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id from _curated_merge_pairs mp where pac_attribution.terminal_entity_id = mp.dupe_id;
update insider_trades set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update company_context_scores set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _curated_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
update lobbyview_manual_links set entity_id = mp.canonical_id from _curated_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _curated_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

delete from leaderboard_cache using _curated_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- uuid[] columns: swap dupe for canonical, dedupe the array.
update news_articles na
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _curated_merge_pairs mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _curated_merge_pairs mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts idr
set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _curated_merge_pairs mp where idr.entity_ids @> array[mp.dupe_id];
update crypto_policy_events cpe
set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _curated_merge_pairs mp where cpe.related_entity_ids @> array[mp.dupe_id];

-- Post-repoint hygiene on relationships.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _curated_merge_pairs);
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _curated_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

-- Finally: delete the dupe entity rows.
delete from entities e using _curated_merge_pairs mp where e.id = mp.dupe_id;

drop table _curated_merge_pairs;
