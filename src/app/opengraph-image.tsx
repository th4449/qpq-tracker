// src/app/opengraph-image.tsx
// Generates a 1200x630 PNG social-share card for the whole site.
//
// The only brand assets in /public are SVGs, and most social platforms
// (Facebook, LinkedIn, Slack, iMessage) refuse to render SVG Open Graph
// images. This renders a proper raster card at request time with next/og,
// so shared links show a branded preview instead of a blank box. Because it
// lives at the app root, Next.js uses it as the default og:image and
// twitter:image for every page.

import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "PurchasingPolicy.org — Tracking the Influence Network";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0f1020",
          color: "#f7f8fa",
          padding: "80px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, letterSpacing: 2, opacity: 0.8 }}>
          ANTI-CORRUPTION ACTION
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.05 }}>
            PurchasingPolicy.org
          </div>
          <div style={{ fontSize: 40, marginTop: 24, opacity: 0.9, maxWidth: 900 }}>
            Follow the money — donors, PACs, contracts, and the policy
            outcomes they shape.
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 30, opacity: 0.7 }}>
          An open-source investigative database
        </div>
      </div>
    ),
    { ...size }
  );
}
