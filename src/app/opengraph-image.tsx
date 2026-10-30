// src/app/opengraph-image.tsx
// The default social card: the site name and its one-line mission. Pages with
// a card of their own (the data center study) override it in their segment.

import { ImageResponse } from "next/og";
import { SITE_NAME } from "@/lib/seo";

export const alt = `${SITE_NAME}: who pays for American politics, and what follows`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #0F1923 0%, #1A3656 100%)",
          color: "#F5EFE6",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, textTransform: "uppercase", color: "#7FB3D5" }}>
          Anti-Corruption Action
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, lineHeight: 1.05, fontWeight: 700, letterSpacing: -2 }}>
            Quid Pro Quo Tracker
          </div>
          <div style={{ display: "flex", fontSize: 32, lineHeight: 1.3, marginTop: 28, color: "rgba(245,239,230,0.78)", maxWidth: 980 }}>
            Where political money comes from, and which votes, rules and contracts follow.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(245,239,230,0.6)" }}>
          <div style={{ display: "flex" }}>purchasingpolicy.org</div>
          <div style={{ display: "flex" }}>Free. Nonpartisan. Public records.</div>
        </div>
      </div>
    ),
    size,
  );
}
