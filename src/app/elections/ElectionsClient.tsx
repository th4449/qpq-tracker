// src/app/elections/ElectionsClient.tsx
// Client-side filtering and display for the Elections page.
// Renders race cards showing the full influence chain:
// donors → candidate → election result → votes on legislation.

"use client";

import { useState, useMemo } from "react";
import Link from "next/link";

// ── Types matching the server query module ──────────────────────────

type DonorSummary = {
  entityId: string;
  name: string;
  type: string;
  totalGiven: number;
  sectors: string[];
};

type VoteSummary = {
  outcomeId: string;
  title: string;
  votePosition: string;
  status: string | null;
};

type RaceCard = {
  candidateId: string;
  candidateName: string;
  party: string | null;
  office: string;
  state: string;
  district: string | null;
  electionYear: number;
  won: boolean;
  totalRaised: number;
  totalPacMoney: number;
  ieOpposingMoney: number;
  topDonors: DonorSummary[];
  topOpposers: DonorSummary[];
  keyVotes: VoteSummary[];
  donorSectors: string[];
};

// ── Helpers ─────────────────────────────────────────────────────────

const fmtDollar = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);

const fmtCompact = (n: number) => {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return fmtDollar(n);
};

function partyColor(party: string | null) {
  if (party === "D" || party === "DEM") return "#2563EB";
  if (party === "R" || party === "REP") return "#DC2626";
  return "#7C3AED";
}

function partyLabel(party: string | null) {
  if (party === "D" || party === "DEM") return "Democrat";
  if (party === "R" || party === "REP") return "Republican";
  if (party === "I" || party === "IND") return "Independent";
  return party || "Unknown";
}

function sectorLabel(s: string) {
  const labels: Record<string, string> = {
    crypto: "Crypto",
    defense: "Defense",
    energy_fossil_fuels: "Energy",
    finance_banking: "Finance",
    insurance: "Insurance",
    israel_lobby: "Israel Lobby",
    pharmaceuticals: "Pharma",
    tech_ai: "Tech / AI",
    utilities: "Utilities",
    agriculture: "Agriculture",
    chemicals: "Chemicals",
    corn: "Corn",
    sugar: "Sugar",
  };
  return labels[s] ?? s.replace(/_/g, " ");
}

// ── Component ───────────────────────────────────────────────────────

export function ElectionsClient({
  races,
  years,
  states,
}: {
  races: RaceCard[];
  years: number[];
  states: string[];
}) {
  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterState, setFilterState] = useState<string>("all");
  const [filterParty, setFilterParty] = useState<string>("all");
  const [filterOutcome, setFilterOutcome] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("pac_money");
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  // Apply filters
  const filtered = useMemo(() => {
    let result = races;
    if (filterYear !== "all") {
      result = result.filter((r) => r.electionYear === Number(filterYear));
    }
    if (filterState !== "all") {
      result = result.filter((r) => r.state === filterState);
    }
    if (filterParty !== "all") {
      result = result.filter((r) => r.party === filterParty);
    }
    if (filterOutcome === "won") {
      result = result.filter((r) => r.won);
    } else if (filterOutcome === "lost") {
      result = result.filter((r) => !r.won);
    } else if (filterOutcome === "pac_targeted") {
      result = result.filter((r) => !r.won && r.ieOpposingMoney > 0);
    }

    // Sort
    if (sortBy === "pac_money") {
      result = [...result].sort((a, b) => (b.totalPacMoney + b.ieOpposingMoney) - (a.totalPacMoney + a.ieOpposingMoney));
    } else if (sortBy === "total_raised") {
      result = [...result].sort((a, b) => b.totalRaised - a.totalRaised);
    } else if (sortBy === "votes") {
      result = [...result].sort((a, b) => b.keyVotes.length - a.keyVotes.length);
    } else if (sortBy === "donors") {
      result = [...result].sort((a, b) => b.topDonors.length - a.topDonors.length);
    } else if (sortBy === "opposing") {
      result = [...result].sort((a, b) => b.ieOpposingMoney - a.ieOpposingMoney);
    }

    return result;
  }, [races, filterYear, filterState, filterParty, filterOutcome, sortBy]);

  return (
    <div>
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <select
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
          className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 8px center",
            backgroundSize: "10px",
            paddingRight: "28px",
          }}
        >
          <option value="all">All cycles</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          value={filterState}
          onChange={(e) => setFilterState(e.target.value)}
          className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 8px center",
            backgroundSize: "10px",
            paddingRight: "28px",
          }}
        >
          <option value="all">All states</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={filterParty}
          onChange={(e) => setFilterParty(e.target.value)}
          className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 8px center",
            backgroundSize: "10px",
            paddingRight: "28px",
          }}
        >
          <option value="all">All parties</option>
          <option value="R">Republican</option>
          <option value="D">Democrat</option>
          <option value="I">Independent</option>
        </select>

        <select
          value={filterOutcome}
          onChange={(e) => setFilterOutcome(e.target.value)}
          className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 8px center",
            backgroundSize: "10px",
            paddingRight: "28px",
          }}
        >
          <option value="all">Won &amp; Lost</option>
          <option value="won">Won only</option>
          <option value="lost">Lost only</option>
          <option value="pac_targeted">PAC-targeted defeats</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "right 8px center",
            backgroundSize: "10px",
            paddingRight: "28px",
          }}
        >
          <option value="pac_money">Sort by PAC money</option>
          <option value="opposing">Sort by opposing spend</option>
          <option value="total_raised">Sort by total raised</option>
          <option value="votes">Sort by legislative votes</option>
          <option value="donors">Sort by donor count</option>
        </select>

        <span className="text-[12px] text-[#64748B] ml-auto">
          {filtered.length} of {races.length} races
        </span>
      </div>

      {/* Race cards grid */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-[#64748B] text-[14px]">
          No races match these filters. Try broadening your selection.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((race) => {
            const isExpanded = expandedCard === race.candidateId;
            const hasFullChain = race.topDonors.length > 0 && race.keyVotes.length > 0;

            return (
              <div
                key={race.candidateId + race.electionYear}
                className="bg-white/90 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow"
              >
                {/* Card header — candidate info */}
                <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/30">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: partyColor(race.party) }}
                        title={partyLabel(race.party)}
                      />
                      <Link
                        href={`/entity/${race.candidateId}`}
                        className="text-[16px] font-semibold text-[#10132A] hover:text-[#2563EB] transition-colors truncate"
                      >
                        {race.candidateName}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {!race.won && race.ieOpposingMoney > 0 && (
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B] font-medium uppercase tracking-wide">
                          PAC-targeted defeat
                        </span>
                      )}
                      {hasFullChain && (
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] font-medium uppercase tracking-wide">
                          Full chain
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                    <span>{race.office}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    <span>{race.state}{race.district ? `-${race.district}` : ""}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    <span>{race.electionYear}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    <span
                      className={race.won ? "text-[#16A34A] font-medium" : "text-[#DC2626] font-medium"}
                    >
                      {race.won ? "Won" : "Lost"}
                    </span>
                  </div>
                </div>

                {/* Money summary strip */}
                <div className={`grid ${race.ieOpposingMoney > 0 ? "grid-cols-3" : "grid-cols-2"} gap-px bg-[#F5F7FA]`}>
                  <div className="bg-white px-4 py-3">
                    <div className="text-[18px] font-bold text-[#10132A] tracking-tight">
                      {fmtCompact(race.totalPacMoney)}
                    </div>
                    <div className="text-[9px] text-[#94A3B8] uppercase tracking-wide mt-0.5">
                      Tracked PAC money
                    </div>
                  </div>
                  {race.ieOpposingMoney > 0 && (
                    <div className="bg-white px-4 py-3">
                      <div className="text-[18px] font-bold text-[#DC2626] tracking-tight">
                        {fmtCompact(race.ieOpposingMoney)}
                      </div>
                      <div className="text-[9px] text-[#94A3B8] uppercase tracking-wide mt-0.5">
                        Spent against
                      </div>
                    </div>
                  )}
                  <div className="bg-white px-4 py-3">
                    <div className="text-[18px] font-bold text-[#10132A] tracking-tight">
                      {fmtCompact(race.totalRaised)}
                    </div>
                    <div className="text-[9px] text-[#94A3B8] uppercase tracking-wide mt-0.5">
                      Total raised
                    </div>
                  </div>
                </div>

                {/* Influence chain — always visible */}
                <div className="px-5 py-4 space-y-4">
                  {/* Top donors */}
                  {race.topDonors.length > 0 && (
                    <div>
                      <div className="text-[10px] text-[#94A3B8] uppercase tracking-wide font-medium mb-2">
                        Top donors
                      </div>
                      <div className="space-y-1.5">
                        {race.topDonors.slice(0, isExpanded ? 5 : 3).map((d) => (
                          <div
                            key={d.entityId}
                            className="flex items-center gap-2 text-[12px]"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C2A861] flex-shrink-0" />
                            <Link
                              href={`/entity/${d.entityId}`}
                              className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate"
                            >
                              {d.name}
                            </Link>
                            <span className="text-[11px] text-[#16A34A] ml-auto flex-shrink-0 font-mono">
                              {fmtCompact(d.totalGiven)}
                            </span>
                          </div>
                        ))}
                      </div>
                      {/* Donor sector chips */}
                      {race.donorSectors.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {race.donorSectors.slice(0, 4).map((s) => (
                            <span
                              key={s}
                              className="text-[9px] px-2 py-0.5 rounded-full bg-[#F5F7FA] text-[#64748B] border border-[#D9DEE4]/40"
                            >
                              {sectorLabel(s)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Opposing spenders (PACs that spent money against this candidate) */}
                  {race.topOpposers.length > 0 && (
                    <div>
                      <div className="text-[10px] text-[#DC2626]/70 uppercase tracking-wide font-medium mb-2">
                        Spent against this candidate
                      </div>
                      <div className="space-y-1.5">
                        {race.topOpposers.slice(0, isExpanded ? 5 : 3).map((d) => (
                          <div
                            key={d.entityId}
                            className="flex items-center gap-2 text-[12px]"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626] flex-shrink-0" />
                            <Link
                              href={`/entity/${d.entityId}`}
                              className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate"
                            >
                              {d.name}
                            </Link>
                            <span className="text-[11px] text-[#DC2626] ml-auto flex-shrink-0 font-mono">
                              {fmtCompact(d.totalGiven)}
                            </span>
                          </div>
                        ))}
                      </div>
                      {/* Opposing sector chips */}
                      {race.topOpposers.flatMap((d) => d.sectors).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {Array.from(new Set(race.topOpposers.flatMap((d) => d.sectors))).slice(0, 4).map((s) => (
                            <span
                              key={s}
                              className="text-[9px] px-2 py-0.5 rounded-full bg-[#FEE2E2]/50 text-[#991B1B] border border-[#FCA5A5]/40"
                            >
                              {sectorLabel(s)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Connecting arrow */}
                  {race.topDonors.length > 0 && race.keyVotes.length > 0 && (
                    <div className="flex items-center gap-2 py-1">
                      <div className="h-px flex-1 bg-gradient-to-r from-[#C2A861]/40 to-transparent" />
                      <span className="text-[10px] text-[#94A3B8] italic">
                        gave money, then voted
                      </span>
                      <div className="h-px flex-1 bg-gradient-to-l from-[#7B2D3A]/40 to-transparent" />
                    </div>
                  )}

                  {/* Key votes */}
                  {race.keyVotes.length > 0 && (
                    <div>
                      <div className="text-[10px] text-[#94A3B8] uppercase tracking-wide font-medium mb-2">
                        Key votes after election
                      </div>
                      <div className="space-y-1.5">
                        {race.keyVotes.slice(0, isExpanded ? 10 : 3).map((v) => (
                          <div
                            key={v.outcomeId}
                            className="flex items-start gap-2 text-[12px]"
                          >
                            <span
                              className={`flex-shrink-0 text-[9px] px-1.5 py-0.5 rounded font-medium mt-0.5 ${
                                v.votePosition === "Yea" || v.votePosition === "Yes"
                                  ? "bg-[#DCFCE7] text-[#166534]"
                                  : v.votePosition === "Nay" || v.votePosition === "No"
                                  ? "bg-[#FEE2E2] text-[#991B1B]"
                                  : "bg-[#F5F7FA] text-[#64748B]"
                              }`}
                            >
                              {v.votePosition}
                            </span>
                            <Link
                              href={`/bill/${v.outcomeId}`}
                              className="text-[#10132A] hover:text-[#2563EB] transition-colors leading-snug"
                            >
                              {v.title.length > 80
                                ? v.title.slice(0, 78) + "..."
                                : v.title}
                            </Link>
                          </div>
                        ))}
                        {!isExpanded && race.keyVotes.length > 3 && (
                          <div className="text-[11px] text-[#94A3B8]">
                            +{race.keyVotes.length - 3} more votes
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* No data states */}
                  {race.topDonors.length === 0 && race.keyVotes.length === 0 && (
                    <div className="text-[12px] text-[#94A3B8] italic py-2">
                      Donation and vote data still being ingested for this race.
                    </div>
                  )}
                </div>

                {/* Expand / collapse footer */}
                {(race.topDonors.length > 3 || race.keyVotes.length > 3) && (
                  <div className="border-t border-[#D9DEE4]/30">
                    <button
                      onClick={() =>
                        setExpandedCard(isExpanded ? null : race.candidateId)
                      }
                      className="w-full py-2.5 text-[11px] text-[#64748B] hover:text-[#10132A] transition-colors font-medium"
                    >
                      {isExpanded ? "Show less" : "Show full influence chain"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Methodology footnote */}
      <div className="mt-10 pt-6 border-t border-[#D9DEE4]/40">
        <p className="text-[11px] text-[#94A3B8] leading-relaxed max-w-3xl">
          Dollar figures shown are QPQ-tracked donations and PAC contributions, not
          full FEC cycle receipts. &quot;Spent against&quot; shows independent expenditures
          where a PAC spent money opposing a candidate. &quot;Full chain&quot; means this
          candidate has at least one tracked donor and at least one recorded
          legislative vote, completing the money-to-policy chain. &quot;PAC-targeted
          defeat&quot; means the candidate lost after PACs spent independent expenditure
          money against them. Election results sourced from FEC filings. Vote
          records sourced from congress.gov roll call data.
        </p>
      </div>
    </div>
  );
}
