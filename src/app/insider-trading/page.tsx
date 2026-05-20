// src/app/insider-trading/page.tsx
// Congressional stock trading tracker — shows members' trades with
// conflict-of-interest indicators (trading stocks of companies they regulate).
//
// Uses a table-based visualization instead of Sankey, because insider trading
// data is transactional (member + ticker + date + amount) not a flow.

import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { InsiderTradingClient } from "./InsiderTradingClient";
import { BackLink } from "@/components/layout/BackLink";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Congressional Stock Trading | PurchasingPolicy.org",
  description: "Track stock trades by Members of Congress. Identify potential conflicts of interest between committee assignments and trading activity.",
};

async function getTradeData() {
  const supabase = createServiceClient();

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

  // Build timeline events from multiple sources:
  // 1. news_events table (news, regulatory actions, etc.)
  // 2. votes table (congressional votes — connect to policy decisions)
  // 3. policy_outcomes table (legislation, regulations)
  const tradeTickers = Array.from(new Set(enrichedTrades.map((t) => t.ticker).filter(Boolean)));
  const newsEventsData: {
    id: string;
    headline: string;
    description: string | null;
    eventDate: string;
    category: string;
    significance: number;
    tickers: string[];
    url: string | null;
  }[] = [];

  // Source 1: news_events table
  try {
    const { data: sectorNews } = await supabase
      .from("news_events")
      .select("id, headline, description, event_date, category, significance, tickers, url")
      .contains("sectors", ["insider_trading"])
      .order("event_date", { ascending: false })
      .limit(500);

    let tickerNews: typeof sectorNews = [];
    if (tradeTickers.length > 0) {
      const { data } = await supabase
        .from("news_events")
        .select("id, headline, description, event_date, category, significance, tickers, url")
        .overlaps("tickers", tradeTickers)
        .order("event_date", { ascending: false })
        .limit(500);
      tickerNews = data ?? [];
    }

    const seenIds = new Set<string>();
    const allNews = [...(sectorNews ?? []), ...(tickerNews ?? [])];
    for (const n of allNews) {
      if (!seenIds.has(n.id)) {
        seenIds.add(n.id);
        newsEventsData.push({
          id: n.id,
          headline: n.headline,
          description: n.description,
          eventDate: n.event_date,
          category: n.category,
          significance: n.significance,
          tickers: (n.tickers as string[]) ?? [],
          url: n.url,
        });
      }
    }
  } catch {
    console.log("news_events table not available yet, skipping");
  }

  // Source 2: policy_outcomes (legislation, regulations) — these are the key
  // events a user wants to compare trade timing against
  try {
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title, type, status, date, description")
      .not("date", "is", null)
      .order("date", { ascending: false })
      .limit(200);

    for (const o of outcomes ?? []) {
      const cat = o.type === "regulation" ? "regulatory" : "legislation";
      newsEventsData.push({
        id: `outcome_${o.id}`,
        headline: `${o.title}${o.status ? ` (${o.status})` : ""}`,
        description: o.description,
        eventDate: o.date,
        category: cat,
        significance: 4,
        tickers: [],
        url: null,
      });
    }
  } catch {
    console.log("policy_outcomes fetch failed, skipping");
  }

  // Source 3: votes — congressional votes are critical timing markers
  try {
    const tradingMemberIds = memberIds.slice(0, 100);
    const { data: votesData } = await supabase
      .from("votes")
      .select("id, member_entity_id, outcome_id, vote_position, vote_date")
      .in("member_entity_id", tradingMemberIds.length > 0 ? tradingMemberIds : ["__none__"])
      .not("vote_date", "is", null)
      .order("vote_date", { ascending: false })
      .limit(500);

    // Get outcome titles for the vote events
    const outcomeIds = Array.from(new Set((votesData ?? []).map((v) => v.outcome_id)));
    const { data: outcomeData } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", outcomeIds.length > 0 ? outcomeIds : ["__none__"]);
    const outcomeMap = new Map((outcomeData ?? []).map((o) => [o.id, o.title]));

    // Group votes by outcome+date to avoid duplicates
    const voteGroups = new Map<string, { date: string; title: string; count: number; positions: string[] }>();
    for (const v of votesData ?? []) {
      const key = `${v.outcome_id}_${v.vote_date}`;
      const existing = voteGroups.get(key);
      if (existing) {
        existing.count++;
        if (!existing.positions.includes(v.vote_position)) {
          existing.positions.push(v.vote_position);
        }
      } else {
        voteGroups.set(key, {
          date: v.vote_date,
          title: outcomeMap.get(v.outcome_id) || "Unknown bill",
          count: 1,
          positions: [v.vote_position],
        });
      }
    }

    for (const [key, group] of Array.from(voteGroups.entries())) {
      newsEventsData.push({
        id: `vote_${key}`,
        headline: `Vote on ${group.title}`,
        description: `${group.count} trading member(s) voted (${group.positions.join(", ")})`,
        eventDate: group.date,
        category: "legislation",
        significance: 3,
        tickers: [],
        url: null,
      });
    }
  } catch {
    console.log("votes fetch failed, skipping");
  }

  return {
    trades: enrichedTrades,
    newsEvents: newsEventsData,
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
  const { trades, newsEvents, stats } = await getTradeData();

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
