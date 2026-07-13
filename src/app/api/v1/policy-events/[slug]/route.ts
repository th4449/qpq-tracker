// src/app/api/v1/policy-events/[slug]/route.ts
// Public detail endpoint for a single finance -> policy event.
// Returns the event, the positions entities have taken on it (each with its
// citing evidence), and an aggregated tracked-spending figure for the window.
//
// Returns 404 if no event has the given slug. The tables are empty until
// Stage 2, so any real slug currently 404s — that is correct, not a bug.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { getPolicyEventBySlug } from "@/lib/queries/policy-events";

// Always read fresh from Supabase (avoid the Next.js Data Cache serving stale
// rows after an ingest).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const supabase = createServiceClient();

  try {
    const event = await getPolicyEventBySlug(supabase, slug);
    if (!event) {
      return NextResponse.json(
        { error: `No policy event found for slug "${slug}"` },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { data: event },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
