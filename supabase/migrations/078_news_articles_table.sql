-- 078_news_articles_table.sql
-- Creates tables for news article integration via GDELT and MediaCloud.
--
-- Two tables:
--   news_articles    — deduplicated articles linked to QPQ entities
--   news_watchlist   — entities to monitor for news mentions

-- ---------------------------------------------------------------
-- 1. news_articles
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS news_articles (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  url           TEXT UNIQUE NOT NULL,
  title         TEXT NOT NULL DEFAULT '',
  source_domain TEXT,
  published_at  TIMESTAMPTZ,
  entity_ids    UUID[] DEFAULT '{}',
  tone_score    NUMERIC(6,2),
  themes        TEXT[] DEFAULT '{}',
  language      TEXT DEFAULT 'English',
  source_api    TEXT DEFAULT 'gdelt',
  imported_at   TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_articles_published
  ON news_articles (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_articles_entity_ids
  ON news_articles USING gin (entity_ids);
CREATE INDEX IF NOT EXISTS idx_news_articles_source
  ON news_articles (source_domain);
CREATE INDEX IF NOT EXISTS idx_news_articles_url
  ON news_articles (url);

-- ---------------------------------------------------------------
-- 2. news_watchlist — entities to monitor
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS news_watchlist (
  id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  entity_id    UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  search_terms TEXT[] NOT NULL DEFAULT '{}',
  is_active    BOOLEAN DEFAULT true,
  last_checked TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE(entity_id)
);

CREATE INDEX IF NOT EXISTS idx_news_watchlist_active
  ON news_watchlist (is_active) WHERE is_active = true;

-- ---------------------------------------------------------------
-- 3. RLS policies
-- ---------------------------------------------------------------
ALTER TABLE news_articles  ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_watchlist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read news_articles"
  ON news_articles FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Public read news_watchlist"
  ON news_watchlist FOR SELECT TO anon, authenticated
  USING (true);

-- ---------------------------------------------------------------
-- 4. Helper function: get recent news for an entity
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_entity_news(
  p_entity_id UUID,
  p_limit INTEGER DEFAULT 5
)
RETURNS TABLE(
  id UUID,
  url TEXT,
  title TEXT,
  source_domain TEXT,
  published_at TIMESTAMPTZ,
  tone_score NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    na.id,
    na.url,
    na.title,
    na.source_domain,
    na.published_at,
    na.tone_score
  FROM news_articles na
  WHERE p_entity_id = ANY(na.entity_ids)
  ORDER BY na.published_at DESC
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql STABLE;
