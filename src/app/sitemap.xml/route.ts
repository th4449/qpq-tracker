// src/app/sitemap.xml/route.ts
// Serves the sitemap index at /sitemap.xml — the URL advertised in robots.txt.
// It lists every sharded sitemap file at /sitemaps/{id}.xml. Shard 0 holds the
// top-level routes; shards 1..N hold entity profiles.

import { countEntityShards } from "@/lib/sitemap-data";
import { SITE_URL } from "@/lib/site";

// Cache for a day so crawler hits do not re-run the count query each time.
export const revalidate = 86400;

export async function GET() {
  const entityShards = await countEntityShards();
  // ids: 0 (static routes) + 1..entityShards (entity pages)
  const ids = Array.from({ length: entityShards + 1 }, (_, i) => i);

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    ids
      .map((i) => `  <sitemap><loc>${SITE_URL}/sitemaps/${i}.xml</loc></sitemap>`)
      .join("\n") +
    `\n</sitemapindex>\n`;

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
