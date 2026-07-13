// src/app/robots.ts
// Generates /robots.txt at the app root.
//
// Before this file existed the site returned HTTP 404 for /robots.txt,
// which gives crawlers no explicit crawl guidance and no sitemap pointer.
// This allows all well-behaved crawlers, keeps the admin console and the
// JSON API out of the index (they are not user-facing content), and
// advertises the sitemap so search engines can discover every profile.

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /admin is a password-gated console and /api is machine-readable
        // JSON — neither belongs in search results.
        disallow: ["/admin", "/api/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
