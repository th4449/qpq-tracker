-- 079_anomalies_table.sql
-- Automated anomaly detection system for QPQ Tracker.
-- Stores flagged patterns found by five detection algorithms that run
-- on a daily cron schedule. Each anomaly links back to the entities,
-- donations, or relationships that triggered the flag.
--
-- Five algorithm types:
--   donation_spike        — sudden increase in donation volume to an entity
--   revolving_door        — entity moved between regulator and regulated
--   vote_donation_corr    — voting pattern correlates with donor interests
--   lobbying_outcome      — lobbying spend aligns with favorable outcomes
--   sector_concentration  — entity receives disproportionate share from one sector

-- ---------------------------------------------------------------
-- 1. anomalies table
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS anomalies (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  algorithm       TEXT NOT NULL CHECK (algorithm IN (
                    'donation_spike',
                    'revolving_door',
                    'vote_donation_corr',
                    'lobbying_outcome',
                    'sector_concentration'
                  )),
  severity        TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  title           TEXT NOT NULL,
  description     TEXT,
  entity_ids      UUID[] DEFAULT '{}',
  donation_ids    UUID[] DEFAULT '{}',
  relationship_ids UUID[] DEFAULT '{}',
  outcome_ids     UUID[] DEFAULT '{}',
  score           NUMERIC(8,4) DEFAULT 0,
  metadata        JSONB DEFAULT '{}',
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'confirmed', 'dismissed', 'investigation')),
  investigation_draft_id UUID,
  detected_at     TIMESTAMPTZ DEFAULT now(),
  reviewed_at     TIMESTAMPTZ,
  reviewed_by     TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- ---------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_anomalies_algorithm
  ON anomalies (algorithm);
CREATE INDEX IF NOT EXISTS idx_anomalies_severity
  ON anomalies (severity);
CREATE INDEX IF NOT EXISTS idx_anomalies_status
  ON anomalies (status);
CREATE INDEX IF NOT EXISTS idx_anomalies_detected
  ON anomalies (detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomalies_entity_ids
  ON anomalies USING gin (entity_ids);
CREATE INDEX IF NOT EXISTS idx_anomalies_score
  ON anomalies (score DESC);

-- Composite index for dashboard queries (new anomalies by severity)
CREATE INDEX IF NOT EXISTS idx_anomalies_status_severity
  ON anomalies (status, severity, detected_at DESC);

-- ---------------------------------------------------------------
-- 3. RLS policies
-- ---------------------------------------------------------------
ALTER TABLE anomalies ENABLE ROW LEVEL SECURITY;

-- Public can read confirmed anomalies (those validated by editorial review)
CREATE POLICY "Public read confirmed anomalies"
  ON anomalies FOR SELECT TO anon, authenticated
  USING (status IN ('confirmed', 'investigation'));

-- Service role has full access (used by cron jobs and admin)
CREATE POLICY "Service role full access anomalies"
  ON anomalies FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------
-- 4. Investigation drafts table (lightweight, for Section 2 prep)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS investigation_drafts (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title           TEXT NOT NULL,
  slug            TEXT UNIQUE,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'legal_review', 'published', 'archived')),
  anomaly_ids     UUID[] DEFAULT '{}',
  entity_ids      UUID[] DEFAULT '{}',
  summary         TEXT,
  methodology     TEXT,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_investigation_drafts_status
  ON investigation_drafts (status);
CREATE INDEX IF NOT EXISTS idx_investigation_drafts_slug
  ON investigation_drafts (slug);

ALTER TABLE investigation_drafts ENABLE ROW LEVEL SECURITY;

-- Only published investigations are publicly visible
CREATE POLICY "Public read published investigations"
  ON investigation_drafts FOR SELECT TO anon, authenticated
  USING (status = 'published');

CREATE POLICY "Service role full access investigations"
  ON investigation_drafts FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------
-- 5. Add FK from anomalies to investigation_drafts
-- ---------------------------------------------------------------
ALTER TABLE anomalies
  ADD CONSTRAINT fk_anomalies_investigation
  FOREIGN KEY (investigation_draft_id)
  REFERENCES investigation_drafts(id)
  ON DELETE SET NULL;
