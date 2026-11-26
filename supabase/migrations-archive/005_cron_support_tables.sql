-- 005_cron_support_tables.sql
-- Tables used by the weekly cron refresh pipeline to track progress
-- and log run history.

-- Cursor table for pipelines that process data in batches
-- (e.g. fec_all_candidates processes 20 members per cron invocation).
CREATE TABLE IF NOT EXISTS cron_cursors (
  pipeline TEXT PRIMARY KEY,
  cursor_data JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Log table for auditing cron runs. Each pipeline writes a row
-- after it finishes (or fails) so we can see what happened.
CREATE TABLE IF NOT EXISTS cron_log (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  pipeline TEXT NOT NULL,
  success BOOLEAN NOT NULL,
  details JSONB DEFAULT '{}',
  ran_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index so we can quickly look up recent runs for a given pipeline
CREATE INDEX IF NOT EXISTS idx_cron_log_pipeline_ran_at
  ON cron_log (pipeline, ran_at DESC);

-- RLS: these tables are only accessed by the service role key,
-- so we keep RLS enabled but add a policy that allows service role.
ALTER TABLE cron_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE cron_log ENABLE ROW LEVEL SECURITY;

-- Allow the service role full access (it bypasses RLS anyway,
-- but these policies document the intent).
CREATE POLICY "Service role full access on cron_cursors"
  ON cron_cursors FOR ALL
  USING (true) WITH CHECK (true);

CREATE POLICY "Service role full access on cron_log"
  ON cron_log FOR ALL
  USING (true) WITH CHECK (true);
