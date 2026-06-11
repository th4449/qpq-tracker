-- 090_schedule_i_staging.sql
-- Phase 10 (Dark Money Tracing) — staging table for IRS 990 Schedule I
-- grants (and 990-PF Schedule B contributors / Schedule R related orgs)
-- whose counterparty could NOT be confidently matched to an existing
-- entity.
--
-- Why: DAF sponsors (Fidelity Charitable, Schwab/DAFgiving360, etc.)
-- make tens of thousands of grants per year, nearly all of them
-- ordinary charity unrelated to political influence. Creating an
-- entity for every grantee would flood the graph with noise and
-- mis-typed rows. Grants from DAF-type filers to organizations we do
-- not already track are therefore parked here for review instead of
-- auto-creating entities. Ideological conduit grants whose grantee has
-- no EIN are also staged (name-only matches are too risky to trust).
--
-- Rows are written exclusively by ingestion scripts running with the
-- service role. There is NO public read access: this is unreviewed
-- raw data and must never be rendered to users (credibility
-- invariant — no inferred relationships without review).

CREATE TABLE IF NOT EXISTS schedule_i_staging (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grantor_entity_id  UUID,
  grantor_ein        TEXT,
  grantee_name       TEXT,
  grantee_ein        TEXT,
  amount             NUMERIC,
  cash_amount        NUMERIC,
  non_cash_amount    NUMERIC,
  purpose            TEXT,
  irc_section        TEXT,
  state              TEXT,
  tax_year           TEXT,
  irs_object_id      TEXT,
  status             TEXT DEFAULT 'pending',
  created_at         TIMESTAMPTZ DEFAULT now()
);

-- Indexes for review queries
CREATE INDEX IF NOT EXISTS idx_schedule_i_staging_status
  ON schedule_i_staging (status);
CREATE INDEX IF NOT EXISTS idx_schedule_i_staging_grantor
  ON schedule_i_staging (grantor_entity_id);
CREATE INDEX IF NOT EXISTS idx_schedule_i_staging_grantee_ein
  ON schedule_i_staging (grantee_ein);

-- RLS: enabled with NO policies — the anon/authenticated roles get no
-- access at all. The service role bypasses RLS, which is the only
-- intended writer/reader.
ALTER TABLE schedule_i_staging ENABLE ROW LEVEL SECURITY;
