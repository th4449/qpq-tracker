-- 302_revoke_public_execute_on_refresh_functions.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql
--
-- Migrations 293 and 296 created two cache-rewriting functions. In this
-- schema a new function is executable by PUBLIC (and so by the anon and
-- authenticated API roles) unless revoked, and the migrations only added
-- grants. refresh_committee_exclusions() is SECURITY DEFINER and rewrites
-- qpq_committee_exclusions (about 57 s); refresh_entity_profile_stats_cache_range()
-- runs with statement_timeout 0 and rewrites cache rows. Either could have
-- been triggered by any visitor through the REST API. Every other refresh
-- function was already limited to postgres and service_role; these now match.
--
-- Checked after applying: anon and authenticated have no EXECUTE on
-- refresh_committee_exclusions, refresh_entity_profile_stats_cache_range,
-- refresh_entity_profile_stats_cache, refresh_sector_page_cache,
-- refresh_policy_event_spending_cache or refresh_homepage_stats_cache;
-- service_role has EXECUTE on all six.
--
-- Also checked: write policies on entities, donations and relationships
-- require auth.role() = 'service_role', so the older non-definer helpers
-- that anon can execute (merge_entities, merge_entity_into,
-- detect_anomalies) cannot write through the anon role.

revoke execute on function public.refresh_committee_exclusions() from public, anon, authenticated;
revoke execute on function public.refresh_entity_profile_stats_cache_range(uuid, uuid) from public, anon, authenticated;
