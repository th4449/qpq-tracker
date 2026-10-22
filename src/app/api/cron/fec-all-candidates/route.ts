// src/app/api/cron/fec-all-candidates/route.ts
// Individual cron endpoint for FEC all-candidates data.
// Processes 20 members per invocation using cursor-based batching,
// so it fits within the 60-second free-tier timeout.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFecAllCandidates } from "@/lib/ingest/fec-all-candidates";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const fecKey = process.env.OPENFEC_API_KEY;

  if (!fecKey) {
    return NextResponse.json(
      { ok: false, error: "OPENFEC_API_KEY not set" },
      { status: 500 },
    );
  }

  const start = Date.now();
  try {
    const r = await runFecAllCandidates(sb, fecKey);
    await logRun(sb, "fec_all_candidates", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fec_all_candidates",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fec_all_candidates", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fec_all_candidates", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
