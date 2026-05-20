-- 075_stock_holdings.sql
--
-- Creates a dedicated stock_holdings table that links politicians to
-- companies they hold stock in, and adds 'owns_stock_in' and
-- 'contracted_with' to the relationship type constraint.
--
-- The stock_holdings table aggregates raw financial_transactions rows
-- (purchase, sale, holding) into a net position per politician per
-- company. Each row stores the politician entity, the company entity
-- (matched by ticker or name), the estimated value range, and the
-- source disclosure filing.
--
-- The owns_stock_in relationship connects the politician entity to
-- the company entity in the relationships graph, making it traversable
-- in the network visualization and entity profile pages.


-- =============================================================================
-- 1. Create stock_holdings table
-- =============================================================================

CREATE TABLE IF NOT EXISTS stock_holdings (
  id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  member_entity_id    uuid          NOT NULL
                                    REFERENCES entities (id) ON DELETE CASCADE,
  company_entity_id   uuid          NOT NULL
                                    REFERENCES entities (id) ON DELETE CASCADE,
  ticker              text,
  asset_name          text          NOT NULL,
  holding_type        text          NOT NULL DEFAULT 'stock'
                                    CONSTRAINT stock_holdings_type_check
                                    CHECK (holding_type IN (
                                      'stock', 'bond', 'option', 'mutual_fund',
                                      'etf', 'other'
                                    )),
  estimated_value_low numeric(15,2),
  estimated_value_high numeric(15,2),
  last_transaction_date date,
  last_disclosure_date  date,
  transaction_count   integer       NOT NULL DEFAULT 0,
  net_position        text          NOT NULL DEFAULT 'long'
                                    CONSTRAINT stock_holdings_position_check
                                    CHECK (net_position IN ('long', 'short', 'closed')),
  source_url          text,
  metadata            jsonb         NOT NULL DEFAULT '{}',
  created_at          timestamptz   NOT NULL DEFAULT now(),
  updated_at          timestamptz   NOT NULL DEFAULT now(),

  -- One row per politician per company (no duplicates)
  CONSTRAINT stock_holdings_unique
    UNIQUE (member_entity_id, company_entity_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_holdings_member
  ON stock_holdings (member_entity_id);

CREATE INDEX IF NOT EXISTS idx_stock_holdings_company
  ON stock_holdings (company_entity_id);

CREATE INDEX IF NOT EXISTS idx_stock_holdings_ticker
  ON stock_holdings (ticker);


-- =============================================================================
-- 2. Extend relationship type constraint
-- =============================================================================

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE relationships ADD CONSTRAINT relationships_relationship_type_check CHECK (
  relationship_type = ANY (ARRAY[
    'advocated_for', 'advocated_against', 'affiliated_with', 'appointed',
    'benefited', 'commented_on', 'contracted_with', 'defrauded',
    'donated_to', 'employed_by', 'enabled', 'founded', 'funded_by',
    'funded_research_at', 'gave_money_to', 'held_office', 'instrument_of',
    'investigated_by', 'invested_in', 'is_target_of', 'issued_rule',
    'lobbied_for', 'member_of', 'opposed',
    'opposed_candidate_due_to_position_on', 'oversees', 'owned_by',
    'owns_stock_in', 'parent_of', 'part_of_coalition_with',
    'priority_bill_for', 'proposed_rule', 'published_research_for',
    'rebranded_as', 'shaped_policy', 'subsidiary_of',
    'supported_candidate_due_to_position_on', 'voted_on', 'worked_for'
  ])
);


-- =============================================================================
-- 3. Row-Level Security
-- =============================================================================

ALTER TABLE stock_holdings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read access on stock_holdings"
  ON stock_holdings FOR SELECT
  USING (true);

CREATE POLICY "Allow service role insert on stock_holdings"
  ON stock_holdings FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Allow service role update on stock_holdings"
  ON stock_holdings FOR UPDATE
  USING (auth.role() = 'service_role');

CREATE POLICY "Allow service role delete on stock_holdings"
  ON stock_holdings FOR DELETE
  USING (auth.role() = 'service_role');
