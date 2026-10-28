// src/app/geography/page.tsx
// Geographic analysis page — choropleth map of US states colored by
// tracked direct contributions. Two labelled measures: where the money
// came from (contributor state) and where the candidates who received it
// run (candidate state).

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
          This map shows tracked direct contributions across the United
          States two ways: by the contributor&apos;s state (where the money
          came from) and by the candidate&apos;s state (which state&apos;s
          candidates received it). The two measures count different
          populations. They are shown separately and not netted. Click any state for a
          detailed breakdown. All figures are QPQ Tracker
          direct contributions only. They exclude independent expenditures
          and are not full FEC cycle totals.
        </p>
      </div>

      {/* Map */}
      <GeoMap />

      <p className="text-[10px] text-[#94A3B8] mt-6">
        Contributor state is the FEC contributor address state. Candidate
        state comes from election results, FEC candidate registration, or
        the candidate&apos;s profile. Entities without a known state are
        excluded from the measure that needs it. Presidential candidates are
        not assigned a state. Only donation rows that pass the standard
        exclusions (no conduit memos, self-transfers, unverified name
        matches, quarantined or superseded rows) are counted. See individual
        entity profiles for methodology disclosures and source citations.
      </p>
    </main>
  );
}
