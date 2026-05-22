// src/app/lobbying/revolving-door/RevolvingDoorClient.tsx
// Client component for the revolving door explorer. Provides search
// filtering by name, government entity, and position.

"use client";

import { useState, useMemo } from "react";
import type { RevolvingDoorPerson } from "@/lib/queries/lobbying";

export function RevolvingDoorClient({
  data,
}: {
  data: RevolvingDoorPerson[];
}) {
  const [search, setSearch] = useState("");
  const [filterGovt, setFilterGovt] = useState<string>("all");

  // Extract unique government entities for filter
  const govtEntities = useMemo(() => {
    const set = new Set<string>();
    for (const d of data) {
      if (d.government_entity) set.add(d.government_entity);
    }
    return Array.from(set).sort();
  }, [data]);

  // Filter data
  const filtered = useMemo(() => {
    let result = data;

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (d) =>
          d.lobbyist_name.toLowerCase().includes(q) ||
          (d.covered_position || "").toLowerCase().includes(q) ||
          (d.government_entity || "").toLowerCase().includes(q) ||
          d.clients.some((c) => c.toLowerCase().includes(q)),
      );
    }

    if (filterGovt !== "all") {
      result = result.filter((d) => d.government_entity === filterGovt);
    }

    return result;
  }, [data, search, filterGovt]);

  return (
    <div>
      {/* Search and filter bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, position, agency, or client..."
          className="flex-1 text-[13px] px-3 py-2 rounded-md border border-[#D9DEE4] bg-white text-[#10132A] placeholder-[#94A3B8] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]"
        />
        <select
          value={filterGovt}
          onChange={(e) => setFilterGovt(e.target.value)}
          className="text-[12px] px-3 py-2 rounded-md border border-[#D9DEE4] bg-white text-[#64748B]"
        >
          <option value="all">All Agencies</option>
          {govtEntities.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      <p className="text-[11px] text-[#94A3B8] mb-3">
        Showing {filtered.length} of {data.length} former officials
      </p>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="border border-dashed border-[#D9DEE4] rounded-lg p-8 text-center">
          <p className="text-[13px] text-[#64748B]">
            {data.length === 0
              ? "No revolving door data available yet. This requires LobbyView data to be loaded."
              : "No results match your search."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((person, i) => (
            <div
              key={`${person.lobbyist_name}_${i}`}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4 hover:border-[#CBD5E1] transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {/* Name and position */}
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-[14px] text-[#10132A]">
                      {person.lobbyist_name}
                    </span>
                    {person.government_entity && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-50 text-red-600">
                        {person.government_entity}
                      </span>
                    )}
                  </div>

                  {/* Former position */}
                  {person.covered_position && (
                    <p className="text-[12px] text-[#64748B] mb-1.5">
                      Former position{" "}
                      <span className="text-[#10132A]">
                        {person.covered_position}
                      </span>
                    </p>
                  )}

                  {/* Current firm */}
                  {person.registrant_name && (
                    <p className="text-[11px] text-[#94A3B8] mb-1.5">
                      Now at{" "}
                      <span className="text-[#64748B]">
                        {person.registrant_name}
                      </span>
                    </p>
                  )}

                  {/* Clients */}
                  {person.clients.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap mt-2">
                      <span className="text-[10px] text-[#94A3B8]">
                        Lobbies for
                      </span>
                      {person.clients.map((client) => (
                        <span
                          key={client}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]"
                        >
                          {client}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="text-right flex-shrink-0">
                  <p className="text-[14px] text-[#10132A]">
                    {person.report_count}
                  </p>
                  <p className="text-[10px] text-[#94A3B8]">filings</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
