/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== "production";

// Every origin the browser may load code, frames or data from. Next.js injects
// inline bootstrap scripts, so script-src needs 'unsafe-inline'; everything
// else is pinned to this site, Supabase, the jsDelivr map atlases the D3 maps
// download, the Donorbox widget on /donate, and the Google tag (G-BSF89WF48X,
// G-1L0Z5T7JJ1 and AW-16833513442), which loads from googletagmanager.com and
// reports to Google Analytics and the linked Google Ads account, and the
// OpenAI pixel (HiCuBDpyhUnRZrmH9k3zdA), whose SDK loads from
// bzrcdn.openai.com and reports to bzr.openai.com. Vercel Analytics is served
// from this origin, so it needs no entry.
const openAiPixelScripts = "https://bzrcdn.openai.com";
const openAiPixelConnect = "https://bzr.openai.com https://bzrcdn.openai.com";
const googleTagScripts =
  "https://*.googletagmanager.com https://googleads.g.doubleclick.net https://www.googleadservices.com https://www.google.com";
const googleTagConnect =
  "https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net https://ad.doubleclick.net https://www.google.com https://www.googleadservices.com";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""} https://donorbox.org ${googleTagScripts} ${openAiPixelScripts}`,
  "style-src 'self' 'unsafe-inline' https://donorbox.org",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.jsdelivr.net https://donorbox.org ${googleTagConnect} ${openAiPixelConnect}`,
  "frame-src https://donorbox.org https://td.doubleclick.net https://www.googletagmanager.com",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  isDev ? "" : "upgrade-insecure-requests",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
  },
];

// The two-letter code of each state with a page in the data center study,
// and the page's URL segment. /data-centers/wv was a 404 that the study page
// itself linked to before West Virginia's page existed (2026-12-10), and it
// is the address people type. Kept in step with STATE_SLUGS in
// src/lib/data-centers.ts by src/lib/data-center-redirects.test.ts.
export const DATA_CENTER_STATE_CODES = {
  va: "virginia", tx: "texas", ga: "georgia", la: "louisiana", az: "arizona", oh: "ohio", pa: "pennsylvania", in: "indiana",
  wi: "wisconsin", nc: "north-carolina", tn: "tennessee", il: "illinois", mi: "michigan", or: "oregon", mn: "minnesota", ca: "california",
  wv: "west-virginia",
};

const nextConfig = {
  // Do not advertise the framework in every response.
  poweredByHeader: false,
  webpack: (config) => {
    // Markdown documents (the data center study in docs/reports) are
    // imported as source text and rendered with react-markdown.
    config.module.rules.push({ test: /\.md$/, type: "asset/source" });
    return config;
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      // "Twenty-Two Minutes" is unpublished; send old links to the newsroom
      // rather than a 404. Temporary, so the URL can come back if it is
      // republished.
      { source: "/newsroom/twenty-two-minutes", destination: "/newsroom", permanent: false },
      // Readers type or guess /data-centers/case-study, which was never a
      // page. The case study is in the newsroom.
      { source: "/data-centers/case-study", destination: "/newsroom/who-paid-for-the-data-centers", permanent: true },
      // /data-centers/wv and the other state codes go to the state's page.
      ...Object.entries(DATA_CENTER_STATE_CODES).map(([code, slug]) => ({
        source: `/data-centers/${code}`,
        destination: `/data-centers/${slug}`,
        permanent: true,
      })),
      // The prerendered homepage also answers at /index, and until
      // 2026-12-20 its canonical tag named that address. One address for the
      // homepage: /index goes to /.
      { source: "/index", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
