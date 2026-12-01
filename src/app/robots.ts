// src/app/robots.ts
// Crawl policy. Added 2026-08-09 in response to a production incident: 1,000
// failed requests in five minutes on /entity/[id], 504s, and Supabase CPU
// spikes of 12-21x.
//
// The cause is structural rather than a bug. There are ~542,000 entity pages.
// Each one is on-demand ISR (revalidate 300), so a first hit runs
// get_entity_profile_stats — about 6 seconds even after vacuuming, previously
// 16. A crawler walking the entity space therefore generates an unbounded
// stream of cache misses, each holding a serverless function open for seconds,
// until functions time out and the database saturates. No amount of caching
// helps when every URL is unique and cold.
//
// So: the editorial and navigational surface stays fully crawlable, because
// that is what we want found — the newsroom case studies above all. The
// combinatorially large, per-request-expensive surfaces are closed to bots.
// Human traffic is unaffected; these routes stay reachable by direct link,
// which is how the case studies cite them.
//
// 2026-08-11: /entity/ reopened. Migration 145 put the profile RPC behind a
// write-through cache (get_entity_profile_stats_cached — ~2ms warm, ~2s on
// first compute), so a crawler walking the ID space now mostly warms a
// Postgres cache instead of holding 6-second functions open. The other
// expensive routes stay closed.

import type { MetadataRoute } from "next";

const BASE = "https://www.purchasingpolicy.org";

export default function robots(): MetadataRoute.Robots {
  const expensive = [
    "/compare", // pairwise, combinatorial
    "/money-flow", // heavy graph aggregation
    "/israel-lobby", // 5.2s RPC after vacuum
    "/sectors/", // per-sector dashboards, previously 25s
    "/api/", // never useful to index
  ];

  return {
    rules: [
      {
        // Well-behaved crawlers: index the editorial surface, skip the
        // expensive dynamic one.
        userAgent: "*",
        allow: "/",
        disallow: expensive,
      },
      {
        // The Data Center Early Warning Radar, a project of the same
        // organization (github.com/th4449/radar). Added 2026-12-01 on the
        // owner's word. Same rules as everyone, plus its one feed under /api/.
        // The longer allow wins over the shorter disallow (RFC 9309).
        userAgent: "DataCenterRadar",
        allow: ["/", "/api/v1/data-centers/feed"],
        disallow: expensive,
      },
      {
        // Aggressive commercial crawlers have repeatedly been the ones to walk
        // large ID spaces. They get the same rules plus a crawl delay.
        userAgent: ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "Bytespider", "PetalBot"],
        allow: "/",
        disallow: expensive,
        crawlDelay: 10,
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
