-- 159_lobbying_issue_area_codes_gin_index.sql
--
-- lobbying_filings.issue_area_codes (text[]) is filtered with the array
-- overlap operator in two places and has never had a GIN index:
--
--   * get_policy_event_spending_compute()'s win_lob CTE (the nightly
--     refresh_policy_event_spending_cache pass from migration 151; the
--     request-path get_policy_event_spending() reads the cache instead)
--   * getTopLobbyingClients() in src/lib/queries/policy-events.ts, which
--     runs on every /policy/[slug] request: .overlaps("issue_area_codes", codes)
--
-- Every other array column queried this way already has one — sectors
-- (idx_entities_sectors), financial_sector_taxonomy.entity_sector_slugs /
-- naics_codes, donations/lobbying_filings.financial_sector_tags,
-- policy_events.taxonomy_slugs — this column was missed. At 56,052 rows
-- (2026-09-12) the sequential scan is milliseconds on an idle database, so
-- this is not what caused the 2026-09-09 5xx spike (that was database
-- saturation, see the commit); it removes one avoidable scan from a hot
-- request path and from the nightly cache pass on a Micro instance.
--
-- Idempotent (IF NOT EXISTS), safe to run more than once.

create index if not exists idx_lobbying_filings_issue_area_codes
  on lobbying_filings using gin (issue_area_codes);
