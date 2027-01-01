import { NextRequest, NextResponse } from "next/server";
import { egoMoneyLabels } from "@/lib/ego-money-labels";
import { createServiceClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const source = params.get("source") ?? "";
  const target = params.get("target") ?? "";
  const kind = params.get("kind") ?? "";
  const cycle = params.get("cycle") ?? "all";
  const offset = params.get("offset") ?? "0";
  if (!uuid.test(source) || !uuid.test(target) || source === target ||
      !Object.prototype.hasOwnProperty.call(egoMoneyLabels, kind) ||
      !/^(all|unknown|[0-9]{4})$/.test(cycle) || !/^\d{1,9}$/.test(offset)) {
    return NextResponse.json({ error: "Invalid connection or filter" }, { status: 400 });
  }

  const { data, error } = await createServiceClient().rpc("ego_money_evidence", {
    p_source: source, p_target: target, p_kind: kind, p_cycle: cycle, p_offset: Number(offset),
  });
  if (error || !data) return NextResponse.json({ error: "Filing records are unavailable" }, { status: 503 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
