// src/app/api/cron/opensanctions/route.ts
// Cron endpoint for OpenSanctions entity screening.
// Processes a batch of un-screened entities per call.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runOpenSanctions } from "@/lib/ingest/opensanctions";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const osKey = process.env.OPENSANCTIONS_API_KEY;

  if (!osKey) {
    return NextResponse.json(
      { ok: false, error: "OPENSANCTIONS_API_KEY not set" },
      { status: 500 },
    );
  }

  const start = Date.now();
  try {
    const r = await runOpenSanctions(sb, osKey);
    await logRun(sb, "opensanctions", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "opensanctions",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "opensanctions", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "opensanctions", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
