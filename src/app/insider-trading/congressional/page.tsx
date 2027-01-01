// src/app/insider-trading/congressional/page.tsx
// Congressional stock trading tracker — members' disclosed trades, with the
// amounts kept as the ranges the STOCK Act requires and the disclosure lag
// shown only where the source carries a disclosure date.
//
// All aggregation pushed to get_insider_trading_data() RPC (migration 294).

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { InsiderTradingClient } from "./InsiderTradingClient";
import { BackLink } from "@/components/layout/BackLink";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata = {
  title: "Congressional Stock Trading",
  description:
    "Stock trades disclosed by Members of Congress under the STOCK Act: Senate periodic transaction reports 2012-2020 and House and Senate reports 2023-2026, with amounts as the disclosed ranges.",
};

type InsiderTradingRpc = {
  trades: {
    id: string;
    memberId: string;
    memberName: string;
    party: string | null;
    state: string | null;
    chamber: string | null;
    ticker: string | null;
    assetName: string | null;
    transactionType: string;
    amountLow: number;
    amountHigh: number;
    transactionDate: string | null;
    disclosureDate: string | null;
    committee: string | null;
    note: string | null;
    source: string | null;
  }[];
  stats: {
    totalTrades: number;
    totalBuys: number;
    totalSells: number;
    totalExchanges?: number;
    totalMembers: number;
    totalEstimatedValue: number;
    totalValueLow?: number;
    totalValueHigh?: number;
    tradesWithDisclosure?: number;
  };
  coverage?: {
    source: string;
    chamber: string | null;
    trades: number;
    from: string | null;
    to: string | null;
    withDisclosure: number;
  }[];
  newsEvents: {
    id: string;
    headline: string;
    description: string | null;
    eventDate: string;
    category: string;
    significance: number;
    tickers: string[];
    url: string | null;
  }[];
};

const SOURCE_LABEL: Record<string, string> = {
  senate_stock_watcher: "Senate Stock Watcher",
  capitol_trades: "Capitol Trades",
};

const fmtCompact = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n);

const fmtYear = (s: string | null) => (s ? s.slice(0, 4) : "?");

export default async function InsiderTradingPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_insider_trading_data");

  // Throw on a read error. Rendering zeros would be cached for an hour; a
  // thrown error renders uncached, and ISR keeps serving the last good page.
  if (error) throw new Error(`get_insider_trading_data failed: ${error.message}`);

  const rpc = (data ?? {
    trades: [],
    stats: { totalTrades: 0, totalBuys: 0, totalSells: 0, totalExchanges: 0, totalMembers: 0, totalEstimatedValue: 0, totalValueLow: 0, totalValueHigh: 0, tradesWithDisclosure: 0 },
    coverage: [],
    newsEvents: [],
  }) as InsiderTradingRpc;

  // Ensure numeric types from jsonb and coerce nulls for client type.
  // disclosureDate stays null when the source has none — the client renders
  // "—" rather than a delay computed against an empty string.
  const trades = rpc.trades.map((t) => ({
    ...t,
    chamber: t.chamber ?? "",
    ticker: t.ticker ?? "",
    assetName: t.assetName ?? "",
    transactionDate: t.transactionDate ?? "",
    disclosureDate: t.disclosureDate ?? null,
    source: t.source ?? null,
    amountLow: Number(t.amountLow || 0),
    amountHigh: Number(t.amountHigh || 0),
  }));

  const stats = {
    totalTrades: Number(rpc.stats.totalTrades),
    totalBuys: Number(rpc.stats.totalBuys),
    totalSells: Number(rpc.stats.totalSells),
    totalExchanges: Number(rpc.stats.totalExchanges ?? 0),
    totalMembers: Number(rpc.stats.totalMembers),
    totalValueLow: Number(rpc.stats.totalValueLow ?? 0),
    totalValueHigh: Number(rpc.stats.totalValueHigh ?? 0),
    tradesWithDisclosure: Number(rpc.stats.tradesWithDisclosure ?? 0),
  };

  const coverage = (rpc.coverage ?? []).map((c) => ({
    ...c,
    trades: Number(c.trades),
    withDisclosure: Number(c.withDisclosure),
  }));

  const newsEvents = rpc.newsEvents;

  // One sentence of true coverage, built from the data rather than typed in.
  const coverageSentence = coverage.length
    ? coverage
        .map(
          (c) =>
            `${SOURCE_LABEL[c.source] ?? c.source}: ${c.trades.toLocaleString()} ${c.chamber ?? ""} trades ${fmtYear(c.from)}–${fmtYear(c.to)}${
              c.withDisclosure ? ` (${c.withDisclosure.toLocaleString()} with disclosure dates)` : " (no disclosure dates)"
            }`,
        )
        .join(" · ")
    : null;

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{
          background: "#0B1420",
        }}
      >
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/" label="Back to Home" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">
            Conflict of Interest
          </div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Congressional Stock Trading
          </h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            Stock trades Members of Congress disclosed under the STOCK Act. Amounts
            are the ranges the law requires, never exact figures. This page does
            not match a trade to the subjects a member&apos;s committees oversee.
            Committee memberships are on the{" "}
            <Link href="/committees" className="underline hover:text-white">
              committees page
            </Link>
            .
          </p>

          {/* Stats bar */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px rounded-2xl overflow-hidden max-w-4xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {[
              { n: stats.totalTrades.toLocaleString(), label: "Disclosed trades" },
              { n: stats.totalMembers.toLocaleString(), label: "Members" },
              { n: stats.totalBuys.toLocaleString(), label: "Purchases" },
              { n: stats.totalSells.toLocaleString(), label: "Sales" },
              { n: stats.totalExchanges.toLocaleString(), label: "Exchanges" },
              {
                n: `${fmtCompact(stats.totalValueLow)}–${fmtCompact(stats.totalValueHigh)}`,
                label: "Sum of disclosed ranges",
              },
            ].map((s) => (
              <div
                key={s.label}
                className="py-4 px-3 text-center transition-colors hover:bg-white/5"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <div className="text-[18px] font-bold tracking-tight text-white leading-none">
                  {s.n}
                </div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
          {coverageSentence && (
            <p className="text-[12px] text-white/45 mt-4 max-w-3xl leading-relaxed">
              Coverage · {coverageSentence}. No House trades before 2023 are loaded.
              The value range is the sum of each trade&apos;s disclosed low bound to the sum of its high bound; the true total lies somewhere inside it.
            </p>
          )}
        </div>
      </div>

      {/* Main content — client component handles filtering and display */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F0F2F5" }}>
        <div className="max-w-[1200px] mx-auto">
          <InsiderTradingClient
            trades={trades}
            newsEvents={newsEvents}
            tradesWithDisclosure={stats.tradesWithDisclosure}
          />
        </div>
      </div>
    </div>
  );
}
