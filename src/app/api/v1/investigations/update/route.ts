// src/app/api/v1/investigations/update/route.ts
// Updates investigation draft status (workflow transitions).
// Validates that the transition is allowed before updating.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Allowed status transitions
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft: ["legal_review", "archived"],
  legal_review: ["published", "draft", "archived"],
  published: ["archived"],
  archived: ["draft"],
};

export async function POST(request: Request) {
  // Origin check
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
    const { draftId, status, title, summary } = body;

    if (!draftId) {
      return NextResponse.json(
        { error: "Missing draftId" },
        { status: 400 }
      );
    }

    const { createServiceClient } = await import("@/lib/supabase/server");
    const supabase = createServiceClient();

    // Fetch current draft
    const { data: draft, error: fetchErr } = await supabase
      .from("investigation_drafts")
      .select("*")
      .eq("id", draftId)
      .single();

    if (fetchErr || !draft) {
      return NextResponse.json(
        { error: "Investigation draft not found" },
        { status: 404 }
      );
    }

    // Build update object
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    // Validate status transition
    if (status) {
      const allowed = ALLOWED_TRANSITIONS[draft.status];
      if (!allowed || !allowed.includes(status)) {
        return NextResponse.json(
          {
            error: `Cannot transition from "${draft.status}" to "${status}". Allowed transitions: ${(allowed || []).join(", ")}`,
          },
          { status: 400 }
        );
      }
      updates.status = status;
    }

    // Optional field updates
    if (title !== undefined) updates.title = title;
    if (summary !== undefined) updates.summary = summary;

    const { error: updateErr } = await supabase
      .from("investigation_drafts")
      .update(updates)
      .eq("id", draftId);

    if (updateErr) {
      return NextResponse.json(
        { error: updateErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
