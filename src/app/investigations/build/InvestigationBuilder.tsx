// src/app/investigations/build/InvestigationBuilder.tsx
// Interactive investigation builder. Users search for entities,
// add them to a selection, then click "Investigate" to fetch all
// connections between them via the data engine API.

"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import type {
  InvestigationData,
  InvestigationEntity,
  InvestigationOutcome,
} from "@/lib/queries/investigations";

// Entity type badges
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Org",
  pac: "PAC",
  government_body: "Gov",
  legislative_body: "Leg",
  think_tank: "Think Tank",
};

const DOT_COLORS: Record<string, string> = {
  person: "#3B82F6",
  organization: "#22C55E",
  pac: "#F97316",
  government_body: "#EF4444",
  legislative_body: "#A855F7",
  think_tank: "#14B8A6",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

type SearchResult = {
  id: string;
  name: string;
  type: string;
  description: string | null;
};

export function InvestigationBuilder() {
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedEntities, setSelectedEntities] = useState<SearchResult[]>([]);
  const [investigationData, setInvestigationData] =
    useState<InvestigationData | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewTab, setViewTab] = useState<
    "relationships" | "money" | "timeline"
  >("relationships");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced search
  useEffect(() => {
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(
          `/api/v1/search?q=${encodeURIComponent(query)}&limit=8`
        );
        const json = await res.json();
        setSearchResults(json.results || []);
      } catch {
        setSearchResults([]);
      }
      setSearchLoading(false);
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Add entity to selection
  function addEntity(entity: SearchResult) {
    if (selectedEntities.some((e) => e.id === entity.id)) return;
    if (selectedEntities.length >= 20) return;
    setSelectedEntities((prev) => [...prev, entity]);
    setQuery("");
    setSearchResults([]);
    // Clear previous results when selection changes
    setInvestigationData(null);
  }

  // Remove entity from selection
  function removeEntity(id: string) {
    setSelectedEntities((prev) => prev.filter((e) => e.id !== id));
    setInvestigationData(null);
  }

  // Run the investigation
  const investigate = useCallback(async () => {
    if (selectedEntities.length < 2) return;
    setLoading(true);
    try {
      const res = await fetch("/api/v1/investigations/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityIds: selectedEntities.map((e) => e.id),
        }),
      });
      const data = await res.json();
      if (data.error) {
        setInvestigationData(null);
      } else {
        setInvestigationData(data);
      }
    } catch {
      setInvestigationData(null);
    }
    setLoading(false);
  }, [selectedEntities]);

  // Entity lookup map from investigation data
  const entityMap = new Map<string, InvestigationEntity>();
  if (investigationData) {
    for (const e of investigationData.entities) entityMap.set(e.id, e);
  }

  // Group donations by flow
  const donationFlows = investigationData
    ? (() => {
        const flows = new Map<
          string,
          { donor: string; recipient: string; total: number; count: number }
        >();
        for (const d of investigationData.donations) {
          const key = `${d.donor_id}→${d.recipient_id}`;
          const ex = flows.get(key);
          if (ex) {
            ex.total += d.amount || 0;
            ex.count += 1;
          } else {
            flows.set(key, {
              donor: d.donor_id,
              recipient: d.recipient_id,
              total: d.amount || 0,
              count: 1,
            });
          }
        }
        return Array.from(flows.values()).sort((a, b) => b.total - a.total);
      })()
    : [];

  // Outcome map
  const outcomeMap = new Map<string, InvestigationOutcome>();
  if (investigationData) {
    for (const o of investigationData.outcomes) outcomeMap.set(o.id, o);
  }

  return (
    <div>
      {/* Search box */}
      <div className="relative mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a politician, PAC, company, or lobbyist..."
          className="w-full px-4 py-3 text-[14px] border border-[#D9DEE4] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6] bg-white text-[#10132A] placeholder-[#94A3B8]"
        />
        {searchLoading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <div className="w-4 h-4 border-2 border-[#94A3B8] border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Search results dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D9DEE4] rounded-lg shadow-lg z-50 max-h-64 overflow-y-auto">
            {searchResults.map((result) => {
              const alreadyAdded = selectedEntities.some(
                (e) => e.id === result.id
              );
              return (
                <button
                  key={result.id}
                  onClick={() => addEntity(result)}
                  disabled={alreadyAdded}
                  className={`w-full text-left px-4 py-3 border-b border-[#F1F5F9] last:border-b-0 transition-colors ${
                    alreadyAdded
                      ? "opacity-40 cursor-not-allowed"
                      : "hover:bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{
                        backgroundColor:
                          DOT_COLORS[result.type] || "#64748B",
                      }}
                    />
                    <span className="text-[13px] text-[#10132A]">
                      {result.name}
                    </span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded uppercase ${TYPE_COLORS[result.type] || "bg-slate-100 text-slate-600"}`}
                    >
                      {TYPE_LABELS[result.type] || result.type}
                    </span>
                    {alreadyAdded && (
                      <span className="text-[9px] text-[#94A3B8] ml-auto">
                        Added
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected entities */}
      {selectedEntities.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] font-medium">
              Selected ({selectedEntities.length}/20)
            </p>
            <button
              onClick={() => {
                setSelectedEntities([]);
                setInvestigationData(null);
              }}
              className="text-[10px] text-[#94A3B8] hover:text-[#EF4444] transition-colors"
            >
              Clear all
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedEntities.map((entity) => (
              <div
                key={entity.id}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-[12px]"
              >
                <div
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{
                    backgroundColor: DOT_COLORS[entity.type] || "#64748B",
                  }}
                />
                <span className="text-[#10132A]">{entity.name}</span>
                <button
                  onClick={() => removeEntity(entity.id)}
                  className="text-[#CBD5E1] hover:text-[#EF4444] ml-1 transition-colors"
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Investigate button */}
      {selectedEntities.length >= 2 && !investigationData && (
        <button
          onClick={investigate}
          disabled={loading}
          className="mb-8 text-[13px] px-6 py-3 rounded-lg bg-[#10132A] text-white hover:bg-[#1a1a2e] transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          {loading ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Analyzing connections...
            </>
          ) : (
            <>
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="w-4 h-4"
              >
                <circle cx="7" cy="7" r="5" />
                <path d="M11 11l3 3" />
              </svg>
              Investigate {selectedEntities.length} Entities
            </>
          )}
        </button>
      )}

      {selectedEntities.length === 1 && (
        <p className="text-[12px] text-[#94A3B8] mb-8">
          Add at least one more entity to investigate connections between them.
        </p>
      )}

      {/* Results */}
      {investigationData && (
        <div>
          {/* Stats bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <p className="text-[10px] text-[#94A3B8] uppercase">
                Entities
              </p>
              <p className="text-[18px] text-[#1A3656] mt-1">
                {investigationData.entities.length}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <p className="text-[10px] text-[#94A3B8] uppercase">
                Tracked Donations
              </p>
              <p className="text-[18px] text-[#1A3656] mt-1">
                {formatCurrency(investigationData.totalDonationAmount)}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <p className="text-[10px] text-[#94A3B8] uppercase">
                Relationships
              </p>
              <p className="text-[18px] text-[#1A3656] mt-1">
                {investigationData.relationshipCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <p className="text-[10px] text-[#94A3B8] uppercase">
                Outcomes
              </p>
              <p className="text-[18px] text-[#1A3656] mt-1">
                {investigationData.outcomeCount}
              </p>
            </div>
          </div>

          {/* Tab bar */}
          <div className="flex items-center gap-1 mb-6 border-b border-[#E2E8F0] pb-3">
            {(
              [
                { key: "relationships", label: "Relationships" },
                { key: "money", label: "Money Flow" },
                { key: "timeline", label: "Timeline" },
              ] as { key: typeof viewTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setViewTab(tab.key)}
                className={`text-[12px] px-4 py-2 rounded-md transition-colors ${
                  viewTab === tab.key
                    ? "bg-[#10132A] text-white"
                    : "text-[#64748B] hover:bg-[#F5F7FA]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Relationships tab */}
          {viewTab === "relationships" && (
            <div className="space-y-4">
              {investigationData.relationships.length === 0 ? (
                <p className="text-[12px] text-[#94A3B8] text-center py-8">
                  No relationships found between these entities.
                </p>
              ) : (
                <div className="space-y-2 max-h-[600px] overflow-y-auto">
                  {investigationData.relationships
                    .slice(0, 50)
                    .map((rel) => {
                      const source = entityMap.get(rel.source_entity_id);
                      const target = rel.target_entity_id
                        ? entityMap.get(rel.target_entity_id)
                        : null;
                      const outcome = rel.target_outcome_id
                        ? outcomeMap.get(rel.target_outcome_id)
                        : null;
                      return (
                        <div
                          key={rel.id}
                          className="flex items-start gap-3 p-3 rounded border border-[#F1F5F9] bg-white"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Link
                                href={`/entity/${rel.source_entity_id}`}
                                prefetch={false}
                                className="text-[12px] text-[#2563EB] hover:underline font-medium"
                              >
                                {source?.name || "Unknown"}
                              </Link>
                              <span className="text-[10px] text-[#94A3B8] italic">
                                {rel.type.replace(/_/g, " ")}
                              </span>
                              {target && (
                                <Link
                                  href={`/entity/${target.id}`}
                                  prefetch={false}
                                  className="text-[12px] text-[#2563EB] hover:underline font-medium"
                                >
                                  {target.name}
                                </Link>
                              )}
                              {outcome && (
                                <Link
                                  href={`/bill/${outcome.id}`}
                                  prefetch={false}
                                  className="text-[12px] text-[#2563EB] hover:underline font-medium"
                                >
                                  {outcome.title}
                                </Link>
                              )}
                            </div>
                            {rel.description && (
                              <p className="text-[10px] text-[#94A3B8] mt-1 line-clamp-2">
                                {rel.description}
                              </p>
                            )}
                          </div>
                          {rel.date && (
                            <span className="text-[10px] text-[#CBD5E1] flex-shrink-0">
                              {new Date(rel.date).toLocaleDateString(
                                "en-US",
                                { month: "short", year: "numeric", timeZone: "UTC" }
                              )}
                            </span>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Outcomes */}
              {investigationData.outcomes.length > 0 && (
                <div className="mt-4">
                  <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-2 font-medium">
                    Policy Outcomes
                  </p>
                  <div className="space-y-2">
                    {investigationData.outcomes.map((o) => (
                      <Link
                        key={o.id}
                        href={`/bill/${o.id}`}
                        prefetch={false}
                        className="block p-3 rounded border border-[#F1F5F9] bg-white hover:shadow-sm transition-shadow"
                      >
                        <span className="text-[12px] text-[#10132A]">
                          {o.title}
                        </span>
                        <span className="text-[9px] ml-2 px-1.5 py-0.5 rounded uppercase bg-pink-100 text-pink-700">
                          {o.type}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Money flow tab */}
          {viewTab === "money" && (
            <div className="space-y-2">
              {donationFlows.length === 0 ? (
                <p className="text-[12px] text-[#94A3B8] text-center py-8">
                  No tracked donations found between these entities.
                </p>
              ) : (
                donationFlows.slice(0, 30).map((flow, i) => {
                  const donor = entityMap.get(flow.donor);
                  const recip = entityMap.get(flow.recipient);
                  const maxTotal = donationFlows[0]?.total || 1;
                  const barWidth = Math.max(
                    5,
                    Math.round((flow.total / maxTotal) * 100)
                  );
                  return (
                    <div
                      key={i}
                      className="p-3 rounded border border-[#F1F5F9] bg-white"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <Link
                          href={`/entity/${flow.donor}`}
                          prefetch={false}
                          className="text-[12px] text-[#2563EB] hover:underline font-medium truncate"
                        >
                          {donor?.name || "Unknown"}
                        </Link>
                        <span className="text-[10px] text-[#94A3B8]">
                          →
                        </span>
                        <Link
                          href={`/entity/${flow.recipient}`}
                          prefetch={false}
                          className="text-[12px] text-[#2563EB] hover:underline font-medium truncate"
                        >
                          {recip?.name || "Unknown"}
                        </Link>
                        <span className="text-[12px] font-mono text-[#10132A] ml-auto flex-shrink-0">
                          {formatCurrency(flow.total)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-[#F1F5F9] rounded-full h-1.5">
                          <div
                            className="h-1.5 rounded-full bg-[#3B82F6]"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="text-[9px] text-[#CBD5E1] flex-shrink-0">
                          {flow.count} donation
                          {flow.count !== 1 ? "s" : ""}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <p className="text-[10px] text-[#CBD5E1] italic mt-4">
                Dollar figures represent QPQ-tracked donations only.
              </p>
            </div>
          )}

          {/* Timeline tab */}
          {viewTab === "timeline" && (
            <div>
              {(() => {
                const events: {
                  date: string;
                  type: string;
                  label: string;
                  detail: string;
                }[] = [];

                for (const d of investigationData.donations) {
                  if (!d.date) continue;
                  const donor = entityMap.get(d.donor_id);
                  const recip = entityMap.get(d.recipient_id);
                  events.push({
                    date: d.date,
                    type: "donation",
                    label: `${donor?.name || "Unknown"} → ${recip?.name || "Unknown"}`,
                    detail: formatCurrency(d.amount || 0),
                  });
                }
                for (const r of investigationData.relationships) {
                  if (!r.date) continue;
                  const source = entityMap.get(r.source_entity_id);
                  events.push({
                    date: r.date,
                    type: "relationship",
                    label: `${source?.name || "Unknown"} ${r.type.replace(/_/g, " ")}`,
                    detail: r.description || "",
                  });
                }
                for (const o of investigationData.outcomes) {
                  const date = o.date;
                  if (!date) continue;
                  events.push({
                    date,
                    type: "outcome",
                    label: o.title,
                    detail: `${o.type} — ${o.status || "unknown"}`,
                  });
                }
                events.sort(
                  (a, b) =>
                    new Date(a.date).getTime() - new Date(b.date).getTime()
                );

                if (events.length === 0) {
                  return (
                    <p className="text-[12px] text-[#94A3B8] text-center py-8">
                      No dated events found for these entities.
                    </p>
                  );
                }

                return (
                  <div className="relative">
                    <div className="absolute left-[7px] top-0 bottom-0 w-px bg-[#E2E8F0]" />
                    <div className="space-y-3 ml-6">
                      {events.slice(0, 50).map((event, i) => {
                        const dotColor =
                          event.type === "donation"
                            ? "#3B82F6"
                            : event.type === "outcome"
                              ? "#EF4444"
                              : "#22C55E";
                        return (
                          <div key={i} className="relative pl-4">
                            <div
                              className="absolute -left-[17px] top-1.5 w-3 h-3 rounded-full border-2 border-white"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="p-3 rounded border border-[#F1F5F9] bg-white">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-[10px] text-[#CBD5E1] font-mono">
                                  {new Date(event.date).toLocaleDateString(
                                    "en-US",
                                    {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                      timeZone: "UTC",
                                    }
                                  )}
                                </span>
                                <span
                                  className={`text-[9px] px-1.5 py-0.5 rounded uppercase ${
                                    event.type === "donation"
                                      ? "bg-blue-50 text-blue-600"
                                      : event.type === "outcome"
                                        ? "bg-red-50 text-red-600"
                                        : "bg-green-50 text-green-600"
                                  }`}
                                >
                                  {event.type}
                                </span>
                              </div>
                              <p className="text-[12px] text-[#10132A]">
                                {event.label}
                              </p>
                              {event.detail && (
                                <p className="text-[10px] text-[#94A3B8] mt-0.5">
                                  {event.detail}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Run again button */}
          <div className="mt-6 flex items-center gap-3">
            <button
              onClick={investigate}
              disabled={loading}
              className="text-[12px] px-4 py-2 rounded-md border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors disabled:opacity-50"
            >
              Refresh Data
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
