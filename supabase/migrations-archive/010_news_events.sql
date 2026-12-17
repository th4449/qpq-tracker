-- 010_news_events.sql
-- News events table for the trading-vs-news timeline system.
-- Stores news headlines, regulatory actions, and other public events
-- that can be correlated with trading activity across sectors
-- (insider trading, crypto, commodities).

CREATE TABLE IF NOT EXISTS news_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

  -- What happened
  headline TEXT NOT NULL,
  description TEXT,
  url TEXT,

  -- When it happened
  event_date DATE NOT NULL,
  event_time TIMESTAMPTZ,

  -- Classification
  category TEXT NOT NULL DEFAULT 'news',
  -- Possible categories: news, regulatory, earnings, legislation,
  -- executive_order, committee_hearing, fda_action, sec_action, etc.

  -- Which sectors/tickers this event relates to
  sectors TEXT[] DEFAULT '{}',
  tickers TEXT[] DEFAULT '{}',

  -- Optional: link to an entity (e.g., the company or agency)
  entity_id UUID REFERENCES entities(id) ON DELETE SET NULL,

  -- Significance score 1-5 (how market-moving was this event)
  significance INTEGER DEFAULT 3 CHECK (significance >= 1 AND significance <= 5),

  -- Source metadata
  source TEXT,
  source_id UUID REFERENCES sources(id) ON DELETE SET NULL,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_news_events_date ON news_events(event_date);
CREATE INDEX IF NOT EXISTS idx_news_events_sectors ON news_events USING GIN(sectors);
CREATE INDEX IF NOT EXISTS idx_news_events_tickers ON news_events USING GIN(tickers);
CREATE INDEX IF NOT EXISTS idx_news_events_category ON news_events(category);
CREATE INDEX IF NOT EXISTS idx_news_events_entity ON news_events(entity_id);

-- RLS
ALTER TABLE news_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read access" ON news_events FOR SELECT USING (true);
