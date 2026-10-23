// src/app/api/cron/opencorporates/route.ts
// Cron endpoint for OpenCorporates entity enrichment.
// Processes a batch of un-enriched organizations per call.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runOpenCorporates } from "@/lib/ingest/opencorporates";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const ocToken = process.env.OPENCORPORATES_API_TOKEN;

  if (!ocToken) {
    return NextResponse.json(
      { ok: false, error: "OPENCORPORATES_API_TOKEN not set" },
      { status: 500 },
    );
  }

  const start = Date.now();
  try {
    const r = await runOpenCorporates(sb, ocToken);
    await logRun(sb, "opencorporates", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "opencorporates",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "opencorporates", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "opencorporates", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
