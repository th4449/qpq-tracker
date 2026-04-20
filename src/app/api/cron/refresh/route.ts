// src/app/api/cron/refresh/route.ts
// Weekly cron endpoint that refreshes all data pipelines.
// Triggered by Vercel's cron scheduler (see vercel.json).
// Protected by CRON_SECRET to prevent unauthorized access.
//
// Pipelines run in sequence to stay within rate limits:
//   1. FEC crypto PAC donations
//   2. FEC all-candidate donations (batched, advances cursor each run)
//   3. Congress votes for tracked bills
//   4. FARA filings (active registrations)
//
// Each pipeline is wrapped in a try/catch so one failure does not
// prevent the others from running.

import { NextResponse } from "next/server";
import { createIngestClient } from "@/lib/ingest/db";
import { runFecCryptoPacs } from "@/lib/ingest/fec-crypto-pacs";
import { runFecAllCandidates } from "@/lib/ingest/fec-all-candidates";
import { runCongressVotes } from "@/lib/ingest/congress-votes";
import { runFaraFilings } from "@/lib/ingest/fara-filings";

// Vercel cron sends the CRON_SECRET as an Authorization header.
// Reject requests that do not match.
function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // If no secret is configured, allow the request (local dev).
    return true;
  }
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

// Log a pipeline result to the cron_log table so we can audit runs.
async function logRun(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  pipeline: string,
  success: boolean,
  details: Record<string, unknown>,
) {
  try {
    await sb.from("cron_log").insert({
      pipeline,
      success,
      details,
      ran_at: new Date().toISOString(),
    });
  } catch {
    // Non-critical; if the log table does not exist yet, just skip.
  }
}

export async function GET(request: Request) {
  // Auth check
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = createIngestClient();
  const fecKey = process.env.OPENFEC_API_KEY;
  const congressKey = process.env.CONGRESS_API_KEY;
  const results: Record<string, unknown> = {};
  const startTime = Date.now();

  // 1. FEC Crypto PACs
  if (fecKey) {
    try {
      const r = await runFecCryptoPacs(sb, fecKey);
      results.fec_crypto_pacs = { success: true, donations: r.donations };
      await logRun(sb, "fec_crypto_pacs", true, r);
    } catch (e) {
      results.fec_crypto_pacs = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_crypto_pacs", false, { error: (e as Error).message });
    }
  } else {
    results.fec_crypto_pacs = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 2. FEC All Candidates (batched)
  if (fecKey) {
    try {
      const r = await runFecAllCandidates(sb, fecKey);
      results.fec_all_candidates = {
        success: true,
        donations: r.donations,
        membersProcessed: r.membersProcessed,
      };
      await logRun(sb, "fec_all_candidates", true, r);
    } catch (e) {
      results.fec_all_candidates = { success: false, error: (e as Error).message };
      await logRun(sb, "fec_all_candidates", false, { error: (e as Error).message });
    }
  } else {
    results.fec_all_candidates = { skipped: true, reason: "OPENFEC_API_KEY not set" };
  }

  // 3. Congress Votes
  if (congressKey) {
    try {
      const r = await runCongressVotes(sb, congressKey);
      results.congress_votes = { success: true, votes: r.votes };
      await logRun(sb, "congress_votes", true, r);
    } catch (e) {
      results.congress_votes = { success: false, error: (e as Error).message };
      await logRun(sb, "congress_votes", false, { error: (e as Error).message });
    }
  } else {
    results.congress_votes = { skipped: true, reason: "CONGRESS_API_KEY not set" };
  }

  // 4. FARA Filings
  try {
    const r = await runFaraFilings(sb);
    results.fara_filings = {
      success: true,
      entities: r.entities,
      relationships: r.relationships,
    };
    await logRun(sb, "fara_filings", true, r);
  } catch (e) {
    results.fara_filings = { success: false, error: (e as Error).message };
    await logRun(sb, "fara_filings", false, { error: (e as Error).message });
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  return NextResponse.json({
    ok: true,
    elapsed_seconds: elapsed,
    pipelines: results,
  });
}

// Prevent Next.js from prerendering this route at build time.
export const dynamic = "force-dynamic";

// Vercel cron needs a max duration hint for Pro plans.
// Hobby plan max is 60s; Pro is 300s.
export const maxDuration = 300;
