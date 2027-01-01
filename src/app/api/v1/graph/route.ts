// src/app/api/v1/graph/route.ts
// The money graph as a compact JSON payload, in two shapes.
//
// All aggregation runs in the database.
//
// Pairs (the default, and what the network graph reads):
//   no parameters            the 200 largest donor-recipient pairs in the
//                            whole table, through get_sankey_graph()
//   ?sector=defense          the same, for one sector tag
//   ?party=D                 person entities of one party
//   ?limit=200               max pairs, default 200, max 500
//   Node ids are entity and outcome UUIDs.
//
// Stages (what the /money-flow chart reads):
//   ?view=stages&sector=defense   one sector's money by stage, through
//                            get_sector_money_flow() (migration 330): every
//                            countable dollar, with the smaller names in each
//                            column folded into counted remainder nodes
//   &cycle=2024              one election cycle
//   &party=R                 recipients of one party. Party is known for a
//                            candidate the FEC linkage reaches and not for a
//                            committee matched by name, so this view leaves
//                            some money out
//   Node ids carry a role prefix ("s:", "m:", "r:", "o:"); entity_id holds
//   the entity or outcome UUID, and is null on a remainder node, as is label.
//   employees: gifts from people who report a listed sector company as their
//   employer, by company and by kind of recipient, through
//   get_sector_employee_giving() (migration 332). Their own money, apart from
//   the nodes and edges.
//
// The two shapes are kept apart because their node ids differ. A caller that
// matches nodes to entity UUIDs needs pairs.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

// A sector's first uncached read takes 5 to 15 seconds on a cold database
// (tens of thousands of scattered donation rows). The data changes at most
// daily, so the CDN keeps serving the last answer while it fetches a new one.
const CACHE = { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" };

type Graph = { nodes?: unknown[]; edges?: unknown[] };

function respond(graph: Graph) {
  return NextResponse.json(
    {
      ...graph,
      meta: { nodeCount: graph.nodes?.length ?? 0, edgeCount: graph.edges?.length ?? 0 },
    },
    { headers: CACHE },
  );
}

export async function GET(request: NextRequest) {
  const supabase = createServiceClient();
  const q = request.nextUrl.searchParams;
  const sector = q.get("sector") || "all";
  const partyRaw = (q.get("party") || "").toUpperCase();
  const party = partyRaw === "D" || partyRaw === "R" ? partyRaw : null;

  if (q.get("view") === "stages") {
    const cycleRaw = q.get("cycle");
    const cycleNum = cycleRaw ? parseInt(cycleRaw, 10) : NaN;
    const cycle = Number.isInteger(cycleNum) && cycleNum >= 2000 && cycleNum <= 2100 ? cycleNum : null;

    // Employee giving rides along as its own object. It is people's own
    // money, so it is never folded into the nodes and edges, and a failure
    // there does not take the chart down. It has no party view.
    const [flow, employees] = await Promise.all([
      supabase.rpc("get_sector_money_flow", { p_sector: sector, p_cycle: cycle, p_party: party }),
      party
        ? Promise.resolve({ data: null, error: null })
        : supabase.rpc("get_sector_employee_giving", { p_sector: sector, p_cycle: cycle }),
    ]);
    if (flow.error) {
      return NextResponse.json({ error: flow.error.message }, { status: 500 });
    }
    return respond({ ...(flow.data as Graph), employees: employees.error ? null : employees.data } as Graph);
  }

  const limitRaw = parseInt(q.get("limit") || "200", 10);
  const limit = Math.min(Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : 200, 500);
  const { data, error } = await supabase.rpc("get_sankey_graph", {
    p_sector: sector,
    p_party: party,
    p_limit: limit,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return respond(data as Graph);
}
