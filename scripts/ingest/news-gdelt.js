// scripts/ingest/news-gdelt.js
// Fetches news articles from the GDELT Project DOC 2.0 API and links them
// to entities in the QPQ Tracker database.
//
// GDELT (Global Database of Events, Language, and Tone) monitors news from
// 65+ languages across 150+ countries, updated every 15 minutes. The API
// is free with no authentication required (~2,000 requests/day soft limit).
//
// This script:
//   1. Reads entity names from the news_watchlist table (or entities table)
//   2. Queries GDELT DOC 2.0 for recent articles mentioning each entity
//   3. Stores articles in news_articles table with entity linkage
//   4. Deduplicates by URL
//
// Prerequisites:
//   - .env.local with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
//   - news_articles table (created by migration 078)
//
// Run:
//   node scripts/ingest/news-gdelt.js
//   node scripts/ingest/news-gdelt.js --entity "AIPAC"
//   node scripts/ingest/news-gdelt.js --top 50

const { supabase, sleep } = require("./_lib");
const https = require("https");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const GDELT_BASE = "https://api.gdeltproject.org/api/v2/doc/doc";
const ARTICLES_PER_ENTITY = 10;
const DELAY_MS = 2000; // 2 seconds between requests to stay well under rate limit
const DEFAULT_LOOKBACK_DAYS = 7;

// ---------------------------------------------------------------------------
// GDELT API Client
// ---------------------------------------------------------------------------

function fetchGDELT(query, maxRecords = 10, timespan = "7d") {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      query,
      mode: "ArtList",
      maxrecords: String(maxRecords),
      timespan,
      format: "json",
      sort: "DateDesc",
    });

    const url = `${GDELT_BASE}?${params}`;

    https.get(url, (res) => {
      let data = "";
      res.on("data", chunk => { data += chunk; });
      res.on("end", () => {
        try {
          if (res.statusCode !== 200) {
            resolve({ articles: [] });
            return;
          }
          const parsed = JSON.parse(data);
          resolve(parsed);
        } catch {
          // GDELT sometimes returns non-JSON for empty results
          resolve({ articles: [] });
        }
      });
    }).on("error", reject);
  });
}

// ---------------------------------------------------------------------------
// Entity Watchlist
// ---------------------------------------------------------------------------

async function getWatchlist() {
  // First try dedicated watchlist table
  const { data: watchlist, error: wErr } = await supabase
    .from("news_watchlist")
    .select("entity_id, search_terms")
    .limit(500);

  if (!wErr && watchlist && watchlist.length > 0) {
    return watchlist;
  }

  // Fall back to top entities by connection count
  const args = process.argv.slice(2);
  const entityFlag = args.indexOf("--entity");
  const topFlag = args.indexOf("--top");

  if (entityFlag >= 0 && args[entityFlag + 1]) {
    const searchName = args[entityFlag + 1];
    const { data: matches } = await supabase
      .from("entities")
      .select("id, name")
      .ilike("name", `%${searchName}%`)
      .limit(5);

    return (matches || []).map(e => ({
      entity_id: e.id,
      search_terms: [e.name],
    }));
  }

  const limit = topFlag >= 0 ? parseInt(args[topFlag + 1]) || 50 : 50;

  // Get entities with the most relationships (most "interesting" for news)
  const { data: topEntities } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("type", ["person", "organization", "pac"])
    .order("name")
    .limit(limit);

  return (topEntities || []).map(e => ({
    entity_id: e.id,
    search_terms: [e.name],
  }));
}

// ---------------------------------------------------------------------------
// Article Storage
// ---------------------------------------------------------------------------

async function storeArticles(articles, entityId) {
  if (!articles || articles.length === 0) return 0;

  let stored = 0;
  for (const article of articles) {
    const url = article.url || article.URL;
    if (!url) continue;

    const row = {
      url,
      title:         article.title || "",
      source_domain: article.domain || article.source || "",
      published_at:  article.seendate
        ? new Date(article.seendate.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, "$1-$2-$3T$4:$5:$6Z")).toISOString()
        : new Date().toISOString(),
      tone_score:    article.tone ? parseFloat(article.tone) : null,
      themes:        article.themes ? article.themes.split(";").filter(Boolean) : [],
      language:      article.language || "English",
      source_api:    "gdelt",
    };

    // Upsert article by URL
    const { data: existing } = await supabase
      .from("news_articles")
      .select("id, entity_ids")
      .eq("url", url)
      .limit(1);

    if (existing && existing.length > 0) {
      // Article exists — add entity_id to the array if not already present
      const entityIds = existing[0].entity_ids || [];
      if (!entityIds.includes(entityId)) {
        entityIds.push(entityId);
        await supabase
          .from("news_articles")
          .update({ entity_ids: entityIds })
          .eq("id", existing[0].id);
      }
    } else {
      // New article
      row.entity_ids = [entityId];
      const { error } = await supabase
        .from("news_articles")
        .insert(row);

      if (error) {
        if (error.code !== "23505") { // not a duplicate
          console.error(`    Error storing article: ${error.message}`);
        }
      } else {
        stored++;
      }
    }
  }

  return stored;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== GDELT News Integration ===");
  console.log();

  const watchlist = await getWatchlist();
  console.log(`Monitoring ${watchlist.length} entities`);

  let totalArticles = 0;
  let entitiesProcessed = 0;

  for (const entry of watchlist) {
    const searchTerms = entry.search_terms || [];
    const query = searchTerms.map(t => `"${t}"`).join(" OR ");

    if (!query) continue;

    console.log(`\n  Searching: ${query.slice(0, 80)}...`);

    try {
      const result = await fetchGDELT(query, ARTICLES_PER_ENTITY);
      const articles = result.articles || [];

      if (articles.length > 0) {
        const stored = await storeArticles(articles, entry.entity_id);
        totalArticles += stored;
        console.log(`    Found ${articles.length} articles, stored ${stored} new`);
      } else {
        console.log(`    No recent articles found`);
      }
    } catch (err) {
      console.error(`    GDELT error: ${err.message}`);
    }

    entitiesProcessed++;
    await sleep(DELAY_MS);
  }

  console.log(`\n=== Summary ===`);
  console.log(`  Entities processed: ${entitiesProcessed}`);
  console.log(`  New articles stored: ${totalArticles}`);
  console.log("\nDone.");
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
