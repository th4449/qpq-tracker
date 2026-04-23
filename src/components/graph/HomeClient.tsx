"use client";

// src/components/graph/HomeClient.tsx
// Client component rendering curated entry points and toggleable network graph.
// Editorial transparency aesthetic — bold data, clean layout, investigative tone.

import { useState } from "react";
import Link from "next/link";
import { NetworkGraph } from "./NetworkGraph";

type EntryPoints = {
  topConnected: { id: string; name: string; type: string; description: string | null; degree: number }[];
  trackedAgencies: { id: string; name: string; description: string | null; degree: number }[];
  billsWithVotes: { id: string; title: string; type: string; status: string | null; voteCount: number }[];
  topCountries: { country: string; count: number }[];
  unknownFaraCount: number;
  totalEntities: number;
  totalOutcomes: number;
  totalFara: number;
  totalRelationships: number;
  totalDonations?: number;
  totalVotes?: number;
};

const KIND_COLOR: Record<string, string> = {
  person: "#3b82f6",
  organization: "#22c55e",
  pac: "#f97316",
  government_body: "#ef4444",
  legislative_body: "#a855f7",
  outcome: "#0f172a",
  think_tank: "#14b8a6",
};

const KIND_LABEL: Record<string, string> = {
  person: "Person",
  organization: "Org",
  pac: "PAC",
  government_body: "Agency",
  legislative_body: "Legislature",
  think_tank: "Think Tank",
};

function statusColor(status: string | null): string {
  if (!status) return "bg-[#F5F7FA] text-[#64748B]";
  if (/passed|enacted/i.test(status)) return "bg-emerald-50 text-emerald-700";
  if (/failed|rejected|vetoed/i.test(status)) return "bg-red-50 text-red-700";
  return "bg-[#F5F7FA] text-[#64748B]";
}

export function HomeClient({ entryPoints }: { entryPoints: EntryPoints }) {
  const [showGraph, setShowGraph] = useState(false);
  const [initialSector, setInitialSector] = useState("all");

  return (
    <div>
      {/* Entry point cards — 2x2 grid with OpenSecrets-style glass cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-8">

        {/* Most connected entities (excluding agencies) */}
        <section className="bg-white/80 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
          <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/40 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
            <h2 className="text-[11px] font-semibold text-white/90 uppercase tracking-[0.08em]">
              Most Connected Entities
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2">
              {entryPoints.topConnected.map((e, i) => (
                <li key={e.id} className="flex items-center gap-3 text-[13px]">
                  <span className="text-[11px] text-[#D9DEE4] font-mono w-4 text-right flex-shrink-0">
                    {i + 1}
                  </span>
                  <span
                    className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: KIND_COLOR[e.type] ?? "#94a3b8" }}
                  />
                  <Link href={`/entity/${e.id}`} className="text-[#10132A] hover:text-[#2563EB] truncate transition-colors">
                    {e.name}
                  </Link>
                  <span className="text-[10px] text-[#64748B] ml-auto flex-shrink-0 font-medium">
                    {KIND_LABEL[e.type] || e.type}
                  </span>
                  <span className="text-[11px] text-[#64748B] flex-shrink-0 font-mono">
                    {e.degree}
                  </span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => { setShowGraph(true); setInitialSector("all"); }}
              className="mt-4 text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
            >
              Explore in graph &rarr;
            </button>
          </div>
        </section>

        {/* Tracked agencies — separate from other entities */}
        <section className="bg-white/80 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
          <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/40 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
            <h2 className="text-[11px] font-semibold text-white/90 uppercase tracking-[0.08em]">
              Regulatory Bodies
            </h2>
          </div>
          <div className="px-5 py-3">
            {entryPoints.trackedAgencies.length > 0 ? (
              <ul className="space-y-2">
                {entryPoints.trackedAgencies.map((a, i) => (
                  <li key={a.id} className="flex items-center gap-3 text-[13px]">
                    <span className="text-[11px] text-[#D9DEE4] font-mono w-4 text-right flex-shrink-0">
                      {i + 1}
                    </span>
                    <span className="inline-block w-2 h-2 rounded-full flex-shrink-0 bg-[#D93025]" />
                    <Link href={`/entity/${a.id}`} className="text-[#10132A] hover:text-[#2563EB] truncate transition-colors">
                      {a.name}
                    </Link>
                    <span className="text-[11px] text-[#64748B] ml-auto flex-shrink-0 font-mono">
                      {a.degree} links
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[#64748B] py-4">
                No government body entities yet. Run ingestion scripts to populate.
              </p>
            )}
            <Link
              href="/regulatory"
              className="inline-block mt-4 text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
            >
              View regulatory capture analysis &rarr;
            </Link>
          </div>
        </section>

        {/* Bills with most tracked votes */}
        <section className="bg-white/80 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
          <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/40 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
            <h2 className="text-[11px] font-semibold text-white/90 uppercase tracking-[0.08em]">
              Bills with Most Tracked Votes
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2">
              {entryPoints.billsWithVotes.map((b, i) => (
                <li key={b.id} className="flex items-start gap-3 text-[13px]">
                  <span className="text-[11px] text-[#D9DEE4] font-mono w-4 text-right flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium flex-shrink-0 mt-0.5 ${statusColor(b.status)}`}>
                    {b.status || "pending"}
                  </span>
                  <Link href={`/bill/${b.id}`} className="text-[#10132A] hover:text-[#2563EB] truncate transition-colors">
                    {b.title}
                  </Link>
                  <span className="text-[11px] text-[#64748B] ml-auto flex-shrink-0 font-mono">
                    {b.voteCount}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-4 mt-4">
              <button
                onClick={() => { setShowGraph(true); setInitialSector("crypto"); }}
                className="text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
              >
                View crypto sector &rarr;
              </button>
              <Link
                href="/elections"
                className="text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
              >
                Election outcomes &rarr;
              </Link>
            </div>
          </div>
        </section>

        {/* FARA by country — Unknown excluded from ranking */}
        <section className="bg-white/80 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
          <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/40 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
            <h2 className="text-[11px] font-semibold text-white/90 uppercase tracking-[0.08em]">
              Foreign Agents by Country
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2">
              {entryPoints.topCountries.map((c, i) => (
                <li key={c.country} className="flex items-center gap-3 text-[13px]">
                  <span className="text-[11px] text-[#D9DEE4] font-mono w-4 text-right flex-shrink-0">
                    {i + 1}
                  </span>
                  <Link
                    href={`/search?q=${encodeURIComponent(c.country)}&type=fara`}
                    className="text-[#10132A] hover:text-[#2563EB] truncate transition-colors"
                  >
                    {c.country}
                  </Link>
                  <div className="flex-1 mx-1 min-w-[40px]">
                    <div className="h-1.5 bg-[#F5F7FA] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#D93025] rounded-full"
                        style={{
                          width: `${Math.max(8, Math.round((c.count / (entryPoints.topCountries[0]?.count || 1)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-[11px] text-[#64748B] flex-shrink-0 font-mono">
                    {c.count}
                  </span>
                </li>
              ))}
            </ul>
            {entryPoints.unknownFaraCount > 0 && (
              <p className="text-[11px] text-[#64748B] mt-3 pt-3 border-t border-[#D9DEE4]">
                {entryPoints.unknownFaraCount.toLocaleString()} registrations with unidentified country of origin
              </p>
            )}
            <button
              onClick={() => { setShowGraph(true); setInitialSector("fara"); }}
              className="mt-4 text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
            >
              View FARA sector &rarr;
            </button>
          </div>
        </section>
      </div>

      {/* Graph toggle — OpenSecrets-style glass CTA */}
      {!showGraph ? (
        <div
          className="text-center py-10 rounded-2xl shadow-sm hover:shadow-md transition-all duration-300"
          style={{
            background: "linear-gradient(135deg, rgba(255,255,255,0.9), rgba(245,247,250,0.8))",
            border: "1px solid rgba(217,222,228,0.6)",
            backdropFilter: "blur(8px)",
          }}
        >
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-2">
            Interactive
          </div>
          <p className="text-[17px] text-[#10132A] font-semibold mb-1">
            Explore the full influence network
          </p>
          <p className="text-[13px] text-[#64748B] mb-6 max-w-md mx-auto">
            Visualize connections between donors, PACs, legislators, agencies, and policy outcomes
          </p>
          <button
            onClick={() => setShowGraph(true)}
            className="px-6 py-2.5 bg-gradient-to-r from-[#1A3656] to-[#1E4068] text-white text-[13px] font-medium rounded-xl
                       hover:from-[#0F1923] hover:to-[#1A3656] transition-all duration-200 shadow-md hover:shadow-lg"
          >
            Open Influence Map
          </button>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-[#D9DEE4]/60 shadow-lg">
          <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
            <h3 className="text-white text-sm font-semibold">Influence Map</h3>
            <button
              onClick={() => setShowGraph(false)}
              className="text-white/60 hover:text-white text-xs transition-colors"
            >
              Collapse
            </button>
          </div>
          <NetworkGraph initialSector={initialSector} />
        </div>
      )}
    </div>
  );
}
