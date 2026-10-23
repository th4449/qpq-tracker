// src/app/api/cron/fec-israel-lobby/route.ts
// Cron endpoint for Israel lobby FEC independent expenditure data.
// Refreshes UDP and DMFI PAC spending on candidates.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runFecIsraelLobby } from "@/lib/ingest/fec-israel-lobby";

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
    const r = await runFecIsraelLobby(sb, fecKey);
    await logRun(sb, "fec_israel_lobby", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "fec_israel_lobby",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "fec_israel_lobby", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "fec_israel_lobby", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
