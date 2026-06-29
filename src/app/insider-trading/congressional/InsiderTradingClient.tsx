"use client";

// src/app/insider-trading/InsiderTradingClient.tsx
// Interactive table and timeline of Congressional stock trades.
// Shows conflict-of-interest flags, filtering by member/ticker/type,
// and a disclosure delay indicator.

import { useState, useMemo } from "react";
import Link from "next/link";
import { TradingTimeline } from "@/components/timeline/TradingTimeline";
import type { TimelineTrade, TimelineNewsEvent } from "@/components/timeline/TradingTimeline";

type Trade = {
  id: string;
  memberId: string;
  memberName: string;
  party: string | null;
  state: string | null;
  chamber: string;
  ticker: string;
  assetName: string;
  transactionType: string;
  amountLow: number;
  amountHigh: number;
  transactionDate: string;
  disclosureDate: string;
  committee: string | null;
  note: string | null;
};

const PARTY_COLOR: Record<string, string> = {
  D: "#2563EB",
  R: "#DC2626",
  I: "#7C3AED",
};

function fmtDollar(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function daysBetween(a: string, b: string) {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

type NewsEvent = {
  id: string;
  headline: string;
  description: string | null;
  eventDate: string;
  category: string;
  significance: number;
  tickers: string[];
  url: string | null;
};

export function InsiderTradingClient({
  trades,
  newsEvents = [],
}: {
  trades: Trade[];
  newsEvents?: NewsEvent[];
}) {
  const [filterMember, setFilterMember] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterChamber, setFilterChamber] = useState<string>("all");
  const [view, setView] = useState<"table" | "timeline" | "trading-news">("trading-news");
  const [dateWindow, setDateWindow] = useState<string>("all");

  // Distinct members for filter dropdown
  const members = useMemo(() => {
    const map = new Map<string, { id: string; name: string; party: string | null }>();
    for (const t of trades) {
      if (!map.has(t.memberId)) {
        map.set(t.memberId, { id: t.memberId, name: t.memberName, party: t.party });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [trades]);

  // Compute date window cutoff
  const dateCutoff = useMemo(() => {
    if (dateWindow === "all") return null;
    const now = new Date();
    const months = dateWindow === "6m" ? 6 : dateWindow === "1y" ? 12 : dateWindow === "2y" ? 24 : 0;
    if (months === 0) return null;
    now.setMonth(now.getMonth() - months);
    return now.toISOString().slice(0, 10);
  }, [dateWindow]);

  // Filtered trades
  const filtered = useMemo(() => {
    return trades.filter((t) => {
      if (filterMember !== "all" && t.memberId !== filterMember) return false;
      if (filterType !== "all" && t.transactionType !== filterType) return false;
      if (filterChamber !== "all" && t.chamber !== filterChamber) return false;
      if (dateCutoff && t.transactionDate < dateCutoff) return false;
      return true;
    });
  }, [trades, filterMember, filterType, filterChamber, dateCutoff]);

  // Convert trades to TradingTimeline format
  const timelineTrades: TimelineTrade[] = useMemo(
    () =>
      filtered.map((t) => ({
        id: t.id,
        date: t.transactionDate,
        type: t.transactionType === "purchase" ? "buy" as const : "sell" as const,
        amount: (t.amountLow + t.amountHigh) / 2,
        label: `${t.memberName} — ${t.ticker}`,
        sublabel: `${fmtDollar(t.amountLow)}–${fmtDollar(t.amountHigh)}`,
        entityId: t.memberId,
      })),
    [filtered]
  );

  // Convert news events to TradingTimeline format, respecting date window
  const timelineNewsEvents: TimelineNewsEvent[] = useMemo(
    () =>
      newsEvents
        .filter((e) => !dateCutoff || e.eventDate >= dateCutoff)
        .map((e) => ({
          id: e.id,
          date: e.eventDate,
          headline: e.headline,
          category: e.category,
          significance: e.significance,
          description: e.description ?? undefined,
          url: e.url ?? undefined,
          tickers: e.tickers,
        })),
    [newsEvents, dateCutoff]
  );

  return (
    <div>
      {/* Filters + View Toggle */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <select
          value={filterMember}
          onChange={(e) => setFilterMember(e.target.value)}
          className="text-[13px] px-3 py-2 rounded-lg border border-[#D9DEE4] bg-white text-[#10132A]"
        >
          <option value="all">All Members</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.name} ({m.party || "?"})</option>
          ))}
        </select>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="text-[13px] px-3 py-2 rounded-lg border border-[#D9DEE4] bg-white text-[#10132A]"
        >
          <option value="all">All Types</option>
          <option value="purchase">Purchases</option>
          <option value="sale">Sales</option>
        </select>

        <select
          value={filterChamber}
          onChange={(e) => setFilterChamber(e.target.value)}
          className="text-[13px] px-3 py-2 rounded-lg border border-[#D9DEE4] bg-white text-[#10132A]"
        >
          <option value="all">Both Chambers</option>
          <option value="senate">Senate</option>
          <option value="house">House</option>
        </select>

        <select
          value={dateWindow}
          onChange={(e) => setDateWindow(e.target.value)}
          className="text-[13px] px-3 py-2 rounded-lg border border-[#D9DEE4] bg-white text-[#10132A]"
        >
          <option value="all">All dates</option>
          <option value="6m">Last 6 months</option>
          <option value="1y">Last year</option>
          <option value="2y">Last 2 years</option>
        </select>

        <div className="ml-auto flex gap-1 bg-white border border-[#D9DEE4] rounded-lg p-0.5">
          <button
            onClick={() => setView("trading-news")}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors ${
              view === "trading-news" ? "bg-[#1A3656] text-white" : "text-[#64748B] hover:text-[#10132A]"
            }`}
          >
            Trades vs Events
          </button>
          <button
            onClick={() => setView("table")}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors ${
              view === "table" ? "bg-[#1A3656] text-white" : "text-[#64748B] hover:text-[#10132A]"
            }`}
          >
            Table
          </button>
          <button
            onClick={() => setView("timeline")}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors ${
              view === "timeline" ? "bg-[#1A3656] text-white" : "text-[#64748B] hover:text-[#10132A]"
            }`}
          >
            Chronological
          </button>
        </div>
      </div>

      <p className="text-[12px] text-[#64748B] mb-4">
        {filtered.length} trade{filtered.length !== 1 ? "s" : ""} shown
      </p>

      {view === "table" ? (
        <TradeTable trades={filtered} />
      ) : view === "timeline" ? (
        <TradeTimeline trades={filtered} />
      ) : (
        <TradingTimeline
          trades={timelineTrades}
          newsEvents={timelineNewsEvents}
          title="Congressional trades vs policy decisions, votes, and news"
        />
      )}
    </div>
  );
}

// Table view — detailed rows with conflict flags
function TradeTable({ trades }: { trades: Trade[] }) {
  return (
    <div className="bg-white border border-[#D9DEE4] rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[#D9DEE4] bg-[#F8FAFC]">
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Member</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Ticker</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Type</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Amount</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Date</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Delay</th>
              <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">Flag</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t) => {
              const delay = daysBetween(t.transactionDate, t.disclosureDate);
              const isLate = delay > 45; // STOCK Act requires 45-day disclosure
              const hasConflict = !!t.committee || (t.note && t.note.toLowerCase().includes("committee"));

              return (
                <tr key={t.id} className="border-b border-[#F0F2F5] hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-4 py-3">
                    <Link href={`/entity/${t.memberId}`} className="hover:text-[#2563EB] transition-colors">
                      <span className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ backgroundColor: PARTY_COLOR[t.party || ""] || "#94A3B8" }}
                        />
                        <span className="font-medium text-[#10132A]">{t.memberName}</span>
                      </span>
                    </Link>
                    <span className="text-[11px] text-[#94A3B8] ml-4">{t.chamber}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono font-semibold text-[#10132A]">{t.ticker}</span>
                    <div className="text-[11px] text-[#94A3B8] truncate max-w-[140px]">{t.assetName}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                      t.transactionType === "purchase"
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-700"
                    }`}>
                      {t.transactionType === "purchase" ? "Buy" : "Sell"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#10132A]">
                    <span className="text-[12px]">
                      {fmtDollar(t.amountLow)} – {fmtDollar(t.amountHigh)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#64748B]">
                    {new Date(t.transactionDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" })}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[12px] font-mono ${isLate ? "text-red-600 font-semibold" : "text-[#64748B]"}`}>
                      {delay}d {isLate && "⚠️"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {hasConflict && (
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold uppercase">
                        Conflict
                      </span>
                    )}
                    {t.committee && (
                      <div className="text-[10px] text-[#94A3B8] mt-0.5">{t.committee}</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {trades.length === 0 && (
        <div className="text-center py-12 text-[#64748B]">
          No trades match your filters.
        </div>
      )}
    </div>
  );
}

// Timeline view — chronological dots grouped by month
function TradeTimeline({ trades }: { trades: Trade[] }) {
  // Group by month
  const grouped = useMemo(() => {
    const map = new Map<string, Trade[]>();
    for (const t of trades) {
      const month = t.transactionDate.slice(0, 7); // YYYY-MM
      if (!map.has(month)) map.set(month, []);
      map.get(month)!.push(t);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [trades]);

  return (
    <div className="space-y-6">
      {grouped.map(([month, monthTrades]) => (
        <div key={month} className="bg-white border border-[#D9DEE4] rounded-xl p-5 shadow-sm">
          <h3 className="text-[14px] font-semibold text-[#10132A] mb-3">
            {new Date(month + "-01").toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </h3>
          <div className="space-y-2">
            {monthTrades.map((t) => (
              <div key={t.id} className="flex items-center gap-3 text-[13px] py-1.5 border-b border-[#F5F7FA] last:border-0">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: PARTY_COLOR[t.party || ""] || "#94A3B8" }}
                />
                <Link href={`/entity/${t.memberId}`} className="font-medium text-[#10132A] hover:text-[#2563EB] w-32 truncate flex-shrink-0">
                  {t.memberName}
                </Link>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold flex-shrink-0 ${
                  t.transactionType === "purchase" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                }`}>
                  {t.transactionType === "purchase" ? "BUY" : "SELL"}
                </span>
                <span className="font-mono font-semibold text-[#10132A] flex-shrink-0">{t.ticker}</span>
                <span className="text-[#64748B] truncate flex-1">{t.assetName}</span>
                <span className="text-[12px] text-[#64748B] flex-shrink-0">
                  {fmtDollar(t.amountLow)}–{fmtDollar(t.amountHigh)}
                </span>
                {t.committee && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px] font-semibold flex-shrink-0">
                    {t.committee}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {grouped.length === 0 && (
        <div className="text-center py-12 text-[#64748B] bg-white rounded-xl border border-[#D9DEE4]">
          No trades match your filters.
        </div>
      )}
    </div>
  );
}
