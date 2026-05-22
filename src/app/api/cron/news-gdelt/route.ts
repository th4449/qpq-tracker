// src/app/api/cron/news-gdelt/route.ts
// Cron endpoint that fetches recent news articles from GDELT for
// monitored entities. Runs every 6 hours via Vercel cron or GitHub Actions.
//
// GDELT DOC 2.0 API is free, no auth required (~2,000 req/day soft limit).

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const GDELT_BASE = "https://api.gdeltproject.org/api/v2/doc/doc";
const ARTICLES_PER_ENTITY = 5;
const BATCH_LIMIT = 30; // Process 30 entities per cron run to stay within limits

export async function GET(request: Request) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { createServiceClient } = await import("@/lib/supabase/server");
  const supabase = createServiceClient();

  const results: string[] = [];

  try {
    // Get entities to monitor — prioritize those in active investigations
    // or with the most relationships
    const { data: watchlist } = await supabase
      .from("news_watchlist")
      .select("entity_id, search_terms, last_checked")
      .eq("is_active", true)
      .order("last_checked", { ascending: true, nullsFirst: true })
      .limit(BATCH_LIMIT);

    if (!watchlist || watchlist.length === 0) {
      // Fall back to top entities if no watchlist configured
      const { data: topEntities } = await supabase
        .from("entities")
        .select("id, name")
        .in("type", ["person", "organization", "pac"])
        .limit(BATCH_LIMIT);

      if (!topEntities || topEntities.length === 0) {
        return NextResponse.json({ ok: true, message: "No entities to monitor" });
      }

      // Use top entities as ad-hoc watchlist
      for (const entity of topEntities) {
        await processEntity(supabase, entity.id, [entity.name], results);
        await new Promise(r => setTimeout(r, 2000)); // 2s delay between GDELT calls
      }
    } else {
      for (const entry of watchlist) {
        await processEntity(supabase, entry.entity_id, entry.search_terms, results);

        // Update last_checked
        await supabase
          .from("news_watchlist")
          .update({ last_checked: new Date().toISOString() })
          .eq("entity_id", entry.entity_id);

        await new Promise(r => setTimeout(r, 2000));
      }
    }

    return NextResponse.json({
      ok: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

async function processEntity(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  entityId: string,
  searchTerms: string[],
  results: string[]
) {
  const query = searchTerms.map(t => `"${t}"`).join(" OR ");
  if (!query) return;

  try {
    const params = new URLSearchParams({
      query,
      mode: "ArtList",
      maxrecords: String(ARTICLES_PER_ENTITY),
      timespan: "7d",
      format: "json",
      sort: "DateDesc",
    });

    const response = await fetch(`${GDELT_BASE}?${params}`);
    if (!response.ok) {
      results.push(`${searchTerms[0]}: GDELT error ${response.status}`);
      return;
    }

    const data = await response.json();
    const articles = data.articles || [];
    let stored = 0;

    for (const article of articles) {
      const url = article.url || article.URL;
      if (!url) continue;

      const row = {
        url,
        title: article.title || "",
        source_domain: article.domain || "",
        published_at: article.seendate
          ? new Date(
              article.seendate.replace(
                /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/,
                "$1-$2-$3T$4:$5:$6Z"
              )
            ).toISOString()
          : new Date().toISOString(),
        tone_score: article.tone ? parseFloat(article.tone) : null,
        themes: article.themes ? article.themes.split(";").filter(Boolean) : [],
        language: article.language || "English",
        source_api: "gdelt",
        entity_ids: [entityId],
      };

      // Check if article already exists
      const { data: existing } = await supabase
        .from("news_articles")
        .select("id, entity_ids")
        .eq("url", url)
        .limit(1);

      if (existing && existing.length > 0) {
        const entityIds: string[] = existing[0].entity_ids || [];
        if (!entityIds.includes(entityId)) {
          entityIds.push(entityId);
          await supabase
            .from("news_articles")
            .update({ entity_ids: entityIds })
            .eq("id", existing[0].id);
        }
      } else {
        const { error } = await supabase.from("news_articles").insert(row);
        if (!error) stored++;
      }
    }

    if (stored > 0) {
      results.push(`${searchTerms[0]}: +${stored} articles`);
    }
  } catch {
    results.push(`${searchTerms[0]}: fetch error`);
  }
}
