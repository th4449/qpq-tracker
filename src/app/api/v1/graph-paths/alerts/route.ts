import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

const pathId = /^[a-f\d]{64}$/;
const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  const ids = [...new Set(new URL(request.url).searchParams.getAll("id"))];
  if (!ids.length || ids.length > 12 || ids.some((id) => !pathId.test(id))) {
    return NextResponse.json({ error: "Invalid path selection" }, { status: 400 });
  }
  const { data, error } = await createServiceClient().rpc("graph_path_alert_inbox", { p_ids: ids });
  if (error) return NextResponse.json({ error: "Path alerts are unavailable" }, { status: 503 });
  return NextResponse.json(data, { headers });
}

export async function POST(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!pathId.test(id)) return NextResponse.json({ error: "Invalid path ID" }, { status: 400 });
  const db = createServiceClient();
  const result = await db
    .from("saved_graph_path_checks")
    .upsert({ path_id: id }, { onConflict: "path_id", ignoreDuplicates: true });
  if (result.error?.code === "23503")
    return NextResponse.json({ error: "Saved path not found" }, { status: 404 });
  if (result.error) return NextResponse.json({ error: "Could not start watching the path" }, { status: 503 });
  const { error } = await db.rpc("check_saved_graph_path", { p_id: id });
  if (error) return NextResponse.json({ error: "Could not check the path" }, { status: 503 });
  return NextResponse.json({ watching: true }, { headers });
}
