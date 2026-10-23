// src/app/api/v1/investigations/data/route.ts
// Returns investigation data for a set of entity IDs.
// Used by the "Build Your Own Investigation" tool.
//
// POST body: { entityIds: string[] }
// Returns: InvestigationData payload

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { entityIds } = body;

    if (!entityIds || !Array.isArray(entityIds) || entityIds.length === 0) {
      return NextResponse.json(
        { error: "entityIds array is required" },
        { status: 400 }
      );
    }

    // Cap at 20 entities to keep query sizes reasonable
    if (entityIds.length > 20) {
      return NextResponse.json(
        { error: "Maximum 20 entities per investigation" },
        { status: 400 }
      );
    }

    const { getInvestigationData } = await import(
      "@/lib/queries/investigations"
    );
    const data = await getInvestigationData(entityIds);

    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
