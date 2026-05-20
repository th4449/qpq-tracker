// src/app/api/v1/search/route.ts
// Simple entity search endpoint for autocomplete/typeahead.
// Returns matching entities by name using ILIKE fuzzy matching.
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

  const { data: entities } = await supabase
    .from("entities")
    .select("id, name, type, description")
    .ilike("name", `%${q}%`)
    .order("name")
    .limit(limit);

  const results = (entities ?? []).map((e) => ({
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
