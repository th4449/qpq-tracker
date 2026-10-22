// src/app/api/v1/anomalies/to-investigation/route.ts
// One-click conversion of a confirmed anomaly into an investigation draft.
// Creates a new row in investigation_drafts and links it back to the anomaly.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

export async function POST(request: Request) {
  // Same origin check as the update endpoint
  const origin = request.headers.get("origin") || "";
  const isLocalRequest =
    origin.includes("localhost") ||
    origin.includes("vercel.app") ||
    origin.includes("purchasingpolicy.org");

  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!isLocalRequest && cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { anomalyId } = body;

    if (!anomalyId) {
      return NextResponse.json({ error: "Missing anomalyId" }, { status: 400 });
    }

    const { createServiceClient } = await import("@/lib/supabase/server");
    const supabase = createServiceClient();

    // Fetch the anomaly
    const { data: anomaly, error: fetchErr } = await supabase
      .from("anomalies")
      .select("*")
      .eq("id", anomalyId)
      .single();

    if (fetchErr || !anomaly) {
      return NextResponse.json({ error: "Anomaly not found" }, { status: 404 });
    }

    // Fetch entity names for the title
    const entityNames: string[] = [];
    if (anomaly.entity_ids && anomaly.entity_ids.length > 0) {
      const { data: entities } = await supabase
        .from("entities")
        .select("name")
        .in("id", anomaly.entity_ids.slice(0, 5));
      if (entities) {
        for (const e of entities) entityNames.push(e.name);
      }
    }

    const title =
      entityNames.length > 0
        ? `Investigation: ${entityNames.slice(0, 3).join(", ")} — ${anomaly.title}`
        : `Investigation: ${anomaly.title}`;

    const slug = slugify(title) + "-" + Date.now().toString(36);

    // Create investigation draft
    const { data: draft, error: insertErr } = await supabase
      .from("investigation_drafts")
      .insert({
        title,
        slug,
        status: "draft",
        anomaly_ids: [anomalyId],
        entity_ids: anomaly.entity_ids || [],
        summary: anomaly.description || "",
        methodology: `This investigation was auto-generated from anomaly detection algorithm "${anomaly.algorithm}" with a confidence score of ${((anomaly.score || 0) * 100).toFixed(0)}%. All findings require editorial review and verification against primary sources before publication. Dollar figures represent QPQ-tracked donations only, not full FEC cycle totals.`,
      })
      .select("id")
      .single();

    if (insertErr || !draft) {
      return NextResponse.json(
        { error: insertErr?.message || "Failed to create investigation draft" },
        { status: 500 }
      );
    }

    // Update the anomaly to link to the investigation and change status
    await supabase
      .from("anomalies")
      .update({
        status: "investigation",
        investigation_draft_id: draft.id,
        reviewed_at: new Date().toISOString(),
        reviewed_by: "admin",
      })
      .eq("id", anomalyId);

    return NextResponse.json({
      ok: true,
      investigationId: draft.id,
      slug,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
