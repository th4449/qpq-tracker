# Migration ledger, files 149–248 (checked 2026-10-14, extended 2026-10-15)

What is live in the Supabase project `nutvmlnldtsvpqamrurt` versus what is in
`supabase/migrations/` on main. The live ledger is
`supabase_migrations.schema_migrations`, read with the connector's
`list_migrations` on 2026-10-14 ~22:30 UTC (167 rows). Its entries are keyed
by a timestamp version and a free-text name, and the name was typed by
whoever applied the file, so it does not always match the file name. The
repo numbers files `NNN_`; the Supabase CLI never sees these as applied
(WORK-PLAN, P9 notes), so this table is the only map.

"Applied" dates are the ledger version timestamps (UTC). Nothing in this
document was re-applied; the renumbering on 2026-10-14 touched file names
and comments only.

## Why 206–209 exist

Two independent streams used the same numbers:

- origin/main added `157_government_body_dedup`, `158_fec_committee_id_dedup`,
  `159_page_payload_cache` (Sept 9–10, 2026) and
  `160_anomaly_detection_in_postgres` (Sept 12, 2026);
- the data-center study sessions, numbering from the live ledger (which then
  ended at `156_fec_verbatim_spelling_notes`), applied their Virginia and
  federal migrations live as 157, 158, 159 and 160 on 2026-10-14.

When the branches merged, main carried two files for each of 157–160. The
study-side files were renumbered on disk to 206–209 on 2026-10-14 (the next
free numbers above the 205 the VA SCC session had taken). Each carries a
header note with its ledger name. 161 (`fec_donation_cycle_backfill`) did
not collide and keeps its number.

| File now | Was | Ledger name | Applied (UTC) |
|---|---|---|---|
| `206_va_data_center_bills_governor_action.sql` | 157 | `157_va_data_center_bills_governor_action` | 2026-10-14 17:17 |
| `207_donations_type_corporate.sql` | 158 | `158_donations_type_corporate` | 2026-10-14 17:17 |
| `208_dc1_merge_pairs_table.sql` | 159 | `159_dc1_merge_pairs_table` | 2026-10-14 17:30 |
| `209_dc1_candidate_person_twin_merges.sql` | 160 | `160_dc1_candidate_person_twin_merges` | 2026-10-14 17:57 |

`166_va_sb253_hb1393_governor_action.sql` had already been renumbered from
159 by the Virginia session (commit bee25e9); its ledger name is still
`159_va_sb253_hb1393_governor_action`. So the ledger has two `159_` entries,
and they are two different migrations (the DC-1 staging table and the
SB 253 governor action), not one migration applied twice.

## File → ledger, 149 to 209

Ledger name is `—` where the object is live but the apply was never
recorded (the September files were run from the SQL editor or psql; the
objects they create were checked live on 2026-10-14 and are present).

| File on main | Ledger name | Applied (UTC) | Note |
|---|---|---|---|
| `149_person_name_variant_dedup.sql` | `149a_person_name_variant_dedup_setup`, `149b_person_name_variant_dedup_finish` | 2026-09-03 23:44, 2026-09-04 00:20 | one file, applied in two halves |
| `149_contract_actions_and_pac_repoint.sql` | `contract_actions_and_pac_repoint` | 2026-09-23 11:56 | number shared with the file above (both September; left as is) |
| `150_recipient_name_match_flag.sql` | `150_recipient_name_match_flag` | 2026-09-04 20:06 | |
| `150_remove_misattributed_legacy_awards.sql` | `remove_misattributed_legacy_awards` | 2026-09-23 12:31 | number shared with the file above (left as is) |
| `151_policy_spending_cache_refresh.sql` | — | not recorded | `refresh_policy_event_spending_cache()` is live; WORK-PLAN P11-T2 |
| `151_remove_misattributed_legacy_awards_round2.sql` | `remove_misattributed_legacy_awards_round2` | 2026-09-23 13:47 | number shared with the file above (left as is) |
| `152_vote_breakdown_rpcs.sql` | — | not recorded | `get_vote_outcomes()` is live; P11-T3 |
| `153_regulatory_capture_rpc.sql` | — | not recorded | `get_regulatory_capture_data()` is live; P11-T4 |
| `154_agency_official_edges_fix.sql` | — | not recorded | data fix, P11-T4 |
| `155_lda_lobbyist_positions.sql` | — | not recorded | table `lda_lobbyist_positions` is live; P11-T5 |
| `156_merge_entities_and_think_tank_cleanup.sql` | — | not recorded | `merge_entities(uuid,uuid)` is live; P11-T6 |
| `157_government_body_dedup.sql` | — | not recorded | no "Treasury Department" / "TREAS" rows remain; P11-T4 |
| `158_fec_committee_id_dedup.sql` | — | not recorded | `fec_committee_dedup_pass(boolean)` is live; P11-T1 |
| `159_page_payload_cache.sql` | — | not recorded | table `page_payload_cache` is live; P11-T6 |
| `160_anomaly_detection_in_postgres.sql` | `160_anomaly_detection_in_postgres` | 2026-09-13 01:48 | WORK-PLAN P11-T8 still says "not yet applied"; the ledger says it is |
| `161_fec_donation_cycle_backfill.sql` | `161_fec_donation_cycle_backfill` | 2026-10-14 19:02 | DC-2, federal session |
| `162_data_center_coalition_tag_and_meta_pac_merge.sql` | `162_data_center_coalition_tag_and_meta_pac_merge` | 2026-10-14 17:53 | DC-8 |
| `163_data_center_federal_outcomes.sql` | `163_data_center_federal_outcomes` | 2026-10-14 17:50 | DC-6 |
| `164_data_center_hr9340_positions_and_turbine_rule.sql` | `164_data_center_hr9340_positions_and_turbine_rule` | 2026-10-14 17:53 | DC-6 |
| `165_data_center_ferc_large_load_orders.sql` | `165_data_center_ferc_large_load_orders` | 2026-10-14 18:48 | DC-6 |
| `166_va_sb253_hb1393_governor_action.sql` | `159_va_sb253_hb1393_governor_action` | 2026-10-14 18:47 | DC-5; file renumbered 159→166 by the Virginia session |
| `170_tx_data_center_outcomes.sql` | `170_tx_data_center_outcomes` | 2026-10-14 18:31 | DC-7 Texas |
| `171_entities_internal_key_index.sql` | `171_entities_internal_key_index` | 2026-10-14 18:24 | DC-7 Texas |
| `172_tx_nye_identity_split.sql` | `172_tx_nye_identity_split` | 2026-10-14 18:48 | DC-7 Texas |
| `175_oh_wi_data_center_outcomes.sql` | `175_oh_wi_data_center_outcomes` | 2026-10-14 18:55 | DC-7 Ohio/Wisconsin |
| `176_wi_cfis_candidate_name_collisions.sql` | `176_wi_cfis_candidate_name_collisions` | 2026-10-14 19:01 | DC-7 Ohio/Wisconsin |
| `206_va_data_center_bills_governor_action.sql` | `157_va_data_center_bills_governor_action` | 2026-10-14 17:17 | DC-5; was 157 |
| `207_donations_type_corporate.sql` | `158_donations_type_corporate` | 2026-10-14 17:17 | DC-4; was 158 |
| `208_dc1_merge_pairs_table.sql` | `159_dc1_merge_pairs_table` | 2026-10-14 17:30 | DC-1; was 159 |
| `209_dc1_candidate_person_twin_merges.sql` | `160_dc1_candidate_person_twin_merges` | 2026-10-14 17:57 | DC-1; was 160 |

## Applied live, file not yet on main

These ledger entries belong to study branches that had not merged when this
table was written. Their files exist on the named branch.

| Ledger name | Applied (UTC) | Branch |
|---|---|---|
| `185_la_pa_official_name_collisions` | 2026-10-14 21:42 | `claude/dc7-la-pa-f0f7ec` |
| `186_la_data_center_outcomes` | 2026-10-14 21:50 | `claude/dc7-la-pa-f0f7ec` |
| `187_pa_data_center_outcomes` | 2026-10-14 21:48 | `claude/dc7-la-pa-f0f7ec` |
| `188_entities_external_ids_gin_index` | 2026-10-14 21:58 | `claude/dc7-la-pa-f0f7ec` |
| `205_va_scc_biennial_review_and_cerc_orders` | 2026-10-14 21:31 | `claude/va-scc-biennial-order` |

On a branch but not in the ledger at the time of this check:
`193_in_az_tn_data_center_outcomes` (`claude/dc7-in-az-tn-6f0dd5`) and
`201_drop_dc2_void_sweep_log` (`claude/dc-followups-2026-inflows-2024-voids`;
`dc2_void_sweep_log` still exists live).

**Update 2026-10-15.** Every branch above is now merged into main. The
federal follow-ups (merge 9927457) add two files:

| File | Ledger name | Applied (UTC) | Note |
|---|---|---|---|
| `201_drop_dc2_void_sweep_log.sql` | `201_drop_dc2_void_sweep_log` | 2026-10-15 04:38 (ledger version 20261015043838) | applied by the federal session after every logged row was accounted for |
| `202_pac_committee_key_twin_merges.sql` | `202_pac_committee_key_twin_merges` | 2026-10-15 (ledger version 20261015042436) | run through `execute_sql` in seven blocks; ledger row inserted by hand |

`203_payer_pac_2024_superseded_rows.sql` (6ccf6fb) was applied on 2026-10-15 on the user's go-ahead (ledger version 20261015211037, row inserted by hand). 204 is unused.

**Applied 2026-10-15 afternoon** (merged into main as 745977f, the Virginia
integration branch, and ebe6241, the federal follow-ups):

| File | Ledger name | Applied (UTC) | Note |
|---|---|---|---|
| `210_exclude_self_transfers_from_money_totals.sql` | same | 2026-10-15 17:42 | |
| `211_az_hb4168_roll_call_votes.sql` | same | 2026-10-15 17:57 | |
| `212_nc_ncuc_large_load_tariff_settlement.sql` | same | 2026-10-15 18:15 | |
| `213_oh_dewine_data_center_exemption_pause.sql` | same | 2026-10-15 18:17 | |
| `214_state_suffixed_twin_merges.sql` | same | 2026-10-15 18:27 | |
| `215_dc1_block8_candidate_person_rows.sql` | same | 2026-10-15 17:40 | the block 8 of 160 that 202 left out |
| `216_promote_committee_ids_from_internal_key.sql` | same | 2026-10-15 17:43 | |
| `245_state_cross_report_duplicates_and_pa_date.sql` | same | 2026-10-15 17:56 | |
| `246_ferc_issued_rule_edges.sql` | same | 2026-10-15 17:58 | |
| `247_la_restore_after_202_and_245.sql` | same | 2026-10-15 18:19 | |
| `248_fec_committee_org_twin_merges.sql` | `fec_committee_org_twin_merges` | 2026-10-15 18:32 | ledger name typed without its number |

217–244 were not used.

**Applied 2026-10-15/16** (data quality pass on the user's go-ahead):

| File | Ledger name | Note |
|---|---|---|
| `249_donations_superseded_primary_key.sql` | `249_donations_superseded_primary_key` | applied with apply_migration |
| `250_pac_recipient_side_duplicate_rows.sql` | same | 4,338 rows archived; ledger row by hand |
| `251_fec_committee_id_twin_merges.sql` | same | 109 merges; ledger row by hand |
| `252_fec_committee_id_shared_by_two_rows.sql` | same | 131 merges; ledger row by hand |
| `253_pac_duplicates_after_merges.sql` | same | 1,018 rows archived; ledger row by hand |
| `254_legacy_pac_disbursement_rows.sql` | `254_legacy_pac_disbursement_rows` | 1,080 rows archived (2026-10-17); ledger row by hand |
| `255_non_contribution_receipts.sql` | `255_non_contribution_receipts` | 3,578 rows archived (2026-10-18); ledger row by hand |
| `256_jfc_memo_attributions.sql` | `256_jfc_memo_attributions` | rule A: 99,081 rows archived (2026-10-19); rule B: 42,005 rows archived (2026-10-20) after fec-jfc-transfers.js loaded the JFC transfers; ledger row by hand |

The 2024 Schedule E reconcile ran as a script (`scripts/cleanup/reconcile-schedule-e.js`), not a migration.

| File | Ledger name | Note |
|---|---|---|
| `257_oh_dewine_pause_sectors.sql` | `257_oh_dewine_pause_sectors` | applied 2026-10-20: sector tags on the Ohio pause row only |
| `258_state_person_identity_repair_log.sql` | `258_state_person_identity_repair_log` | applied 2026-10-20: the log table for `scripts/cleanup/state-person-identity-repair.js`, which ran as a script |
| `259_rls_on_merge_audit_tables.sql` | `259_rls_on_merge_audit_tables` | applied 2026-10-20 |
| `260_revoke_public_execute_on_refresh_functions.sql` | `260_revoke_public_execute_on_refresh_functions` | applied 2026-10-20 |
| `261_mi_data_center_outcomes.sql` | `261_mi_data_center_outcomes` | applied 2026-10-20 through apply_migration: 9 outcomes, 35 edges, 22 votes |
| `262_il_data_center_outcomes.sql` | `262_il_data_center_outcomes` | applied 2026-10-20 through apply_migration (the first attempt rolled back on votes.roll_number NOT NULL; the House roll number is stored as 0 with a note): 6 outcomes, 23 edges, 11 votes; also sets the Saline consent judgment's type to court_ruling |
| `263_or_data_center_outcomes.sql` | `263_or_data_center_outcomes` | applied 2026-10-20 through apply_migration (the file's begin/commit lines left out, as apply_migration runs in its own transaction): 8 outcomes, 46 edges, 26 votes; votes.roll_number holds the OLIS MeasureVotes id |
| `264_mn_data_center_outcomes.sql` | `264_mn_data_center_outcomes` | applied 2026-10-21 through apply_migration (begin/commit left out): 7 outcomes, 61 edges, 44 votes; House votes carry the House Journal page as roll_number, Senate votes 0 |
| `265_ca_data_center_outcomes.sql` | `265_ca_data_center_outcomes` | applied 2026-10-21 through apply_migration (the first attempt rolled back on votes_chamber_check: Assembly votes are stored as chamber house with metadata.chamber_name Assembly): 16 outcomes, 230 edges, 204 votes; roll_number holds the official motion id |
| `266_state_load_proofing_tags.sql` | `266_state_load_proofing_tags` | applied 2026-10-21 through apply_migration (begin/commit left out): 50 self-transfer tags, 8 self-funded tags, 77 California rows retyped corporate, 70 California PAC rows moved to 10 PAC entities (4 new), 2 Michigan rows retyped pac |
| `267_state_load_proofing_removals.sql` | `267_state_load_proofing_removals` | applied 2026-10-21 through apply_migration on the user's go-ahead (begin/commit left out): 6 duplicate donation rows ($2,823,300) to donations_superseded, 2 superseded LDA edges to qpq_merge_removed_relationships, Microsoft PAC (MSPAC) merged into MSVPAC and the Zbur twin merged |
| `268_lda_superseded_by_amendment.sql` | `268_lda_superseded_by_amendment` | applied 2026-10-21 through apply_migration on the user's go-ahead (begin/commit left out): 1,854 LDA filings ($645,113,034) tagged superseded_by_amendment; refresh_homepage_stats_cache and get_policy_event_spending_compute skip them; new tag_superseded_lda_filings() runs at the start of each homepage refresh |
| `269_crypto_functions_skip_superseded_lda.sql` | `269_crypto_functions_skip_superseded_lda` | applied 2026-10-22 through apply_migration (begin/commit left out): get_crypto_influence_chains and get_crypto_watch_summary skip filings tagged superseded_by_amendment |
| `270_lobbying_page_aggregates.sql` | `270_lobbying_page_aggregates` | applied 2026-10-22: get_lobbying_page_stats, get_lobbying_top_spenders, get_lobbying_top_firms, get_lobbying_issue_breakdown, get_lobbying_by_year (service role only) |
| `271_lobbying_firms_exclude_in_house.sql` | `271_lobbying_firms_exclude_in_house` | applied 2026-10-22: firm count and firm ranking exclude self-filings (registrant = client) |
| `272_lobbyview_bill_activity.sql` | `272_lobbyview_bill_activity` | applied 2026-10-22: lobbyview_bill_activity table; its per-congress refresh function was too slow and is replaced by 273 |
| `273_lobbyview_bill_activity_one_pass.sql` | `273_lobbyview_bill_activity_one_pass` | applied 2026-10-22, then redefined the same day as the file reads (sequential scan; joins lobbyview_reports, since lobbyview_bills has no names): one-pass refresh_lobbyview_bill_activity(); 81,280 bills filled by a one-off pg_cron job, since removed |
| `274_braun_self_transfer_tag.sql` | `274_braun_self_transfer_tag` | applied 2026-10-22: Mike Braun for Indiana to Team Braun, $10,000, tagged self_transfer |
| `275_data_center_study_site.sql` | `275_data_center_study_site` | applied 2026-10-22: tags the twelve Virginia data center bills and the five untagged Virginia payers for the study; data_center_study_cache, data_center_payer_family(), get_data_center_study_compute(), refresh_data_center_study_cache() (added to refresh_all_stats_caches); the cache backs /data-centers |
| `276_data_center_study_vote_tallies.sql` | `276_data_center_study_vote_tallies` | applied 2026-10-22: each outcome in the cache carries the last roll call per chamber, so House and Senate tallies are never added together |
| `277_audit_entity_and_donation_repairs.sql` | `277_audit_entity_and_donation_repairs` | applied 2026-10-22: database-wide audit pass 1 (entities and donations): 344 surname renames from the congress-legislators crosswalk, committee keys off seven people and their PAC receipts repointed, 33 committees retyped from person, Texas office labels, description fact-checks, 3,056 auto-description relabels, AIPAC/NEA/van Buren self-loops resolved to the filed contributor, 24 IE recipient repoints by FEC candidate id, 11 university foundations split from their universities; three cron one-offs: 11,524 legacy source tags, 73,842 inflow types from the FEC entity type, 1,876 committee receipts moved off surname-matched politicians (170 committee rows) |
| `278_audit_outcomes_and_article_records.sql` | `278_audit_outcomes_and_article_records` | applied 2026-10-22: audit pass 2 (outcomes): 9,716 FR final rules enacted and 6,387 proposed, 1,428 presidential documents retyped from regulation, 3,005 Virginia dates and 716 statuses from LIS, HB 1601/SB 1449 vetoed, 43 curated outcomes sourced, 392 entity-code descriptions, Shelby APCB URL; loads the 8 Taylor Fresh Foods receipts and 8 Sidley Austin LDA filings the rules-came-first article cites; reads public.audit_staging (dropped by 279) |
| `279_audit_archive_and_merge_pass.sql` | `279_audit_archive_and_merge_pass` | applied 2026-10-22: audit pass 3, the approved archive and merge scopes: 140 donations to donations_superseded (46 refunds and zero rows, 48 unsourced estimates, 10 unsourced IE notes, 9 double-loaded committee receipts, 14 VPAP duplicates, 6 legacy self-loops, 7 duplicate loads found by the merges), 12 duplicate Federal Register rows folded into their survivors, 339 duplicate and 224 self-edges to qpq_merge_removed_relationships, 285 entity merges (EMILY's List, AmeriPAC, NAB, NAREIT, JStreetPAC, PhRMA, Ripple, Taylor, Porter, 50 committee-typed-person rows, 126 punctuation twins, 72 surname twins) with entity_redirects rows, 23 same-name donors renamed with their filed employer or city, placeholders quarantined, audit scaffolding dropped |
| `280_donations_vpap_row_key_unique.sql` | `280_donations_vpap_row_key_unique` | applied 2026-10-22 with the loader fixes (branch fix/ingest-loaders-after-audit-277-279, merged): stamps every VPAP row with metadata.vpap_row_key (sha1 of VPAP donor id, recipient committee id, amount, date) and adds the partial unique index donations_vpap_row_key_uniq so re-loads cannot duplicate rows |
| `281_audit_followups_names_and_types.sql` | `281_audit_followups_names_and_types` | applied 2026-10-22 after the site review: committee and company names stored in surname order swapped back ("PAC, WOLVERINE" → "WOLVERINE PAC") or merged into the existing row; three Dominion PAC rows merged (C00108209); six member contributor rows typed organization merged into the members; EMILY's List description; the remaining roll-call style member names ("Bean (FL)", "Baldwin, Tammy", "Blunt Rochester") renamed from the crosswalk with the migration 279 twin rule and a state guard for state-filing candidate rows |
| `282_site_review_statuses_types_and_functions.sql` | `282_site_review_statuses_types_and_functions` | applied 2026-10-23 UTC in execute_sql blocks and the pg_cron one-off audit-282-merges-and-caches (apply_migration rolled back once on the ActBlue collision, then timed out on the connector; ledger row added by hand): second site review: 45 federal bills and 11 Virginia bills restatused from congress.gov and LIS, an `election` outcome type, two executive-order dates moved to the signing date, the roll question stored on four procedural votes, 3,201 frozen PAC descriptions and 14,731 field-label person descriptions rewritten, 1,084 FEC committees retyped from organization (56 merged into their pac rows), industry sector tags off 581 candidate and party committees, DCCC and Business Roundtable merges, Hoover's Stanford EIN and 118 grants moved to Stanford, LOC Nation filings excluded, 286 duplicate LDA rows tagged, the lobbying and study-compute functions redefined with the site's exclusions (the israel-lobby and sector functions moved to a parallel session's 292 and 293) |
| `283_data_center_study_window_and_tags.sql` | `283_data_center_study_window_and_tags` | applied 2026-10-23 UTC through execute_sql (ledger row added by hand): study compute starts on 2023-01-01 (1,744 Louisiana rows from 2015–2022, $1.65M, fell outside the 2023–2026 label); Meta's own state committees (Forge the Future TX and GA, Making Our Tomorrow IL; $2,398,414) carry the payer-PAC role so Meta's transfers into them leave the payer total; eleven Ohio and Wisconsin outcomes and the Blackburn amendment tagged data_center_study |

All of 257–262 are on main since the 2026-10-20 branch merges. The next free
number for new work is 284; 290–303 belong to the site accuracy review below
(that pass was closed on 2026-10-23).

### 290–303: site accuracy review (2026-10-23)

A parallel session wrote these during the site-wide accuracy review
(`docs/reports/QPQ-Site-Accuracy-Review-2026-10-23.md`); the files reached
main in 346aed3 and 40e32b4. Status as checked against the database on 2026-10-23:

| File | Status | Ledger rows |
|---|---|---|
| `290_home_leaderboard_accuracy.sql` | applied | `290_home_leaderboard_accuracy`, `290_s6_sector_won_lost_sourced_only`, `290_s7_pac_spenders_panel_order` |
| `291_regulations_deregulation_aggregates.sql` | applied | `291_regulations_deregulation_aggregates` |
| `292_elections_israel_lobby_accuracy.sql` | applied (statement by statement; `get_israel_lobby_data` carries its filters) | `292_elections_israel_lobby_accuracy` (added afterwards) |
| `293_sector_committee_geo_compare_aggregates.sql` | applied in four parts after review | `293_sector_committee_geo_compare_aggregates_part1` to `_part4` |
| `294_tracker_pages_accuracy.sql` | applied in parts | `294a`, `294b`, `294b2`, `294c`, `294d`, `294d2` |
| `295_policy_stance_and_spending_accuracy.sql` | applied after review | `295_policy_stance_and_spending_accuracy` |
| `296_entity_profile_stats_accuracy.sql` | applied after review | `296_entity_profile_stats_accuracy` |
| `297_newsroom_data_fixes.sql` | applied (backup tables `qpq_fix_20261023_newsroom_backup_donations` and `_relationships` exist) | `297_newsroom_data_fixes` (added afterwards) |
| `298_data_cleanup_links_tags_small_fixes.sql` | applied in short execute_sql blocks: keyword-matched lobbied_for edges to rules archived, sector mistags, small corrections | `298_data_cleanup_links_tags_small_fixes` |
| `299_sourced_election_results_2024.sql` | applied statement by statement: sourced 2024 election results | `299_sourced_election_results_2024` |
| `300_entity_merges_and_candidate_links.sql` | applied: 75 duplicate-entity merges with entity_redirects rows (pair list in `qpq_fix_20261023_merge_pairs`), 12 duplicate-load donations archived, 38 election rows relinked, 1,525 principal-committee affiliated_with links. The data center study cache was rebuilt afterwards (07:58 UTC) with every total unchanged | `300_entity_merges_and_candidate_links` |
| `301_crypto_scorer_rerun.sql` | applied: no schema change; records the backup and the corrected crypto anomaly scorer run | `301_crypto_scorer_rerun` |
| `302_revoke_public_execute_on_refresh_functions` | applied: anon and authenticated can no longer execute `refresh_committee_exclusions` or `refresh_entity_profile_stats_cache_range`, which 293 and 296 had left callable | `302_revoke_public_execute_on_refresh_functions` |
| `303_restore_pac_attribution_after_capped_rebuild.sql` | applied: restores pac_attribution after a corrected 2024 rebuild hit the script's 2M-row cap and was discarded; merged ids remapped | `303_restore_pac_attribution_after_capped_rebuild` |

Migration 282 does not redefine `get_israel_lobby_data` or
`get_sector_dashboard`; 292 and 293 own them.

### 304–315 (checked 2026-11-02)

Ledger rows read on 2026-11-02. 304–310 each have a file on main under the
ledger name. 311–313 are reserved by the data center map work on its
staging branch and have no ledger row yet. The next free number is 316.

| File | Ledger name | Applied (UTC) |
|---|---|---|
| `304_pac_attribution_coverage.sql` | `304_pac_attribution_coverage` | 2026-10-23 14:00 |
| `305_pac_attribution_bounded_rebuild_2024.sql` | `305_pac_attribution_bounded_rebuild_2024` | 2026-10-23 14:46 |
| `306_fec_senate_election_urls.sql` | `306_fec_senate_election_urls` | 2026-10-27 20:07 |
| `307_news_link_prune_archive.sql` | `307_news_link_prune_archive` | 2026-10-27 20:11 |
| `308_replace_dead_citation_urls.sql` | `308_replace_dead_citation_urls` | 2026-10-27 20:36 |
| `309_fara_per_country_rpcs.sql` | `309_fara_per_country_rpcs` | 2026-10-28 23:15 |
| `310_data_center_study_state_pages.sql` | `310_data_center_study_state_pages` | 2026-10-31 18:17 |
| `314_lock_20261023_backup_tables.sql` | `314_lock_20261023_backup_tables` | 2026-11-02 15:35 |
| `315_revoke_public_execute_on_compute_functions.sql` | `315_revoke_public_execute_on_compute_functions` | 2026-11-02 15:41 |

314 closes a hole 292, 294 and 297 left. Their six rollback copies
(`qpq_fix_20261023_elections_backup_election_results`, the three
`_tracker_pages_backup_*` tables and the two `_newsroom_backup_*` tables)
were made with `create table ... as select` and never had RLS turned on, so
the public anon key could read, change or empty them. 314 turns RLS on and
revokes every grant from anon and authenticated. The tables are kept: every
fix they back is still live, and the 292 copy is the only record of the
pre-292 `won` and `total_pac_money` values on 301 election rows. A backup
made with `create table ... as select` needs `enable row level security`
in the same block, as 299 and 301 do.

315 revokes EXECUTE from PUBLIC, anon and authenticated on the four
`*_compute` functions behind the policy-event spending, revolving door and
think tank payloads. The anon-callable wrappers fell back to them whenever
the cache read came back empty, and for anon it always did, because
`page_payload_cache` has RLS on and no policy. So every anonymous RPC call
ran the full computation. The pages call the wrappers through the service
role and are unchanged. Same pattern as 302: a new function is executable
by PUBLIC until revoked.

### 381–383: West Virginia (2026-12-07)

The West Virginia session (branch `claude/dc7-wv-cfrs`) numbered from main,
which ended at 380. The files stay off the PR branch and go to main on their
own.

| File | Status | Ledger name | Applied (UTC) |
|---|---|---|---|
| `381_wv_data_center_outcomes.sql` | applied with `supabase db query --linked -f` (51 KB, too long to retype through the connector); the CLI records no ledger row, so one was inserted by hand | `wv_data_center_outcomes` | 2026-12-07 15:37 |
| `382_data_center_study_west_virginia.sql` | applied with `apply_migration` after the owner's approval: adds `('wv_cfrs','WV','West Virginia')` to `get_data_center_study_compute` and FirstEnergy, AEP, Fundamental Data and Fidelis lines to `data_center_payer_family`; grants unchanged. `refresh_data_center_study_cache()` ran on its own at 19:01 | `data_center_study_west_virginia` | 2026-12-07 19:01 |
| `383_wv_utility_pac_rows.sql` | applied with `apply_migration`: 129 company-named rows moved to the AEP, FirstEnergy and Dominion PAC entities | `wv_utility_pac_rows` | 2026-12-07 15:30 |

381 was applied after 383; the order does not matter, since 381 adds
outcomes, edges and votes and 383 changes donor ids.

Another session applied `381a_own_committee_stage` at 15:34 the same day,
between these two. No file by that name was found in the open worktrees on
2026-12-07. If it reaches main as `381a_...`, it sits beside this 381 and
neither needs renaming; if it reaches main as a plain `381_...`, renumber
one of the two files and note the ledger name in its header. The next free
number after this session is 384.

## Ledger entries with no file anywhere on main

Applied from another checkout on 2026-09-23 (the PAC merge work the study
sessions numbered around). If the files turn up, they belong under these
numbers; do not reuse 152–156 for anything else.

| Ledger name | Applied (UTC) |
|---|---|
| `qpq_fix_20260923_remove_misattributed_disbursement_edges` | 2026-09-23 17:46 |
| `qpq_20260923_proximity_study_tables` | 2026-09-23 17:48 |
| `qpq_20260923_remove_load_staging` | 2026-09-23 18:28 |
| `152_pac_fec_ids_and_duplicate_merges` | 2026-09-23 22:23 |
| `153_trade_association_pac_merges` | 2026-09-23 22:26 |
| `154_instrument_of_neutral_wording` | 2026-09-23 22:28 |
| `156_fec_verbatim_spelling_notes` | 2026-09-23 23:33 |

## Numbers reserved by sessions still open on 2026-10-14

167–169 and 173–174 unused; 177–184 GA/NC session; 189–200 IN/AZ/TN session
(193 used so far); 201–204 federal follow-ups (201 used); 205 VA SCC. The
next free number for new work is 210.

## Checking this again

```bash
ls supabase/migrations | sed -E 's/^([0-9]+)_.*/\1/' | sort | uniq -d
```

lists every number two files share (075–079, 084, 090 and 149–151 are
older, pre-study duplicates and were left alone). Then compare the
connector's `list_migrations` output with the tables above; a new ledger
row whose name is not a file on main goes in the "not yet on main" table
until its branch merges.
