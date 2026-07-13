// src/lib/site.ts
// Single source of truth for the site's canonical origin.
// Used by robots.ts, sitemap.ts, and the root layout's metadataBase so
// that canonical URLs, Open Graph URLs, robots directives, and sitemap
// entries all agree on one host (the www domain that serves HTTP 200).
//
// Override in any environment by setting NEXT_PUBLIC_SITE_URL.

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
  "https://www.purchasingpolicy.org";

export const SITE_NAME = "PurchasingPolicy.org";
