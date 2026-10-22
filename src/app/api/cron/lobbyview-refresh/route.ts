// src/app/api/cron/lobbyview-refresh/route.ts
// Quarterly cron endpoint that cross-references LobbyView data with QPQ
// entities. Runs the fuzzy-matching step that links lobbyview_reports
// client names to entities.id via pg_trgm similarity.
//
// Does NOT download CSV data (that requires manual download from
// lobbyview.org). This route only runs the entity-matching and
// lobbying_filings sync for any unmatched LobbyView records.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const BATCH = 200;

export async function GET(request: Request) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { createServiceClient } = await import("@/lib/supabase/server");
  const supabase = createServiceClient();

  const results: string[] = [];
  let matched = 0;
  let synced = 0;

  try {
    // Step 1: Find lobbyview_reports that don't yet have a matching
    // client_entity_id in lobbying_filings.
    const { data: unmatchedReports } = await supabase
      .from("lobbyview_reports")
      .select("report_uuid, client_name, registrant_name, amount, filing_year")
      .not("client_name", "is", null)
      .limit(500);

    if (!unmatchedReports || unmatchedReports.length === 0) {
      return NextResponse.json({
        ok: true,
        message: "No LobbyView reports to process",
        results,
      });
    }

    // Check which report_uuids already exist in lobbying_filings
    const existingUuids = new Set<string>();
    const allUuids = unmatchedReports.map((r) => r.report_uuid);
    for (let i = 0; i < allUuids.length; i += BATCH) {
      const batch = allUuids.slice(i, i + BATCH);
      const { data: existing } = await supabase
        .from("lobbying_filings")
        .select("filing_uuid")
        .in("filing_uuid", batch);
      for (const e of existing ?? []) {
        existingUuids.add(e.filing_uuid);
      }
    }

    const newReports = unmatchedReports.filter(
      (r) => !existingUuids.has(r.report_uuid),
    );

    if (newReports.length === 0) {
      results.push("All LobbyView reports already synced to lobbying_filings");
      return NextResponse.json({ ok: true, results, matched, synced });
    }

    results.push(`Found ${newReports.length} unsynced LobbyView reports`);

    // Step 2: For each new report, fuzzy-match client_name to entities
    const clientNames = Array.from(
      new Set(newReports.map((r) => r.client_name).filter(Boolean)),
    );

    const nameToEntityId = new Map<string, string>();
    for (const name of clientNames) {
      // Use pg_trgm similarity search
      const { data: matches } = await supabase
        .from("entities")
        .select("id, name")
        .textSearch("name", name.replace(/[^a-zA-Z0-9\s]/g, " "), {
          type: "plain",
        })
        .limit(5);

      if (matches && matches.length > 0) {
        // Take the first match (highest relevance)
        nameToEntityId.set(name, matches[0].id);
        matched++;
      }
    }

    results.push(
      `Matched ${matched} of ${clientNames.length} client names to entities`,
    );

    // Step 3: Insert new lobbying_filings for matched reports
    const toInsert = [];
    for (const report of newReports) {
      const clientEntityId = nameToEntityId.get(report.client_name);
      if (!clientEntityId) continue;

      toInsert.push({
        client_entity_id: clientEntityId,
        amount: Number(report.amount) || 0,
        filing_year: Number(report.filing_year) || null,
        filing_uuid: report.report_uuid,
        source_url: `https://lda.senate.gov/filings/filing/${report.report_uuid}/`,
      });
    }

    // Batch insert
    for (let i = 0; i < toInsert.length; i += BATCH) {
      const batch = toInsert.slice(i, i + BATCH);
      const { error } = await supabase
        .from("lobbying_filings")
        .upsert(batch, { onConflict: "filing_uuid" });
      if (error) {
        results.push(`Insert batch error: ${error.message}`);
      } else {
        synced += batch.length;
      }
    }

    results.push(`Synced ${synced} new lobbying filings`);

    return NextResponse.json({ ok: true, results, matched, synced });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push(`Error: ${msg}`);
    return NextResponse.json(
      { ok: false, results, error: msg },
      { status: 500 },
    );
  }
}
