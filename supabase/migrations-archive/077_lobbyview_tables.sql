-- 077_lobbyview_tables.sql
-- Creates tables for LobbyView lobbying dataset integration.
-- LobbyView (lobbyview.org) is an MIT/NSF-funded project providing
-- comprehensive federal lobbying data under CC-BY-4.0.
--
-- Four new tables mirror LobbyView's CSV datasets:
--   lobbyview_reports  — one row per LD-1/LD-2 filing
--   lobbyview_bills    — lobbying activity linked to specific bills
--   lobbyview_lobbyists — lobbyist-level data with revolving door flags
--   lobbyview_issues   — issue-level lobbying activity
--
-- Run: npx supabase migration up

-- ---------------------------------------------------------------
-- 1. lobbyview_reports — core filing data
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lobbyview_reports (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  report_uuid     TEXT UNIQUE NOT NULL,
  registrant_name TEXT NOT NULL,
  registrant_id   TEXT,
  client_name     TEXT NOT NULL,
  client_id       TEXT,
  income          NUMERIC(14,2),
  expenses        NUMERIC(14,2),
  filing_year     INTEGER NOT NULL,
  filing_period   TEXT,
  is_amendment    BOOLEAN DEFAULT false,
  filing_type     TEXT,
  government_entities TEXT[],
  imported_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lv_reports_client
  ON lobbyview_reports (client_id);
CREATE INDEX IF NOT EXISTS idx_lv_reports_registrant
  ON lobbyview_reports (registrant_id);
CREATE INDEX IF NOT EXISTS idx_lv_reports_year
  ON lobbyview_reports (filing_year);
CREATE INDEX IF NOT EXISTS idx_lv_reports_client_name_trgm
  ON lobbyview_reports USING gin (client_name gin_trgm_ops);

-- ---------------------------------------------------------------
-- 2. lobbyview_bills — lobbying linked to congressional bills
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lobbyview_bills (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  report_uuid     TEXT NOT NULL REFERENCES lobbyview_reports(report_uuid)
                  ON DELETE CASCADE,
  bill_number     TEXT NOT NULL,
  congress_number INTEGER NOT NULL,
  client_name     TEXT,
  registrant_name TEXT,
  imported_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lv_bills_bill
  ON lobbyview_bills (bill_number, congress_number);
CREATE INDEX IF NOT EXISTS idx_lv_bills_report
  ON lobbyview_bills (report_uuid);

-- ---------------------------------------------------------------
-- 3. lobbyview_lobbyists — lobbyist data with revolving door flags
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lobbyview_lobbyists (
  id                UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  lobbyist_id       TEXT,
  lobbyist_name     TEXT NOT NULL,
  report_uuid       TEXT REFERENCES lobbyview_reports(report_uuid)
                    ON DELETE CASCADE,
  registrant_id     TEXT,
  registrant_name   TEXT,
  government_entity TEXT,
  covered_position  TEXT,
  is_former_official BOOLEAN DEFAULT false,
  imported_at       TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lv_lobbyists_name_trgm
  ON lobbyview_lobbyists USING gin (lobbyist_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_lv_lobbyists_govt
  ON lobbyview_lobbyists (government_entity);
CREATE INDEX IF NOT EXISTS idx_lv_lobbyists_former
  ON lobbyview_lobbyists (is_former_official) WHERE is_former_official = true;

-- ---------------------------------------------------------------
-- 4. lobbyview_issues — issue-level lobbying activity
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lobbyview_issues (
  id                  UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  report_uuid         TEXT NOT NULL REFERENCES lobbyview_reports(report_uuid)
                      ON DELETE CASCADE,
  general_issue_code  TEXT NOT NULL,
  specific_issue      TEXT,
  imported_at         TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lv_issues_code
  ON lobbyview_issues (general_issue_code);
CREATE INDEX IF NOT EXISTS idx_lv_issues_report
  ON lobbyview_issues (report_uuid);

-- ---------------------------------------------------------------
-- 5. RLS policies — read-only for anon, full for service role
-- ---------------------------------------------------------------
ALTER TABLE lobbyview_reports  ENABLE ROW LEVEL SECURITY;
ALTER TABLE lobbyview_bills    ENABLE ROW LEVEL SECURITY;
ALTER TABLE lobbyview_lobbyists ENABLE ROW LEVEL SECURITY;
ALTER TABLE lobbyview_issues   ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read lobbyview_reports"
  ON lobbyview_reports FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read lobbyview_bills"
  ON lobbyview_bills FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read lobbyview_lobbyists"
  ON lobbyview_lobbyists FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read lobbyview_issues"
  ON lobbyview_issues FOR SELECT TO anon, authenticated
  USING (true);

-- Service role bypasses RLS, so no insert/update policies needed.

-- ---------------------------------------------------------------
-- 6. Mapping view — connects LobbyView clients to QPQ entities
-- ---------------------------------------------------------------
CREATE OR REPLACE VIEW lobbyview_entity_map AS
SELECT
  e.id AS entity_id,
  e.name AS entity_name,
  e.type AS entity_type,
  lr.client_id AS lobbyview_client_id,
  lr.client_name AS lobbyview_client_name,
  similarity(e.name, lr.client_name) AS name_similarity,
  COUNT(DISTINCT lr.report_uuid) AS report_count,
  SUM(COALESCE(lr.income, 0)) AS total_lobbying_income
FROM entities e
JOIN lobbyview_reports lr
  ON similarity(e.name, lr.client_name) > 0.6
WHERE e.type IN ('organization', 'pac')
GROUP BY e.id, e.name, e.type, lr.client_id, lr.client_name
ORDER BY name_similarity DESC;

COMMENT ON VIEW lobbyview_entity_map IS
  'Fuzzy-matches QPQ entities to LobbyView lobbying clients. '
  'Used by the ingestion pipeline to link lobbying data to existing entities.';
