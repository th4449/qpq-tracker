// src/app/api/v1/policy-events/route.ts
// Public list endpoint for finance -> policy events.
//
// Query params (all optional):
//   type / event_type: vote | enforcement | rulemaking
//   regulator:         fed | occ | fdic | sec | cftc | cfpb | doj | treasury |
//                      fincen | fsoc | congress | other
//   sector:            a financial_sector_taxonomy slug (e.g. gsib)
//   from, to:          ISO dates (YYYY-MM-DD) bounding event_date
//   limit:             max results (default 50, max 200)
//   offset:            pagination offset
//
// The tables are empty until Stage 2 ingestion, so this returns an empty list
// with the correct shape rather than any placeholder data.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { listPolicyEvents } from "@/lib/queries/policy-events";
import { parsePolicyEventFilters } from "@/lib/policy/filters";

// Always read fresh from Supabase (avoid the Next.js Data Cache serving stale
// rows after an ingest).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const filters = parsePolicyEventFilters(request.nextUrl.searchParams);
  const supabase = createServiceClient();

  try {
    const { events, total } = await listPolicyEvents(supabase, filters);
    return NextResponse.json(
      {
        data: events,
        meta: {
          total,
          limit: filters.limit ?? 50,
          offset: filters.offset ?? 0,
        },
      },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
