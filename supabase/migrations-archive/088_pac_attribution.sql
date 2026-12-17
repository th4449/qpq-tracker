-- 088_pac_attribution.sql
-- Phase 9 (PAC Chain Attribution) - Table for storing end-to-end money
-- flow attributions from original donors through intermediary PACs to
-- terminal candidates or expenditure targets.
--
-- Each row represents one attributed path. The same origin-terminal pair
-- may have multiple rows if money flowed through different intermediary
-- chains.
--
-- Design reference: docs/reports/PAC-Chain-Attribution-and-Dark-Money-Tracing.md

CREATE TABLE IF NOT EXISTS pac_attribution (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The original donor at the start of the chain (individual, corporation, etc.)
  origin_entity_id    uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,

  -- The candidate or expenditure target at the end of the chain
  terminal_entity_id  uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,

  -- Dollar amount attributed through this specific path
  attributed_amount   numeric(15,2) NOT NULL CHECK (attributed_amount > 0),

  -- Ordered array of entity UUIDs representing the full chain.
  -- First element is origin, last is terminal, middle entries are
  -- intermediary PACs. Example: ["donor-uuid", "pac-a-uuid", "pac-b-uuid", "candidate-uuid"]
  path                jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- Number of intermediary committees (0 = direct donation, 1 = one PAC in between, etc.)
  hop_count           integer NOT NULL DEFAULT 0 CHECK (hop_count >= 0 AND hop_count <= 10),

  -- Election cycle (e.g. 2024, 2022)
  cycle               integer NOT NULL,

  -- Whether the chain spans multiple election cycles (e.g. money raised
  -- in 2022 spent on a 2024 candidate via cash-on-hand carryover)
  cross_cycle          boolean NOT NULL DEFAULT false,

  -- Match quality assessment
  --   high   = all entities matched by FEC committee ID, amounts reconcile
  --   medium = some entities matched by name fuzzy match
  --   low    = entity resolution uncertain or amounts estimated
  confidence          text NOT NULL DEFAULT 'medium'
                      CHECK (confidence IN ('high', 'medium', 'low')),

  -- FEC transaction type code on the terminal edge (24K, 24A, 24E, 24T)
  -- Helps distinguish direct contributions from independent expenditures
  terminal_transaction_type text,

  -- Support or oppose indicator for independent expenditure terminals
  -- S = support, O = oppose. NULL for direct contributions.
  support_oppose      text CHECK (support_oppose IS NULL OR support_oppose IN ('S', 'O')),

  created_at          timestamptz NOT NULL DEFAULT now()
);

-- Prevent exact duplicate paths (same origin, terminal, amount, path, cycle)
CREATE UNIQUE INDEX IF NOT EXISTS idx_pac_attribution_dedup
  ON pac_attribution (origin_entity_id, terminal_entity_id, attributed_amount, cycle, md5(path::text));

-- Query patterns: "who funded this candidate?" (look up by terminal)
CREATE INDEX IF NOT EXISTS idx_pac_attribution_terminal
  ON pac_attribution (terminal_entity_id, cycle);

-- Query patterns: "where did this donor's money end up?" (look up by origin)
CREATE INDEX IF NOT EXISTS idx_pac_attribution_origin
  ON pac_attribution (origin_entity_id, cycle);

-- Query patterns: filter by hop count or confidence
CREATE INDEX IF NOT EXISTS idx_pac_attribution_hop_count
  ON pac_attribution (hop_count);

CREATE INDEX IF NOT EXISTS idx_pac_attribution_confidence
  ON pac_attribution (confidence);

-- GIN index on path for JSON containment queries
-- e.g. find all chains that pass through a specific intermediary PAC
CREATE INDEX IF NOT EXISTS idx_pac_attribution_path_gin
  ON pac_attribution USING gin (path jsonb_path_ops);


-- Row Level Security: public read access (this is a public-interest site)
ALTER TABLE pac_attribution ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read pac_attribution"
  ON pac_attribution FOR SELECT
  USING (true);


-- Summary view: aggregated attribution per origin-terminal pair per cycle.
-- Front-end can use this for the "money trail" display without scanning
-- every individual path.
CREATE OR REPLACE VIEW pac_attribution_summary AS
SELECT
  origin_entity_id,
  terminal_entity_id,
  cycle,
  SUM(attributed_amount)  AS total_attributed,
  MIN(hop_count)          AS min_hops,
  MAX(hop_count)          AS max_hops,
  COUNT(*)                AS path_count,
  bool_or(cross_cycle)    AS any_cross_cycle,
  -- Best confidence across all paths for this pair
  CASE
    WHEN bool_or(confidence = 'high')   THEN 'high'
    WHEN bool_or(confidence = 'medium') THEN 'medium'
    ELSE 'low'
  END                     AS best_confidence
FROM pac_attribution
GROUP BY origin_entity_id, terminal_entity_id, cycle;
