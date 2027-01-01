"use client";

// src/components/timeline/TradingTimeline.tsx
// Generic trading-vs-news timeline component. Overlays financial trades
// (bars) against news events (markers) on a shared time axis. Works for
// insider trading, crypto, and commodities data.
//
// Props:
//   trades     – array of trade events with dates and amounts
//   newsEvents – array of news/regulatory events with dates
//   dateRange  – optional [start, end] date strings to constrain the view
//   title      – optional heading text
//   onTradeClick / onNewsClick – optional callbacks

import { useState, useMemo, useRef, useCallback } from "react";

// ----- Types -----

export type TimelineTrade = {
  id: string;
  date: string;          // ISO date
  type: "buy" | "sell";
  amount: number;        // dollar value (midpoint of range is fine)
  label: string;         // e.g., "AAPL" or "Pelosi — NVDA"
  sublabel?: string;     // e.g., "$1K–$15K"
  entityId?: string;     // link to entity page
};

export type TimelineNewsEvent = {
  id: string;
  date: string;          // ISO date
  headline: string;
  category: string;      // "news" | "regulatory" | "earnings" | etc.
  significance: number;  // 1–5
  description?: string;
  url?: string;
  tickers?: string[];
};

type Props = {
  trades: TimelineTrade[];
  newsEvents: TimelineNewsEvent[];
  dateRange?: [string, string];
  title?: string;
  onTradeClick?: (trade: TimelineTrade) => void;
  onNewsClick?: (event: TimelineNewsEvent) => void;
};

// ----- Helpers -----

const CATEGORY_COLORS: Record<string, string> = {
  news: "#3B82F6",
  regulatory: "#EF4444",
  earnings: "#F59E0B",
  legislation: "#8B5CF6",
  executive_order: "#DC2626",
  committee_hearing: "#6366F1",
  fda_action: "#10B981",
  sec_action: "#EF4444",
  default: "#64748B",
};

function categoryColor(cat: string): string {
  return CATEGORY_COLORS[cat] ?? CATEGORY_COLORS.default;
}

function categoryLabel(cat: string): string {
  const labels: Record<string, string> = {
    news: "News",
    regulatory: "Regulatory",
    earnings: "Earnings",
    legislation: "Legislation",
    executive_order: "Exec. Order",
    committee_hearing: "Hearing",
    fda_action: "FDA",
    sec_action: "SEC",
  };
  return labels[cat] ?? cat.replace(/_/g, " ");
}

function fmtDollar(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

function fmtDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Group items by month for the timeline axis
function monthsBetween(start: Date, end: Date): Date[] {
  const months: Date[] = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cur <= end) {
    months.push(new Date(cur));
    cur.setMonth(cur.getMonth() + 1);
  }
  return months;
}

// ----- Component -----

export function TradingTimeline({
  trades,
  newsEvents,
  dateRange,
  title,
  onTradeClick,
  onNewsClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredTrade, setHoveredTrade] = useState<string | null>(null);
  const [hoveredNews, setHoveredNews] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [zoomLevel, setZoomLevel] = useState<number>(1); // 1 = fit all, 2 = 2x zoom

  // Compute date range
  const { startDate, endDate } = useMemo(() => {
    const allDates = [
      ...trades.map((t) => t.date),
      ...newsEvents.map((e) => e.date),
    ].filter(Boolean);

    if (dateRange) {
      return {
        startDate: new Date(dateRange[0] + "T00:00:00"),
        endDate: new Date(dateRange[1] + "T00:00:00"),
      };
    }

    if (allDates.length === 0) {
      const now = new Date();
      return {
        startDate: new Date(now.getFullYear() - 1, now.getMonth(), 1),
        endDate: now,
      };
    }

    const sorted = allDates.sort();
    return {
      startDate: new Date(sorted[0] + "T00:00:00"),
      endDate: new Date(sorted[sorted.length - 1] + "T00:00:00"),
    };
  }, [trades, newsEvents, dateRange]);

  // Months for axis labels
  const months = useMemo(
    () => monthsBetween(startDate, endDate),
    [startDate, endDate]
  );

  // Filter news by category
  const filteredNews = useMemo(
    () =>
      selectedCategory === "all"
        ? newsEvents
        : newsEvents.filter((e) => e.category === selectedCategory),
    [newsEvents, selectedCategory]
  );

  // Unique news categories
  const categories = useMemo(() => {
    const cats = new Set(newsEvents.map((e) => e.category));
    return Array.from(cats).sort();
  }, [newsEvents]);

  // Max trade amount for scaling bars
  const maxAmount = useMemo(
    () => Math.max(1, ...trades.map((t) => t.amount)),
    [trades]
  );

  // Position helper: date → percentage along the timeline
  const dateToPercent = useCallback(
    (dateStr: string): number => {
      const d = new Date(dateStr + "T00:00:00").getTime();
      const range = endDate.getTime() - startDate.getTime();
      if (range === 0) return 50;
      return ((d - startDate.getTime()) / range) * 100;
    },
    [startDate, endDate]
  );

  // Computed width for zoom
  const timelineWidth = 100 * zoomLevel;

  // Empty state
  if (trades.length === 0 && newsEvents.length === 0) {
    return (
      <div className="border border-[#D9DEE4] rounded-lg p-8 text-center">
        <div className="text-[15px] text-[#64748B] mb-2">
          No trading or news data yet
        </div>
        <div className="text-[12px] text-[#94A3B8]">
          This timeline will populate as data is added. It overlays
          financial trades against news events so the timing of each trade
          can be compared with the news around it.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        {title && (
          <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em]">
            {title}
          </h3>
        )}

        <div className="flex items-center gap-3">
          {/* Category filter */}
          {categories.length > 1 && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="text-[12px] border border-[#D9DEE4] rounded px-2 py-1 bg-white text-[#10132A] focus:outline-hidden focus:ring-1 focus:ring-[#2563EB]/30"
            >
              <option value="all">All event types</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {categoryLabel(cat)}
                </option>
              ))}
            </select>
          )}

          {/* Zoom controls */}
          <div className="flex items-center gap-1 border border-[#D9DEE4] rounded overflow-hidden">
            <button
              onClick={() => setZoomLevel((z) => Math.max(1, z - 0.5))}
              className="px-2 py-1 text-[12px] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
              title="Zoom out"
            >
              −
            </button>
            <span className="text-[10px] text-[#64748B] px-1">
              {zoomLevel}x
            </span>
            <button
              onClick={() => setZoomLevel((z) => Math.min(5, z + 0.5))}
              className="px-2 py-1 text-[12px] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
              title="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[10px] text-[#64748B]">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-green-500" />
          <span>Buy</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-red-500" />
          <span>Sell</span>
        </div>
        <div className="border-l border-[#D9DEE4] h-3 mx-1" />
        {categories.map((cat) => (
          <div key={cat} className="flex items-center gap-1.5">
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: categoryColor(cat) }}
            />
            <span>{categoryLabel(cat)}</span>
          </div>
        ))}
      </div>

      {/* Timeline container */}
      <div
        ref={containerRef}
        className="border border-[#D9DEE4] rounded-lg overflow-x-auto bg-white"
      >
        <div
          style={{ width: `${timelineWidth}%`, minWidth: 800, minHeight: 300 }}
          className="relative"
        >
          {/* Month gridlines and labels */}
          {months.map((month) => {
            const pct = dateToPercent(
              month.toISOString().slice(0, 10)
            );
            if (pct < 0 || pct > 100) return null;
            return (
              <div
                key={month.toISOString()}
                className="absolute top-0 bottom-0"
                style={{ left: `${pct}%` }}
              >
                <div className="border-l border-[#E8ECF0] h-full" />
                <div className="absolute bottom-0 bg-[#F5F7FA] border-t border-[#E8ECF0] px-2 py-1">
                  <span className="text-[9px] text-[#94A3B8] font-medium uppercase">
                    {month.toLocaleDateString("en-US", {
                      month: "short",
                      year: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Trades area (top 60%) */}
          <div className="absolute top-0 left-0 right-0" style={{ height: "55%" }}>
            <div className="absolute top-2 left-3 text-[9px] text-[#94A3B8] uppercase tracking-wider font-semibold">
              Trades
            </div>
            {trades.map((trade) => {
              const pct = dateToPercent(trade.date);
              const barHeight = Math.max(
                8,
                (trade.amount / maxAmount) * 80
              );
              const isHovered = hoveredTrade === trade.id;

              return (
                <div
                  key={trade.id}
                  className="absolute bottom-0 group"
                  style={{
                    left: `${pct}%`,
                    transform: "translateX(-50%)",
                  }}
                >
                  {/* Trade bar */}
                  <div
                    className={`relative transition-all duration-150 rounded-t cursor-pointer ${
                      isHovered ? "opacity-100 scale-110" : "opacity-80"
                    }`}
                    style={{
                      width: Math.max(6, 14 / zoomLevel),
                      height: barHeight,
                      backgroundColor:
                        trade.type === "buy" ? "#22C55E" : "#EF4444",
                    }}
                    onMouseEnter={() => setHoveredTrade(trade.id)}
                    onMouseLeave={() => setHoveredTrade(null)}
                    onClick={() => onTradeClick?.(trade)}
                  />

                  {/* Tooltip */}
                  {isHovered && (
                    <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-[#10132A] text-white text-[11px] px-3 py-2 rounded-md shadow-lg whitespace-nowrap z-20 pointer-events-none">
                      <div className="font-medium">{trade.label}</div>
                      <div className="text-white/70 mt-0.5">
                        {trade.type === "buy" ? "Buy" : "Sell"} ·{" "}
                        {fmtDollar(trade.amount)}
                      </div>
                      {trade.sublabel && (
                        <div className="text-white/50 mt-0.5">
                          {trade.sublabel}
                        </div>
                      )}
                      <div className="text-white/40 mt-0.5">
                        {fmtDate(trade.date)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Divider line */}
          <div
            className="absolute left-0 right-0 border-t-2 border-dashed border-[#D9DEE4]"
            style={{ top: "55%" }}
          />

          {/* News events area (bottom 40%) */}
          <div
            className="absolute left-0 right-0 bottom-0"
            style={{ top: "57%", paddingBottom: 28 }}
          >
            <div className="absolute top-2 left-3 text-[9px] text-[#94A3B8] uppercase tracking-wider font-semibold">
              Events
            </div>
            {filteredNews.map((event) => {
              const pct = dateToPercent(event.date);
              const size = 6 + event.significance * 2;
              const isHovered = hoveredNews === event.id;

              return (
                <div
                  key={event.id}
                  className="absolute group"
                  style={{
                    left: `${pct}%`,
                    top: `${20 + ((event.significance - 1) / 4) * 50}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {/* Event marker */}
                  <div
                    className={`rounded-full border-2 cursor-pointer transition-all duration-150 ${
                      isHovered
                        ? "ring-2 ring-offset-1 scale-125"
                        : "opacity-80"
                    }`}
                    style={{
                      width: size,
                      height: size,
                      backgroundColor: categoryColor(event.category),
                      borderColor: categoryColor(event.category),
                    }}
                    onMouseEnter={() => setHoveredNews(event.id)}
                    onMouseLeave={() => setHoveredNews(null)}
                    onClick={() => onNewsClick?.(event)}
                  />

                  {/* Vertical connector line to the divider */}
                  <div
                    className="absolute left-1/2 -translate-x-1/2 border-l border-dashed opacity-20"
                    style={{
                      borderColor: categoryColor(event.category),
                      bottom: "100%",
                      height: 40,
                    }}
                  />

                  {/* Tooltip */}
                  {isHovered && (
                    <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-[#10132A] text-white text-[11px] px-3 py-2 rounded-md shadow-lg z-20 pointer-events-none"
                      style={{ minWidth: 200, maxWidth: 300 }}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="text-[9px] font-medium px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: categoryColor(event.category),
                            color: "white",
                          }}
                        >
                          {categoryLabel(event.category)}
                        </span>
                        <span className="text-white/40 text-[10px]">
                          Significance {event.significance}/5
                        </span>
                      </div>
                      <div className="font-medium leading-snug">
                        {event.headline}
                      </div>
                      {event.description && (
                        <div className="text-white/60 mt-1 text-[10px] leading-relaxed line-clamp-2">
                          {event.description}
                        </div>
                      )}
                      {event.tickers && event.tickers.length > 0 && (
                        <div className="text-white/40 mt-1 text-[10px]">
                          Tickers: {event.tickers.join(", ")}
                        </div>
                      )}
                      <div className="text-white/40 mt-1">
                        {fmtDate(event.date)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom month axis */}
          <div className="absolute bottom-0 left-0 right-0 h-7 bg-[#F5F7FA] border-t border-[#E8ECF0]" />
        </div>
      </div>

      {/* Summary stats */}
      <div className="flex flex-wrap gap-4 text-[11px] text-[#64748B]">
        <span>
          {trades.length} trade{trades.length !== 1 ? "s" : ""}
        </span>
        <span>·</span>
        <span>
          {filteredNews.length} event{filteredNews.length !== 1 ? "s" : ""}
        </span>
        <span>·</span>
        <span>
          {fmtDate(startDate.toISOString().slice(0, 10))} –{" "}
          {fmtDate(endDate.toISOString().slice(0, 10))}
        </span>
      </div>
    </div>
  );
}
