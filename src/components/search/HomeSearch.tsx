"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { trackEventOnce } from "@/lib/analytics";

/** Shape of a single search result from the API */
interface SearchResult {
  id: string;
  name: string;
  type:
    | "person"
    | "organization"
    | "pac"
    | "government_body"
    | "legislative_body"
    | "think_tank"
    | "industry";
  description: string | null;
}

/** Human-readable labels for each entity type */
const TYPE_LABELS: Record<SearchResult["type"], string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Agency",
  legislative_body: "Legislative",
  think_tank: "Think Tank",
  industry: "Industry",
};

/**
 * HomeSearch — live autocomplete search bar for the homepage hero section.
 * Fetches results from the internal search API as the user types (debounced)
 * and lists them in a dropdown grouped by entity type.
 */
export function HomeSearch() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  /** Fetch search results from the API */
  const fetchResults = useCallback(async (term: string) => {
    if (term.trim().length === 0) {
      setResults([]);
      setShowDropdown(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(
        `/api/v1/search?q=${encodeURIComponent(term)}`
      );
      if (!response.ok) {
        setResults([]);
        setShowDropdown(false);
        return;
      }
      const data = await response.json();
      const fetched: SearchResult[] = data.results ?? [];
      setResults(fetched);
      setShowDropdown(fetched.length > 0);
    } catch {
      setResults([]);
      setShowDropdown(false);
    } finally {
      setLoading(false);
    }
  }, []);

  /** Handle input changes with a 300ms debounce */
  const handleInputChange = (value: string) => {
    setQuery(value);

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      fetchResults(value);
    }, 300);
  };

  /** Navigate to the selected entity profile page */
  const handleResultClick = (id: string) => {
    setShowDropdown(false);
    setQuery("");
    trackEventOnce("pp_search", { search_source: "home_result" });
    router.push(`/entity/${id}`);
  };

  /** Handle keyboard navigation */
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setShowDropdown(false);
    }
    // Enter key navigates to the full search page
    if (event.key === "Enter" && query.trim().length >= 1) {
      event.preventDefault();
      setShowDropdown(false);
      trackEventOnce("pp_search", { search_source: "home_enter" });
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  /** Close dropdown when clicking outside the search container */
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  /** Cleanup the debounce timer on unmount */
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  /**
   * Group results by entity type so the dropdown shows
   * section headers like "Person", "PAC", etc.
   */
  const groupedResults = results.reduce<Record<string, SearchResult[]>>(
    (groups, result) => {
      const key = result.type;
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(result);
      return groups;
    },
    {}
  );

  return (
    <div ref={containerRef} className="relative w-full max-w-2xl mx-auto">
      {/* Search input with inline search icon */}
      <div className="relative">
        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
          <svg
            className="w-5 h-5 text-white/50"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
            />
          </svg>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (results.length > 0) {
              setShowDropdown(true);
            }
          }}
          placeholder="Search politicians, donors, PACs, bills..."
          className="w-full h-14 pl-12 pr-4 text-[16px] text-white placeholder:text-white/50 bg-white/10 border border-white/20 rounded-lg outline-none focus:ring-2 focus:ring-[#D93025]/50 transition-shadow"
          aria-label="Search entities"
          aria-expanded={showDropdown}
          aria-haspopup="listbox"
          aria-controls="search-results-listbox"
          role="combobox"
          autoComplete="off"
        />

        {/* Loading spinner shown while fetching */}
        {loading && (
          <div className="absolute inset-y-0 right-4 flex items-center">
            <div className="w-4 h-4 border-2 border-white/30 border-t-white/80 rounded-full animate-spin" />
          </div>
        )}
      </div>

      {/* Dropdown results overlay */}
      {showDropdown && (
        <div
          className="absolute z-50 w-full mt-2 bg-[#0F1923] border border-white/15 rounded-lg shadow-lg max-h-[400px] overflow-y-auto"
          role="listbox"
          id="search-results-listbox"
        >
          {Object.entries(groupedResults).map(([type, items]) => (
            <div key={type}>
              {/* Group header for each entity type */}
              <div className="text-[10px] uppercase tracking-[0.1em] text-white/40 px-4 py-2">
                {TYPE_LABELS[type as SearchResult["type"]] ?? type}
              </div>

              {/* Individual result items */}
              {items.map((result) => (
                <div
                  key={result.id}
                  role="option"
                  aria-selected={false}
                  onClick={() => handleResultClick(result.id)}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-white/10 cursor-pointer transition-colors"
                >
                  {/* Entity name and type badge */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] text-white font-medium">
                        {result.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
                        {TYPE_LABELS[result.type]}
                      </span>
                    </div>

                    {/* Optional description, truncated to one line */}
                    {result.description && (
                      <p className="text-[12px] text-white/50 truncate mt-0.5">
                        {result.description}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
