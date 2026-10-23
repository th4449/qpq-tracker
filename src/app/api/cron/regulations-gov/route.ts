// src/app/api/cron/regulations-gov/route.ts
// Cron endpoint for ingesting rules and proposed rules from Regulations.gov.
// Searches tracked policy sectors for significant federal agency actions.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runRegulationsGov } from "@/lib/ingest/regulations-gov";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const apiKey = process.env.REGULATIONS_GOV_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "REGULATIONS_GOV_API_KEY not set" },
      { status: 500 },
    );
  }

  const start = Date.now();
  try {
    const r = await runRegulationsGov(sb, apiKey);
    await logRun(sb, "regulations_gov", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "regulations_gov",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "regulations_gov", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "regulations_gov", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
