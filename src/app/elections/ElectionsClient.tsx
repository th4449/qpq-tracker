// src/app/elections/ElectionsClient.tsx
// Client-side filtering and display for the Elections page. Renders one
// card per candidate-cycle: tracked money by kind (direct PAC, IE support,
// IE oppose, each labelled and never summed), then roll-call votes dated
// after the election.

"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { RaceCard, DonorSummary, MoneyKind } from "@/lib/queries/election-impact";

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

const fmtDate = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
};

function partyColor(party: string | null) {
  if (party === "D" || party === "DEM" || party === "Democrat") return "#2563EB";
  if (party === "R" || party === "REP" || party === "Republican") return "#DC2626";
  return "#7C3AED";
}

function partyLabel(party: string | null) {
  if (party === "D" || party === "DEM" || party === "Democrat") return "Democrat";
  if (party === "R" || party === "REP" || party === "Republican") return "Republican";
  if (party === "I" || party === "IND" || party === "Independent") return "Independent";
  return party || "Unknown";
}

function partyKey(party: string | null): "D" | "R" | "I" | null {
  const l = partyLabel(party);
  if (l === "Democrat") return "D";
  if (l === "Republican") return "R";
  if (l === "Independent") return "I";
  return null;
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

const KIND_LABEL: Record<MoneyKind, string> = {
  direct: "direct PAC",
  ie_support: "IE support",
  ie_oppose: "IE oppose",
};

type SortKey = "direct" | "ie_support" | "ie_oppose" | "votes_after";
type MoneyFilter = "all" | "direct" | "ie_support" | "ie_oppose";

// ── Component ───────────────────────────────────────────────────────

export function ElectionsClient({
  races,
  years,
  states,
  anySourcedResult,
}: {
  races: RaceCard[];
  years: number[];
  states: string[];
  anySourcedResult: boolean;
}) {
  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterState, setFilterState] = useState<string>("all");
  const [filterParty, setFilterParty] = useState<string>("all");
  const [filterMoney, setFilterMoney] = useState<MoneyFilter>("all");
  const [filterOutcome, setFilterOutcome] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("direct");
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  const filtered = useMemo(() => {
    let result = races;
    if (filterYear !== "all") {
      result = result.filter((r) => r.electionYear === Number(filterYear));
    }
    if (filterState !== "all") {
      result = result.filter((r) => r.state === filterState);
    }
    if (filterParty !== "all") {
      result = result.filter((r) => partyKey(r.party) === filterParty);
    }
    if (filterMoney === "direct") result = result.filter((r) => r.totalPacMoney > 0);
    else if (filterMoney === "ie_support") result = result.filter((r) => r.ieSupportMoney > 0);
    else if (filterMoney === "ie_oppose") result = result.filter((r) => r.ieOpposingMoney > 0);
    if (filterOutcome === "won") result = result.filter((r) => r.won === true);
    else if (filterOutcome === "lost") result = result.filter((r) => r.won === false);

    const key = (r: RaceCard) =>
      sortBy === "direct"
        ? r.totalPacMoney
        : sortBy === "ie_support"
        ? r.ieSupportMoney
        : sortBy === "ie_oppose"
        ? r.ieOpposingMoney
        : r.votesAfterCount;
    return [...result].sort((a, b) => key(b) - key(a));
  }, [races, filterYear, filterState, filterParty, filterMoney, filterOutcome, sortBy]);

  const selectClass =
    "text-[12px] border border-[#D9DEE4]/80 rounded-lg px-3 py-2 bg-white/70 shadow-sm hover:shadow transition-shadow focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none appearance-none cursor-pointer";
  const selectStyle = {
    backgroundImage:
      "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3e%3cpath fill='none' stroke='%2364748B' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='m2 5 6 6 6-6'/%3e%3c/svg%3e\")",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "right 8px center",
    backgroundSize: "10px",
    paddingRight: "28px",
  } as const;

  const renderDonorRow = (d: DonorSummary, tone: "support" | "oppose") => (
    <div key={`${d.entityId}-${d.kind}`} className="flex items-center gap-2 text-[12px]">
      <span
        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${tone === "oppose" ? "bg-[#DC2626]" : d.kind === "direct" ? "bg-[#C2A861]" : "bg-[#F59E0B]"}`}
      />
      <Link
        href={`/entity/${d.entityId}`}
        prefetch={false}
        className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate"
      >
        {d.name}
      </Link>
      <span className="text-[9px] text-[#94A3B8] uppercase tracking-wide flex-shrink-0">
        {KIND_LABEL[d.kind]}
      </span>
      <span
        className={`text-[11px] ml-auto flex-shrink-0 font-mono ${tone === "oppose" ? "text-[#DC2626]" : "text-[#16A34A]"}`}
      >
        {fmtCompact(d.totalGiven)}
      </span>
    </div>
  );

  return (
    <div>
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} className={selectClass} style={selectStyle}>
          <option value="all">All cycles</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        <select value={filterState} onChange={(e) => setFilterState(e.target.value)} className={selectClass} style={selectStyle}>
          <option value="all">All states</option>
          {states.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <select value={filterParty} onChange={(e) => setFilterParty(e.target.value)} className={selectClass} style={selectStyle}>
          <option value="all">All parties</option>
          <option value="R">Republican</option>
          <option value="D">Democrat</option>
          <option value="I">Independent</option>
        </select>

        <select value={filterMoney} onChange={(e) => setFilterMoney(e.target.value as MoneyFilter)} className={selectClass} style={selectStyle}>
          <option value="all">Any tracked money</option>
          <option value="direct">Has direct PAC giving</option>
          <option value="ie_support">Has IE support</option>
          <option value="ie_oppose">Has IE opposition</option>
        </select>

        {anySourcedResult && (
          <select value={filterOutcome} onChange={(e) => setFilterOutcome(e.target.value)} className={selectClass} style={selectStyle}>
            <option value="all">Any result</option>
            <option value="won">Won (sourced)</option>
            <option value="lost">Lost (sourced)</option>
          </select>
        )}

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} className={selectClass} style={selectStyle}>
          <option value="direct">Sort by direct PAC giving</option>
          <option value="ie_support">Sort by IE support</option>
          <option value="ie_oppose">Sort by IE opposition</option>
          <option value="votes_after">Sort by post-election votes</option>
        </select>

        <span className="text-[12px] text-[#64748B] ml-auto">
          {filtered.length} of {races.length} candidate-cycles
        </span>
      </div>

      {/* Race cards grid */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-[#64748B] text-[14px]">
          No candidate-cycles match these filters. Try broadening your selection.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((race) => {
            const isExpanded = expandedCard === race.rowId;
            const hasMoneyAndVotes = race.topDonors.length > 0 && race.votesAfterCount > 0;
            const moneyTiles = [
              { show: true, value: race.totalPacMoney, label: "Tracked direct PAC giving", tone: "text-[#10132A]" },
              { show: race.ieSupportMoney > 0, value: race.ieSupportMoney, label: "IE support", tone: "text-[#B45309]" },
              { show: race.ieOpposingMoney > 0, value: race.ieOpposingMoney, label: "IE oppose (spent against)", tone: "text-[#DC2626]" },
              {
                show: race.totalRaisedSourced && race.totalRaised != null,
                value: race.totalRaised ?? 0,
                label: "FEC total raised (candidate summary)",
                tone: "text-[#10132A]",
                href: race.sourceUrl ?? undefined,
              },
            ].filter((t) => t.show);

            return (
              <div key={race.rowId} className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
                {/* Card header */}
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
                        prefetch={false}
                        className="text-[16px] font-semibold text-[#10132A] hover:text-[#2563EB] transition-colors truncate"
                      >
                        {race.candidateName}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {hasMoneyAndVotes && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#166534] font-medium uppercase tracking-wide">
                          Money and post-election votes
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                    <span>{race.office}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    <span>{race.state}{race.district ? `-${race.district}` : ""}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    <span>{race.electionYear}</span>
                    <span className="text-[#D9DEE4]">|</span>
                    {race.won === true && (
                      <span className="text-[#16A34A] font-medium">
                        Won{race.resultSourceUrl && (
                          <> (<a href={race.resultSourceUrl} target="_blank" rel="noopener noreferrer" className="underline">source</a>)</>
                        )}
                      </span>
                    )}
                    {race.won === false && (
                      <span className="text-[#DC2626] font-medium">
                        Lost{race.resultSourceUrl && (
                          <> (<a href={race.resultSourceUrl} target="_blank" rel="noopener noreferrer" className="underline">source</a>)</>
                        )}
                      </span>
                    )}
                    {race.won === null && (
                      <span className="text-[#94A3B8] italic" title="No election result source is attached to this row; win/loss is not shown.">
                        Result not sourced
                      </span>
                    )}
                  </div>
                </div>

                {/* Money strip: separate labelled measures, never summed */}
                <div
                  className="grid gap-px bg-[#F5F7FA]"
                  style={{ gridTemplateColumns: `repeat(${Math.max(moneyTiles.length, 1)}, minmax(0, 1fr))` }}
                >
                  {moneyTiles.map((t) => (
                    <div key={t.label} className="bg-white px-4 py-3">
                      <div className={`text-[17px] font-bold tracking-tight ${t.tone}`}>
                        {fmtCompact(t.value)}
                      </div>
                      <div className="text-[9px] text-[#94A3B8] uppercase tracking-wide mt-0.5">
                        {t.href ? (
                          <a href={t.href} target="_blank" rel="noopener noreferrer" className="hover:underline">
                            {t.label}
                          </a>
                        ) : (
                          t.label
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-5 py-4 space-y-4">
                  {/* Supportive money */}
                  {race.topDonors.length > 0 && (
                    <div>
                      <div className="text-[10px] text-[#94A3B8] uppercase tracking-wide font-medium mb-2">
                        Top tracked supporters, {race.electionYear} cycle
                      </div>
                      <div className="space-y-1.5">
                        {race.topDonors.slice(0, isExpanded ? 5 : 3).map((d) => renderDonorRow(d, "support"))}
                      </div>
                      {race.donorSectors.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {race.donorSectors.slice(0, 4).map((s) => (
                            <span key={s} className="text-[9px] px-1.5 py-0.5 rounded bg-[#F5F7FA] text-[#64748B] border border-[#D9DEE4]/40">
                              {sectorLabel(s)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Opposing spenders */}
                  {race.topOpposers.length > 0 && (
                    <div>
                      <div className="text-[10px] text-[#DC2626]/70 uppercase tracking-wide font-medium mb-2">
                        Independent expenditures against this candidate
                      </div>
                      <div className="space-y-1.5">
                        {race.topOpposers.slice(0, isExpanded ? 5 : 3).map((d) => renderDonorRow(d, "oppose"))}
                      </div>
                      {race.topOpposers.flatMap((d) => d.sectors).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {Array.from(new Set(race.topOpposers.flatMap((d) => d.sectors))).slice(0, 4).map((s) => (
                            <span key={s} className="text-[9px] px-1.5 py-0.5 rounded bg-[#FEE2E2]/50 text-[#991B1B] border border-[#FCA5A5]/40">
                              {sectorLabel(s)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Timing divider */}
                  {hasMoneyAndVotes && (
                    <div className="flex items-center gap-2 py-1">
                      <div className="h-px flex-1 bg-[#C2A861]/30" />
                      <span className="text-[10px] text-[#94A3B8] italic">
                        money dated in the {race.electionYear} cycle; votes dated after {fmtDate(race.electionDate)}
                      </span>
                      <div className="h-px flex-1 bg-[#7B2D3A]/30" />
                    </div>
                  )}

                  {/* Votes after the election */}
                  {race.votesAfterCount > 0 && (
                    <div>
                      <div className="text-[10px] text-[#94A3B8] uppercase tracking-wide font-medium mb-2">
                        Roll-call votes after the {fmtDate(race.electionDate)} election
                        <span className="normal-case tracking-normal">: {race.votesAfterCount} outcomes
                        {race.votesBeforeCount > 0 ? `; ${race.votesBeforeCount} voted on before the election are not listed` : ""}</span>
                      </div>
                      <div className="space-y-1.5">
                        {race.keyVotes.slice(0, isExpanded ? 10 : 3).map((v) => (
                          <div key={v.outcomeId} className="flex items-start gap-2 text-[12px]">
                            <span
                              className={`flex-shrink-0 text-[9px] px-1.5 py-0.5 rounded font-medium mt-0.5 ${
                                /^(yea|yes|aye)$/i.test(v.votePosition)
                                  ? "bg-[#DCFCE7] text-[#166534]"
                                  : /^(nay|no)$/i.test(v.votePosition)
                                  ? "bg-[#FEE2E2] text-[#991B1B]"
                                  : "bg-[#F5F7FA] text-[#64748B]"
                              }`}
                            >
                              {v.votePosition}
                            </span>
                            <Link href={`/bill/${v.outcomeId}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB] transition-colors leading-snug">
                              {v.title.length > 80 ? v.title.slice(0, 78) + "..." : v.title}
                            </Link>
                            {v.voteDate && (
                              <span className="text-[10px] text-[#94A3B8] ml-auto flex-shrink-0 font-mono">
                                {fmtDate(v.voteDate)}
                              </span>
                            )}
                          </div>
                        ))}
                        {!isExpanded && race.keyVotes.length > 3 && (
                          <div className="text-[11px] text-[#94A3B8]">
                            +{Math.min(race.keyVotes.length, 10) - 3} more shown when expanded
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {race.votesAfterCount === 0 && (
                    <div className="text-[11px] text-[#94A3B8] italic">
                      No roll-call votes dated after {fmtDate(race.electionDate)} are recorded for this candidate
                      {race.votesBeforeCount > 0 ? ` (${race.votesBeforeCount} earlier outcomes recorded)` : ""}.
                    </div>
                  )}

                  {race.topDonors.length === 0 && race.topOpposers.length === 0 && (
                    <div className="text-[12px] text-[#94A3B8] italic py-2">
                      No tracked PAC or independent-expenditure money for this candidate-cycle.
                    </div>
                  )}
                </div>

                {(race.topDonors.length > 3 || race.topOpposers.length > 3 || race.keyVotes.length > 3) && (
                  <div className="border-t border-[#D9DEE4]/30">
                    <button
                      onClick={() => setExpandedCard(isExpanded ? null : race.rowId)}
                      className="w-full py-2.5 text-[11px] text-[#64748B] hover:text-[#10132A] transition-colors font-medium"
                    >
                      {isExpanded ? "Show less" : "Show more"}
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
          &ldquo;Tracked direct PAC giving&rdquo; sums contributions of $5,000 or
          less per item from PACs that are not candidate committees, dated in
          the candidate&apos;s election cycle, as ingested by QPQ from FEC
          filings. Larger items (joint fundraising transfers, a committee&apos;s
          own unitemized receipts, refunds) are excluded. &ldquo;IE
          support&rdquo; and &ldquo;IE oppose&rdquo; are FEC Schedule E
          independent expenditures for and against the candidate. That money
          never reached the candidate&apos;s committee. The three measures are
          reported separately and never added together. &ldquo;FEC total
          raised&rdquo; is the FEC candidate financial summary for the cycle and
          is shown only where that summary is the row&apos;s source. Win/loss
          is shown only where an election result source is attached to the
          row. Votes listed are congress.gov roll calls dated after the general
          election date. Earlier votes are counted but not listed. Timing is
          reported as timing. The contributions shown are publicly disclosed,
          no violation of law is alleged, and the data establishes no causal
          link between any contribution and any vote.
        </p>
      </div>
    </div>
  );
}
