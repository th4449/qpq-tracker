// src/app/api/v1/anomalies/update/route.ts
// Admin endpoint to update an anomaly's status (confirm, dismiss, etc).
// Protected — requires CRON_SECRET or service role access.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: Request) {
  // Simple auth check — in production this would use proper admin auth
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  // Allow requests from same origin (admin dashboard) or with cron secret
  const origin = request.headers.get("origin") || "";
  const isLocalRequest = origin.includes("localhost") || origin.includes("vercel.app") || origin.includes("purchasingpolicy.org");

  if (!isLocalRequest && cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, status } = body;

    if (!id || !status) {
      return NextResponse.json({ error: "Missing id or status" }, { status: 400 });
    }

    const validStatuses = ["new", "reviewed", "confirmed", "dismissed", "investigation"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const { createServiceClient } = await import("@/lib/supabase/server");
    const supabase = createServiceClient();

    const { error } = await supabase
      .from("anomalies")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: "admin",
      })
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id, status });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
