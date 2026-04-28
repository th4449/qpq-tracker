// src/app/insider-trading/page.tsx
// Congressional stock trading tracker — shows members' trades with
// conflict-of-interest indicators (trading stocks of companies they regulate).
//
// Uses a table-based visualization instead of Sankey, because insider trading
// data is transactional (member + ticker + date + amount) not a flow.

import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { InsiderTradingClient } from "./InsiderTradingClient";
import { BackLink } from "@/components/layout/BackLink";

export const metadata = {
  title: "Congressional Stock Trading | Quid Pro Quo Tracker",
  description: "Track stock trades by Members of Congress. Identify potential conflicts of interest between committee assignments and trading activity.",
};

async function getTradeData() {
  const supabase = await createClient();

  const { data: trades } = await fetchAll(
    supabase
      .from("financial_transactions")
      .select("*")
      .order("transaction_date", { ascending: false })
  );

  // Get member entities
  const memberIds = Array.from(new Set((trades || []).map((t) => t.member_entity_id)));
  const { data: members } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .in("id", memberIds.slice(0, 100));

  const memberMap = new Map(
    (members || []).map((m) => [m.id, {
      name: m.name,
      party: (m.metadata as Record<string, unknown>)?.party as string | null,
      state: (m.metadata as Record<string, unknown>)?.state as string | null,
      chamber: (m.metadata as Record<string, unknown>)?.chamber as string | null,
    }])
  );

  // Shape trades with member info
  const enrichedTrades = (trades || []).map((t) => {
    const member = memberMap.get(t.member_entity_id);
    return {
      id: t.id,
      memberId: t.member_entity_id,
      memberName: member?.name || "Unknown",
      party: member?.party || null,
      state: member?.state || null,
      chamber: t.chamber,
      ticker: t.ticker,
      assetName: t.asset_name,
      transactionType: t.transaction_type,
      amountLow: Number(t.amount_range_low || 0),
      amountHigh: Number(t.amount_range_high || 0),
      transactionDate: t.transaction_date,
      disclosureDate: t.disclosure_date,
      committee: (t.metadata as Record<string, unknown>)?.committee as string | null,
      note: (t.metadata as Record<string, unknown>)?.note as string | null,
    };
  });

  // Summary stats
  const totalTrades = enrichedTrades.length;
  const totalBuys = enrichedTrades.filter((t) => t.transactionType === "purchase").length;
  let totalValue = 0;
  for (const t of enrichedTrades) {
    totalValue += (t.amountLow + t.amountHigh) / 2;
  }

  return {
    trades: enrichedTrades,
    stats: {
      totalTrades,
      totalBuys,
      totalSells: totalTrades - totalBuys,
      totalMembers: memberIds.length,
      totalEstimatedValue: totalValue,
    },
  };
}

export default async function InsiderTradingPage() {
  const { trades, stats } = await getTradeData();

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
            Members of Congress trade stocks in companies they regulate. Track each trade,
            the committee overlap, and the delay between trading and disclosure.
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
          <InsiderTradingClient trades={trades} />
        </div>
      </div>
    </div>
  );
}
