// src/lib/sitemap-data.ts
// Shared data and helpers for the sitemap index (/sitemap.xml) and the
// sharded sitemap files (/sitemaps/{id}.xml).
//
// We serve sitemaps from explicit Route Handlers rather than Next.js's
// app/sitemap.ts metadata convention. With generateSitemaps, Next 14 serves
// the shards at /sitemap/{id}.xml but does NOT create the combined index at
// /sitemap.xml, so the URL that robots.txt advertises to crawlers would 404.
// Route handlers let us emit a real <sitemapindex> at /sitemap.xml that
// points at every shard.
//
// Sharding: PostgREST (Supabase) caps a single query at 1,000 rows, so each
// shard is exactly one page of the entity query — no data is dropped and no
// per-request pagination loop is needed.
//
// Coverage: shard 0 is the top-level routes. Shards 1..N are entity profiles,
// promoting only the ~108k content-bearing profiles (all orgs, PACs,
// government/legislative bodies, think tanks, and any person with a
// description) and deliberately excluding the ~430k thin individual-donor
// stubs so crawl budget and quality signals are not diluted.

import { createServiceClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

export const PER_SHARD = 1000;

// PostgREST OR filter meaning: (type <> 'person') OR (description IS NOT NULL).
const ENTITY_OR_FILTER = "type.neq.person,description.not.is.null";

// Top-level routes. "" is the homepage.
export const STATIC_PATHS = [
  "",
  "/about",
  "/api-docs",
  "/committees",
  "/compare",
  "/deregulation",
  "/donate",
  "/elections",
  "/explore",
  "/fara",
  "/geography",
  "/insider-trading",
  "/investigations",
  "/israel-lobby",
  "/leaderboard",
  "/lobbying",
  "/money-flow",
  "/regulations",
  "/regulatory",
  "/search",
  "/sectors",
  "/think-tanks",
  "/timeline",
  "/trump-inc",
  "/votes",
];

export type SitemapUrl = {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
};

// Number of ENTITY shards (does not count the static shard 0). Returns 0 if
// the database is unreachable so the index still lists the static shard.
export async function countEntityShards(): Promise<number> {
  try {
    const supabase = createServiceClient();
    const { count } = await supabase
      .from("entities")
      .select("id", { count: "exact", head: true })
      .or(ENTITY_OR_FILTER);
    return Math.ceil((count ?? 0) / PER_SHARD);
  } catch {
    return 0;
  }
}

// Build the URL list for a single shard. id 0 is the static routes; ids 1..N
// are pages of entity profiles, newest first.
export async function getShardUrls(
  id: number,
  nowIso: string
): Promise<SitemapUrl[]> {
  if (id === 0) {
    return STATIC_PATHS.map((path) => ({
      loc: `${SITE_URL}${path}`,
      lastmod: nowIso,
      changefreq: path === "" ? "daily" : "weekly",
      priority: path === "" ? "1.0" : "0.7",
    }));
  }

  try {
    const supabase = createServiceClient();
    const offset = (id - 1) * PER_SHARD;
    const { data } = await supabase
      .from("entities")
      .select("id, updated_at")
      .or(ENTITY_OR_FILTER)
      .order("updated_at", { ascending: false })
      .range(offset, offset + PER_SHARD - 1);

    return (data ?? []).map((entity) => ({
      loc: `${SITE_URL}/entity/${entity.id}`,
      lastmod: entity.updated_at ?? nowIso,
      changefreq: "monthly",
      priority: "0.5",
    }));
  } catch {
    return [];
  }
}
