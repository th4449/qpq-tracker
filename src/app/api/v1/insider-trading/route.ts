// src/app/api/v1/insider-trading/route.ts
// Returns financial transactions (Congressional stock trades) grouped by member.
// Supports filtering by chamber, ticker, and date range.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

export const dynamic = "force-dynamic";
// Opt the Supabase fetches out of Next's persistent Data Cache so this public
// endpoint never serves stale rows (e.g. deleted placeholder data) from cache.
export const fetchCache = "force-no-store";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const supabase = createServiceClient();
  const params = req.nextUrl.searchParams;
  const chamber = params.get("chamber"); // "senate" or "house"
  const ticker = params.get("ticker");

  let query = supabase.from("financial_transactions").select("*");

  if (chamber) query = query.eq("chamber", chamber);
  if (ticker) query = query.eq("ticker", ticker);

  // fetchAll throws rather than returning a short read (see fetch-all.ts):
  // a truncated list here would look like a member simply trading less. It
  // pages by id (offset paging over a non-unique date order can skip rows),
  // so the newest-first order is applied after the read.
  let trades;
  try {
    ({ data: trades } = await fetchAll(query, { idColumn: "id" }));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed to read transactions" },
      { status: 500 },
    );
  }
  trades.sort((a, b) =>
    String(b.transaction_date ?? "").localeCompare(String(a.transaction_date ?? "")),
  );

  // Member entities, read in chunks so every member is covered. The old read
  // took only the first 100 ids and dropped the trades of everyone else.
  const memberIds = Array.from(new Set(trades.map((t) => t.member_entity_id))).filter(Boolean);
  const members: { id: string; name: string; metadata: unknown }[] = [];
  for (let i = 0; i < memberIds.length; i += 100) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .in("id", memberIds.slice(i, i + 100));
    if (error) {
      return NextResponse.json(
        { error: `failed to read members: ${error.message}` },
        { status: 500 },
      );
    }
    members.push(...(data ?? []));
  }

  const memberMap = new Map(
    members.map((m) => [m.id, { name: m.name, party: (m.metadata as Record<string, unknown>)?.party as string | null }])
  );

  // Shape response grouped by member
  const byMember = new Map<string, { name: string; party: string | null; trades: typeof trades }>();
  for (const t of trades || []) {
    const member = memberMap.get(t.member_entity_id);
    if (!member) continue;
    if (!byMember.has(t.member_entity_id)) {
      byMember.set(t.member_entity_id, { name: member.name, party: member.party, trades: [] });
    }
    byMember.get(t.member_entity_id)!.trades!.push(t);
  }

  // Summary stats
  const totalTrades = (trades || []).length;
  const totalBuys = (trades || []).filter((t) => t.transaction_type === "purchase").length;
  // Sales are rows filed as sales. Exchanges are their own transaction type.
  const totalSells = (trades || []).filter((t) => t.transaction_type === "sale").length;
  const totalExchanges = (trades || []).filter((t) => t.transaction_type === "exchange").length;
  const tickers = Array.from(new Set((trades || []).map((t) => t.ticker))).sort();

  // Estimate total value (midpoint of ranges)
  let totalValue = 0;
  for (const t of trades || []) {
    totalValue += (Number(t.amount_range_low || 0) + Number(t.amount_range_high || 0)) / 2;
  }

  return NextResponse.json({
    trades: trades || [],
    members: Array.from(byMember.entries()).map(([id, data]) => ({
      id,
      name: data.name,
      party: data.party,
      tradeCount: data.trades!.length,
      trades: data.trades,
    })),
    stats: {
      totalTrades,
      totalBuys,
      totalSells,
      totalExchanges,
      totalMembers: byMember.size,
      totalEstimatedValue: totalValue,
      tickers,
    },
  });
}
