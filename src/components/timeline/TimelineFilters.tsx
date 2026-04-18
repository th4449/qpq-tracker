// src/components/timeline/TimelineFilters.tsx
// Client component that renders filter controls for the timeline page.
// Updates URL search params so the server component re-renders with
// filtered data. Supports filtering by event type and sector.

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

const EVENT_TYPES = [
  { value: "donation", label: "Donations", color: "bg-green-500" },
  { value: "vote", label: "Votes", color: "bg-purple-500" },
  { value: "relationship", label: "Relationships", color: "bg-blue-500" },
  { value: "outcome", label: "Policy Outcomes", color: "bg-orange-500" },
];

const SECTORS = [
  "crypto",
  "energy",
  "finance",
  "defense",
  "healthcare",
  "tech",
];

export function TimelineFilters({
  currentType,
  currentSector,
}: {
  currentType?: string;
  currentSector?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const setFilter = useCallback(
    (key: string, value: string | undefined) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
      router.push(`/timeline?${params.toString()}`);
    },
    [router, searchParams],
  );

  return (
    <div className="space-y-3">
      {/* Event type filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 mr-1">Type</span>
        <button
          onClick={() => setFilter("type", undefined)}
          className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
            !currentType
              ? "bg-slate-800 text-white border-slate-800"
              : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
          }`}
        >
          All
        </button>
        {EVENT_TYPES.map((t) => (
          <button
            key={t.value}
            onClick={() =>
              setFilter("type", currentType === t.value ? undefined : t.value)
            }
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1.5 ${
              currentType === t.value
                ? "bg-slate-800 text-white border-slate-800"
                : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${t.color}`} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Sector filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 mr-1">Sector</span>
        <button
          onClick={() => setFilter("sector", undefined)}
          className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
            !currentSector
              ? "bg-slate-800 text-white border-slate-800"
              : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
          }`}
        >
          All
        </button>
        {SECTORS.map((s) => (
          <button
            key={s}
            onClick={() =>
              setFilter("sector", currentSector === s ? undefined : s)
            }
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors capitalize ${
              currentSector === s
                ? "bg-slate-800 text-white border-slate-800"
                : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
            }`}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
