/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== "production";

// Every origin the browser may load code, frames or data from. Next.js injects
// inline bootstrap scripts, so script-src needs 'unsafe-inline'; everything
// else is pinned to this site, Supabase, the jsDelivr map atlases the D3 maps
// download, and the Donorbox widget on /donate. Vercel Analytics is served
// from this origin, so it needs no entry.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""} https://donorbox.org`,
  "style-src 'self' 'unsafe-inline' https://donorbox.org",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.jsdelivr.net https://donorbox.org",
  "frame-src https://donorbox.org",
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
};

export default nextConfig;
