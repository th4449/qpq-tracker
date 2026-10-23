// src/app/api/cron/refresh-stats/route.ts
// Cron endpoint that refreshes the homepage_stats_cache table.
// Should be called as the LAST step in the weekly data refresh
// so the homepage reflects updated counts from all pipelines.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  createIngestClient,
  refreshStatsCache,
} from "@/lib/ingest/cron-helpers";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const start = Date.now();

  try {
    await refreshStatsCache(sb);
    return NextResponse.json({
      ok: true,
      pipeline: "refresh-stats",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
    });
  } catch (e) {
    const msg = (e as Error).message;
    return NextResponse.json(
      { ok: false, pipeline: "refresh-stats", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
