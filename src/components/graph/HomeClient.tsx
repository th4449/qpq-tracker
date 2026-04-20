"use client";

// src/components/graph/HomeClient.tsx
// Client component that renders the curated entry points and toggleable
// network graph. Entry point cards give users a focused starting point;
// clicking "Open full map" shows the NetworkGraph underneath.

import { useState } from "react";
import Link from "next/link";
import { NetworkGraph } from "./NetworkGraph";

type EntryPoints = {
  topConnected: { id: string; name: string; type: string; description: string | null; degree: number }[];
  billsWithVotes: { id: string; title: string; type: string; status: string | null; voteCount: number }[];
  topCountries: { country: string; count: number }[];
  totalEntities: number;
  totalOutcomes: number;
  totalFara: number;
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

function statusColor(status: string | null): string {
  if (!status) return "bg-slate-100 text-slate-600";
  if (/passed|enacted/i.test(status)) return "bg-green-50 text-green-700";
  if (/failed|rejected|vetoed/i.test(status)) return "bg-red-50 text-red-700";
  return "bg-slate-100 text-slate-600";
}

export function HomeClient({ entryPoints }: { entryPoints: EntryPoints }) {
  const [showGraph, setShowGraph] = useState(false);
  const [initialSector, setInitialSector] = useState("all");

  return (
    <div>
      {/* Stats banner — restrained institutional style */}
      <div className="grid grid-cols-3 gap-px bg-slate-200 rounded-md overflow-hidden mb-8">
        <div className="bg-white p-4 text-center">
          <div className="text-2xl font-semibold tracking-tight text-slate-900">{entryPoints.totalEntities.toLocaleString()}</div>
          <div className="text-xs text-slate-500 mt-0.5 uppercase tracking-wide">Tracked entities</div>
        </div>
        <div className="bg-white p-4 text-center">
          <div className="text-2xl font-semibold tracking-tight text-slate-900">{entryPoints.totalOutcomes.toLocaleString()}</div>
          <div className="text-xs text-slate-500 mt-0.5 uppercase tracking-wide">Policy outcomes</div>
        </div>
        <div className="bg-white p-4 text-center">
          <div className="text-2xl font-semibold tracking-tight text-slate-900">{entryPoints.totalFara.toLocaleString()}</div>
          <div className="text-xs text-slate-500 mt-0.5 uppercase tracking-wide">FARA registrations</div>
        </div>
      </div>

      {/* Entry point cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {/* Most connected entities */}
        <div className="border border-slate-200 rounded p-5">
          <h2 className="text-[11px] font-semibold text-slate-500 mb-3 uppercase tracking-[0.08em]">
            Most Connected Entities
          </h2>
          <ul className="space-y-2">
            {entryPoints.topConnected.map((e) => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <span
                  className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: KIND_COLOR[e.type] ?? "#94a3b8" }}
                />
                <Link href={`/entity/${e.id}`} className="text-blue-600 hover:underline truncate">
                  {e.name}
                </Link>
                <span className="text-xs text-slate-400 ml-auto flex-shrink-0">
                  {e.degree} links
                </span>
              </li>
            ))}
          </ul>
          <button
            onClick={() => { setShowGraph(true); setInitialSector("all"); }}
            className="mt-3 text-xs text-blue-600 hover:underline"
          >
            Explore in graph &rarr;
          </button>
        </div>

        {/* Bills with most votes */}
        <div className="border border-slate-200 rounded p-5">
          <h2 className="text-[11px] font-semibold text-slate-500 mb-3 uppercase tracking-[0.08em]">
            Bills with Most Tracked Votes
          </h2>
          <ul className="space-y-2">
            {entryPoints.billsWithVotes.map((b) => (
              <li key={b.id} className="flex items-start gap-2 text-sm">
                <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium flex-shrink-0 ${statusColor(b.status)}`}>
                  {b.status || "unknown"}
                </span>
                <Link href={`/bill/${b.id}`} className="text-blue-600 hover:underline truncate">
                  {b.title}
                </Link>
                <span className="text-xs text-slate-400 ml-auto flex-shrink-0">
                  {b.voteCount} votes
                </span>
              </li>
            ))}
          </ul>
          <button
            onClick={() => { setShowGraph(true); setInitialSector("crypto"); }}
            className="mt-3 text-xs text-blue-600 hover:underline"
          >
            View crypto sector &rarr;
          </button>
        </div>

        {/* FARA by country */}
        <div className="border border-slate-200 rounded p-5">
          <h2 className="text-[11px] font-semibold text-slate-500 mb-3 uppercase tracking-[0.08em]">
            Foreign Agents by Country
          </h2>
          <ul className="space-y-2">
            {entryPoints.topCountries.map((c) => (
              <li key={c.country} className="flex items-center gap-2 text-sm">
                <span className="text-slate-800 truncate">{c.country}</span>
                <span className="text-xs text-slate-400 ml-auto flex-shrink-0">
                  {c.count} registrations
                </span>
              </li>
            ))}
          </ul>
          <button
            onClick={() => { setShowGraph(true); setInitialSector("fara"); }}
            className="mt-3 text-xs text-blue-600 hover:underline"
          >
            View FARA sector &rarr;
          </button>
        </div>
      </div>

      {/* Graph toggle */}
      {!showGraph ? (
        <div className="text-center py-10 border border-slate-200 rounded bg-slate-50/50">
          <p className="text-sm text-slate-500 mb-4">
            Explore the full influence network graph
          </p>
          <button
            onClick={() => setShowGraph(true)}
            className="px-5 py-2 bg-[#1a1f2e] text-white text-[13px] font-medium rounded hover:bg-[#252b3d] transition-colors tracking-wide"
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
