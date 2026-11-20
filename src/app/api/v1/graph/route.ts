// src/app/api/v1/graph/route.ts
// The money-flow graph as a compact JSON payload.
//
// All aggregation runs in the database.
//
//   ?sector=defense          one sector's money by stage, through
//                            get_sector_money_flow() (migration 330): every
//                            countable dollar, with the smaller names in each
//                            column folded into counted remainder nodes
//   ?sector=defense&cycle=2024   the same, one election cycle
//   ?sector=defense&party=R      recipients of one party. Party is known for
//                            a candidate the FEC linkage reaches and not for
//                            a committee matched by name, so this view leaves
//                            some money out
//   no sector, or sector=all the 200 largest donor-recipient pairs in the
//                            whole table, through the older get_sankey_graph()
//                            (?limit= applies here only, max 500)
//
// Node ids in the sector payload carry a role prefix ("s:", "m:", "r:",
// "o:"); entity_id holds the entity or outcome UUID, null on a remainder.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

// A sector's first uncached read takes 5 to 15 seconds on a cold database
// (tens of thousands of scattered donation rows). The data changes at most
// daily, so the CDN keeps serving the last answer while it fetches a new one.
const CACHE = { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" };

export async function GET(request: NextRequest) {
  const supabase = createServiceClient();
  const q = request.nextUrl.searchParams;
  const sector = q.get("sector") || "all";
  const partyRaw = (q.get("party") || "").toUpperCase();
  const party = partyRaw === "D" || partyRaw === "R" ? partyRaw : null;

  if (sector !== "all") {
    const cycleRaw = q.get("cycle");
    const cycleNum = cycleRaw ? parseInt(cycleRaw, 10) : NaN;
    const cycle = Number.isInteger(cycleNum) && cycleNum >= 2000 && cycleNum <= 2100 ? cycleNum : null;

    const { data, error } = await supabase.rpc("get_sector_money_flow", {
      p_sector: sector,
      p_cycle: cycle,
      p_party: party,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const graph = data as { nodes?: unknown[]; edges?: unknown[] };
    return NextResponse.json(
      {
        ...graph,
        meta: { nodeCount: graph.nodes?.length ?? 0, edgeCount: graph.edges?.length ?? 0 },
      },
      { headers: CACHE },
    );
  }

  const limitRaw = parseInt(q.get("limit") || "200", 10);
  const limit = Math.min(Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : 200, 500);
  const { data, error } = await supabase.rpc("get_sankey_graph", {
    p_sector: "all",
    p_party: party,
    p_limit: limit,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const graph = data as { nodes?: unknown[]; edges?: unknown[] };
  return NextResponse.json(
    {
      ...graph,
      meta: { nodeCount: graph.nodes?.length ?? 0, edgeCount: graph.edges?.length ?? 0 },
    },
    { headers: CACHE },
  );
}
