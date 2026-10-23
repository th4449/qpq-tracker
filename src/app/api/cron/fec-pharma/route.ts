// src/app/api/cron/fec-pharma/route.ts
// Cron endpoint for pharmaceutical sector FEC contribution data.
// Refreshes PAC contributions to candidates from major pharma PACs.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFecPharma } from "@/lib/ingest/fec-pharma";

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
    const r = await runFecPharma(sb, fecKey);
    await logRun(sb, "fec_pharma", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fec_pharma",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fec_pharma", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fec_pharma", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
