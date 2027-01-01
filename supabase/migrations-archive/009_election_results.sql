-- 009_election_results.sql
-- Electoral results tracking table
-- Stores election outcomes for candidates so users can see which
-- special-interest-backed candidates won or lost, and correlate
-- donations with electoral and policy outcomes.

CREATE TABLE IF NOT EXISTS election_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The candidate (must exist in entities)
  candidate_entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,

  -- Election identifiers
  election_year INTEGER NOT NULL,
  election_type TEXT NOT NULL DEFAULT 'general'
    CHECK (election_type IN ('general', 'primary', 'runoff', 'special')),
  office TEXT NOT NULL,           -- e.g. "US Senate", "US House", "Governor"
  state TEXT NOT NULL,            -- two-letter state code
  district TEXT,                  -- congressional district number (null for statewide)

  -- Outcome
  won BOOLEAN NOT NULL,
  vote_count INTEGER,
  vote_percentage NUMERIC(5,2),
  margin_of_victory NUMERIC(5,2), -- positive = won by this %, negative = lost by this %

  -- Opponent info (for context)
  opponent_name TEXT,
  opponent_party TEXT,

  -- Party and incumbency
  party TEXT,                     -- D, R, I, L, G, etc.
  incumbent BOOLEAN DEFAULT false,

  -- FEC linkage
  fec_candidate_id TEXT,
  fec_election_id TEXT,

  -- Funding summary (denormalized for fast queries)
  total_raised NUMERIC,
  total_pac_money NUMERIC,
  total_individual NUMERIC,

  -- Source
  source_url TEXT,
  metadata JSONB DEFAULT '{}',

  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),

  -- Prevent duplicate entries
  UNIQUE(candidate_entity_id, election_year, election_type, office, state)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_election_results_year ON election_results(election_year);
CREATE INDEX IF NOT EXISTS idx_election_results_candidate ON election_results(candidate_entity_id);
CREATE INDEX IF NOT EXISTS idx_election_results_state ON election_results(state);
CREATE INDEX IF NOT EXISTS idx_election_results_won ON election_results(won);
CREATE INDEX IF NOT EXISTS idx_election_results_office ON election_results(office);

-- RLS
ALTER TABLE election_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "election_results_public_read" ON election_results
  FOR SELECT USING (true);
CREATE POLICY "election_results_service_write" ON election_results
  FOR ALL USING (auth.role() = 'service_role');
