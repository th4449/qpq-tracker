// src/lib/ingest/cron-helpers.ts
// Shared utilities for individual cron pipeline endpoints.
// Handles auth verification and audit logging so each route
// file stays small and focused.

import { NextResponse } from "next/server";
import { createIngestClient } from "@/lib/ingest/db";

// Verify the CRON_SECRET Bearer token.
// Returns true if the request is authorized.
export function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // allow in local dev
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

// Log a pipeline result to the cron_log table.
export async function logRun(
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
    // Non-critical; skip if log table is missing.
  }
}

// Return a 401 response for unauthorized requests.
export function unauthorizedResponse() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

// Refresh the homepage_stats_cache so the homepage shows up-to-date
// counts. Call this after any pipeline that changes row counts in
// entities, donations, relationships, or government_contracts.
export async function refreshStatsCache(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
) {
  try {
    await sb.rpc("refresh_homepage_stats_cache");
  } catch {
    // Non-critical; skip if function or table is missing.
  }
  // Best-effort entity-cache pre-warm (migration 146). The homepage refresh
  // above bumps the watermark that invalidates the entity cache, so this
  // must run after it. It can exceed PostgREST's timeout on a slow day —
  // that's fine: the nightly pg_cron job (migration 147) is the guarantee,
  // and a missed pre-warm only means lazy per-page fills until 05:00 UTC.
  try {
    await sb.rpc("refresh_entity_profile_stats_cache");
  } catch {
    // Non-critical.
  }
}

// Re-export createIngestClient for convenience.
export { createIngestClient };
