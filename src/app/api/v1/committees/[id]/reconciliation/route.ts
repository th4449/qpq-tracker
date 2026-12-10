import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { compareCycle, type Ledger } from "@/lib/reconciliation/compare";
import { fairshakeId } from "@/lib/reconciliation/committee";
import baseline from "@/lib/reconciliation/fairshake.json";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== fairshakeId) return NextResponse.json({ error: "No verified filing baseline for this committee" }, { status: 404 });
  const { data, error } = await createServiceClient().rpc("committee_reconciliation_rows", { p_committee: id });
  if (error || !Array.isArray(data)) return NextResponse.json({ error: "Tracker ledger unavailable" }, { status: 503 });
  const ledger = data as Ledger[];
  if (ledger.some(row => !Number.isSafeInteger(row.cents))) {
    return NextResponse.json({ error: "Tracker ledger contains an unpriced record" }, { status: 503 });
  }
  return NextResponse.json({
    committee: baseline.committee, checked: baseline.checked,
    cycles: baseline.cycles.map(c => compareCycle(c.cycle, c.reports, ledger, baseline.payees)),
    outsideCycles: ledger.filter(row => !baseline.cycles.some(c => c.cycle === row.cycle)).length,
  }, { headers: { "Cache-Control": "no-store" } });
}
