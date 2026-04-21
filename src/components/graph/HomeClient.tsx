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
  if (!status) return "bg-slate-100 text-slate-500";
  if (/passed|enacted/i.test(status)) return "bg-emerald-50 text-emerald-700";
  if (/failed|rejected|vetoed/i.test(status)) return "bg-red-50 text-red-700";
  return "bg-slate-100 text-slate-500";
}

export function HomeClient({ entryPoints }: { entryPoints: EntryPoints }) {
  const [showGraph, setShowGraph] = useState(false);
  const [initialSector, setInitialSector] = useState("all");

  return (
    <div>
      {/* Stats bar — four key numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 rounded-lg overflow-hidden mb-10">
        {[
          { n: entryPoints.totalEntities, label: "Tracked entities" },
          { n: entryPoints.totalRelationships, label: "Connections mapped" },
          { n: entryPoints.totalOutcomes, label: "Policy outcomes" },
          { n: entryPoints.totalFara, label: "FARA registrations" },
        ].map((s) => (
          <div key={s.label} className="bg-white py-5 px-4 text-center">
            <div className="text-[28px] font-bold tracking-tight text-slate-900 leading-none">
              {s.n.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400 mt-1.5 uppercase tracking-[0.06em] font-medium">
              {s.label}
            </div>
          </div>
        ))}
      </div>

      {/* Entry point cards — 2x2 grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">

        {/* Most connected entities (excluding agencies) */}
        <section className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 bg-slate-50/60">
            <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">
              Most Connected Entities
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2.5">
              {entryPoints.topConnected.map((e, i) => (
                <li key={e.id} className="flex items-center gap-3 text-[14px]">
                  <span className="text-[12px] text-slate-300 font-mono w-4 text-right flex-shrink-0">
                    {i + 1}
                  </span>
                  <span
                    className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: KIND_COLOR[e.type] ?? "#94a3b8" }}
                  />
                  <Link href={`/entity/${e.id}`} className="text-slate-800 hover:text-blue-700 truncate transition-colors">
                    {e.name}
                  </Link>
                  <span className="text-[10px] text-slate-400 ml-auto flex-shrink-0 font-medium">
                    {KIND_LABEL[e.type] || e.type}
                  </span>
                  <span className="text-[12px] text-slate-400 flex-shrink-0 font-mono">
                    {e.degree}
                  </span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => { setShowGraph(true); setInitialSector("all"); }}
              className="mt-4 text-[12px] text-blue-600 hover:text-blue-800 font-medium transition-colors"
            >
              Explore in graph &rarr;
            </button>
          </div>
        </section>

        {/* Tracked agencies — separate from other entities */}
        <section className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 bg-slate-50/60">
            <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">
              Regulatory Bodies
            </h2>
          </div>
          <div className="px-5 py-3">
            {entryPoints.trackedAgencies.length > 0 ? (
              <ul className="space-y-2.5">
                {entryPoints.trackedAgencies.map((a, i) => (
                  <li key={a.id} className="flex items-center gap-3 text-[14px]">
                    <span className="text-[12px] text-slate-300 font-mono w-4 text-right flex-shrink-0">
                      {i + 1}
                    </span>
                    <span
                      className="inline-block w-2 h-2 rounded-full flex-shrink-0 bg-red-500"
                    />
                    <Link href={`/entity/${a.id}`} className="text-slate-800 hover:text-blue-700 truncate transition-colors">
                      {a.name}
                    </Link>
                    <span className="text-[12px] text-slate-400 ml-auto flex-shrink-0 font-mono">
                      {a.degree} links
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-slate-400 py-4">
                No government body entities yet. Run ingestion scripts to populate.
              </p>
            )}
            <Link
              href="/regulatory"
              className="inline-block mt-4 text-[12px] text-blue-600 hover:text-blue-800 font-medium transition-colors"
            >
              View regulatory capture analysis &rarr;
            </Link>
          </div>
        </section>

        {/* Bills with most tracked votes */}
        <section className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 bg-slate-50/60">
            <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">
              Bills with Most Tracked Votes
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2.5">
              {entryPoints.billsWithVotes.map((b, i) => (
                <li key={b.id} className="flex items-start gap-3 text-[14px]">
                  <span className="text-[12px] text-slate-300 font-mono w-4 text-right flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium flex-shrink-0 mt-0.5 ${statusColor(b.status)}`}>
                    {b.status || "pending"}
                  </span>
                  <Link href={`/bill/${b.id}`} className="text-slate-800 hover:text-blue-700 truncate transition-colors">
                    {b.title}
                  </Link>
                  <span className="text-[12px] text-slate-400 ml-auto flex-shrink-0 font-mono">
                    {b.voteCount}
                  </span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => { setShowGraph(true); setInitialSector("crypto"); }}
              className="mt-4 text-[12px] text-blue-600 hover:text-blue-800 font-medium transition-colors"
            >
              View crypto sector &rarr;
            </button>
          </div>
        </section>

        {/* FARA by country — Unknown excluded from ranking */}
        <section className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 bg-slate-50/60">
            <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-[0.08em]">
              Foreign Agents by Country
            </h2>
          </div>
          <div className="px-5 py-3">
            <ul className="space-y-2">
              {entryPoints.topCountries.map((c, i) => (
                <li key={c.country} className="flex items-center gap-3 text-[14px]">
                  <span className="text-[12px] text-slate-300 font-mono w-4 text-right flex-shrink-0">
                    {i + 1}
                  </span>
                  <Link
                    href={`/search?q=${encodeURIComponent(c.country)}&type=fara`}
                    className="text-slate-800 hover:text-blue-700 truncate transition-colors"
                  >
                    {c.country}
                  </Link>
                  <div className="flex-1 mx-1 min-w-[40px]">
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full"
                        style={{
                          width: `${Math.max(8, Math.round((c.count / (entryPoints.topCountries[0]?.count || 1)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-[12px] text-slate-400 flex-shrink-0 font-mono">
                    {c.count}
                  </span>
                </li>
              ))}
            </ul>
            {/* Unknown count shown separately, not in the ranking */}
            {entryPoints.unknownFaraCount > 0 && (
              <p className="text-[11px] text-slate-400 mt-3 pt-3 border-t border-slate-100">
                {entryPoints.unknownFaraCount.toLocaleString()} registrations with unidentified country of origin
              </p>
            )}
            <button
              onClick={() => { setShowGraph(true); setInitialSector("fara"); }}
              className="mt-4 text-[12px] text-blue-600 hover:text-blue-800 font-medium transition-colors"
            >
              View FARA sector &rarr;
            </button>
          </div>
        </section>
      </div>

      {/* Graph toggle */}
      {!showGraph ? (
        <div className="text-center py-12 border border-slate-200 rounded-lg bg-gradient-to-b from-slate-50/80 to-white">
          <div className="text-[13px] text-slate-400 uppercase tracking-[0.08em] font-medium mb-2">
            Interactive
          </div>
          <p className="text-[17px] text-slate-700 font-medium mb-1">
            Explore the full influence network
          </p>
          <p className="text-[13px] text-slate-400 mb-6 max-w-md mx-auto">
            Visualize connections between donors, PACs, legislators, agencies, and policy outcomes
          </p>
          <button
            onClick={() => setShowGraph(true)}
            className="px-6 py-2.5 bg-slate-900 text-white text-[13px] font-medium rounded-lg hover:bg-slate-800 transition-colors shadow-sm"
          >
            Open Influence Map
          </button>
        </div>
      ) : (
        <NetworkGraph initialSector={initialSector} />
      )}
    </div>
  );
}
