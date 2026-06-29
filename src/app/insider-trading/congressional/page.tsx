// src/app/insider-trading/page.tsx
// Congressional stock trading tracker — shows members' trades with
// conflict-of-interest indicators (trading stocks of companies they regulate).
//
// All aggregation pushed to get_insider_trading_data() RPC.

import { createServiceClient } from "@/lib/supabase/server";
import { InsiderTradingClient } from "./InsiderTradingClient";
import { BackLink } from "@/components/layout/BackLink";

export const dynamic = "force-dynamic";
// Opt every fetch in this route (incl. the Supabase RPC) out of Next's
// persistent Data Cache. Without this, the get_insider_trading_data() result
// can be served stale from a cache entry populated by an earlier deploy.
export const fetchCache = "force-no-store";
export const revalidate = 0;

export const metadata = {
  title: "Congressional Stock Trading | PurchasingPolicy.org",
  description: "Track stock trades by Members of Congress. Identify potential conflicts of interest between committee assignments and trading activity.",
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
  }[];
  stats: {
    totalTrades: number;
    totalBuys: number;
    totalSells: number;
    totalMembers: number;
    totalEstimatedValue: number;
  };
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

export default async function InsiderTradingPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_insider_trading_data");

  if (error) {
    console.error("get_insider_trading_data RPC error:", error);
  }

  const rpc = (data ?? { trades: [], stats: { totalTrades: 0, totalBuys: 0, totalSells: 0, totalMembers: 0, totalEstimatedValue: 0 }, newsEvents: [] }) as InsiderTradingRpc;

  // Ensure numeric types from jsonb and coerce nulls for client type
  const trades = rpc.trades.map((t) => ({
    ...t,
    chamber: t.chamber ?? "",
    ticker: t.ticker ?? "",
    assetName: t.assetName ?? "",
    transactionDate: t.transactionDate ?? "",
    disclosureDate: t.disclosureDate ?? "",
    amountLow: Number(t.amountLow || 0),
    amountHigh: Number(t.amountHigh || 0),
  }));

  const stats = {
    totalTrades: Number(rpc.stats.totalTrades),
    totalBuys: Number(rpc.stats.totalBuys),
    totalSells: Number(rpc.stats.totalSells),
    totalMembers: Number(rpc.stats.totalMembers),
    totalEstimatedValue: Number(rpc.stats.totalEstimatedValue),
  };

  const newsEvents = rpc.newsEvents;

  const fmtDollar = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{
          background: "linear-gradient(135deg, #0B1420 0%, #1A0F20 40%, #1E1025 100%)",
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
            Members of Congress trade stocks in companies they regulate. See how
            the timing of their trades lines up with policy decisions, votes, and
            regulatory actions — and how long they waited to disclose.
          </p>

          {/* Stats bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-px rounded-2xl overflow-hidden max-w-3xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {[
              { n: stats.totalTrades.toString(), label: "Total Trades" },
              { n: stats.totalMembers.toString(), label: "Members" },
              { n: stats.totalBuys.toString(), label: "Purchases" },
              { n: stats.totalSells.toString(), label: "Sales" },
              { n: fmtDollar(stats.totalEstimatedValue), label: "Est. Value" },
            ].map((s) => (
              <div
                key={s.label}
                className="py-4 px-3 text-center transition-colors hover:bg-white/5"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <div className="text-[20px] font-bold tracking-tight text-white leading-none">
                  {s.n}
                </div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main content — client component handles filtering and display */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "linear-gradient(180deg, #F0F2F5 0%, #F5F7FA 100%)" }}>
        <div className="max-w-[1200px] mx-auto">
          <InsiderTradingClient trades={trades} newsEvents={newsEvents} />
        </div>
      </div>
    </div>
  );
}
