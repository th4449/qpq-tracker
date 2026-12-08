// src/app/data-centers/opengraph-image.tsx
// Social card for the data center study and its three pages.

import { ImageResponse } from "next/og";
import { DATA_CENTER_STUDY } from "@/lib/seo";

export const alt = `${DATA_CENTER_STUDY.shortName}: a QPQ Tracker study of political money in ${DATA_CENTER_STUDY.liveStates} states and Washington`;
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
          {`A QPQ Tracker study · ${DATA_CENTER_STUDY.liveStates} states and Washington, 2023–2026`}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 72, lineHeight: 1.05, fontWeight: 700, letterSpacing: -2, maxWidth: 1000 }}>
            Who paid for the data centers
          </div>
          <div style={{ display: "flex", fontSize: 44, lineHeight: 1.15, marginTop: 10, color: "#7FB3D5", fontStyle: "italic" }}>
            and what the states decided
          </div>
          <div style={{ display: "flex", fontSize: 28, lineHeight: 1.3, marginTop: 28, color: "rgba(245,239,230,0.78)", maxWidth: 1000 }}>
            The utilities and hyperscalers that paid, the politicians who took it, and the exemptions, gas plants and
            votes that followed.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(245,239,230,0.6)" }}>
          <div style={{ display: "flex" }}>purchasingpolicy.org/data-centers</div>
          <div style={{ display: "flex" }}>Every figure checked against its filing</div>
        </div>
      </div>
    ),
    size,
  );
}
