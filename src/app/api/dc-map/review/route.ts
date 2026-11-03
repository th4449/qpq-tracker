// src/app/api/dc-map/review/route.ts
// Review decisions on proposed data center projects, from the review-mode
// map (PLAN.md sections 3 and 10). Answers only when DC_MAP_REVIEW=1 off
// Vercel, on a local host name, to a same-origin JSON request; anything else
// gets 404 or 403. Writes go to local staging only (review-actions.ts).
// ?dry_run=1 runs every check and rolls back.

import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { reviewModeEnabled } from "@/lib/dc-map/data";
import { applyReview, parseReviewAction } from "@/lib/dc-map/review-actions";

export const dynamic = "force-dynamic";

const LOCAL = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (!reviewModeEnabled() || !LOCAL.has(url.hostname)) return new NextResponse(null, { status: 404 });

  // A page on another site cannot post here: the JSON content type forces a
  // preflight this route never answers, and the origin must match.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== url.host) {
    return NextResponse.json({ error: "cross-origin request refused" }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "send JSON" }, { status: 415 });
  }

  let action;
  try {
    action = parseReviewAction(await request.json());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const dryRun = url.searchParams.get("dry_run") === "1";
  try {
    const result = applyReview(action, { dryRun });
    if (!dryRun) revalidatePath("/data-centers/map");
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
}
