// src/app/api/cron/usa-spending/route.ts
// Cron endpoint for USASpending.gov federal awards ingestion.
// Processes a batch of tracked organizations per call, fetching
// their top federal contracts and grants. The USASpending API is
// keyless (no authentication required).

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runUsaSpending } from "@/lib/ingest/usa-spending";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const start = Date.now();

  try {
    const r = await runUsaSpending(sb);
    await logRun(sb, "usa-spending", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "usa-spending",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "usa-spending", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "usa-spending", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
