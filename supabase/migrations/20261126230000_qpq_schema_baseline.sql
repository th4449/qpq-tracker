-- QPQ Tracker application schema baseline for a fresh Supabase database.
-- Source: read-only catalog inspection on 2026-11-26, primary ledger
-- through 20261126225039 (360_firm_lines_with_unlinked_partner_lines).
-- Reconciled catalog fingerprint: e908c234118a9159efba0a675bd5cbfa (2050 statements).
-- The numbered migrations remain in supabase/migrations-archive for audit.
-- Production and existing databases require the documented ledger transition.

do $$
begin
  if exists (
    select from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      and not exists (
        select from pg_catalog.pg_depend d
        where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'
      )
  ) then
    raise exception 'QPQ baseline requires a blank public schema. Follow the migration-baseline rollout guide.';
  end if;
end;
$$;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

set local search_path to public, extensions, pg_catalog;
set local check_function_bodies to off;
grant usage on schema public to anon, authenticated, service_role;

-- Sequences

create sequence public.news_link_prune_archive_id_seq as bigint increment 1 minvalue 1 maxvalue 9223372036854775807 start 1 cache 1 no cycle;

create sequence public.qpq_fec_id_corrections_id_seq as bigint increment 1 minvalue 1 maxvalue 9223372036854775807 start 1 cache 1 no cycle;

-- Tables and column defaults

create table public._dedup_donor_txn_conflicts (conflict_id uuid);

create table public.anomalies (id uuid default gen_random_uuid() not null, algorithm text not null, severity text default 'medium'::text not null, title text not null, description text, entity_ids uuid[] default '{}'::uuid[], donation_ids uuid[] default '{}'::uuid[], relationship_ids uuid[] default '{}'::uuid[], outcome_ids uuid[] default '{}'::uuid[], score numeric(8,4) default 0, metadata jsonb default '{}'::jsonb, status text default 'new'::text not null, investigation_draft_id uuid, detected_at timestamp with time zone default now(), reviewed_at timestamp with time zone, reviewed_by text, created_at timestamp with time zone default now());

create table public.company_context_scores (company_entity_id uuid not null, ticker text, company_name text, context_score numeric default 0 not null, lobbying_income numeric default 0 not null, lobbying_reports bigint default 0 not null, contract_amount numeric default 0 not null, contract_count integer default 0 not null, components jsonb default '{}'::jsonb not null, computed_at timestamp with time zone default now() not null);

create table public.conduit_committees (fec_committee_id text not null, name text not null, committee_type text, basis text not null, verified_at date not null, source text);

create table public.conduit_reingest_targets (recipient_cmte text not null, conduit text not null, cycle integer not null, memo_rows bigint, memo_total numeric, processed boolean, recovered_rows integer, recovered_total numeric, processed_at timestamp with time zone);

create table public.contract_proximity_company_results (id uuid default gen_random_uuid() not null, study_run text not null, company_family text not null, recipient_id uuid, results jsonb not null, created_at timestamp with time zone default now() not null);

create table public.contract_proximity_pairs (id uuid default gen_random_uuid() not null, study_run text not null, company_family text not null, donor_type text not null, donor_name text, donor_fec_id text, recipient_fec_committee_id text, recipient_name text, recipient_kind text, member_bioguide text, donation_date date, donation_amount numeric(18,2), fec_image_number text, fec_sub_id text, action_date date, action_amount numeric(18,2), awarding_agency text, awarding_sub_agency text, award_id text, generated_internal_id text, modification_number text, action_type text, place_of_performance_state text, place_of_performance_district text, days_donation_minus_action integer, nexus_tier integer, nexus_basis text, chance_probability numeric, discretion integer, anomaly integer, review_tier text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.cron_cursors (pipeline text not null, cursor_data jsonb default '{}'::jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.cron_log (id uuid default gen_random_uuid() not null, pipeline text not null, success boolean not null, details jsonb default '{}'::jsonb, ran_at timestamp with time zone default now() not null);

create table public.crypto_anomaly_scores (id uuid default gen_random_uuid() not null, score_key text not null, asset_symbol text not null, asset_name text, issuer_entity_id uuid, event_id uuid not null, event_date date not null, window_start date, window_end date, score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, volume_score numeric, influence_score numeric, top_factor text, components jsonb default '{}'::jsonb not null, evidence jsonb default '{}'::jsonb not null, computed_at timestamp with time zone default now() not null);

create table public.crypto_asset_links (id uuid default gen_random_uuid() not null, entity_id uuid not null, asset_symbol text not null, link_type text not null, basis text, is_editorial_inference boolean default true not null, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.crypto_policy_events (id uuid default gen_random_uuid() not null, event_date date not null, announced_at timestamp with time zone, type text not null, title text not null, description text, affected_symbols text[] default '{}'::text[] not null, direction text, jurisdiction text, committee text, related_entity_ids uuid[] default '{}'::uuid[] not null, source_url text, policy_outcome_id uuid, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.data_center_study_cache (id integer default 1 not null, payload jsonb not null, refreshed_at timestamp with time zone default now() not null);

create table public.dc1_merge_pairs (dup_id uuid not null, canon_id uuid not null, dup_name text, dup_key text, reason text not null, created_at timestamp with time zone default now() not null, applied_at timestamp with time zone);

create table public.donations (id uuid default gen_random_uuid() not null, donor_id uuid not null, recipient_id uuid not null, amount numeric(15,2) not null, date date not null, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb default '{}'::jsonb not null, financial_sector_tags text[] default '{}'::text[] not null);

create table public.donations_dedup_backup_117 (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb, financial_sector_tags text[], dedup_rule text, backed_up_at timestamp with time zone);

create table public.donations_superseded (id uuid default gen_random_uuid() not null, donor_id uuid not null, recipient_id uuid not null, amount numeric(15,2) not null, date date not null, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb default '{}'::jsonb not null, financial_sector_tags text[] default '{}'::text[] not null, superseded_at timestamp with time zone default now() not null, superseded_reason text not null);

create table public.election_results (id uuid default gen_random_uuid() not null, candidate_entity_id uuid not null, election_year integer not null, election_type text default 'general'::text not null, office text not null, state text not null, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean default false, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb default '{}'::jsonb, created_at timestamp with time zone default now(), updated_at timestamp with time zone default now());

create table public.employer_giving (id bigint generated always as identity not null, employer text not null, sectors text[] not null, committee_id text not null, committee_name text, recipient_kind text not null, party text, cycle integer not null, amount numeric(14,2) not null, gifts integer not null, donors integer not null, source text default 'fec_bulk_indiv'::text not null, loaded_at timestamp with time zone default now() not null);

create table public.entities (id uuid default gen_random_uuid() not null, name text not null, type text not null, description text, external_ids jsonb default '{}'::jsonb not null, metadata jsonb default '{}'::jsonb not null, image_url text, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, sectors text[] default '{}'::text[] not null);

create table public.entity_profile_stats_cache (entity_id uuid not null, cycle_key text default 'all'::text not null, stats jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.entity_redirects (old_id uuid not null, new_id uuid not null, old_name text, reason text, created_at timestamp with time zone default now() not null);

create table public.entity_source_links (id uuid default gen_random_uuid() not null, entity_id uuid, donation_id uuid, outcome_id uuid, relationship_id uuid, source_id uuid not null, vote_id uuid, financial_transaction_id uuid, lobbying_filing_id uuid, policy_event_id uuid, policy_position_id uuid);

create table public.featured_stories (id uuid default gen_random_uuid() not null, slug text not null, case_study_entity_id uuid not null, hero text not null, act1_headline text not null, act1_body text not null, act2_headline text not null, act2_body text not null, act2_big_number_label text not null, act3_headline text not null, act3_body text not null, act3_bullets text[] default '{}'::text[] not null, act2_donor_entity_id uuid, act2_donor_relationship_filter text, act2_big_number_amount numeric(15,2), active_from date, active_until date, priority integer default 100 not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);

create table public.financial_sector_taxonomy (id uuid default gen_random_uuid() not null, slug text not null, label text not null, category text not null, description text, naics_codes text[] default '{}'::text[] not null, sic_codes text[] default '{}'::text[] not null, opensecrets_codes text[] default '{}'::text[] not null, entity_sector_slugs text[] default '{}'::text[] not null, lda_issue_codes text[] default '{}'::text[] not null, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.financial_transactions (id uuid default gen_random_uuid() not null, member_entity_id uuid not null, ticker text, asset_name text not null, transaction_type text not null, amount_range_low numeric(15,2), amount_range_high numeric(15,2), transaction_date date, disclosure_date date, chamber text, source_url text, metadata jsonb default '{}'::jsonb not null, dedup_key text);

create table public.financial_transactions_seed_backup (id uuid default gen_random_uuid() not null, member_entity_id uuid not null, ticker text, asset_name text not null, transaction_type text not null, amount_range_low numeric(15,2), amount_range_high numeric(15,2), transaction_date date, disclosure_date date, chamber text, source_url text, metadata jsonb default '{}'::jsonb not null, dedup_key text);

create table public.government_contract_actions (id uuid default gen_random_uuid() not null, recipient_id uuid not null, agency_id uuid, fiscal_year integer not null, action_date date not null, amount numeric(18,2) not null, award_id text not null, generated_internal_id text, transaction_internal_id bigint not null, modification_number text, award_type text, award_category text default 'contract'::text not null, description text, awarding_agency text, awarding_sub_agency text, funding_agency text, recipient_name_raw text, recipient_uei text, naics_code text, naics_description text, psc_code text, psc_description text, place_of_performance_state text, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.government_contract_transactions (id uuid default gen_random_uuid() not null, txn_key text not null, company_family text not null, recipient_id uuid, usaspending_recipient_id text, recipient_name_raw text, recipient_uei text, action_date date not null, amount numeric(18,2) not null, award_id text, generated_internal_id text, modification_number text, action_type text, award_type text, description text, awarding_agency text, awarding_sub_agency text, funding_agency text, naics_code text, psc_code text, place_of_performance_state text, place_of_performance_district text, is_award_event boolean default false not null, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.government_contract_years (id uuid default gen_random_uuid() not null, recipient_id uuid not null, fiscal_year integer not null, usaspending_recipient_id text not null, usaspending_recipient_name text, total_obligations numeric(18,2) default 0 not null, contract_obligations numeric(18,2) default 0 not null, grant_obligations numeric(18,2) default 0 not null, other_obligations numeric(18,2) default 0 not null, listed_action_count integer default 0 not null, listed_action_total numeric(18,2) default 0 not null, min_action_amount numeric(18,2), top_agencies jsonb default '[]'::jsonb not null, source_url text, fetched_at timestamp with time zone default now() not null);

create table public.government_contracts (id uuid default gen_random_uuid() not null, agency_id uuid, recipient_id uuid not null, amount numeric(15,2) not null, award_date date, end_date date, award_id text, award_type text, description text, funding_agency text, source_url text, cycle integer, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, generated_internal_id text);

create table public.government_contracts_archive_334 (id uuid default gen_random_uuid() not null, agency_id uuid, recipient_id uuid not null, amount numeric(15,2) not null, award_date date, end_date date, award_id text, award_type text, description text, funding_agency text, source_url text, cycle integer, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, generated_internal_id text, archived_at timestamp with time zone default now() not null, archived_reason text);

create table public.homepage_stats_cache (id integer default 1 not null, total_tracked_dollars numeric default 0 not null, total_donations bigint default 0 not null, updated_at timestamp with time zone default now() not null, total_relationships bigint default 0 not null, total_entities bigint default 0 not null, total_contracts bigint default 0 not null, total_votes bigint default 0 not null, total_outcomes bigint default 0 not null, total_fara bigint default 0 not null, person_donor_count bigint default 0 not null, person_donor_total numeric default 0 not null, top25_person_total numeric default 0 not null, lobbying_tracked_total numeric default 0 not null, lobbying_filing_count bigint default 0 not null);

create table public.insider_scores (id uuid default gen_random_uuid() not null, score_key text not null, insider_entity_id uuid, company_entity_id uuid, insider_name text, company_name text, ticker text, score numeric default 0 not null, trade_event_score numeric default 0 not null, context_score numeric default 0 not null, modifier_score numeric default 0 not null, top_factor text, flagged_trade_date date, components jsonb default '{}'::jsonb not null, evidence jsonb default '[]'::jsonb not null, computed_at timestamp with time zone default now() not null);

create table public.insider_trades (id uuid default gen_random_uuid() not null, dedup_key text not null, insider_entity_id uuid, company_entity_id uuid, insider_name text not null, company_name text, ticker text, insider_role text, is_officer boolean, is_director boolean, is_ten_percent_owner boolean, transaction_type text, transaction_code text, security_type text, shares numeric, price_per_share numeric, transaction_value numeric, shares_owned_after numeric, is_plan_10b5_1 boolean, transaction_date date, disclosure_date date, accession_no text, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);

create table public.investigation_drafts (id uuid default gen_random_uuid() not null, title text not null, slug text, status text default 'draft'::text not null, anomaly_ids uuid[] default '{}'::uuid[], entity_ids uuid[] default '{}'::uuid[], summary text, methodology text, created_at timestamp with time zone default now(), updated_at timestamp with time zone default now());

create table public.jfc256_b_pairs (jfc_cid text, recipient_cid text, cycle integer, fec_total numeric, stored_amt numeric, stored_n bigint, done boolean, recipient_id uuid, loaded_n integer, loaded_amt numeric, fec_lines_amt numeric);

create table public.jfc256_committees (cid text not null, name text, cycles integer[]);

create table public.jfc256_jobs (cid text not null, cycle integer not null, line text not null, fec_count integer, done boolean default false, min_amount numeric);

create table public.jfc256_lines (sub_id text not null, cid text, cycle integer, form text, line text, receipt_type text, receipt_text text, memo_code text, transaction_id text, back_reference_transaction_id text, entity_type text, contributor_name text, contributor_committee_id text, amount numeric, image_number text, stored boolean);

create table public.jfc256_memo_a (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), parent_sub text, receipt_type text, chunk integer);

create table public.jfc256_memo_b (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), receipt_type text, jfc_cid text, eligible boolean default false, chunk integer);

create table public.jfc256_transfer_jobs (jfc_cid text not null, cycle integer not null, done boolean default false);

create table public.jfc256_transfers (jfc_cid text not null, cycle integer not null, recipient_cid text not null, recipient_name text, total numeric);

create table public.lda_lobbyist_positions (id uuid default gen_random_uuid() not null, filing_uuid text not null, filing_year integer not null, filing_period text, filing_type text, dt_posted timestamp with time zone, filing_document_url text, registrant_id integer, registrant_name text, client_id integer, client_name text, lobbyist_id integer not null, lobbyist_name text not null, covered_position text not null, issue_codes text[] default '{}'::text[] not null, income numeric(14,2), expenses numeric(14,2), imported_at timestamp with time zone default now() not null);

create table public.lda_sweep_progress (filing_year integer not null, next_page integer default 1 not null, total_pages integer, total_filings integer, completed_at timestamp with time zone, updated_at timestamp with time zone default now() not null);

create table public.leaderboard_cache (category text not null, entity_id uuid not null, entity_name text not null, entity_type text not null, total_amount numeric not null, rank integer not null, updated_at timestamp with time zone default now(), ie_support numeric default 0 not null, ie_oppose numeric default 0 not null);

create table public.leaderboard_panel_cache (panel text not null, payload jsonb default '[]'::jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.littlesis_crosswalk_overrides (id uuid default gen_random_uuid() not null, littlesis_id integer not null, entity_id uuid, similarity real, confirmed boolean, reviewed_at timestamp with time zone, reviewed_by text default 'system'::text, notes text, created_at timestamp with time zone default now());

create table public.littlesis_entities (littlesis_id integer not null, name text not null, primary_ext text, blurb text, summary text, website text, aliases jsonb default '[]'::jsonb, types jsonb default '[]'::jsonb, external_links jsonb default '{}'::jsonb, raw_data jsonb default '{}'::jsonb, updated_at timestamp with time zone default now());

create table public.littlesis_relationships (littlesis_rel_id integer not null, entity1_id integer not null, entity2_id integer not null, category_id integer not null, description1 text, description2 text, amount numeric(15,2), start_date text, end_date text, is_current boolean, raw_data jsonb default '{}'::jsonb, updated_at timestamp with time zone default now());

create table public.lobbying_filings (id uuid default gen_random_uuid() not null, registrant_entity_id uuid, client_entity_id uuid, filing_type text, filing_year integer, filing_period text, amount numeric(15,2), issue_area_codes text[] default '{}'::text[] not null, specific_issues text, bills_referenced text[] default '{}'::text[] not null, lobbyists jsonb default '[]'::jsonb not null, source_url text, filing_uuid text, metadata jsonb default '{}'::jsonb not null, financial_sector_tags text[] default '{}'::text[] not null);

create table public.lobbyview_bill_activity (bill_number text not null, congress_number integer not null, client_count integer not null, registrant_count integer not null, report_count integer not null, top_clients text[] default '{}'::text[] not null, refreshed_at timestamp with time zone default now() not null);

create table public.lobbyview_bills (id uuid default gen_random_uuid() not null, report_uuid text not null, bill_number text not null, congress_number integer not null, client_name text, registrant_name text, imported_at timestamp with time zone default now());

create table public.lobbyview_issues (id uuid default gen_random_uuid() not null, report_uuid text not null, general_issue_code text not null, specific_issue text, imported_at timestamp with time zone default now());

create table public.lobbyview_lobbyists (id uuid default gen_random_uuid() not null, lobbyist_id text, lobbyist_name text not null, report_uuid text, registrant_id text, registrant_name text, government_entity text, covered_position text, is_former_official boolean default false, imported_at timestamp with time zone default now());

create table public.lobbyview_manual_links (entity_id uuid not null, client_name text not null, note text, created_at timestamp with time zone default now() not null);

create table public.lobbyview_reports (id uuid default gen_random_uuid() not null, report_uuid text not null, registrant_name text not null, registrant_id text, client_name text not null, client_id text, income numeric(14,2), expenses numeric(14,2), filing_year integer not null, filing_period text, is_amendment boolean default false, filing_type text, government_entities text[], imported_at timestamp with time zone default now());

create table public.nc255_lines (sub_id text not null, cid text, cycle integer, form text, line text, receipt_type text, receipt_text text, amount numeric, decision text);

create table public.news_articles (id uuid default gen_random_uuid() not null, url text not null, title text default ''::text not null, source_domain text, published_at timestamp with time zone, entity_ids uuid[] default '{}'::uuid[], tone_score numeric(6,2), themes text[] default '{}'::text[], language text default 'English'::text, source_api text default 'gdelt'::text, imported_at timestamp with time zone default now());

create table public.news_events (id uuid default gen_random_uuid() not null, headline text not null, description text, url text, event_date date not null, event_time timestamp with time zone, category text default 'news'::text not null, sectors text[] default '{}'::text[], tickers text[] default '{}'::text[], entity_id uuid, significance integer default 3, source text, source_id uuid, created_at timestamp with time zone default now(), updated_at timestamp with time zone default now());

create table public.news_link_prune_archive (id bigint default nextval('public.news_link_prune_archive_id_seq'::regclass) not null, source_table text not null, row_id text not null, url text not null, http_status text not null, row_data jsonb not null, pruned_at timestamp with time zone default now() not null);

create table public.news_watchlist (id uuid default gen_random_uuid() not null, entity_id uuid not null, search_terms text[] default '{}'::text[] not null, is_active boolean default true, last_checked timestamp with time zone, created_at timestamp with time zone default now());

create table public.pac_attribution (id uuid default gen_random_uuid() not null, origin_entity_id uuid not null, terminal_entity_id uuid not null, attributed_amount numeric(15,2) not null, path jsonb default '[]'::jsonb not null, hop_count integer default 0 not null, cycle integer not null, cross_cycle boolean default false not null, confidence text default 'medium'::text not null, terminal_transaction_type text, support_oppose text, created_at timestamp with time zone default now() not null, floor_amount numeric, date_ordered boolean default true);

create table public.pac_attribution_conservation_backup_122 (id uuid default gen_random_uuid() not null, origin_entity_id uuid not null, terminal_entity_id uuid not null, attributed_amount numeric(15,2) not null, path jsonb default '[]'::jsonb not null, hop_count integer default 0 not null, cycle integer not null, cross_cycle boolean default false not null, confidence text default 'medium'::text not null, terminal_transaction_type text, support_oppose text, created_at timestamp with time zone default now() not null, floor_amount numeric, date_ordered boolean default true);

create table public.pac_attribution_coverage (id uuid default gen_random_uuid() not null, cycle integer not null, terminal_entity_id uuid not null, at_entity_id uuid not null, small_origin_amount numeric default 0 not null, small_origin_lines integer default 0 not null, budget_trimmed_amount numeric default 0 not null, below_min_amount numeric default 0 not null, under_ingested_amount numeric default 0 not null, no_inflow_amount numeric default 0 not null, created_at timestamp with time zone default now() not null);

create table public.pac_attribution_coverage_backup_122 (id uuid, origin_entity_id uuid, terminal_entity_id uuid, attributed_amount numeric(15,2), path jsonb, hop_count integer, cycle integer, cross_cycle boolean, confidence text, terminal_transaction_type text, support_oppose text, created_at timestamp with time zone, floor_amount numeric, date_ordered boolean);

create table public.pac_attribution_underingested_122 (id uuid, name text, inflow numeric, outflow numeric, outflow_over_inflow numeric);

create table public.page_payload_cache (key text not null, payload jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.policy_events (id uuid default gen_random_uuid() not null, slug text not null, event_type text not null, regulator text not null, title text not null, event_date date, comment_period_start date, comment_period_end date, docket_or_bill_id text, official_url text, plain_language_summary text, taxonomy_slugs text[] default '{}'::text[] not null, lda_issue_codes text[] default '{}'::text[] not null, outcome_id uuid, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, spending_cache jsonb);

create table public.policy_outcomes (id uuid default gen_random_uuid() not null, title text not null, description text, type text, date date, status text, official_url text, metadata jsonb default '{}'::jsonb not null, sectors text[] default '{}'::text[] not null);

create table public.policy_positions (id uuid default gen_random_uuid() not null, policy_event_id uuid not null, entity_id uuid not null, "position" text not null, evidence_type text not null, evidence_url text not null, evidence_date date, taxonomy_slug text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null);

create table public.qpq_archive_20261023_keyword_lobbied_for (id uuid not null, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text, archived_reason text);

create table public.qpq_archive_20261023_merge_election_results (id uuid not null, candidate_entity_id uuid, election_year integer, election_type text, office text, state text, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone, archived_reason text);

create table public.qpq_committee_exclusions (entity_id uuid not null, reason text not null, pac_share numeric, pac_donors integer, computed_at timestamp with time zone default now() not null);

create table public.qpq_fec_id_corrections (id bigint default nextval('public.qpq_fec_id_corrections_id_seq'::regclass) not null, tag text not null, duplicate_id uuid not null, duplicate_name text, earlier_fec_id text, current_fec_id text, target_id uuid, action text not null, detail jsonb, created_at timestamp with time zone default now() not null);

create table public.qpq_fec_id_plan (tag text not null, dup uuid not null, f_id text not null, t_id text not null, keep integer[] default '{}'::integer[] not null, same_f boolean default true not null);

create table public.qpq_fix_20260923_merge_backup_donations (backed_up_at timestamp with time zone, id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb, financial_sector_tags text[]);

create table public.qpq_fix_20260923_merge_backup_entities (backed_up_at timestamp with time zone, id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_20260923_merge_backup_relationships (backed_up_at timestamp with time zone, id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20260923_misattributed_edges_backup (id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text, backed_up_at timestamp with time zone);

create table public.qpq_fix_20260923_wording_backup_relationships (backed_up_at timestamp with time zone, id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20261023_990_grants_backup_relationships (id uuid not null, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20261023_agency_types_backup_entities (id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links (id uuid, entity_id uuid, asset_symbol text, link_type text, basis text, is_editorial_inference boolean, source_url text, metadata jsonb, created_at timestamp with time zone);

create table public.qpq_fix_20261023_election_relinks (row_id uuid not null, fec_id text not null, target uuid not null, target_name text not null, fec_name text not null);

create table public.qpq_fix_20261023_elections_backup_election_results (id uuid, candidate_entity_id uuid, election_year integer, election_type text, office text, state text, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_fara_country_backup_entities (id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_20261023_featured_stories_backup_featured_stories (id uuid, slug text, case_study_entity_id uuid, hero text, act1_headline text, act1_body text, act2_headline text, act2_body text, act2_big_number_label text, act3_headline text, act3_body text, act3_bullets text[], act2_donor_entity_id uuid, act2_donor_relationship_filter text, act2_big_number_amount numeric(15,2), active_from date, active_until date, priority integer, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_fec_principal_designations (fec_committee_id text not null, fec_candidate_id text not null, designation text default 'P'::text not null, source text default 'api.open.fec.gov/v1/committees/ (batched committee_id lookups, 2026-10-23)'::text not null);

create table public.qpq_fix_20261023_function_backup (fn text, args text, definition text, saved_at timestamp with time zone default now());

create table public.qpq_fix_20261023_ie_support_oppose_backup_donations (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb, financial_sector_tags text[]);

create table public.qpq_fix_20261023_ie_support_oppose_fec (donation_id uuid not null, indicator text not null, source text not null, fec_sub_id text not null);

create table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links (id uuid, entity_id uuid, donation_id uuid, outcome_id uuid, relationship_id uuid, source_id uuid, vote_id uuid, financial_transaction_id uuid, lobbying_filing_id uuid, policy_event_id uuid, policy_position_id uuid);

create table public.qpq_fix_20261023_kw_candidates (id uuid, src text, term text, po_type text, po_id uuid, filing_found boolean, filing_names_rule boolean);

create table public.qpq_fix_20261023_merge_er_collisions (dup_row uuid, keep_row uuid, dup uuid, canon uuid);

create table public.qpq_fix_20261023_merge_log (n integer not null, dup uuid, canon uuid, result jsonb, merged_at timestamp with time zone default now());

create table public.qpq_fix_20261023_merge_pairs (n integer not null, dup uuid not null, canon uuid not null, reason text not null);

create table public.qpq_fix_20261023_merges_backup_crypto_asset_links (id uuid, entity_id uuid, asset_symbol text, link_type text, basis text, is_editorial_inference boolean, source_url text, metadata jsonb, created_at timestamp with time zone);

create table public.qpq_fix_20261023_merges_backup_donations (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb, financial_sector_tags text[]);

create table public.qpq_fix_20261023_merges_backup_election_results (id uuid, candidate_entity_id uuid, election_year integer, election_type text, office text, state text, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_merges_backup_entities (id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_20261023_merges_backup_entity_source_links (id uuid, entity_id uuid, donation_id uuid, outcome_id uuid, relationship_id uuid, source_id uuid, vote_id uuid, financial_transaction_id uuid, lobbying_filing_id uuid, policy_event_id uuid, policy_position_id uuid);

create table public.qpq_fix_20261023_merges_backup_lobbying_filings (id uuid, registrant_entity_id uuid, client_entity_id uuid, filing_type text, filing_year integer, filing_period text, amount numeric(15,2), issue_area_codes text[], specific_issues text, bills_referenced text[], lobbyists jsonb, source_url text, filing_uuid text, metadata jsonb, financial_sector_tags text[]);

create table public.qpq_fix_20261023_merges_backup_news_watchlist (id uuid, entity_id uuid, search_terms text[], is_active boolean, last_checked timestamp with time zone, created_at timestamp with time zone);

create table public.qpq_fix_20261023_merges_backup_pac_attribution (id uuid, origin_entity_id uuid, terminal_entity_id uuid, attributed_amount numeric(15,2), path jsonb, hop_count integer, cycle integer, cross_cycle boolean, confidence text, terminal_transaction_type text, support_oppose text, created_at timestamp with time zone, floor_amount numeric, date_ordered boolean);

create table public.qpq_fix_20261023_merges_backup_relationships (id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20261023_newsroom_backup_donations (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb, financial_sector_tags text[]);

create table public.qpq_fix_20261023_newsroom_backup_relationships (id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20261023_principal_links (cmte uuid, fec_cmte text, pid uuid, cids text, dsource text);

create table public.qpq_fix_20261023_rebuild_backup_pac_attribution (id uuid, origin_entity_id uuid, terminal_entity_id uuid, attributed_amount numeric(15,2), path jsonb, hop_count integer, cycle integer, cross_cycle boolean, confidence text, terminal_transaction_type text, support_oppose text, created_at timestamp with time zone, floor_amount numeric, date_ordered boolean);

create table public.qpq_fix_20261023_results_backup_election_results (id uuid, candidate_entity_id uuid, election_year integer, election_type text, office text, state text, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores (id uuid, score_key text, asset_symbol text, asset_name text, issuer_entity_id uuid, event_id uuid, event_date date, window_start date, window_end date, score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, volume_score numeric, influence_score numeric, top_factor text, components jsonb, evidence jsonb, computed_at timestamp with time zone);

create table public.qpq_fix_20261023_sector_plan (entity_id uuid not null, remove text[] not null, reason text not null);

create table public.qpq_fix_20261023_sectors_backup_entities (id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_20261023_state_codes (name text not null, code text not null);

create table public.qpq_fix_20261023_state_name_collisions (id uuid, state text, code text, existing_code_row_id uuid);

create table public.qpq_fix_20261023_state_names_backup_election_results (id uuid, candidate_entity_id uuid, election_year integer, election_type text, office text, state text, district text, won boolean, vote_count integer, vote_percentage numeric(5,2), margin_of_victory numeric(5,2), opponent_name text, opponent_party text, party text, incumbent boolean, fec_candidate_id text, fec_election_id text, total_raised numeric, total_pac_money numeric, total_individual numeric, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_tracker_pages_backup_insider_trades (id uuid, dedup_key text, insider_entity_id uuid, company_entity_id uuid, insider_name text, company_name text, ticker text, insider_role text, is_officer boolean, is_director boolean, is_ten_percent_owner boolean, transaction_type text, transaction_code text, security_type text, shares numeric, price_per_share numeric, transaction_value numeric, shares_owned_after numeric, is_plan_10b5_1 boolean, transaction_date date, disclosure_date date, accession_no text, source_url text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);

create table public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes (id uuid, title text, description text, type text, date date, status text, official_url text, metadata jsonb, sectors text[]);

create table public.qpq_fix_20261023_tracker_pages_backup_relationships (id uuid, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text);

create table public.qpq_fix_20261023_trump_coin_backup_entities (id uuid, name text, type text, description text, external_ids jsonb, metadata jsonb, image_url text, created_at timestamp with time zone, updated_at timestamp with time zone, sectors text[]);

create table public.qpq_fix_322_winred_memo (id uuid not null, recipient_id uuid, amount numeric(15,2));

create table public.qpq_fix_322_winred_recips (rid uuid, winred numeric, n bigint, fec numeric, other numeric);

create table public.qpq_fix_327_left_in_place (id uuid not null, side text, old_entity uuid, new_entity uuid, reason text);

create table public.qpq_fix_327_misattached (id uuid not null, side text not null, old_entity uuid not null, new_entity uuid not null, basis text not null, moved_at timestamp with time zone);

create table public.qpq_fix_327_relationships (id uuid not null, rt text, wrong_e uuid, right_e uuid, other_e uuid, wrong_is_target boolean);

create table public.qpq_fix_328_actblue_memo (id uuid not null, recipient_id uuid, amount numeric(15,2));

create table public.qpq_fix_328_actblue_recips (rid uuid not null, actblue numeric, n bigint, fec numeric, other numeric, cid text, fec_receipts numeric, fec_unitemized numeric, name text);

create table public.qpq_fix_328_api_memo_recips (rid uuid, name text, cid text, fec_receipts numeric, fec_unitemized numeric, counted_now numeric, memo_countable_now numeric, memo_countable_n bigint, api_amt numeric, api_n bigint, earlier_set_aside_amt numeric, earlier_set_aside_n bigint);

create table public.qpq_fix_328_api_recips (cid text not null, rid uuid, name text, ind_n bigint, ind_amt numeric, counted_all numeric, fec_receipts numeric, fec_unitemized numeric, fetched_at timestamp with time zone, lines_read integer, memo_lines integer);

create table public.qpq_fix_328_capped_recips (rid uuid, cid text, name text, fec_receipts numeric, fec_unitemized numeric, counted_now numeric, memo_countable_now numeric, memo_countable_n bigint, lookup_n bigint, prev_n bigint, prev_amt numeric);

create table public.qpq_fix_328_capped_rows (id uuid not null, cid text, amount numeric(15,2), date date, sub_id text, type text, looked_up_at timestamp with time zone);

create table public.qpq_fix_328_memo_lines (sub_id text not null, transaction_tp text, entity_tp text, cmte_id text, other_id text, amndt_ind text, memo_text text);

create table public.qpq_fix_328_memo_recips (rid uuid not null, name text, cid text, memo_n bigint, memo_amt numeric, fec_receipts numeric, fec_unitemized numeric, counted_all numeric);

create table public.qpq_fix_328_memo_rows (id uuid not null, recipient_id uuid, donor_id uuid, amount numeric(15,2), date date, cycle integer, transaction_tp text, entity_tp text, memo_text text, was_countable boolean, memo_source text, decision text, basis text);

create table public.qpq_fix_328_rerun (cid text);

create table public.qpq_fix_328_touched (eid uuid);

create table public.qpq_fix_328_touched_api (eid uuid not null);

create table public.qpq_fix_328_unmatched (id uuid not null);

create table public.qpq_fix_328_unmatched_recips (rid uuid not null, ind_n bigint, ind_amt numeric, n bigint, counted_all numeric, fec_receipts numeric, fec_unitemized numeric, cid text, name text);

create table public.qpq_fix_336_superseded_flag_backup (id uuid, metadata jsonb, backed_up_at timestamp with time zone);

create table public.qpq_fix_recon_20261121 (fec text, id uuid, name text, type text, given numeric, ie numeric, received numeric);

create table public.qpq_identity_repair_20261020 (donation_id uuid not null, side text not null, source text not null, old_entity_id uuid not null, new_entity_id uuid not null, reason text not null, moved_at timestamp with time zone default now() not null);

create table public.qpq_memo_backref_stage (donation_id uuid not null, sub_id text not null, committee_id text, cycle text, txn text, back_reference text, back_reference_schedule text, found boolean, checked_at timestamp with time zone, purpose text default 'back_reference'::text not null, memo_code text, receipt_type text, line_number text, memo_text text, amount numeric);

create table public.qpq_memo_sort_candidates (run_at timestamp with time zone not null, tag text not null, applied boolean not null, donation_id uuid not null, kind text not null, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid);

create table public.qpq_merge_removed_relationships (id uuid default gen_random_uuid() not null, source_entity_id uuid not null, target_entity_id uuid, target_outcome_id uuid, relationship_type text not null, description text, date date, source_url text, metadata jsonb default '{}'::jsonb not null, evidence_type text default 'sector_inference'::text, removed_at timestamp with time zone default now() not null, merge_reason text, duplicate_of uuid, removed_from uuid);

create table public.qpq_proof_removed_donations (id uuid default gen_random_uuid() not null, donor_id uuid not null, recipient_id uuid not null, amount numeric(15,2) not null, date date not null, fec_filing_id text, cycle integer, type text, source_url text, metadata jsonb default '{}'::jsonb not null, financial_sector_tags text[] default '{}'::text[] not null, removed_reason text, kept_id uuid, removed_at timestamp with time zone default now());

create table public.qpq_repeated_rows_log (donation_id uuid not null, kind text not null, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid, tag text not null, created_at timestamp with time zone default now() not null);

create table public.qpq_tx_tec_backup_20261020_donations (id uuid, donor_id uuid, recipient_id uuid, amount numeric(15,2), date date, type text, metadata jsonb, backed_up_at timestamp with time zone);

create table public.qpq_tx_tec_backup_20261020_entities (id uuid, name text, type text, description text, sectors text[], external_ids jsonb, metadata jsonb, backed_up_at timestamp with time zone);

create table public.qpq_vote_identity_fix_20261103 (table_name text not null, row_id uuid not null, old_entity_id uuid not null, new_entity_id uuid not null, moved_at timestamp with time zone);

create table public.relationships (id uuid default gen_random_uuid() not null, source_entity_id uuid not null, target_entity_id uuid, target_outcome_id uuid, relationship_type text not null, description text, date date, source_url text, metadata jsonb default '{}'::jsonb not null, evidence_type text default 'sector_inference'::text);

create table public.relationships_archive_323 (id uuid not null, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text, archived_at timestamp with time zone, archived_reason text);

create table public.relationships_archive_333 (id uuid not null, source_entity_id uuid, target_entity_id uuid, target_outcome_id uuid, relationship_type text, description text, date date, source_url text, metadata jsonb, evidence_type text, archived_at timestamp with time zone, archived_reason text);

create table public.schedule_i_staging (id uuid default gen_random_uuid() not null, grantor_entity_id uuid, grantor_ein text, grantee_name text, grantee_ein text, amount numeric, cash_amount numeric, non_cash_amount numeric, purpose text, irc_section text, state text, tax_year text, irs_object_id text, status text default 'pending'::text, created_at timestamp with time zone default now());

create table public.search_queries (id uuid default gen_random_uuid() not null, query text, sector text, entity_results integer, outcome_results integer, searched_at timestamp with time zone default now() not null);

create table public.sector_page_cache (sector_slug text not null, entity_count bigint default 0 not null, outcome_count bigint default 0 not null, total_donations numeric default 0 not null, total_connections bigint default 0 not null, top_entities jsonb default '[]'::jsonb not null, outcomes jsonb default '[]'::jsonb not null, type_counts jsonb default '{}'::jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.sector_stats_cache (sector text not null, total_amount numeric default 0 not null, candidate_count bigint default 0 not null, won_count bigint default 0 not null, lost_count bigint default 0 not null, top_pacs jsonb default '[]'::jsonb not null, updated_at timestamp with time zone default now() not null, direct_to_candidates numeric default 0 not null, direct_to_committees numeric default 0 not null, ie_support numeric default 0 not null, ie_oppose numeric default 0 not null, ie_unspecified numeric default 0 not null, backed_2024 bigint default 0 not null, results_2024 bigint default 0 not null, opposed_only_2024 bigint default 0 not null, opposed_only_lost_2024 bigint default 0 not null);

create table public.security_prices (ticker text not null, price_date date not null, close numeric, adj_close numeric, volume numeric, source text default 'fmp'::text not null, created_at timestamp with time zone default now() not null);

create table public.sources (id uuid default gen_random_uuid() not null, title text not null, url text not null, publication text, date date, type text, extracted_entities jsonb default '{}'::jsonb not null);

create table public.stock_holdings (id uuid default gen_random_uuid() not null, member_entity_id uuid not null, company_entity_id uuid not null, ticker text, asset_name text not null, holding_type text default 'stock'::text not null, estimated_value_low numeric(15,2), estimated_value_high numeric(15,2), last_transaction_date date, last_disclosure_date date, transaction_count integer default 0 not null, net_position text default 'long'::text not null, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null);

create table public.stock_holdings_seed_backup (id uuid default gen_random_uuid() not null, member_entity_id uuid not null, company_entity_id uuid not null, ticker text, asset_name text not null, holding_type text default 'stock'::text not null, estimated_value_low numeric(15,2), estimated_value_high numeric(15,2), last_transaction_date date, last_disclosure_date date, transaction_count integer default 0 not null, net_position text default 'long'::text not null, source_url text, metadata jsonb default '{}'::jsonb not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, archived_at timestamp with time zone default now() not null, archived_reason text);

create table public.trump_inc_cache (id integer not null, payload jsonb not null, updated_at timestamp with time zone default now() not null);

create table public.votes (id uuid default gen_random_uuid() not null, member_entity_id uuid not null, outcome_id uuid not null, chamber text not null, congress integer not null, session integer, roll_number integer not null, vote_position text not null, vote_date date, source_url text, metadata jsonb default '{}'::jsonb not null);

alter sequence public.news_link_prune_archive_id_seq owned by public.news_link_prune_archive.id;
alter sequence public.qpq_fec_id_corrections_id_seq owned by public.qpq_fec_id_corrections.id;

-- Routines

CREATE OR REPLACE FUNCTION public.aggregate_pac_donation_totals(pac_ids uuid[])
 RETURNS TABLE(entity_id uuid, total_inflows numeric, total_outflows numeric)
 LANGUAGE sql
 STABLE
AS $function$
  WITH pacs AS (
    SELECT unnest(pac_ids) AS id
  ),
  inflows AS (
    SELECT d.recipient_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.recipient_id = ANY(pac_ids)
    GROUP BY d.recipient_id
  ),
  outflows AS (
    SELECT d.donor_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.donor_id = ANY(pac_ids)
    GROUP BY d.donor_id
  )
  SELECT
    p.id AS entity_id,
    COALESCE(i.total, 0) AS total_inflows,
    COALESCE(o.total, 0) AS total_outflows
  FROM pacs p
  LEFT JOIN inflows i ON i.id = p.id
  LEFT JOIN outflows o ON o.id = p.id;
$function$;

CREATE OR REPLACE FUNCTION public.aggregate_pac_donation_totals(pac_ids uuid[], p_cycle integer DEFAULT NULL::integer)
 RETURNS TABLE(entity_id uuid, total_inflows numeric, total_outflows numeric)
 LANGUAGE sql
 STABLE
AS $function$
  WITH pacs AS (
    SELECT unnest(pac_ids) AS id
  ),
  inflows AS (
    SELECT d.recipient_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.recipient_id = ANY(pac_ids)
      AND (p_cycle IS NULL OR d.cycle = p_cycle)
    GROUP BY d.recipient_id
  ),
  outflows AS (
    SELECT d.donor_id AS id, SUM(d.amount) AS total
    FROM donations d
    WHERE d.donor_id = ANY(pac_ids)
      AND (p_cycle IS NULL OR d.cycle = p_cycle)
    GROUP BY d.donor_id
  )
  SELECT
    p.id AS entity_id,
    COALESCE(i.total, 0) AS total_inflows,
    COALESCE(o.total, 0) AS total_outflows
  FROM pacs p
  LEFT JOIN inflows i ON i.id = p.id
  LEFT JOIN outflows o ON o.id = p.id;
$function$;

CREATE OR REPLACE FUNCTION public.anomaly_dedup_key(p_algorithm text, p_entity_ids uuid[], p_outcome_ids uuid[], p_metadata jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select p_algorithm || ':' || case p_algorithm
    when 'lobbying_outcome' then coalesce((
      select string_agg(v, ',' order by v) from (
        select p_outcome_ids[1]::text as v where p_outcome_ids[1] is not null
        union all
        select e::text from unnest(p_entity_ids[1:3]) e
      ) s), '')
    when 'sector_concentration' then
      coalesce(p_entity_ids[1]::text, '') || ',' || coalesce(p_metadata->>'sector', '')
    else coalesce((select string_agg(e::text, ',' order by e::text) from unnest(p_entity_ids) e), '')
  end
$function$;

CREATE OR REPLACE FUNCTION public.anomaly_severity(p_score numeric)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_score >= 0.9 then 'critical'
    when p_score >= 0.7 then 'high'
    when p_score >= 0.4 then 'medium'
    else 'low'
  end
$function$;

CREATE OR REPLACE FUNCTION public.data_center_payer_family(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when n like '%google%' or n like '%alphabet%' then 'Google'
    when n like '%amazon%' then 'Amazon'
    when n like '%meta platforms%' or n like '%facebook%' then 'Meta'
    when n like '%microsoft%' then 'Microsoft'
    when n like '%oracle%' then 'Oracle'
    when n like '%tesla%' then 'Tesla'
    when n like '%dominion%' then 'Dominion Energy'
    when n like '%duke energy%' then 'Duke Energy'
    when n like '%american electric power%' or n like '%indiana michigan power%' or n like 'aep %' then 'AEP'
    when n like '%entergy%' or n like '%enpac%' then 'Entergy'
    when n like '%georgia power%' or n like '%southern company%' then 'Southern Company / Georgia Power'
    when n like 'pg&e%' or n like '%pacific gas%' or n like '%we power california%' then 'PG&E'
    when n like '%edison international%' or n like '%southern california edison%' then 'Edison International'
    when n like '%sempra%' then 'Sempra'
    when n like '%xcel%' then 'Xcel Energy'
    when n like '%dte energy%' then 'DTE Energy'
    when n like '%cms energy%' or n like '%consumers energy%' then 'CMS / Consumers Energy'
    when n like '%ameren%' then 'Ameren'
    when n like '%commonwealth edison%' or n like '%comed%' or n like '%peco%' or n like '%exelon%' then 'Exelon (ComEd, PECO)'
    when n like '%constellation%' then 'Constellation Energy'
    when n like '%ppl corp%' then 'PPL'
    when n like '%nextera%' then 'NextEra'
    when n like '%vistra%' then 'Vistra'
    when n like 'nrg %' or n like 'nrg,%' then 'NRG Energy'
    when n like '%oncor%' then 'Oncor'
    when n like '%centerpoint%' then 'CenterPoint Energy'
    when n like '%cleco%' then 'Cleco'
    when n like '%nisource%' or n like '%nipsco%' or n like '%northern indiana public service%' then 'NiSource / NIPSCO'
    when n like '%wec energy%' then 'WEC Energy Group'
    when n like '%alliant%' then 'Alliant Energy'
    when n like '%madison gas%' then 'Madison Gas & Electric'
    when n like '%portland general%' then 'Portland General Electric'
    when n like '%pacificorp%' then 'PacifiCorp'
    when n like '%arizona public service%' or n like '%pinnacle west%' then 'APS / Pinnacle West'
    when n like '%salt river project%' then 'Salt River Project'
    when n like '%allete%' or n like '%minnesota power%' then 'ALLETE (Minnesota Power)'
    when n like '%great river%' then 'Great River Energy'
    when n like '%ottertail%' or n like '%otter tail%' then 'Otter Tail Power'
    when n like '%itc holdings%' then 'ITC Holdings'
    when n like '%energy transfer%' then 'Energy Transfer'
    when n like '%el paso electric%' then 'El Paso Electric'
    when n like '%midamerican%' then 'MidAmerican Energy'
    when n like '%umatilla%' then 'Umatilla Electric Cooperative'
    when n like '%gas south%' then 'Gas South'
    when n like '%troutman%' then 'Troutman Pepper Locke'
    when n like 'switch%' or n like '%georgia digital infrastructure%' then 'Switch'
    when n like '%qts%' then 'QTS Data Centers'
    when n like '%digital realty%' then 'Digital Realty'
    when n like '%data center coalition%' then 'Data Center Coalition'
    when n like '%cloud hq%' or n like '%cloudhq%' then 'CloudHQ'
    when n like '%vantage%' then 'Vantage Data Centers'
    when n like '%stack infrastructure%' then 'STACK Infrastructure'
    when n like '%lifeline data%' then 'Lifeline Data Centers'
    when n like '%skybox%' then 'Skybox Datacenters'
    when n like '%crow holdings%' then 'Crow Holdings'
    when n like '%black mountain%' then 'Black Mountain Power'
    when n like '%bernhard%' then 'Bernhard Capital Partners'
    when n like '%walbridge%' then 'Walbridge'
    when n like '%kiewit%' then 'Kiewit'
    when n like '%burns & mcdonnell%' then 'Burns & McDonnell'
    when n like '%cozen%' then 'Cozen O''Connor'
    when n like '%georgia utility contractors%' then 'Georgia Utility Contractors Association'
    when n like '%regulators roundtable%' then 'Regulators Roundtable PAC'
    else p_name end
  from (select lower(p_name) n) x;
$function$;

CREATE OR REPLACE FUNCTION public.detect_anomalies()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  v_d90  date := current_date - 90;
  v_d365 date := current_date - 365;
  -- The 91..365-day baseline spans ~275 days; normalise it to a 90-day rate.
  v_hist_windows numeric := 275.0 / 90.0;
  v_inserted integer := 0;
  v_detected jsonb;
  v_result jsonb;
begin
  drop table if exists anomaly_cand;
  create temp table anomaly_cand (
    algorithm text, score numeric, title text, description text,
    entity_ids uuid[], donation_ids uuid[], relationship_ids uuid[], outcome_ids uuid[],
    metadata jsonb
  ) on commit drop;

  -- 1. Donation spike: last 90 days against the 91..365-day average per
  --    90-day window; flag at 2x, needs a $1,000 baseline.
  insert into anomaly_cand
  select 'donation_spike',
         least(1, (r.total / h.avg90 - 2) / 8),
         'Donation spike detected',
         format('Received %sx the historical 90-day average in tracked donations over the last 90 days. Recent total is $%s vs historical average of $%s per 90-day period. This figure represents QPQ-tracked donations only, not full FEC cycle totals.',
                to_char(r.total / h.avg90, 'FM9999990.0'),
                to_char(round(r.total), 'FM999,999,999,999'),
                to_char(round(h.avg90), 'FM999,999,999,999')),
         array[r.recipient_id], r.ids, '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('ratio', r.total / h.avg90, 'recentTotal', r.total, 'histAvgPer90', h.avg90)
  from (
    select recipient_id, sum(amount) as total, (array_agg(id))[1:50] as ids
    from donations
    where date >= v_d90 and recipient_id is not null and coalesce(amount, 0) <> 0
    group by recipient_id
  ) r
  join (
    select recipient_id, sum(amount) / v_hist_windows as avg90
    from donations
    where date >= v_d365 and date < v_d90 and recipient_id is not null and coalesce(amount, 0) <> 0
    group by recipient_id
  ) h using (recipient_id)
  where h.avg90 >= 1000 and r.total / h.avg90 >= 2;

  -- 2. Revolving door: a person with employment-type edges to both a
  --    government or legislative body and an organization or PAC.
  insert into anomaly_cand
  select 'revolving_door',
         least(1, (gov_n + priv_n)::numeric / 6),
         'Revolving door pattern detected',
         format('This individual has %s government/legislative role(s) and %s private sector role(s) recorded in our database, suggesting movement between public service and the industries they regulate or legislate. This pattern warrants editorial review to determine whether regulatory capture dynamics may be present.',
                gov_n, priv_n),
         array[person_id] || gov_targets || priv_targets,
         '{}'::uuid[], (gov_rels || priv_rels)[1:50], '{}'::uuid[],
         jsonb_build_object('govRoleCount', gov_n, 'privateRoleCount', priv_n)
  from (
    select r.source_entity_id as person_id,
           count(*) filter (where e.type in ('government_body', 'legislative_body')) as gov_n,
           count(*) filter (where e.type in ('organization', 'pac')) as priv_n,
           coalesce(array_agg(r.target_entity_id) filter (where e.type in ('government_body', 'legislative_body')), '{}') as gov_targets,
           coalesce(array_agg(r.target_entity_id) filter (where e.type in ('organization', 'pac')), '{}') as priv_targets,
           coalesce(array_agg(r.id) filter (where e.type in ('government_body', 'legislative_body')), '{}') as gov_rels,
           coalesce(array_agg(r.id) filter (where e.type in ('organization', 'pac')), '{}') as priv_rels
    from relationships r
    join entities e on e.id = r.target_entity_id
    where r.relationship_type in ('employed_by', 'worked_for', 'appointed', 'held_office')
      and r.source_entity_id is not null
    group by r.source_entity_id
  ) x
  where gov_n > 0 and priv_n > 0;

  -- 3. Vote-donation correlation: sectors a legislator voted yea on against
  --    sectors that fund them; overlap needs $5,000 and two votes, score
  --    is the mean of the vote share and dollar share in overlapping sectors.
  with vote_sectors as (
    select v.member_entity_id as legislator_id, s as sector, count(*) as votes
    from votes v
    join policy_outcomes o on o.id = v.outcome_id
    cross join lateral unnest(o.sectors) s
    where v.vote_position = 'yea' and o.sectors <> '{}'
    group by v.member_entity_id, s
  ),
  donor_sectors as (
    select d.recipient_id as legislator_id, s as sector, sum(d.amount) as dollars
    from donations d
    join entities e on e.id = d.donor_id
    cross join lateral unnest(e.sectors) s
    where d.recipient_id is not null and coalesce(d.amount, 0) <> 0 and e.sectors <> '{}'
      and d.recipient_id in (select distinct member_entity_id from votes)
    group by d.recipient_id, s
  ),
  vote_totals as (
    select legislator_id, sum(votes) as total_votes from vote_sectors group by legislator_id
  ),
  dollar_totals as (
    select legislator_id, sum(dollars) as total_dollars from donor_sectors group by legislator_id
  ),
  overlap as (
    select vs.legislator_id, vs.sector, vs.votes, ds.dollars
    from vote_sectors vs
    join donor_sectors ds using (legislator_id, sector)
    where ds.dollars > 5000 and vs.votes >= 2
  ),
  scored as (
    select o.legislator_id,
           sum(o.votes)::numeric / vt.total_votes as overlap_ratio,
           sum(o.dollars) / dt.total_dollars as dollar_ratio,
           (select jsonb_agg(jsonb_build_object('sector', x.sector, 'votes', x.votes, 'dollars', x.dollars) order by x.dollars desc)
              from (select o2.sector, o2.votes, o2.dollars from overlap o2
                     where o2.legislator_id = o.legislator_id
                     order by o2.dollars desc limit 3) x) as top_sectors
    from overlap o
    join vote_totals vt using (legislator_id)
    join dollar_totals dt using (legislator_id)
    where dt.total_dollars > 0 and vt.total_votes > 0
    group by o.legislator_id, vt.total_votes, dt.total_dollars
  )
  insert into anomaly_cand
  select 'vote_donation_corr',
         least(1, (overlap_ratio + dollar_ratio) / 2),
         'Vote-donation sector alignment detected',
         'This legislator''s voting record shows alignment with sectors that are also their top tracked donation sources. '
           || (select string_agg(format('%s (%s favorable votes, $%s in tracked donations)',
                                        e->>'sector', e->>'votes',
                                        to_char(round((e->>'dollars')::numeric), 'FM999,999,999,999')), '; ')
                 from jsonb_array_elements(top_sectors) e)
           || '. This correlation warrants editorial review but does not imply causation. All dollar figures represent QPQ-tracked donations only.',
         array[legislator_id], '{}'::uuid[], '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('overlapping', top_sectors, 'overlapRatio', overlap_ratio, 'dollarRatio', dollar_ratio)
  from scored
  where (overlap_ratio + dollar_ratio) / 2 >= 0.3;

  -- 4. Lobbying-outcome alignment: an enacted or passed outcome preceded,
  --    within 12 months, by at least two lobbying edges that either target
  --    it or target an entity in one of its sectors.
  insert into anomaly_cand
  select 'lobbying_outcome',
         least(1, n::numeric / 10),
         'Lobbying-outcome alignment detected',
         format('The policy outcome "%s" (%s) was preceded by %s lobbying/advocacy relationship(s) from %s entity/entities within the 12 months before its passage. This temporal alignment warrants editorial review to determine whether the lobbying may have influenced the outcome.',
                title, status, n, n_entities),
         entity_ids[1:20], '{}'::uuid[], rel_ids[1:50], array[outcome_id],
         jsonb_build_object('outcomeTitle', title, 'lobbyingCount', n, 'lobbyistCount', n_entities)
  from (
    select o.id as outcome_id, o.title, o.status,
           count(*) as n,
           count(distinct r.source_entity_id) as n_entities,
           array_agg(distinct r.source_entity_id) as entity_ids,
           array_agg(r.id) as rel_ids
    from policy_outcomes o
    join relationships r
      on r.relationship_type in ('lobbied_for', 'advocated_for', 'shaped_policy')
     and r.source_entity_id is not null
     and (r.target_outcome_id = o.id
          or (r.date >= (o.date - interval '12 months')::date and r.date <= o.date
              and exists (select 1 from entities te
                           where te.id = r.target_entity_id and te.sectors && o.sectors)))
    where o.status in ('enacted', 'passed') and o.date is not null and o.sectors <> '{}'
    group by o.id, o.title, o.status
  ) x
  where n >= 2;

  -- 5. Sector concentration: a person receiving at least $10,000 of tracked
  --    giving with 70% or more of it from donors tagged with one sector.
  with rec as (
    select d.recipient_id, s as sector, sum(d.amount) as sector_total, (array_agg(d.id))[1:20] as ids
    from donations d
    join entities e on e.id = d.donor_id
    cross join lateral unnest(e.sectors) s
    where d.recipient_id is not null and coalesce(d.amount, 0) > 0 and e.sectors <> '{}'
    group by d.recipient_id, s
  ),
  tot as (
    select d.recipient_id, sum(d.amount) as total
    from donations d
    join entities e on e.id = d.donor_id
    where d.recipient_id is not null and coalesce(d.amount, 0) > 0 and e.sectors <> '{}'
    group by d.recipient_id
  )
  insert into anomaly_cand
  select 'sector_concentration',
         least(1, (rec.sector_total / tot.total - 0.7) / 0.3),
         'Sector concentration detected',
         format('%s%% of this individual''s tracked donations ($%s of $%s) come from donors in the %s sector. High sector concentration may indicate outsized industry influence on this recipient''s policy positions. All dollar figures represent QPQ-tracked donations only, not full FEC cycle totals.',
                round(rec.sector_total / tot.total * 100),
                to_char(round(rec.sector_total), 'FM999,999,999,999'),
                to_char(round(tot.total), 'FM999,999,999,999'),
                rec.sector),
         array[rec.recipient_id], rec.ids, '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('sector', rec.sector, 'concentration', rec.sector_total / tot.total,
                            'sectorTotal', rec.sector_total, 'recipientTotal', tot.total)
  from rec
  join tot using (recipient_id)
  join entities p on p.id = rec.recipient_id
  where tot.total >= 10000 and p.type = 'person' and rec.sector_total / tot.total >= 0.7;

  select coalesce(jsonb_object_agg(algorithm, n), '{}'::jsonb) into v_detected
    from (select algorithm, count(*) as n from anomaly_cand group by algorithm) c;

  -- One row per key within the run, and nothing already flagged in the
  -- last 30 days.
  insert into anomalies (algorithm, severity, title, description, entity_ids, donation_ids,
                         relationship_ids, outcome_ids, score, metadata)
  select c.algorithm, anomaly_severity(c.score), c.title, c.description, c.entity_ids,
         c.donation_ids, c.relationship_ids, c.outcome_ids, round(c.score, 4), c.metadata
  from (
    select distinct on (anomaly_dedup_key(algorithm, entity_ids, outcome_ids, metadata)) *
    from anomaly_cand
    order by anomaly_dedup_key(algorithm, entity_ids, outcome_ids, metadata), score desc
  ) c
  where not exists (
    select 1 from anomalies a
    where a.detected_at >= now() - interval '30 days'
      and anomaly_dedup_key(a.algorithm, a.entity_ids, a.outcome_ids, a.metadata)
        = anomaly_dedup_key(c.algorithm, c.entity_ids, c.outcome_ids, c.metadata)
  );
  get diagnostics v_inserted = row_count;

  v_result := jsonb_build_object('ok', true, 'detected', v_detected, 'inserted', v_inserted,
                                 'timestamp', now());
  insert into cron_log (pipeline, success, details, ran_at)
  values ('anomaly_detection', true, v_result, now());
  return v_result;
exception when others then
  -- Not re-raised: a raise would roll the cron_log row back with everything
  -- else, and the other pipelines record failures there too.
  v_result := jsonb_build_object('ok', false, 'error', sqlerrm, 'timestamp', now());
  insert into cron_log (pipeline, success, details, ran_at)
  values ('anomaly_detection', false, v_result, now());
  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.donor_concentration_key(n text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  with s1 as (
    select regexp_replace(upper(coalesce(n, '')), '\s*\([^)]*\)\s*$', '') as s
  ),
  s2 as (
    select trim(regexp_replace(regexp_replace(s, '\m(MR|MRS|MS|DR|JR|SR|II|III|IV|ESQ|PHD|M\.?D)\.?(\M|$)', ' ', 'g'), '\s+', ' ', 'g')) as s
    from s1
  ),
  parts as (
    select
      case when position(',' in s) > 0
           then trim(split_part(s, ',', 1))
           else (regexp_split_to_array(s, ' '))[array_length(regexp_split_to_array(s, ' '), 1)]
      end as last_name,
      case when position(',' in s) > 0
           then split_part(trim(split_part(s, ',', 2)), ' ', 1)
           else split_part(s, ' ', 1)
      end as first_name
    from s2
  )
  select lower(left(regexp_replace(first_name, '[^A-Z]', '', 'g'), 3) || ' ' || regexp_replace(last_name, '[^A-Z]', '', 'g'))
  from parts;
$function$;

CREATE OR REPLACE FUNCTION public.featured_stories_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  new.updated_at = now();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.fec_committee_dedup_pass(p_authoritative boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  c record;
  dup uuid;
  canon uuid;
  merged integer := 0;
begin
  for c in
    select fec, array_agg(id) as ids
    from (
      select e.id,
             case when p_authoritative
                  then e.external_ids->>'fec_committee_id'
                  else substring(e.external_ids->>'internal_key' from '^fec_committee:(.+)$')
             end as fec
      from entities e
      where e.type in ('pac', 'organization')
        and coalesce(e.metadata->>'quarantined', '') <> 'true'
    ) t
    where fec is not null and fec <> ''
      and (p_authoritative or not exists (
            select 1 from entities a
            where a.type in ('pac', 'organization')
              and a.external_ids->>'fec_committee_id' = t.fec))
    group by fec
    having count(*) > 1
  loop
    select e.id into canon
    from entities e
    where e.id = any(c.ids)
    order by (select count(*) from relationships r where r.source_entity_id = e.id or r.target_entity_id = e.id)
           + (select count(*) from donations d where d.donor_id = e.id or d.recipient_id = e.id) desc,
             e.created_at asc
    limit 1;
    foreach dup in array c.ids loop
      if dup <> canon then
        perform merge_entities(dup, canon);
        merged := merged + 1;
      end if;
    end loop;
  end loop;
  return merged;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fec_reconciliation_tracked_totals(pac_ids uuid[], p_cycle integer)
 RETURNS TABLE(entity_id uuid, receipts numeric, receipt_rows bigint, receipts_by_date numeric, receipts_conduit numeric, receipts_memo numeric, receipts_not_countable numeric, giving numeric, giving_rows bigint, giving_by_date numeric, giving_not_countable numeric, independent_expenditures numeric)
 LANGUAGE sql
 STABLE
AS $function$
  with pacs as (
    select unnest(pac_ids) as id
  ),
  inflows as (
    select d.recipient_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')), 0) as receipts,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')) as receipt_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata, 'received')), 0) as receipts_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')
                                       and c.metadata->>'is_conduit' = 'true'), 0) as receipts_conduit,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and d.metadata->>'is_conduit_memo' = 'true'), 0) as receipts_memo,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata, 'received')), 0) as receipts_not_countable
    from donations d
    left join entities c on c.id = d.donor_id and c.metadata->>'is_conduit' = 'true'
    where d.recipient_id = any(pac_ids)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    group by d.recipient_id
  ),
  outflows as (
    select d.donor_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                         and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')) as giving_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_not_countable,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                                       and d.type in ('independent_expenditure', 'electioneering_communication')), 0) as independent_expenditures
    from donations d
    where d.donor_id = any(pac_ids)
    group by d.donor_id
  )
  select p.id,
    coalesce(i.receipts, 0), coalesce(i.receipt_rows, 0), coalesce(i.receipts_by_date, 0),
    coalesce(i.receipts_conduit, 0), coalesce(i.receipts_memo, 0), coalesce(i.receipts_not_countable, 0),
    coalesce(o.giving, 0), coalesce(o.giving_rows, 0), coalesce(o.giving_by_date, 0),
    coalesce(o.giving_not_countable, 0), coalesce(o.independent_expenditures, 0)
  from pacs p
  left join inflows i on i.id = p.id
  left join outflows o on o.id = p.id;
$function$;

CREATE OR REPLACE FUNCTION public.get_bill_voter_donors(p_outcome_id uuid, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with v as (
    select member_entity_id, chamber, vote_date, roll_number
    from votes where outcome_id = p_outcome_id
  ),
  -- The decisive roll per chamber: latest date, highest roll number. Matches
  -- the roster the page shows (src/app/bill/[id]/page.tsx).
  dec as (
    select distinct on (chamber) chamber, vote_date, roll_number
    from v order by chamber, vote_date desc nulls last, roll_number desc nulls last
  ),
  voters as (
    select distinct v.member_entity_id
    from v join dec on dec.chamber = v.chamber
      and v.vote_date is not distinct from dec.vote_date
      and v.roll_number is not distinct from dec.roll_number
  ),
  d as (
    select d.donor_id, d.recipient_id, d.amount, d.type, d.metadata->>'support_oppose' as so
    from donations d join voters on voters.member_entity_id = d.recipient_id
    where coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  -- Direct contributions only. Independent expenditures are spent FOR or
  -- AGAINST a candidate, never given to one, and are totalled separately.
  direct as (select * from d where type is distinct from 'independent_expenditure'),
  per_donor as (
    select donor_id, sum(amount) as total, count(*) as n,
           count(distinct recipient_id) as recipients,
           (array_agg(distinct recipient_id))[1:5] as sample_recipients
    from direct group by donor_id
  ),
  top as (
    select pd.*, e.name, e.type
    from per_donor pd join entities e on e.id = pd.donor_id
    order by pd.total desc
    limit greatest(coalesce(p_limit, 100), 1)
  )
  select jsonb_build_object(
    'voter_count', (select count(*) from voters),
    'direct_total', coalesce((select sum(amount) from direct), 0),
    'direct_row_count', (select count(*) from direct),
    'direct_donor_count', (select count(distinct donor_id) from direct),
    'ie_support_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'S'), 0),
    'ie_oppose_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'O'), 0),
    'ie_undirected_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so is null), 0),
    'top_donors', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'donor_id', t.donor_id,
          'name', t.name,
          'type', t.type,
          'total', t.total,
          'donation_count', t.n,
          'recipient_count', t.recipients,
          'recipient_names', (select coalesce(jsonb_agg(e2.name), '[]'::jsonb) from entities e2 where e2.id = any(t.sample_recipients))
        ) order by t.total desc), '[]'::jsonb)
      from top t)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_coalition_stats(member_ids uuid[])
 RETURNS TABLE(direct_giving numeric, ie_support numeric, ie_oppose numeric, receipts numeric, lobbying numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with g as (
    select d.amount, d.type, d.metadata->>'support_oppose' as so
    from donations d
    where d.donor_id = any(member_ids)
      and not (d.recipient_id = any(member_ids))
      and qpq_donation_countable(d.metadata, 'given')
  ),
  r as (
    select d.amount
    from donations d
    where d.recipient_id = any(member_ids)
      and not (d.donor_id = any(member_ids))
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'received')
  )
  select
    coalesce((select sum(amount) from g where coalesce(type, '') not in ('independent_expenditure', 'electioneering_communication')), 0),
    coalesce((select sum(amount) from g where type = 'independent_expenditure' and so = 'S'), 0),
    coalesce((select sum(amount) from g where type = 'independent_expenditure' and so = 'O'), 0),
    coalesce((select sum(amount) from r), 0),
    coalesce((select sum(lf.amount) from lobbying_filings lf
              where lf.client_entity_id = any(member_ids)
                and lf.metadata->>'superseded_by_amendment' is null
                and lf.metadata->>'excluded_reason' is null), 0);
$function$;

CREATE OR REPLACE FUNCTION public.get_committee_influence_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '60s'
AS $function$
declare
  result jsonb;
begin
  with committees as (
    select c.id, c.name,
           substring(c.metadata->>'committee_url' from 'committee/[a-z]+/([a-z]{2}[a-z]{2}[0-9]{2})') as system_code,
           coalesce(
             lower(c.metadata->>'chamber'),
             case substring(c.metadata->>'committee_url' from 'committee/[a-z]+/([a-z]{2})')
               when 'hs' then 'house' when 'hl' then 'house'
               when 'ss' then 'senate' when 'sl' then 'senate' when 'sp' then 'senate'
               else null end
           ) as chamber
    from entities c
    where c.type = 'legislative_body'
  ),
  memberships as (
    select distinct r.target_entity_id as committee_id, r.source_entity_id as member_id
    from relationships r
    where r.relationship_type = 'member_of'
      and r.target_entity_id in (select id from committees)
  ),
  member_ids as (select distinct member_id from memberships),
  member_chamber as (
    select m.member_id,
           coalesce(
             (select v.chamber from votes v where v.member_entity_id = m.member_id
                group by v.chamber order by max(v.vote_date) desc nulls last, count(*) desc limit 1),
             lower(e.metadata->>'chamber'),
             (select case er.office when 'US House' then 'house' when 'US Senate' then 'senate' end
                from election_results er
                where er.candidate_entity_id = m.member_id and er.office in ('US House','US Senate')
                order by er.election_year desc limit 1)
           ) as chamber,
           e.name
    from member_ids m join entities e on e.id = m.member_id
  ),
  member_receipts as (
    select d.recipient_id as member_id,
           coalesce(sum(d.amount) filter (where coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')),0) as direct_total,
           count(*) filter (where coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')) as direct_count,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'),0) as ie_support,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'),0) as ie_oppose
    from donations d
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata, 'received')
    group by d.recipient_id
  ),
  member_donor_sectors as (
    select d.recipient_id as member_id, s as sector, count(distinct d.donor_id) as donors
    from donations d
    join entities don on don.id = d.donor_id
    cross join unnest(don.sectors) as s
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata, 'received')
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and s <> 'government_operations'
    group by 1, 2
  ),
  eligible as (
    select ms.committee_id, ms.member_id, mc.name as member_name, mc.chamber as member_chamber, c.chamber as committee_chamber,
           (c.chamber is null or mc.chamber is null or c.chamber = mc.chamber) as chamber_ok
    from memberships ms
    join committees c on c.id = ms.committee_id
    join member_chamber mc on mc.member_id = ms.member_id
  ),
  per_committee as (
    select e.committee_id,
           count(*) filter (where e.chamber_ok) as member_count,
           count(*) filter (where not e.chamber_ok) as members_dropped,
           count(*) filter (where e.chamber_ok and coalesce(mr.direct_total,0) > 0) as members_with_donations,
           coalesce(sum(mr.direct_total) filter (where e.chamber_ok),0) as direct_total,
           coalesce(sum(mr.direct_count) filter (where e.chamber_ok),0) as direct_count,
           coalesce(sum(mr.ie_support) filter (where e.chamber_ok),0) as ie_support,
           coalesce(sum(mr.ie_oppose) filter (where e.chamber_ok),0) as ie_oppose
    from eligible e left join member_receipts mr on mr.member_id = e.member_id
    group by e.committee_id
  ),
  top_members as (
    select committee_id, jsonb_agg(jsonb_build_object('id', member_id, 'name', member_name, 'total', direct_total) order by direct_total desc) as arr
    from (
      select e.committee_id, e.member_id, e.member_name, mr.direct_total,
             row_number() over (partition by e.committee_id order by mr.direct_total desc) as rn
      from eligible e join member_receipts mr on mr.member_id = e.member_id
      where e.chamber_ok and mr.direct_total > 0
    ) x where rn <= 5
    group by committee_id
  ),
  committee_sectors as (
    select e.committee_id, mds.sector, sum(mds.donors) as donors
    from eligible e join member_donor_sectors mds on mds.member_id = e.member_id
    where e.chamber_ok
    group by 1, 2
  ),
  top_sectors as (
    select committee_id,
           jsonb_agg(sector order by donors desc) filter (where rn <= 5) as arr,
           count(*) as sector_count
    from (select *, row_number() over (partition by committee_id order by donors desc, sector) as rn from committee_sectors) x
    group by committee_id
  ),
  rows_out as (
    select c.id, c.name, c.chamber, c.system_code,
           pc.member_count, pc.members_dropped, pc.members_with_donations,
           pc.direct_total, pc.direct_count, pc.ie_support, pc.ie_oppose,
           coalesce(tm.arr, '[]'::jsonb) as top_members,
           coalesce(ts.arr, '[]'::jsonb) as top_donor_sectors,
           coalesce(ts.sector_count, 0) as sector_count
    from committees c
    join per_committee pc on pc.committee_id = c.id
    left join top_members tm on tm.committee_id = c.id
    left join top_sectors ts on ts.committee_id = c.id
    where pc.member_count > 0
  ),
  distinct_members as (
    select e.member_id, max(mr.direct_total) as direct_total
    from eligible e left join member_receipts mr on mr.member_id = e.member_id
    where e.chamber_ok
    group by e.member_id
  )
  select jsonb_build_object(
    'committees', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'chamber', chamber, 'system_code', system_code,
        'member_count', member_count, 'members_dropped', members_dropped,
        'members_with_donations', members_with_donations,
        'direct_total', direct_total, 'direct_count', direct_count,
        'ie_support', ie_support, 'ie_oppose', ie_oppose,
        'top_members', top_members, 'top_donor_sectors', top_donor_sectors,
        'sector_count', sector_count
      ) order by direct_total desc), '[]'::jsonb) from rows_out),
    'summary', jsonb_build_object(
      'membership_rows', (select count(*) from memberships),
      'members_dropped', (select count(*) from eligible where not chamber_ok),
      'distinct_members', (select count(*) from distinct_members),
      'members_with_donations', (select count(*) from distinct_members where coalesce(direct_total,0) > 0),
      'direct_total', (select coalesce(sum(direct_total),0) from distinct_members),
      'memberships_with_dates', (select count(*) from relationships where relationship_type = 'member_of' and date is not null)
    )
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_compare_entity_metrics(p_entity_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '30s'
AS $function$
declare
  result jsonb;
begin
  with ids as (select unnest(p_entity_ids) as id),
  given as (
    select d.donor_id as id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S' then 'ie_support'
             when d.type = 'independent_expenditure' then 'ie_unknown'
             when d.type = 'electioneering_communication' then 'ec'
             else 'direct' end as kind
    from donations d
    where d.donor_id in (select id from ids) and qpq_donation_countable(d.metadata, 'given')
  ),
  received as (
    select d.recipient_id as id, d.donor_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S' then 'ie_support'
             when d.type = 'independent_expenditure' then 'ie_unknown'
             when d.type = 'electioneering_communication' then 'ec'
             else 'direct' end as kind
    from donations d
    where d.recipient_id in (select id from ids) and qpq_donation_countable(d.metadata, 'received')
  ),
  top_recipients as (
    select g.id, jsonb_agg(jsonb_build_object('id', recipient_id, 'name', name, 'total', total) order by total desc) as arr
    from (
      select g.id, g.recipient_id, e.name, sum(g.amount) as total,
             row_number() over (partition by g.id order by sum(g.amount) desc) as rn
      from given g join entities e on e.id = g.recipient_id
      where g.kind = 'direct'
      group by g.id, g.recipient_id, e.name
    ) g where rn <= 5 group by g.id
  ),
  top_donors as (
    select r.id, jsonb_agg(jsonb_build_object('id', donor_id, 'name', name, 'total', total) order by total desc) as arr
    from (
      select r.id, r.donor_id, e.name, sum(r.amount) as total,
             row_number() over (partition by r.id order by sum(r.amount) desc) as rn
      from received r join entities e on e.id = r.donor_id
      where r.kind = 'direct'
      group by r.id, r.donor_id, e.name
    ) r where rn <= 5 group by r.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'direct_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'direct'),
    'direct_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'direct'),
    'ie_support_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'ie_support'),
    'ie_oppose_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'ie_oppose'),
    'ie_support_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'ie_support'),
    'ie_oppose_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'ie_oppose'),
    'given_count', (select count(*) from given g where g.id = i.id),
    'received_count', (select count(*) from received r where r.id = i.id),
    'top_recipients', coalesce((select arr from top_recipients tr where tr.id = i.id), '[]'::jsonb),
    'top_donors', coalesce((select arr from top_donors td where td.id = i.id), '[]'::jsonb)
  )), '[]'::jsonb) into result
  from ids i;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_cotrading_chance_baseline(window_days integer DEFAULT 30)
 RETURNS TABLE(ticker text, direction text, insider_trades bigint, span_days integer, covered_days bigint, share numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with it as (
    select upper(t.ticker) as tk, t.transaction_type as dir, t.transaction_date as d
    from insider_trades t
    where t.transaction_type in ('buy','sell')
      and t.transaction_date is not null
      and t.transaction_date <= current_date
      and coalesce(t.metadata->>'future_dated','') <> 'true'
      and upper(t.ticker) in (select distinct upper(f.ticker) from financial_transactions f where f.ticker is not null)
  ),
  span as (select tk, dir, count(*) as n, min(d) as mn, max(d) as mx from it group by 1, 2),
  days as (
    select s.tk, s.dir, s.n, g::date as dd,
           ((s.mx + window_days) - (s.mn - window_days) + 1)::int as span_days
    from span s cross join lateral generate_series(s.mn - window_days, s.mx + window_days, interval '1 day') g
  )
  select d.tk, d.dir, d.n, d.span_days,
         count(*) filter (where exists (select 1 from it where it.tk = d.tk and it.dir = d.dir and abs(it.d - d.dd) <= window_days)) as covered_days,
         round((count(*) filter (where exists (select 1 from it where it.tk = d.tk and it.dir = d.dir and abs(it.d - d.dd) <= window_days)))::numeric / d.span_days, 3) as share
  from days d
  group by d.tk, d.dir, d.n, d.span_days
  order by d.tk, d.dir;
$function$;

CREATE OR REPLACE FUNCTION public.get_cotrading_events(window_days integer DEFAULT 30)
 RETURNS TABLE(ticker text, company_name text, insider_name text, insider_role text, insider_txn_type text, insider_txn_date date, insider_txn_value numeric, insider_source_url text, member_name text, member_party text, member_state text, member_chamber text, member_txn_type text, member_txn_date date, member_amount_low numeric, member_amount_high numeric, member_source_url text, day_gap integer, same_direction boolean, company_context_score numeric, company_contract_amount numeric, company_lobbying_income numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    it.ticker,
    coalesce(it.company_name, ft.asset_name),
    it.insider_name, it.insider_role, it.transaction_type, it.transaction_date,
    it.transaction_value, it.source_url,
    e.name, e.metadata->>'party', e.metadata->>'state', ft.chamber,
    ft.transaction_type, ft.transaction_date, ft.amount_range_low, ft.amount_range_high,
    ft.source_url,
    abs(it.transaction_date - ft.transaction_date)::int as day_gap,
    ((ft.transaction_type='purchase' and it.transaction_type='buy')
      or (ft.transaction_type='sale' and it.transaction_type='sell')) as same_direction,
    ccs.context_score, ccs.contract_amount, ccs.lobbying_income
  from insider_trades it
  join financial_transactions ft
    on upper(ft.ticker) = upper(it.ticker)
   and it.transaction_date is not null
   and ft.transaction_date is not null
   and abs(it.transaction_date - ft.transaction_date) <= window_days
  join entities e on e.id = ft.member_entity_id
  left join company_context_scores ccs on upper(ccs.ticker) = upper(it.ticker)
  where it.transaction_type in ('buy','sell')
    and ft.metadata->>'source_api' is not null
    and ft.metadata->>'source_api' <> 'seed'
  order by day_gap asc, it.transaction_date desc
$function$;

CREATE OR REPLACE FUNCTION public.get_crypto_influence_chains(min_score numeric DEFAULT 0)
 RETURNS TABLE(asset_symbol text, event_id uuid, event_date date, event_title text, event_url text, score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, influence_score numeric, linked_entities text[], lobbying_total numeric, lobbying_filings bigint, donations_total numeric, donations_count bigint, politicians_funded bigint, spend_window numeric, spend_window_pols bigint, lobbying_window numeric, lobbying_window_filings bigint, direct_window numeric, direct_window_recipients bigint, ie_support_window numeric, ie_oppose_window numeric, scores_computed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with all_ids as (select distinct entity_id from crypto_asset_links),
  links as (
    select l.asset_symbol, array_agg(distinct e.name order by e.name) as names, array_agg(distinct l.entity_id) as ids
    from crypto_asset_links l join entities e on e.id = l.entity_id
    group by l.asset_symbol
  ),
  lf as (
    select f.client_entity_id, f.amount,
           case
             when f.filing_period like '1st%' then make_date(f.filing_year, 3, 31)
             when f.filing_period like '2nd%' then make_date(f.filing_year, 6, 30)
             when f.filing_period like '3rd%' then make_date(f.filing_year, 9, 30)
             when f.filing_period like '4th%' then make_date(f.filing_year, 12, 31)
             else make_date(f.filing_year, 12, 31)
           end as period_end
    from lobbying_filings f
    where f.client_entity_id in (select entity_id from all_ids)
      and f.metadata->>'superseded_by_amendment' is null
      and f.metadata->>'excluded_reason' is null
  ),
  ext as (
    -- outflows from crypto-linked entities to recipients outside the tracked set
    select d.donor_id, d.recipient_id, d.amount, d.date,
           (coalesce(d.type,'') <> 'independent_expenditure'
             and coalesce(d.metadata->>'support_oppose','') not in ('S','O')) as is_direct,
           d.metadata->>'support_oppose' as so
    from donations d
    where d.donor_id in (select entity_id from all_ids)
      and d.recipient_id not in (select entity_id from all_ids)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  per_event as (
    select s.asset_symbol, s.event_id, s.event_date, s.score, s.pre_event_score, s.decoupling_score,
           s.magnitude_score, s.influence_score, s.computed_at, lk.names, lk.ids,
           (s.event_date - interval '365 days')::date as win_start
    from crypto_anomaly_scores s
    join links lk on lk.asset_symbol = s.asset_symbol
    where s.score >= min_score
  )
  select p.asset_symbol, p.event_id, p.event_date, ev.title, ev.source_url,
    p.score, p.pre_event_score, p.decoupling_score, p.magnitude_score, p.influence_score,
    p.names,
    coalesce((select sum(lf.amount) from lf where lf.client_entity_id = any(p.ids)),0)::numeric,
    (select count(*) from lf where lf.client_entity_id = any(p.ids)),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct),0)::numeric,
    (select count(*) from ext x where x.donor_id = any(p.ids) and x.is_direct),
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct
               and x.date between p.win_start and p.event_date),0)::numeric,
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct
       and x.date between p.win_start and p.event_date),
    coalesce((select sum(lf.amount) from lf where lf.client_entity_id = any(p.ids)
               and lf.period_end between p.win_start and p.event_date),0)::numeric,
    (select count(*) from lf where lf.client_entity_id = any(p.ids)
       and lf.period_end between p.win_start and p.event_date),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct
               and x.date between p.win_start and p.event_date),0)::numeric,
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct
       and x.date between p.win_start and p.event_date),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.so = 'S'
               and x.date between p.win_start and p.event_date),0)::numeric,
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.so = 'O'
               and x.date between p.win_start and p.event_date),0)::numeric,
    p.computed_at
  from per_event p
  join crypto_policy_events ev on ev.id = p.event_id
  order by p.score desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_crypto_watch_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ids as (select distinct entity_id from crypto_asset_links),
  ext as (
    select d.*
    from donations d
    where d.donor_id in (select entity_id from ids)
      and d.recipient_id not in (select entity_id from ids)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  direct as (
    select * from ext
    where coalesce(type,'') <> 'independent_expenditure'
      and coalesce(metadata->>'support_oppose','') not in ('S','O')
  )
  select jsonb_build_object(
    'events', (select count(*) from crypto_policy_events),
    'tokens', (select count(distinct asset_symbol) from crypto_asset_links),
    'linkedEntities', (select count(*) from ids),
    'lobbyingTotal', coalesce((select sum(amount) from lobbying_filings
                                where client_entity_id in (select entity_id from ids)
                                  and metadata->>'superseded_by_amendment' is null
                                  and metadata->>'excluded_reason' is null),0),
    'lobbyingFilings', (select count(*) from lobbying_filings
                         where client_entity_id in (select entity_id from ids)
                           and metadata->>'superseded_by_amendment' is null
                           and metadata->>'excluded_reason' is null),
    -- politicalSpend kept for callers: now direct giving only, net of
    -- transfers between tracked crypto entities and the standard exclusions
    'politicalSpend', coalesce((select sum(amount) from direct),0),
    'directGiving', coalesce((select sum(amount) from direct),0),
    'donationsCount', (select count(*) from direct),
    'politiciansFunded', (select count(distinct recipient_id) from direct),
    'ieSupport', coalesce((select sum(amount) from ext where metadata->>'support_oppose' = 'S'),0),
    'ieOppose', coalesce((select sum(amount) from ext where metadata->>'support_oppose' = 'O'),0),
    'ieUnknownStance', coalesce((select sum(amount) from ext where type = 'independent_expenditure'
                                   and coalesce(metadata->>'support_oppose','') not in ('S','O')),0),
    'internalTransfers', coalesce((select sum(d.amount) from donations d
                                    where d.donor_id in (select entity_id from ids)
                                      and d.recipient_id in (select entity_id from ids)),0),
    'scored', (select count(*) from crypto_anomaly_scores),
    'flagged', (select count(*) from crypto_anomaly_scores where score >= 60),
    'scoresComputedAt', (select max(computed_at) from crypto_anomaly_scores)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
with src(source, st, state_name) as (values
  ('vpap','VA','Virginia'), ('tx_tec','TX','Texas'), ('ga_gtcfc','GA','Georgia'), ('la_ethics','LA','Louisiana'),
  ('az_sos','AZ','Arizona'), ('oh_sos','OH','Ohio'), ('pa_dos','PA','Pennsylvania'), ('in_ied','IN','Indiana'),
  ('wi_cfis','WI','Wisconsin'), ('nc_sbe','NC','North Carolina'), ('tn_tref','TN','Tennessee'), ('il_isbe','IL','Illinois'),
  ('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')),
payer_entities as (
  select id from entities where metadata->>'study_role' in ('payer', 'data_center_payer', 'data_center_payer_pac')
),
pm as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, s.st, s.state_name
  from donations d join src s on s.source = d.metadata->>'source'
  join entities dn on dn.id = d.donor_id
  where coalesce(d.metadata->>'self_transfer', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(d.metadata->>'selection', '') <> 'counterweight'
    and (d.metadata->>'selection' = 'payer' or d.donor_id in (select id from payer_entities))
    and dn.type <> 'person'
    and d.recipient_id not in (select id from payer_entities)
    and d.date >= '2023-01-01'
),
fam as (
  select e.id, e.name, e.type, data_center_payer_family(e.name) family
  from entities e where e.id in (select distinct donor_id from pm)
),
fam_state as (
  select f.family, pm.st, sum(pm.amount) amt, count(*) n from pm join fam f on f.id = pm.donor_id group by 1, 2
),
fam_entities as (
  select family, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type) order by name) entities from fam group by 1
),
families as (
  select fs.family, sum(fs.amt) amt, sum(fs.n) n, count(*) states, jsonb_object_agg(fs.st, fs.amt) by_state, fe.entities
  from fam_state fs join fam_entities fe using (family) group by fs.family, fe.entities
),
dc as (
  select o.id, o.title, o.type, o.status, o.date, o.official_url, coalesce(o.metadata->>'state', 'US') st, o.metadata->>'bill_slug' slug
  from policy_outcomes o where o.metadata->>'data_center_study' = 'true'
),
dcv as (
  select v.outcome_id, v.member_entity_id, v.vote_position, v.vote_date, coalesce(v.chamber, 'vote') chamber, v.roll_number,
         coalesce(v.metadata->>'roll_question', v.metadata->>'motion') roll_question,
         coalesce(coalesce(v.metadata->>'roll_question', v.metadata->>'motion')
           ~* 'reading dispensed|reading waived|passed by for the day|voice vote|insisted on|acceded to request|requested (second )?conference', false) procedural
  from votes v join dc on dc.id = v.outcome_id
),
pol as (
  select pm.recipient_id eid, sum(pm.amount) amt, count(*) n, count(distinct pm.donor_id) donors, (array_agg(distinct pm.st))[1] st
  from pm join entities e on e.id = pm.recipient_id where e.type = 'person' group by 1
),
pol_fam as (
  select pm.recipient_id eid, f.family, sum(pm.amount) amt from pm join fam f on f.id = pm.donor_id group by 1, 2
),
pol_votes as (
  select v.member_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'position', v.vote_position,
                                      'date', v.vote_date, 'chamber', v.chamber, 'roll', v.roll_number, 'question', v.roll_question)
                   order by v.vote_date desc nulls last, v.roll_number desc nulls last, v.roll_question) votes,
         count(*) n_votes, count(distinct v.outcome_id) n_outcomes
  from dcv v join dc d on d.id = v.outcome_id where not v.procedural group by 1
),
pol_edges as (
  select r.source_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'type', r.relationship_type,
                                      'date', r.date) order by r.date desc nulls last) edges,
         count(*) n_edges
  from relationships r join dc d on d.id = r.target_outcome_id where r.relationship_type <> 'voted_on' group by 1
),
politicians as (
  select p.eid id, e.name, p.st, p.amt amount, p.n rows, p.donors,
         coalesce(e.metadata->>'office_held', e.metadata->>'office',
                  (select value from jsonb_each_text(e.metadata) where key ~ '^[a-z]{2}_[a-z]+_office$' limit 1),
                  case when e.metadata->>'office_sought' is not null then 'Candidate for ' || (e.metadata->>'office_sought') end,
                  e.description) office,
         (select value from jsonb_each_text(e.metadata) where key ~ '(^|_)party$' limit 1) party,
         (select jsonb_agg(jsonb_build_object('family', pf.family, 'amount', pf.amt) order by pf.amt desc)
          from (select * from pol_fam where eid = p.eid order by amt desc limit 5) pf) payers,
         coalesce(pv.votes, '[]'::jsonb) votes, coalesce(pv.n_votes, 0) n_votes, coalesce(pv.n_outcomes, 0) n_outcomes,
         coalesce(pe.edges, '[]'::jsonb) edges, coalesce(pe.n_edges, 0) n_edges
  from pol p join entities e on e.id = p.eid
  left join pol_votes pv on pv.eid = p.eid left join pol_edges pe on pe.eid = p.eid
),
out_last as (
  select distinct on (outcome_id, chamber) outcome_id, chamber, vote_date, roll_number, roll_question
  from dcv where not procedural order by outcome_id, chamber, vote_date desc nulls last, roll_number desc nulls last
),
out_ch as (
  select v.outcome_id, v.chamber, count(*) n,
         count(*) filter (where v.vote_position = 'yea') yeas, count(*) filter (where v.vote_position = 'nay') nays, l.vote_date, l.roll_question
  from dcv v join out_last l on l.outcome_id = v.outcome_id and l.chamber = v.chamber
       and v.vote_date is not distinct from l.vote_date and v.roll_number is not distinct from l.roll_number
  group by 1, 2, l.vote_date, l.roll_question
),
out_votes as (
  select c.outcome_id, (select count(*) from dcv v where v.outcome_id = c.outcome_id) n,
         sum(c.yeas) yeas, sum(c.nays) nays,
         jsonb_object_agg(c.chamber, jsonb_build_object('n', c.n, 'yea', c.yeas, 'nay', c.nays, 'date', c.vote_date, 'question', c.roll_question)) tallies
  from out_ch c group by 1
),
out_edges as (
  select r.target_outcome_id oid,
         jsonb_agg(jsonb_build_object('entity_id', e.id, 'name', e.name, 'entity_type', e.type, 'type', r.relationship_type, 'date', r.date)
                   order by r.date) actors
  from relationships r join entities e on e.id = r.source_entity_id
  where r.relationship_type <> 'voted_on' and r.target_outcome_id in (select id from dc) group by 1
),
outcomes as (
  select d.id, d.title, d.type, d.status, d.date, d.official_url, d.st, d.slug,
         coalesce(ov.n, 0) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays,
         coalesce(ov.tallies, '{}'::jsonb) tallies, coalesce(oe.actors, '[]'::jsonb) actors
  from dc d left join out_votes ov on ov.outcome_id = d.id left join out_edges oe on oe.oid = d.id
),
st_rows as (
  select st, state_name, count(*) n, sum(amount) amt, count(distinct donor_id) donors, count(distinct recipient_id) recipients, min(date) d0, max(date) d1
  from pm group by 1, 2
),
st_top_fam as (
  select st, jsonb_agg(jsonb_build_object('family', family, 'amount', amt) order by amt desc) fams
  from (select st, family, amt, row_number() over (partition by st order by amt desc) rn from fam_state) x where rn <= 6 group by 1
),
st_top_rec as (
  select st, jsonb_agg(jsonb_build_object('id', eid, 'name', name, 'type', type, 'amount', amt) order by amt desc) recips
  from (select pm.st, pm.recipient_id eid, e.name, e.type, sum(pm.amount) amt, row_number() over (partition by pm.st order by sum(pm.amount) desc) rn
        from pm join entities e on e.id = pm.recipient_id group by 1, 2, 3, 4) x
  where rn <= 12 group by 1
),
st_out as (
  select st, count(*) n, count(*) filter (where status = 'enacted') enacted,
         count(*) filter (where status in ('failed', 'vetoed', 'dismissed')) blocked,
         count(*) filter (where status not in ('enacted', 'failed', 'vetoed', 'dismissed')) other, sum(n_votes) votes
  from outcomes group by 1
),
states as (
  select r.st, r.state_name, r.n rows, r.amt amount, r.donors, r.recipients, r.d0 first_date, r.d1 last_date,
         coalesce(f.fams, '[]'::jsonb) top_payers, coalesce(tr.recips, '[]'::jsonb) top_recipients,
         coalesce(o.n, 0) outcomes, coalesce(o.enacted, 0) outcomes_enacted, coalesce(o.blocked, 0) outcomes_blocked,
         coalesce(o.other, 0) outcomes_other, coalesce(o.votes, 0) votes,
         (select count(*) from pol where pol.st = r.st) politicians
  from st_rows r left join st_top_fam f using (st) left join st_top_rec tr using (st) left join st_out o using (st)
)
select jsonb_build_object(
  'generated_at', now(),
  'totals',
    (select jsonb_build_object('states', count(distinct st), 'rows', count(*), 'amount', sum(amount), 'donors', count(distinct donor_id),
                               'recipients', count(distinct recipient_id), 'first_date', min(date), 'last_date', max(date)) from pm)
    || jsonb_build_object('families', (select count(*) from families), 'politicians', (select count(*) from pol))
    || (select jsonb_build_object('outcomes', count(*), 'outcomes_enacted', count(*) filter (where status = 'enacted'),
                                  'votes', (select count(*) from dcv), 'voters', (select count(distinct member_entity_id) from dcv)) from dc)
    || (select jsonb_build_object('lda_filings', count(*), 'lda_amount', coalesce(sum(amount), 0))
        from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null
          and filing_year >= 2023 and specific_issues::text ilike '%data center%'),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'state_politicians', (select jsonb_object_agg(s.st, s.pols) from (
      select st, jsonb_agg(to_jsonb(t) - 'rn' order by amount desc) pols
      from (select *, row_number() over (partition by st order by amount desc) rn from politicians) t
      where rn <= 12 group by st) s),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_advocates(p_limit integer DEFAULT 20)
 RETURNS TABLE(entity_id uuid, name text, type text, rule_count bigint, named_rule_count bigint, topical_rule_count bigint, edge_count bigint, all_issue_lda_spend numeric, has_filings boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  st as (
    select s.* from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  per_entity as (
    select source_entity_id, count(distinct target_outcome_id) rule_count,
           count(distinct target_outcome_id) filter (where evidence_class = 'named') named_rule_count,
           count(distinct target_outcome_id) filter (where evidence_class = 'topical') topical_rule_count,
           count(*) edge_count
    from st group by 1)
  select p.source_entity_id, e.name, e.type, p.rule_count, p.named_rule_count, p.topical_rule_count,
         p.edge_count, coalesce(l.total, 0), l.client_entity_id is not null
  from per_entity p
  join entities e on e.id = p.source_entity_id
  left join lda_client_all_issue_spend() l on l.client_entity_id = p.source_entity_id
  order by p.named_rule_count desc, p.rule_count desc, coalesce(l.total, 0) desc, e.name
  limit p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_rules(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, title text, status text, rule_action text, issued_by text[], published_on date, effective_on date, sectors text[], named_count bigint, topical_count bigint, lobbied_count bigint, supported_count bigint, opposed_count bigint, commented_count bigint, top_entities jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id, po.title, po.status, po.sectors, po.metadata, po.date
    from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  st as (
    select s.* from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  re as (
    select target_outcome_id, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for') lobbied,
           bool_or(relationship_type = 'advocated_for') supported,
           bool_or(relationship_type in ('opposed', 'advocated_against')) opposed,
           bool_or(relationship_type = 'commented_on') commented
    from st group by 1, 2),
  counts as (
    select target_outcome_id,
           count(*) filter (where named) named_count,
           count(*) filter (where not named) topical_count,
           count(*) filter (where lobbied) lobbied_count,
           count(*) filter (where supported) supported_count,
           count(*) filter (where opposed) opposed_count,
           count(*) filter (where commented) commented_count
    from re group by 1),
  top as (
    select rb.*, coalesce(c.named_count, 0) named_count, coalesce(c.topical_count, 0) topical_count,
           coalesce(c.lobbied_count, 0) lobbied_count, coalesce(c.supported_count, 0) supported_count,
           coalesce(c.opposed_count, 0) opposed_count, coalesce(c.commented_count, 0) commented_count
    from rb left join counts c on c.target_outcome_id = rb.id
    order by coalesce(c.named_count, 0) desc, coalesce(c.topical_count, 0) desc, rb.date desc nulls last, rb.id
    limit p_limit),
  ranked as (
    select re.target_outcome_id, re.source_entity_id, e.name, e.type, re.named,
           case when re.opposed then 'opposed' when re.supported then 'advocated_for'
                when re.commented then 'commented_on' else 'lobbied_for' end rel,
           coalesce(l.total, 0) lda,
           row_number() over (partition by re.target_outcome_id order by
             re.named desc,
             case when re.opposed then 1 when re.supported then 2 when re.commented then 3 else 4 end,
             coalesce(l.total, 0) desc, e.name) rn
    from re join top on top.id = re.target_outcome_id
    join entities e on e.id = re.source_entity_id
    left join lda_client_all_issue_spend() l on l.client_entity_id = re.source_entity_id),
  ents as (
    select target_outcome_id, jsonb_agg(jsonb_build_object('id', source_entity_id, 'name', name, 'type', type,
                 'relationship_type', rel, 'evidence_class', case when named then 'named' else 'topical' end,
                 'lda_spend', lda) order by rn) top_entities
    from ranked where rn <= 6 group by 1),
  agencies as (
    select r.target_outcome_id, array_agg(distinct e.name order by e.name) names
    from relationships r join entities e on e.id = r.source_entity_id
    where r.relationship_type in ('issued_rule', 'proposed_rule', 'shaped_policy')
      and e.type = 'government_body'
      and r.target_outcome_id in (select id from top)
    group by 1)
  select top.id, top.title, top.status, top.metadata->>'rule_action',
         case when jsonb_typeof(top.metadata->'fr_agencies') = 'array' and jsonb_array_length(top.metadata->'fr_agencies') > 0
              then (select array_agg(a) from jsonb_array_elements_text(top.metadata->'fr_agencies') a)
              else coalesce(ag.names, '{}'::text[]) end,
         top.date,
         case when top.metadata->>'fr_effective_on' ~ '^\d{4}-\d{2}-\d{2}$'
              then (top.metadata->>'fr_effective_on')::date end,
         coalesce(top.sectors, '{}'::text[]),
         top.named_count, top.topical_count, top.lobbied_count, top.supported_count,
         top.opposed_count, top.commented_count,
         coalesce(ents.top_entities, '[]'::jsonb)
  from top
  left join ents on ents.target_outcome_id = top.id
  left join agencies ag on ag.target_outcome_id = top.id
  order by top.named_count desc, top.topical_count desc, top.date desc nulls last, top.id;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_sector_breakdown()
 RETURNS TABLE(sector text, rule_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(s, 'untagged'), count(distinct po.id)
  from policy_outcomes po
  left join unnest(po.sectors) s on true
  where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')
  group by 1
  order by 2 desc, 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_deregulation_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rb as (
    select po.id, po.date, po.metadata->>'rule_action' action
    from policy_outcomes po
    where public.qpq_deregulation_bucket(po.metadata, po.title) in ('withdrawn', 'repealed', 'rollback_amendment')),
  other_amendments as (
    select public.qpq_deregulation_bucket(po.metadata, po.title) as bucket
    from policy_outcomes po
    where po.metadata->>'rule_action' = 'amended'
       or po.metadata->>'rule_subtype' = 'initial_de_novo_device_classification'),
  st as (
    select rb.date published_on, s.*
    from rb join outcome_stance_edges() s on s.target_outcome_id = rb.id
    where s.source_type not in ('government_body', 'legislative_body')),
  named_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'named'),
  topical_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'topical'
                 except select source_entity_id from named_cl),
  lda as (select * from lda_client_all_issue_spend())
  select jsonb_build_object(
    'withdrawn', (select count(*) from rb where action = 'withdrawn'),
    'repealed', (select count(*) from rb where action = 'repealed'),
    'amended', (select count(*) from rb where action = 'amended'),
    'technical_or_codifying_amendments', (select count(*) from other_amendments where bucket = 'technical_or_codifying_amendment'),
    'unassessed_amendments', (select count(*) from other_amendments where bucket = 'unassessed_amendment'),
    'scope_version', 2,
    'total', (select count(*) from rb),
    'rules_with_named_positions', (select count(distinct target_outcome_id) from st where evidence_class = 'named'),
    'rules_topical_only', (select count(*) from (select distinct target_outcome_id from st where evidence_class = 'topical'
                                                  except select target_outcome_id from st where evidence_class = 'named') q),
    'named_entities', (select count(distinct source_entity_id) from st where evidence_class = 'named'),
    'topical_only_entities', (select count(*) from (select distinct source_entity_id from st where evidence_class = 'topical'
                                                     except select source_entity_id from st where evidence_class = 'named') q),
    'named_edges', (select count(*) from st where evidence_class = 'named'),
    'topical_edges', (select count(*) from st where evidence_class = 'topical'),
    'edges_dated_before_publication', (select count(*) from st where edge_date is not null and edge_date < published_on),
    'named_clients', (select count(*) from named_cl),
    'named_clients_with_filings', (select count(*) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'named_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients', (select count(*) from topical_cl),
    'topical_clients_with_filings', (select count(*) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id));
$function$;

CREATE OR REPLACE FUNCTION public.get_election_impact(p_year integer DEFAULT NULL::integer, p_state text DEFAULT NULL::text, p_party text DEFAULT NULL::text, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
WITH rows_all AS (
  SELECT er.*,
    (er.metadata ? 'result_source_url' OR er.metadata ? 'result_source') AS result_sourced,
    (er.metadata->>'quarantined_reason') IS NOT NULL AS quarantined,
    make_date(er.election_year, 11, 1)
      + ((8 - extract(dow FROM make_date(er.election_year, 11, 1))::int) % 7) + 1 AS election_date
  FROM election_results er
),
rows_dedup AS MATERIALIZED (
  SELECT DISTINCT ON (candidate_entity_id, election_year) *
  FROM rows_all
  ORDER BY candidate_entity_id, election_year,
    (NOT quarantined) DESC, (source_url IS NOT NULL) DESC,
    (metadata ? 'fec_election_year') DESC, (election_type = 'general') DESC, created_at
),
cands AS MATERIALIZED (
  SELECT DISTINCT candidate_entity_id AS id FROM rows_dedup
),
clean AS (
  SELECT d.donor_id, d.recipient_id, d.amount, d.type,
    d.metadata->>'support_oppose' AS so,
    coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) AS cyc,
    don.type AS donor_type, don.name AS donor_name, coalesce(don.sectors, '{}'::text[]) AS donor_sectors,
    coalesce(don.metadata->>'fec_committee_type', '') AS donor_ct
  FROM cands c
  CROSS JOIN LATERAL (
    SELECT * FROM donations d
    WHERE d.recipient_id = c.id
      AND d.type IN ('pac', 'independent_expenditure')
      AND coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
  ) d
  JOIN entities don ON don.id = d.donor_id
),
kinds AS MATERIALIZED (
  SELECT c.*,
    CASE
      WHEN c.type = 'independent_expenditure' AND c.so = 'O' THEN 'ie_oppose'
      WHEN c.type = 'independent_expenditure' AND c.so = 'S' THEN 'ie_support'
      WHEN c.type = 'pac' AND c.donor_type = 'pac' AND c.donor_ct NOT IN ('H','S','P')
           AND c.amount > 0 AND c.amount <= 5000 THEN 'direct'
      ELSE NULL
    END AS kind
  FROM clean c
),
cand_money AS (
  SELECT r.id AS row_id,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'direct'), 0) AS pac_direct,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'ie_support'), 0) AS ie_support,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'ie_oppose'), 0) AS ie_oppose
  FROM rows_dedup r
  JOIN kinds k ON k.recipient_id = r.candidate_entity_id AND k.cyc = r.election_year AND k.kind IS NOT NULL
  GROUP BY r.id
),
filtered AS MATERIALIZED (
  SELECT r.*, coalesce(m.pac_direct, 0) AS pac_direct, coalesce(m.ie_support, 0) AS ie_support, coalesce(m.ie_oppose, 0) AS ie_oppose
  FROM rows_dedup r LEFT JOIN cand_money m ON m.row_id = r.id
  WHERE (p_year IS NULL OR r.election_year = p_year)
    AND (p_state IS NULL OR r.state = p_state)
    AND (p_party IS NULL OR r.party = p_party)
),
selected AS MATERIALIZED (
  SELECT f.*
  FROM filtered f
  WHERE f.pac_direct > 0 OR f.ie_support > 0 OR f.ie_oppose > 0
  ORDER BY greatest(f.pac_direct, f.ie_support, f.ie_oppose) DESC, f.candidate_entity_id
  LIMIT p_limit
),
donor_agg AS (
  SELECT s.id AS row_id, k.donor_id, k.donor_name, k.donor_type, k.donor_sectors, k.kind, sum(k.amount) AS amount
  FROM selected s
  JOIN kinds k ON k.recipient_id = s.candidate_entity_id AND k.cyc = s.election_year AND k.kind IS NOT NULL
  GROUP BY s.id, k.donor_id, k.donor_name, k.donor_type, k.donor_sectors, k.kind
),
donor_ranked AS (
  SELECT *, row_number() OVER (PARTITION BY row_id, (kind = 'ie_oppose') ORDER BY amount DESC) AS rn
  FROM donor_agg
),
donor_json AS (
  SELECT row_id,
    coalesce(jsonb_agg(jsonb_build_object(
      'entityId', donor_id, 'name', donor_name, 'type', donor_type, 'totalGiven', amount,
      'kind', kind, 'sectors', to_jsonb(donor_sectors)
    ) ORDER BY amount DESC) FILTER (WHERE kind <> 'ie_oppose' AND rn <= 5), '[]'::jsonb) AS top_donors,
    coalesce(jsonb_agg(jsonb_build_object(
      'entityId', donor_id, 'name', donor_name, 'type', donor_type, 'totalGiven', amount,
      'kind', kind, 'sectors', to_jsonb(donor_sectors)
    ) ORDER BY amount DESC) FILTER (WHERE kind = 'ie_oppose' AND rn <= 5), '[]'::jsonb) AS top_opposers
  FROM donor_ranked
  GROUP BY row_id
),
votes_after AS (
  SELECT DISTINCT ON (s.id, v.outcome_id)
    s.id AS row_id, v.outcome_id, v.vote_position, v.vote_date, po.title, po.status
  FROM selected s
  CROSS JOIN LATERAL (
    SELECT * FROM votes v WHERE v.member_entity_id = s.candidate_entity_id AND v.vote_date > s.election_date
  ) v
  JOIN policy_outcomes po ON po.id = v.outcome_id
  ORDER BY s.id, v.outcome_id, v.vote_date DESC
),
votes_ranked AS (
  SELECT *, row_number() OVER (PARTITION BY row_id ORDER BY vote_date DESC) AS rn, count(*) OVER (PARTITION BY row_id) AS n_after
  FROM votes_after
),
votes_json AS (
  SELECT row_id, max(n_after) AS votes_after_count,
    jsonb_agg(jsonb_build_object(
      'outcomeId', outcome_id, 'title', title, 'votePosition', vote_position,
      'status', status, 'voteDate', vote_date
    ) ORDER BY vote_date DESC) FILTER (WHERE rn <= 10) AS key_votes
  FROM votes_ranked
  GROUP BY row_id
),
votes_before AS (
  SELECT s.id AS row_id, count(DISTINCT v.outcome_id) AS n_before
  FROM selected s
  CROSS JOIN LATERAL (
    SELECT v.outcome_id FROM votes v WHERE v.member_entity_id = s.candidate_entity_id AND v.vote_date <= s.election_date
  ) v
  GROUP BY s.id
),
cards AS MATERIALIZED (
  SELECT jsonb_build_object(
    'rowId', s.id,
    'candidateId', s.candidate_entity_id,
    'candidateName', coalesce(e.name, 'Unknown'),
    'party', s.party, 'office', s.office, 'state', s.state, 'district', s.district,
    'electionYear', s.election_year, 'electionDate', s.election_date,
    'won', CASE WHEN s.result_sourced THEN s.won ELSE NULL END,
    'resultSourced', s.result_sourced,
    'resultSourceUrl', coalesce(s.metadata->>'result_source_url', s.metadata->>'result_source'),
    'incumbent', s.incumbent,
    'totalRaised', s.total_raised,
    'totalRaisedSourced', (s.source_url IS NOT NULL AND s.metadata ? 'fec_election_year'),
    'sourceUrl', s.source_url,
    'totalPacMoney', s.pac_direct,
    'ieSupportMoney', s.ie_support,
    'ieOpposingMoney', s.ie_oppose,
    'topDonors', coalesce(dj.top_donors, '[]'::jsonb),
    'topOpposers', coalesce(dj.top_opposers, '[]'::jsonb),
    'keyVotes', coalesce(vj.key_votes, '[]'::jsonb),
    'votesAfterCount', coalesce(vj.votes_after_count, 0),
    'votesBeforeCount', coalesce(vb.n_before, 0)
  ) AS card, greatest(s.pac_direct, s.ie_support, s.ie_oppose) AS rank_key, s.candidate_entity_id
  FROM selected s
  LEFT JOIN entities e ON e.id = s.candidate_entity_id
  LEFT JOIN donor_json dj ON dj.row_id = s.id
  LEFT JOIN votes_json vj ON vj.row_id = s.id
  LEFT JOIN votes_before vb ON vb.row_id = s.id
),
stats_2024 AS (
  SELECT
    count(*) AS candidates,
    count(*) FILTER (WHERE pac_direct > 0) AS backed_direct,
    count(*) FILTER (WHERE ie_support > 0) AS backed_ie,
    count(*) FILTER (WHERE result_sourced) AS sourced_results,
    count(*) FILTER (WHERE pac_direct > 0 AND result_sourced) AS backed_direct_sourced,
    count(*) FILTER (WHERE pac_direct > 0 AND result_sourced AND won) AS backed_direct_winners,
    count(*) FILTER (WHERE ie_oppose > 0 AND result_sourced) AS opposed_sourced,
    count(*) FILTER (WHERE ie_oppose > 0 AND result_sourced AND NOT won) AS opposed_defeats,
    coalesce(sum(pac_direct), 0) AS pac_direct_total,
    coalesce(sum(ie_support), 0) AS ie_support_total,
    coalesce(sum(ie_oppose), 0) AS ie_oppose_total
  FROM filtered WHERE election_year = 2024
)
SELECT jsonb_build_object(
  'races', (SELECT coalesce(jsonb_agg(card ORDER BY rank_key DESC, candidate_entity_id), '[]'::jsonb) FROM cards),
  'stats', jsonb_build_object(
    'totalRows', (SELECT count(*) FROM rows_all),
    'candidateCycles', (SELECT count(*) FROM rows_dedup),
    'quarantinedRows', (SELECT count(*) FROM rows_all WHERE quarantined),
    'sourcedResultRows', (SELECT count(*) FROM rows_dedup WHERE result_sourced),
    'cycles', (SELECT coalesce(jsonb_agg(DISTINCT election_year), '[]'::jsonb) FROM rows_dedup),
    'year2024', (SELECT to_jsonb(s) FROM stats_2024 s),
    'shown', (SELECT count(*) FROM selected),
    'shownWithDonorsAndPostElectionVotes', (SELECT count(*) FROM cards c WHERE jsonb_array_length(c.card->'topDonors') > 0 AND (c.card->>'votesAfterCount')::int > 0)
  )
);
$function$;

CREATE OR REPLACE FUNCTION public.get_entity_news(p_entity_id uuid, p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, url text, title text, source_domain text, published_at timestamp with time zone, tone_score numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    na.id,
    na.url,
    na.title,
    na.source_domain,
    na.published_at,
    na.tone_score
  FROM news_articles na
  WHERE p_entity_id = ANY(na.entity_ids)
  ORDER BY na.published_at DESC
  LIMIT p_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_entity_profile_stats(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with
  given as (
    select type, metadata->>'support_oppose' as so, amount
    from donations
    where donor_id = p_entity_id
      and (p_cycle is null or cycle = p_cycle::integer)
      and qpq_donation_countable(metadata, 'given')
  ),
  given_agg as (
    select
      coalesce(sum(amount), 0) as total_given,
      coalesce(sum(amount) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication'), 0) as given_direct,
      count(*) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication') as given_direct_count,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'S'), 0) as given_ie_support,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'O'), 0) as given_ie_oppose,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'
        and so is distinct from 'S' and so is distinct from 'O'), 0) as given_ie_unknown,
      coalesce(sum(amount) filter (where type = 'electioneering_communication'), 0) as given_ec,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'), 0) as total_dm_ie_spent
    from given
  ),
  received as (
    select type, metadata->>'support_oppose' as so, amount
    from donations
    where recipient_id = p_entity_id
      and (p_cycle is null or cycle = p_cycle::integer)
      and qpq_donation_countable(metadata, 'received')
  ),
  received_agg as (
    select
      coalesce(sum(amount) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication'), 0) as received_direct,
      count(*) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication') as received_direct_count,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'S'), 0) as received_ie_support,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'O'), 0) as received_ie_oppose,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'
        and so is distinct from 'S' and so is distinct from 'O'), 0) as received_ie_unknown,
      coalesce(sum(amount) filter (where type = 'electioneering_communication'), 0) as received_ec
    from received
  ),
  inflow_probe as (
    select exists (
      select 1 from donations
      where recipient_id = p_entity_id
        and type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication'
        and qpq_donation_countable(metadata, 'received')
    ) as inflows_ingested
  ),
  cycles as (
    select distinct cycle as c
    from donations
    where cycle is not null
      and (
        (donor_id = p_entity_id and qpq_donation_countable(metadata, 'given'))
        or
        (recipient_id = p_entity_id and qpq_donation_countable(metadata, 'received'))
      )
    order by c desc
  )
  select jsonb_build_object(
    'stats_version',             338,
    'total_given',               (select total_given from given_agg),
    'total_received_direct',     (select received_direct from received_agg),
    'total_received_ie_support', (select received_ie_support from received_agg),
    'total_received_ie_oppose',  (select received_ie_oppose from received_agg),
    'total_received_ie_unknown', (select received_ie_unknown from received_agg),
    'total_dm_ie_spent',         (select total_dm_ie_spent from given_agg),
    'total_dm_ec_spent',         (select given_ec from given_agg),
    'available_cycles',          coalesce((select jsonb_agg(c) from cycles), '[]'::jsonb),
    'given_direct',              (select given_direct from given_agg),
    'given_direct_count',        (select given_direct_count from given_agg),
    'given_ie_support',          (select given_ie_support from given_agg),
    'given_ie_oppose',           (select given_ie_oppose from given_agg),
    'given_ie_unknown',          (select given_ie_unknown from given_agg),
    'given_ec',                  (select given_ec from given_agg),
    'received_direct',           (select received_direct from received_agg),
    'received_direct_count',     (select received_direct_count from received_agg),
    'received_ie_support',       (select received_ie_support from received_agg),
    'received_ie_oppose',        (select received_ie_oppose from received_agg),
    'received_ie_unknown',       (select received_ie_unknown from received_agg),
    'received_ec',               (select received_ec from received_agg),
    'inflows_ingested',          (select inflows_ingested from inflow_probe)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_entity_profile_stats_cached(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_key       text := coalesce(p_cycle, 'all');
  v_stats     jsonb;
  v_watermark timestamptz;
begin
  select coalesce(max(updated_at), '-infinity'::timestamptz)
    into v_watermark
    from homepage_stats_cache;

  select c.stats into v_stats
    from entity_profile_stats_cache c
   where c.entity_id = p_entity_id
     and c.cycle_key = v_key
     and c.updated_at >= v_watermark
     and c.updated_at > now() - interval '8 days'
     and coalesce((c.stats->>'stats_version')::int, 0) >= 338;
  if found then
    return v_stats;
  end if;

  v_stats := get_entity_profile_stats(p_entity_id, p_cycle);

  insert into entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  values (p_entity_id, v_key, v_stats, now())
  on conflict (entity_id, cycle_key)
  do update set stats = excluded.stats, updated_at = excluded.updated_at;

  return v_stats;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_fara_by_country(n integer DEFAULT 20)
 RETURNS TABLE(country text, registration_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT
    e.metadata->>'country' AS country,
    count(*) AS registration_count
  FROM entities e
  WHERE 'fara' = ANY(e.sectors)
    AND e.metadata->>'country' IS NOT NULL
  GROUP BY e.metadata->>'country'
  ORDER BY registration_count DESC
  LIMIT n;
$function$;

CREATE OR REPLACE FUNCTION public.get_fara_country(p_country text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
WITH principals AS (
  SELECT id, name, description, metadata->>'country' AS country
  FROM entities
  WHERE sectors @> ARRAY['fara']
    AND metadata->>'country' = p_country
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id,
         r.target_entity_id AS principal_id
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
agent_principals AS (
  SELECT agent_id, jsonb_agg(DISTINCT principal_id) AS principal_ids
  FROM agent_rels
  GROUP BY agent_id
)
SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM principals) THEN NULL ELSE
  jsonb_build_object(
    'country', p_country,
    'principals', (
      SELECT jsonb_agg(
               jsonb_build_object(
                 'id', id, 'name', name,
                 'description', description, 'country', country
               ) ORDER BY name)
      FROM principals
    ),
    'agents', coalesce((
      SELECT jsonb_agg(
               jsonb_build_object(
                 'id', e.id, 'name', e.name, 'description', e.description,
                 'principalIds', ap.principal_ids
               ) ORDER BY e.name)
      FROM agent_principals ap
      JOIN entities e ON e.id = ap.agent_id
    ), '[]'::jsonb),
    'totalRegistrations', (SELECT count(*) FROM agent_rels)
  )
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_fara_data()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
WITH principals AS (
  SELECT id, name, description, metadata->>'country' AS country
  FROM entities
  WHERE 'fara' = ANY(sectors)
    AND metadata->>'country' IS NOT NULL
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id,
         r.target_entity_id AS principal_id,
         p.country
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
agent_country AS (
  SELECT ar.agent_id,
         ar.country,
         jsonb_agg(DISTINCT ar.principal_id) AS principal_ids
  FROM agent_rels ar
  GROUP BY ar.agent_id, ar.country
),
agent_details AS (
  SELECT e.id, e.name, e.description
  FROM entities e
  WHERE e.id IN (SELECT DISTINCT agent_id FROM agent_rels)
),
country_principals AS (
  SELECT country,
         jsonb_agg(
           jsonb_build_object(
             'id', id, 'name', name,
             'description', description, 'country', country
           ) ORDER BY name
         ) AS principals
  FROM principals
  GROUP BY country
),
country_agents AS (
  SELECT ac.country,
         jsonb_agg(
           jsonb_build_object(
             'id', ad.id, 'name', ad.name, 'description', ad.description,
             'principalIds', ac.principal_ids
           ) ORDER BY ad.name
         ) AS agents
  FROM agent_country ac
  JOIN agent_details ad ON ad.id = ac.agent_id
  GROUP BY ac.country
),
country_reg_counts AS (
  SELECT country, count(*) AS total_registrations
  FROM agent_rels
  GROUP BY country
)
SELECT coalesce(jsonb_agg(
  jsonb_build_object(
    'country', cp.country,
    'principals', cp.principals,
    'agents', coalesce(ca.agents, '[]'::jsonb),
    'totalRegistrations', coalesce(crc.total_registrations, 0)
  ) ORDER BY coalesce(crc.total_registrations, 0) DESC
), '[]'::jsonb)
FROM country_principals cp
LEFT JOIN country_agents ca ON ca.country = cp.country
LEFT JOIN country_reg_counts crc ON crc.country = cp.country;
$function$;

CREATE OR REPLACE FUNCTION public.get_fara_index()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
WITH principals AS (
  SELECT id, metadata->>'country' AS country
  FROM entities
  WHERE sectors @> ARRAY['fara']
    AND metadata->>'country' IS NOT NULL
),
agent_rels AS (
  SELECT r.source_entity_id AS agent_id, p.country
  FROM relationships r
  JOIN principals p ON p.id = r.target_entity_id
  WHERE r.relationship_type = 'employed_by'
),
principal_counts AS (
  SELECT country, count(*) AS principals
  FROM principals
  GROUP BY country
),
agent_counts AS (
  SELECT country,
         count(DISTINCT agent_id) AS agents,
         count(*) AS registrations
  FROM agent_rels
  GROUP BY country
)
SELECT jsonb_build_object(
  'countries', coalesce((
    SELECT jsonb_agg(
             jsonb_build_object(
               'country', pc.country,
               'principals', pc.principals,
               'agents', coalesce(ac.agents, 0),
               'totalRegistrations', coalesce(ac.registrations, 0)
             ) ORDER BY coalesce(ac.registrations, 0) DESC)
    FROM principal_counts pc
    LEFT JOIN agent_counts ac ON ac.country = pc.country
  ), '[]'::jsonb),
  'distinctAgents', (SELECT count(DISTINCT agent_id) FROM agent_rels)
);
$function$;

CREATE OR REPLACE FUNCTION public.get_geo_state_totals()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '120s'
AS $function$
declare
  result jsonb;
begin
  with direct as (
    select d.donor_id, d.recipient_id, d.amount
    from donations d
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
  ),
  contributors as (
    select e.id, e.name, upper(e.metadata->>'fec_state') as st
    from entities e
    where e.metadata->>'fec_state' ~ '^[A-Za-z]{2}$'
  ),
  recipients as (
    select e.id, e.name, upper(coalesce(
      (select er.state from election_results er
         where er.candidate_entity_id = e.id and er.state ~ '^[A-Za-z]{2}$' and upper(er.state) <> 'US'
         order by er.election_year desc limit 1),
      case when e.metadata->>'fec_candidate_state' ~ '^[A-Za-z]{2}$' then e.metadata->>'fec_candidate_state' end,
      case when e.type = 'person' and e.metadata->>'state' ~ '^[A-Za-z]{2}$' then e.metadata->>'state' end
    )) as st
    from entities e
    where e.id in (select distinct recipient_id from donations)
  ),
  by_contrib as (
    select c.st, c.id, c.name, sum(d.amount) as total
    from direct d join contributors c on c.id = d.donor_id
    group by c.st, c.id, c.name
  ),
  by_cand as (
    select r.st, r.id, r.name, sum(d.amount) as total
    from direct d join recipients r on r.id = d.recipient_id
    where r.st is not null
    group by r.st, r.id, r.name
  ),
  contrib_states as (
    select st, count(*) as contributor_count, sum(total) as total_given,
           (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'total', total) order by total desc)
              from (select id, name, total from by_contrib b2 where b2.st = b.st order by total desc limit 5) t) as top_contributors
    from by_contrib b group by st
  ),
  cand_states as (
    select st, count(*) as candidate_count, sum(total) as total_received,
           (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'total', total) order by total desc)
              from (select id, name, total from by_cand b2 where b2.st = b.st order by total desc limit 5) t) as top_candidates
    from by_cand b group by st
  ),
  all_states as (select st from contrib_states union select st from cand_states)
  select jsonb_build_object(
    'definition', 'v293_direct_countable_by_contributor_state_and_candidate_state',
    'states', coalesce(jsonb_agg(jsonb_build_object(
      'state', s.st,
      'contributor_count', coalesce(cs.contributor_count, 0),
      'total_given', coalesce(cs.total_given, 0),
      'top_contributors', coalesce(cs.top_contributors, '[]'::jsonb),
      'candidate_count', coalesce(ks.candidate_count, 0),
      'total_received', coalesce(ks.total_received, 0),
      'top_candidates', coalesce(ks.top_candidates, '[]'::jsonb)
    ) order by coalesce(cs.total_given,0) + coalesce(ks.total_received,0) desc), '[]'::jsonb)
  ) into result
  from all_states s
  left join contrib_states cs on cs.st = s.st
  left join cand_states ks on ks.st = s.st;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_government_body_connection_counts(p_entity_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    -- lobbying, money, investment, research funding or contracts pointed AT the agency
    'industry_edges', (
      SELECT count(*) FROM relationships
      WHERE target_entity_id = p_entity_id
        AND relationship_type IN ('lobbied_for', 'gave_money_to', 'invested_in', 'funded_research_at', 'contracted_with')),
    -- public comments filed on the agency's rules
    'rule_comments', (
      SELECT count(*) FROM relationships
      WHERE target_entity_id = p_entity_id AND relationship_type = 'commented_on'),
    -- people moving between the agency and outside employers / appointments
    'revolving_door_edges', (
      SELECT count(*) FROM relationships
      WHERE (source_entity_id = p_entity_id OR target_entity_id = p_entity_id)
        AND relationship_type IN ('worked_for', 'employed_by', 'appointed')),
    -- distinct rules the agency issued or proposed
    'rules_issued', (
      SELECT count(DISTINCT target_outcome_id) FROM relationships
      WHERE source_entity_id = p_entity_id
        AND relationship_type IN ('issued_rule', 'proposed_rule')
        AND target_outcome_id IS NOT NULL),
    -- distinct enforcement outcomes linked to the agency
    'enforcement_outcomes', (
      SELECT count(DISTINCT r.target_outcome_id)
      FROM relationships r JOIN policy_outcomes o ON o.id = r.target_outcome_id
      WHERE r.source_entity_id = p_entity_id AND o.type = 'enforcement'),
    -- what the old tile called "Enforcement actions"
    'stance_edges', (
      SELECT count(*) FROM relationships
      WHERE source_entity_id = p_entity_id
        AND relationship_type IN ('opposed', 'enabled', 'benefited')),
    'total_edges', (
      SELECT count(*) FROM relationships
      WHERE source_entity_id = p_entity_id OR target_entity_id = p_entity_id)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_hero_donor_cards(donor_ids uuid[])
 RETURNS TABLE(donor_id uuid, donor_name text, tracked_total numeric, top_recipient_id uuid, top_recipient_name text, top_recipient_amount numeric, top_cycle integer, top_cycle_amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with scoped as (
    select d.donor_id, d.recipient_id, d.cycle, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and d.source_url ilike '%fec.gov%'
      and d.cycle is not null and d.cycle <= 2024
      and coalesce(d.type, '') not in ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
  ),
  totals as (select donor_id, sum(amount) as tracked_total from scoped group by donor_id),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name, sum(s.amount) as amt,
             row_number() over (partition by s.donor_id order by sum(s.amount) desc) as rn
      from scoped s join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  ),
  cycles as (
    select donor_id, cycle, amt from (
      select donor_id, cycle, sum(amount) as amt,
             row_number() over (partition by donor_id order by sum(amount) desc) as rn
      from scoped where cycle is not null group by donor_id, cycle
    ) c where rn = 1
  )
  select t.donor_id, e.name, t.tracked_total, r.recipient_id, r.recipient_name, r.amt, c.cycle, c.amt
  from totals t
  join entities e on e.id = t.donor_id
  left join recips r on r.donor_id = t.donor_id
  left join cycles c on c.donor_id = t.donor_id
  order by t.tracked_total desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_hero_donor_cycle_cards(donor_ids uuid[], p_cycle integer)
 RETURNS TABLE(donor_id uuid, tracked_cycle numeric, top_recipient_id uuid, top_recipient_name text, top_recipient_amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with scoped as (
    select d.donor_id, d.recipient_id, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and d.source_url ilike '%fec.gov%'
      and d.cycle = p_cycle
      and coalesce(d.type, '') not in ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
  ),
  totals as (select donor_id, sum(amount) as tracked_cycle from scoped group by donor_id),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name, sum(s.amount) as amt,
             row_number() over (partition by s.donor_id order by sum(s.amount) desc) as rn
      from scoped s join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  )
  select t.donor_id, t.tracked_cycle, r.recipient_id, r.recipient_name, r.amt
  from totals t
  left join recips r on r.donor_id = t.donor_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_homepage_top_connected(n integer DEFAULT 8)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, entity_description text, sectors text[], degree bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub
    group by id
    order by deg desc
    limit 50
  )
  select
    e.id as entity_id,
    e.name as entity_name,
    e.type as entity_type,
    e.description as entity_description,
    e.sectors,
    d.deg as degree
  from degrees d
  join entities e on e.id = d.id
  where e.type != 'government_body'
  order by d.deg desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_homepage_tracked_agencies(n integer DEFAULT 8)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_description text, sectors text[], degree bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub
    group by id
  )
  select
    e.id as entity_id,
    e.name as entity_name,
    e.description as entity_description,
    e.sectors,
    coalesce(d.deg, 0) as degree
  from entities e
  left join degrees d on d.id = e.id
  where e.type = 'government_body'
  order by coalesce(d.deg, 0) desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_industry_network(p_sector text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '30s'
AS $function$
declare
  result jsonb;
  sector_alt text;
begin
  sector_alt := replace(p_sector, '_', ' ');

  with members as (
    select e.id, e.name, e.type, e.description,
           (e.metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
            or e.id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities e
    where p_sector = any(e.sectors) or sector_alt = any(e.sectors)
  ),
  pacs as (
    select * from members where type = 'pac' and not is_candidate_committee and not is_campaign_committee
  ),
  outflows as (
    select d.donor_id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S' then 'ie_support'
             when d.type = 'independent_expenditure' then 'ie_unknown'
             when d.type = 'electioneering_communication' then 'ec'
             when rec.type = 'person' or rec.metadata->>'fec_candidate_id' is not null
                  or coalesce(rec.metadata->>'fec_committee_type','') in ('H','S','P')
                  or coalesce(rec.metadata->>'fec_committee_designation','') in ('P','A')
               then 'direct_candidate'
             else 'direct_committee'
           end as kind,
           (p_sector = any(coalesce(rec.sectors,'{}'::text[])) or sector_alt = any(coalesce(rec.sectors,'{}'::text[]))) as recipient_in_sector,
           rec.name as recipient_name, rec.type as recipient_type, rec.description as recipient_description
    from donations d
    join pacs p on p.id = d.donor_id
    left join entities rec on rec.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
  ),
  inflows as (
    select d.donor_id, d.recipient_id, d.amount,
           don.name as donor_name, don.type as donor_type, don.description as donor_description
    from donations d
    join pacs p on p.id = d.recipient_id
    join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata, 'received')
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and not (p_sector = any(coalesce(don.sectors,'{}'::text[])) or sector_alt = any(coalesce(don.sectors,'{}'::text[])))
  ),
  pac_rows as (
    select p.id, p.name, p.type, p.description,
           coalesce(sum(o.amount) filter (where o.kind = 'direct_candidate'),0) as tracked_dollars,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_support'),0) as ie_support,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_oppose'),0) as ie_oppose,
           coalesce(sum(o.amount) filter (where o.kind = 'direct_committee'),0) as to_committees
    from pacs p left join outflows o on o.donor_id = p.id
    group by p.id, p.name, p.type, p.description
  ),
  donor_rows as (
    select donor_id as id, donor_name as name, donor_type as type, donor_description as description,
           sum(amount) as tracked_dollars
    from inflows group by 1,2,3,4 order by tracked_dollars desc limit 10
  ),
  recipient_rows as (
    select recipient_id as id, recipient_name as name, recipient_type as type, recipient_description as description,
           coalesce(sum(amount) filter (where kind = 'direct_candidate'),0) as tracked_dollars,
           coalesce(sum(amount) filter (where kind = 'ie_support'),0) as ie_support
    from outflows
    where kind in ('direct_candidate','ie_support')
    group by 1,2,3,4
    order by (coalesce(sum(amount) filter (where kind = 'direct_candidate'),0) + coalesce(sum(amount) filter (where kind = 'ie_support'),0)) desc
    limit 10
  ),
  outcome_rows as (
    select r.target_outcome_id as id, count(*) as position_count
    from relationships r
    where r.source_entity_id in (select id from members)
      and r.target_outcome_id is not null
      and r.relationship_type in ('lobbied_for','advocated_for','commented_on','shaped_policy','issued_rule','proposed_rule','priority_bill_for')
      and r.metadata->>'inference_basis' is null
    group by 1 order by position_count desc limit 10
  ),
  lobbying as (
    select coalesce(sum(lf.amount),0) as total
    from lobbying_filings lf
    where lf.client_entity_id in (select id from members)
      and lf.metadata->>'superseded_by_amendment' is null
      and lf.metadata->>'excluded_reason' is null
  )
  select jsonb_build_object(
    'slug', p_sector,
    'member_count', (select count(*) from members),
    'pac_count', (select count(*) from pacs),
    'pacs', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description,
        'tracked_dollars', tracked_dollars, 'ie_support', ie_support, 'ie_oppose', ie_oppose, 'to_committees', to_committees
      ) order by (tracked_dollars + ie_support) desc), '[]'::jsonb)
      from (select * from pac_rows order by (tracked_dollars + ie_support) desc limit 10) x),
    'top_donors', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description, 'tracked_dollars', tracked_dollars
      ) order by tracked_dollars desc), '[]'::jsonb) from donor_rows),
    'top_recipients', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description,
        'tracked_dollars', tracked_dollars, 'ie_support', ie_support
      ) order by (tracked_dollars + ie_support) desc), '[]'::jsonb) from recipient_rows),
    'top_outcomes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', po.id, 'title', po.title, 'type', po.type, 'status', po.status,
        'rule_action', po.metadata->>'rule_action', 'position_count', orw.position_count
      ) order by orw.position_count desc), '[]'::jsonb)
      from outcome_rows orw join policy_outcomes po on po.id = orw.id),
    'total_pac_giving', (select coalesce(sum(amount),0) from outflows where kind = 'direct_candidate'),
    'total_pac_to_committees', (select coalesce(sum(amount),0) from outflows where kind = 'direct_committee'),
    'total_intra_sector', (select coalesce(sum(amount),0) from outflows where kind = 'direct_committee' and recipient_in_sector),
    'total_independent_expenditures', (select coalesce(sum(amount),0) from outflows where kind = 'ie_support'),
    'total_oppose_spending', (select coalesce(sum(amount),0) from outflows where kind = 'ie_oppose'),
    'total_pac_receipts', (select coalesce(sum(amount),0) from inflows),
    'total_lobbying', (select total from lobbying)
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_insider_trading_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  result jsonb;
BEGIN
  WITH trades_enriched AS (
    SELECT
      ft.id,
      ft.member_entity_id,
      e.name AS member_name,
      e.metadata->>'party' AS party,
      e.metadata->>'state' AS state,
      ft.chamber,
      ft.ticker,
      ft.asset_name,
      ft.transaction_type,
      ft.amount_range_low,
      ft.amount_range_high,
      ft.transaction_date,
      ft.disclosure_date,
      ft.metadata->>'committee' AS committee,
      ft.metadata->>'note' AS note,
      coalesce(ft.metadata->>'source_api', ft.metadata->>'source', 'senate_stock_watcher') AS source_api
    FROM financial_transactions ft
    JOIN entities e ON e.id = ft.member_entity_id
    ORDER BY ft.transaction_date DESC NULLS LAST
  ),
  stats AS (
    SELECT
      count(*) AS total_trades,
      count(*) FILTER (WHERE transaction_type = 'purchase') AS total_buys,
      -- sales are rows filed as sales; exchanges are a separate transaction type, not sales
      count(*) FILTER (WHERE transaction_type = 'sale') AS total_sells,
      count(*) FILTER (WHERE transaction_type NOT IN ('purchase', 'sale')) AS total_exchanges,
      count(DISTINCT member_entity_id) AS total_members,
      coalesce(sum((amount_range_low + amount_range_high) / 2.0), 0) AS total_value,
      coalesce(sum(amount_range_low), 0) AS total_value_low,
      coalesce(sum(amount_range_high), 0) AS total_value_high,
      count(*) FILTER (WHERE disclosure_date IS NOT NULL) AS trades_with_disclosure
    FROM trades_enriched
  ),
  coverage AS (
    SELECT source_api, chamber, count(*) AS trades,
           min(transaction_date) AS from_date, max(transaction_date) AS to_date,
           count(*) FILTER (WHERE disclosure_date IS NOT NULL) AS with_disclosure
    FROM trades_enriched
    GROUP BY source_api, chamber
  ),
  -- Recent policy outcomes as timeline events (limit 200). These are NOT
  -- matched to tickers or members; the client labels them as general context.
  outcome_events AS (
    SELECT
      'outcome_' || id AS id,
      title || coalesce(' (' || status || ')', '') AS headline,
      description,
      date AS event_date,
      CASE WHEN type = 'regulation' THEN 'regulatory' ELSE 'legislation' END AS category,
      4 AS significance
    FROM policy_outcomes
    WHERE date IS NOT NULL
    ORDER BY date DESC
    LIMIT 200
  )
  SELECT jsonb_build_object(
    'trades', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'memberId', member_entity_id,
      'memberName', member_name,
      'party', party,
      'state', state,
      'chamber', chamber,
      'ticker', ticker,
      'assetName', asset_name,
      'transactionType', transaction_type,
      'amountLow', amount_range_low,
      'amountHigh', amount_range_high,
      'transactionDate', transaction_date,
      'disclosureDate', disclosure_date,
      'committee', committee,
      'note', note,
      'source', source_api
    )), '[]'::jsonb) FROM trades_enriched),
    'stats', (SELECT jsonb_build_object(
      'totalTrades', total_trades,
      'totalBuys', total_buys,
      'totalSells', total_sells,
      'totalExchanges', total_exchanges,
      'totalMembers', total_members,
      'totalEstimatedValue', total_value,
      'totalValueLow', total_value_low,
      'totalValueHigh', total_value_high,
      'tradesWithDisclosure', trades_with_disclosure
    ) FROM stats),
    'coverage', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'source', source_api, 'chamber', chamber, 'trades', trades,
      'from', from_date, 'to', to_date, 'withDisclosure', with_disclosure
    ) ORDER BY from_date), '[]'::jsonb) FROM coverage),
    'newsEvents', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'headline', headline,
      'description', description,
      'eventDate', event_date,
      'category', category,
      'significance', significance,
      'tickers', '[]'::jsonb,
      'url', null
    )), '[]'::jsonb) FROM outcome_events)
  ) INTO result;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_insider_trading_index_counts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with co as (
    -- same collapse key as /insider-trading/co-trading: one row per congressional trade
    select distinct member_name, member_txn_date, ticker, member_txn_type, member_amount_low, member_amount_high
    from get_cotrading_events(30) where same_direction
  )
  select jsonb_build_object(
    'corpInsiders', (select count(*) from insider_scores),
    'corpCompanies', (select count(distinct ticker) from insider_scores where ticker is not null),
    'corpTradesAll', (select count(*) from insider_trades),
    'corpTradesOpenMarket', (select count(*) from insider_trades
                              where transaction_type in ('buy','sell')
                                and coalesce(metadata->>'future_dated','') <> 'true'),
    'corpTradesFutureDated', (select count(*) from insider_trades where metadata->>'future_dated' = 'true'),
    'congTrades', (select count(*) from financial_transactions),
    'congMembers', (select count(distinct member_entity_id) from financial_transactions),
    'congTradesWithDisclosure', (select count(*) from financial_transactions where disclosure_date is not null),
    'congFrom', (select min(transaction_date) from financial_transactions),
    'congTo', (select max(transaction_date) from financial_transactions),
    'coTrades', (select count(*) from co)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_israel_lobby_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  result jsonb;
BEGIN
  WITH lobby_entities AS (
    SELECT id, name, type, description, metadata, external_ids, sectors
    FROM entities
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  lobby_pacs AS (
    SELECT id, name,
      CASE WHEN metadata->'fec_cycle_totals'->>'cycle' ~ '^[0-9]{4}$'
           THEN (metadata->'fec_cycle_totals'->>'cycle')::int END AS fec_cycle
    FROM lobby_entities WHERE type = 'pac'
  ),
  lobby_outcomes AS (
    SELECT id, title, type, status, description
    FROM policy_outcomes
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  pac_donations AS (
    SELECT
      d.donor_id,
      d.recipient_id,
      d.amount,
      coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) AS cyc,
      CASE
        WHEN d.type = 'independent_expenditure' AND d.metadata->>'support_oppose' = 'O' THEN 'ie_oppose'
        WHEN d.type = 'independent_expenditure' AND d.metadata->>'support_oppose' = 'S' THEN 'ie_support'
        WHEN d.type = 'independent_expenditure' THEN 'ie_unknown'
        ELSE 'direct'
      END AS kind,
      CASE
        WHEN r.type = 'person' THEN 'candidate'
        WHEN r.type = 'pac' AND r.metadata->>'fec_committee_type' IN ('H','S','P') THEN 'candidate_committee'
        ELSE 'transfer'
      END AS recipient_kind
    FROM donations d
    JOIN lobby_pacs lp ON lp.id = d.donor_id
    JOIN entities r ON r.id = d.recipient_id
    WHERE coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
  ),
  recipient_totals AS (
    SELECT
      r.id, r.name, r.type AS entity_type, pd.recipient_kind,
      r.metadata->>'party' AS party,
      coalesce(r.metadata->>'state', r.metadata->>'fec_candidate_state') AS state,
      r.metadata->>'chamber' AS chamber,
      coalesce(r.external_ids->>'fec_candidate_id', r.metadata->>'fec_candidate_id') AS fec_candidate_id,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'direct'), 0) AS total_direct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_support'), 0) AS total_ie_support,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_oppose'), 0) AS total_opposed
    FROM pac_donations pd
    JOIN entities r ON r.id = pd.recipient_id
    WHERE pd.recipient_kind IN ('candidate', 'candidate_committee')
    GROUP BY r.id, r.name, r.type, pd.recipient_kind, r.metadata, r.external_ids
  ),
  recipient_donors AS (
    SELECT x.recipient_id,
      jsonb_agg(jsonb_build_object(
        'pacName', lp.name,
        'amount', x.amt,
        'supportOppose', CASE WHEN x.kind = 'ie_oppose' THEN 'O' ELSE 'S' END,
        'kind', x.kind
      ) ORDER BY x.amt DESC) AS donors
    FROM (
      SELECT recipient_id, donor_id, kind, sum(amount) AS amt
      FROM pac_donations
      WHERE kind <> 'ie_unknown'
      GROUP BY recipient_id, donor_id, kind
    ) x
    JOIN lobby_pacs lp ON lp.id = x.donor_id
    GROUP BY x.recipient_id
  ),
  transfers AS (
    SELECT lp.id AS pac_id, lp.name AS pac_name, r.id AS recipient_id, r.name AS recipient_name,
      r.type AS recipient_type, sum(pd.amount) AS amount, count(*) AS item_count
    FROM pac_donations pd
    JOIN lobby_pacs lp ON lp.id = pd.donor_id
    JOIN entities r ON r.id = pd.recipient_id
    WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct'
    GROUP BY lp.id, lp.name, r.id, r.name, r.type
  ),
  pac_inflow AS (
    SELECT d.recipient_id AS pac_id, sum(d.amount) AS inflow, count(*) AS inflow_items,
      sum(d.amount) FILTER (WHERE coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) = lp.fec_cycle) AS cycle_inflow
    FROM donations d
    JOIN lobby_pacs lp ON lp.id = d.recipient_id
    WHERE coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
    GROUP BY d.recipient_id
  ),
  pac_summaries AS (
    SELECT
      lp.id, lp.name, le.description, lp.fec_cycle,
      le.external_ids->>'fec_committee_id' AS fec_committee_id,
      le.metadata->'fec_cycle_totals' AS fec_cycle_totals,
      le.metadata->'fec_divergence_pct' AS fec_divergence_pct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'direct'), 0) AS total_direct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'ie_support'), 0) AS total_ie_support,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_oppose'), 0) AS total_oppose,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct'), 0) AS total_transfers,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind <> 'ie_unknown'), 0) AS tracked_outflow,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'direct' AND pd.cyc = lp.fec_cycle), 0) AS cycle_contrib_transfers,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind IN ('ie_support','ie_oppose') AND pd.cyc = lp.fec_cycle), 0) AS cycle_ie,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind IN ('direct','ie_support')) AS recipient_count,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct') AS transfer_count
    FROM lobby_pacs lp
    JOIN lobby_entities le ON le.id = lp.id
    LEFT JOIN pac_donations pd ON pd.donor_id = lp.id
    GROUP BY lp.id, lp.name, lp.fec_cycle, le.description, le.external_ids, le.metadata
  ),
  outcome_vote_counts AS (
    SELECT r.target_outcome_id AS outcome_id, count(*) AS vote_count
    FROM relationships r
    WHERE r.relationship_type = 'voted_on'
      AND r.target_outcome_id IN (SELECT id FROM lobby_outcomes)
    GROUP BY r.target_outcome_id
  ),
  lobby_orgs AS (
    SELECT id, name, description
    FROM lobby_entities
    WHERE type = 'organization' AND NOT (metadata ? 'fec_original_name')
  )
  SELECT jsonb_build_object(
    'pacs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description,
      'totalSpent', total_direct + total_ie_support, 'totalSupport', total_direct + total_ie_support,
      'totalDirect', total_direct, 'totalIeSupport', total_ie_support,
      'totalOppose', total_oppose, 'totalTransfers', total_transfers,
      'trackedOutflow', tracked_outflow,
      'trackedInflow', coalesce(pi.inflow, 0), 'trackedInflowItems', coalesce(pi.inflow_items, 0),
      'fecCycle', fec_cycle,
      'trackedCycleInflow', CASE WHEN fec_cycle IS NOT NULL THEN coalesce(pi.cycle_inflow, 0) END,
      'trackedCycleContribTransfers', CASE WHEN fec_cycle IS NOT NULL THEN cycle_contrib_transfers END,
      'trackedCycleIe', CASE WHEN fec_cycle IS NOT NULL THEN cycle_ie END,
      'recipientCount', recipient_count, 'transferCount', transfer_count,
      'fecCommitteeId', fec_committee_id, 'fecCycleTotals', fec_cycle_totals, 'fecDivergencePct', fec_divergence_pct
    ) ORDER BY greatest(total_direct, total_ie_support, total_oppose) DESC), '[]'::jsonb)
      FROM pac_summaries ps LEFT JOIN pac_inflow pi ON pi.pac_id = ps.id),
    'recipients', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', rt.id, 'name', rt.name, 'party', rt.party, 'state', rt.state, 'chamber', rt.chamber,
      'recipientKind', rt.recipient_kind, 'fecCandidateId', rt.fec_candidate_id,
      'totalReceived', rt.total_direct + rt.total_ie_support,
      'totalDirect', rt.total_direct, 'totalIeSupport', rt.total_ie_support,
      'totalOpposed', rt.total_opposed,
      'donors', coalesce(rd.donors, '[]'::jsonb),
      'qpqScore', null, 'qpqDetails', '[]'::jsonb
    ) ORDER BY greatest(rt.total_direct, rt.total_ie_support, rt.total_opposed) DESC), '[]'::jsonb)
      FROM recipient_totals rt LEFT JOIN recipient_donors rd ON rd.recipient_id = rt.id),
    'transfers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'pacId', pac_id, 'pacName', pac_name, 'recipientId', recipient_id, 'recipientName', recipient_name,
      'recipientType', recipient_type, 'amount', amount, 'itemCount', item_count
    ) ORDER BY amount DESC), '[]'::jsonb) FROM transfers),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', lo.id, 'title', lo.title, 'type', lo.type,
      'status', lo.status, 'description', lo.description,
      'voteCount', coalesce(ovc.vote_count, 0)
    )), '[]'::jsonb) FROM lobby_outcomes lo
    LEFT JOIN outcome_vote_counts ovc ON ovc.outcome_id = lo.id),
    'orgs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description
    ) ORDER BY name), '[]'::jsonb) FROM lobby_orgs)
  ) INTO result;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_lobbying_by_year()
 RETURNS TABLE(year integer, total numeric, filings bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select filing_year, sum(amount), count(*) from lobbying_filings
  where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null and filing_year is not null and amount is not null
  group by 1 order by 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_lobbying_issue_breakdown(p_limit integer DEFAULT 20)
 RETURNS TABLE(issue_code text, total_spent numeric, filing_count bigint, top_client_names text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with x as (select c.code, f.client_entity_id, f.amount from lobbying_filings f, unnest(f.issue_area_codes) c(code)
             where f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null and f.amount is not null),
  top as (select code, sum(amount) spent, count(*) n from x group by 1 order by 2 desc limit p_limit),
  by_client as (select x.code, x.client_entity_id, sum(x.amount) amt, row_number() over (partition by x.code order by sum(x.amount) desc, x.client_entity_id) rn
                from x join top using (code) where x.client_entity_id is not null group by 1, 2)
  select t.code, t.spent, t.n,
         (select array_agg(coalesce(e.name, 'Unknown') order by b.rn) from by_client b left join entities e on e.id = b.client_entity_id where b.code = t.code and b.rn <= 3)
  from top t order by t.spent desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_lobbying_page_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('total_filings', count(*), 'total_spent', coalesce(sum(amount), 0), 'unique_clients', count(distinct client_entity_id),
    'unique_registrants', count(distinct registrant_entity_id) filter (where registrant_entity_id <> client_entity_id), 'min_year', min(filing_year), 'max_year', max(filing_year))
  from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null;
$function$;

CREATE OR REPLACE FUNCTION public.get_lobbying_top_firms(p_limit integer DEFAULT 25)
 RETURNS TABLE(entity_id uuid, registrant_name text, total_income numeric, client_count bigint, filing_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select f.registrant_entity_id, e.name, coalesce(sum(f.amount), 0), count(distinct f.client_entity_id), count(*)
  from lobbying_filings f left join entities e on e.id = f.registrant_entity_id
  where f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null
    and f.registrant_entity_id is not null and f.registrant_entity_id <> f.client_entity_id
  group by 1, 2 order by 3 desc nulls last limit p_limit;
$function$;

CREATE OR REPLACE FUNCTION public.get_lobbying_top_spenders(p_limit integer DEFAULT 25, p_recent_from integer DEFAULT NULL::integer)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_spent numeric, filing_count bigint, recent_spent numeric, top_issue_codes text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with f as (
    select id, client_entity_id, amount, filing_year, issue_area_codes from lobbying_filings
    where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null and client_entity_id is not null and amount is not null),
  top as (select client_entity_id, sum(amount) total, count(*) n, coalesce(sum(amount) filter (where filing_year >= p_recent_from), 0) recent from f group by 1 order by 2 desc limit p_limit),
  issues as (select f.client_entity_id, c.code, sum(f.amount) amt from f join top t using (client_entity_id), unnest(f.issue_area_codes) c(code) group by 1, 2)
  select t.client_entity_id, e.name, e.type, t.total, t.n, t.recent,
         (select array_agg(i.code order by i.amt desc, i.code) from (select code, amt from issues i where i.client_entity_id = t.client_entity_id order by amt desc, code limit 3) i)
  from top t left join entities e on e.id = t.client_entity_id order by t.total desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_member_committee_money(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_ids uuid[];
  v_committees jsonb := '[]'::jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_count bigint := 0;
  r record;
  s jsonb;
begin
  select coalesce(array_agg(distinct rel.source_entity_id), '{}'::uuid[]) into v_ids
  from relationships rel
  join entities p on p.id = rel.target_entity_id and p.type = 'person'
  where rel.target_entity_id = p_entity_id
    and rel.relationship_type = 'affiliated_with'
    and rel.metadata->>'link_kind' = 'principal_campaign_committee';

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object('committees', '[]'::jsonb, 'received_direct', 0, 'received_direct_count', 0, 'rows', '[]'::jsonb);
  end if;

  -- Each committee's figure is the one its own page shows.
  for r in
    select e.id, e.name, e.external_ids->>'fec_committee_id' as fec_id
    from entities e where e.id = any(v_ids) order by e.name
  loop
    s := get_entity_profile_stats_cached(r.id, p_cycle);
    v_committees := v_committees || jsonb_build_object(
      'id', r.id, 'name', r.name, 'fec_committee_id', r.fec_id,
      'received_direct', coalesce((s->>'received_direct')::numeric, 0),
      'received_direct_count', coalesce((s->>'received_direct_count')::bigint, 0));
    v_total := v_total + coalesce((s->>'received_direct')::numeric, 0);
    v_count := v_count + coalesce((s->>'received_direct_count')::bigint, 0);
  end loop;

  select coalesce(jsonb_agg(x.j order by x.amount desc), '[]'::jsonb) into v_rows
  from (
    select d.amount,
           jsonb_build_object('id', d.id, 'amount', d.amount, 'date', d.date, 'cycle', d.cycle, 'type', d.type,
                              'donor_id', d.donor_id, 'recipient_id', d.recipient_id,
                              'name_unverified', coalesce(d.metadata->>'unverified_name_match', '') = 'true') as j
    from donations d
    where d.recipient_id = any(v_ids)
      and (p_cycle is null or d.cycle = p_cycle::integer)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'received')
    order by d.amount desc
    limit 50
  ) x;

  return jsonb_build_object(
    'committees', v_committees,
    'received_direct', v_total,
    'received_direct_count', v_count,
    'rows', v_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_most_lobbied_regulations(p_limit integer DEFAULT 30)
 RETURNS TABLE(family_key text, outcome_id uuid, title text, status text, sectors text[], rule_action text, published_on date, document_count bigint, named_count bigint, topical_count bigint, lobbied_count bigint, supported_count bigint, opposed_count bigint, commented_count bigint, clients_with_filings bigint, clients_all_issue_spend numeric, top_entities jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with fam as (
    select po.id, po.title, po.status, po.sectors, po.metadata, po.date,
           regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  fe as (
    select fk, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for' and evidence_class = 'named') lobbied,
           bool_or(relationship_type = 'advocated_for') supported,
           bool_or(relationship_type in ('opposed', 'advocated_against')) opposed,
           bool_or(relationship_type = 'commented_on') commented
    from st group by 1, 2),
  top as (
    select fk, count(*) filter (where named) named_count,
           count(*) filter (where not named) topical_count,
           count(*) filter (where lobbied) lobbied_count,
           count(*) filter (where supported) supported_count,
           count(*) filter (where opposed) opposed_count,
           count(*) filter (where commented) commented_count
    from fe group by 1
    having count(*) filter (where named) > 0
    order by 2 desc, 3 desc, 1
    limit p_limit),
  edges_per_doc as (select target_outcome_id, count(*) filter (where evidence_class = 'named') n from st group by 1),
  rep as (
    select distinct on (fam.fk) fam.fk, fam.id, fam.title, fam.status,
           fam.metadata->>'rule_action' rule_action, fam.date
    from fam join top using (fk)
    left join edges_per_doc c on c.target_outcome_id = fam.id
    order by fam.fk, (coalesce(fam.metadata->>'fr_action_raw', '') ilike '%correct%') asc,
             coalesce(c.n, 0) desc, fam.date asc nulls last, fam.id),
  docs as (
    select fam.fk, count(distinct fam.id) n,
           coalesce(array_agg(distinct s order by s) filter (where s is not null), '{}'::text[]) sectors
    from fam join top using (fk) left join unnest(fam.sectors) s on true
    group by 1),
  spend as (
    select fe.fk,
           count(*) filter (where l.client_entity_id is not null) clients_with_filings,
           coalesce(sum(l.total), 0) spend
    from fe join top using (fk)
    left join lda_client_all_issue_spend() l on l.client_entity_id = fe.source_entity_id
    where fe.lobbied
    group by 1),
  ranked as (
    select fe.fk, fe.source_entity_id, e.name, e.type,
           case when fe.opposed then 'opposed' when fe.supported then 'advocated_for'
                when fe.commented then 'commented_on' else 'lobbied_for' end rel,
           coalesce(l.total, 0) lda,
           row_number() over (partition by fe.fk order by
             case when fe.opposed then 1 when fe.supported then 2 when fe.commented then 3 else 4 end,
             coalesce(l.total, 0) desc, e.name) rn
    from fe join top using (fk)
    join entities e on e.id = fe.source_entity_id
    left join lda_client_all_issue_spend() l on l.client_entity_id = fe.source_entity_id
    where fe.named),
  ents as (
    select fk, jsonb_agg(jsonb_build_object('id', source_entity_id, 'name', name, 'type', type,
                 'relationship_type', rel, 'lda_spend', lda) order by rn) top_entities
    from ranked where rn <= 10 group by 1)
  select top.fk, rep.id, rep.title, rep.status, docs.sectors, rep.rule_action, rep.date,
         docs.n, top.named_count, top.topical_count, top.lobbied_count, top.supported_count,
         top.opposed_count, top.commented_count,
         coalesce(spend.clients_with_filings, 0), coalesce(spend.spend, 0),
         coalesce(ents.top_entities, '[]'::jsonb)
  from top
  join rep using (fk)
  join docs using (fk)
  left join spend using (fk)
  left join ents using (fk)
  order by top.named_count desc, top.topical_count desc, top.fk;
$function$;

CREATE OR REPLACE FUNCTION public.get_outcome_roll_calls(p_outcome_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'chamber', t.chamber,
           'congress', t.congress,
           'session', t.session,
           'roll_number', t.roll_number,
           'vote_date', t.vote_date,
           'source_url', t.source_url,
           'yea', t.yea,
           'nay', t.nay,
           'present', t.present,
           'not_voting', t.not_voting
         ) order by t.vote_date desc nulls last, t.chamber, t.roll_number desc), '[]'::jsonb)
  from (
    select v.chamber, v.congress, v.session, v.roll_number,
           max(v.vote_date) as vote_date,
           max(v.source_url) as source_url,
           count(*) filter (where v.vote_position = 'yea') as yea,
           count(*) filter (where v.vote_position = 'nay') as nay,
           count(*) filter (where v.vote_position = 'present') as present,
           count(*) filter (where v.vote_position = 'not_voting') as not_voting
    from votes v
    where v.outcome_id = p_outcome_id
    group by v.chamber, v.congress, v.session, v.roll_number
  ) t;
$function$;

CREATE OR REPLACE FUNCTION public.get_pac_network_funders(pac_ids uuid[], cycle_filter integer, n integer DEFAULT 5)
 RETURNS TABLE(funder_id uuid, funder_name text, funder_type text, contributed numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select d.donor_id, e.name, e.type, sum(d.amount) as contributed
  from donations d
  join entities e on e.id = d.donor_id
  where d.recipient_id = any(pac_ids)
    and (cycle_filter is null or d.cycle = cycle_filter)
    and coalesce(d.type, '') not in
      ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
    and not (d.donor_id = any(pac_ids))   -- exclude intra-network transfers
  group by d.donor_id, e.name, e.type
  order by contributed desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_policy_event_spending(p_event_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (select spending_cache from policy_events where slug = p_event_slug),
    jsonb_build_object('sector_slugs','[]'::jsonb,'issue_codes','[]'::jsonb,
      'total_giving',0,'support_giving',0,'oppose_spending',0,'donation_count',0,
      'lobbying_total',0,'lobbying_count',0)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_policy_event_spending_compute(p_event_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with ev as (select * from policy_events where slug = p_event_slug limit 1),
  codes as (
    select ev.id, ev.event_date,
      (select array_agg(distinct s) from financial_sector_taxonomy t, unnest(t.entity_sector_slugs) s where t.slug = any(ev.taxonomy_slugs)) as sector_slugs,
      case when array_length(ev.lda_issue_codes,1) is not null then ev.lda_issue_codes
           else (select array_agg(distinct c) from financial_sector_taxonomy t, unnest(t.lda_issue_codes) c where t.slug = any(ev.taxonomy_slugs)) end as issue_codes
    from ev
  ),
  -- Every tracked donation from a sector-tagged donor in the year before the
  -- event, with the recipient's entity type so transfers to PACs can be kept
  -- apart from money that reached a candidate.
  win_don as (
    select d.amount, d.type, d.metadata->>'support_oppose' as so, r.type as recipient_type
    from donations d
    join entities e on e.id = d.donor_id
    join entities r on r.id = d.recipient_id
    join codes c on true
    where c.sector_slugs is not null and e.sectors && c.sector_slugs
      and (c.event_date is null or d.date between (c.event_date - interval '365 days') and c.event_date)
      -- standard exclusions (COMMON-FIX-RULES)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  win_lob as (
    select lf.amount from lobbying_filings lf join codes c on true
    where c.issue_codes is not null and lf.issue_area_codes && c.issue_codes
      and lf.metadata->>'superseded_by_amendment' is null  -- migration 268
      and lf.metadata->>'excluded_reason' is null
      and (c.event_date is null or lf.filing_year between (extract(year from c.event_date)::int - 1) and extract(year from c.event_date)::int)
  )
  select jsonb_build_object(
    'sector_slugs', coalesce((select sector_slugs from codes),'{}'),
    'issue_codes', coalesce((select issue_codes from codes),'{}'),
    -- Direct contributions that reached a candidate (person recipient).
    'total_giving', coalesce((select sum(amount) from win_don where recipient_type = 'person' and type is distinct from 'independent_expenditure'),0),
    'donation_count', (select count(*) from win_don where recipient_type = 'person' and type is distinct from 'independent_expenditure'),
    -- Independent expenditures, reported apart and never summed into the above.
    'support_giving', coalesce((select sum(amount) from win_don where recipient_type = 'person' and type = 'independent_expenditure' and so = 'S'),0),
    'support_count', (select count(*) from win_don where recipient_type = 'person' and type = 'independent_expenditure' and so = 'S'),
    'oppose_spending', coalesce((select sum(amount) from win_don where type = 'independent_expenditure' and so = 'O'),0),
    'oppose_count', (select count(*) from win_don where type = 'independent_expenditure' and so = 'O'),
    -- Money that went to PACs, parties and other organisations rather than
    -- to a candidate. Shown as its own figure on the page.
    'pac_transfer_giving', coalesce((select sum(amount) from win_don where recipient_type <> 'person' and type is distinct from 'independent_expenditure'),0),
    'pac_transfer_count', (select count(*) from win_don where recipient_type <> 'person' and type is distinct from 'independent_expenditure'),
    'recipient_scope', 'person',
    'lobbying_total', coalesce((select sum(amount) from win_lob),0),
    'lobbying_count', (select count(*) from win_lob)
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_regulation_lobbying_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with fam as (
    select po.id, regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  named_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'named'),
  topical_cl as (select distinct source_entity_id from st where relationship_type = 'lobbied_for' and evidence_class = 'topical'
                 except select source_entity_id from named_cl),
  lda as (select * from lda_client_all_issue_spend())
  select jsonb_build_object(
    'document_count', (select count(*) from fam),
    'family_count', (select count(distinct fk) from fam),
    'families_with_named_positions', (select count(distinct fk) from st where evidence_class = 'named'),
    'families_topical_only', (select count(*) from (select distinct fk from st where evidence_class = 'topical'
                                                     except select distinct fk from st where evidence_class = 'named') q),
    'named_entities', (select count(distinct source_entity_id) from st where evidence_class = 'named'),
    'named_edges', (select count(*) from st where evidence_class = 'named'),
    'topical_only_entities', (select count(*) from (select distinct source_entity_id from st where evidence_class = 'topical'
                                                     except select source_entity_id from st where evidence_class = 'named') q),
    'topical_edges', (select count(*) from st where evidence_class = 'topical'),
    'named_clients', (select count(*) from named_cl),
    'named_clients_with_filings', (select count(*) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'named_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from named_cl c join lda on lda.client_entity_id = c.source_entity_id),
    'topical_clients', (select count(*) from topical_cl),
    'topical_clients_all_issue_spend', (select coalesce(sum(lda.total), 0) from topical_cl c join lda on lda.client_entity_id = c.source_entity_id));
$function$;

CREATE OR REPLACE FUNCTION public.get_regulation_sector_lobbying()
 RETURNS TABLE(sector text, family_count bigint, document_count bigint, families_with_named_positions bigint, families_topical_only bigint, named_entities bigint, topical_only_entities bigint, lobbying_clients bigint, clients_with_filings bigint, clients_all_issue_spend numeric, top_family_outcome_id uuid, top_family_title text, top_family_named_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with fam as (
    select po.id, po.title, po.sectors, po.metadata, po.date,
           regulation_family_key(po.id, po.metadata, po.title) fk
    from policy_outcomes po where po.type = 'regulation'),
  fs as (select fam.fk, fam.id, s sector from fam, unnest(fam.sectors) s),
  sec_fam as (select distinct sector, fk from fs),
  st as (
    select fam.fk, s.* from fam join outcome_stance_edges() s on s.target_outcome_id = fam.id),
  fe as (
    select fk, source_entity_id,
           bool_or(evidence_class = 'named') named,
           bool_or(relationship_type = 'lobbied_for' and evidence_class = 'named') lobbied
    from st group by 1, 2),
  fam_pos as (
    select fk, count(*) filter (where named) named_n, count(*) filter (where not named) topical_n
    from fe group by 1),
  sec_ent as (
    select sf.sector, fe.source_entity_id, bool_or(fe.named) named, bool_or(fe.lobbied) lobbied
    from sec_fam sf join fe on fe.fk = sf.fk
    group by 1, 2),
  sec_spend as (
    select se.sector,
           count(*) filter (where se.named) named_entities,
           count(*) filter (where not se.named) topical_only_entities,
           count(*) filter (where se.lobbied) lobbying_clients,
           count(*) filter (where se.lobbied and l.client_entity_id is not null) clients_with_filings,
           coalesce(sum(l.total) filter (where se.lobbied), 0) spend
    from sec_ent se
    left join lda_client_all_issue_spend() l on l.client_entity_id = se.source_entity_id
    group by 1),
  sec_counts as (
    select sf.sector, count(distinct sf.fk) family_count, count(distinct sf.id) document_count,
           count(distinct sf.fk) filter (where fp.named_n > 0) families_with_named_positions,
           count(distinct sf.fk) filter (where coalesce(fp.named_n, 0) = 0 and fp.topical_n > 0) families_topical_only
    from fs sf left join fam_pos fp on fp.fk = sf.fk
    group by 1),
  edges_per_doc as (select target_outcome_id, count(*) filter (where evidence_class = 'named') n from st group by 1),
  top_fam as (
    select distinct on (sf.sector) sf.sector, sf.fk, fp.named_n
    from sec_fam sf join fam_pos fp on fp.fk = sf.fk
    where fp.named_n > 0
    order by sf.sector, fp.named_n desc, sf.fk),
  top_doc as (
    select distinct on (tf.sector) tf.sector, fam.id, fam.title, tf.named_n
    from top_fam tf join fam on fam.fk = tf.fk
    left join edges_per_doc c on c.target_outcome_id = fam.id
    order by tf.sector, (coalesce(fam.metadata->>'fr_action_raw', '') ilike '%correct%') asc,
             coalesce(c.n, 0) desc, fam.date asc nulls last, fam.id)
  select sc.sector, sc.family_count, sc.document_count, sc.families_with_named_positions,
         sc.families_topical_only, coalesce(ss.named_entities, 0), coalesce(ss.topical_only_entities, 0),
         coalesce(ss.lobbying_clients, 0), coalesce(ss.clients_with_filings, 0), coalesce(ss.spend, 0),
         td.id, td.title, td.named_n
  from sec_counts sc
  left join sec_spend ss on ss.sector = sc.sector
  left join top_doc td on td.sector = sc.sector
  order by coalesce(ss.spend, 0) desc, coalesce(ss.named_entities, 0) desc, sc.family_count desc, sc.sector;
$function$;

CREATE OR REPLACE FUNCTION public.get_regulatory_capture_data()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with agencies as (
    select e.id, e.name, e.description, coalesce(e.sectors, '{}'::text[]) as sectors,
           e.external_ids->>'fr_agency_slug' as fr_slug
    from entities e
    where e.type = 'government_body'
      and e.name <> 'Virginia State Corporation Commission'
  ),
  leader_edges as (
    select r.target_entity_id as agency_id, r.source_entity_id as person_id,
           r.relationship_type, r.description, r.source_url, r.date,
           coalesce(r.metadata->>'editorial_inference', '') = 'true' as editorial
    from relationships r
    join agencies a on a.id = r.target_entity_id
    join entities p on p.id = r.source_entity_id and p.type = 'person'
    where r.relationship_type in ('employed_by', 'held_office')
  ),
  -- An official's relationships to organizations, PACs, people and industries
  -- (employers, investments, giving). Positions on outcomes are not ties.
  leader_ties as (
    select r.source_entity_id as person_id, r.relationship_type, r.description, r.source_url,
           r.target_entity_id, t.name as target_name
    from relationships r
    join (select distinct person_id from leader_edges) l on l.person_id = r.source_entity_id
    join entities t on t.id = r.target_entity_id
    where t.type not in ('government_body', 'legislative_body')
  ),
  dismissed as (
    select r.source_entity_id as agency_id, po.id as outcome_id, po.title, po.description, po.date
    from relationships r
    join agencies a on a.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where po.type = 'enforcement' and po.status = 'dismissed'
  ),
  inbound as (
    select r.target_entity_id as agency_id, r.source_entity_id, r.relationship_type,
           r.description, e.name, e.type
    from relationships r
    join agencies a on a.id = r.target_entity_id
    join entities e on e.id = r.source_entity_id
    where r.relationship_type not in ('employed_by', 'held_office')
  ),
  outbound_counts as (
    select r.source_entity_id as agency_id,
           count(*) filter (where r.relationship_type in ('issued_rule', 'proposed_rule')) as rules_issued,
           count(*) filter (where r.relationship_type not in ('issued_rule', 'proposed_rule')) as other_actions
    from relationships r
    join agencies a on a.id = r.source_entity_id
    group by r.source_entity_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'name', a.name,
    'description', a.description,
    'sectors', to_jsonb(a.sectors),
    'fr_slug', a.fr_slug,
    'leaders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'role', le.description,
        'relationship_type', le.relationship_type,
        'source_url', le.source_url,
        'editorial', le.editorial,
        'ties', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'type', lt.relationship_type,
            'target_id', lt.target_entity_id,
            'target_name', coalesce(lt.target_name, 'Unknown'),
            'description', lt.description,
            'source_url', lt.source_url
          ) order by lt.relationship_type, lt.target_name), '[]'::jsonb)
          from (select * from leader_ties lt where lt.person_id = p.id limit 25) lt
        )
      ) order by p.name), '[]'::jsonb)
      from leader_edges le
      join entities p on p.id = le.person_id
      where le.agency_id = a.id
    ),
    'dismissed', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.outcome_id, 'name', d.title, 'description', d.description, 'date', d.date
      ) order by d.date desc nulls last), '[]'::jsonb)
      from dismissed d where d.agency_id = a.id
    ),
    'influence', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.source_entity_id, 'name', i.name, 'type', i.type, 'rel_type', i.relationship_type
      ) order by i.name), '[]'::jsonb)
      from (
        select * from inbound i
        where i.agency_id = a.id and i.relationship_type <> 'commented_on'
        order by i.name limit 50
      ) i
    ),
    'influence_count', (
      select count(*) from inbound i
      where i.agency_id = a.id and i.relationship_type <> 'commented_on'
    ),
    'commenters', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.source_entity_id, 'name', c.name, 'type', c.type, 'description', c.description
      ) order by c.name), '[]'::jsonb)
      from (
        select distinct on (i.source_entity_id) i.source_entity_id, i.name, i.type, i.description
        from inbound i
        where i.agency_id = a.id and i.relationship_type = 'commented_on'
        order by i.source_entity_id
        limit 60
      ) c
    ),
    'commenter_count', (
      select count(distinct i.source_entity_id) from inbound i
      where i.agency_id = a.id and i.relationship_type = 'commented_on'
    ),
    'rules_issued', coalesce(oc.rules_issued, 0),
    'other_actions', coalesce(oc.other_actions, 0)
  ) order by a.name), '[]'::jsonb)
  from agencies a
  left join outbound_counts oc on oc.agency_id = a.id;
$function$;

CREATE OR REPLACE FUNCTION public.get_revolving_door(p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(
    (select jsonb_path_query_array(payload, '$[0 to $n]',
              jsonb_build_object('n', greatest(1, least(coalesce(p_limit, 100), 500)) - 1))
     from page_payload_cache where key = 'revolving_door'),
    get_revolving_door_compute(p_limit));
$function$;

CREATE OR REPLACE FUNCTION public.get_revolving_door_compute(p_limit integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with pos as (
    select lobbyist_id, lobbyist_name, covered_position, registrant_name, client_name,
           filing_year, filing_uuid, dt_posted, filing_document_url
    from lda_lobbyist_positions
    where length(btrim(covered_position)) > 3
      and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
      and covered_position ~ '[A-Za-z]{3,}'
  ),
  per_lobbyist as (
    select lobbyist_id,
           (array_agg(lobbyist_name order by dt_posted desc nulls last))[1] as lobbyist_name,
           (array_agg(covered_position order by length(covered_position) desc))[1] as covered_position,
           (array_agg(registrant_name order by dt_posted desc nulls last))[1] as registrant_name,
           count(distinct filing_uuid) as report_count,
           count(distinct client_name) as client_count,
           min(filing_year) as first_year,
           max(filing_year) as last_year,
           (array_agg(coalesce(filing_document_url,
                               'https://lda.senate.gov/filings/public/filing/' || filing_uuid || '/print/')
                      order by dt_posted desc nulls last))[1] as latest_filing_url
    from pos
    group by lobbyist_id
  ),
  top as (
    select * from per_lobbyist
    order by report_count desc, client_count desc, lobbyist_name
    limit greatest(1, least(coalesce(p_limit, 500), 500))
  ),
  client_counts as (
    select x.lobbyist_id, x.client_name, count(*) as n,
           row_number() over (partition by x.lobbyist_id order by count(*) desc, x.client_name) as rn
    from pos x
    join top t on t.lobbyist_id = x.lobbyist_id
    where x.client_name is not null
    group by x.lobbyist_id, x.client_name
  ),
  client_lists as (
    select lobbyist_id, jsonb_agg(client_name order by rn) as clients
    from client_counts
    where rn <= 12
    group by lobbyist_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lobbyist_id', t.lobbyist_id,
    'lobbyist_name', t.lobbyist_name,
    'covered_position', t.covered_position,
    'government_entity', lda_covered_position_branch(t.covered_position),
    'registrant_name', t.registrant_name,
    'report_count', t.report_count,
    'client_count', t.client_count,
    'first_year', t.first_year,
    'last_year', t.last_year,
    'latest_filing_url', t.latest_filing_url,
    'clients', coalesce(cl.clients, '[]'::jsonb)
  ) order by t.report_count desc, t.client_count desc, t.lobbyist_name), '[]'::jsonb)
  from top t
  left join client_lists cl on cl.lobbyist_id = t.lobbyist_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_revolving_door_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(
    (select payload from page_payload_cache where key = 'revolving_door_stats'),
    get_revolving_door_stats_compute());
$function$;

CREATE OR REPLACE FUNCTION public.get_revolving_door_stats_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'former_officials', count(distinct lobbyist_id),
    'filings', count(distinct filing_uuid),
    'registrants', count(distinct registrant_name),
    'first_year', min(filing_year),
    'last_year', max(filing_year),
    'sweep', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'year', filing_year, 'next_page', next_page, 'total_pages', total_pages,
        'total_filings', total_filings, 'completed_at', completed_at
      ) order by filing_year desc), '[]'::jsonb)
      from lda_sweep_progress
    )
  )
  from lda_lobbyist_positions
  where length(btrim(covered_position)) > 3
    and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
    and covered_position ~ '[A-Za-z]{3,}';
$function$;

CREATE OR REPLACE FUNCTION public.get_roll_call_votes(p_outcome_id uuid, p_chamber text, p_roll_number integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_entity_id', v.member_entity_id,
           'member_name', e.name,
           'party', e.metadata->>'party',
           'state', e.metadata->>'state',
           'vote_position', v.vote_position,
           'vote_date', v.vote_date,
           'source_url', v.source_url
         ) order by e.name), '[]'::jsonb)
  from votes v
  join entities e on e.id = v.member_entity_id
  where v.outcome_id = p_outcome_id
    and v.chamber = p_chamber
    and v.roll_number = p_roll_number;
$function$;

CREATE OR REPLACE FUNCTION public.get_sankey_graph(p_sector text DEFAULT 'all'::text, p_party text DEFAULT NULL::text, p_limit integer DEFAULT 200)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET statement_timeout TO '30s'
AS $function$
declare
  result json;
  valid_sectors text[] := array[
    'agriculture', 'chemicals', 'corn', 'crypto', 'defense',
    'energy_fossil_fuels', 'finance_banking', 'insurance',
    'israel_lobby', 'pharmaceuticals', 'sugar', 'tech_ai', 'utilities'
  ];
begin
  if p_sector = 'all' then
    with top_flows as (
      select d.donor_id, d.recipient_id,
             coalesce(d.metadata->>'support_oppose', 'S') as support_oppose,
             sum(d.amount) as total_amount,
             count(*) as donation_count,
             max(d.date) as last_date
      from donations d
      join entities donor on donor.id = d.donor_id
      join entities recip on recip.id = d.recipient_id
      where qpq_donation_countable(d.metadata)
        and (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by d.donor_id, d.recipient_id, coalesce(d.metadata->>'support_oppose', 'S')
      order by total_amount desc
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    relevant_outcomes as (
      select po.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from policy_outcomes po
      join votes v on v.outcome_id = po.id
      where v.member_entity_id in (select id from flow_entity_ids)
        and po.sectors is not null and array_length(po.sectors,1) > 0
      group by po.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'support_oppose', support_oppose
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               support_oppose
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as support_oppose
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'v293_countable_sector_outcomes'
    ) into result;
  else
    -- Sector members, minus candidate, party, leadership and PAC-funded
    -- committees carrying an inherited sector tag (same rule as /sectors):
    -- their money is not the sector's.
    with sector_ids as (
      select id from entities
      where p_sector = any(sectors)
        and not qpq_is_campaign_committee(name, type, sectors, metadata)
        and id not in (select entity_id from qpq_committee_exclusions)
    ),
    candidate_donations as (
      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      from donations d
      where d.donor_id in (select id from sector_ids)
        and qpq_donation_countable(d.metadata)
      union all
      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      from donations d
      join entities donor on donor.id = d.donor_id and donor.type = 'pac'
      where d.recipient_id in (select id from sector_ids)
        and d.donor_id not in (select id from sector_ids)
        and qpq_donation_countable(d.metadata)
    ),
    top_flows as (
      select cd.donor_id, cd.recipient_id,
             coalesce(cd.metadata->>'support_oppose', 'S') as support_oppose,
             sum(cd.amount) as total_amount,
             count(*) as donation_count,
             max(cd.date) as last_date
      from candidate_donations cd
      join entities donor on donor.id = cd.donor_id
      join entities recip on recip.id = cd.recipient_id
      where (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by cd.donor_id, cd.recipient_id, coalesce(cd.metadata->>'support_oppose', 'S')
      order by total_amount desc
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    -- Outcomes that belong to the sector: tagged with it, or the target of a
    -- documented (non-inferred) advocacy relationship from a sector entity.
    sector_outcomes as (
      select id from policy_outcomes where p_sector = any(sectors)
      union
      select r.target_outcome_id
      from relationships r
      where r.target_outcome_id is not null
        and r.source_entity_id in (select id from sector_ids)
        and r.relationship_type in ('lobbied_for','advocated_for','shaped_policy','commented_on','priority_bill_for')
        and r.metadata->>'inference_basis' is null
    ),
    relevant_outcomes as (
      select so.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from sector_outcomes so
      join votes v on v.outcome_id = so.id
      where v.member_entity_id in (select id from flow_entity_ids)
      group by so.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'support_oppose', support_oppose
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               support_oppose
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as support_oppose
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'v293_countable_sector_outcomes'
    ) into result;
  end if;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_dashboard(p_sector text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  result jsonb;
  sector_alt text;
begin
  sector_alt := replace(p_sector, '_', ' ');

  with sector_entities as (
    select id, name, type, description,
           (metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(name, type, sectors, metadata)
            or id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities
    where p_sector = any(sectors) or sector_alt = any(sectors)
  ),
  -- The sector's own organizations and PACs: candidate, party, leadership
  -- and PAC-funded committees carrying an inherited tag are not the sector,
  -- on either the giving or the receiving side.
  sector_orgs as (
    select id from sector_entities where not is_candidate_committee and not is_campaign_committee
  ),
  type_counts as (
    select type, count(*) as cnt from sector_entities group by type order by cnt desc
  ),
  -- Money FROM sector entities (countable), split by kind. Transfers to
  -- another entity tagged with the sector are intra-sector and set aside.
  outflows as (
    select d.donor_id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             when d.recipient_id in (select id from sector_orgs) then 'intra'
             else 'direct'
           end as kind
    from donations d
    where d.donor_id in (select id from sector_orgs)
      and qpq_donation_countable(d.metadata)
  ),
  donor_agg as (
    select e.id, e.name, e.type,
           coalesce(sum(o.amount) filter (where o.kind = 'direct'),0) as total,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_support'),0) as ie_support,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_oppose'),0) as ie_oppose,
           coalesce(sum(o.amount) filter (where o.kind = 'intra'),0) as intra_sector
    from outflows o join entities e on e.id = o.donor_id
    group by e.id, e.name, e.type
    having sum(o.amount) filter (where o.kind = 'direct') > 0
    order by total desc
    limit 15
  ),
  -- Money TO sector entities (countable, direct only) from donors not
  -- tagged with the sector. Candidate and party committees carrying a
  -- sector tag are excluded as recipients (see migration 120).
  inflows as (
    select d.recipient_id, d.donor_id, d.amount,
           (p_sector = any(coalesce(don.sectors,'{}'::text[])) or sector_alt = any(coalesce(don.sectors,'{}'::text[]))) as donor_in_sector
    from donations d
    join sector_entities se on se.id = d.recipient_id
    left join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and not se.is_candidate_committee and not se.is_campaign_committee
  ),
  recipient_agg as (
    select e.id, e.name, e.type,
           coalesce(sum(i.amount) filter (where not i.donor_in_sector),0) as total,
           coalesce(sum(i.amount) filter (where i.donor_in_sector),0) as intra_sector
    from inflows i join entities e on e.id = i.recipient_id
    group by e.id, e.name, e.type
    having sum(i.amount) filter (where not i.donor_in_sector) > 0
    order by total desc
    limit 15
  ),
  totals as (
    select
      (select coalesce(sum(amount),0) from inflows where not donor_in_sector) as direct_received,
      (select coalesce(sum(amount),0) from outflows where kind = 'direct') as direct_given,
      (select coalesce(sum(amount),0) from outflows where kind = 'ie_support') as ie_support,
      (select coalesce(sum(amount),0) from outflows where kind = 'ie_oppose') as ie_oppose,
      (select coalesce(sum(amount),0) from outflows where kind = 'intra') as intra_sector,
      (select coalesce(sum(d.amount),0) from donations d join sector_entities se on se.id = d.recipient_id
         where (se.is_candidate_committee or se.is_campaign_committee)
           and qpq_donation_countable(d.metadata)
           and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')) as excluded_cmte_receipts
  ),
  rel_count as (
    select count(*) as cnt from relationships r
    where r.source_entity_id in (select id from sector_entities)
       or r.target_entity_id in (select id from sector_entities)
  ),
  sector_outcomes as (
    select id, title, type, status, date, official_url
    from policy_outcomes
    where p_sector = any(sectors) or sector_alt = any(sectors)
    order by date desc nulls last
    limit 50
  ),
  entity_list as (
    select id, name, type from sector_entities order by name limit 500
  )
  select jsonb_build_object(
    'entityCount', (select count(*) from sector_entities),
    'typeCounts', (select coalesce(jsonb_object_agg(type, cnt), '{}'::jsonb) from type_counts),
    'topDonors', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total,
      'ie_support', ie_support, 'ie_oppose', ie_oppose, 'intra_sector', intra_sector
    )), '[]'::jsonb) from donor_agg),
    'topRecipients', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total, 'intra_sector', intra_sector
    )), '[]'::jsonb) from recipient_agg),
    -- totalFlow keeps its key but is now direct money only, each transfer
    -- counted once (intra-sector transfers excluded from both sides).
    'totalFlow', (select direct_received + direct_given from totals),
    'totalDirectReceived', (select direct_received from totals),
    'totalDirectGiven', (select direct_given from totals),
    'totalIeSupport', (select ie_support from totals),
    'totalIeOppose', (select ie_oppose from totals),
    'totalIntraSector', (select intra_sector from totals),
    'totalCandidateCommitteeReceiptsExcluded', (select excluded_cmte_receipts from totals),
    'definition', 'v293_direct_only_external_donors',
    'relationshipCount', (select cnt from rel_count),
    'outcomes', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'type', type, 'status', status,
      'date', date, 'officialUrl', official_url
    )), '[]'::jsonb) from sector_outcomes),
    'entities', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type
    )), '[]'::jsonb) from entity_list)
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_employee_giving(p_sector text, p_cycle integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with r as (
    select *
    from employer_giving
    where sectors @> array[p_sector]
      and (p_cycle is null or cycle = p_cycle)
  ),
  by_employer as (
    select employer,
           sum(amount) as total,
           coalesce(sum(amount) filter (where recipient_kind = 'candidate'), 0) as candidates,
           coalesce(sum(amount) filter (where recipient_kind = 'party'), 0) as party,
           coalesce(sum(amount) filter (where recipient_kind = 'joint_fundraising'), 0) as joint_fundraising,
           coalesce(sum(amount) filter (where recipient_kind = 'super_pac'), 0) as super_pacs,
           sum(gifts) as gifts
    from r
    group by employer
    having sum(amount) > 0
  ),
  by_recipient as (
    select committee_id, max(committee_name) as name, max(recipient_kind) as kind,
           max(party) as party, sum(amount) as amount
    from r
    group by committee_id
    having sum(amount) > 0
    order by sum(amount) desc
    limit 12
  )
  select jsonb_build_object(
    'sector', p_sector,
    'cycle', p_cycle,
    'totals', (
      select jsonb_build_object(
        'candidates', coalesce(sum(amount) filter (where recipient_kind = 'candidate'), 0),
        'party', coalesce(sum(amount) filter (where recipient_kind = 'party'), 0),
        'joint_fundraising', coalesce(sum(amount) filter (where recipient_kind = 'joint_fundraising'), 0),
        'super_pacs', coalesce(sum(amount) filter (where recipient_kind = 'super_pac'), 0),
        'gifts', coalesce(sum(gifts), 0),
        'employers', count(distinct employer)
      ) from r
    ),
    'employers', coalesce((select jsonb_agg(to_jsonb(e) order by e.total desc) from by_employer e), '[]'::jsonb),
    'recipients', coalesce((select jsonb_agg(to_jsonb(x) order by x.amount desc) from by_recipient x), '[]'::jsonb),
    'cycles', coalesce((select jsonb_agg(distinct cycle) from employer_giving where sectors @> array[p_sector]), '[]'::jsonb),
    'definition', 'v332_employer_giving'
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_investigation_stats()
 RETURNS TABLE(sector text, total_amount numeric, candidate_count bigint, won_count bigint, lost_count bigint, top_pacs json, direct_to_candidates numeric, direct_to_committees numeric, ie_support numeric, ie_oppose numeric, ie_unspecified numeric, backed_2024 bigint, results_2024 bigint, opposed_only_2024 bigint, opposed_only_lost_2024 bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with sector_donors as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type
    from entities e
    where e.sectors is not null and array_length(e.sectors, 1) > 0
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      and e.type in ('organization', 'pac', 'think_tank')
      and coalesce(e.metadata->>'fec_committee_designation', '') not in ('P', 'A', 'J', 'D')
      and coalesce(e.metadata->>'fec_committee_type', '') not in ('H', 'S', 'P', 'X', 'Y', 'Z')
      and not is_campaign_committee_name(e.name)
      and not qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
      and e.id not in (select entity_id from qpq_committee_exclusions)
  ),
  sector_donations as (
    select sd.sector, sd.id as donor_id, sd.name as donor_name, sd.type as donor_type,
           d.recipient_id, d.amount, d.cycle, d.date, d.type as dtype,
           d.metadata->>'support_oppose' as so,
           re.type as recip_type,
           (re.type = 'person' or re.metadata ? 'fec_candidate_id') as recip_is_candidate,
           re.metadata->>'fec_candidate_id' as recip_fec_cand
    from sector_donors sd
    join donations d on d.donor_id = sd.id
    join entities re on re.id = d.recipient_id
    where coalesce(d.type, '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
      and coalesce(re.metadata->>'quarantined', '') <> 'true'
      and (re.type = 'person' or not (sd.sector = any(coalesce(re.sectors, '{}'::text[]))))
  ),
  money as (
    select sector,
      coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') and recip_is_candidate), 0) as direct_to_candidates,
      coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') and not recip_is_candidate), 0) as direct_to_committees,
      coalesce(sum(amount) filter (where dtype = 'independent_expenditure' and so = 'S'), 0) as ie_support,
      coalesce(sum(amount) filter (where dtype = 'independent_expenditure' and so = 'O'), 0) as ie_oppose,
      coalesce(sum(amount) filter (where dtype in ('independent_expenditure', 'electioneering_communication') and coalesce(so, '') not in ('S', 'O')), 0) as ie_unspecified,
      count(distinct recipient_id) as candidate_count
    from sector_donations group by sector
  ),
  d24 as (
    select * from sector_donations
    where cycle = 2024 or (cycle is null and date between '2023-01-01' and '2024-12-31')
  ),
  backed as (
    select sector,
           count(distinct case when recip_type = 'person' then recipient_id::text else 'cand:' || recip_fec_cand end) as backed_2024
    from d24
    where recip_is_candidate
      and (dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S')
    group by sector
  ),
  sourced_results as (
    select er.candidate_entity_id, er.fec_candidate_id,
           case when er.metadata ? 'result_source_url' or er.metadata ? 'result_source'
                then er.won end as won
    from election_results er
    where er.election_year = 2024 and er.election_type = 'general'
  ),
  cand_match as (
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join sourced_results er on er.candidate_entity_id = sd.recipient_id
    union all
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join sourced_results er on er.fec_candidate_id = sd.recip_fec_cand
    where sd.recip_type <> 'person' and sd.recip_fec_cand is not null
  ),
  cand_links as (
    select sector, candidate_entity_id,
      bool_or(dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S') as backed,
      bool_or(dtype = 'independent_expenditure' and so = 'O') as opposed,
      bool_or(won) as won
    from cand_match group by 1, 2
  ),
  elections as (
    select sector,
      count(*) filter (where backed and won is true) as won_count,
      count(*) filter (where backed and won is false) as lost_count,
      count(*) filter (where backed and won is not null) as results_2024,
      count(*) filter (where opposed and not backed) as opposed_only_2024,
      count(*) filter (where opposed and not backed and won is false) as opposed_only_lost_2024
    from cand_links group by sector
  ),
  pac_rank as (
    select sector, donor_name,
      row_number() over (partition by sector order by coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S'), 0) desc) as rn
    from sector_donations where donor_type = 'pac' group by sector, donor_id, donor_name
  ),
  top_pacs as (select sector, json_agg(donor_name order by rn) as top_pacs from pac_rank where rn <= 3 group by sector)
  select m.sector,
    m.direct_to_candidates + m.direct_to_committees as total_amount,
    m.candidate_count,
    coalesce(e.won_count, 0), coalesce(e.lost_count, 0),
    coalesce(tp.top_pacs, '[]'::json),
    m.direct_to_candidates, m.direct_to_committees, m.ie_support, m.ie_oppose, m.ie_unspecified,
    coalesce(b.backed_2024, 0), coalesce(e.results_2024, 0), coalesce(e.opposed_only_2024, 0), coalesce(e.opposed_only_lost_2024, 0)
  from money m
  left join elections e on e.sector = m.sector
  left join backed b on b.sector = m.sector
  left join top_pacs tp on tp.sector = m.sector
  where m.sector is not null
  order by total_amount desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_money_flow(p_sector text, p_cycle integer DEFAULT NULL::integer, p_party text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '30s'
AS $function$
declare
  result jsonb;
  valid_sectors text[] := array[
    'agriculture', 'chemicals', 'corn', 'crypto', 'defense',
    'energy_fossil_fuels', 'finance_banking', 'insurance',
    'israel_lobby', 'pharmaceuticals', 'sugar', 'tech_ai', 'utilities'
  ];
  v_tags text[];
  -- how many names each column keeps before the remainder node
  n_src constant int := 24;
  n_mid constant int := 16;
  n_cand constant int := 30;
  n_party constant int := 10;
  n_other constant int := 8;
  n_outcomes constant int := 8;
begin
  -- One sector at a time: the union of every sector's members is not a
  -- group anyone gives through. /api/v1/graph keeps get_sankey_graph() for
  -- sector=all.
  if p_sector = any(valid_sectors) then
    v_tags := array[p_sector];
  else
    return jsonb_build_object(
      'nodes', '[]'::jsonb, 'edges', '[]'::jsonb, 'totals', null,
      'sectors', to_jsonb(valid_sectors), 'activeSector', p_sector,
      'cycle', p_cycle, 'definition', 'v330_all_money_by_stage');
  end if;

  with members as materialized (
    select e.id, e.name, e.type
    from entities e
    where e.sectors && v_tags
      and e.type <> 'industry'
      and not qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
      and e.id not in (select entity_id from qpq_committee_exclusions)
  ),
  -- every countable row a member gave
  out_raw as materialized (
    select d.donor_id, d.recipient_id, d.date, d.amount,
           case when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
                when d.type = 'independent_expenditure' then 'ie_support'
                else 'direct' end as kind
    from donations d
    where d.donor_id in (select id from members)
      and qpq_donation_countable(d.metadata)
      and coalesce(d.type, '') <> 'electioneering_communication'
      and (p_cycle is null or d.cycle = p_cycle)
  ),
  -- every countable row a member received from outside the sector
  in_raw as materialized (
    select d.donor_id, d.recipient_id, sum(d.amount) as amt, count(*) as n
    from donations d
    where d.recipient_id in (select id from members)
      and d.donor_id not in (select id from members)
      and qpq_donation_countable(d.metadata)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and (p_cycle is null or d.cycle = p_cycle)
    group by 1, 2
    having sum(d.amount) > 0
  ),
  -- 'm' a sector PAC, or a sector group that both takes in and gives money
  -- 's' a sector member that only gives
  -- 'r' a sector member that only receives
  roles as materialized (
    select m.id, m.name, m.type,
           case when m.type = 'pac' then 'm'
                when m.type <> 'person' and g.id is not null and r.id is not null then 'm'
                when g.id is not null then 's'
                else 'r' end as role
    from members m
    left join (select distinct donor_id as id from out_raw) g on g.id = m.id
    left join (
      select recipient_id as id from in_raw
      union
      select recipient_id from out_raw where kind = 'direct'
    ) r on r.id = m.id
  ),
  recips as materialized (
    select e.id, e.type,
           coalesce(e.external_ids->>'fec_candidate_id', e.metadata->>'fec_candidate_id') as cand_id
    from entities e
    where e.id in (select distinct recipient_id from out_raw)
  ),
  -- candidate committee -> the candidate, where the FEC linkage names one
  -- (a plain join, so each committee is one GIN probe; ORDER BY ... LIMIT 1
  -- in a lateral walks the primary key instead and takes 250 ms a committee)
  cmte_person as materialized (
    select distinct on (rc.id) rc.id as cmte_id, pe.id as person_id
    from recips rc
    join entities pe
      on pe.type = 'person'
     and (pe.external_ids @> jsonb_build_object('fec_candidate_id', rc.cand_id)
          or pe.external_ids @> jsonb_build_object('fec_candidate_ids', jsonb_build_array(rc.cand_id)))
    where rc.type <> 'person' and rc.cand_id is not null
      and rc.id not in (select id from roles)
    order by rc.id, pe.id
  ),
  out_res as materialized (
    select o.donor_id, coalesce(cp.person_id, o.recipient_id) as rid,
           (cp.person_id is not null) as via_cmte, o.date, o.amount, o.kind
    from out_raw o
    left join cmte_person cp on cp.cmte_id = o.recipient_id
  ),
  -- a gift loaded against both the candidate and the committee counts once
  out_dedup as materialized (
    select donor_id, rid, kind,
           sum(amount * greatest(n_direct, n_cmte)) as amt,
           sum(greatest(n_direct, n_cmte)) as n,
           sum(amount * least(n_direct, n_cmte)) as repeated_amt
    from (
      select donor_id, rid, kind, date, amount,
             count(*) filter (where not via_cmte) as n_direct,
             count(*) filter (where via_cmte) as n_cmte
      from out_res
      group by 1, 2, 3, 4, 5
    ) g
    group by 1, 2, 3
    having sum(amount * greatest(n_direct, n_cmte)) > 0
  ),
  rinfo as materialized (
    select e.id, e.name, e.type,
           case
             when upper(coalesce(e.metadata->>'party', e.metadata->>'fec_candidate_party', '')) in ('R', 'REP', 'REPUBLICAN') then 'R'
             when upper(coalesce(e.metadata->>'party', e.metadata->>'fec_candidate_party', '')) in ('D', 'DEM', 'DEMOCRATIC', 'DFL') then 'D'
             when e.type <> 'person' and e.name ~* '(REPUBLICAN|\mNRCC\M|\mNRSC\M|\mRNC\M|\mGOP\M)' then 'R'
             when e.type <> 'person' and e.name ~* '(DEMOCRAT|\mDSCC\M|\mDCCC\M|\mDNC\M)' then 'D'
           end as party,
           case
             when ro.role = 'm' then 'mid'
             when e.type = 'person' then 'cand'
             when e.metadata->>'fec_candidate_id' is not null
               or e.external_ids->>'fec_candidate_id' is not null
               or coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P')
               or coalesce(e.metadata->>'fec_committee_designation', '') in ('P', 'A') then 'cand'
             -- a candidate's committee the FEC linkage file did not reach
             when e.name ~* '(FOR ?(CONGRESS|SENATE|US SENATE|U\.S\. SENATE|PRESIDENT)\M|^FRIENDS OF |COMMITTEE TO (RE-?)?ELECT )' then 'cand'
             -- a campaign committee named for a person or a place ("Steil for
             -- Wisconsin", "The Bill Keating Committee") and not for a party,
             -- a leadership fund or a joint fundraiser
             when qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
               and e.name ~* '(\mFOR\M|^FRIENDS OF |COMMITTEE TO |^THE .+ COMMITTEE$)'
               and e.name !~* '(DEMOCRAT|REPUBLICAN|\mGOP\M|\mDSCC\M|\mDCCC\M|\mNRCC\M|\mNRSC\M|\mRNC\M|\mDNC\M|PARTY|LEADERSHIP|MAJORITY|VICTORY|CAUCUS|JOINT FUND|GOVERNORS)' then 'cand'
             when qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata) then 'party'
             else 'other'
           end as cls
    from entities e
    join (select distinct rid from out_dedup) x on x.rid = e.id
    left join roles ro on ro.id = e.id
  ),
  -- entity-level edges before any folding
  e0 as materialized (
    select dr.role as s_role, od.donor_id as sid, ri.cls as t_cls, od.rid as tid,
           od.kind, od.amt, od.n, od.repeated_amt
    from out_dedup od
    join roles dr on dr.id = od.donor_id
    join rinfo ri on ri.id = od.rid
    where not (ri.cls = 'mid' and od.kind <> 'direct')
      and od.rid <> od.donor_id
      and (p_party is null or ri.cls = 'mid' or ri.party = p_party)
    union all
    select 's', i.donor_id, 'mid', i.recipient_id, 'direct', i.amt, i.n, 0
    from in_raw i
    join roles r on r.id = i.recipient_id and r.role = 'm'
  ),
  -- under a party filter keep only the sector PACs that gave to that party,
  -- and the money that reached those PACs
  e1 as materialized (
    select * from e0
    where p_party is null
       or t_cls <> 'mid'
       or tid in (select sid from e0 where t_cls <> 'mid')
  ),
  mid_tot as (
    select id, greatest(sum(o), sum(i)) as tot
    from (
      select sid as id, amt as o, 0::numeric as i from e1 where s_role = 'm'
      union all
      select tid, 0, amt from e1 where t_cls = 'mid'
    ) x
    group by 1
  ),
  mid_rank as materialized (
    select id, tot, row_number() over (order by tot desc, id) as rk from mid_tot
  ),
  src_rank as materialized (
    select sid as id, sum(amt) as tot, row_number() over (order by sum(amt) desc, sid) as rk
    from e1 where s_role = 's'
    group by 1
  ),
  rcp_rank as materialized (
    select tid as id, t_cls as cls, sum(amt) as tot,
           row_number() over (partition by t_cls order by sum(amt) desc, tid) as rk
    from e1 where t_cls <> 'mid'
    group by 1, 2
  ),
  keyed as materialized (
    select
      case when e.s_role = 's'
             then case when sr.rk <= n_src then 's:' || e.sid else 's:other' end
           else case when ms.rk <= n_mid then 'm:' || e.sid else 'm:other' end
      end as skey,
      case when e.t_cls = 'mid'
             then case when mt.rk <= n_mid then 'm:' || e.tid else 'm:other' end
           else case when rr.rk <= (case e.t_cls when 'cand' then n_cand when 'party' then n_party else n_other end)
                       then 'r:' || e.tid else 'r:other_' || e.t_cls end
      end as tkey,
      e.kind, e.amt, e.n
    from e1 e
    left join src_rank sr on e.s_role = 's' and sr.id = e.sid
    left join mid_rank ms on e.s_role = 'm' and ms.id = e.sid
    left join mid_rank mt on e.t_cls = 'mid' and mt.id = e.tid
    left join rcp_rank rr on e.t_cls <> 'mid' and rr.id = e.tid and rr.cls = e.t_cls
  ),
  money_edges as materialized (
    select skey, tkey, kind, sum(amt) as amt, sum(n) as n
    from keyed
    where skey <> tkey
    group by 1, 2, 3
  ),
  -- the vote column: sector outcomes the drawn candidates voted on
  drawn_people as materialized (
    select rr.id from rcp_rank rr
    join rinfo ri on ri.id = rr.id
    where rr.cls = 'cand' and rr.rk <= n_cand and ri.type = 'person'
  ),
  people_votes as materialized (
    select v.member_entity_id, v.outcome_id, v.vote_position, v.vote_date
    from votes v
    where v.member_entity_id in (select id from drawn_people)
  ),
  voted as materialized (
    select outcome_id, count(distinct member_entity_id) as voters, max(vote_date) as last_vote
    from people_votes
    group by 1
  ),
  -- documented (non-inferred) positions sector members took on an outcome
  member_positions as materialized (
    select distinct r.target_outcome_id as id
    from relationships r
    where r.source_entity_id in (select id from members)
      and r.target_outcome_id is not null
      and r.relationship_type in ('lobbied_for', 'advocated_for', 'shaped_policy', 'commented_on', 'priority_bill_for')
      and r.metadata->>'inference_basis' is null
  ),
  -- outcomes that belong to the sector: tagged with it, or the target of one
  -- of those positions. Largest number of drawn voters first.
  relevant_outcomes as materialized (
    select v.outcome_id as id, v.voters, v.last_vote
    from voted v
    join policy_outcomes po on po.id = v.outcome_id
    where po.sectors && v_tags
       or v.outcome_id in (select id from member_positions)
    order by v.voters desc, v.last_vote desc nulls last, v.outcome_id
    limit n_outcomes
  ),
  vote_edges as materialized (
    select distinct on (pv.member_entity_id, pv.outcome_id)
           pv.member_entity_id, pv.outcome_id, pv.vote_position
    from people_votes pv
    where pv.outcome_id in (select id from relevant_outcomes)
    order by pv.member_entity_id, pv.outcome_id, pv.vote_date desc nulls last
  ),
  node_rows as (
    select 's:' || sr.id as id, sr.id as entity_id, e.name as label, e.type as kind,
           'source' as role, null::text as party, null::text as status, null::bigint as members,
           sr.tot as sort_amt
    from src_rank sr join entities e on e.id = sr.id
    where sr.rk <= n_src
    union all
    select 's:other', null, null, 'group', 'source', null, null, count(*), sum(tot)
    from src_rank where rk > n_src having count(*) > 0
    union all
    select 'm:' || mr.id, mr.id, e.name, e.type, 'sector', null, null, null, mr.tot
    from mid_rank mr join entities e on e.id = mr.id
    where mr.rk <= n_mid
    union all
    select 'm:other', null, null, 'group', 'sector', null, null, count(*), sum(tot)
    from mid_rank where rk > n_mid having count(*) > 0
    union all
    select 'r:' || rr.id, rr.id, ri.name, ri.type,
           case rr.cls when 'cand' then 'candidate' when 'party' then 'party' else 'committee' end,
           ri.party, null, null, rr.tot
    from rcp_rank rr join rinfo ri on ri.id = rr.id
    where rr.rk <= (case rr.cls when 'cand' then n_cand when 'party' then n_party else n_other end)
    union all
    select 'r:other_' || rr.cls, null, null, 'group',
           case rr.cls when 'cand' then 'candidate' when 'party' then 'party' else 'committee' end,
           null, null, count(*), sum(rr.tot)
    from rcp_rank rr
    where rr.rk > (case rr.cls when 'cand' then n_cand when 'party' then n_party else n_other end)
    group by rr.cls
    union all
    select 'o:' || po.id, po.id, po.title, 'outcome', 'outcome', null, po.status, ro.voters, ro.voters
    from relevant_outcomes ro join policy_outcomes po on po.id = ro.id
  ),
  totals as (
    select jsonb_build_object(
      'into_sector_pacs', coalesce(sum(amt) filter (where s_role = 's' and t_cls = 'mid'), 0),
      'between_sector_pacs', coalesce(sum(amt) filter (where s_role = 'm' and t_cls = 'mid'), 0),
      'to_candidates', coalesce(sum(amt) filter (where t_cls = 'cand' and kind = 'direct'), 0),
      'to_party_committees', coalesce(sum(amt) filter (where t_cls = 'party' and kind = 'direct'), 0),
      'to_other_committees', coalesce(sum(amt) filter (where t_cls = 'other' and kind = 'direct'), 0),
      'ie_support', coalesce(sum(amt) filter (where kind = 'ie_support'), 0),
      'ie_oppose', coalesce(sum(amt) filter (where kind = 'ie_oppose'), 0),
      'repeated_set_aside', coalesce(sum(repeated_amt), 0),
      'donors', count(distinct sid) filter (where s_role = 's'),
      'sector_pacs', (select count(*) from mid_tot),
      'candidates', count(distinct tid) filter (where t_cls = 'cand'),
      'party_committees', count(distinct tid) filter (where t_cls = 'party'),
      'other_committees', count(distinct tid) filter (where t_cls = 'other'),
      'gifts', coalesce(sum(n), 0)
    ) as j
    from e1
  )
  select jsonb_build_object(
    'nodes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'entity_id', entity_id, 'label', label, 'kind', kind, 'role', role,
        'party', party, 'status', status, 'members', members
      ) order by sort_amt desc nulls last, id) from node_rows), '[]'::jsonb),
    'edges', coalesce((
      select jsonb_agg(x.j) from (
        select jsonb_build_object(
          'source', skey, 'target', tkey, 'type', 'donation', 'kind', kind,
          'amount', amt, 'count', n,
          'support_oppose', case when kind = 'ie_oppose' then 'O' else 'S' end) as j
        from money_edges
        union all
        select jsonb_build_object(
          'source', 'r:' || member_entity_id, 'target', 'o:' || outcome_id,
          'type', 'voted_on', 'vote_position', vote_position)
        from vote_edges
      ) x), '[]'::jsonb),
    'totals', (select j from totals),
    'sectors', to_jsonb(valid_sectors),
    'activeSector', p_sector,
    'cycle', p_cycle,
    'party', p_party,
    'definition', 'v330_all_money_by_stage'
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_summary()
 RETURNS TABLE(sector text, entity_count bigint, outcome_count bigint, total_donations numeric, total_connections bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with sector_entities as (
    select unnest(sectors) as sector, id from entities
    where sectors is not null and array_length(sectors,1) > 0
  ),
  sector_entity_counts as (select sector, count(distinct id) as entity_count from sector_entities group by sector),
  sector_outcomes as (
    select unnest(sectors) as sector, id from policy_outcomes
    where sectors is not null and array_length(sectors,1) > 0
  ),
  sector_outcome_counts as (select sector, count(distinct id) as outcome_count from sector_outcomes group by sector),
  sector_donations as (
    select se.sector, sum(d.amount) as total_donations
    from sector_entities se join donations d on d.recipient_id = se.id
    where coalesce((d.metadata->>'type'),'') not in ('enforcement_fine','federal_subsidy','post_office_investment')
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
    group by se.sector
  ),
  sector_connections as (
    select se.sector, count(*) as total_connections
    from sector_entities se
    join (select source_entity_id as eid from relationships
          union all select target_entity_id from relationships where target_entity_id is not null) r
      on r.eid = se.id
    group by se.sector
  )
  select sec.sector, coalesce(sec.entity_count,0), coalesce(soc.outcome_count,0),
         coalesce(sd.total_donations,0), coalesce(sc.total_connections,0)
  from sector_entity_counts sec
  left join sector_outcome_counts soc on soc.sector = sec.sector
  left join sector_donations sd on sd.sector = sec.sector
  left join sector_connections sc on sc.sector = sec.sector
  order by sec.entity_count desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_top_entities(sector_slug text, n integer DEFAULT 5)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, entity_description text, degree bigint, total_donations numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total from donations
    where coalesce((metadata->>'type'),'') not in ('enforcement_fine','federal_subsidy','post_office_investment')
      and coalesce(metadata->>'is_conduit_memo','') <> 'true' AND coalesce(metadata->>'self_transfer', '') <> 'true'
      and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
    group by recipient_id
  )
  select e.id, e.name, e.type, e.description,
         coalesce(d.deg,0), coalesce(ed.total,0)
  from entities e
  left join degrees d on d.id = e.id
  left join entity_donations ed on ed.recipient_id = e.id
  where sector_slug = any(e.sectors)
  order by coalesce(d.deg,0) desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_think_tank_data()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(
    (select payload from page_payload_cache where key = 'think_tank_data'),
    get_think_tank_data_compute());
$function$;

CREATE OR REPLACE FUNCTION public.get_think_tank_data_compute()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  result jsonb;
begin
  with think_tanks as (
    select id, name, type, description, sectors, metadata, external_ids
    from entities
    where type = 'think_tank' or 'think_tanks' = any(coalesce(sectors, '{}'::text[]))
  ),
  grants as (
    select r.source_entity_id as donor_id, r.target_entity_id as tt_id,
           (r.metadata->>'amount')::numeric as amount,
           r.metadata->>'tax_year' as tax_year,
           case when r.metadata->>'tax_year' ~ '^[0-9]{4}$'
                then make_date((r.metadata->>'tax_year')::int, 12, 31) end as funded_through
    from relationships r
    join think_tanks tt on tt.id = r.target_entity_id
    where r.relationship_type = 'gave_money_to'
      and r.metadata->>'source_type' = 'irs_990_schedule_i'
      and coalesce(r.metadata->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  estimates as (
    select d.donor_id, d.recipient_id as tt_id, d.amount,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then 'press_estimate' else 'tracked_donation' end as source,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then null else d.date end as funded_through
    from donations d
    join think_tanks tt on tt.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'both')
  ),
  funding as (
    select donor_id, tt_id, amount, 'irs_990_schedule_i'::text as source, tax_year, funded_through from grants
    union all
    select donor_id, tt_id, amount, source, null, funded_through from estimates
  ),
  donor_entities as (
    select distinct on (e.id) e.id, e.name, e.type
    from entities e
    join funding f on f.donor_id = e.id
  ),
  tt_summaries as (
    select
      tt.id, tt.name, tt.description, tt.sectors,
      coalesce(tt.external_ids->>'ein', tt.metadata->>'ein') as ein,
      coalesce(
        nullif(tt.metadata->>'latest_total_revenue', '')::numeric,
        nullif(tt.metadata->>'pp_total_revenue', '')::numeric,
        nullif(tt.metadata->>'total_revenue', '')::numeric) as revenue_990,
      coalesce(tt.metadata->>'latest_filing_year', tt.metadata->>'pp_tax_year', tt.metadata->>'tax_period') as revenue_year,
      coalesce((select sum(g.amount) from grants g where g.tt_id = tt.id), 0) as schedule_i_total,
      (select count(*) from grants g where g.tt_id = tt.id) as schedule_i_grants,
      (select min(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_from,
      (select max(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_to,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'press_estimate'), 0) as estimated_funding,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'tracked_donation'), 0) as tracked_donations,
      (select count(distinct f.donor_id) from funding f where f.tt_id = tt.id) as funder_count
    from think_tanks tt
  ),
  policy_rels as (
    select r.source_entity_id as tt_id, tt.name as tt_name,
           po.id as outcome_id, po.title as outcome_title, po.status as outcome_status, po.date as outcome_date,
           r.relationship_type, r.description, r.source_url, r.evidence_type, r.date as rel_date,
           case
             when r.description ~* '(oppos|skeptic|against|criticis|harmful|distort|corporate welfare)' then 'opposing'
             when r.description ~* '(support|advocat|favor|backing|in favour|critical for|provided the blueprint|informed)' then 'supporting'
             else null
           end as stance,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             or r.source_url is null
             or r.evidence_type = 'sector_inference'
             or r.source_url ~* '^https?://[^/]+/?$'
             or r.source_url ~* 'wikipedia\.org') as editorial_inference
    from relationships r
    join think_tanks tt on tt.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where r.target_outcome_id is not null
  ),
  funder_agg as (
    select de.id, de.name, de.type,
           coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) as grants_total,
           coalesce(sum(f.amount) filter (where f.source = 'press_estimate'), 0) as estimated_total,
           coalesce(sum(f.amount) filter (where f.source = 'tracked_donation'), 0) as donations_total,
           jsonb_agg(jsonb_build_object(
             'name', tt.name, 'id', tt.id, 'amount', f.amount, 'source', f.source, 'tax_year', f.tax_year
           ) order by f.amount desc) as think_tanks_funded
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.id, de.name, de.type
    order by coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) desc,
             coalesce(sum(f.amount) filter (where f.source <> 'irs_990_schedule_i'), 0) desc
    limit 100
  ),
  chains as (
    select de.name as funder_name, de.id as funder_id, tt.name as tt_name, tt.id as tt_id,
           f.source, sum(f.amount) as amount,
           min(f.funded_through) as first_funded_through,
           coalesce((
             select jsonb_agg(distinct jsonb_build_object(
               'outcomeTitle', pr.outcome_title, 'outcomeId', pr.outcome_id, 'outcomeStatus', pr.outcome_status,
               'outcomeDate', pr.outcome_date,
               'relationshipType', pr.relationship_type, 'stance', pr.stance,
               'description', pr.description, 'sourceUrl', pr.source_url,
               'editorialInference', pr.editorial_inference))
             from policy_rels pr
             where pr.tt_id = tt.id
               and pr.outcome_date is not null
               and min(f.funded_through) is not null
               and pr.outcome_date > min(f.funded_through)
           ), '[]'::jsonb) as policy_links,
           (select count(*) from policy_rels pr where pr.tt_id = tt.id) as policy_links_total
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.name, de.id, tt.name, tt.id, f.source
    order by amount desc
    limit 300
  )
  select jsonb_build_object(
    'thinkTanks', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description, 'sectors', sectors, 'ein', ein,
      'revenue990', revenue_990, 'revenueYear', revenue_year,
      'scheduleITotal', schedule_i_total, 'scheduleIGrants', schedule_i_grants,
      'scheduleIFrom', schedule_i_from, 'scheduleITo', schedule_i_to,
      'estimatedFunding', estimated_funding, 'trackedDonations', tracked_donations,
      'totalFunding', schedule_i_total + tracked_donations,
      'funderCount', funder_count, 'publicationCount', 0,
      'policyLinkCount', (select count(*) from policy_rels pr where pr.tt_id = tt_summaries.id)
    ) order by (schedule_i_total + tracked_donations) desc, coalesce(revenue_990, 0) desc, name), '[]'::jsonb) from tt_summaries),
    'funders', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type,
      'totalDonated', grants_total + donations_total,
      'grantsTotal', grants_total, 'estimatedTotal', estimated_total, 'donationsTotal', donations_total,
      'thinkTanks', think_tanks_funded
    )), '[]'::jsonb) from funder_agg),
    'policyLinks', (select coalesce(jsonb_agg(jsonb_build_object(
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'outcomeTitle', outcome_title, 'outcomeId', outcome_id,
      'outcomeStatus', outcome_status, 'outcomeDate', outcome_date,
      'relationshipType', relationship_type, 'stance', stance,
      'description', description, 'sourceUrl', source_url,
      'evidenceType', evidence_type, 'editorialInference', editorial_inference
    )), '[]'::jsonb) from policy_rels),
    'chains', (select coalesce(jsonb_agg(jsonb_build_object(
      'funderName', funder_name, 'funderId', funder_id,
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'amount', amount, 'source', source,
      'firstFundedThrough', first_funded_through,
      'policyLinks', policy_links, 'policyLinksTotal', policy_links_total
    )), '[]'::jsonb) from chains)
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_token_price_series(sym text)
 RETURNS TABLE(price_date date, close numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with s as (
    select price_date, close, row_number() over (order by price_date) as rn,
           count(*) over () as n
    from security_prices
    where ticker = upper(sym) and price_date >= '2017-01-01'
  )
  select price_date, close from s
  where rn % 7 = 0 or rn = 1 or rn = n
  order by price_date;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_connected(n integer DEFAULT 15)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, degree bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with edge_counts as (
    select entity_id, count(*) as degree
    from (select source_entity_id as entity_id from relationships
          union all
          select target_entity_id from relationships where target_entity_id is not null) edges
    group by entity_id
  )
  select e.id,
    case when e.type = 'person' and e.name ~ '^[A-Z''\-\. ]+, [A-Z''\-\. ]+$'
         then initcap(trim(split_part(e.name, ',', 2))) || ' ' || initcap(trim(split_part(e.name, ',', 1)))
         else e.name end,
    e.type, ec.degree
  from edge_counts ec
  join entities e on e.id = ec.entity_id
  where length(trim(e.name)) >= 4
    and (e.type <> 'person' or e.name like '% %')
    and coalesce(e.metadata->>'quarantined', '') <> 'true'
  order by ec.degree desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_connected_bills(n integer DEFAULT 10)
 RETURNS TABLE(outcome_id uuid, outcome_title text, outcome_status text, connection_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT
    po.id AS outcome_id,
    po.title AS outcome_title,
    po.status AS outcome_status,
    count(r.id) AS connection_count
  FROM policy_outcomes po
  JOIN relationships r ON r.target_outcome_id = po.id
  GROUP BY po.id, po.title, po.status
  ORDER BY connection_count DESC
  LIMIT n;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_donors(n integer DEFAULT 15)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric, ie_support numeric, ie_oppose numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount, l.ie_support, l.ie_oppose
  from leaderboard_cache l
  where l.category = 'donors'
    and not exists (select 1 from entities e where e.id = l.entity_id
      and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true'))
  order by l.rank limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_pac_spenders(n integer DEFAULT 10)
 RETURNS TABLE(entity_id uuid, entity_name text, total_amount numeric, direct_to_candidates numeric, transfers_to_committees numeric, ie_support numeric, ie_oppose numeric, ie_unspecified numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with x as (
    select e.id, e.name,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as total_amount,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication') and (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as direct_to_candidates,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication') and not (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as transfers_to_committees,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_support,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_oppose,
         coalesce(sum(d.amount) filter (where d.type in ('independent_expenditure', 'electioneering_communication') and coalesce(d.metadata->>'support_oppose', '') not in ('S', 'O')), 0) as ie_unspecified
    from donations d
    join entities e on e.id = d.donor_id
    join entities re on re.id = d.recipient_id
    where e.type = 'pac'
      and qpq_donation_countable(d.metadata, 'given')
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      and not is_campaign_committee_name(e.name)
      and not is_joint_fundraising_name(e.name)
    group by e.id, e.name
  )
  select id, name, total_amount, direct_to_candidates, transfers_to_committees, ie_support, ie_oppose, ie_unspecified
  from x
  order by greatest(direct_to_candidates, ie_support + ie_oppose + ie_unspecified) desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_recipients(n integer DEFAULT 15)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, total_amount numeric, ie_support numeric, ie_oppose numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount, l.ie_support, l.ie_oppose
  from leaderboard_cache l
  where l.category = 'recipients'
    and not exists (select 1 from entities e where e.id = l.entity_id
      and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true'))
  order by l.rank limit n;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_voted_bills(n integer DEFAULT 10)
 RETURNS TABLE(outcome_id uuid, outcome_title text, outcome_status text, vote_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT
    po.id AS outcome_id,
    po.title AS outcome_title,
    po.status AS outcome_status,
    count(r.id) AS vote_count
  FROM policy_outcomes po
  JOIN relationships r ON r.target_outcome_id = po.id
    AND r.relationship_type = 'voted_on'
  GROUP BY po.id, po.title, po.status
  ORDER BY vote_count DESC
  LIMIT n;
$function$;

CREATE OR REPLACE FUNCTION public.get_tracked_dollar_total()
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  select coalesce(total_tracked_dollars, 0) from homepage_stats_cache where id = 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_trump_inc_data()
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  result json;
BEGIN
  WITH trump_entities AS (
    SELECT id, name, type, description, metadata, sectors, external_ids
    FROM entities
    WHERE 'trump_inc' = ANY(sectors)
  ),
  trump_committees AS (
    SELECT id FROM trump_entities
    WHERE coalesce(metadata->>'is_conduit','') <> 'true'
      AND (type = 'pac'
       OR external_ids ? 'fec_committee_id'
       OR metadata ? 'fec_committee_id'
       OR coalesce(external_ids->>'internal_key','') LIKE 'fec_%'
       OR name ~* '(committee|for president|\mjfc\M|\mpac\M|victory fund|inaugural)')
  ),
  trump_outcomes_all AS (
    SELECT id, title, type, status, description, date, official_url, metadata
    FROM policy_outcomes
    WHERE 'trump_inc' = ANY(sectors)
  ),
  benefit_rels AS (
    SELECT r.id, r.source_entity_id, r.target_outcome_id, r.description, r.source_url, r.evidence_type, r.date,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             OR r.source_url IS NULL
             OR r.source_url ~* '^https?://[^/]+/?$') AS editorial_inference
    FROM relationships r
    WHERE r.relationship_type = 'benefited'
      AND r.source_entity_id IN (SELECT id FROM trump_entities)
  ),
  trump_outcomes AS (
    SELECT * FROM trump_outcomes_all o
    WHERE o.id IN (SELECT target_outcome_id FROM benefit_rels WHERE target_outcome_id IS NOT NULL)
       OR coalesce(o.metadata->>'source','') <> 'federal_register'
  ),
  transfer_agg AS (
    SELECT d.donor_id, d.recipient_id,
           sum(d.amount) as total_amount,
           count(*) as donation_count
    FROM donations d
    WHERE d.donor_id IN (SELECT id FROM trump_committees)
      AND qpq_donation_countable(d.metadata)
      AND coalesce(d.metadata->>'support_oppose','') <> 'O'
    GROUP BY d.donor_id, d.recipient_id
  ),
  inflow_agg AS (
    SELECT d.donor_id, d.recipient_id,
           (coalesce(don.metadata->>'is_conduit','') = 'true') as via_conduit,
           sum(d.amount) as total_amount,
           count(*) as donation_count
    FROM donations d
    JOIN entities don ON don.id = d.donor_id
    WHERE d.recipient_id IN (SELECT id FROM trump_committees)
      AND d.donor_id NOT IN (SELECT id FROM trump_committees)
      AND coalesce(don.metadata->>'quarantined','') <> 'true'
      AND qpq_donation_countable(d.metadata)
      AND coalesce(d.type,'') NOT IN ('independent_expenditure','electioneering_communication')
      AND coalesce(d.metadata->>'support_oppose','') <> 'O'
    GROUP BY d.donor_id, d.recipient_id, 3
  ),
  pac_summaries AS (
    SELECT te.id, te.name, te.description,
           coalesce(o.total, 0) + coalesce(t.total, 0) as total_received,
           coalesce(o.via_conduit, 0) as via_conduit,
           coalesce(o.donors, 0) + coalesce(t.donors, 0) as donor_count
    FROM trump_entities te
    LEFT JOIN (SELECT recipient_id, sum(total_amount) total,
                      sum(total_amount) FILTER (WHERE via_conduit) via_conduit,
                      count(DISTINCT donor_id) FILTER (WHERE NOT via_conduit) donors
               FROM inflow_agg GROUP BY 1) o ON o.recipient_id = te.id
    LEFT JOIN (SELECT recipient_id, sum(total_amount) total, count(DISTINCT donor_id) donors
               FROM transfer_agg WHERE recipient_id IN (SELECT id FROM trump_committees) GROUP BY 1) t ON t.recipient_id = te.id
    WHERE te.id IN (SELECT id FROM trump_committees)
      AND te.type <> 'person'
  ),
  donor_summaries AS (
    SELECT ia.donor_id,
           don.name as donor_name,
           don.type as donor_type,
           don.description as donor_description,
           sum(ia.total_amount) as total_donated,
           json_agg(json_build_object(
             'name', coalesce(re.name, 'Unknown'),
             'amount', ia.total_amount
           ) ORDER BY ia.total_amount DESC) as recipients
    FROM inflow_agg ia
    JOIN entities don ON don.id = ia.donor_id
    LEFT JOIN entities re ON re.id = ia.recipient_id
    WHERE NOT ia.via_conduit
    GROUP BY ia.donor_id, don.name, don.type, don.description
  ),
  top_donors AS (
    SELECT * FROM donor_summaries ORDER BY total_donated DESC, donor_name LIMIT 300
  ),
  committee_transfers AS (
    SELECT ta.donor_id, te.name as from_name, ta.recipient_id, coalesce(re.name,'Unknown') as to_name,
           ta.total_amount, ta.donation_count
    FROM transfer_agg ta
    JOIN trump_entities te ON te.id = ta.donor_id
    LEFT JOIN entities re ON re.id = ta.recipient_id
  ),
  trump_rels AS (
    SELECT r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             OR r.source_url IS NULL
             OR r.source_url ~* '^https?://[^/]+/?$') AS editorial_inference
    FROM relationships r
    WHERE r.source_entity_id IN (SELECT id FROM trump_entities)
  ),
  outcome_beneficiaries AS (
    SELECT r.target_outcome_id as outcome_id, count(*) as beneficiary_count
    FROM benefit_rels r
    WHERE r.target_outcome_id IS NOT NULL
    GROUP BY r.target_outcome_id
  ),
  trump_people AS (
    SELECT te.id, te.name, te.description,
           coalesce(te.metadata->>'role', te.metadata->>'title') as role
    FROM trump_entities te
    WHERE te.type = 'person'
  )
  SELECT json_build_object(
    'donors', coalesce((
      SELECT json_agg(json_build_object(
        'id', donor_id, 'name', donor_name, 'type', donor_type,
        'description', donor_description, 'totalDonated', total_donated,
        'recipients', recipients, 'benefitedOutcomes', coalesce((
          SELECT json_agg(toc.title)
          FROM benefit_rels br
          JOIN trump_outcomes_all toc ON toc.id = br.target_outcome_id
          WHERE br.source_entity_id = ds.donor_id
        ), '[]'::json)
      ) ORDER BY total_donated DESC, donor_name)
      FROM top_donors ds
    ), '[]'::json),
    'outsideDonorCount', (SELECT count(*) FROM donor_summaries),
    'viaConduitTotal', coalesce((SELECT sum(total_amount) FROM inflow_agg WHERE via_conduit), 0),
    'committeeTransfers', coalesce((
      SELECT json_agg(json_build_object(
        'fromId', donor_id, 'fromName', from_name, 'toId', recipient_id, 'toName', to_name,
        'amount', total_amount, 'count', donation_count
      ) ORDER BY total_amount DESC)
      FROM committee_transfers
    ), '[]'::json),
    'committeeTransfersTotal', coalesce((SELECT sum(total_amount) FROM committee_transfers), 0),
    'pacs', coalesce((
      SELECT json_agg(json_build_object(
        'id', id, 'name', name, 'description', description,
        'totalReceived', total_received, 'viaConduit', via_conduit, 'donorCount', donor_count
      ) ORDER BY total_received DESC)
      FROM pac_summaries
    ), '[]'::json),
    'outcomes', coalesce((
      SELECT json_agg(json_build_object(
        'id', toc.id, 'title', toc.title, 'type', toc.type,
        'status', toc.status, 'description', toc.description,
        'date', toc.date, 'officialUrl', toc.official_url,
        'beneficiaryCount', coalesce(ob.beneficiary_count, 0)
      ) ORDER BY coalesce(ob.beneficiary_count, 0) DESC, toc.date DESC NULLS LAST)
      FROM trump_outcomes toc
      LEFT JOIN outcome_beneficiaries ob ON ob.outcome_id = toc.id
    ), '[]'::json),
    'outcomesTaggedTotal', (SELECT count(*) FROM trump_outcomes_all),
    'outcomesFederalRegisterBulk', (SELECT count(*) FROM trump_outcomes_all WHERE coalesce(metadata->>'source','') = 'federal_register'),
    'benefits', coalesce((
      SELECT json_agg(json_build_object(
        'relationshipId', br.id,
        'sourceId', br.source_entity_id, 'sourceName', coalesce(se.name,'Unknown'), 'sourceType', se.type,
        'outcomeId', br.target_outcome_id, 'outcomeTitle', toc.title, 'outcomeDate', toc.date,
        'outcomeStatus', toc.status, 'outcomeType', toc.type,
        'description', br.description, 'sourceUrl', br.source_url,
        'evidenceType', br.evidence_type, 'editorialInference', br.editorial_inference
      ) ORDER BY toc.date DESC NULLS LAST, se.name)
      FROM benefit_rels br
      LEFT JOIN entities se ON se.id = br.source_entity_id
      LEFT JOIN trump_outcomes_all toc ON toc.id = br.target_outcome_id
    ), '[]'::json),
    'people', coalesce((
      SELECT json_agg(json_build_object(
        'id', id, 'name', name, 'description', description, 'role', role
      ) ORDER BY name)
      FROM trump_people
    ), '[]'::json),
    'relationships', coalesce((
      SELECT json_agg(json_build_object(
        'sourceId', tr.source_entity_id,
        'sourceName', coalesce(se.name, 'Unknown'),
        'targetId', tr.target_entity_id,
        'targetName', coalesce(tet.name, ''),
        'type', tr.relationship_type,
        'targetOutcomeId', tr.target_outcome_id,
        'targetOutcomeName', toc.title,
        'editorialInference', tr.editorial_inference
      ))
      FROM trump_rels tr
      LEFT JOIN entities se ON se.id = tr.source_entity_id
      LEFT JOIN entities tet ON tet.id = tr.target_entity_id
      LEFT JOIN trump_outcomes_all toc ON toc.id = tr.target_outcome_id
    ), '[]'::json),
    'totalDonated', coalesce((SELECT sum(total_donated) FROM donor_summaries), 0)
  ) INTO result;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_vote_outcomes(p_limit integer DEFAULT 300)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with per_outcome as (
    select v.outcome_id,
           max(v.vote_date) as last_vote,
           count(distinct (v.chamber, v.roll_number)) as roll_calls,
           count(*) as vote_rows
    from votes v
    group by v.outcome_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id,
           'title', o.title,
           'status', o.status,
           'type', o.type,
           'date', o.date,
           'last_vote', p.last_vote,
           'roll_calls', p.roll_calls,
           'vote_rows', p.vote_rows
         ) order by p.last_vote desc nulls last, o.title), '[]'::jsonb)
  from (
    select * from per_outcome
    order by last_vote desc nulls last
    limit greatest(1, least(coalesce(p_limit, 300), 1000))
  ) p
  join policy_outcomes o on o.id = p.outcome_id;
$function$;

CREATE OR REPLACE FUNCTION public.is_campaign_committee_name(n text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  select coalesce(n, '') ~* '\mFOR (CONGRESS|SENATE|PRESIDENT|US SENATE|U\.S\. SENATE|GOVERNOR|STATE SENATE|STATE REPRESENTATIVE|STATE HOUSE|ASSEMBLY|DELEGATE|ATTORNEY GENERAL|TREASURER|MAYOR|LT\.? GOVERNOR|OHIO|TEXAS|VIRGINIA|GEORGIA|LOUISIANA|ARIZONA|PENNSYLVANIA|INDIANA|WISCONSIN|NORTH CAROLINA|TENNESSEE|ILLINOIS|MICHIGAN|OREGON|MINNESOTA|CALIFORNIA|IOWA|KENTUCKY|MISSOURI|NEW MEXICO|ALABAMA|FLORIDA|NEW YORK|NEW JERSEY|COLORADO|NEVADA|MONTANA|KANSAS|NEBRASKA|OKLAHOMA|ARKANSAS|MISSISSIPPI|SOUTH CAROLINA|MARYLAND|DELAWARE|MAINE|VERMONT|UTAH|IDAHO|WYOMING|ALASKA|HAWAII|WASHINGTON|MASSACHUSETTS|CONNECTICUT|RHODE ISLAND|NEW HAMPSHIRE|WEST VIRGINIA|SOUTH DAKOTA|NORTH DAKOTA)\M|\m(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\M|VICTORY FUND|FRIENDS OF|DEMOCRATIC NATIONAL COMMITTEE|REPUBLICAN NATIONAL COMMITTEE|SENATORIAL CAMPAIGN COMMITTEE|CONGRESSIONAL CAMPAIGN COMMITTEE|CAMPAIGN COMM(ITTEE)?\M|LEADERSHIP PAC|VICTORY COMMITTEE|TEXANS FOR|CITIZENS FOR|COMMITTEE TO (RE-?)?ELECT|(DEMOCRATIC|REPUBLICAN) PARTY OF|\m(DEMOCRATIC|REPUBLICAN) (PARTY|STATE)\M|\m(DEMOCRATIC|REPUBLICAN) (STATE |EXECUTIVE |CENTRAL |SENATE |HOUSE |ASSEMBLY )?(COMMITTEE|CAUCUS)\M|JOINT FUNDRAISING|\mJFC\M|^TEAM [A-Z]+$';
$function$;

CREATE OR REPLACE FUNCTION public.is_joint_fundraising_name(n text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  select coalesce(n, '') ~* 'VICTORY FUND|JOINT FUNDRAISING|\mJFC\M|VICTORY COMMITTEE|TRUMP 47 COMMITTEE|TAKE BACK THE HOUSE|VICTORY 20[0-9]{2}';
$function$;

CREATE OR REPLACE FUNCTION public.jfc256_pages(p_cid text, p_cycle integer)
 RETURNS TABLE(img text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with r as (select id from entities where coalesce(external_ids->>'fec_committee_id', metadata->>'fec_committee_id') = p_cid),
  t as (select d.metadata->>'fec_image_number' img from donations d join r on r.id = d.recipient_id join entities dn on dn.id = d.donor_id
        join jfc256_committees j on j.cid = coalesce(dn.external_ids->>'fec_committee_id', dn.metadata->>'fec_committee_id')
        where d.cycle = p_cycle and d.metadata ? 'fec_image_number'),
  s as (select d.metadata->>'fec_image_number' img from donations d join r on r.id = d.recipient_id where d.cycle = p_cycle and d.metadata ? 'fec_image_number')
  select img from t union
  select s.img from s where exists (select 1 from t where s.img::numeric between t.img::numeric and t.img::numeric + 300)
$function$;

CREATE OR REPLACE FUNCTION public.lda_client_all_issue_spend()
 RETURNS TABLE(client_entity_id uuid, total numeric, filings bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select f.client_entity_id, sum(f.amount), count(*)
  from lobbying_filings f
  where f.client_entity_id is not null and f.amount is not null
    and f.metadata->>'superseded_by_amendment' is null
    and f.metadata->>'excluded_reason' is null
  group by 1;
$function$;

CREATE OR REPLACE FUNCTION public.lda_covered_position_branch(p_position text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_position ~* '(^|[^a-z])(senate|senator|sen\.)' then 'U.S. Senate'
    when p_position ~* '(^|[^a-z])(house of representatives|house|representative|rep\.|congressman|congresswoman|congressional)' then 'U.S. House'
    when p_position ~* '(white house|executive office of the president|office of the president|vice president|national security council|office of management and budget|(^|[^a-z])omb([^a-z]|$))' then 'White House / EOP'
    when p_position ~* '(department|dept\.|agency|administration|commission|bureau|secretary|administrator|commissioner|attorney general|general counsel|federal|u\.s\.|united states)' then 'Executive branch / agency'
    else 'Other government'
  end
$function$;

CREATE OR REPLACE FUNCTION public.merge_entities(p_duplicate uuid, p_canonical uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  dup entities%rowtype;
  canon entities%rowtype;
  fk record;
  r record;
  moved jsonb := '{}'::jsonb;
  n bigint;
  aliases jsonb;
begin
  if p_duplicate = p_canonical then
    raise exception 'merge_entities: duplicate and canonical are the same row';
  end if;
  select * into dup from entities where id = p_duplicate;
  select * into canon from entities where id = p_canonical;
  if dup.id is null or canon.id is null then
    raise exception 'merge_entities: row not found (% / %)', p_duplicate, p_canonical;
  end if;

  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.entities'::regclass
  loop
    begin
      execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col)
        using p_canonical, p_duplicate;
      get diagnostics n = row_count;
    exception when unique_violation then
      n := 0;
      for r in execute format('select ctid as t from %s where %I = $1', fk.tbl, fk.col) using p_duplicate loop
        begin
          execute format('update %s set %I = $1 where ctid = $2', fk.tbl, fk.col) using p_canonical, r.t;
          n := n + 1;
        exception when unique_violation then
          execute format('delete from %s where ctid = $1', fk.tbl) using r.t;
        end;
      end loop;
    end;
    if n > 0 then
      moved := moved || jsonb_build_object(fk.tbl::text || '.' || fk.col, n);
    end if;
  end loop;

  select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) into aliases
  from (
    select jsonb_array_elements_text(coalesce(canon.external_ids->'internal_key_aliases', '[]'::jsonb)) as x
    union
    select jsonb_array_elements_text(coalesce(dup.external_ids->'internal_key_aliases', '[]'::jsonb))
    union
    select dup.external_ids->>'internal_key' where dup.external_ids->>'internal_key' is not null
  ) t;

  update entities set
    description = coalesce(canon.description, dup.description),
    image_url = coalesce(canon.image_url, dup.image_url),
    sectors = coalesce((select array_agg(distinct s) from unnest(coalesce(canon.sectors, '{}'::text[]) || coalesce(dup.sectors, '{}'::text[])) s), '{}'::text[]),
    external_ids = coalesce(dup.external_ids, '{}'::jsonb) || coalesce(canon.external_ids, '{}'::jsonb)
                   || jsonb_build_object('internal_key_aliases', aliases),
    metadata = coalesce(dup.metadata, '{}'::jsonb) || coalesce(canon.metadata, '{}'::jsonb)
               || jsonb_build_object('merged_from',
                    coalesce(canon.metadata->'merged_from', '[]'::jsonb)
                    || jsonb_build_array(jsonb_build_object(
                         'id', dup.id, 'name', dup.name, 'type', dup.type,
                         'external_ids', dup.external_ids, 'merged_at', now())))
  where id = p_canonical;

  insert into entity_redirects (old_id, new_id, old_name, reason)
  values (p_duplicate, p_canonical, dup.name, 'merge_entities')
  on conflict (old_id) do update set new_id = excluded.new_id;
  update entity_redirects set new_id = p_canonical where new_id = p_duplicate;

  delete from entities where id = p_duplicate;

  return jsonb_build_object('duplicate', dup.name, 'canonical', canon.name, 'moved', moved);
end;
$function$;

CREATE OR REPLACE FUNCTION public.merge_entity_into(p_duplicate uuid, p_canonical uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  dup     entities%rowtype;
  canon   entities%rowtype;
  fk      record;
  r       record;
  n       bigint;
  refs    bigint;
  moved   jsonb := '{}'::jsonb;
  removed int := 0;
  aliases jsonb;
  key_aliases jsonb;
  drop_id uuid;
  keep_id uuid;
begin
  if p_duplicate = p_canonical then
    raise exception 'merge_entity_into: duplicate and canonical are the same row';
  end if;
  select * into dup   from entities where id = p_duplicate;
  select * into canon from entities where id = p_canonical;
  if dup.id is null or canon.id is null then
    raise exception 'merge_entity_into: row not found (% / %)', p_duplicate, p_canonical;
  end if;

  for r in
    select rb.id as dup_row, ra.id as canon_row,
           rb.metadata->>'rebuilt_by' as dup_rb, ra.metadata->>'rebuilt_by' as canon_rb
      from relationships rb
      join relationships ra
        on ra.relationship_type = rb.relationship_type
       and ra.target_entity_id  is not distinct from rb.target_entity_id
       and ra.target_outcome_id is not distinct from rb.target_outcome_id
       and ra.source_entity_id = p_canonical
     where rb.source_entity_id = p_duplicate
    union all
    select rb.id, ra.id, rb.metadata->>'rebuilt_by', ra.metadata->>'rebuilt_by'
      from relationships rb
      join relationships ra
        on ra.relationship_type = rb.relationship_type
       and ra.source_entity_id = rb.source_entity_id
       and ra.target_entity_id = p_canonical
     where rb.target_entity_id = p_duplicate
  loop
    if r.dup_rb = 'qpq_fix_2026_09_23' and coalesce(r.canon_rb, '') <> 'qpq_fix_2026_09_23' then
      drop_id := r.canon_row; keep_id := r.dup_row;
    else
      drop_id := r.dup_row;   keep_id := r.canon_row;
    end if;
    insert into qpq_merge_removed_relationships
      select x.*, now(), coalesce(p_reason, 'merge_entity_into'), keep_id, p_duplicate
        from relationships x where x.id = drop_id;
    delete from relationships where id = drop_id;
    removed := removed + 1;
  end loop;

  for r in select id from relationships
            where (source_entity_id = p_duplicate and target_entity_id = p_canonical)
               or (source_entity_id = p_canonical and target_entity_id = p_duplicate)
  loop
    insert into qpq_merge_removed_relationships
      select x.*, now(), coalesce(p_reason, 'merge_entity_into') || ' (self-edge)', null, p_duplicate
        from relationships x where x.id = r.id;
    delete from relationships where id = r.id;
    removed := removed + 1;
  end loop;

  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
     where c.contype = 'f' and c.confrelid = 'public.entities'::regclass
  loop
    begin
      execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col)
        using p_canonical, p_duplicate;
      get diagnostics n = row_count;
    exception when unique_violation then
      raise exception 'merge_entity_into: unique collision repointing %.% from % to % (%)',
        fk.tbl, fk.col, p_duplicate, p_canonical, sqlerrm;
    end;
    if n > 0 then
      moved := moved || jsonb_build_object(fk.tbl::text || '.' || fk.col, n);
    end if;
  end loop;

  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
     where c.contype = 'f' and c.confrelid = 'public.entities'::regclass
  loop
    execute format('select count(*) from %s where %I = $1', fk.tbl, fk.col)
      into refs using p_duplicate;
    if refs > 0 then
      raise exception 'merge_entity_into: % still has % references in %.%', p_duplicate, refs, fk.tbl, fk.col;
    end if;
  end loop;

  select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) into aliases
    from (
      select jsonb_array_elements_text(coalesce(canon.metadata->'aliases', '[]'::jsonb)) as x
      union select dup.name
      union select jsonb_array_elements_text(coalesce(dup.metadata->'aliases', '[]'::jsonb))
    ) t where x is not null and x <> canon.name;

  select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) into key_aliases
    from (
      select jsonb_array_elements_text(coalesce(canon.external_ids->'internal_key_aliases', '[]'::jsonb)) as x
      union select jsonb_array_elements_text(coalesce(dup.external_ids->'internal_key_aliases', '[]'::jsonb))
      union select dup.external_ids->>'internal_key' where dup.external_ids->>'internal_key' is not null
    ) t where x is not null;

  update entities set
    description = coalesce(canon.description, dup.description),
    image_url   = coalesce(canon.image_url, dup.image_url),
    sectors     = coalesce((select array_agg(distinct s) from unnest(coalesce(canon.sectors, '{}'::text[]) || coalesce(dup.sectors, '{}'::text[])) s), '{}'::text[]),
    external_ids = (coalesce(dup.external_ids, '{}'::jsonb) - 'internal_key' - 'internal_key_aliases')
                   || coalesce(canon.external_ids, '{}'::jsonb)
                   || jsonb_build_object('internal_key_aliases', key_aliases),
    metadata = coalesce(canon.metadata, '{}'::jsonb)
               || case when canon.metadata ? 'fec_cycle_totals' or not (dup.metadata ? 'fec_cycle_totals') then '{}'::jsonb
                       else jsonb_build_object('fec_cycle_totals', dup.metadata->'fec_cycle_totals') end
               || case when canon.metadata ? 'fec_divergence_pct' or not (dup.metadata ? 'fec_divergence_pct') then '{}'::jsonb
                       else jsonb_build_object('fec_divergence_pct', dup.metadata->'fec_divergence_pct') end
               || jsonb_build_object(
                    'aliases', aliases,
                    'merged_from',
                      coalesce(canon.metadata->'merged_from', '[]'::jsonb)
                      || jsonb_build_array(jsonb_build_object(
                           'id', dup.id, 'name', dup.name, 'type', dup.type,
                           'external_ids', dup.external_ids,
                           'metadata', dup.metadata,
                           'description', dup.description,
                           'merged_at', now(), 'reason', p_reason,
                           'moved', moved, 'removed_duplicate_relationships', removed))),
    updated_at = now()
  where id = p_canonical;

  delete from entity_profile_stats_cache where entity_id in (p_duplicate, p_canonical);
  delete from leaderboard_cache where entity_id = p_duplicate;

  insert into entity_redirects (old_id, new_id, old_name, reason)
  values (p_duplicate, p_canonical, dup.name, p_reason)
  on conflict (old_id) do update set new_id = excluded.new_id, reason = excluded.reason;
  update entity_redirects set new_id = p_canonical where new_id = p_duplicate;

  delete from entities where id = p_duplicate;

  return jsonb_build_object('duplicate', dup.name, 'canonical', canon.name,
                            'moved', moved, 'removed_duplicate_relationships', removed);
end;
$function$;

CREATE OR REPLACE FUNCTION public.outcome_stance_edges()
 RETURNS TABLE(source_entity_id uuid, target_outcome_id uuid, relationship_type text, edge_date date, source_type text, evidence_class text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select r.source_entity_id, r.target_outcome_id, r.relationship_type, r.date, e.type,
         case when r.relationship_type = 'lobbied_for'
                   and coalesce(r.evidence_type, '') = 'sector_inference'
                   and coalesce(r.metadata->>'source', '') <> 'lda_specific_issues'
              then 'topical' else 'named' end
  from relationships r
  join entities e on e.id = r.source_entity_id
  where r.target_outcome_id is not null
    and r.relationship_type in ('lobbied_for', 'advocated_for', 'opposed', 'advocated_against', 'commented_on')
    and coalesce(r.metadata->>'editorial_inference', '') <> 'true'
    and r.metadata->>'inference_basis' is null
    and coalesce(e.metadata->>'quarantined', '') <> 'true';
$function$;

CREATE OR REPLACE FUNCTION public.person_display_name(raw text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with s1 as (
    select regexp_replace(raw, '\m(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\M\.?', ' ', 'gi') as t
  ), s2 as (
    select (regexp_match(t, '\m(JR|SR|II|III|IV)\M\.?', 'i'))[1] as suffix,
           regexp_replace(t, '\m(JR|SR|II|III|IV)\M\.?', ' ', 'gi') as nosuf
    from s1
  ), s3 as (
    select suffix,
           case when position(',' in nosuf) > 0
             then trim(substring(nosuf from position(',' in nosuf) + 1))
                  || ' ' || trim(split_part(nosuf, ',', 1))
             else nosuf end as reordered
    from s2
  ), s4 as (
    select suffix,
           trim(regexp_replace(replace(reordered, ',', ' '), '\s+', ' ', 'g')) as cleaned
    from s3
  ), s5 as (
    select suffix, cleaned,
           case when cleaned = upper(cleaned) then initcap(cleaned) else cleaned end as base
    from s4
  )
  select case
           when cleaned = '' then trim(raw)
           else base || case when suffix is null then ''
                             else ' ' || (case upper(suffix) when 'JR' then 'Jr.'
                                                             when 'SR' then 'Sr.'
                                                             else upper(suffix) end)
                        end
         end
  from s5
$function$;

CREATE OR REPLACE FUNCTION public.person_name_key(raw text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with s1 as (
    select regexp_replace(raw, '\m(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\M\.?', ' ', 'gi') as t
  ), s2 as (
    select (regexp_match(t, '\m(JR|SR|II|III|IV)\M\.?', 'i'))[1] as suffix,
           regexp_replace(t, '\m(JR|SR|II|III|IV)\M\.?', ' ', 'gi') as nosuf
    from s1
  ), s3 as (
    select suffix,
           case when position(',' in nosuf) > 0
             then trim(substring(nosuf from position(',' in nosuf) + 1))
                  || ' ' || trim(split_part(nosuf, ',', 1))
             else nosuf end as reordered
    from s2
  ), s4 as (
    select suffix,
           trim(regexp_replace(replace(reordered, ',', ' '), '\s+', ' ', 'g')) as cleaned
    from s3
  )
  select lower(trim(regexp_replace(
           regexp_replace(cleaned || ' ' || coalesce(suffix, ''), '[^A-Za-z0-9 ]+', ' ', 'g'),
           '\s+', ' ', 'g')))
  from s4
$function$;

CREATE OR REPLACE FUNCTION public.qpq_apply_fec_id_plan(p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  p record;
  tgt uuid;
  res jsonb;
  dupname text;
  n_keep int;
  act text;
  why text;
  n_done int := 0;
begin
  if exists (select 1 from qpq_fec_id_corrections where tag = p_tag) then
    raise exception 'qpq_apply_fec_id_plan: tag % has already been applied', p_tag;
  end if;
  for p in
    select dup, f_id, t_id, keep, same_f from qpq_fec_id_plan where tag = p_tag order by dup
  loop
    n_done := n_done + 1;
    select name into dupname from entities where id = p.dup and external_ids->>'fec_committee_id' = p.f_id;
    if dupname is null then
      insert into qpq_fec_id_corrections (tag, duplicate_id, earlier_fec_id, current_fec_id, action)
      values (p_tag, p.dup, p.f_id, p.t_id, 'skipped: no record under the earlier id');
      continue;
    end if;
    why := 'FEC check 2026-11-24: the record carried ' || p.f_id
        || case when p.same_f then ', an earlier committee of the same name' else ', another committee''s id' end
        || '; its rows are on the schedules of ' || p.t_id || ' (migration ' || p_tag || ')';
    select id into tgt from entities
     where external_ids->>'fec_committee_id' = p.t_id and id <> p.dup
     order by (type = 'pac') desc, id limit 1;

    if tgt is null then
      select count(*) into n_keep from donations d
       where p.dup in (d.donor_id, d.recipient_id) and d.cycle = any(coalesce(p.keep, '{}'::int[]));
      if n_keep = 0 then
        update entities set
          external_ids = external_ids
            || jsonb_build_object('fec_committee_id', p.t_id)
            || case when external_ids->>'internal_key' like '%:' || p.f_id
                    then jsonb_build_object('internal_key', replace(external_ids->>'internal_key', p.f_id, p.t_id))
                    else '{}'::jsonb end
            || case when p.same_f and external_ids->>'internal_key' like '%:' || p.f_id
                    then jsonb_build_object('internal_key_aliases',
                           coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || to_jsonb(external_ids->>'internal_key'))
                    else '{}'::jsonb end,
          metadata = (metadata - 'fec_verified' - 'fec_divergence_pct' - 'fec_cycle_totals' - 'fec_committee_type' - 'fec_committee_designation')
            || jsonb_build_object('fec_id_previous', p.f_id, 'fec_id_corrected_on', current_date, 'fec_id_note', why)
        where id = p.dup;
        act := 're-identified: no record existed under the current id';
      else
        act := 'left: no record under the current id, and rows in the earlier id''s cycles';
      end if;
      insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, action, detail)
      values (p_tag, p.dup, dupname, p.f_id, p.t_id, act, jsonb_build_object('rows_in_earlier_cycles', n_keep));
      continue;
    end if;

    res := qpq_move_committee_rows(p.dup, tgt, p.keep, why, p_tag);
    if not p.same_f then
      update entities set external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
        coalesce((select jsonb_agg(x) from jsonb_array_elements_text(coalesce(external_ids->'internal_key_aliases', '[]'::jsonb)) x
                  where x not like '%:' || p.f_id), '[]'::jsonb))
      where id = tgt;
    end if;
    insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
    values (p_tag, p.dup, dupname, p.f_id, p.t_id, tgt,
            case when (res->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, res);
  end loop;

  -- A plain name where the loader had added the id to tell two records apart.
  update entities e set
    name = regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', ''),
    metadata = e.metadata || jsonb_build_object('name_previous', e.name, 'name_corrected_on', current_date)
  where e.id in (select target_id from qpq_fec_id_corrections where tag = p_tag and target_id is not null
                 union select duplicate_id from qpq_fec_id_corrections where tag = p_tag and action like 're-identified%')
    and e.name ~ '\s\(C[0-9]{8}\)$'
    and not exists (select 1 from entities x
                     where lower(x.name) = lower(regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', '')) and x.type = e.type and x.id <> e.id)
    and not exists (select 1 from entities y
                     where y.id <> e.id and y.type = e.type and y.name ~ '\s\(C[0-9]{8}\)$'
                       and lower(regexp_replace(y.name, '\s*\(C[0-9]{8}\)$', '')) = lower(regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', '')));

  -- Industry tags do not carry over to candidate, party, leadership or joint
  -- fundraising committees (migrations 342 and 344).
  update entities e set
    sectors = coalesce((select array_agg(t order by ord) from unnest(e.sectors) with ordinality as u(t, ord)
                        where t <> all(array['pharmaceuticals', 'tech_ai', 'energy_fossil_fuels', 'utilities', 'finance_banking', 'insurance', 'defense', 'corn', 'sugar'])), '{}'::text[]),
    metadata = e.metadata || jsonb_build_object('sectors_previous', to_jsonb(e.sectors), 'sectors_removed_in', p_tag)
  where e.id in (select target_id from qpq_fec_id_corrections where tag = p_tag and target_id is not null)
    and e.sectors && array['pharmaceuticals', 'tech_ai', 'energy_fossil_fuels', 'utilities', 'finance_banking', 'insurance', 'defense', 'corn', 'sugar']
    and (coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P', 'X', 'Y', 'Z')
         or coalesce(e.metadata->>'fec_committee_designation', '') in ('P', 'A', 'D', 'J')
         or e.metadata->>'fec_candidate_id' is not null);

  return jsonb_build_object('tag', p_tag, 'records', n_done);
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_apply_memo_back_references(p_tag text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare n integer;
begin
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'fec_back_reference_transaction_id', s.back_reference,
    'back_reference_source', 'Read from the FEC API by line id (sub_id), migration ' || p_tag)
  from qpq_memo_backref_stage s
  where s.donation_id = d.id
    and coalesce(s.back_reference, '') <> ''
    and coalesce(d.metadata->>'fec_back_reference_transaction_id', '') = '';
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_apply_staged_memo_codes(p_tag text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare n integer;
begin
  update donations d
  set metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object(
    'fec_memo_code', 'X',
    'fec_receipt_type_code', s.receipt_type,
    'fec_line_number', s.line_number,
    'fec_memo_text', s.memo_text,
    'fec_back_reference_transaction_id', s.back_reference,
    'memo_code_source', 'Read from the FEC API by line id (sub_id), migration ' || p_tag))
  from qpq_memo_backref_stage s
  where s.donation_id = d.id
    and s.purpose = 'memo_code'
    and s.found
    and s.memo_code = 'X'
    and not (d.metadata ? 'fec_memo_code');
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_deregulation_bucket(p_metadata jsonb, p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_metadata->>'rule_subtype' = 'initial_de_novo_device_classification'
      then 'technical_or_codifying_amendment'
    when trim(coalesce(p_metadata->>'fr_action_raw', '')) ~* '^(proposed|notice of proposed|supplemental notice of proposed|advance notice of proposed)([[:space:]]|[.;,]|$)'
      and p_metadata->>'rule_action' <> 'withdrawn'
      then case when p_metadata->>'rule_action' = 'amended' then 'unassessed_amendment' end
    when p_metadata->>'rule_action' in ('withdrawn', 'repealed')
      then p_metadata->>'rule_action'
    when p_metadata->>'rule_action' = 'amended' then case
      when coalesce(p_metadata->>'fr_action_raw', '') ~* '(?:^|[[:space:];,:(])(technical amendment(s)?|technical correction(s)?|correction(s)?)(?:[[:space:];,.:)]|$)'
        or coalesce(p_title, '') ~* ';[[:space:]]*(technical amendment(s)?|technical correction(s)?|correction(s)?)[[:space:].]*$'
        then 'technical_or_codifying_amendment'
      when p_metadata->>'rule_effect' = 'rollback' then 'rollback_amendment'
      else 'unassessed_amendment'
    end
  end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_donation_countable(p_metadata jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  select coalesce(p_metadata->>'is_conduit_memo','') <> 'true'
     and coalesce(p_metadata->>'self_transfer','') <> 'true'
     and coalesce(p_metadata->>'unverified_name_match','') <> 'true'
     and coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
     and coalesce(p_metadata->>'quarantined','') <> 'true'
     and nullif(p_metadata->>'superseded_filing','') is null
     and coalesce(p_metadata->>'type','') not in ('enforcement_fine','federal_subsidy','post_office_investment');
$function$;

CREATE OR REPLACE FUNCTION public.qpq_donation_countable(p_metadata jsonb, p_side text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  select coalesce(p_metadata->>'is_conduit_memo','') <> 'true'
     and coalesce(p_metadata->>'self_transfer','') <> 'true'
     and coalesce(p_metadata->>'quarantined','') <> 'true'
     and nullif(p_metadata->>'superseded_filing','') is null
     and coalesce(p_metadata->>'type','') not in ('enforcement_fine','federal_subsidy','post_office_investment')
     and case p_side
           when 'given'    then coalesce(p_metadata->>'unverified_name_match','') <> 'true'
           when 'received' then coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
           else coalesce(p_metadata->>'unverified_name_match','') <> 'true'
                and coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
         end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_flag_conduit_placeholder_memo_lines(p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  n integer := 0;
  v_total numeric := 0;
begin
  with hit as (
    select d.id, d.amount, d.donor_id, d.recipient_id
    from entities e
    join donations d on d.donor_id = e.id
    where e.metadata->>'is_conduit' = 'true'
      and d.metadata->>'fec_memo_code' = 'X'
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and qpq_donation_countable(d.metadata, 'both')
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select id, 'memo_line_naming_a_conduit', amount, donor_id, recipient_id, p_tag from hit
    on conflict (donation_id) do nothing
    returning donation_id, amount
  ), upd as (
    update donations d
    set metadata = d.metadata || jsonb_build_object(
      'is_conduit_memo', 'true',
      'memo_flag_reason', 'FEC memo-coded line (memo code X) for a conduit''s lump payment. The FEC leaves memo lines out of the filer''s totals. The money is carried by the donors'' own lines and the filer''s unitemized total.',
      'memo_flag_migration', p_tag)
    from logged l
    where d.id = l.donation_id
    returning l.amount
  )
  select count(*), coalesce(sum(amount), 0) into n, v_total from upd;
  return jsonb_build_object('rows_flagged', n, 'amount', v_total);
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_is_campaign_committee(p_name text, p_type text, p_sectors text[], p_metadata jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  select p_type in ('pac','organization')
     and (
       (p_metadata->>'fec_candidate_id') is not null
       or coalesce(p_metadata->>'fec_committee_designation','') in ('P','A','D','J')
       or coalesce(p_metadata->>'fec_committee_type','') in ('H','S','P','X','Y','Z')
       or coalesce(p_metadata->>'fec_designation','') ~* '(principal|authorized by|leadership|joint fund)'
       or (
         p_name ~* '(^TEAM [A-Z''.]+( [A-Z''.]+)?( II| III| 20[0-9][0-9])?$|GOVERNORS''? ASSOCIATION|NATIONAL (REPUBLICAN|DEMOCRATIC) (CONGRESSIONAL|SENATORIAL) COMMITTEE|REPUBLICAN FEDERAL COMMITTEE|\mGOPAC\M|SENATE FIGHT FUND|SENATORS CLASSIC|\mVICTORY$)'
       )
       or (
         p_name ~* '\mFOR (CONGRESS|SENATE|PRESIDENT|US SENATE|U\.S\. SENATE|GOVERNOR|STATE SENATE|STATE REPRESENTATIVE|STATE HOUSE|ASSEMBLY|DELEGATE|ATTORNEY GENERAL|TREASURER|MAYOR|LT\.? GOVERNOR|OHIO|TEXAS|VIRGINIA|GEORGIA|LOUISIANA|ARIZONA|PENNSYLVANIA|INDIANA|WISCONSIN|NORTH CAROLINA|TENNESSEE|ILLINOIS|MICHIGAN|OREGON|MINNESOTA|CALIFORNIA|IOWA|KENTUCKY|MISSOURI|NEW MEXICO|ALABAMA|FLORIDA|NEW YORK|NEW JERSEY|COLORADO|NEVADA|MONTANA|KANSAS|NEBRASKA|OKLAHOMA|ARKANSAS|MISSISSIPPI|SOUTH CAROLINA|MARYLAND|DELAWARE|MAINE|VERMONT|UTAH|IDAHO|WYOMING|ALASKA|HAWAII|WASHINGTON|MASSACHUSETTS|CONNECTICUT|RHODE ISLAND|NEW HAMPSHIRE|WEST VIRGINIA|SOUTH DAKOTA|NORTH DAKOTA|PA|NV|AZ|MT|MI|WI|OH|GA|NC|TX|FL|VA|MD|NJ|NY|CA|IL|MN|CO|IA|MO|KY|TN|AL|LA|OK|KS|NE|SC|MS|AR|UT|ID|WY|AK|HI|WA|OR|NM|ND|SD|ME|VT|NH|MA|CT|RI|DE|WV|IN)\M|\m(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\M|VICTORY FUND|FRIENDS OF|FRIENDS FOR|DEMOCRATIC NATIONAL COMMITTEE|REPUBLICAN NATIONAL COMMITTEE|SENATORIAL CAMPAIGN COMMITTEE|CONGRESSIONAL CAMPAIGN COMMITTEE|CAMPAIGN COMMITTEE|LEADERSHIP PAC|LEADERSHIP FUND|MAJORITY (PAC|FUND|BUILDERS|COMMITTEE)|VICTORY COMMITTEE|VICTORY 20[0-9][0-9]|TEXANS FOR|IOWANS FOR|ALASKANS FOR|MONTANANS FOR|NEVADANS FOR|CITIZENS FOR|CITIZENS TO ELECT|COMMITTEE TO (RE-?)?ELECT|(DEMOCRATIC|REPUBLICAN) PARTY|\m(DEMOCRATIC|REPUBLICAN) (STATE |EXECUTIVE |CENTRAL |SENATE |HOUSE |ASSEMBLY )*(COMMITTEE|CAUCUS)\M|HOUSE CONSERVATIVES FUND|CONGRESSIONAL (BLACK|PROGRESSIVE|HISPANIC) CAUCUS|CHC BOLD|BLUE DOG|FEDERAL ELECTIONS? COMMITTEE|\mTRUMP 47\M|JOINT FUNDRAISING|HARRIS (VICTORY|ACTION) FUND|BIDEN (VICTORY|ACTION) FUND'
         and p_name !~* '(KURDISTAN|KURDISH|MOLDOVA|ALBANIA|KOSOVO|ROMANIA|RUSSIA|NIGERIA|KOREA|JAPAN|BELIZE|GUYANA|LITHUANIA|CZECHOSLOVAKIA|MONGOLIA|VIETNAM|ZIMBABWE|MALDIVES|UKRAINE|MACEDONIA|ERITREA|ETHIOPIA|SUDAN|LIBYA|EQUATORIAL|MEXICAN|PARTIDO|ITALIAN|POLISH|COTE|IVOIRE|EGYPT|NATIONAL DEMOCRATIC PARTY|LIBERAL DEMOCRATIC|SOCIAL DEMOCRATIC|CHRISTIAN DEMOCRATIC|CIVIC DEMOCRATIC|PEOPLE''S DEMOCRATIC|PEOPLES DEMOCRATIC|UNITED DEMOCRATIC|REUNIFICATION)'
       )
       or (
         p_metadata->>'sector_source' is null
         and (select count(*) from unnest(coalesce(p_sectors,'{}'::text[])) t
               where t in ('pharmaceuticals','utilities','insurance','corn','tech_ai','finance_banking','sugar','energy_fossil_fuels','defense')) >= 4
       )
     );
$function$;

CREATE OR REPLACE FUNCTION public.qpq_move_committee_rows(p_duplicate uuid, p_target uuid, p_keep_cycles integer[], p_reason text, p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  n_arch int := 0;
  n_copies int := 0;
  n_moved int := 0;
  n_stay int := 0;
  n_self int := 0;
  merged jsonb := null;
begin
  if p_duplicate = p_target then
    raise exception 'qpq_move_committee_rows: duplicate and target are the same record';
  end if;
  if not exists (select 1 from entities where id = p_duplicate) or not exists (select 1 from entities where id = p_target) then
    raise exception 'qpq_move_committee_rows: record not found (% / %)', p_duplicate, p_target;
  end if;

  drop table if exists _qpq_mv;
  create temp table _qpq_mv on commit drop as
  select d.id, d.amount, d.date, d.metadata,
         (d.donor_id = p_duplicate) as as_donor,
         (d.recipient_id = p_duplicate) as as_recipient,
         case when d.donor_id = p_duplicate then p_target else d.donor_id end as new_donor,
         case when d.recipient_id = p_duplicate then p_target else d.recipient_id end as new_recipient
  from donations d
  where p_duplicate in (d.donor_id, d.recipient_id)
    and not coalesce(d.cycle = any(coalesce(p_keep_cycles, '{}'::int[])), false);

  -- The same filed line already on the target.
  with col as (
    select m.id
    from _qpq_mv m
    join donations t
      on t.donor_id = m.new_donor and t.recipient_id = m.new_recipient
     and t.amount = m.amount and t.date = m.date
     and t.metadata->>'fec_transaction_id' = m.metadata->>'fec_transaction_id'
     and t.id <> m.id
    where m.metadata->>'fec_transaction_id' is not null
  ), arch as (
    insert into donations_superseded
    select d.*, now(), p_tag || ': the same FEC transaction is already stored on the record that carries the committee''s current id'
    from donations d where d.id in (select id from col)
    on conflict (id) do nothing
    returning id
  )
  delete from donations d using arch a where d.id = a.id;
  get diagnostics n_arch = row_count;
  delete from _qpq_mv m where not exists (select 1 from donations d where d.id = m.id);

  -- One payment, two filers.
  with moved as (
    select m.id, m.new_donor, m.new_recipient, m.amount, m.date, m.metadata->>'source' as src
    from _qpq_mv m
    where m.date is not null and qpq_donation_countable(m.metadata)
      and m.metadata->>'source' in ('fec_pac_outflows', 'fec_pac_inflows')
  ), pairs as (
    select case when m.src = 'fec_pac_outflows' then m.id else t.id end as payer_id,
           case when m.src = 'fec_pac_outflows' then t.id else m.id end as copy_id,
           abs(t.date - m.date) as gap
    from moved m
    join donations t
      on t.donor_id = m.new_donor and t.recipient_id = m.new_recipient and t.amount = m.amount
     and t.date between m.date - 14 and m.date + 14
     and qpq_donation_countable(t.metadata)
     and t.metadata->>'source' = case when m.src = 'fec_pac_outflows' then 'fec_pac_inflows' else 'fec_pac_outflows' end
    where not exists (select 1 from _qpq_mv x where x.id = t.id)
  ), nearest as (
    select distinct on (payer_id) payer_id, copy_id from pairs order by payer_id, gap, copy_id
  ), pick as (
    select copy_id, min(payer_id::text) as payer_id from nearest group by copy_id
  )
  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records after the FEC id correction (cross-filer rule, payer line kept)',
      'quarantine_migration', p_tag,
      'duplicate_of', pick.payer_id)
  from pick where d.id = pick.copy_id;
  get diagnostics n_copies = row_count;

  select count(*) into n_stay
  from donations d
  where p_duplicate in (d.donor_id, d.recipient_id) and not exists (select 1 from _qpq_mv m where m.id = d.id);
  select count(*) into n_moved from _qpq_mv;

  if n_stay = 0 then
    merged := merge_entity_into(p_duplicate, p_target, p_reason);
  else
    update donations d set donor_id = m.new_donor, recipient_id = m.new_recipient
    from _qpq_mv m where d.id = m.id;
    delete from entity_profile_stats_cache where entity_id in (p_duplicate, p_target);
  end if;

  update donations d set
    metadata = d.metadata
      || case when m.as_donor then jsonb_build_object('donor_repointed_from', p_duplicate, 'donor_repointed_on', current_date, 'donor_repoint_reason', p_reason) else '{}'::jsonb end
      || case when m.as_recipient then jsonb_build_object('recipient_repointed_from', p_duplicate, 'recipient_repointed_on', current_date, 'recipient_repoint_reason', p_reason) else '{}'::jsonb end
  from _qpq_mv m where d.id = m.id;

  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'self_transfer', 'true',
      'self_transfer_note', 'Both sides are the same committee after the FEC id correction (' || p_tag || ')')
  from _qpq_mv m
  where d.id = m.id and d.donor_id = d.recipient_id and coalesce(d.metadata->>'self_transfer', '') <> 'true';
  get diagnostics n_self = row_count;

  drop table if exists _qpq_mv;
  return jsonb_build_object(
    'rows_moved', n_moved, 'rows_left', n_stay, 'same_line_archived', n_arch,
    'copies_quarantined', n_copies, 'self_rows_flagged', n_self,
    'merged', merged is not null);
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_repoint_given_rows(p_from uuid, p_to uuid, p_recipient_fec_ids text[], p_reason text, p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_ids uuid[];
  n_moved int := 0;
  n_copies int := 0;
begin
  if p_from = p_to then
    raise exception 'qpq_repoint_given_rows: both records are the same';
  end if;
  select coalesce(array_agg(d.id), '{}'::uuid[]) into v_ids
  from donations d
  join entities re on re.id = d.recipient_id
  where d.donor_id = p_from
    and (p_recipient_fec_ids is null or re.external_ids->>'fec_committee_id' = any(p_recipient_fec_ids));

  update donations d set
    donor_id = p_to,
    metadata = d.metadata || jsonb_build_object(
      'donor_repointed_from', p_from, 'donor_repointed_on', current_date, 'donor_repoint_reason', p_reason)
  where d.id = any(v_ids);
  get diagnostics n_moved = row_count;

  -- One payment, two filers: the payer's Schedule B line is already stored
  -- on the same two records. The recipient-side copy is set aside.
  with pairs as (
    select m.id as copy_id, t.id as payer_id, abs(t.date - m.date) as gap
    from donations m
    join donations t
      on t.donor_id = p_to and t.recipient_id = m.recipient_id and t.amount = m.amount
     and t.date between m.date - 14 and m.date + 14
     and qpq_donation_countable(t.metadata)
     and t.metadata->>'source' = 'fec_pac_outflows'
    where m.id = any(v_ids)
      and m.metadata->>'source' = 'fec_pac_inflows' and m.date is not null and qpq_donation_countable(m.metadata)
  ), nearest as (
    select distinct on (payer_id) payer_id, copy_id from pairs order by payer_id, gap, copy_id
  ), pick as (
    select copy_id, min(payer_id::text) as payer_id from nearest group by copy_id
  )
  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records after the FEC id correction (cross-filer rule, payer line kept)',
      'quarantine_migration', p_tag,
      'duplicate_of', pick.payer_id)
  from pick where d.id = pick.copy_id;
  get diagnostics n_copies = row_count;

  return jsonb_build_object('rows_moved', n_moved, 'copies_quarantined', n_copies, 'merged', false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_set_aside_early_load_repeats(p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  n_rows integer := 0;
begin
  perform set_config('enable_nestloop', 'off', true);

  with early as materialized (
    select d.id, d.donor_id, d.recipient_id, d.amount,
           d.metadata->>'fec_committee_id' as filer,
           d.metadata->>'fec_transaction_id' as txn
    from donations d
    where (d.metadata->>'source' = 'fec_legacy_docquery'
           or (d.metadata->>'source' is null and d.metadata ? 'fec_transaction_id'))
      and d.metadata ? 'fec_committee_id'
      and d.metadata ? 'fec_transaction_id'
      and d.metadata->>'fec_sub_id' is null
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), pairs as (
    select distinct on (e.id) e.id as copy_id, i.id as kept_id, e.amount, e.donor_id, e.recipient_id
    from early e
    join donations i on i.donor_id = e.donor_id
                    and i.amount = e.amount
                    and (i.metadata->>'fec_transaction_id') = e.txn
    join entities r on r.id = i.recipient_id
    where i.id <> e.id
      and i.metadata->>'source' = 'fec_pac_inflows'
      and i.metadata->>'fec_sub_id' is not null
      and qpq_donation_countable(i.metadata, 'both')
      and r.external_ids->>'fec_committee_id' = e.filer
    order by e.id, i.id
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select copy_id, 'early_load_copy_of_a_filed_line', kept_id, amount, donor_id, recipient_id, p_tag from pairs
    on conflict (donation_id) do nothing
    returning donation_id, duplicate_of
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Early-load copy of a filed line that is also stored with its FEC line id: same giver, same filing committee, same FEC transaction id, same amount. The row with the FEC line id is kept.',
    'duplicate_of', l.duplicate_of,
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_rows = row_count;

  return jsonb_build_object('early_load_copies_quarantined', n_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_set_aside_member_rows_repeating_committee(p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  n_flagged integer := 0;
begin
  create temp table t359_ps on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, pc.committee_id,
         nullif(d.metadata->>'fec_transaction_id', '') as txn
  from (
    select r.target_entity_id as person_id, r.source_entity_id as committee_id
    from relationships r
    where r.relationship_type = 'affiliated_with'
      and r.metadata->>'link_kind' = 'principal_campaign_committee'
  ) pc
  join donations d on d.recipient_id = pc.person_id
  where coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and d.date is not null
    and qpq_donation_countable(d.metadata, 'received')
    and (d.metadata->>'source' = 'fec_legacy_docquery'
         or (d.metadata->>'source' is null and d.metadata->>'fec_transaction_id' is not null));

  create temp table t359_out (donation_id uuid primary key, kind text, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid) on commit drop;

  -- The same filed line on the principal committee: same transaction id,
  -- amount and date, whichever donor record it sits under.
  insert into t359_out
  select distinct on (ps.id) ps.id, 'member_row_same_line', c.id, ps.amount, ps.donor_id, ps.recipient_id
  from t359_ps ps
  join donations c
    on c.recipient_id = ps.committee_id and c.amount = ps.amount and c.date = ps.date
   and c.metadata->>'fec_transaction_id' = ps.txn
   and qpq_donation_countable(c.metadata, 'received')
  where ps.txn is not null
  order by ps.id, c.id
  on conflict do nothing;

  -- The same donor record, amount and day on the principal committee, one
  -- member row for one committee row that the step above did not use.
  insert into t359_out
  select p.id, 'member_row_same_gift', c.id, p.amount, p.donor_id, p.recipient_id
  from (
    select ps.*, row_number() over (partition by ps.committee_id, ps.donor_id, ps.amount, ps.date order by ps.id) as k
    from t359_ps ps
    where not exists (select 1 from t359_out o where o.donation_id = ps.id)
  ) p
  join (
    select c.id, c.recipient_id, c.donor_id, c.amount, c.date,
           row_number() over (partition by c.recipient_id, c.donor_id, c.amount, c.date order by c.id) as k
    from donations c
    join (select distinct committee_id, donor_id, amount, date from t359_ps) key
      on key.committee_id = c.recipient_id and key.donor_id = c.donor_id and key.amount = c.amount and key.date = c.date
    where coalesce(c.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(c.metadata, 'received')
      and not exists (select 1 from t359_out o where o.duplicate_of = c.id)
  ) c on c.recipient_id = p.committee_id and c.donor_id = p.donor_id and c.amount = p.amount and c.date = p.date and c.k = p.k
  on conflict do nothing;

  insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
  select donation_id, kind, duplicate_of, amount, donor_id, recipient_id, p_tag from t359_out
  on conflict (donation_id) do nothing;

  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', case o.kind
      when 'member_row_same_line' then 'The same filed line is stored on the member''s principal campaign committee (same FEC transaction id, amount and date). The committee''s row is kept.'
      else 'The same gift is stored on the member''s principal campaign committee (same donor, amount and day). The committee''s row is kept.' end,
    'duplicate_of', o.duplicate_of,
    'quarantine_migration', p_tag)
  from t359_out o
  where d.id = o.donation_id;
  get diagnostics n_flagged = row_count;

  return jsonb_build_object(
    'rows_flagged', n_flagged,
    'by_kind', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
                from (select kind, count(*) as n, sum(amount) as total from t359_out group by kind) t));
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_set_aside_repeated_rows(p_tag text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  n_memo integer := 0;
  n_copy integer := 0;
  n_ind integer := 0;
begin
  -- A. Memo-coded lines naming a registered committee as the contributor.
  with hit as (
    select d.id, d.amount, d.donor_id, d.recipient_id
    from donations d
    join entities e on e.id = d.donor_id
    where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
      and d.metadata->>'fec_memo_code' = 'X'
      and e.external_ids ? 'fec_committee_id'
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and qpq_donation_countable(d.metadata, 'both')
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select id, 'memo_line_naming_a_committee', amount, donor_id, recipient_id, p_tag from hit
    on conflict (donation_id) do nothing
    returning donation_id
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'is_conduit_memo', 'true',
    'memo_flag_reason', 'FEC memo-coded line (memo code X) naming a registered committee as contributor. The FEC leaves memo lines out of the filer''s totals. The money is carried by the non-memo transfer or by the donors'' own lines.',
    'memo_flag_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_memo = row_count;

  -- B. Copies of a payment the payer's own Schedule B line already carries.
  with payer as (
    select d.id, d.donor_id, d.amount, d.date,
           coalesce(nullif(d.metadata->>'fec_recipient_committee_id', ''), r.external_ids->>'fec_committee_id') as rfec
    from donations d
    join entities r on r.id = d.recipient_id
    where d.metadata->>'source' = 'fec_pac_outflows'
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), payer_k as (
    select p.*, row_number() over (partition by p.donor_id, p.rfec, p.amount order by p.date, p.id) as k
    from payer p
    where p.rfec is not null and p.date is not null
  ), copy as (
    select d.id, d.donor_id, d.recipient_id, d.amount, d.date,
           coalesce(r.external_ids->>'fec_committee_id', nullif(d.metadata->>'fec_committee_id', '')) as rfec
    from donations d
    join entities r on r.id = d.recipient_id
    where d.donor_id in (select distinct donor_id from payer)
      and (d.metadata->>'source' in ('fec_pac_inflows', 'fec_legacy_docquery')
           or (d.metadata->>'source' is null and d.metadata ? 'fec_transaction_id'))
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'both')
  ), copy_k as (
    select c.*, row_number() over (partition by c.donor_id, c.rfec, c.amount order by c.date, c.id) as k
    from copy c
    where c.rfec is not null and c.date is not null
  ), pairs as (
    select c.id as copy_id, p.id as payer_id, c.amount, c.donor_id, c.recipient_id
    from copy_k c
    join payer_k p on p.donor_id = c.donor_id and p.rfec = c.rfec and p.amount = c.amount and p.k = c.k
    where abs(c.date - p.date) <= 14
  ), logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select copy_id, 'copy_of_a_payer_line', payer_id, amount, donor_id, recipient_id, p_tag from pairs
    on conflict (donation_id) do nothing
    returning donation_id, duplicate_of
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Copy of a payment the payer''s own Schedule B line carries: same payer, same recipient committee, same amount, dates within 14 days. The payer''s line is kept.',
    'duplicate_of', l.duplicate_of,
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_copy = row_count;

  -- C. The individual's gift credited to a committee.
  with logged as (
    insert into qpq_repeated_rows_log (donation_id, kind, amount, donor_id, recipient_id, tag)
    select d.id, 'individual_line_on_a_committee_record', d.amount, d.donor_id, d.recipient_id, p_tag
    from donations d
    where d.id = 'fe6c9a77-e040-4069-87ef-774705fbc0b5'
      and d.metadata->>'fec_entity_type' = 'IND'
      and qpq_donation_countable(d.metadata, 'both')
    on conflict (donation_id) do nothing
    returning donation_id
  )
  update donations d
  set metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Filed by Harris Victory Fund as a gift from an individual, Kenneth Saffir (FEC line 4051020251192181564). An early load put it on the record of the New Democrat Coalition Action Fund, which did not give it.',
    'quarantine_migration', p_tag)
  from logged l
  where d.id = l.donation_id;
  get diagnostics n_ind = row_count;

  return jsonb_build_object(
    'memo_lines_flagged', n_memo,
    'copies_quarantined', n_copy,
    'individual_lines_quarantined', n_ind,
    'totals', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
               from (select kind, count(*) as n, sum(amount) as total from qpq_repeated_rows_log where tag = p_tag group by kind) t));
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_sort_memo_lines(p_tag text, p_apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  n_flagged integer := 0;
  v_now timestamptz := clock_timestamp();
  jfc_re constant text := '^\d{2}[JF]$';
  jfc_label_re constant text := 'FILER''?S\s*%\s*OF\s+CONTRIBUTION\s+GIVEN\s+TO\s+JOIN|MEMO RECEIPT FROM .* JF ';
begin
  perform set_config('enable_nestloop', 'off', true);

  -- Every memo-coded line still counted, with the text the loader rules read.
  create temp table t355_m on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.cycle,
         coalesce(d.metadata->>'fec_entity_type', '') as ent,
         coalesce(d.metadata->>'fec_receipt_type', '') || ' ' || coalesce(d.metadata->>'fec_memo_text', '') as txt,
         coalesce(d.metadata->>'fec_receipt_type_code', d.metadata->>'fec_transaction_type', d.metadata->>'fec_receipt_type', '') as code,
         coalesce(d.metadata->>'fec_occupation', '') as occupation,
         d.metadata->>'fec_transaction_id' as txn,
         -- The day the page was filed: the first eight digits of the image number.
         left(d.metadata->>'fec_image_number', 8) as img8,
         -- The id of the line this memo hangs from: its back reference, or its
         -- own id without a numeric suffix (SA11AI.4405.0 hangs from SA11AI.4405).
         coalesce(nullif(d.metadata->>'fec_back_reference_transaction_id', ''),
                  case when d.metadata->>'fec_transaction_id' ~ '\.[0-9]+$'
                       then regexp_replace(d.metadata->>'fec_transaction_id', '\.[0-9]+$', '') end) as ptxn,
         nullif(d.metadata->>'fec_back_reference_transaction_id', '') as backref
  from donations d
  where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
    and d.metadata->>'fec_memo_code' = 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both');

  -- Non-memo counted lines on the same recipients: the possible parents.
  create temp table t355_p on commit drop as
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.cycle,
         coalesce(d.metadata->>'fec_receipt_type', '') || ' ' || coalesce(d.metadata->>'fec_memo_text', '') as txt,
         d.metadata->>'fec_transaction_id' as txn,
         left(d.metadata->>'fec_image_number', 8) as img8,
         coalesce(d.metadata->>'fec_entity_type', '') as ent
  from donations d
  where d.recipient_id in (select distinct recipient_id from t355_m)
    and coalesce(d.metadata->>'fec_memo_code', '') <> 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both');

  create temp table t355_out (donation_id uuid primary key, kind text, duplicate_of uuid, amount numeric, donor_id uuid, recipient_id uuid) on commit drop;

  -- 1. Restatements.
  insert into t355_out
  select id, 'restatement', null, amount, donor_id, recipient_id from t355_m
  where txt ~* '\mPREVIOUSLY (DISCLOSED|REPORTED)\M|\mDISCLOSED\w*\s+ON\s+LINE\M|\mALREADY (REPORTED|DISCLOSED)\M|\mREDESIGNAT(ION|ED)\M|\mREATTRIBUT(ION|ED)\M'
  on conflict do nothing;

  -- 2. Conduit earmark notes.
  insert into t355_out
  select id, 'conduit_note', null, amount, donor_id, recipient_id from t355_m
  where txt ~* '\mEARMARKED\s+THROUGH\s+THIS\s+ORGANIZATION\M' or occupation ~* '^\s*CONDUIT\s+TOTAL\M'
  on conflict do nothing;

  -- 3. Joint fundraising memos that repeat stored money (256 rules A and B).
  create temp table t355_j on commit drop as
  select id from entities where metadata->>'fec_committee_designation' = 'J';

  -- A: the back reference names a stored line, in the same cycle and filed
  -- the same day (transaction ids can repeat from one report to the next),
  -- that is a transfer from a joint fundraising committee (whatever the memo's receipt
  -- type: a memo line under such a transfer is that transfer's attribution),
  -- or, for a memo with a joint fundraising receipt type, a line from any
  -- registered committee.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join t355_p p on p.recipient_id = m.recipient_id and p.txn = m.backref and p.cycle is not distinct from m.cycle
                and p.img8 is not distinct from m.img8
  join entities pe on pe.id = p.donor_id
  left join t355_j j on j.id = p.donor_id
  where m.backref is not null
    and (j.id is not null
         or ((m.code ~* jfc_re or m.txt ~* jfc_label_re) and coalesce(pe.external_ids->>'fec_committee_id', '') <> ''))
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
  order by m.id, p.id
  on conflict do nothing;

  -- B: only for a joint fundraising memo with NO back reference on the
  -- filing (so its transfer cannot be named): the donor has a stored gift to
  -- a joint fundraising committee, and that committee's transfer to this
  -- recipient is stored, in the same cycle. A memo that has a back reference
  -- is judged by rule A alone; when its transfer is not stored, the memo is
  -- the only record of the money here and it stays.
  insert into t355_out
  select distinct on (m.id) m.id, 'jfc_memo_repeat', tr.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join donations g on g.donor_id = m.donor_id and g.cycle = m.cycle
  join t355_j j on j.id = g.recipient_id
  join t355_p tr on tr.donor_id = g.recipient_id and tr.recipient_id = m.recipient_id and tr.cycle = m.cycle
  where (m.code ~* jfc_re or m.txt ~* jfc_label_re)
    and m.backref is null
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
    and coalesce(g.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(g.metadata, 'both')
  order by m.id, tr.id
  on conflict do nothing;

  -- 4. An attribution memo beside the same donor's own non-memo line for the
  -- same amount on the same day (a trust's line and its attribution to the
  -- same person).
  insert into t355_out
  select distinct on (m.id) m.id, 'same_donor_repeat', p.id, m.amount, m.donor_id, m.recipient_id
  from t355_m m
  join t355_p p on p.recipient_id = m.recipient_id and p.donor_id = m.donor_id and p.date = m.date and p.amount = m.amount
  where m.txt ~* 'ATTRIBUTION'
    and not exists (select 1 from t355_out o where o.donation_id = m.id)
  order by m.id, p.id
  on conflict do nothing;

  -- 5. A firm's own line counted beside its partners' attribution lines.
  -- Only where the filing ties them: memo lines on the same recipient and
  -- day, filed the same day, point at the firm's line and add up to it.
  -- Neither the firm nor a partner is a registered committee (a committee's
  -- line with memo lines under it is a transfer, and rule 3 deals with
  -- those; a memo line that names a committee is a conduit's or a transfer's
  -- and migration 353 deals with those).
  insert into t355_out
  select p.id, 'attribution_parent', null, p.amount, p.donor_id, p.recipient_id
  from t355_p p
  join t355_m c on c.recipient_id = p.recipient_id and c.ptxn = p.txn and c.date = p.date
               and c.img8 is not distinct from p.img8
  join entities pe on pe.id = p.donor_id
  join entities ce on ce.id = c.donor_id
  where p.txn is not null and length(p.txn) >= 4
    and p.ent not in ('PAC', 'COM', 'CCM', 'PTY')
    and coalesce(pe.external_ids->>'fec_committee_id', '') = ''
    and coalesce(ce.external_ids->>'fec_committee_id', '') = ''
    and not (c.code ~* jfc_re or c.txt ~* jfc_label_re)
    and not exists (select 1 from t355_out o where o.donation_id = c.id)
    and not exists (select 1 from t355_out o where o.donation_id = p.id)
  group by p.id, p.amount, p.donor_id, p.recipient_id
  having sum(c.amount) between p.amount * 0.999 and p.amount * 1.001
  on conflict do nothing;

  insert into qpq_memo_sort_candidates (run_at, tag, applied, donation_id, kind, duplicate_of, amount, donor_id, recipient_id)
  select v_now, p_tag, p_apply, donation_id, kind, duplicate_of, amount, donor_id, recipient_id from t355_out;

  if p_apply then
    insert into qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
    select donation_id, kind, duplicate_of, amount, donor_id, recipient_id, p_tag from t355_out
    on conflict (donation_id) do nothing;

    update donations d
    set metadata = d.metadata || case o.kind
      when 'conduit_note' then jsonb_build_object(
        'is_conduit_memo', 'true',
        'memo_flag_reason', 'A conduit''s earmark note beside a gift it passed on. Not a second gift.',
        'memo_flag_migration', p_tag)
      when 'attribution_parent' then jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'The firm''s own line. The filing attributes it to partners on memo lines that point back at this line; those lines are stored and counted, so the firm''s line would count the same money again (loader rule partnership_parent).',
        'quarantine_migration', p_tag)
      when 'restatement' then jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Memo line restating a contribution itemized elsewhere in the filing: a redesignation, a reattribution, or money previously disclosed (loader rule restatement). The FEC leaves it out of the totals.',
        'quarantine_migration', p_tag)
      when 'jfc_memo_repeat' then jsonb_strip_nulls(jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Joint fundraising memo line. The transfer it describes is stored, so the memo counts the same money again (the rule of migration 256).',
        'duplicate_of', o.duplicate_of,
        'quarantine_migration', p_tag))
      else jsonb_strip_nulls(jsonb_build_object(
        'quarantined', true,
        'quarantine_reason', 'Attribution memo repeating the same donor''s own non-memo line to the same recipient for the same amount on the same day.',
        'duplicate_of', o.duplicate_of,
        'quarantine_migration', p_tag))
      end
    from t355_out o
    where d.id = o.donation_id;
    get diagnostics n_flagged = row_count;
  end if;

  return jsonb_build_object(
    'applied', p_apply,
    'rows_flagged', n_flagged,
    'by_kind', (select jsonb_object_agg(kind, jsonb_build_object('rows', n, 'amount', total))
                from (select kind, count(*) as n, sum(amount) as total from t355_out group by kind) t));
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_stage_committee_lines_without_memo_code()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare n integer;
begin
  insert into qpq_memo_backref_stage (donation_id, sub_id, committee_id, cycle, txn, purpose)
  select d.id, d.metadata->>'fec_sub_id',
         coalesce(nullif(d.metadata->>'fec_committee_id', ''), re.external_ids->>'fec_committee_id'),
         d.cycle::text, d.metadata->>'fec_transaction_id', 'memo_code'
  from donations d
  join entities re on re.id = d.recipient_id
  where d.metadata->>'source' = 'fec_pac_inflows'
    and not (d.metadata ? 'fec_memo_code')
    and d.metadata->>'fec_entity_type' in ('PAC', 'COM', 'PTY', 'CCM')
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both')
    and coalesce(d.metadata->>'fec_sub_id', '') <> ''
    and coalesce(d.metadata->>'fec_image_number', '') <> ''
  on conflict (donation_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.qpq_stage_memo_lines_without_back_reference()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare n integer;
begin
  insert into qpq_memo_backref_stage (donation_id, sub_id, committee_id, cycle, txn)
  select d.id, d.metadata->>'fec_sub_id',
         coalesce(nullif(d.metadata->>'fec_committee_id', ''), re.external_ids->>'fec_committee_id'),
         d.cycle::text, d.metadata->>'fec_transaction_id'
  from donations d
  join entities re on re.id = d.recipient_id
  where d.metadata->>'source' in ('fec_pac_inflows', 'fec_individual_donors')
    and d.metadata->>'fec_memo_code' = 'X'
    and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    and qpq_donation_countable(d.metadata, 'both')
    and coalesce(d.metadata->>'fec_back_reference_transaction_id', '') = ''
    and coalesce(d.metadata->>'fec_sub_id', '') <> ''
  on conflict (donation_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_all_stats_caches()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
begin
  perform refresh_homepage_stats_cache();
  perform refresh_entity_profile_stats_cache();
  perform refresh_policy_event_spending_cache();
  perform refresh_page_payload_caches();
  perform refresh_data_center_study_cache();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_committee_exclusions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  n integer;
begin
  delete from qpq_committee_exclusions where reason = 'pac_funded_committee';
  insert into qpq_committee_exclusions (entity_id, reason, pac_share, pac_donors, computed_at)
  select p.id, 'pac_funded_committee',
         round(sum(d.amount) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) / nullif(sum(d.amount),0), 3),
         count(distinct d.donor_id) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)),
         now()
  from entities p
  join donations d on d.recipient_id = p.id
  join entities don on don.id = d.donor_id
  where p.type = 'pac' and array_length(p.sectors,1) > 0
    and p.metadata->>'sector_source' is null
    and p.name !~* '\m(ASSOCIATION|ASSOC|INSTITUTE|COUNCIL|FEDERATION|UNION|MANUFACTURERS|AT&T|V-CAP|TEAMSTERS|BROTHERHOOD|WORKERS|TRUCKING)\M'
    and qpq_donation_countable(d.metadata)
    and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
  group by p.id
  having sum(d.amount) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) >= 0.4 * sum(d.amount)
     and count(distinct d.donor_id) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) >= 3
     and not exists (select 1 from donations ie where ie.donor_id = p.id and ie.type = 'independent_expenditure')
  on conflict (entity_id) do update set reason = excluded.reason, pac_share = excluded.pac_share,
    pac_donors = excluded.pac_donors, computed_at = excluded.computed_at;
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_data_center_study_cache()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
begin
  insert into data_center_study_cache (id, payload, refreshed_at)
  values (1, get_data_center_study_compute(), now())
  on conflict (id) do update set payload = excluded.payload, refreshed_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
  SELECT refresh_entity_profile_stats_cache_range(
    '00000000-0000-0000-0000-000000000000'::uuid,
    'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
$function$;

CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache_range(p_lo uuid, p_hi uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  v_rows integer;
begin
  with donor_side as (
    select donor_id as id,
      sum(amount) as total_given,
      sum(amount) filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as given_direct,
      count(*)    filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as given_direct_count,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S') as given_ie_support,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O') as given_ie_oppose,
      sum(amount) filter (where type = 'independent_expenditure'
        and metadata->>'support_oppose' is distinct from 'S'
        and metadata->>'support_oppose' is distinct from 'O') as given_ie_unknown,
      sum(amount) filter (where type = 'electioneering_communication') as given_ec,
      sum(amount) filter (where type = 'independent_expenditure') as dm_ie
    from donations
    where donor_id >= p_lo and donor_id <= p_hi
      and qpq_donation_countable(metadata, 'given')
    group by donor_id
  ),
  recipient_side as (
    select recipient_id as id,
      sum(amount) filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as received_direct,
      count(*)    filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as received_direct_count,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S') as ie_support,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O') as ie_oppose,
      sum(amount) filter (where type = 'independent_expenditure'
        and metadata->>'support_oppose' is distinct from 'S'
        and metadata->>'support_oppose' is distinct from 'O') as ie_unknown,
      sum(amount) filter (where type = 'electioneering_communication') as received_ec
    from donations
    where recipient_id >= p_lo and recipient_id <= p_hi
      and qpq_donation_countable(metadata, 'received')
    group by recipient_id
  ),
  cycle_side as (
    select id, jsonb_agg(distinct c order by c desc) as cycles from (
      select donor_id as id, cycle as c from donations
       where donor_id >= p_lo and donor_id <= p_hi and cycle is not null
         and qpq_donation_countable(metadata, 'given')
      union
      select recipient_id, cycle from donations
       where recipient_id >= p_lo and recipient_id <= p_hi and cycle is not null
         and qpq_donation_countable(metadata, 'received')
    ) x group by id
  )
  insert into entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  select
    coalesce(d.id, r.id),
    'all',
    jsonb_build_object(
      'stats_version',             338,
      'total_given',               coalesce(d.total_given, 0),
      'total_received_direct',     coalesce(r.received_direct, 0),
      'total_received_ie_support', coalesce(r.ie_support, 0),
      'total_received_ie_oppose',  coalesce(r.ie_oppose, 0),
      'total_received_ie_unknown', coalesce(r.ie_unknown, 0),
      'total_dm_ie_spent',         coalesce(d.dm_ie, 0),
      'total_dm_ec_spent',         coalesce(d.given_ec, 0),
      'available_cycles',          coalesce(c.cycles, '[]'::jsonb),
      'given_direct',              coalesce(d.given_direct, 0),
      'given_direct_count',        coalesce(d.given_direct_count, 0),
      'given_ie_support',          coalesce(d.given_ie_support, 0),
      'given_ie_oppose',           coalesce(d.given_ie_oppose, 0),
      'given_ie_unknown',          coalesce(d.given_ie_unknown, 0),
      'given_ec',                  coalesce(d.given_ec, 0),
      'received_direct',           coalesce(r.received_direct, 0),
      'received_direct_count',     coalesce(r.received_direct_count, 0),
      'received_ie_support',       coalesce(r.ie_support, 0),
      'received_ie_oppose',        coalesce(r.ie_oppose, 0),
      'received_ie_unknown',       coalesce(r.ie_unknown, 0),
      'received_ec',               coalesce(r.received_ec, 0),
      'inflows_ingested',          coalesce(r.received_direct_count, 0) > 0
    ),
    now()
  from donor_side d
  full outer join recipient_side r on r.id = d.id
  left join cycle_side c on c.id = coalesce(d.id, r.id)
  where coalesce(d.id, r.id) is not null
  on conflict (entity_id, cycle_key)
  do update set stats = excluded.stats, updated_at = excluded.updated_at;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_homepage_stats_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  perform tag_superseded_lda_filings();

  -- Aggregate per donor first, then key the (far fewer) aggregates: keying
  -- every donation row timed out.
  with donor_sums as (
    select d.donor_id, sum(d.amount) as total
    from donations d
    where d.source_url ilike '%fec.gov%'
      and coalesce(d.type, '') not in ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
    group by d.donor_id
  ),
  person_totals as (
    select donor_concentration_key(e.name) as pkey, sum(ds.total) as total
    from donor_sums ds join entities e on e.id = ds.donor_id
    where e.type = 'person' and coalesce(e.metadata->>'quarantined', '') <> 'true'
    group by 1
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at)
  values (1,
    coalesce((select sum(amount) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true' and coalesce(metadata->>'self_transfer', '') <> 'true'
                and coalesce(metadata->>'unverified_name_match', '') <> 'true' and coalesce(metadata->>'quarantined', '') <> 'true'
                and metadata->>'superseded_filing' is null), 0),
    coalesce((select count(*) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true' and coalesce(metadata->>'self_transfer', '') <> 'true'
                and coalesce(metadata->>'unverified_name_match', '') <> 'true' and coalesce(metadata->>'quarantined', '') <> 'true'
                and metadata->>'superseded_filing' is null), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null), 0),
    coalesce((select count(*) from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null), 0),
    now())
  on conflict (id) do update set
    total_tracked_dollars = excluded.total_tracked_dollars,
    total_donations = excluded.total_donations,
    total_relationships = excluded.total_relationships,
    total_entities = excluded.total_entities,
    total_contracts = excluded.total_contracts,
    total_votes = excluded.total_votes,
    total_outcomes = excluded.total_outcomes,
    total_fara = excluded.total_fara,
    person_donor_count = excluded.person_donor_count,
    person_donor_total = excluded.person_donor_total,
    top25_person_total = excluded.top25_person_total,
    lobbying_tracked_total = excluded.lobbying_tracked_total,
    lobbying_filing_count = excluded.lobbying_filing_count,
    updated_at = now();

  perform refresh_sector_stats_cache();
  perform refresh_sector_page_cache();
  perform refresh_leaderboard_cache();
  perform refresh_leaderboard_panel_cache();
  perform refresh_trump_inc_cache();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_leaderboard_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  delete from leaderboard_cache;

  with donor_totals as (
    select d.donor_id as entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_s,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_o
    from donations d
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by d.donor_id
    order by coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) desc
    limit 150
  ),
  committee_share as (
    select t.entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                            and re.type in ('pac', 'organization', 'party')), 0) as to_committees
    from donor_totals t
    join donations d on d.donor_id = t.entity_id
    join entities re on re.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by t.entity_id
  ),
  classified as (
    select t.entity_id, e.name, e.type, t.giving, t.ie_s, t.ie_o,
           (is_joint_fundraising_name(e.name)
            and coalesce(cs.to_committees, 0) >= 0.9 * (t.giving + t.ie_s + t.ie_o)) as is_jfc
    from donor_totals t
    join entities e on e.id = t.entity_id
    left join committee_share cs on cs.entity_id = t.entity_id
    where coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  )
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select case when is_jfc then 'donors_jfc' else 'donors' end,
         entity_id, name, type, giving, ie_s, ie_o,
         row_number() over (partition by is_jfc order by giving desc), now()
  from classified;

  delete from leaderboard_cache where category in ('donors', 'donors_jfc') and "rank" > 50;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total, t.ie_s, t.ie_o,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id,
               coalesce(sum(amount) filter (where type not in ('independent_expenditure', 'electioneering_communication')), 0) as total,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S'), 0) as ie_s,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O'), 0) as ie_o
        from donations
        where qpq_donation_countable(metadata, 'received')
        group by recipient_id order by total desc limit 80) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true';

  delete from leaderboard_cache where category = 'recipients' and "rank" > 50;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_leaderboard_panel_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'pac_spenders',
         coalesce(jsonb_agg(to_jsonb(t) order by greatest(t.direct_to_candidates, t.ie_support + t.ie_oppose + t.ie_unspecified) desc), '[]'::jsonb),
         now()
  from get_top_pac_spenders(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected', coalesce(jsonb_agg(to_jsonb(t) order by t.degree desc),'[]'::jsonb), now()
  from get_top_connected(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.connection_count desc),'[]'::jsonb), now()
  from get_top_connected_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'voted_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.vote_count desc),'[]'::jsonb), now()
  from get_top_voted_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'fara_by_country', coalesce(jsonb_agg(to_jsonb(t) order by t.registration_count desc),'[]'::jsonb), now()
  from get_fara_by_country(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_lobbyview_bill_activity()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
 SET enable_indexscan TO 'off'
 SET enable_bitmapscan TO 'off'
AS $function$
declare
  n integer;
begin
  -- lobbyview_bills carries no names; client and registrant come from the
  -- report each bill row belongs to (report_uuid is unique there). Clients
  -- and registrants are counted by LobbyView's ids, falling back to name.
  create temp table lv_groups on commit drop as
  select b.congress_number, b.bill_number,
         coalesce(r.client_id::text, r.client_name) client_key, max(r.client_name) client_name,
         coalesce(r.registrant_id::text, r.registrant_name) registrant_key,
         count(distinct b.report_uuid) reports
  from lobbyview_bills b
  join lobbyview_reports r on r.report_uuid = b.report_uuid
  where b.bill_number is not null and b.congress_number is not null
  group by 1, 2, 3, 5;

  delete from lobbyview_bill_activity;
  with b as (
    select congress_number, bill_number, count(distinct client_key) cc, count(distinct registrant_key) rc, sum(reports) rep
    from lv_groups group by 1, 2
  ),
  c as (
    select congress_number, bill_number, max(client_name) client_name,
           row_number() over (partition by congress_number, bill_number order by sum(reports) desc, max(client_name)) rn
    from lv_groups where client_key is not null group by congress_number, bill_number, client_key
  ),
  tc as (
    select congress_number, bill_number, array_agg(client_name order by rn) top
    from c where rn <= 5 group by 1, 2
  )
  insert into lobbyview_bill_activity (bill_number, congress_number, client_count, registrant_count, report_count, top_clients)
  select b.bill_number, b.congress_number, b.cc, b.rc, b.rep, coalesce(tc.top, '{}')
  from b left join tc using (congress_number, bill_number);
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_page_payload_caches()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
begin
  insert into page_payload_cache (key, payload, updated_at)
  values ('think_tank_data', get_think_tank_data_compute(), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();

  insert into page_payload_cache (key, payload, updated_at)
  values ('revolving_door', get_revolving_door_compute(500), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();

  insert into page_payload_cache (key, payload, updated_at)
  values ('revolving_door_stats', get_revolving_door_stats_compute(), now())
  on conflict (key) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_policy_event_spending_cache()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
declare
  r record;
  n integer := 0;
  v_donations_through date;
  v_lobbying_through integer;
begin
  select max(date) into v_donations_through from donations;
  select max(filing_year) into v_lobbying_through from lobbying_filings;

  for r in select slug from policy_events order by event_date desc nulls last loop
    update policy_events
       set spending_cache = get_policy_event_spending_compute(r.slug)
         || jsonb_build_object(
              'computed_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
              'donations_through', v_donations_through,
              'lobbying_through', v_lobbying_through)
     where slug = r.slug;
    n := n + 1;
  end loop;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_sector_page_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  -- Rule (e) flags first, so the cache below uses the current set.
  perform refresh_committee_exclusions();

  with
  degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  sector_entities as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type, e.description,
           (e.metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
            or e.id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities e where e.sectors is not null and array_length(e.sectors,1) > 0
  ),
  -- Countable direct contributions into each sector-tagged recipient, split
  -- by whether the donor is tagged with the same sector.
  sector_receipts as (
    select se.sector, se.id as recipient_id,
           sum(d.amount) filter (where not (se.sector = any(coalesce(don.sectors, '{}'::text[])))) as total_external,
           sum(d.amount) filter (where se.sector = any(coalesce(don.sectors, '{}'::text[]))) as total_intra
    from donations d
    join sector_entities se on se.id = d.recipient_id
    left join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
    group by se.sector, se.id
  ),
  -- IEs spent BY sector-tagged donors, reported separately (never receipts).
  sector_ies as (
    select se.sector,
           sum(d.amount) filter (where coalesce(d.metadata->>'support_oppose','S') <> 'O') as ie_support,
           sum(d.amount) filter (where d.metadata->>'support_oppose' = 'O') as ie_oppose
    from donations d
    join sector_entities se on se.id = d.donor_id
    where qpq_donation_countable(d.metadata) and d.type = 'independent_expenditure'
      and not se.is_candidate_committee and not se.is_campaign_committee
    group by se.sector
  ),
  ranked as (
    select se.sector, se.id, se.name, se.type, se.description,
           coalesce(dg.deg,0) as degree,
           coalesce(sr.total_external,0) as total_donations,
           row_number() over (partition by se.sector order by coalesce(dg.deg,0) desc, se.id) as rn
    from sector_entities se
    left join degrees dg on dg.id = se.id
    left join sector_receipts sr on sr.sector = se.sector and sr.recipient_id = se.id
    where se.type not in ('government_body','legislative_body','country')
      and not se.is_candidate_committee
      and not se.is_campaign_committee
  ),
  top_ents as (
    select sector, jsonb_agg(jsonb_build_object(
      'entity_id', id, 'entity_name', name, 'entity_type', type,
      'entity_description', description, 'degree', degree,
      'total_donations', total_donations, 'metric', 'tracked_receipts'
    ) order by rn) as top_entities
    from ranked where rn <= 5 group by sector
  ),
  type_hist as (
    select sector, jsonb_object_agg(type, c) as type_counts
    from (select unnest(e.sectors) as sector, e.type, count(*) as c from entities e
          where e.sectors is not null and array_length(e.sectors,1) > 0 group by 1,2) x
    group by sector
  ),
  outcome_rows_base as (
    select unnest(po.sectors) as sector, po.id, po.title, po.type, po.status
    from policy_outcomes po where po.sectors is not null and array_length(po.sectors,1) > 0
  ),
  outcome_rows as (
    select sector, id, title, type, status,
           row_number() over (partition by sector order by title, id) as rn
    from outcome_rows_base
  ),
  outc as (
    select sector, jsonb_agg(jsonb_build_object('id',id,'title',title,'type',type,'status',status) order by rn) as outcomes
    from outcome_rows where rn <= 3 group by sector
  ),
  ent_counts as (select sector, count(distinct id) as entity_count from sector_entities group by sector),
  outcome_counts as (
    select sector, count(distinct id) as outcome_count
    from (select unnest(sectors) as sector, id from policy_outcomes
          where sectors is not null and array_length(sectors,1) > 0) o group by sector
  ),
  don_totals as (
    select se.sector,
           sum(sr.total_external) filter (where not se.is_candidate_committee and not se.is_campaign_committee) as total_donations,
           sum(sr.total_intra) as total_intra_sector,
           sum(sr.total_external) filter (where se.is_candidate_committee or se.is_campaign_committee) as total_excluded_cmte_receipts
    from sector_entities se join sector_receipts sr on sr.sector = se.sector and sr.recipient_id = se.id
    group by se.sector
  ),
  conn_totals as (
    select se.sector, sum(dg.deg) as total_connections
    from sector_entities se join degrees dg on dg.id = se.id group by se.sector
  )
  insert into sector_page_cache as spc (
    sector_slug, entity_count, outcome_count, total_donations, total_connections,
    top_entities, outcomes, type_counts, updated_at)
  select ec.sector, coalesce(ec.entity_count,0), coalesce(oc.outcome_count,0),
         coalesce(dt.total_donations,0), coalesce(ct.total_connections,0),
         coalesce(te.top_entities,'[]'::jsonb), coalesce(o.outcomes,'[]'::jsonb),
         coalesce(th.type_counts,'{}'::jsonb)
           || jsonb_build_object(
                '_totals', jsonb_build_object(
                  'total_ie_support', coalesce(si.ie_support,0),
                  'total_ie_oppose', coalesce(si.ie_oppose,0),
                  'total_intra_sector', coalesce(dt.total_intra_sector,0),
                  'total_candidate_committee_receipts_excluded', coalesce(dt.total_excluded_cmte_receipts,0),
                  'definition', 'direct_receipts_external_donors_v293')),
         now()
  from ent_counts ec
  left join outcome_counts oc on oc.sector = ec.sector
  left join don_totals dt on dt.sector = ec.sector
  left join sector_ies si on si.sector = ec.sector
  left join conn_totals ct on ct.sector = ec.sector
  left join top_ents te on te.sector = ec.sector
  left join outc o on o.sector = ec.sector
  left join type_hist th on th.sector = ec.sector
  on conflict (sector_slug) do update set
    entity_count = excluded.entity_count, outcome_count = excluded.outcome_count,
    total_donations = excluded.total_donations, total_connections = excluded.total_connections,
    top_entities = excluded.top_entities, outcomes = excluded.outcomes,
    type_counts = excluded.type_counts, updated_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_sector_stats_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  delete from sector_stats_cache;
  insert into sector_stats_cache (
    sector, total_amount, candidate_count, won_count, lost_count, top_pacs,
    direct_to_candidates, direct_to_committees, ie_support, ie_oppose, ie_unspecified,
    backed_2024, results_2024, opposed_only_2024, opposed_only_lost_2024, updated_at)
  select s.sector, s.total_amount, s.candidate_count, s.won_count, s.lost_count, to_jsonb(s.top_pacs),
         s.direct_to_candidates, s.direct_to_committees, s.ie_support, s.ie_oppose, s.ie_unspecified,
         s.backed_2024, s.results_2024, s.opposed_only_2024, s.opposed_only_lost_2024, now()
  from get_sector_investigation_stats() s;
end;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_trump_inc_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  insert into trump_inc_cache (id, payload, updated_at)
  values (1, get_trump_inc_data()::jsonb, now())
  on conflict (id) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.regulation_family_key(p_id uuid, p_metadata jsonb, p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with rin as (
    select min(upper(regexp_replace(x, '\s+', '-', 'g'))) rin
    from jsonb_array_elements_text(
      case when jsonb_typeof(p_metadata->'fr_regulation_id_numbers') = 'array'
           then p_metadata->'fr_regulation_id_numbers' else '[]'::jsonb end) x
    where upper(regexp_replace(x, '\s+', '-', 'g')) ~ '^[0-9][0-9A-Z]{3}-[A-Z0-9]{4}$'),
  stem as (
    select regexp_replace(regexp_replace(regexp_replace(regexp_replace(
             lower(coalesce(p_title, '')),
             '^\s*withdrawal\s+of\s+(nprm|proposed\s+rule|proposed\s+rulemaking)\s*[:;,-]\s*', '', 'i'),
             '\s*[;:,]\s*((technical\s+)?corrections?(\s+and\s+[^;]*)?|correcting\s+amendments?|technical\s+amendments?|extension\s+of\s+(the\s+)?comment\s+period|delay\s+of\s+(the\s+)?effective\s+date|confirmation\s+of\s+(the\s+)?effective\s+date|withdrawal(\s+of\s+[^;]*)?)\s*\.?\s*$', '', 'i'),
             '\s*[;:,]\s*((technical\s+)?corrections?(\s+and\s+[^;]*)?|correcting\s+amendments?|technical\s+amendments?|extension\s+of\s+(the\s+)?comment\s+period|delay\s+of\s+(the\s+)?effective\s+date|confirmation\s+of\s+(the\s+)?effective\s+date|withdrawal(\s+of\s+[^;]*)?)\s*\.?\s*$', '', 'i'),
             '\s+', ' ', 'g') stem)
  select case
    when rin.rin is not null then rin.rin || '|' || trim(stem.stem)
    when jsonb_typeof(p_metadata->'fr_agencies') = 'array' and jsonb_array_length(p_metadata->'fr_agencies') > 0
         and trim(stem.stem) <> ''
      then 'agency:' || lower(p_metadata->'fr_agencies'->>0) || '|' || trim(stem.stem)
    else 'doc:' || p_id::text end
  from rin, stem;
$function$;

CREATE OR REPLACE FUNCTION public.tag_superseded_lda_filings()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  n integer;
begin
  with f as (
    select id, filing_uuid, registrant_entity_id r, client_entity_id c, filing_year y, filing_period p,
           filing_type ilike '%amend%' is_amend, (metadata->>'dt_posted')::timestamptz posted
    from lobbying_filings
    where registrant_entity_id is not null and client_entity_id is not null and filing_period is not null
  ),
  g as (
    select r, c, y, p from f group by 1, 2, 3, 4
    having count(*) filter (where is_amend) > 0 and count(*) filter (where not is_amend) <= 1
  ),
  ranked as (
    select f.id, f.filing_uuid,
           first_value(f.filing_uuid) over w as kept,
           row_number() over w as rn
    from f join g using (r, c, y, p)
    window w as (partition by f.r, f.c, f.y, f.p order by f.is_amend desc, f.posted desc nulls last, f.filing_uuid desc)
  )
  update lobbying_filings lf
  set metadata = coalesce(lf.metadata, '{}'::jsonb) || jsonb_build_object(
        'superseded_by_amendment', x.kept::text,
        'superseded_rule', 'LDA amendment restates the quarter; the latest-posted amendment for the same registrant, client and quarter is the filing of record (migration 268)')
  from ranked x
  where x.id = lf.id and x.rn > 1
    and coalesce(lf.metadata->>'superseded_by_amendment', '') <> x.kept::text;
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_littlesis_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

-- Views

create view public.donation_traceability with (security_invoker=true) as  WITH traced_entities AS (
         SELECT DISTINCT relationships.source_entity_id AS entity_id
           FROM public.relationships
          WHERE (relationships.target_outcome_id IS NOT NULL)
        UNION
         SELECT DISTINCT relationships.target_entity_id
           FROM public.relationships
          WHERE ((relationships.target_outcome_id IS NOT NULL) AND (relationships.target_entity_id IS NOT NULL))
        )
 SELECT d.id,
    d.donor_id,
    e_donor.name AS donor_name,
    d.recipient_id,
    e_recip.name AS recipient_name,
    d.amount,
    d.date,
    d.type,
    (d.metadata ->> 'source'::text) AS ingest_source,
    ((d.donor_id IN ( SELECT traced_entities.entity_id
           FROM traced_entities)) OR (d.recipient_id IN ( SELECT traced_entities.entity_id
           FROM traced_entities))) AS traceable
   FROM ((public.donations d
     LEFT JOIN public.entities e_donor ON ((e_donor.id = d.donor_id)))
     LEFT JOIN public.entities e_recip ON ((e_recip.id = d.recipient_id)));

create view public.donation_traceability_gaps with (security_invoker=true) as  SELECT donor_name,
    count(*) AS untraced_rows,
    (sum(amount))::numeric(15,2) AS untraced_dollars
   FROM public.donation_traceability
  WHERE (NOT traceable)
  GROUP BY donor_name
  ORDER BY ((sum(amount))::numeric(15,2)) DESC NULLS LAST;

create view public.littlesis_entity_map with (security_invoker=true) as  SELECT e.id AS entity_id,
    e.name AS entity_name,
    e.type AS entity_type,
    ls.littlesis_id,
    ls.name AS littlesis_name,
    ls.primary_ext AS littlesis_type,
    (1.0)::real AS name_similarity,
    'external_id'::text AS match_tier,
    co.confirmed
   FROM ((public.entities e
     JOIN public.littlesis_entities ls ON (((((e.external_ids ->> 'fec_committee_id'::text) IS NOT NULL) AND ((ls.external_links ->> 'fec_committee_id'::text) IS NOT NULL) AND ((e.external_ids ->> 'fec_committee_id'::text) = (ls.external_links ->> 'fec_committee_id'::text))) OR (((e.external_ids ->> 'opensecrets_id'::text) IS NOT NULL) AND ((ls.external_links ->> 'opensecrets_id'::text) IS NOT NULL) AND ((e.external_ids ->> 'opensecrets_id'::text) = (ls.external_links ->> 'opensecrets_id'::text))))))
     LEFT JOIN public.littlesis_crosswalk_overrides co ON (((co.littlesis_id = ls.littlesis_id) AND (co.entity_id = e.id))))
UNION ALL
 SELECT e.id AS entity_id,
    e.name AS entity_name,
    e.type AS entity_type,
    ls.littlesis_id,
    ls.name AS littlesis_name,
    ls.primary_ext AS littlesis_type,
    extensions.similarity(e.name, ls.name) AS name_similarity,
        CASE
            WHEN (extensions.similarity(e.name, ls.name) > (0.8)::double precision) THEN 'high_confidence'::text
            ELSE 'review_needed'::text
        END AS match_tier,
    co.confirmed
   FROM ((public.entities e
     JOIN public.littlesis_entities ls ON ((extensions.similarity(e.name, ls.name) > (0.6)::double precision)))
     LEFT JOIN public.littlesis_crosswalk_overrides co ON (((co.littlesis_id = ls.littlesis_id) AND (co.entity_id = e.id))))
  WHERE ((((ls.primary_ext = 'Person'::text) AND (e.type = 'person'::text)) OR ((ls.primary_ext = 'Org'::text) AND (e.type = ANY (ARRAY['organization'::text, 'pac'::text, 'government_body'::text, 'legislative_body'::text])))) AND (NOT (EXISTS ( SELECT 1
           FROM public.littlesis_entities ls2
          WHERE ((ls2.littlesis_id = ls.littlesis_id) AND ((((e.external_ids ->> 'fec_committee_id'::text) IS NOT NULL) AND ((ls2.external_links ->> 'fec_committee_id'::text) = (e.external_ids ->> 'fec_committee_id'::text))) OR (((e.external_ids ->> 'opensecrets_id'::text) IS NOT NULL) AND ((ls2.external_links ->> 'opensecrets_id'::text) = (e.external_ids ->> 'opensecrets_id'::text)))))))))
  ORDER BY 7 DESC;

create view public.lobbyview_entity_map with (security_invoker=on) as  WITH links AS (
         SELECT e_1.id AS entity_id,
            lr.client_id,
            lr.client_name,
            lr.report_uuid,
            COALESCE(lr.income, (0)::numeric) AS income
           FROM (public.entities e_1
             JOIN public.lobbyview_reports lr ON ((extensions.similarity(e_1.name, lr.client_name) > (0.6)::double precision)))
          WHERE (e_1.type = ANY (ARRAY['organization'::text, 'pac'::text]))
        UNION
         SELECT ml.entity_id,
            lr.client_id,
            lr.client_name,
            lr.report_uuid,
            COALESCE(lr.income, (0)::numeric) AS "coalesce"
           FROM (public.lobbyview_manual_links ml
             JOIN public.lobbyview_reports lr ON ((lr.client_name = ml.client_name)))
        )
 SELECT l.entity_id,
    e.name AS entity_name,
    e.type AS entity_type,
    l.client_id AS lobbyview_client_id,
    l.client_name AS lobbyview_client_name,
    extensions.similarity(e.name, l.client_name) AS name_similarity,
    count(DISTINCT l.report_uuid) AS report_count,
    sum(l.income) AS total_lobbying_income
   FROM (links l
     JOIN public.entities e ON ((e.id = l.entity_id)))
  GROUP BY l.entity_id, e.name, e.type, l.client_id, l.client_name;

create view public.pac_attribution_summary as  SELECT origin_entity_id,
    terminal_entity_id,
    cycle,
    sum(attributed_amount) AS total_attributed,
    min(hop_count) AS min_hops,
    max(hop_count) AS max_hops,
    count(*) AS path_count,
    bool_or(cross_cycle) AS any_cross_cycle,
        CASE
            WHEN bool_or((confidence = 'high'::text)) THEN 'high'::text
            WHEN bool_or((confidence = 'medium'::text)) THEN 'medium'::text
            ELSE 'low'::text
        END AS best_confidence,
    kind
   FROM ( SELECT p.id,
            p.origin_entity_id,
            p.terminal_entity_id,
            p.attributed_amount,
            p.path,
            p.hop_count,
            p.cycle,
            p.cross_cycle,
            p.confidence,
            p.terminal_transaction_type,
            p.support_oppose,
            p.created_at,
            p.floor_amount,
            p.date_ordered,
                CASE
                    WHEN (p.support_oppose = 'O'::text) THEN 'oppose'::text
                    WHEN (p.support_oppose = 'S'::text) THEN 'support'::text
                    WHEN (p.terminal_transaction_type = 'electioneering_communication'::text) THEN 'electioneering'::text
                    ELSE 'direct'::text
                END AS kind
           FROM public.pac_attribution p) k
  GROUP BY origin_entity_id, terminal_entity_id, cycle, kind;

-- Primary, unique, and check constraints

alter table public.anomalies add constraint anomalies_algorithm_check CHECK ((algorithm = ANY (ARRAY['donation_spike'::text, 'revolving_door'::text, 'vote_donation_corr'::text, 'lobbying_outcome'::text, 'sector_concentration'::text])));

alter table public.anomalies add constraint anomalies_pkey PRIMARY KEY (id);

alter table public.anomalies add constraint anomalies_severity_check CHECK ((severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text])));

alter table public.anomalies add constraint anomalies_status_check CHECK ((status = ANY (ARRAY['new'::text, 'reviewed'::text, 'confirmed'::text, 'dismissed'::text, 'investigation'::text])));

alter table public.company_context_scores add constraint company_context_scores_pkey PRIMARY KEY (company_entity_id);

alter table public.conduit_committees add constraint conduit_committees_pkey PRIMARY KEY (fec_committee_id);

alter table public.conduit_reingest_targets add constraint conduit_reingest_targets_pkey PRIMARY KEY (recipient_cmte, conduit, cycle);

alter table public.contract_proximity_company_results add constraint contract_proximity_company_results_pkey PRIMARY KEY (id);

alter table public.contract_proximity_company_results add constraint contract_proximity_company_results_study_run_company_family_key UNIQUE (study_run, company_family);

alter table public.contract_proximity_pairs add constraint contract_proximity_pairs_pkey PRIMARY KEY (id);

alter table public.cron_cursors add constraint cron_cursors_pkey PRIMARY KEY (pipeline);

alter table public.cron_log add constraint cron_log_pkey PRIMARY KEY (id);

alter table public.crypto_anomaly_scores add constraint crypto_anomaly_scores_pkey PRIMARY KEY (id);

alter table public.crypto_anomaly_scores add constraint crypto_anomaly_scores_score_key_key UNIQUE (score_key);

alter table public.crypto_asset_links add constraint crypto_asset_links_entity_id_asset_symbol_key UNIQUE (entity_id, asset_symbol);

alter table public.crypto_asset_links add constraint crypto_asset_links_pkey PRIMARY KEY (id);

alter table public.crypto_policy_events add constraint crypto_policy_events_pkey PRIMARY KEY (id);

alter table public.data_center_study_cache add constraint data_center_study_cache_id_check CHECK ((id = 1));

alter table public.data_center_study_cache add constraint data_center_study_cache_pkey PRIMARY KEY (id);

alter table public.dc1_merge_pairs add constraint dc1_merge_pairs_pkey PRIMARY KEY (dup_id);

alter table public.donations add constraint donations_pkey PRIMARY KEY (id);

alter table public.donations add constraint donations_type_check CHECK ((type = ANY (ARRAY['individual'::text, 'pac'::text, 'party'::text, 'independent_expenditure'::text, 'electioneering_communication'::text, 'corporate'::text])));

alter table public.donations_superseded add constraint donations_superseded_pkey PRIMARY KEY (id);

alter table public.election_results add constraint election_results_candidate_entity_id_election_year_election_key UNIQUE (candidate_entity_id, election_year, election_type, office, state);

alter table public.election_results add constraint election_results_election_type_check CHECK ((election_type = ANY (ARRAY['general'::text, 'primary'::text, 'runoff'::text, 'special'::text])));

alter table public.election_results add constraint election_results_pkey PRIMARY KEY (id);

alter table public.employer_giving add constraint employer_giving_employer_committee_id_cycle_key UNIQUE (employer, committee_id, cycle);

alter table public.employer_giving add constraint employer_giving_pkey PRIMARY KEY (id);

alter table public.employer_giving add constraint employer_giving_recipient_kind_check CHECK ((recipient_kind = ANY (ARRAY['candidate'::text, 'party'::text, 'super_pac'::text, 'joint_fundraising'::text])));

alter table public.entities add constraint entities_pkey PRIMARY KEY (id);

alter table public.entities add constraint entities_type_check CHECK ((type = ANY (ARRAY['person'::text, 'organization'::text, 'pac'::text, 'government_body'::text, 'legislative_body'::text, 'industry'::text, 'think_tank'::text])));

alter table public.entity_profile_stats_cache add constraint entity_profile_stats_cache_pkey PRIMARY KEY (entity_id, cycle_key);

alter table public.entity_redirects add constraint entity_redirects_pkey PRIMARY KEY (old_id);

alter table public.entity_source_links add constraint entity_source_links_pkey PRIMARY KEY (id);

alter table public.featured_stories add constraint featured_stories_pkey PRIMARY KEY (id);

alter table public.featured_stories add constraint featured_stories_slug_key UNIQUE (slug);

alter table public.financial_sector_taxonomy add constraint financial_sector_taxonomy_pkey PRIMARY KEY (id);

alter table public.financial_sector_taxonomy add constraint financial_sector_taxonomy_slug_key UNIQUE (slug);

alter table public.financial_sector_taxonomy add constraint fst_category_check CHECK ((category = ANY (ARRAY['banking'::text, 'markets'::text, 'asset_management'::text, 'insurance'::text, 'nonbank_credit'::text, 'digital_assets'::text])));

alter table public.financial_transactions add constraint financial_transactions_chamber_check CHECK ((chamber = ANY (ARRAY['house'::text, 'senate'::text])));

alter table public.financial_transactions add constraint financial_transactions_pkey PRIMARY KEY (id);

alter table public.financial_transactions add constraint financial_transactions_type_check CHECK ((transaction_type = ANY (ARRAY['purchase'::text, 'sale'::text, 'exchange'::text, 'holding'::text, 'income'::text, 'liability'::text])));

alter table public.financial_transactions_seed_backup add constraint financial_transactions_chamber_check CHECK ((chamber = ANY (ARRAY['house'::text, 'senate'::text])));

alter table public.financial_transactions_seed_backup add constraint financial_transactions_seed_backup_pkey PRIMARY KEY (id);

alter table public.financial_transactions_seed_backup add constraint financial_transactions_type_check CHECK ((transaction_type = ANY (ARRAY['purchase'::text, 'sale'::text, 'exchange'::text, 'holding'::text, 'income'::text, 'liability'::text])));

alter table public.government_contract_actions add constraint government_contract_actions_pkey PRIMARY KEY (id);

alter table public.government_contract_actions add constraint government_contract_actions_transaction_internal_id_key UNIQUE (transaction_internal_id);

alter table public.government_contract_transactions add constraint government_contract_transactions_pkey PRIMARY KEY (id);

alter table public.government_contract_transactions add constraint government_contract_transactions_txn_key_key UNIQUE (txn_key);

alter table public.government_contract_years add constraint government_contract_years_pkey PRIMARY KEY (id);

alter table public.government_contract_years add constraint government_contract_years_recipient_id_fiscal_year_key UNIQUE (recipient_id, fiscal_year);

alter table public.government_contracts add constraint government_contracts_pkey PRIMARY KEY (id);

alter table public.homepage_stats_cache add constraint homepage_stats_cache_id_check CHECK ((id = 1));

alter table public.homepage_stats_cache add constraint homepage_stats_cache_pkey PRIMARY KEY (id);

alter table public.insider_scores add constraint insider_scores_pkey PRIMARY KEY (id);

alter table public.insider_scores add constraint insider_scores_score_key_key UNIQUE (score_key);

alter table public.insider_trades add constraint insider_trades_dedup_key_key UNIQUE (dedup_key);

alter table public.insider_trades add constraint insider_trades_pkey PRIMARY KEY (id);

alter table public.investigation_drafts add constraint investigation_drafts_pkey PRIMARY KEY (id);

alter table public.investigation_drafts add constraint investigation_drafts_slug_key UNIQUE (slug);

alter table public.investigation_drafts add constraint investigation_drafts_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'legal_review'::text, 'published'::text, 'archived'::text])));

alter table public.jfc256_committees add constraint jfc256_committees_pkey PRIMARY KEY (cid);

alter table public.jfc256_jobs add constraint jfc256_jobs_pkey PRIMARY KEY (cid, cycle, line);

alter table public.jfc256_lines add constraint jfc256_lines_pkey PRIMARY KEY (sub_id);

alter table public.jfc256_transfer_jobs add constraint jfc256_transfer_jobs_pkey PRIMARY KEY (jfc_cid, cycle);

alter table public.jfc256_transfers add constraint jfc256_transfers_pkey PRIMARY KEY (jfc_cid, cycle, recipient_cid);

alter table public.lda_lobbyist_positions add constraint lda_lobbyist_positions_filing_uuid_lobbyist_id_key UNIQUE (filing_uuid, lobbyist_id);

alter table public.lda_lobbyist_positions add constraint lda_lobbyist_positions_pkey PRIMARY KEY (id);

alter table public.lda_sweep_progress add constraint lda_sweep_progress_pkey PRIMARY KEY (filing_year);

alter table public.leaderboard_cache add constraint leaderboard_cache_pkey PRIMARY KEY (category, rank);

alter table public.leaderboard_panel_cache add constraint leaderboard_panel_cache_pkey PRIMARY KEY (panel);

alter table public.littlesis_crosswalk_overrides add constraint littlesis_crosswalk_overrides_littlesis_id_entity_id_key UNIQUE (littlesis_id, entity_id);

alter table public.littlesis_crosswalk_overrides add constraint littlesis_crosswalk_overrides_pkey PRIMARY KEY (id);

alter table public.littlesis_entities add constraint littlesis_entities_pkey PRIMARY KEY (littlesis_id);

alter table public.littlesis_relationships add constraint littlesis_relationships_pkey PRIMARY KEY (littlesis_rel_id);

alter table public.lobbying_filings add constraint lobbying_filings_filing_uuid_key UNIQUE (filing_uuid);

alter table public.lobbying_filings add constraint lobbying_filings_pkey PRIMARY KEY (id);

alter table public.lobbyview_bill_activity add constraint lobbyview_bill_activity_pkey PRIMARY KEY (bill_number, congress_number);

alter table public.lobbyview_bills add constraint lobbyview_bills_pkey PRIMARY KEY (id);

alter table public.lobbyview_issues add constraint lobbyview_issues_pkey PRIMARY KEY (id);

alter table public.lobbyview_lobbyists add constraint lobbyview_lobbyists_pkey PRIMARY KEY (id);

alter table public.lobbyview_manual_links add constraint lobbyview_manual_links_pkey PRIMARY KEY (entity_id, client_name);

alter table public.lobbyview_reports add constraint lobbyview_reports_pkey PRIMARY KEY (id);

alter table public.lobbyview_reports add constraint lobbyview_reports_report_uuid_key UNIQUE (report_uuid);

alter table public.nc255_lines add constraint nc255_lines_pkey PRIMARY KEY (sub_id);

alter table public.news_articles add constraint news_articles_pkey PRIMARY KEY (id);

alter table public.news_articles add constraint news_articles_url_key UNIQUE (url);

alter table public.news_events add constraint news_events_pkey PRIMARY KEY (id);

alter table public.news_events add constraint news_events_significance_check CHECK (((significance >= 1) AND (significance <= 5)));

alter table public.news_link_prune_archive add constraint news_link_prune_archive_pkey PRIMARY KEY (id);

alter table public.news_link_prune_archive add constraint news_link_prune_archive_source_table_check CHECK ((source_table = ANY (ARRAY['news_articles'::text, 'news_events'::text])));

alter table public.news_watchlist add constraint news_watchlist_entity_id_key UNIQUE (entity_id);

alter table public.news_watchlist add constraint news_watchlist_pkey PRIMARY KEY (id);

alter table public.pac_attribution add constraint pac_attribution_attributed_amount_check CHECK ((attributed_amount > (0)::numeric));

alter table public.pac_attribution add constraint pac_attribution_confidence_check CHECK ((confidence = ANY (ARRAY['high'::text, 'medium'::text, 'low'::text])));

alter table public.pac_attribution add constraint pac_attribution_hop_count_check CHECK (((hop_count >= 0) AND (hop_count <= 10)));

alter table public.pac_attribution add constraint pac_attribution_pkey PRIMARY KEY (id);

alter table public.pac_attribution add constraint pac_attribution_support_oppose_check CHECK (((support_oppose IS NULL) OR (support_oppose = ANY (ARRAY['S'::text, 'O'::text]))));

alter table public.pac_attribution_coverage add constraint pac_attribution_coverage_pkey PRIMARY KEY (id);

alter table public.page_payload_cache add constraint page_payload_cache_pkey PRIMARY KEY (key);

alter table public.policy_events add constraint policy_events_pkey PRIMARY KEY (id);

alter table public.policy_events add constraint policy_events_regulator_check CHECK ((regulator = ANY (ARRAY['fed'::text, 'occ'::text, 'fdic'::text, 'sec'::text, 'cftc'::text, 'cfpb'::text, 'doj'::text, 'treasury'::text, 'fincen'::text, 'fsoc'::text, 'congress'::text, 'other'::text])));

alter table public.policy_events add constraint policy_events_slug_key UNIQUE (slug);

alter table public.policy_events add constraint policy_events_type_check CHECK ((event_type = ANY (ARRAY['vote'::text, 'enforcement'::text, 'rulemaking'::text])));

alter table public.policy_outcomes add constraint policy_outcomes_pkey PRIMARY KEY (id);

alter table public.policy_outcomes add constraint policy_outcomes_status_check CHECK ((status = ANY (ARRAY['introduced'::text, 'passed'::text, 'failed'::text, 'enacted'::text, 'dismissed'::text, 'pending'::text, 'vetoed'::text, 'proposed'::text, 'challenged'::text])));

alter table public.policy_outcomes add constraint policy_outcomes_type_check CHECK ((type = ANY (ARRAY['legislation'::text, 'regulation'::text, 'enforcement'::text, 'executive_order'::text, 'executive_action'::text, 'appointment'::text, 'court_ruling'::text, 'election'::text])));

alter table public.policy_positions add constraint policy_positions_evidence_type_check CHECK ((evidence_type = ANY (ARRAY['public_statement'::text, 'lobbying_disclosure'::text, 'trade_association_filing'::text, 'regulatory_comment'::text, 'testimony'::text, 'press_release'::text])));

alter table public.policy_positions add constraint policy_positions_pkey PRIMARY KEY (id);

alter table public.policy_positions add constraint policy_positions_position_check CHECK (("position" = ANY (ARRAY['support'::text, 'oppose'::text, 'neutral'::text, 'unknown'::text])));

alter table public.policy_positions add constraint policy_positions_unique_event_entity_evidence UNIQUE (policy_event_id, entity_id, evidence_url);

alter table public.qpq_archive_20261023_keyword_lobbied_for add constraint qpq_archive_20261023_keyword_lobbied_for_pkey PRIMARY KEY (id);

alter table public.qpq_archive_20261023_merge_election_results add constraint qpq_archive_20261023_merge_election_results_pkey PRIMARY KEY (id);

alter table public.qpq_committee_exclusions add constraint qpq_committee_exclusions_pkey PRIMARY KEY (entity_id);

alter table public.qpq_fec_id_corrections add constraint qpq_fec_id_corrections_pkey PRIMARY KEY (id);

alter table public.qpq_fec_id_plan add constraint qpq_fec_id_plan_pkey PRIMARY KEY (tag, dup);

alter table public.qpq_fix_20261023_990_grants_backup_relationships add constraint qpq_fix_20261023_990_grants_backup_relationships_pkey PRIMARY KEY (id);

alter table public.qpq_fix_20261023_election_relinks add constraint qpq_fix_20261023_election_relinks_pkey PRIMARY KEY (row_id);

alter table public.qpq_fix_20261023_fec_principal_designations add constraint qpq_fix_20261023_fec_principal_designations_pkey PRIMARY KEY (fec_committee_id, fec_candidate_id);

alter table public.qpq_fix_20261023_ie_support_oppose_fec add constraint qpq_fix_20261023_ie_support_oppose_fec_pkey PRIMARY KEY (donation_id);

alter table public.qpq_fix_20261023_merge_log add constraint qpq_fix_20261023_merge_log_pkey PRIMARY KEY (n);

alter table public.qpq_fix_20261023_merge_pairs add constraint qpq_fix_20261023_merge_pairs_dup_key UNIQUE (dup);

alter table public.qpq_fix_20261023_merge_pairs add constraint qpq_fix_20261023_merge_pairs_pkey PRIMARY KEY (n);

alter table public.qpq_fix_20261023_sector_plan add constraint qpq_fix_20261023_sector_plan_pkey PRIMARY KEY (entity_id);

alter table public.qpq_fix_20261023_state_codes add constraint qpq_fix_20261023_state_codes_pkey PRIMARY KEY (name);

alter table public.qpq_fix_322_winred_memo add constraint qpq_fix_322_winred_memo_pkey PRIMARY KEY (id);

alter table public.qpq_fix_327_left_in_place add constraint qpq_fix_327_left_in_place_pkey PRIMARY KEY (id);

alter table public.qpq_fix_327_misattached add constraint qpq_fix_327_misattached_pkey PRIMARY KEY (id);

alter table public.qpq_fix_327_relationships add constraint qpq_fix_327_relationships_pkey PRIMARY KEY (id);

alter table public.qpq_fix_328_actblue_memo add constraint qpq_fix_328_actblue_memo_pkey PRIMARY KEY (id);

alter table public.qpq_fix_328_actblue_recips add constraint qpq_fix_328_actblue_recips_pkey PRIMARY KEY (rid);

alter table public.qpq_fix_328_api_recips add constraint qpq_fix_328_api_recips_pkey PRIMARY KEY (cid);

alter table public.qpq_fix_328_capped_rows add constraint qpq_fix_328_capped_rows_pkey PRIMARY KEY (id);

alter table public.qpq_fix_328_memo_lines add constraint qpq_fix_328_memo_lines_pkey PRIMARY KEY (sub_id);

alter table public.qpq_fix_328_memo_recips add constraint qpq_fix_328_memo_recips_pkey PRIMARY KEY (rid);

alter table public.qpq_fix_328_memo_rows add constraint qpq_fix_328_memo_rows_pkey PRIMARY KEY (id);

alter table public.qpq_fix_328_touched_api add constraint qpq_fix_328_touched_api_pkey PRIMARY KEY (eid);

alter table public.qpq_fix_328_unmatched add constraint qpq_fix_328_unmatched_pkey PRIMARY KEY (id);

alter table public.qpq_fix_328_unmatched_recips add constraint qpq_fix_328_unmatched_recips_pkey PRIMARY KEY (rid);

alter table public.qpq_identity_repair_20261020 add constraint qpq_identity_repair_20261020_pkey PRIMARY KEY (donation_id, side);

alter table public.qpq_identity_repair_20261020 add constraint qpq_identity_repair_20261020_side_check CHECK ((side = ANY (ARRAY['donor'::text, 'recipient'::text])));

alter table public.qpq_memo_backref_stage add constraint qpq_memo_backref_stage_pkey PRIMARY KEY (donation_id);

alter table public.qpq_repeated_rows_log add constraint qpq_repeated_rows_log_pkey PRIMARY KEY (donation_id);

alter table public.qpq_vote_identity_fix_20261103 add constraint qpq_vote_identity_fix_20261103_pkey PRIMARY KEY (table_name, row_id);

alter table public.qpq_vote_identity_fix_20261103 add constraint qpq_vote_identity_fix_20261103_table_name_check CHECK ((table_name = ANY (ARRAY['votes'::text, 'relationships'::text])));

alter table public.relationships add constraint relationships_evidence_type_check CHECK ((evidence_type = ANY (ARRAY['public_comment'::text, 'lobbying_disclosure'::text, 'committee_oversight'::text, 'vote_record'::text, 'donation_record'::text, 'government_record'::text, 'sector_inference'::text, 'news_report'::text])));

alter table public.relationships add constraint relationships_exactly_one_target CHECK ((((target_entity_id IS NOT NULL) AND (target_outcome_id IS NULL)) OR ((target_entity_id IS NULL) AND (target_outcome_id IS NOT NULL))));

alter table public.relationships add constraint relationships_no_purchase_policy_wording CHECK (((relationship_type <> 'instrument_of'::text) OR (description IS NULL) OR (description !~* 'purchase policy'::text)));

alter table public.relationships add constraint relationships_pkey PRIMARY KEY (id);

alter table public.relationships add constraint relationships_relationship_type_check CHECK ((relationship_type = ANY (ARRAY['advocated_for'::text, 'advocated_against'::text, 'affiliated_with'::text, 'appointed'::text, 'benefited'::text, 'commented_on'::text, 'contracted_with'::text, 'defrauded'::text, 'donated_to'::text, 'employed_by'::text, 'enabled'::text, 'founded'::text, 'funded_by'::text, 'funded_research_at'::text, 'gave_money_to'::text, 'held_office'::text, 'instrument_of'::text, 'investigated_by'::text, 'invested_in'::text, 'is_target_of'::text, 'issued_rule'::text, 'lobbied_for'::text, 'member_of'::text, 'opposed'::text, 'opposed_candidate_due_to_position_on'::text, 'oversees'::text, 'owned_by'::text, 'owns_stock_in'::text, 'parent_of'::text, 'part_of_coalition_with'::text, 'priority_bill_for'::text, 'proposed_rule'::text, 'published_research_for'::text, 'rebranded_as'::text, 'shaped_policy'::text, 'subsidiary_of'::text, 'supported_candidate_due_to_position_on'::text, 'voted_on'::text, 'worked_for'::text])));

alter table public.relationships_archive_323 add constraint relationships_archive_323_pkey PRIMARY KEY (id);

alter table public.relationships_archive_333 add constraint relationships_archive_333_pkey PRIMARY KEY (id);

alter table public.schedule_i_staging add constraint schedule_i_staging_pkey PRIMARY KEY (id);

alter table public.search_queries add constraint search_queries_pkey PRIMARY KEY (id);

alter table public.sector_page_cache add constraint sector_page_cache_pkey PRIMARY KEY (sector_slug);

alter table public.sector_stats_cache add constraint sector_stats_cache_pkey PRIMARY KEY (sector);

alter table public.security_prices add constraint security_prices_pkey PRIMARY KEY (ticker, price_date);

alter table public.sources add constraint sources_pkey PRIMARY KEY (id);

alter table public.sources add constraint sources_type_check CHECK ((type = ANY (ARRAY['article'::text, 'filing'::text, 'court_document'::text, 'press_release'::text, 'government_record'::text, 'database'::text])));

alter table public.sources add constraint sources_url_key UNIQUE (url);

alter table public.stock_holdings add constraint stock_holdings_pkey PRIMARY KEY (id);

alter table public.stock_holdings add constraint stock_holdings_position_check CHECK ((net_position = ANY (ARRAY['long'::text, 'short'::text, 'closed'::text])));

alter table public.stock_holdings add constraint stock_holdings_type_check CHECK ((holding_type = ANY (ARRAY['stock'::text, 'bond'::text, 'option'::text, 'mutual_fund'::text, 'etf'::text, 'other'::text])));

alter table public.stock_holdings add constraint stock_holdings_unique UNIQUE (member_entity_id, company_entity_id);

alter table public.trump_inc_cache add constraint trump_inc_cache_id_check CHECK ((id = 1));

alter table public.trump_inc_cache add constraint trump_inc_cache_pkey PRIMARY KEY (id);

alter table public.votes add constraint votes_chamber_check CHECK ((chamber = ANY (ARRAY['house'::text, 'senate'::text])));

alter table public.votes add constraint votes_pkey PRIMARY KEY (id);

alter table public.votes add constraint votes_position_check CHECK ((vote_position = ANY (ARRAY['yea'::text, 'nay'::text, 'not_voting'::text, 'present'::text])));

alter table public.votes add constraint votes_unique_member_outcome_roll UNIQUE (member_entity_id, outcome_id, roll_number);

-- Indexes

CREATE UNIQUE INDEX donations_fec_sub_id_uniq ON public.donations USING btree (((metadata ->> 'fec_sub_id'::text))) WHERE ((metadata ->> 'fec_sub_id'::text) IS NOT NULL);

CREATE UNIQUE INDEX donations_txn_id_uniq ON public.donations USING btree (donor_id, recipient_id, amount, date, ((metadata ->> 'fec_transaction_id'::text))) WHERE ((metadata ->> 'fec_transaction_id'::text) IS NOT NULL);

CREATE UNIQUE INDEX donations_vpap_row_key_uniq ON public.donations USING btree (((metadata ->> 'vpap_row_key'::text))) WHERE (((metadata ->> 'source'::text) = 'vpap'::text) AND ((metadata ->> 'vpap_row_key'::text) IS NOT NULL));

CREATE INDEX employer_giving_sectors_idx ON public.employer_giving USING gin (sectors);

CREATE UNIQUE INDEX entities_name_type_unique ON public.entities USING btree (lower(name), type);

CREATE UNIQUE INDEX entities_pac_fec_committee_id_uniq ON public.entities USING btree (((external_ids ->> 'fec_committee_id'::text))) WHERE ((type = 'pac'::text) AND ((external_ids ->> 'fec_committee_id'::text) IS NOT NULL));

CREATE INDEX entity_redirects_new_id_idx ON public.entity_redirects USING btree (new_id);

CREATE UNIQUE INDEX financial_transactions_dedup_key_uniq ON public.financial_transactions USING btree (dedup_key);

CREATE UNIQUE INDEX financial_transactions_seed_backup_dedup_key_idx ON public.financial_transactions_seed_backup USING btree (dedup_key);

CREATE INDEX financial_transactions_seed_backup_member_entity_id_idx ON public.financial_transactions_seed_backup USING btree (member_entity_id);

CREATE INDEX financial_transactions_seed_backup_ticker_idx ON public.financial_transactions_seed_backup USING btree (ticker);

CREATE INDEX financial_transactions_seed_backup_transaction_date_idx ON public.financial_transactions_seed_backup USING btree (transaction_date);

CREATE INDEX idx_anomalies_algorithm ON public.anomalies USING btree (algorithm);

CREATE INDEX idx_anomalies_detected ON public.anomalies USING btree (detected_at DESC);

CREATE INDEX idx_anomalies_entity_ids ON public.anomalies USING gin (entity_ids);

CREATE INDEX idx_anomalies_score ON public.anomalies USING btree (score DESC);

CREATE INDEX idx_anomalies_severity ON public.anomalies USING btree (severity);

CREATE INDEX idx_anomalies_status ON public.anomalies USING btree (status);

CREATE INDEX idx_anomalies_status_severity ON public.anomalies USING btree (status, severity, detected_at DESC);

CREATE INDEX idx_cpp_family ON public.contract_proximity_pairs USING btree (study_run, company_family);

CREATE INDEX idx_cron_log_pipeline_ran_at ON public.cron_log USING btree (pipeline, ran_at DESC);

CREATE INDEX idx_crypto_anomaly_scores_event ON public.crypto_anomaly_scores USING btree (event_id);

CREATE INDEX idx_crypto_anomaly_scores_score ON public.crypto_anomaly_scores USING btree (score DESC);

CREATE INDEX idx_crypto_asset_links_symbol ON public.crypto_asset_links USING btree (asset_symbol);

CREATE INDEX idx_crypto_policy_events_date ON public.crypto_policy_events USING btree (event_date);

CREATE INDEX idx_donations_conduit_memo ON public.donations USING btree (((metadata ->> 'is_conduit_memo'::text))) WHERE ((metadata ->> 'is_conduit_memo'::text) = 'true'::text);

CREATE INDEX idx_donations_dark_money ON public.donations USING btree (donor_id, date) WHERE ((metadata ->> 'source'::text) = ANY (ARRAY['fec_dark_money_f5'::text, 'fec_dark_money_f9'::text]));

CREATE INDEX idx_donations_date ON public.donations USING btree (date);

CREATE INDEX idx_donations_dedup_tuple ON public.donations USING btree (donor_id, recipient_id, date, amount);

CREATE INDEX idx_donations_donor_amount ON public.donations USING btree (donor_id, amount);

CREATE INDEX idx_donations_donor_date_amount ON public.donations USING btree (donor_id, date) INCLUDE (amount);

CREATE INDEX idx_donations_donor_id ON public.donations USING btree (donor_id);

CREATE INDEX idx_donations_fin_sector_tags ON public.donations USING gin (financial_sector_tags);

CREATE INDEX idx_donations_recipient_amount ON public.donations USING btree (recipient_id, amount);

CREATE INDEX idx_donations_recipient_id ON public.donations USING btree (recipient_id);

CREATE INDEX idx_donations_source ON public.donations USING btree (((metadata ->> 'source'::text))) WHERE ((metadata ->> 'source'::text) IS NOT NULL);

CREATE INDEX idx_donations_unverified_name_match ON public.donations USING btree (((metadata ->> 'unverified_name_match'::text))) WHERE ((metadata ->> 'unverified_name_match'::text) = 'true'::text);

CREATE INDEX idx_donations_unverified_recipient_match ON public.donations USING btree (((metadata ->> 'unverified_recipient_match'::text))) WHERE ((metadata ->> 'unverified_recipient_match'::text) = 'true'::text);

CREATE INDEX idx_election_results_candidate ON public.election_results USING btree (candidate_entity_id);

CREATE INDEX idx_election_results_office ON public.election_results USING btree (office);

CREATE INDEX idx_election_results_state ON public.election_results USING btree (state);

CREATE INDEX idx_election_results_won ON public.election_results USING btree (won);

CREATE INDEX idx_election_results_year ON public.election_results USING btree (election_year);

CREATE INDEX idx_entities_dark_money_filer ON public.entities USING btree (((metadata ->> 'dark_money_filer'::text))) WHERE ((metadata ->> 'dark_money_filer'::text) = 'true'::text);

CREATE INDEX idx_entities_external_ids_gin ON public.entities USING gin (external_ids jsonb_path_ops);

CREATE INDEX idx_entities_internal_key ON public.entities USING btree (((external_ids ->> 'internal_key'::text))) WHERE ((external_ids ->> 'internal_key'::text) IS NOT NULL);

CREATE INDEX idx_entities_name_trgm ON public.entities USING gin (name extensions.gin_trgm_ops);

CREATE INDEX idx_entities_sector_count ON public.entities USING btree (array_length(sectors, 1));

CREATE INDEX idx_entities_sectors ON public.entities USING gin (sectors);

CREATE INDEX idx_entities_tax_status ON public.entities USING btree (((metadata ->> 'tax_status'::text))) WHERE ((metadata ->> 'tax_status'::text) IS NOT NULL);

CREATE INDEX idx_entities_type ON public.entities USING btree (type);

CREATE INDEX idx_esl_policy_event ON public.entity_source_links USING btree (policy_event_id);

CREATE INDEX idx_esl_policy_position ON public.entity_source_links USING btree (policy_position_id);

CREATE INDEX idx_featured_stories_active ON public.featured_stories USING btree (active_from, active_until, priority);

CREATE INDEX idx_financial_transactions_date ON public.financial_transactions USING btree (transaction_date);

CREATE INDEX idx_financial_transactions_member ON public.financial_transactions USING btree (member_entity_id);

CREATE INDEX idx_financial_transactions_ticker ON public.financial_transactions USING btree (ticker);

CREATE INDEX idx_fst_category ON public.financial_sector_taxonomy USING btree (category);

CREATE INDEX idx_fst_entity_sectors ON public.financial_sector_taxonomy USING gin (entity_sector_slugs);

CREATE INDEX idx_fst_naics ON public.financial_sector_taxonomy USING gin (naics_codes);

CREATE INDEX idx_gc_actions_action_date ON public.government_contract_actions USING btree (action_date);

CREATE INDEX idx_gc_actions_agency ON public.government_contract_actions USING btree (agency_id);

CREATE INDEX idx_gc_actions_award_id ON public.government_contract_actions USING btree (award_id);

CREATE INDEX idx_gc_actions_recipient_fy ON public.government_contract_actions USING btree (recipient_id, fiscal_year, amount DESC);

CREATE INDEX idx_gc_years_recipient ON public.government_contract_years USING btree (recipient_id);

CREATE INDEX idx_gct_family_date ON public.government_contract_transactions USING btree (company_family, action_date);

CREATE INDEX idx_gct_gid ON public.government_contract_transactions USING btree (generated_internal_id);

CREATE INDEX idx_gct_recipient ON public.government_contract_transactions USING btree (recipient_id);

CREATE INDEX idx_government_contracts_agency_id ON public.government_contracts USING btree (agency_id);

CREATE INDEX idx_government_contracts_award_date ON public.government_contracts USING btree (award_date);

CREATE UNIQUE INDEX idx_government_contracts_award_id_unique ON public.government_contracts USING btree (award_id) WHERE (award_id IS NOT NULL);

CREATE INDEX idx_government_contracts_recipient_id ON public.government_contracts USING btree (recipient_id);

CREATE INDEX idx_investigation_drafts_slug ON public.investigation_drafts USING btree (slug);

CREATE INDEX idx_investigation_drafts_status ON public.investigation_drafts USING btree (status);

CREATE INDEX idx_lda_lobbyist_positions_lobbyist ON public.lda_lobbyist_positions USING btree (lobbyist_id);

CREATE INDEX idx_lda_lobbyist_positions_registrant ON public.lda_lobbyist_positions USING btree (registrant_name);

CREATE INDEX idx_lda_lobbyist_positions_year ON public.lda_lobbyist_positions USING btree (filing_year);

CREATE INDEX idx_lobbying_filings_client ON public.lobbying_filings USING btree (client_entity_id);

CREATE INDEX idx_lobbying_filings_fin_sector_tags ON public.lobbying_filings USING gin (financial_sector_tags);

CREATE INDEX idx_lobbying_filings_registrant ON public.lobbying_filings USING btree (registrant_entity_id);

CREATE INDEX idx_lobbying_filings_year ON public.lobbying_filings USING btree (filing_year);

CREATE INDEX idx_lobbyview_bill_activity_clients ON public.lobbyview_bill_activity USING btree (client_count DESC);

CREATE INDEX idx_ls_crosswalk_entity ON public.littlesis_crosswalk_overrides USING btree (entity_id);

CREATE INDEX idx_ls_crosswalk_pending ON public.littlesis_crosswalk_overrides USING btree (confirmed) WHERE (confirmed IS NULL);

CREATE INDEX idx_ls_entities_name_trgm ON public.littlesis_entities USING gin (name extensions.gin_trgm_ops);

CREATE INDEX idx_ls_entities_primary_ext ON public.littlesis_entities USING btree (primary_ext);

CREATE INDEX idx_ls_rels_category ON public.littlesis_relationships USING btree (category_id);

CREATE INDEX idx_ls_rels_entity1 ON public.littlesis_relationships USING btree (entity1_id);

CREATE INDEX idx_ls_rels_entity2 ON public.littlesis_relationships USING btree (entity2_id);

CREATE INDEX idx_lv_bills_bill ON public.lobbyview_bills USING btree (bill_number, congress_number);

CREATE INDEX idx_lv_bills_report ON public.lobbyview_bills USING btree (report_uuid);

CREATE INDEX idx_lv_issues_code ON public.lobbyview_issues USING btree (general_issue_code);

CREATE INDEX idx_lv_issues_report ON public.lobbyview_issues USING btree (report_uuid);

CREATE INDEX idx_lv_lobbyists_former ON public.lobbyview_lobbyists USING btree (is_former_official) WHERE (is_former_official = true);

CREATE INDEX idx_lv_lobbyists_govt ON public.lobbyview_lobbyists USING btree (government_entity);

CREATE INDEX idx_lv_lobbyists_name_trgm ON public.lobbyview_lobbyists USING gin (lobbyist_name extensions.gin_trgm_ops);

CREATE INDEX idx_lv_reports_client ON public.lobbyview_reports USING btree (client_id);

CREATE INDEX idx_lv_reports_client_name_trgm ON public.lobbyview_reports USING gin (client_name extensions.gin_trgm_ops);

CREATE INDEX idx_lv_reports_registrant ON public.lobbyview_reports USING btree (registrant_id);

CREATE INDEX idx_lv_reports_year ON public.lobbyview_reports USING btree (filing_year);

CREATE INDEX idx_news_articles_entity_ids ON public.news_articles USING gin (entity_ids);

CREATE INDEX idx_news_articles_published ON public.news_articles USING btree (published_at DESC);

CREATE INDEX idx_news_articles_source ON public.news_articles USING btree (source_domain);

CREATE INDEX idx_news_articles_url ON public.news_articles USING btree (url);

CREATE INDEX idx_news_events_category ON public.news_events USING btree (category);

CREATE INDEX idx_news_events_date ON public.news_events USING btree (event_date);

CREATE INDEX idx_news_events_entity ON public.news_events USING btree (entity_id);

CREATE INDEX idx_news_events_sectors ON public.news_events USING gin (sectors);

CREATE INDEX idx_news_events_tickers ON public.news_events USING gin (tickers);

CREATE INDEX idx_news_watchlist_active ON public.news_watchlist USING btree (is_active) WHERE (is_active = true);

CREATE INDEX idx_pac_attribution_confidence ON public.pac_attribution USING btree (confidence);

CREATE UNIQUE INDEX idx_pac_attribution_dedup ON public.pac_attribution USING btree (origin_entity_id, terminal_entity_id, attributed_amount, cycle, md5((path)::text));

CREATE INDEX idx_pac_attribution_hop_count ON public.pac_attribution USING btree (hop_count);

CREATE INDEX idx_pac_attribution_origin ON public.pac_attribution USING btree (origin_entity_id, cycle);

CREATE INDEX idx_pac_attribution_path_gin ON public.pac_attribution USING gin (path jsonb_path_ops);

CREATE INDEX idx_pac_attribution_terminal ON public.pac_attribution USING btree (terminal_entity_id, cycle);

CREATE INDEX idx_policy_events_date ON public.policy_events USING btree (event_date);

CREATE INDEX idx_policy_events_outcome ON public.policy_events USING btree (outcome_id);

CREATE INDEX idx_policy_events_regulator ON public.policy_events USING btree (regulator);

CREATE INDEX idx_policy_events_taxonomy ON public.policy_events USING gin (taxonomy_slugs);

CREATE INDEX idx_policy_events_type ON public.policy_events USING btree (event_type);

CREATE INDEX idx_policy_outcomes_date ON public.policy_outcomes USING btree (date);

CREATE INDEX idx_policy_outcomes_sectors ON public.policy_outcomes USING gin (sectors);

CREATE INDEX idx_policy_outcomes_type ON public.policy_outcomes USING btree (type);

CREATE INDEX idx_policy_positions_entity ON public.policy_positions USING btree (entity_id);

CREATE INDEX idx_policy_positions_event ON public.policy_positions USING btree (policy_event_id);

CREATE INDEX idx_policy_positions_position ON public.policy_positions USING btree ("position");

CREATE INDEX idx_relationships_employed_by_target ON public.relationships USING btree (target_entity_id) INCLUDE (source_entity_id) WHERE (relationship_type = 'employed_by'::text);

CREATE INDEX idx_relationships_source_entity_id ON public.relationships USING btree (source_entity_id);

CREATE INDEX idx_relationships_target_entity_id ON public.relationships USING btree (target_entity_id);

CREATE INDEX idx_relationships_target_outcome_id ON public.relationships USING btree (target_outcome_id);

CREATE INDEX idx_schedule_i_staging_grantee_ein ON public.schedule_i_staging USING btree (grantee_ein);

CREATE INDEX idx_schedule_i_staging_grantor ON public.schedule_i_staging USING btree (grantor_entity_id);

CREATE INDEX idx_schedule_i_staging_status ON public.schedule_i_staging USING btree (status);

CREATE INDEX idx_search_queries_searched_at ON public.search_queries USING btree (searched_at);

CREATE INDEX idx_stock_holdings_company ON public.stock_holdings USING btree (company_entity_id);

CREATE INDEX idx_stock_holdings_member ON public.stock_holdings USING btree (member_entity_id);

CREATE INDEX idx_stock_holdings_ticker ON public.stock_holdings USING btree (ticker);

CREATE INDEX idx_votes_date ON public.votes USING btree (vote_date);

CREATE INDEX idx_votes_member ON public.votes USING btree (member_entity_id);

CREATE INDEX idx_votes_outcome ON public.votes USING btree (outcome_id);

CREATE INDEX insider_scores_company_idx ON public.insider_scores USING btree (company_entity_id);

CREATE INDEX insider_scores_insider_idx ON public.insider_scores USING btree (insider_entity_id);

CREATE INDEX insider_scores_score_idx ON public.insider_scores USING btree (score DESC);

CREATE INDEX insider_trades_company_idx ON public.insider_trades USING btree (company_entity_id);

CREATE INDEX insider_trades_insider_idx ON public.insider_trades USING btree (insider_entity_id);

CREATE INDEX insider_trades_ticker_date_idx ON public.insider_trades USING btree (ticker, transaction_date);

CREATE INDEX insider_trades_txn_date_idx ON public.insider_trades USING btree (transaction_date);

CREATE INDEX pac_attribution_coverage_at_idx ON public.pac_attribution_coverage USING btree (at_entity_id, cycle);

CREATE INDEX pac_attribution_coverage_terminal_idx ON public.pac_attribution_coverage USING btree (terminal_entity_id, cycle);

CREATE INDEX qpq_fix_328_memo_lines_sub ON public.qpq_fix_328_memo_lines USING btree (sub_id);

CREATE INDEX qpq_memo_backref_stage_todo ON public.qpq_memo_backref_stage USING btree (purpose, donation_id) WHERE (checked_at IS NULL);

-- Foreign keys

alter table public.anomalies add constraint fk_anomalies_investigation FOREIGN KEY (investigation_draft_id) REFERENCES public.investigation_drafts(id) ON DELETE SET NULL;

alter table public.company_context_scores add constraint company_context_scores_company_entity_id_fkey FOREIGN KEY (company_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.contract_proximity_company_results add constraint contract_proximity_company_results_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.crypto_anomaly_scores add constraint crypto_anomaly_scores_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.crypto_policy_events(id) ON DELETE CASCADE;

alter table public.crypto_anomaly_scores add constraint crypto_anomaly_scores_issuer_entity_id_fkey FOREIGN KEY (issuer_entity_id) REFERENCES public.entities(id);

alter table public.crypto_asset_links add constraint crypto_asset_links_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.crypto_policy_events add constraint crypto_policy_events_policy_outcome_id_fkey FOREIGN KEY (policy_outcome_id) REFERENCES public.policy_outcomes(id);

alter table public.donations add constraint donations_donor_id_fkey FOREIGN KEY (donor_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.donations add constraint donations_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.election_results add constraint election_results_candidate_entity_id_fkey FOREIGN KEY (candidate_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.entity_redirects add constraint entity_redirects_new_id_fkey FOREIGN KEY (new_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_donation_id_fkey FOREIGN KEY (donation_id) REFERENCES public.donations(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_financial_transaction_id_fkey FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_lobbying_filing_id_fkey FOREIGN KEY (lobbying_filing_id) REFERENCES public.lobbying_filings(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_outcome_id_fkey FOREIGN KEY (outcome_id) REFERENCES public.policy_outcomes(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_policy_event_id_fkey FOREIGN KEY (policy_event_id) REFERENCES public.policy_events(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_policy_position_id_fkey FOREIGN KEY (policy_position_id) REFERENCES public.policy_positions(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_relationship_id_fkey FOREIGN KEY (relationship_id) REFERENCES public.relationships(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.sources(id) ON DELETE CASCADE;

alter table public.entity_source_links add constraint entity_source_links_vote_id_fkey FOREIGN KEY (vote_id) REFERENCES public.votes(id) ON DELETE CASCADE;

alter table public.featured_stories add constraint featured_stories_act2_donor_entity_id_fkey FOREIGN KEY (act2_donor_entity_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.featured_stories add constraint featured_stories_case_study_entity_id_fkey FOREIGN KEY (case_study_entity_id) REFERENCES public.entities(id) ON DELETE RESTRICT;

alter table public.financial_transactions add constraint financial_transactions_member_entity_id_fkey FOREIGN KEY (member_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.government_contract_actions add constraint government_contract_actions_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.government_contract_actions add constraint government_contract_actions_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.government_contract_transactions add constraint government_contract_transactions_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.government_contract_years add constraint government_contract_years_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.government_contracts add constraint government_contracts_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.government_contracts add constraint government_contracts_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.insider_scores add constraint insider_scores_company_entity_id_fkey FOREIGN KEY (company_entity_id) REFERENCES public.entities(id);

alter table public.insider_scores add constraint insider_scores_insider_entity_id_fkey FOREIGN KEY (insider_entity_id) REFERENCES public.entities(id);

alter table public.insider_trades add constraint insider_trades_company_entity_id_fkey FOREIGN KEY (company_entity_id) REFERENCES public.entities(id);

alter table public.insider_trades add constraint insider_trades_insider_entity_id_fkey FOREIGN KEY (insider_entity_id) REFERENCES public.entities(id);

alter table public.littlesis_crosswalk_overrides add constraint littlesis_crosswalk_overrides_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.littlesis_crosswalk_overrides add constraint littlesis_crosswalk_overrides_littlesis_id_fkey FOREIGN KEY (littlesis_id) REFERENCES public.littlesis_entities(littlesis_id) ON DELETE CASCADE;

alter table public.littlesis_relationships add constraint littlesis_relationships_entity1_id_fkey FOREIGN KEY (entity1_id) REFERENCES public.littlesis_entities(littlesis_id) ON DELETE CASCADE;

alter table public.littlesis_relationships add constraint littlesis_relationships_entity2_id_fkey FOREIGN KEY (entity2_id) REFERENCES public.littlesis_entities(littlesis_id) ON DELETE CASCADE;

alter table public.lobbying_filings add constraint lobbying_filings_client_entity_id_fkey FOREIGN KEY (client_entity_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.lobbying_filings add constraint lobbying_filings_registrant_entity_id_fkey FOREIGN KEY (registrant_entity_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.lobbyview_bills add constraint lobbyview_bills_report_uuid_fkey FOREIGN KEY (report_uuid) REFERENCES public.lobbyview_reports(report_uuid) ON DELETE CASCADE;

alter table public.lobbyview_issues add constraint lobbyview_issues_report_uuid_fkey FOREIGN KEY (report_uuid) REFERENCES public.lobbyview_reports(report_uuid) ON DELETE CASCADE;

alter table public.lobbyview_lobbyists add constraint lobbyview_lobbyists_report_uuid_fkey FOREIGN KEY (report_uuid) REFERENCES public.lobbyview_reports(report_uuid) ON DELETE CASCADE;

alter table public.lobbyview_manual_links add constraint lobbyview_manual_links_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.news_events add constraint news_events_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE SET NULL;

alter table public.news_events add constraint news_events_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.sources(id) ON DELETE SET NULL;

alter table public.news_watchlist add constraint news_watchlist_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.pac_attribution add constraint pac_attribution_origin_entity_id_fkey FOREIGN KEY (origin_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.pac_attribution add constraint pac_attribution_terminal_entity_id_fkey FOREIGN KEY (terminal_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.pac_attribution_coverage add constraint pac_attribution_coverage_at_entity_id_fkey FOREIGN KEY (at_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.pac_attribution_coverage add constraint pac_attribution_coverage_terminal_entity_id_fkey FOREIGN KEY (terminal_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.policy_events add constraint policy_events_outcome_id_fkey FOREIGN KEY (outcome_id) REFERENCES public.policy_outcomes(id) ON DELETE SET NULL;

alter table public.policy_positions add constraint policy_positions_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.policy_positions add constraint policy_positions_policy_event_id_fkey FOREIGN KEY (policy_event_id) REFERENCES public.policy_events(id) ON DELETE CASCADE;

alter table public.policy_positions add constraint policy_positions_taxonomy_slug_fkey FOREIGN KEY (taxonomy_slug) REFERENCES public.financial_sector_taxonomy(slug);

alter table public.qpq_committee_exclusions add constraint qpq_committee_exclusions_entity_id_fkey FOREIGN KEY (entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.relationships add constraint relationships_source_entity_id_fkey FOREIGN KEY (source_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.relationships add constraint relationships_target_entity_id_fkey FOREIGN KEY (target_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.relationships add constraint relationships_target_outcome_id_fkey FOREIGN KEY (target_outcome_id) REFERENCES public.policy_outcomes(id) ON DELETE CASCADE;

alter table public.stock_holdings add constraint stock_holdings_company_entity_id_fkey FOREIGN KEY (company_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.stock_holdings add constraint stock_holdings_member_entity_id_fkey FOREIGN KEY (member_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.votes add constraint votes_member_entity_id_fkey FOREIGN KEY (member_entity_id) REFERENCES public.entities(id) ON DELETE CASCADE;

alter table public.votes add constraint votes_outcome_id_fkey FOREIGN KEY (outcome_id) REFERENCES public.policy_outcomes(id) ON DELETE CASCADE;

-- Triggers

CREATE TRIGGER set_entities_updated_at BEFORE UPDATE ON public.entities FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER featured_stories_set_updated_at BEFORE UPDATE ON public.featured_stories FOR EACH ROW EXECUTE FUNCTION public.featured_stories_set_updated_at();

CREATE TRIGGER set_littlesis_entities_updated_at BEFORE UPDATE ON public.littlesis_entities FOR EACH ROW EXECUTE FUNCTION public.update_littlesis_updated_at();

CREATE TRIGGER set_littlesis_relationships_updated_at BEFORE UPDATE ON public.littlesis_relationships FOR EACH ROW EXECUTE FUNCTION public.update_littlesis_updated_at();

-- Row-level security

alter table public._dedup_donor_txn_conflicts enable row level security;

alter table public.anomalies enable row level security;

alter table public.company_context_scores enable row level security;

alter table public.conduit_committees enable row level security;

alter table public.conduit_reingest_targets enable row level security;

alter table public.contract_proximity_company_results enable row level security;

alter table public.contract_proximity_pairs enable row level security;

alter table public.cron_cursors enable row level security;

alter table public.cron_log enable row level security;

alter table public.crypto_anomaly_scores enable row level security;

alter table public.crypto_asset_links enable row level security;

alter table public.crypto_policy_events enable row level security;

alter table public.data_center_study_cache enable row level security;

alter table public.dc1_merge_pairs enable row level security;

alter table public.donations enable row level security;

alter table public.donations_dedup_backup_117 enable row level security;

alter table public.donations_superseded enable row level security;

alter table public.election_results enable row level security;

alter table public.employer_giving enable row level security;

alter table public.entities enable row level security;

alter table public.entity_profile_stats_cache enable row level security;

alter table public.entity_redirects enable row level security;

alter table public.entity_source_links enable row level security;

alter table public.featured_stories enable row level security;

alter table public.financial_sector_taxonomy enable row level security;

alter table public.financial_transactions enable row level security;

alter table public.financial_transactions_seed_backup enable row level security;

alter table public.government_contract_actions enable row level security;

alter table public.government_contract_transactions enable row level security;

alter table public.government_contract_years enable row level security;

alter table public.government_contracts enable row level security;

alter table public.government_contracts_archive_334 enable row level security;

alter table public.homepage_stats_cache enable row level security;

alter table public.insider_scores enable row level security;

alter table public.insider_trades enable row level security;

alter table public.investigation_drafts enable row level security;

alter table public.jfc256_b_pairs enable row level security;

alter table public.jfc256_committees enable row level security;

alter table public.jfc256_jobs enable row level security;

alter table public.jfc256_lines enable row level security;

alter table public.jfc256_memo_a enable row level security;

alter table public.jfc256_memo_b enable row level security;

alter table public.jfc256_transfer_jobs enable row level security;

alter table public.jfc256_transfers enable row level security;

alter table public.lda_lobbyist_positions enable row level security;

alter table public.lda_sweep_progress enable row level security;

alter table public.leaderboard_cache enable row level security;

alter table public.leaderboard_panel_cache enable row level security;

alter table public.littlesis_crosswalk_overrides enable row level security;

alter table public.littlesis_entities enable row level security;

alter table public.littlesis_relationships enable row level security;

alter table public.lobbying_filings enable row level security;

alter table public.lobbyview_bill_activity enable row level security;

alter table public.lobbyview_bills enable row level security;

alter table public.lobbyview_issues enable row level security;

alter table public.lobbyview_lobbyists enable row level security;

alter table public.lobbyview_manual_links enable row level security;

alter table public.lobbyview_reports enable row level security;

alter table public.nc255_lines enable row level security;

alter table public.news_articles enable row level security;

alter table public.news_events enable row level security;

alter table public.news_link_prune_archive enable row level security;

alter table public.news_watchlist enable row level security;

alter table public.pac_attribution enable row level security;

alter table public.pac_attribution_conservation_backup_122 enable row level security;

alter table public.pac_attribution_coverage enable row level security;

alter table public.pac_attribution_coverage_backup_122 enable row level security;

alter table public.pac_attribution_underingested_122 enable row level security;

alter table public.page_payload_cache enable row level security;

alter table public.policy_events enable row level security;

alter table public.policy_outcomes enable row level security;

alter table public.policy_positions enable row level security;

alter table public.qpq_archive_20261023_keyword_lobbied_for enable row level security;

alter table public.qpq_archive_20261023_merge_election_results enable row level security;

alter table public.qpq_committee_exclusions enable row level security;

alter table public.qpq_fec_id_corrections enable row level security;

alter table public.qpq_fec_id_plan enable row level security;

alter table public.qpq_fix_20260923_merge_backup_donations enable row level security;

alter table public.qpq_fix_20260923_merge_backup_entities enable row level security;

alter table public.qpq_fix_20260923_merge_backup_relationships enable row level security;

alter table public.qpq_fix_20260923_misattributed_edges_backup enable row level security;

alter table public.qpq_fix_20260923_wording_backup_relationships enable row level security;

alter table public.qpq_fix_20261023_990_grants_backup_relationships enable row level security;

alter table public.qpq_fix_20261023_agency_types_backup_entities enable row level security;

alter table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links enable row level security;

alter table public.qpq_fix_20261023_election_relinks enable row level security;

alter table public.qpq_fix_20261023_elections_backup_election_results enable row level security;

alter table public.qpq_fix_20261023_fara_country_backup_entities enable row level security;

alter table public.qpq_fix_20261023_featured_stories_backup_featured_stories enable row level security;

alter table public.qpq_fix_20261023_fec_principal_designations enable row level security;

alter table public.qpq_fix_20261023_function_backup enable row level security;

alter table public.qpq_fix_20261023_ie_support_oppose_backup_donations enable row level security;

alter table public.qpq_fix_20261023_ie_support_oppose_fec enable row level security;

alter table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links enable row level security;

alter table public.qpq_fix_20261023_kw_candidates enable row level security;

alter table public.qpq_fix_20261023_merge_er_collisions enable row level security;

alter table public.qpq_fix_20261023_merge_log enable row level security;

alter table public.qpq_fix_20261023_merge_pairs enable row level security;

alter table public.qpq_fix_20261023_merges_backup_crypto_asset_links enable row level security;

alter table public.qpq_fix_20261023_merges_backup_donations enable row level security;

alter table public.qpq_fix_20261023_merges_backup_election_results enable row level security;

alter table public.qpq_fix_20261023_merges_backup_entities enable row level security;

alter table public.qpq_fix_20261023_merges_backup_entity_source_links enable row level security;

alter table public.qpq_fix_20261023_merges_backup_lobbying_filings enable row level security;

alter table public.qpq_fix_20261023_merges_backup_news_watchlist enable row level security;

alter table public.qpq_fix_20261023_merges_backup_pac_attribution enable row level security;

alter table public.qpq_fix_20261023_merges_backup_relationships enable row level security;

alter table public.qpq_fix_20261023_newsroom_backup_donations enable row level security;

alter table public.qpq_fix_20261023_newsroom_backup_relationships enable row level security;

alter table public.qpq_fix_20261023_principal_links enable row level security;

alter table public.qpq_fix_20261023_rebuild_backup_pac_attribution enable row level security;

alter table public.qpq_fix_20261023_results_backup_election_results enable row level security;

alter table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores enable row level security;

alter table public.qpq_fix_20261023_sector_plan enable row level security;

alter table public.qpq_fix_20261023_sectors_backup_entities enable row level security;

alter table public.qpq_fix_20261023_state_codes enable row level security;

alter table public.qpq_fix_20261023_state_name_collisions enable row level security;

alter table public.qpq_fix_20261023_state_names_backup_election_results enable row level security;

alter table public.qpq_fix_20261023_tracker_pages_backup_insider_trades enable row level security;

alter table public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes enable row level security;

alter table public.qpq_fix_20261023_tracker_pages_backup_relationships enable row level security;

alter table public.qpq_fix_20261023_trump_coin_backup_entities enable row level security;

alter table public.qpq_fix_322_winred_memo enable row level security;

alter table public.qpq_fix_322_winred_recips enable row level security;

alter table public.qpq_fix_327_left_in_place enable row level security;

alter table public.qpq_fix_327_misattached enable row level security;

alter table public.qpq_fix_327_relationships enable row level security;

alter table public.qpq_fix_328_actblue_memo enable row level security;

alter table public.qpq_fix_328_actblue_recips enable row level security;

alter table public.qpq_fix_328_api_memo_recips enable row level security;

alter table public.qpq_fix_328_api_recips enable row level security;

alter table public.qpq_fix_328_capped_recips enable row level security;

alter table public.qpq_fix_328_capped_rows enable row level security;

alter table public.qpq_fix_328_memo_lines enable row level security;

alter table public.qpq_fix_328_memo_recips enable row level security;

alter table public.qpq_fix_328_memo_rows enable row level security;

alter table public.qpq_fix_328_rerun enable row level security;

alter table public.qpq_fix_328_touched enable row level security;

alter table public.qpq_fix_328_touched_api enable row level security;

alter table public.qpq_fix_328_unmatched enable row level security;

alter table public.qpq_fix_328_unmatched_recips enable row level security;

alter table public.qpq_fix_recon_20261121 enable row level security;

alter table public.qpq_identity_repair_20261020 enable row level security;

alter table public.qpq_memo_backref_stage enable row level security;

alter table public.qpq_memo_sort_candidates enable row level security;

alter table public.qpq_merge_removed_relationships enable row level security;

alter table public.qpq_proof_removed_donations enable row level security;

alter table public.qpq_repeated_rows_log enable row level security;

alter table public.qpq_tx_tec_backup_20261020_donations enable row level security;

alter table public.qpq_tx_tec_backup_20261020_entities enable row level security;

alter table public.qpq_vote_identity_fix_20261103 enable row level security;

alter table public.relationships enable row level security;

alter table public.relationships_archive_323 enable row level security;

alter table public.relationships_archive_333 enable row level security;

alter table public.schedule_i_staging enable row level security;

alter table public.search_queries enable row level security;

alter table public.sector_page_cache enable row level security;

alter table public.sector_stats_cache enable row level security;

alter table public.security_prices enable row level security;

alter table public.sources enable row level security;

alter table public.stock_holdings enable row level security;

alter table public.stock_holdings_seed_backup enable row level security;

alter table public.trump_inc_cache enable row level security;

alter table public.votes enable row level security;

-- Policies

create policy "Service role full access on _dedup_donor_txn_conflicts" on public._dedup_donor_txn_conflicts as permissive for all to service_role using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "Public read confirmed anomalies" on public.anomalies as permissive for select to anon, authenticated using ((status = ANY (ARRAY['confirmed'::text, 'investigation'::text])));

create policy "Service role full access anomalies" on public.anomalies as permissive for all to service_role using (true) with check (true);

create policy company_context_scores_read on public.company_context_scores as permissive for select to public using (true);

create policy "conduit_committees read" on public.conduit_committees as permissive for select to public using (true);

create policy "Service role full access on cron_cursors" on public.cron_cursors as permissive for all to service_role using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "Service role full access on cron_log" on public.cron_log as permissive for all to service_role using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "public read crypto_anomaly_scores" on public.crypto_anomaly_scores as permissive for select to public using (true);

create policy "service all crypto_anomaly_scores" on public.crypto_anomaly_scores as permissive for all to public using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "public read crypto_asset_links" on public.crypto_asset_links as permissive for select to public using (true);

create policy "service all crypto_asset_links" on public.crypto_asset_links as permissive for all to public using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "public read crypto_policy_events" on public.crypto_policy_events as permissive for select to public using (true);

create policy "service all crypto_policy_events" on public.crypto_policy_events as permissive for all to public using ((auth.role() = 'service_role'::text)) with check ((auth.role() = 'service_role'::text));

create policy "Allow public read access on donations" on public.donations as permissive for select to public using (true);

create policy "Allow service role delete on donations" on public.donations as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on donations" on public.donations as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on donations" on public.donations as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy election_results_public_read on public.election_results as permissive for select to public using (true);

create policy election_results_service_write on public.election_results as permissive for all to public using ((auth.role() = 'service_role'::text));

create policy "employer_giving public read" on public.employer_giving as permissive for select to public using (true);

create policy "Allow public read access on entities" on public.entities as permissive for select to public using (true);

create policy "Allow service role delete on entities" on public.entities as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on entities" on public.entities as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on entities" on public.entities as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "entity_redirects public read" on public.entity_redirects as permissive for select to anon, authenticated using (true);

create policy "Allow public read access on entity_source_links" on public.entity_source_links as permissive for select to public using (true);

create policy "Allow service role delete on entity_source_links" on public.entity_source_links as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on entity_source_links" on public.entity_source_links as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on entity_source_links" on public.entity_source_links as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "featured_stories public read" on public.featured_stories as permissive for select to public using (true);

create policy "featured_stories service delete" on public.featured_stories as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "featured_stories service insert" on public.featured_stories as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "featured_stories service update" on public.featured_stories as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on financial_sector_taxonomy" on public.financial_sector_taxonomy as permissive for select to public using (true);

create policy "Allow service role delete on financial_sector_taxonomy" on public.financial_sector_taxonomy as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on financial_sector_taxonomy" on public.financial_sector_taxonomy as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on financial_sector_taxonomy" on public.financial_sector_taxonomy as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on financial_transactions" on public.financial_transactions as permissive for select to public using (true);

create policy "Allow service role delete on financial_transactions" on public.financial_transactions as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on financial_transactions" on public.financial_transactions as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on financial_transactions" on public.financial_transactions as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on government_contract_actions" on public.government_contract_actions as permissive for select to public using (true);

create policy "Allow service role delete on government_contract_actions" on public.government_contract_actions as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on government_contract_actions" on public.government_contract_actions as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on government_contract_actions" on public.government_contract_actions as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on government_contract_transactions" on public.government_contract_transactions as permissive for select to public using (true);

create policy "Allow public read access on government_contract_years" on public.government_contract_years as permissive for select to public using (true);

create policy "Allow service role delete on government_contract_years" on public.government_contract_years as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on government_contract_years" on public.government_contract_years as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on government_contract_years" on public.government_contract_years as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on government_contracts" on public.government_contracts as permissive for select to public using (true);

create policy "Allow service role delete on government_contracts" on public.government_contracts as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on government_contracts" on public.government_contracts as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on government_contracts" on public.government_contracts as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy homepage_stats_cache_public_read on public.homepage_stats_cache as permissive for select to public using (true);

create policy "Allow public read access on insider_scores" on public.insider_scores as permissive for select to public using (true);

create policy "Allow service role delete on insider_scores" on public.insider_scores as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on insider_scores" on public.insider_scores as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on insider_scores" on public.insider_scores as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on insider_trades" on public.insider_trades as permissive for select to public using (true);

create policy "Allow service role delete on insider_trades" on public.insider_trades as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on insider_trades" on public.insider_trades as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on insider_trades" on public.insider_trades as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Public read published investigations" on public.investigation_drafts as permissive for select to anon, authenticated using ((status = 'published'::text));

create policy "Service role full access investigations" on public.investigation_drafts as permissive for all to service_role using (true) with check (true);

create policy lda_lobbyist_positions_public_read on public.lda_lobbyist_positions as permissive for select to public using (true);

create policy "Public read leaderboard_cache" on public.leaderboard_cache as permissive for select to anon, authenticated using (true);

create policy "leaderboard_panel_cache read" on public.leaderboard_panel_cache as permissive for select to public using (true);

create policy "Public read littlesis_crosswalk_overrides" on public.littlesis_crosswalk_overrides as permissive for select to anon, authenticated using (true);

create policy "Public read littlesis_entities" on public.littlesis_entities as permissive for select to anon, authenticated using (true);

create policy "Public read littlesis_relationships" on public.littlesis_relationships as permissive for select to anon, authenticated using (true);

create policy "Allow public read access on lobbying_filings" on public.lobbying_filings as permissive for select to public using (true);

create policy "Allow service role delete on lobbying_filings" on public.lobbying_filings as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on lobbying_filings" on public.lobbying_filings as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on lobbying_filings" on public.lobbying_filings as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Public read lobbyview_bills" on public.lobbyview_bills as permissive for select to anon, authenticated using (true);

create policy "Public read lobbyview_issues" on public.lobbyview_issues as permissive for select to anon, authenticated using (true);

create policy "Public read lobbyview_lobbyists" on public.lobbyview_lobbyists as permissive for select to anon, authenticated using (true);

create policy lobbyview_manual_links_read on public.lobbyview_manual_links as permissive for select to public using (true);

create policy "Public read lobbyview_reports" on public.lobbyview_reports as permissive for select to anon, authenticated using (true);

create policy "Public read news_articles" on public.news_articles as permissive for select to anon, authenticated using (true);

create policy "Public read access" on public.news_events as permissive for select to public using (true);

create policy "Public read news_watchlist" on public.news_watchlist as permissive for select to anon, authenticated using (true);

create policy "Public read pac_attribution" on public.pac_attribution as permissive for select to public using (true);

create policy "Public read pac_attribution_coverage" on public.pac_attribution_coverage as permissive for select to public using (true);

create policy "Allow public read access on policy_events" on public.policy_events as permissive for select to public using (true);

create policy "Allow service role delete on policy_events" on public.policy_events as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on policy_events" on public.policy_events as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on policy_events" on public.policy_events as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on policy_outcomes" on public.policy_outcomes as permissive for select to public using (true);

create policy "Allow service role delete on policy_outcomes" on public.policy_outcomes as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on policy_outcomes" on public.policy_outcomes as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on policy_outcomes" on public.policy_outcomes as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on policy_positions" on public.policy_positions as permissive for select to public using (true);

create policy "Allow service role delete on policy_positions" on public.policy_positions as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on policy_positions" on public.policy_positions as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on policy_positions" on public.policy_positions as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy qpq_committee_exclusions_read on public.qpq_committee_exclusions as permissive for select to public using (true);

create policy "Allow public read access on relationships" on public.relationships as permissive for select to public using (true);

create policy "Allow service role delete on relationships" on public.relationships as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on relationships" on public.relationships as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on relationships" on public.relationships as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "sector_page_cache read" on public.sector_page_cache as permissive for select to public using (true);

create policy sector_stats_cache_public_read on public.sector_stats_cache as permissive for select to public using (true);

create policy "Allow public read access on security_prices" on public.security_prices as permissive for select to public using (true);

create policy "Allow service role delete on security_prices" on public.security_prices as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on security_prices" on public.security_prices as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on security_prices" on public.security_prices as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on sources" on public.sources as permissive for select to public using (true);

create policy "Allow service role delete on sources" on public.sources as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on sources" on public.sources as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on sources" on public.sources as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "Allow public read access on stock_holdings" on public.stock_holdings as permissive for select to public using (true);

create policy "Allow service role delete on stock_holdings" on public.stock_holdings as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on stock_holdings" on public.stock_holdings as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on stock_holdings" on public.stock_holdings as permissive for update to public using ((auth.role() = 'service_role'::text));

create policy "trump_inc_cache read" on public.trump_inc_cache as permissive for select to public using (true);

create policy "Allow public read access on votes" on public.votes as permissive for select to public using (true);

create policy "Allow service role delete on votes" on public.votes as permissive for delete to public using ((auth.role() = 'service_role'::text));

create policy "Allow service role insert on votes" on public.votes as permissive for insert to public with check ((auth.role() = 'service_role'::text));

create policy "Allow service role update on votes" on public.votes as permissive for update to public using ((auth.role() = 'service_role'::text));

-- Reset default object privileges before applying captured grants

revoke all on table public._dedup_donor_txn_conflicts from public, anon, authenticated, service_role;

revoke all on function public.aggregate_pac_donation_totals(uuid[]) from public, anon, authenticated, service_role;

revoke all on function public.aggregate_pac_donation_totals(uuid[],integer) from public, anon, authenticated, service_role;

revoke all on table public.anomalies from public, anon, authenticated, service_role;

revoke all on function public.anomaly_dedup_key(text,uuid[],uuid[],jsonb) from public, anon, authenticated, service_role;

revoke all on function public.anomaly_severity(numeric) from public, anon, authenticated, service_role;

revoke all on table public.company_context_scores from public, anon, authenticated, service_role;

revoke all on table public.conduit_committees from public, anon, authenticated, service_role;

revoke all on table public.conduit_reingest_targets from public, anon, authenticated, service_role;

revoke all on table public.contract_proximity_company_results from public, anon, authenticated, service_role;

revoke all on table public.contract_proximity_pairs from public, anon, authenticated, service_role;

revoke all on table public.cron_cursors from public, anon, authenticated, service_role;

revoke all on table public.cron_log from public, anon, authenticated, service_role;

revoke all on table public.crypto_anomaly_scores from public, anon, authenticated, service_role;

revoke all on table public.crypto_asset_links from public, anon, authenticated, service_role;

revoke all on table public.crypto_policy_events from public, anon, authenticated, service_role;

revoke all on function public.data_center_payer_family(text) from public, anon, authenticated, service_role;

revoke all on table public.data_center_study_cache from public, anon, authenticated, service_role;

revoke all on table public.dc1_merge_pairs from public, anon, authenticated, service_role;

revoke all on function public.detect_anomalies() from public, anon, authenticated, service_role;

revoke all on table public.donation_traceability from public, anon, authenticated, service_role;

revoke all on table public.donation_traceability_gaps from public, anon, authenticated, service_role;

revoke all on table public.donations from public, anon, authenticated, service_role;

revoke all on table public.donations_dedup_backup_117 from public, anon, authenticated, service_role;

revoke all on table public.donations_superseded from public, anon, authenticated, service_role;

revoke all on function public.donor_concentration_key(text) from public, anon, authenticated, service_role;

revoke all on table public.election_results from public, anon, authenticated, service_role;

revoke all on table public.employer_giving from public, anon, authenticated, service_role;

revoke all on sequence public.employer_giving_id_seq from public, anon, authenticated, service_role;

revoke all on table public.entities from public, anon, authenticated, service_role;

revoke all on table public.entity_profile_stats_cache from public, anon, authenticated, service_role;

revoke all on table public.entity_redirects from public, anon, authenticated, service_role;

revoke all on table public.entity_source_links from public, anon, authenticated, service_role;

revoke all on table public.featured_stories from public, anon, authenticated, service_role;

revoke all on function public.featured_stories_set_updated_at() from public, anon, authenticated, service_role;

revoke all on function public.fec_committee_dedup_pass(boolean) from public, anon, authenticated, service_role;

revoke all on function public.fec_reconciliation_tracked_totals(uuid[],integer) from public, anon, authenticated, service_role;

revoke all on table public.financial_sector_taxonomy from public, anon, authenticated, service_role;

revoke all on table public.financial_transactions from public, anon, authenticated, service_role;

revoke all on table public.financial_transactions_seed_backup from public, anon, authenticated, service_role;

revoke all on function public.get_bill_voter_donors(uuid,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_coalition_stats(uuid[]) from public, anon, authenticated, service_role;

revoke all on function public.get_committee_influence_data() from public, anon, authenticated, service_role;

revoke all on function public.get_compare_entity_metrics(uuid[]) from public, anon, authenticated, service_role;

revoke all on function public.get_cotrading_chance_baseline(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_cotrading_events(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_crypto_influence_chains(numeric) from public, anon, authenticated, service_role;

revoke all on function public.get_crypto_watch_summary() from public, anon, authenticated, service_role;

revoke all on function public.get_data_center_study_compute() from public, anon, authenticated, service_role;

revoke all on function public.get_deregulation_advocates(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_deregulation_rules(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_deregulation_sector_breakdown() from public, anon, authenticated, service_role;

revoke all on function public.get_deregulation_stats() from public, anon, authenticated, service_role;

revoke all on function public.get_election_impact(integer,text,text,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_entity_news(uuid,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_entity_profile_stats(uuid,text) from public, anon, authenticated, service_role;

revoke all on function public.get_entity_profile_stats_cached(uuid,text) from public, anon, authenticated, service_role;

revoke all on function public.get_fara_by_country(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_fara_country(text) from public, anon, authenticated, service_role;

revoke all on function public.get_fara_data() from public, anon, authenticated, service_role;

revoke all on function public.get_fara_index() from public, anon, authenticated, service_role;

revoke all on function public.get_geo_state_totals() from public, anon, authenticated, service_role;

revoke all on function public.get_government_body_connection_counts(uuid) from public, anon, authenticated, service_role;

revoke all on function public.get_hero_donor_cards(uuid[]) from public, anon, authenticated, service_role;

revoke all on function public.get_hero_donor_cycle_cards(uuid[],integer) from public, anon, authenticated, service_role;

revoke all on function public.get_homepage_top_connected(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_homepage_tracked_agencies(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_industry_network(text) from public, anon, authenticated, service_role;

revoke all on function public.get_insider_trading_data() from public, anon, authenticated, service_role;

revoke all on function public.get_insider_trading_index_counts() from public, anon, authenticated, service_role;

revoke all on function public.get_israel_lobby_data() from public, anon, authenticated, service_role;

revoke all on function public.get_lobbying_by_year() from public, anon, authenticated, service_role;

revoke all on function public.get_lobbying_issue_breakdown(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_lobbying_page_stats() from public, anon, authenticated, service_role;

revoke all on function public.get_lobbying_top_firms(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_lobbying_top_spenders(integer,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_member_committee_money(uuid,text) from public, anon, authenticated, service_role;

revoke all on function public.get_most_lobbied_regulations(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_outcome_roll_calls(uuid) from public, anon, authenticated, service_role;

revoke all on function public.get_pac_network_funders(uuid[],integer,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_policy_event_spending(text) from public, anon, authenticated, service_role;

revoke all on function public.get_policy_event_spending_compute(text) from public, anon, authenticated, service_role;

revoke all on function public.get_regulation_lobbying_stats() from public, anon, authenticated, service_role;

revoke all on function public.get_regulation_sector_lobbying() from public, anon, authenticated, service_role;

revoke all on function public.get_regulatory_capture_data() from public, anon, authenticated, service_role;

revoke all on function public.get_revolving_door(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_revolving_door_compute(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_revolving_door_stats() from public, anon, authenticated, service_role;

revoke all on function public.get_revolving_door_stats_compute() from public, anon, authenticated, service_role;

revoke all on function public.get_roll_call_votes(uuid,text,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_sankey_graph(text,text,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_sector_dashboard(text) from public, anon, authenticated, service_role;

revoke all on function public.get_sector_employee_giving(text,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_sector_investigation_stats() from public, anon, authenticated, service_role;

revoke all on function public.get_sector_money_flow(text,integer,text) from public, anon, authenticated, service_role;

revoke all on function public.get_sector_summary() from public, anon, authenticated, service_role;

revoke all on function public.get_sector_top_entities(text,integer) from public, anon, authenticated, service_role;

revoke all on function public.get_think_tank_data() from public, anon, authenticated, service_role;

revoke all on function public.get_think_tank_data_compute() from public, anon, authenticated, service_role;

revoke all on function public.get_token_price_series(text) from public, anon, authenticated, service_role;

revoke all on function public.get_top_connected(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_top_connected_bills(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_top_donors(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_top_pac_spenders(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_top_recipients(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_top_voted_bills(integer) from public, anon, authenticated, service_role;

revoke all on function public.get_tracked_dollar_total() from public, anon, authenticated, service_role;

revoke all on function public.get_trump_inc_data() from public, anon, authenticated, service_role;

revoke all on function public.get_vote_outcomes(integer) from public, anon, authenticated, service_role;

revoke all on table public.government_contract_actions from public, anon, authenticated, service_role;

revoke all on table public.government_contract_transactions from public, anon, authenticated, service_role;

revoke all on table public.government_contract_years from public, anon, authenticated, service_role;

revoke all on table public.government_contracts from public, anon, authenticated, service_role;

revoke all on table public.government_contracts_archive_334 from public, anon, authenticated, service_role;

revoke all on table public.homepage_stats_cache from public, anon, authenticated, service_role;

revoke all on table public.insider_scores from public, anon, authenticated, service_role;

revoke all on table public.insider_trades from public, anon, authenticated, service_role;

revoke all on table public.investigation_drafts from public, anon, authenticated, service_role;

revoke all on function public.is_campaign_committee_name(text) from public, anon, authenticated, service_role;

revoke all on function public.is_joint_fundraising_name(text) from public, anon, authenticated, service_role;

revoke all on table public.jfc256_b_pairs from public, anon, authenticated, service_role;

revoke all on table public.jfc256_committees from public, anon, authenticated, service_role;

revoke all on table public.jfc256_jobs from public, anon, authenticated, service_role;

revoke all on table public.jfc256_lines from public, anon, authenticated, service_role;

revoke all on table public.jfc256_memo_a from public, anon, authenticated, service_role;

revoke all on table public.jfc256_memo_b from public, anon, authenticated, service_role;

revoke all on function public.jfc256_pages(text,integer) from public, anon, authenticated, service_role;

revoke all on table public.jfc256_transfer_jobs from public, anon, authenticated, service_role;

revoke all on table public.jfc256_transfers from public, anon, authenticated, service_role;

revoke all on function public.lda_client_all_issue_spend() from public, anon, authenticated, service_role;

revoke all on function public.lda_covered_position_branch(text) from public, anon, authenticated, service_role;

revoke all on table public.lda_lobbyist_positions from public, anon, authenticated, service_role;

revoke all on table public.lda_sweep_progress from public, anon, authenticated, service_role;

revoke all on table public.leaderboard_cache from public, anon, authenticated, service_role;

revoke all on table public.leaderboard_panel_cache from public, anon, authenticated, service_role;

revoke all on table public.littlesis_crosswalk_overrides from public, anon, authenticated, service_role;

revoke all on table public.littlesis_entities from public, anon, authenticated, service_role;

revoke all on table public.littlesis_entity_map from public, anon, authenticated, service_role;

revoke all on table public.littlesis_relationships from public, anon, authenticated, service_role;

revoke all on table public.lobbying_filings from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_bill_activity from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_bills from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_entity_map from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_issues from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_lobbyists from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_manual_links from public, anon, authenticated, service_role;

revoke all on table public.lobbyview_reports from public, anon, authenticated, service_role;

revoke all on function public.merge_entities(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function public.merge_entity_into(uuid,uuid,text) from public, anon, authenticated, service_role;

revoke all on table public.nc255_lines from public, anon, authenticated, service_role;

revoke all on table public.news_articles from public, anon, authenticated, service_role;

revoke all on table public.news_events from public, anon, authenticated, service_role;

revoke all on table public.news_link_prune_archive from public, anon, authenticated, service_role;

revoke all on sequence public.news_link_prune_archive_id_seq from public, anon, authenticated, service_role;

revoke all on table public.news_watchlist from public, anon, authenticated, service_role;

revoke all on function public.outcome_stance_edges() from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution_conservation_backup_122 from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution_coverage from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution_coverage_backup_122 from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution_summary from public, anon, authenticated, service_role;

revoke all on table public.pac_attribution_underingested_122 from public, anon, authenticated, service_role;

revoke all on table public.page_payload_cache from public, anon, authenticated, service_role;

revoke all on function public.person_display_name(text) from public, anon, authenticated, service_role;

revoke all on function public.person_name_key(text) from public, anon, authenticated, service_role;

revoke all on table public.policy_events from public, anon, authenticated, service_role;

revoke all on table public.policy_outcomes from public, anon, authenticated, service_role;

revoke all on table public.policy_positions from public, anon, authenticated, service_role;

revoke all on function public.qpq_apply_fec_id_plan(text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_apply_memo_back_references(text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_apply_staged_memo_codes(text) from public, anon, authenticated, service_role;

revoke all on table public.qpq_archive_20261023_keyword_lobbied_for from public, anon, authenticated, service_role;

revoke all on table public.qpq_archive_20261023_merge_election_results from public, anon, authenticated, service_role;

revoke all on table public.qpq_committee_exclusions from public, anon, authenticated, service_role;

revoke all on function public.qpq_deregulation_bucket(jsonb,text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_donation_countable(jsonb) from public, anon, authenticated, service_role;

revoke all on function public.qpq_donation_countable(jsonb,text) from public, anon, authenticated, service_role;

revoke all on table public.qpq_fec_id_corrections from public, anon, authenticated, service_role;

revoke all on sequence public.qpq_fec_id_corrections_id_seq from public, anon, authenticated, service_role;

revoke all on table public.qpq_fec_id_plan from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20260923_merge_backup_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20260923_merge_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20260923_merge_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20260923_misattributed_edges_backup from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20260923_wording_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_990_grants_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_agency_types_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_election_relinks from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_elections_backup_election_results from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_fara_country_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_featured_stories_backup_featured_stories from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_fec_principal_designations from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_function_backup from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_ie_support_oppose_backup_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_ie_support_oppose_fec from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_kw_candidates from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merge_er_collisions from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merge_log from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merge_pairs from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_crypto_asset_links from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_election_results from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_entity_source_links from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_lobbying_filings from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_news_watchlist from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_pac_attribution from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_merges_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_newsroom_backup_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_newsroom_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_principal_links from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_rebuild_backup_pac_attribution from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_results_backup_election_results from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_sector_plan from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_sectors_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_state_codes from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_state_name_collisions from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_state_names_backup_election_results from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_tracker_pages_backup_insider_trades from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_tracker_pages_backup_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_20261023_trump_coin_backup_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_322_winred_memo from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_322_winred_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_327_left_in_place from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_327_misattached from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_327_relationships from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_actblue_memo from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_actblue_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_api_memo_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_api_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_capped_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_capped_rows from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_memo_lines from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_memo_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_memo_rows from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_rerun from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_touched from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_touched_api from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_unmatched from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_328_unmatched_recips from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_336_superseded_flag_backup from public, anon, authenticated, service_role;

revoke all on table public.qpq_fix_recon_20261121 from public, anon, authenticated, service_role;

revoke all on function public.qpq_flag_conduit_placeholder_memo_lines(text) from public, anon, authenticated, service_role;

revoke all on table public.qpq_identity_repair_20261020 from public, anon, authenticated, service_role;

revoke all on function public.qpq_is_campaign_committee(text,text,text[],jsonb) from public, anon, authenticated, service_role;

revoke all on table public.qpq_memo_backref_stage from public, anon, authenticated, service_role;

revoke all on table public.qpq_memo_sort_candidates from public, anon, authenticated, service_role;

revoke all on table public.qpq_merge_removed_relationships from public, anon, authenticated, service_role;

revoke all on function public.qpq_move_committee_rows(uuid,uuid,integer[],text,text) from public, anon, authenticated, service_role;

revoke all on table public.qpq_proof_removed_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_repeated_rows_log from public, anon, authenticated, service_role;

revoke all on function public.qpq_repoint_given_rows(uuid,uuid,text[],text,text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_set_aside_early_load_repeats(text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_set_aside_member_rows_repeating_committee(text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_set_aside_repeated_rows(text) from public, anon, authenticated, service_role;

revoke all on function public.qpq_sort_memo_lines(text,boolean) from public, anon, authenticated, service_role;

revoke all on function public.qpq_stage_committee_lines_without_memo_code() from public, anon, authenticated, service_role;

revoke all on function public.qpq_stage_memo_lines_without_back_reference() from public, anon, authenticated, service_role;

revoke all on table public.qpq_tx_tec_backup_20261020_donations from public, anon, authenticated, service_role;

revoke all on table public.qpq_tx_tec_backup_20261020_entities from public, anon, authenticated, service_role;

revoke all on table public.qpq_vote_identity_fix_20261103 from public, anon, authenticated, service_role;

revoke all on function public.refresh_all_stats_caches() from public, anon, authenticated, service_role;

revoke all on function public.refresh_committee_exclusions() from public, anon, authenticated, service_role;

revoke all on function public.refresh_data_center_study_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_entity_profile_stats_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_entity_profile_stats_cache_range(uuid,uuid) from public, anon, authenticated, service_role;

revoke all on function public.refresh_homepage_stats_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_leaderboard_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_leaderboard_panel_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_lobbyview_bill_activity() from public, anon, authenticated, service_role;

revoke all on function public.refresh_page_payload_caches() from public, anon, authenticated, service_role;

revoke all on function public.refresh_policy_event_spending_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_sector_page_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_sector_stats_cache() from public, anon, authenticated, service_role;

revoke all on function public.refresh_trump_inc_cache() from public, anon, authenticated, service_role;

revoke all on function public.regulation_family_key(uuid,jsonb,text) from public, anon, authenticated, service_role;

revoke all on table public.relationships from public, anon, authenticated, service_role;

revoke all on table public.relationships_archive_323 from public, anon, authenticated, service_role;

revoke all on table public.relationships_archive_333 from public, anon, authenticated, service_role;

revoke all on table public.schedule_i_staging from public, anon, authenticated, service_role;

revoke all on table public.search_queries from public, anon, authenticated, service_role;

revoke all on table public.sector_page_cache from public, anon, authenticated, service_role;

revoke all on table public.sector_stats_cache from public, anon, authenticated, service_role;

revoke all on table public.security_prices from public, anon, authenticated, service_role;

revoke all on table public.sources from public, anon, authenticated, service_role;

revoke all on table public.stock_holdings from public, anon, authenticated, service_role;

revoke all on table public.stock_holdings_seed_backup from public, anon, authenticated, service_role;

revoke all on function public.tag_superseded_lda_filings() from public, anon, authenticated, service_role;

revoke all on table public.trump_inc_cache from public, anon, authenticated, service_role;

revoke all on function public.update_littlesis_updated_at() from public, anon, authenticated, service_role;

revoke all on function public.update_updated_at_column() from public, anon, authenticated, service_role;

revoke all on table public.votes from public, anon, authenticated, service_role;

-- Object grants

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public._dedup_donor_txn_conflicts to service_role;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[]) to anon;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[]) to authenticated;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[]) to public;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[]) to service_role;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[],integer) to anon;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[],integer) to authenticated;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[],integer) to public;

grant EXECUTE on function public.aggregate_pac_donation_totals(uuid[],integer) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.anomalies to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.anomalies to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.anomalies to service_role;

grant EXECUTE on function public.anomaly_dedup_key(text,uuid[],uuid[],jsonb) to anon;

grant EXECUTE on function public.anomaly_dedup_key(text,uuid[],uuid[],jsonb) to authenticated;

grant EXECUTE on function public.anomaly_dedup_key(text,uuid[],uuid[],jsonb) to public;

grant EXECUTE on function public.anomaly_dedup_key(text,uuid[],uuid[],jsonb) to service_role;

grant EXECUTE on function public.anomaly_severity(numeric) to anon;

grant EXECUTE on function public.anomaly_severity(numeric) to authenticated;

grant EXECUTE on function public.anomaly_severity(numeric) to public;

grant EXECUTE on function public.anomaly_severity(numeric) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.company_context_scores to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.company_context_scores to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.company_context_scores to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_committees to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_committees to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_committees to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_reingest_targets to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_reingest_targets to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.conduit_reingest_targets to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_company_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_company_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_company_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_pairs to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_pairs to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.contract_proximity_pairs to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.cron_cursors to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.cron_log to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_anomaly_scores to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_anomaly_scores to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_anomaly_scores to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_asset_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_asset_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_asset_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_policy_events to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_policy_events to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.crypto_policy_events to service_role;

grant EXECUTE on function public.data_center_payer_family(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.data_center_study_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.dc1_merge_pairs to service_role;

grant EXECUTE on function public.detect_anomalies() to anon;

grant EXECUTE on function public.detect_anomalies() to authenticated;

grant EXECUTE on function public.detect_anomalies() to public;

grant EXECUTE on function public.detect_anomalies() to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donation_traceability to service_role;

grant SELECT on table public.donation_traceability to anon;

grant SELECT on table public.donation_traceability to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donation_traceability_gaps to service_role;

grant SELECT on table public.donation_traceability_gaps to anon;

grant SELECT on table public.donation_traceability_gaps to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_dedup_backup_117 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_dedup_backup_117 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_dedup_backup_117 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_superseded to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_superseded to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.donations_superseded to service_role;

grant EXECUTE on function public.donor_concentration_key(text) to anon;

grant EXECUTE on function public.donor_concentration_key(text) to authenticated;

grant EXECUTE on function public.donor_concentration_key(text) to public;

grant EXECUTE on function public.donor_concentration_key(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.election_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.election_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.employer_giving to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.employer_giving to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.employer_giving to service_role;

grant SELECT, UPDATE, USAGE on sequence public.employer_giving_id_seq to anon;

grant SELECT, UPDATE, USAGE on sequence public.employer_giving_id_seq to authenticated;

grant SELECT, UPDATE, USAGE on sequence public.employer_giving_id_seq to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_profile_stats_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_profile_stats_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_profile_stats_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_redirects to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_redirects to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_redirects to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_source_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_source_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.entity_source_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.featured_stories to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.featured_stories to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.featured_stories to service_role;

grant EXECUTE on function public.featured_stories_set_updated_at() to anon;

grant EXECUTE on function public.featured_stories_set_updated_at() to authenticated;

grant EXECUTE on function public.featured_stories_set_updated_at() to public;

grant EXECUTE on function public.featured_stories_set_updated_at() to service_role;

grant EXECUTE on function public.fec_committee_dedup_pass(boolean) to anon;

grant EXECUTE on function public.fec_committee_dedup_pass(boolean) to authenticated;

grant EXECUTE on function public.fec_committee_dedup_pass(boolean) to public;

grant EXECUTE on function public.fec_committee_dedup_pass(boolean) to service_role;

grant EXECUTE on function public.fec_reconciliation_tracked_totals(uuid[],integer) to public;

grant EXECUTE on function public.fec_reconciliation_tracked_totals(uuid[],integer) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_sector_taxonomy to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_sector_taxonomy to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_sector_taxonomy to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions_seed_backup to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions_seed_backup to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.financial_transactions_seed_backup to service_role;

grant EXECUTE on function public.get_bill_voter_donors(uuid,integer) to anon;

grant EXECUTE on function public.get_bill_voter_donors(uuid,integer) to authenticated;

grant EXECUTE on function public.get_bill_voter_donors(uuid,integer) to public;

grant EXECUTE on function public.get_bill_voter_donors(uuid,integer) to service_role;

grant EXECUTE on function public.get_coalition_stats(uuid[]) to anon;

grant EXECUTE on function public.get_coalition_stats(uuid[]) to authenticated;

grant EXECUTE on function public.get_coalition_stats(uuid[]) to public;

grant EXECUTE on function public.get_coalition_stats(uuid[]) to service_role;

grant EXECUTE on function public.get_committee_influence_data() to anon;

grant EXECUTE on function public.get_committee_influence_data() to authenticated;

grant EXECUTE on function public.get_committee_influence_data() to public;

grant EXECUTE on function public.get_committee_influence_data() to service_role;

grant EXECUTE on function public.get_compare_entity_metrics(uuid[]) to anon;

grant EXECUTE on function public.get_compare_entity_metrics(uuid[]) to authenticated;

grant EXECUTE on function public.get_compare_entity_metrics(uuid[]) to public;

grant EXECUTE on function public.get_compare_entity_metrics(uuid[]) to service_role;

grant EXECUTE on function public.get_cotrading_chance_baseline(integer) to anon;

grant EXECUTE on function public.get_cotrading_chance_baseline(integer) to authenticated;

grant EXECUTE on function public.get_cotrading_chance_baseline(integer) to public;

grant EXECUTE on function public.get_cotrading_chance_baseline(integer) to service_role;

grant EXECUTE on function public.get_cotrading_events(integer) to anon;

grant EXECUTE on function public.get_cotrading_events(integer) to authenticated;

grant EXECUTE on function public.get_cotrading_events(integer) to public;

grant EXECUTE on function public.get_cotrading_events(integer) to service_role;

grant EXECUTE on function public.get_crypto_influence_chains(numeric) to anon;

grant EXECUTE on function public.get_crypto_influence_chains(numeric) to authenticated;

grant EXECUTE on function public.get_crypto_influence_chains(numeric) to public;

grant EXECUTE on function public.get_crypto_influence_chains(numeric) to service_role;

grant EXECUTE on function public.get_crypto_watch_summary() to anon;

grant EXECUTE on function public.get_crypto_watch_summary() to authenticated;

grant EXECUTE on function public.get_crypto_watch_summary() to public;

grant EXECUTE on function public.get_crypto_watch_summary() to service_role;

grant EXECUTE on function public.get_data_center_study_compute() to service_role;

grant EXECUTE on function public.get_deregulation_advocates(integer) to service_role;

grant EXECUTE on function public.get_deregulation_rules(integer) to service_role;

grant EXECUTE on function public.get_deregulation_sector_breakdown() to service_role;

grant EXECUTE on function public.get_deregulation_stats() to service_role;

grant EXECUTE on function public.get_election_impact(integer,text,text,integer) to anon;

grant EXECUTE on function public.get_election_impact(integer,text,text,integer) to authenticated;

grant EXECUTE on function public.get_election_impact(integer,text,text,integer) to public;

grant EXECUTE on function public.get_election_impact(integer,text,text,integer) to service_role;

grant EXECUTE on function public.get_entity_news(uuid,integer) to anon;

grant EXECUTE on function public.get_entity_news(uuid,integer) to authenticated;

grant EXECUTE on function public.get_entity_news(uuid,integer) to public;

grant EXECUTE on function public.get_entity_news(uuid,integer) to service_role;

grant EXECUTE on function public.get_entity_profile_stats(uuid,text) to anon;

grant EXECUTE on function public.get_entity_profile_stats(uuid,text) to authenticated;

grant EXECUTE on function public.get_entity_profile_stats(uuid,text) to public;

grant EXECUTE on function public.get_entity_profile_stats(uuid,text) to service_role;

grant EXECUTE on function public.get_entity_profile_stats_cached(uuid,text) to anon;

grant EXECUTE on function public.get_entity_profile_stats_cached(uuid,text) to authenticated;

grant EXECUTE on function public.get_entity_profile_stats_cached(uuid,text) to public;

grant EXECUTE on function public.get_entity_profile_stats_cached(uuid,text) to service_role;

grant EXECUTE on function public.get_fara_by_country(integer) to anon;

grant EXECUTE on function public.get_fara_by_country(integer) to authenticated;

grant EXECUTE on function public.get_fara_by_country(integer) to public;

grant EXECUTE on function public.get_fara_by_country(integer) to service_role;

grant EXECUTE on function public.get_fara_country(text) to anon;

grant EXECUTE on function public.get_fara_country(text) to authenticated;

grant EXECUTE on function public.get_fara_country(text) to public;

grant EXECUTE on function public.get_fara_country(text) to service_role;

grant EXECUTE on function public.get_fara_data() to anon;

grant EXECUTE on function public.get_fara_data() to authenticated;

grant EXECUTE on function public.get_fara_data() to public;

grant EXECUTE on function public.get_fara_data() to service_role;

grant EXECUTE on function public.get_fara_index() to anon;

grant EXECUTE on function public.get_fara_index() to authenticated;

grant EXECUTE on function public.get_fara_index() to public;

grant EXECUTE on function public.get_fara_index() to service_role;

grant EXECUTE on function public.get_geo_state_totals() to anon;

grant EXECUTE on function public.get_geo_state_totals() to authenticated;

grant EXECUTE on function public.get_geo_state_totals() to public;

grant EXECUTE on function public.get_geo_state_totals() to service_role;

grant EXECUTE on function public.get_government_body_connection_counts(uuid) to anon;

grant EXECUTE on function public.get_government_body_connection_counts(uuid) to authenticated;

grant EXECUTE on function public.get_government_body_connection_counts(uuid) to public;

grant EXECUTE on function public.get_government_body_connection_counts(uuid) to service_role;

grant EXECUTE on function public.get_hero_donor_cards(uuid[]) to anon;

grant EXECUTE on function public.get_hero_donor_cards(uuid[]) to authenticated;

grant EXECUTE on function public.get_hero_donor_cards(uuid[]) to public;

grant EXECUTE on function public.get_hero_donor_cards(uuid[]) to service_role;

grant EXECUTE on function public.get_hero_donor_cycle_cards(uuid[],integer) to anon;

grant EXECUTE on function public.get_hero_donor_cycle_cards(uuid[],integer) to authenticated;

grant EXECUTE on function public.get_hero_donor_cycle_cards(uuid[],integer) to public;

grant EXECUTE on function public.get_hero_donor_cycle_cards(uuid[],integer) to service_role;

grant EXECUTE on function public.get_homepage_top_connected(integer) to anon;

grant EXECUTE on function public.get_homepage_top_connected(integer) to authenticated;

grant EXECUTE on function public.get_homepage_top_connected(integer) to public;

grant EXECUTE on function public.get_homepage_top_connected(integer) to service_role;

grant EXECUTE on function public.get_homepage_tracked_agencies(integer) to anon;

grant EXECUTE on function public.get_homepage_tracked_agencies(integer) to authenticated;

grant EXECUTE on function public.get_homepage_tracked_agencies(integer) to public;

grant EXECUTE on function public.get_homepage_tracked_agencies(integer) to service_role;

grant EXECUTE on function public.get_industry_network(text) to anon;

grant EXECUTE on function public.get_industry_network(text) to authenticated;

grant EXECUTE on function public.get_industry_network(text) to public;

grant EXECUTE on function public.get_industry_network(text) to service_role;

grant EXECUTE on function public.get_insider_trading_data() to anon;

grant EXECUTE on function public.get_insider_trading_data() to authenticated;

grant EXECUTE on function public.get_insider_trading_data() to public;

grant EXECUTE on function public.get_insider_trading_data() to service_role;

grant EXECUTE on function public.get_insider_trading_index_counts() to anon;

grant EXECUTE on function public.get_insider_trading_index_counts() to authenticated;

grant EXECUTE on function public.get_insider_trading_index_counts() to public;

grant EXECUTE on function public.get_insider_trading_index_counts() to service_role;

grant EXECUTE on function public.get_israel_lobby_data() to anon;

grant EXECUTE on function public.get_israel_lobby_data() to authenticated;

grant EXECUTE on function public.get_israel_lobby_data() to public;

grant EXECUTE on function public.get_israel_lobby_data() to service_role;

grant EXECUTE on function public.get_lobbying_by_year() to service_role;

grant EXECUTE on function public.get_lobbying_issue_breakdown(integer) to service_role;

grant EXECUTE on function public.get_lobbying_page_stats() to service_role;

grant EXECUTE on function public.get_lobbying_top_firms(integer) to service_role;

grant EXECUTE on function public.get_lobbying_top_spenders(integer,integer) to service_role;

grant EXECUTE on function public.get_member_committee_money(uuid,text) to anon;

grant EXECUTE on function public.get_member_committee_money(uuid,text) to authenticated;

grant EXECUTE on function public.get_member_committee_money(uuid,text) to public;

grant EXECUTE on function public.get_member_committee_money(uuid,text) to service_role;

grant EXECUTE on function public.get_most_lobbied_regulations(integer) to service_role;

grant EXECUTE on function public.get_outcome_roll_calls(uuid) to anon;

grant EXECUTE on function public.get_outcome_roll_calls(uuid) to authenticated;

grant EXECUTE on function public.get_outcome_roll_calls(uuid) to public;

grant EXECUTE on function public.get_outcome_roll_calls(uuid) to service_role;

grant EXECUTE on function public.get_pac_network_funders(uuid[],integer,integer) to anon;

grant EXECUTE on function public.get_pac_network_funders(uuid[],integer,integer) to authenticated;

grant EXECUTE on function public.get_pac_network_funders(uuid[],integer,integer) to public;

grant EXECUTE on function public.get_pac_network_funders(uuid[],integer,integer) to service_role;

grant EXECUTE on function public.get_policy_event_spending(text) to anon;

grant EXECUTE on function public.get_policy_event_spending(text) to authenticated;

grant EXECUTE on function public.get_policy_event_spending(text) to public;

grant EXECUTE on function public.get_policy_event_spending(text) to service_role;

grant EXECUTE on function public.get_policy_event_spending_compute(text) to service_role;

grant EXECUTE on function public.get_regulation_lobbying_stats() to service_role;

grant EXECUTE on function public.get_regulation_sector_lobbying() to service_role;

grant EXECUTE on function public.get_regulatory_capture_data() to anon;

grant EXECUTE on function public.get_regulatory_capture_data() to authenticated;

grant EXECUTE on function public.get_regulatory_capture_data() to public;

grant EXECUTE on function public.get_regulatory_capture_data() to service_role;

grant EXECUTE on function public.get_revolving_door(integer) to anon;

grant EXECUTE on function public.get_revolving_door(integer) to authenticated;

grant EXECUTE on function public.get_revolving_door(integer) to public;

grant EXECUTE on function public.get_revolving_door(integer) to service_role;

grant EXECUTE on function public.get_revolving_door_compute(integer) to service_role;

grant EXECUTE on function public.get_revolving_door_stats() to anon;

grant EXECUTE on function public.get_revolving_door_stats() to authenticated;

grant EXECUTE on function public.get_revolving_door_stats() to public;

grant EXECUTE on function public.get_revolving_door_stats() to service_role;

grant EXECUTE on function public.get_revolving_door_stats_compute() to service_role;

grant EXECUTE on function public.get_roll_call_votes(uuid,text,integer) to anon;

grant EXECUTE on function public.get_roll_call_votes(uuid,text,integer) to authenticated;

grant EXECUTE on function public.get_roll_call_votes(uuid,text,integer) to public;

grant EXECUTE on function public.get_roll_call_votes(uuid,text,integer) to service_role;

grant EXECUTE on function public.get_sankey_graph(text,text,integer) to anon;

grant EXECUTE on function public.get_sankey_graph(text,text,integer) to authenticated;

grant EXECUTE on function public.get_sankey_graph(text,text,integer) to public;

grant EXECUTE on function public.get_sankey_graph(text,text,integer) to service_role;

grant EXECUTE on function public.get_sector_dashboard(text) to anon;

grant EXECUTE on function public.get_sector_dashboard(text) to authenticated;

grant EXECUTE on function public.get_sector_dashboard(text) to public;

grant EXECUTE on function public.get_sector_dashboard(text) to service_role;

grant EXECUTE on function public.get_sector_employee_giving(text,integer) to service_role;

grant EXECUTE on function public.get_sector_investigation_stats() to anon;

grant EXECUTE on function public.get_sector_investigation_stats() to authenticated;

grant EXECUTE on function public.get_sector_investigation_stats() to public;

grant EXECUTE on function public.get_sector_investigation_stats() to service_role;

grant EXECUTE on function public.get_sector_money_flow(text,integer,text) to service_role;

grant EXECUTE on function public.get_sector_summary() to anon;

grant EXECUTE on function public.get_sector_summary() to authenticated;

grant EXECUTE on function public.get_sector_summary() to public;

grant EXECUTE on function public.get_sector_summary() to service_role;

grant EXECUTE on function public.get_sector_top_entities(text,integer) to anon;

grant EXECUTE on function public.get_sector_top_entities(text,integer) to authenticated;

grant EXECUTE on function public.get_sector_top_entities(text,integer) to public;

grant EXECUTE on function public.get_sector_top_entities(text,integer) to service_role;

grant EXECUTE on function public.get_think_tank_data() to anon;

grant EXECUTE on function public.get_think_tank_data() to authenticated;

grant EXECUTE on function public.get_think_tank_data() to public;

grant EXECUTE on function public.get_think_tank_data() to service_role;

grant EXECUTE on function public.get_think_tank_data_compute() to service_role;

grant EXECUTE on function public.get_token_price_series(text) to anon;

grant EXECUTE on function public.get_token_price_series(text) to authenticated;

grant EXECUTE on function public.get_token_price_series(text) to public;

grant EXECUTE on function public.get_token_price_series(text) to service_role;

grant EXECUTE on function public.get_top_connected(integer) to anon;

grant EXECUTE on function public.get_top_connected(integer) to authenticated;

grant EXECUTE on function public.get_top_connected(integer) to public;

grant EXECUTE on function public.get_top_connected(integer) to service_role;

grant EXECUTE on function public.get_top_connected_bills(integer) to anon;

grant EXECUTE on function public.get_top_connected_bills(integer) to authenticated;

grant EXECUTE on function public.get_top_connected_bills(integer) to public;

grant EXECUTE on function public.get_top_connected_bills(integer) to service_role;

grant EXECUTE on function public.get_top_donors(integer) to anon;

grant EXECUTE on function public.get_top_donors(integer) to authenticated;

grant EXECUTE on function public.get_top_donors(integer) to public;

grant EXECUTE on function public.get_top_donors(integer) to service_role;

grant EXECUTE on function public.get_top_pac_spenders(integer) to anon;

grant EXECUTE on function public.get_top_pac_spenders(integer) to authenticated;

grant EXECUTE on function public.get_top_pac_spenders(integer) to public;

grant EXECUTE on function public.get_top_pac_spenders(integer) to service_role;

grant EXECUTE on function public.get_top_recipients(integer) to anon;

grant EXECUTE on function public.get_top_recipients(integer) to authenticated;

grant EXECUTE on function public.get_top_recipients(integer) to public;

grant EXECUTE on function public.get_top_recipients(integer) to service_role;

grant EXECUTE on function public.get_top_voted_bills(integer) to anon;

grant EXECUTE on function public.get_top_voted_bills(integer) to authenticated;

grant EXECUTE on function public.get_top_voted_bills(integer) to public;

grant EXECUTE on function public.get_top_voted_bills(integer) to service_role;

grant EXECUTE on function public.get_tracked_dollar_total() to anon;

grant EXECUTE on function public.get_tracked_dollar_total() to authenticated;

grant EXECUTE on function public.get_tracked_dollar_total() to public;

grant EXECUTE on function public.get_tracked_dollar_total() to service_role;

grant EXECUTE on function public.get_trump_inc_data() to anon;

grant EXECUTE on function public.get_trump_inc_data() to authenticated;

grant EXECUTE on function public.get_trump_inc_data() to public;

grant EXECUTE on function public.get_trump_inc_data() to service_role;

grant EXECUTE on function public.get_vote_outcomes(integer) to anon;

grant EXECUTE on function public.get_vote_outcomes(integer) to authenticated;

grant EXECUTE on function public.get_vote_outcomes(integer) to public;

grant EXECUTE on function public.get_vote_outcomes(integer) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_actions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_actions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_actions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_transactions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_transactions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_transactions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_years to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_years to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contract_years to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts_archive_334 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts_archive_334 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.government_contracts_archive_334 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.homepage_stats_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.homepage_stats_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.homepage_stats_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_scores to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_scores to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_scores to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_trades to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_trades to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.insider_trades to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.investigation_drafts to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.investigation_drafts to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.investigation_drafts to service_role;

grant EXECUTE on function public.is_campaign_committee_name(text) to anon;

grant EXECUTE on function public.is_campaign_committee_name(text) to authenticated;

grant EXECUTE on function public.is_campaign_committee_name(text) to public;

grant EXECUTE on function public.is_campaign_committee_name(text) to service_role;

grant EXECUTE on function public.is_joint_fundraising_name(text) to anon;

grant EXECUTE on function public.is_joint_fundraising_name(text) to authenticated;

grant EXECUTE on function public.is_joint_fundraising_name(text) to public;

grant EXECUTE on function public.is_joint_fundraising_name(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_b_pairs to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_b_pairs to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_b_pairs to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_committees to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_committees to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_committees to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_jobs to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_jobs to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_jobs to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_lines to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_lines to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_lines to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_a to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_a to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_a to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_b to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_b to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_memo_b to service_role;

grant EXECUTE on function public.jfc256_pages(text,integer) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfer_jobs to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfer_jobs to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfer_jobs to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfers to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfers to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.jfc256_transfers to service_role;

grant EXECUTE on function public.lda_client_all_issue_spend() to service_role;

grant EXECUTE on function public.lda_covered_position_branch(text) to anon;

grant EXECUTE on function public.lda_covered_position_branch(text) to authenticated;

grant EXECUTE on function public.lda_covered_position_branch(text) to public;

grant EXECUTE on function public.lda_covered_position_branch(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_lobbyist_positions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_lobbyist_positions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_lobbyist_positions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_sweep_progress to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_sweep_progress to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lda_sweep_progress to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.leaderboard_cache to service_role;

grant SELECT on table public.leaderboard_cache to anon;

grant SELECT on table public.leaderboard_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.leaderboard_panel_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.leaderboard_panel_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.leaderboard_panel_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_crosswalk_overrides to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_crosswalk_overrides to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_crosswalk_overrides to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_entity_map to service_role;

grant SELECT on table public.littlesis_entity_map to anon;

grant SELECT on table public.littlesis_entity_map to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.littlesis_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbying_filings to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbying_filings to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbying_filings to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_bill_activity to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_bills to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_bills to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_bills to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_entity_map to service_role;

grant SELECT on table public.lobbyview_entity_map to anon;

grant SELECT on table public.lobbyview_entity_map to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_issues to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_issues to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_issues to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_lobbyists to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_lobbyists to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_lobbyists to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_manual_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_manual_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_manual_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_reports to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_reports to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.lobbyview_reports to service_role;

grant EXECUTE on function public.merge_entities(uuid,uuid) to anon;

grant EXECUTE on function public.merge_entities(uuid,uuid) to authenticated;

grant EXECUTE on function public.merge_entities(uuid,uuid) to public;

grant EXECUTE on function public.merge_entities(uuid,uuid) to service_role;

grant EXECUTE on function public.merge_entity_into(uuid,uuid,text) to anon;

grant EXECUTE on function public.merge_entity_into(uuid,uuid,text) to authenticated;

grant EXECUTE on function public.merge_entity_into(uuid,uuid,text) to public;

grant EXECUTE on function public.merge_entity_into(uuid,uuid,text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.nc255_lines to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.nc255_lines to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.nc255_lines to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_articles to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_articles to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_articles to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_events to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_events to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_events to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_link_prune_archive to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_link_prune_archive to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_link_prune_archive to service_role;

grant SELECT, UPDATE, USAGE on sequence public.news_link_prune_archive_id_seq to anon;

grant SELECT, UPDATE, USAGE on sequence public.news_link_prune_archive_id_seq to authenticated;

grant SELECT, UPDATE, USAGE on sequence public.news_link_prune_archive_id_seq to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_watchlist to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_watchlist to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.news_watchlist to service_role;

grant EXECUTE on function public.outcome_stance_edges() to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_conservation_backup_122 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_conservation_backup_122 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_conservation_backup_122 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage_backup_122 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage_backup_122 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_coverage_backup_122 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_summary to service_role;

grant SELECT on table public.pac_attribution_summary to anon;

grant SELECT on table public.pac_attribution_summary to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_underingested_122 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_underingested_122 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.pac_attribution_underingested_122 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.page_payload_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.page_payload_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.page_payload_cache to service_role;

grant EXECUTE on function public.person_display_name(text) to anon;

grant EXECUTE on function public.person_display_name(text) to authenticated;

grant EXECUTE on function public.person_display_name(text) to public;

grant EXECUTE on function public.person_display_name(text) to service_role;

grant EXECUTE on function public.person_name_key(text) to anon;

grant EXECUTE on function public.person_name_key(text) to authenticated;

grant EXECUTE on function public.person_name_key(text) to public;

grant EXECUTE on function public.person_name_key(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_events to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_events to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_events to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_outcomes to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_outcomes to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_outcomes to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_positions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_positions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.policy_positions to service_role;

grant EXECUTE on function public.qpq_apply_fec_id_plan(text) to service_role;

grant EXECUTE on function public.qpq_apply_memo_back_references(text) to service_role;

grant EXECUTE on function public.qpq_apply_staged_memo_codes(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_keyword_lobbied_for to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_keyword_lobbied_for to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_keyword_lobbied_for to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_merge_election_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_merge_election_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_archive_20261023_merge_election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_committee_exclusions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_committee_exclusions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_committee_exclusions to service_role;

grant EXECUTE on function public.qpq_deregulation_bucket(jsonb,text) to service_role;

grant EXECUTE on function public.qpq_donation_countable(jsonb) to anon;

grant EXECUTE on function public.qpq_donation_countable(jsonb) to authenticated;

grant EXECUTE on function public.qpq_donation_countable(jsonb) to public;

grant EXECUTE on function public.qpq_donation_countable(jsonb) to service_role;

grant EXECUTE on function public.qpq_donation_countable(jsonb,text) to anon;

grant EXECUTE on function public.qpq_donation_countable(jsonb,text) to authenticated;

grant EXECUTE on function public.qpq_donation_countable(jsonb,text) to public;

grant EXECUTE on function public.qpq_donation_countable(jsonb,text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_corrections to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_corrections to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_corrections to service_role;

grant SELECT, UPDATE, USAGE on sequence public.qpq_fec_id_corrections_id_seq to anon;

grant SELECT, UPDATE, USAGE on sequence public.qpq_fec_id_corrections_id_seq to authenticated;

grant SELECT, UPDATE, USAGE on sequence public.qpq_fec_id_corrections_id_seq to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_plan to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_plan to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fec_id_plan to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_donations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_donations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_merge_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_misattributed_edges_backup to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_misattributed_edges_backup to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_misattributed_edges_backup to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_wording_backup_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_wording_backup_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20260923_wording_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_990_grants_backup_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_990_grants_backup_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_990_grants_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_agency_types_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_agency_types_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_agency_types_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_election_relinks to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_election_relinks to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_election_relinks to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_elections_backup_election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fara_country_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fara_country_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fara_country_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_featured_stories_backup_featured_stories to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_featured_stories_backup_featured_stories to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_featured_stories_backup_featured_stories to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fec_principal_designations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fec_principal_designations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_fec_principal_designations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_function_backup to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_function_backup to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_function_backup to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_backup_donations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_backup_donations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_backup_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_fec to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_fec to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_ie_support_oppose_fec to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_kw_candidates to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_kw_candidates to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_kw_candidates to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_er_collisions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_er_collisions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_er_collisions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_log to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_log to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_log to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_pairs to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_pairs to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merge_pairs to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_crypto_asset_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_crypto_asset_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_crypto_asset_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_donations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_donations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_election_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_election_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entity_source_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entity_source_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_entity_source_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_lobbying_filings to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_lobbying_filings to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_lobbying_filings to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_news_watchlist to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_news_watchlist to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_news_watchlist to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_pac_attribution to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_pac_attribution to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_pac_attribution to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_merges_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_newsroom_backup_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_newsroom_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_principal_links to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_principal_links to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_principal_links to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_rebuild_backup_pac_attribution to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_rebuild_backup_pac_attribution to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_rebuild_backup_pac_attribution to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_results_backup_election_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_results_backup_election_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_results_backup_election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_scorer_backup_crypto_anomaly_scores to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sector_plan to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sector_plan to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sector_plan to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sectors_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sectors_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_sectors_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_codes to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_codes to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_codes to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_name_collisions to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_name_collisions to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_name_collisions to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_names_backup_election_results to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_names_backup_election_results to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_state_names_backup_election_results to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_tracker_pages_backup_insider_trades to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_tracker_pages_backup_policy_outcomes to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_tracker_pages_backup_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_trump_coin_backup_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_trump_coin_backup_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_20261023_trump_coin_backup_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_322_winred_memo to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_322_winred_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_327_left_in_place to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_327_misattached to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_327_relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_actblue_memo to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_actblue_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_api_memo_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_api_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_capped_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_capped_rows to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_memo_lines to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_memo_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_memo_rows to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_rerun to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_touched to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_touched_api to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_unmatched to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_328_unmatched_recips to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_336_superseded_flag_backup to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_336_superseded_flag_backup to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_336_superseded_flag_backup to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_recon_20261121 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_recon_20261121 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_fix_recon_20261121 to service_role;

grant EXECUTE on function public.qpq_flag_conduit_placeholder_memo_lines(text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_identity_repair_20261020 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_identity_repair_20261020 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_identity_repair_20261020 to service_role;

grant EXECUTE on function public.qpq_is_campaign_committee(text,text,text[],jsonb) to anon;

grant EXECUTE on function public.qpq_is_campaign_committee(text,text,text[],jsonb) to authenticated;

grant EXECUTE on function public.qpq_is_campaign_committee(text,text,text[],jsonb) to public;

grant EXECUTE on function public.qpq_is_campaign_committee(text,text,text[],jsonb) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_backref_stage to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_backref_stage to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_backref_stage to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_sort_candidates to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_sort_candidates to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_memo_sort_candidates to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_merge_removed_relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_merge_removed_relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_merge_removed_relationships to service_role;

grant EXECUTE on function public.qpq_move_committee_rows(uuid,uuid,integer[],text,text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_proof_removed_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_repeated_rows_log to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_repeated_rows_log to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_repeated_rows_log to service_role;

grant EXECUTE on function public.qpq_repoint_given_rows(uuid,uuid,text[],text,text) to service_role;

grant EXECUTE on function public.qpq_set_aside_early_load_repeats(text) to service_role;

grant EXECUTE on function public.qpq_set_aside_member_rows_repeating_committee(text) to service_role;

grant EXECUTE on function public.qpq_set_aside_repeated_rows(text) to service_role;

grant EXECUTE on function public.qpq_sort_memo_lines(text,boolean) to service_role;

grant EXECUTE on function public.qpq_stage_committee_lines_without_memo_code() to service_role;

grant EXECUTE on function public.qpq_stage_memo_lines_without_back_reference() to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_donations to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_donations to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_donations to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_entities to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_entities to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_tx_tec_backup_20261020_entities to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.qpq_vote_identity_fix_20261103 to service_role;

grant EXECUTE on function public.refresh_all_stats_caches() to service_role;

grant EXECUTE on function public.refresh_committee_exclusions() to service_role;

grant EXECUTE on function public.refresh_data_center_study_cache() to service_role;

grant EXECUTE on function public.refresh_entity_profile_stats_cache() to service_role;

grant EXECUTE on function public.refresh_entity_profile_stats_cache_range(uuid,uuid) to service_role;

grant EXECUTE on function public.refresh_homepage_stats_cache() to service_role;

grant EXECUTE on function public.refresh_leaderboard_cache() to service_role;

grant EXECUTE on function public.refresh_leaderboard_panel_cache() to service_role;

grant EXECUTE on function public.refresh_lobbyview_bill_activity() to service_role;

grant EXECUTE on function public.refresh_page_payload_caches() to service_role;

grant EXECUTE on function public.refresh_policy_event_spending_cache() to service_role;

grant EXECUTE on function public.refresh_sector_page_cache() to service_role;

grant EXECUTE on function public.refresh_sector_stats_cache() to service_role;

grant EXECUTE on function public.refresh_trump_inc_cache() to service_role;

grant EXECUTE on function public.regulation_family_key(uuid,jsonb,text) to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships_archive_323 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships_archive_333 to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships_archive_333 to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.relationships_archive_333 to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.schedule_i_staging to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.schedule_i_staging to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.schedule_i_staging to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.search_queries to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.search_queries to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.search_queries to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_page_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_page_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_page_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_stats_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_stats_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sector_stats_cache to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.security_prices to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.security_prices to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.security_prices to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sources to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sources to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.sources to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings_seed_backup to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings_seed_backup to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.stock_holdings_seed_backup to service_role;

grant EXECUTE on function public.tag_superseded_lda_filings() to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.trump_inc_cache to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.trump_inc_cache to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.trump_inc_cache to service_role;

grant EXECUTE on function public.update_littlesis_updated_at() to anon;

grant EXECUTE on function public.update_littlesis_updated_at() to authenticated;

grant EXECUTE on function public.update_littlesis_updated_at() to public;

grant EXECUTE on function public.update_littlesis_updated_at() to service_role;

grant EXECUTE on function public.update_updated_at_column() to anon;

grant EXECUTE on function public.update_updated_at_column() to authenticated;

grant EXECUTE on function public.update_updated_at_column() to public;

grant EXECUTE on function public.update_updated_at_column() to service_role;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.votes to anon;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.votes to authenticated;

grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.votes to service_role;

-- Seed only the derived cache so prerendered pages can read an empty study.
reset check_function_bodies;
select public.refresh_data_center_study_cache();
