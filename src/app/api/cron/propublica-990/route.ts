// src/app/api/cron/propublica-990/route.ts
// Cron endpoint for ProPublica Form 990 enrichment of think tank entities.
// Enriches a batch of think tanks with IRS 990 financials and officer data.
// No API key required — ProPublica Nonprofit Explorer is free.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runProPublica990 } from "@/lib/ingest/propublica-990";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const start = Date.now();

  try {
    const r = await runProPublica990(sb);
    await logRun(sb, "propublica_990", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "propublica_990",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "propublica_990", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "propublica_990", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
