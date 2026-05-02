"use client";

// src/components/graph/SankeyFilterPanel.tsx
// Filter panel for the Sankey visualization with preset buttons
// (All Democrats, All Republicans, by sector) and an entity search
// that lets users add/remove individual entities from the view.
//
// Emits the selected filter state upward to SankeyView via onChange.

import { useState, useCallback, useRef } from "react";

export type FilterPreset = "all" | "democrats" | "republicans" | "custom";

export type SankeyFilterState = {
  preset: FilterPreset;
  sector: string;
  searchQuery: string;
  selectedEntityIds: string[];
};

type EntitySearchResult = {
  id: string;
  name: string;
  type: string;
};

const PRESETS: { id: FilterPreset; label: string; description: string }[] = [
  { id: "all", label: "All", description: "Show all tracked entities" },
  { id: "democrats", label: "Democrats", description: "Filter to Democratic party members and aligned PACs" },
  { id: "republicans", label: "Republicans", description: "Filter to Republican party members and aligned PACs" },
  { id: "custom", label: "Custom", description: "Search and select specific entities" },
];

export function SankeyFilterPanel({
  sectors,
  activeSector,
  activePreset = "all",
  onSectorChange,
  onPresetChange,
}: {
  sectors: string[];
  activeSector: string;
  activePreset?: FilterPreset;
  onSectorChange: (sector: string) => void;
  onPresetChange: (preset: FilterPreset) => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EntitySearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  // Search entities as user types
  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query)}&limit=8`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
        }
      } catch {
        // Silently ignore
      }
      setSearching(false);
    }, 300);
  }, []);

  function sectorLabel(s: string): string {
    const labels: Record<string, string> = {
      all: "All sectors",
      crypto: "Crypto / Digital Assets",
      israel_lobby: "Israel Lobby",
      energy_fossil_fuels: "Energy / Fossil Fuels",
      defense: "Defense / Military-Industrial",
      pharmaceuticals: "Pharmaceuticals",
      insider_trading: "Stock Trading / Insider",
      tech_ai: "Tech / AI",
      finance_banking: "Finance / Banking",
      sugar: "Sugar",
      corn: "Corn / Ethanol",
      utilities: "Electric Utilities",
      insurance: "Insurance / Health Plans",
      agriculture: "Agriculture",
      trump_inc: "Trump Inc",
    };
    return labels[s] ?? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return (
    <div className="flex flex-wrap items-center gap-3 mb-5">
      {/* Preset buttons */}
      <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: "rgba(0,0,0,0.04)" }}>
        {/* Hide party presets until we have fuller party metadata coverage */}
        {PRESETS.filter((p) => p.id !== "democrats" && p.id !== "republicans").map((p) => (
          <button
            key={p.id}
            onClick={() => {
              onPresetChange(p.id);
              if (p.id === "custom") setShowSearch(true);
              else setShowSearch(false);
            }}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-lg transition-all duration-200 ${
              activePreset === p.id
                ? "bg-white text-[#10132A] shadow-sm"
                : "text-[#64748B] hover:text-[#10132A] hover:bg-white/50"
            }`}
            title={p.description}
          >
            {p.id === "democrats" && (
              <span className="inline-block w-2 h-2 rounded-full bg-[#2563EB] mr-1.5 align-middle" />
            )}
            {p.id === "republicans" && (
              <span className="inline-block w-2 h-2 rounded-full bg-[#DC2626] mr-1.5 align-middle" />
            )}
            {p.label}
          </button>
        ))}
      </div>

      {/* Sector selector */}
      <select
        value={activeSector}
        onChange={(e) => onSectorChange(e.target.value)}
        className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70
                   shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400
                   outline-none appearance-none cursor-pointer"
        style={{
          backgroundImage: "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "right 8px center",
          backgroundSize: "10px",
          paddingRight: "28px",
        }}
      >
        {sectors.map((s) => (
          <option key={s} value={s}>{sectorLabel(s)}</option>
        ))}
      </select>

      {/* Entity search (visible in custom mode) */}
      {showSearch && (
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search entities..."
            className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 w-[220px] bg-white/70
                       shadow-sm focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none"
          />
          {searching && (
            <div className="absolute right-2 top-2.5">
              <div className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          {searchResults.length > 0 && (
            <div
              className="absolute top-full mt-1 left-0 w-[300px] bg-white rounded-xl shadow-xl border border-[#D9DEE4]/60 z-50 max-h-[240px] overflow-y-auto"
            >
              {searchResults.map((r) => (
                <button
                  key={r.id}
                  className="w-full text-left px-3 py-2 text-[12px] hover:bg-[#F5F7FA] transition-colors flex items-center gap-2 border-b border-[#F5F7FA] last:border-0"
                  onClick={() => {
                    // Navigate to entity profile
                    window.location.href = `/entity/${r.id}`;
                  }}
                >
                  <span className="text-[#10132A] font-medium truncate">{r.name}</span>
                  <span className="text-[10px] text-[#94A3B8] ml-auto flex-shrink-0">{r.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
