-- 112_curated_pair_merges.sql
--
-- Hand-approved merges (Kristofer, 2026-07-18) from the manual-review
-- backlog migration 109 deliberately left behind:
--
--   * 17 comma-vs-no-comma person groups where the surname is the same
--     in both readings (TALLAJ, RAMON / Tallaj Ramon; BARRA, MARY T;
--     comma-after-first-name FEC junk like MARGUERITE, SNOWDON). The
--     six groups where the words swap roles (Joyce Thomas / JOYCE,
--     THOMAS; Jackson Lee; Thomas Warren; Nelson Scott; Joseph Mark;
--     Stewart Gregory) and the ambiguous LIONEL LEXY stay split.
--   * the ANONYMOUS/UNITEMIZED placeholder twins (same placeholder).
--   * 13 relationship-linked org pairs: FARA name-order flips (Rahman,
--     Singapore TDB, CEDOK, Karas, Rahimi, Giannini), typo twins
--     (TECO "FORMERLY ENERGY", Irish Republic[an] Army Prisoners'
--     Fund, Movimiento ...Antirreleccionists), and ±Inc/±The variants
--     (Korea ITA, Nemours, Southern Transitional Council).
--     Gaya United / United Gaya stays split (order flip may be real).
--   * the truncated "NATIONAL ASSOCIATION OF REALTO[, .]" rows (FEC
--     30-char field truncation) merge into the existing NATIONAL
--     ASSOCIATION OF REALTORS organization (463d8bdc): completing the
--     name collides with entities_name_type_unique, which enforces one
--     org per (lower(name), type) — per the platform's own uniqueness
--     rule they ARE that entity. The wider NAR family (org + 3 PAC
--     rows + 2 mis-typed person rows) still needs its own pass.
--
-- Same repoint machinery as 109/111. Idempotent: dupes are gone after
-- the first run, so the pair list resolves to zero live rows.

create temporary table _curated_merge_pairs as
select dupe_id::uuid, canonical_id::uuid from (values
  -- persons: comma-format twins, surname consistent
  ('d2509a56-cb62-4be4-9c12-52d378599af7', '843e3419-65a5-4a13-9b0f-a2b68f5611ae'), -- Tallaj Ramon -> TALLAJ, RAMON
  ('d41b2b07-a932-4836-84cf-96ea46e14983', '594639d4-e89e-4a29-9c78-31f3c3291bd6'), -- Barra Mary T -> BARRA, MARY T
  ('8d22051d-4094-454e-9569-3297322f6170', '8208e1e8-980e-4458-92db-972900d188f7'), -- MARGUERITE, SNOWDON -> Marguerite Snowdon
  ('fa2aee1c-6ae7-47b0-b61a-f64b1c1dbfa7', '6241bb4c-ecfe-4c2b-a0f3-d5415fcabf87'), -- FRANK, PITRE -> Frank Pitre
  ('f79a6113-692c-4618-aa44-8a143d9aea1b', 'bcb4d8b4-81d4-4bbd-a070-6754bf82eed7'), -- LEONARD, BELL -> Leonard Bell
  ('3ef71b0b-f340-48f3-a5c1-94d9b61b2291', '1ec27597-9c7b-47de-b0f2-22cbd2508c5f'), -- NURIT, ROBIN -> Nurit Robin
  ('6b80f74b-c90c-433a-b54e-f2988cf878ec', '03ad6525-6d6e-4e82-9b8b-ebbfc47bbc38'), -- AL, KAMEN -> Al Kamen
  ('acfd86b3-091d-4b3e-8be5-4cf3a9db8e10', '91d551b7-eac7-493c-92b4-dd47f1fc3613'), -- AMISH, SHAH -> Amish Shah
  ('fae07d93-5e2b-47e2-97e6-3e0211cfad18', '61f1535a-60ab-4544-ac9f-fb9965c8a353'), -- WENDY, SCRIPPS -> Wendy Scripps
  ('ddbf9fb1-7aad-4433-a971-25167ae035fa', 'f1badfca-c11e-4431-b645-9f59b977c028'), -- MARGARET, RICHARD -> Margaret Richard
  ('5b9bbd99-728a-45f9-bd5a-f5305bf85759', '0f938d90-5e4a-4438-8d06-5ec4e8faab44'), -- David H. Gibson -> David H Gibson
  ('7aa327b8-fb99-44e2-8176-b14149a8da55', '0f938d90-5e4a-4438-8d06-5ec4e8faab44'), -- DAVID H, GIBSON -> David H Gibson
  ('07282d31-540c-4e69-8591-63acf893b445', '5d4943c8-032f-4055-9461-257bf8b29264'), -- Mcgraw Harold Iii -> MCGRAW, HAROLD III
  ('4e22095a-9194-45c7-845d-f474a9c5e5e8', '36c92c2e-174d-46a1-b3cb-24afa4be4997'), -- Schulz Jean -> SCHULZ, JEAN
  ('4bea3021-abdd-43cb-96ca-9661a4111cc9', '9e5b9c54-9b98-43f4-91a4-9a660d047191'), -- BENHAM, DEREK -> Benham Derek
  ('a9a8d85e-c63c-4942-997c-ca0e1be77030', '52bb2e1f-001b-4946-ae21-0b8f150c2b9c'), -- ISAACSON, NEVILLE -> Isaacson Neville
  ('aa2755e0-c676-4362-99cd-5975bd80289f', 'f6f052a6-51ff-43ac-9d6a-fdb201031da2'), -- Randall Giovanna -> RANDALL, GIOVANNA
  -- placeholder twins
  ('f87fe5e4-5df1-4c65-8231-40bcc6fe034e', 'e8c0a9f5-a0dc-43fd-bece-09975d8b6d6b'), -- Anonymous Anonymous -> ANONYMOUS, ANONYMOUS
  ('88e1852e-ef69-4a3a-8a67-1fc21ccb9555', 'ceb586c0-4e02-477d-b257-4647ca3ee5ae'), -- Unitemized Unitemized -> UNITEMIZED, UNITEMIZED
  -- truncated NAR donor rows -> existing NAR organization
  ('838edf49-93dd-4b8b-97a5-02bfac0ba8ae', '463d8bdc-df46-468f-98db-4c0e5657fcf0'),
  ('adc60bce-87f0-40d8-a86d-8e61b7a4036a', '463d8bdc-df46-468f-98db-4c0e5657fcf0'),
  -- org pairs: FARA name-order flips
  ('ec0bb1f0-967a-4d2f-ac1e-6eb0b0a0eee4', 'e8962213-53c6-4d87-902d-64f0051baa01'), -- Rahman, Hasan Abdel -> Hasan Abdel Rahman
  ('d11e14f1-a6c6-4c44-b6b5-bcf67a40eaea', 'd60480f3-b1dc-43f1-a26f-0c7e2e10e218'), -- MDC Zimbabwe (MDC) -> MDC Zimbabwe
  ('c5739f56-f80e-41ec-9328-33d8a2698f21', '5810a33e-faa3-4c15-9bce-2bb8bbfd0a94'), -- Trade Development Board, Singapore -> Singapore TDB
  ('20223da1-8fa7-4f74-9c39-7cd29a384c3e', 'c486ff63-40b0-4709-a8ca-f4f086b47409'), -- Czechoslovak Travel Bureau, CEDOK -> CEDOK, ...
  ('c6838675-1a99-4bcf-a620-803d40cb57c0', 'b57e68fa-a3d1-4f63-8d0b-991aa41e0525'), -- Karas, Dr. Frantisek -> Dr. Frantisek Karas
  ('a3a15795-7760-4fab-b9d8-aa9353ffc834', '37a6b3a7-daf9-4c29-a1a3-a54b2ea69812'), -- Rahimi, Haroon -> Haroon Rahimi
  ('c680843d-aacf-4dec-bd10-a16939ed0228', '45b86699-be03-4333-9a7f-abeb522f3520'), -- Guglielmo, Giannini -> Giannini Guglielmo
  -- typo twins (survivor carries the correct spelling)
  ('ea1d2cff-6a1d-466d-a652-ffb84e6649ff', '4f01a29e-9694-43f3-9c2f-7a4ae2f7ce24'), -- TECO "FORMERLY ENERGY" -> "FORMERLY TECO ENERGY"
  ('f345e73f-0eed-4c2b-8429-6335e44cddc1', 'c8963f9c-a4fd-4deb-8456-e2d19f2b767e'), -- Irish Republic -> Irish Republican
  ('4e6c5299-ef04-4763-b342-f504f1ec74ce', '1a81fc34-3db5-4716-a391-4855a7516e3a'), -- Antirreleccionists -> Antirreleccionista
  -- +/-Inc, +/-The variants
  ('866c6597-d9ca-44c6-b293-ef088f0c96a7', 'e534acce-25ae-4235-8d96-9fd8b6d0f247'), -- Korea ITA, Inc. -> Korea ITA
  ('a3013714-823e-4801-8167-c44d8bff9979', '1e9dad11-d6fd-4c69-9d13-ef2a15bdddfb'), -- THE Nemours -> Nemours
  ('b2e5cb13-d0d5-4937-8616-897487d424e2', '688202ee-68de-448b-af37-e84743a885f4')  -- The Southern Transitional Council -> STC
) as v(dupe_id, canonical_id)
where exists (select 1 from entities e where e.id = v.dupe_id::uuid);

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _curated_merge_pairs mp
join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- ── Pre-delete rows that would become exact duplicates of rows the
-- canonical already has (same pattern as 056). ──────────────────────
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

-- Relationships BETWEEN a dupe and its canonical would become self-loops
-- after repointing (the ACS CAN employed_by edge). Delete them outright.
delete from relationships r using _curated_merge_pairs mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- ── Collision-safe repoints for unique-constrained tables (056 missed
-- these; votes in particular can collide when a split legislator
-- profile has the same roll call on both rows). ─────────────────────
delete from votes v using votes v_can, _curated_merge_pairs mp
where v.member_entity_id = mp.dupe_id and v_can.member_entity_id = mp.canonical_id
  and v.outcome_id = v_can.outcome_id
  and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
update votes set member_entity_id = mp.canonical_id
from _curated_merge_pairs mp where votes.member_entity_id = mp.dupe_id;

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

-- ── Plain repoints (no unique constraints on the entity column). ────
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
-- (pac_attribution_summary is a GROUP BY view over pac_attribution; it
-- follows the base-table repoint automatically.)
update insider_trades set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _curated_merge_pairs mp where insider_scores.insider_entity_id = mp.dupe_id;
update company_context_scores set company_entity_id = mp.canonical_id from _curated_merge_pairs mp where company_context_scores.company_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _curated_merge_pairs mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
-- (donation_traceability and littlesis_entity_map are views over tables
-- repointed above.)
update lobbyview_manual_links set entity_id = mp.canonical_id from _curated_merge_pairs mp where lobbyview_manual_links.entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _curated_merge_pairs mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;

-- leaderboard_cache is a rebuildable cache: drop rows pointing at dupes
-- rather than repointing (repointing could produce duplicate ranks).
delete from leaderboard_cache using _curated_merge_pairs mp where leaderboard_cache.entity_id = mp.dupe_id;

-- ── uuid[] columns: swap dupe for canonical, dedupe the array. ──────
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

-- ── Post-repoint hygiene on relationships. ──────────────────────────
-- A dupe↔dupe edge inside one cluster becomes a self-loop once both
-- ends repoint to the canonical. Scoped to merged entities: production
-- carries ~336 pre-existing self-loop rows that are out of scope here.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _curated_merge_pairs);
-- Repointing can leave byte-identical edge pairs; keep the lowest id.
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description, '') = coalesce(keep.description, '')
  and r.id > keep.id
  and exists (select 1 from _curated_merge_pairs mp
              where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

-- Finally remove the duplicate entity rows.
delete from entities where id in (select dupe_id from _curated_merge_pairs);
drop table _curated_merge_pairs;
