// src/app/api/cron/congress-votes/route.ts
// Individual cron endpoint for Congress voting records.
// Fetches vote rosters for tracked bills from Congress.gov.

import { NextResponse } from "next/server";
import {
  verifyCronSecret,
  unauthorizedResponse,
  logRun,
  createIngestClient,
} from "@/lib/ingest/cron-helpers";
import { runCongressVotes } from "@/lib/ingest/congress-votes";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  const sb = createIngestClient();
  const congressKey = process.env.CONGRESS_API_KEY;

  if (!congressKey) {
    return NextResponse.json(
      { ok: false, error: "CONGRESS_API_KEY not set" },
      { status: 500 },
    );
  }

  const start = Date.now();
  try {
    const r = await runCongressVotes(sb, congressKey);
    await logRun(sb, "congress_votes", true, r);
    return NextResponse.json({
      ok: true,
      pipeline: "congress_votes",
      elapsed_seconds: ((Date.now() - start) / 1000).toFixed(1),
      ...r,
    });
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(sb, "congress_votes", false, { error: msg });
    return NextResponse.json(
      { ok: false, pipeline: "congress_votes", error: msg },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;
