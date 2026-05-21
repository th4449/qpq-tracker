// src/app/compare/CompareSearch.tsx
// Client component for searching and selecting entities to compare.
// Uses the /api/v1/search endpoint for typeahead results.

"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search, X, Plus } from "lucide-react";

interface SearchResult {
  id: string;
  name: string;
  type: string;
  description: string | null;
}

export function CompareSearch({ currentIds }: { currentIds: string[] }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);

      if (value.trim().length < 2) {
        setResults([]);
        setIsOpen(false);
        return;
      }

      debounceRef.current = setTimeout(async () => {
        setLoading(true);
        try {
          const resp = await fetch(
            `/api/v1/search?q=${encodeURIComponent(value.trim())}&limit=8`
          );
          const data = await resp.json();
          // Filter out entities already in the comparison
          const filtered = (data.results || []).filter(
            (r: SearchResult) => !currentIds.includes(r.id)
          );
          setResults(filtered);
          setIsOpen(filtered.length > 0);
        } catch {
          setResults([]);
        } finally {
          setLoading(false);
        }
      }, 250);
    },
    [currentIds]
  );

  const addEntity = useCallback(
    (id: string) => {
      const newIds = [...currentIds, id];
      router.push(`/compare?ids=${newIds.join(",")}`);
      setQuery("");
      setResults([]);
      setIsOpen(false);
    },
    [currentIds, router]
  );

  const removeEntity = useCallback(
    (id: string) => {
      const newIds = currentIds.filter((i) => i !== id);
      if (newIds.length < 2) {
        router.push(`/compare${newIds.length ? `?ids=${newIds.join(",")}` : ""}`);
      } else {
        router.push(`/compare?ids=${newIds.join(",")}`);
      }
    },
    [currentIds, router]
  );

  return (
    <div ref={containerRef} className="relative">
      {/* Current entities chips (only shown when entities are selected) */}
      {currentIds.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {currentIds.map((id) => (
            <button
              key={id}
              onClick={() => removeEntity(id)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[10px] text-[#64748B] hover:bg-red-50 hover:text-red-600 transition-colors"
              title="Remove from comparison"
            >
              <X size={10} />
              <span className="max-w-[120px] truncate">{id.slice(0, 8)}...</span>
            </button>
          ))}
        </div>
      )}

      {/* Search input */}
      {currentIds.length < 4 && (
        <div className="relative">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                onFocus={() => results.length > 0 && setIsOpen(true)}
                placeholder={
                  currentIds.length === 0
                    ? "Search for an entity to compare..."
                    : "Add another entity..."
                }
                className="w-full pl-8 pr-3 py-2 text-[11px] text-[#1A3656] bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:ring-1 focus:ring-[#2563EB] focus:border-[#2563EB] placeholder:text-[#94A3B8]"
              />
              {loading && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                  <div className="w-3 h-3 border border-[#94A3B8] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
          </div>

          {/* Dropdown results */}
          {isOpen && results.length > 0 && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-[#E2E8F0] rounded-md shadow-lg max-h-64 overflow-y-auto">
              {results.map((r) => (
                <button
                  key={r.id}
                  onClick={() => addEntity(r.id)}
                  className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-[#F8FAFC] transition-colors border-b border-[#F1F5F9] last:border-b-0"
                >
                  <Plus size={12} className="text-[#94A3B8] mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] text-[#1A3656] truncate">{r.name}</p>
                    <p className="text-[10px] text-[#94A3B8] capitalize">{r.type.replace("_", " ")}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
