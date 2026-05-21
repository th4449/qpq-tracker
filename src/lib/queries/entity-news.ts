// src/lib/queries/entity-news.ts
// Fetches recent news articles for an entity from the news_articles table.
// Uses the get_entity_news() Postgres function for efficient querying.

import { createServiceClient } from "@/lib/supabase/server";

export interface NewsArticle {
  id: string;
  url: string;
  title: string;
  source_domain: string;
  published_at: string;
  tone_score: number | null;
}

/**
 * Get recent news articles linked to an entity.
 * Returns up to `limit` articles sorted by published date (newest first).
 */
export async function getEntityNews(
  entityId: string,
  limit: number = 5
): Promise<NewsArticle[]> {
  const supabase = createServiceClient();

  // Try the RPC function first
  const { data, error } = await supabase.rpc("get_entity_news", {
    p_entity_id: entityId,
    p_limit: limit,
  });

  if (error) {
    // If function doesn't exist yet, fall back to direct query
    const { data: fallback } = await supabase
      .from("news_articles")
      .select("id, url, title, source_domain, published_at, tone_score")
      .contains("entity_ids", [entityId])
      .order("published_at", { ascending: false })
      .limit(limit);

    return (fallback as NewsArticle[]) || [];
  }

  return (data as NewsArticle[]) || [];
}
