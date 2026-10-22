// src/app/api/cron/fec-insurance/route.ts
// Cron endpoint for insurance sector FEC contribution data.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFecInsurance } from "@/lib/ingest/fec-insurance";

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
    const r = await runFecInsurance(sb, fecKey);
    await logRun(sb, "fec_insurance", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fec_insurance",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fec_insurance", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fec_insurance", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
