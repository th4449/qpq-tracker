// src/app/api/v1/geo/route.ts
// API endpoint that aggregates donation data by US state.
// Returns state-level totals for donors (money originating from state)
// and recipients (money flowing to state), plus top entities per state.

import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

interface StateSummary {
  state: string;
  donorCount: number;
  recipientCount: number;
  totalGiven: number;
  totalReceived: number;
  netFlow: number;
  topDonors: { id: string; name: string; total: number }[];
  topRecipients: { id: string; name: string; total: number }[];
}

export async function GET() {
  const supabase = createServiceClient();

  // Step 1: Get all entities that have a state in metadata
  const { data: entitiesWithState } = await supabase
    .from("entities")
    .select("id, name, type, metadata")
    .not("metadata->fec_state", "is", null);

  if (!entitiesWithState || entitiesWithState.length === 0) {
    return NextResponse.json({ states: [] });
  }

  // Build entity → state map
  const entityStateMap = new Map<string, string>();
  const entityNameMap = new Map<string, string>();
  for (const e of entitiesWithState) {
    const state = (e.metadata as Record<string, string>)?.fec_state;
    if (state && state.length === 2) {
      entityStateMap.set(e.id, state.toUpperCase());
      entityNameMap.set(e.id, e.name);
    }
  }

  const entityIds = Array.from(entityStateMap.keys());

  // Step 2: Fetch donations involving these entities (batched)
  const BATCH = 300;
  const allDonations: {
    donor_id: string;
    recipient_id: string;
    amount: number;
    type: string | null;
    metadata: Record<string, string> | null;
  }[] = [];

  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, type, metadata")
      .or(
        `donor_id.in.(${batch.join(",")}),recipient_id.in.(${batch.join(",")})`
      );
    if (data) allDonations.push(...(data as typeof allDonations));
  }

  // Step 3: Aggregate by state
  const stateData = new Map<
    string,
    {
      donorTotals: Map<string, number>;
      recipTotals: Map<string, number>;
      totalGiven: number;
      totalReceived: number;
    }
  >();

  function ensureState(st: string) {
    if (!stateData.has(st)) {
      stateData.set(st, {
        donorTotals: new Map(),
        recipTotals: new Map(),
        totalGiven: 0,
        totalReceived: 0,
      });
    }
    return stateData.get(st)!;
  }

  for (const d of allDonations) {
    const isOppose = d.type === "independent_expenditure"
      && d.metadata?.support_oppose === "O";
    // IE-opposing is money spent AGAINST the recipient, not given to them.
    // Exclude from both giving totals and received totals.
    if (isOppose) continue;

    const donorState = entityStateMap.get(d.donor_id);
    const recipState = entityStateMap.get(d.recipient_id);
    const amt = d.amount || 0;

    if (donorState) {
      const sd = ensureState(donorState);
      sd.totalGiven += amt;
      const existing = sd.donorTotals.get(d.donor_id) || 0;
      sd.donorTotals.set(d.donor_id, existing + amt);
    }

    if (recipState) {
      const sd = ensureState(recipState);
      sd.totalReceived += amt;
      const existing = sd.recipTotals.get(d.recipient_id) || 0;
      sd.recipTotals.set(d.recipient_id, existing + amt);
    }
  }

  // Step 4: Build response
  const states: StateSummary[] = [];

  for (const [state, data] of Array.from(stateData.entries())) {
    const topDonors = Array.from(data.donorTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, total]) => ({
        id,
        name: entityNameMap.get(id) || "Unknown",
        total,
      }));

    const topRecipients = Array.from(data.recipTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, total]) => ({
        id,
        name: entityNameMap.get(id) || "Unknown",
        total,
      }));

    states.push({
      state,
      donorCount: data.donorTotals.size,
      recipientCount: data.recipTotals.size,
      totalGiven: data.totalGiven,
      totalReceived: data.totalReceived,
      netFlow: data.totalReceived - data.totalGiven,
      topDonors,
      topRecipients,
    });
  }

  states.sort((a, b) => b.totalGiven + b.totalReceived - (a.totalGiven + a.totalReceived));

  return NextResponse.json({ states });
}
