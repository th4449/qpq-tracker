// src/app/api/cron/fec-defense/route.ts
// Cron endpoint for defense sector FEC contribution data.
// Refreshes PAC contributions to candidates from major defense contractor PACs.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFecDefense } from "@/lib/ingest/fec-defense";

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
    const r = await runFecDefense(sb, fecKey);
    await logRun(sb, "fec_defense", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fec_defense",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fec_defense", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fec_defense", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
