// src/app/api/v1/search/route.ts
// Simple entity search endpoint for autocomplete/typeahead.
// Returns entities whose name or alias contains the query, connected
// records first (search_entities, migration 413).
//
// Query params:
//   q: search query (min 2 chars)
//   limit: max results (default 10, max 50)

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") || "";
  const limit = Math.min(
    Number(request.nextUrl.searchParams.get("limit") || "10"),
    50
  );

  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const supabase = createServiceClient();

  // search_entities (migration 413) matches a record's name or one of its
  // aliases and puts records that have connections first. The earlier query
  // took names in alphabetical order, so "AIPAC" returned five empty
  // contributor-name records and never the committee, whose filed name does
  // not contain "AIPAC".
  const { data: entities, error } = await supabase.rpc("search_entities", {
    p_q: q,
    p_limit: Number.isFinite(limit) && limit > 0 ? limit : 10,
  });

  if (error) {
    console.error("search_entities RPC error:", error);
    return NextResponse.json({ error: "Search is unavailable" }, { status: 503 });
  }

  type Row = { id: string; name: string; type: string; description: string | null };
  const results = ((entities ?? []) as Row[]).map((e) => ({
    id: e.id,
    name: e.name,
    type: e.type,
    description: e.description,
  }));

  return NextResponse.json(
    { results },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
}
