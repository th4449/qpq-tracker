// src/app/api/v1/graph/route.ts
// Returns the network graph as a compact JSON payload for the Sankey diagram.
//
// All heavy aggregation is pushed to the database via the get_sankey_graph()
// RPC function, which returns a pre-built JSON object with nodes, edges, and
// available sectors. This replaces the previous approach of fetching entire
// tables (entities, relationships, donations, votes) and aggregating in JS,
// which caused Vercel serverless function timeouts once the database grew
// past ~100K rows.
//
// Supports optional filtering:
//   ?sector=crypto   — filter by sector tag
//   ?party=D         — filter person entities by party
//   ?limit=200       — max donation flows to include (default 200)

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = createServiceClient();
  const sector = request.nextUrl.searchParams.get("sector") || "all";
  const party = request.nextUrl.searchParams.get("party") || null;
  const limit = Math.min(
    parseInt(request.nextUrl.searchParams.get("limit") || "200", 10),
    500, // hard cap to prevent abuse
  );

  const { data, error } = await supabase.rpc("get_sankey_graph", {
    p_sector: sector,
    p_party: party,
    p_limit: limit,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // The RPC function returns a JSON object with nodes, edges, sectors, activeSector
  const graphData = data as {
    nodes: unknown[];
    edges: unknown[];
    sectors: string[];
    activeSector: string;
  };

  return NextResponse.json(
    {
      ...graphData,
      meta: {
        nodeCount: graphData.nodes?.length ?? 0,
        edgeCount: graphData.edges?.length ?? 0,
      },
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
