// src/app/sitemaps/[id]/route.ts
// Serves one sharded sitemap file at /sitemaps/{id}.xml. The id carries a
// trailing ".xml" (for example "0.xml"), which parseInt strips. Shard 0 is the
// static routes; shards 1..N are pages of entity profiles.

import { getShardUrls } from "@/lib/sitemap-data";

export const revalidate = 86400;

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const id = parseInt(params.id, 10); // "0.xml" -> 0
  if (Number.isNaN(id) || id < 0) {
    return new Response("Not found", { status: 404 });
  }

  const urls = await getShardUrls(id, new Date().toISOString());

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls
      .map(
        (u) =>
          `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod>` +
          `<changefreq>${u.changefreq}</changefreq>` +
          `<priority>${u.priority}</priority></url>`
      )
      .join("\n") +
    `\n</urlset>\n`;

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
