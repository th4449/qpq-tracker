// src/app/api/cron/fara-filings/route.ts
// Individual cron endpoint for FARA foreign agent filings.
// Downloads from the GitHub CSV mirror, no API key needed.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFaraFilings } from "@/lib/ingest/fara-filings";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const start = Date.now();

  try {
    const r = await runFaraFilings(sb);
    await logRun(sb, "fara_filings", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fara_filings",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fara_filings", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fara_filings", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
