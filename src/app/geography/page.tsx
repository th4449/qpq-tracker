// src/app/geography/page.tsx
// Geographic analysis page — choropleth map of US states colored by
// tracked donation flows. Shows where political money originates and
// where it lands, with drill-down into per-state donor/recipient lists.

import { GeoMap } from "@/components/geo/GeoMap";

export default function GeographyPage() {
  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[14px] font-normal text-[#1A3656] mb-2">
          Geographic Analysis
        </h1>
        <p className="text-[11px] text-[#64748B] max-w-3xl leading-relaxed">
          Visualizes where tracked political money originates and where
          it lands across the United States. States are colored by total
          donation volume — toggle between money given, money received,
          and net flow. Click any state for a detailed breakdown. All
          figures represent QPQ-tracked donations only, not full FEC
          cycle totals.
        </p>
      </div>

      {/* Map */}
      <GeoMap />

      <p className="text-[10px] text-[#94A3B8] mt-6">
        State assignments are based on FEC contributor address data where
        available. Entities without a known state are excluded from this
        map. Dollar figures represent tracked QPQ donations only — not
        full FEC cycle totals. See individual entity profiles for
        methodology disclosures and source citations.
      </p>
    </main>
  );
}
