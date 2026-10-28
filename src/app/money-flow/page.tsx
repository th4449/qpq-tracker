// src/app/money-flow/page.tsx
// Sankey diagram page showing money flowing from donors through PACs
// to candidates and then to policy outcomes.
//
// This is a Server Component: the initial graph payload (default sector)
// is fetched server-side via the same get_sankey_graph() RPC the
// /api/v1/graph route uses, so the page renders real content without
// client-side JavaScript. The client component only re-fetches when the
// user changes a filter.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";
import type { GraphPayload } from "@/components/graph/SankeyView";
import { MoneyFlowClient } from "./MoneyFlowClient";
import { fetchAll } from "@/lib/supabase/fetch-all";

// Re-render at most every 5 minutes — matches the Cache-Control policy
// on /api/v1/graph
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Follow the Money",
  description:
    "Track how money moves from donors through PACs to candidates, alongside the policy outcomes those candidates voted on.",
};

// Default view shown before the user touches any filter — keep in sync
// with the SankeyView initialSector default
const INITIAL_SECTOR = "crypto";

// Keep the outcomes column to outcomes that belong to the selected sector:
// tagged with it, or the target of a documented (non-inferred: no
// metadata.inference_basis) lobbied_for / advocated_for / shaped_policy /
// commented_on / priority_bill_for relationship from a sector-tagged entity.
//
// get_sankey_graph() does this itself from migration 293 onwards (and orders
// outcomes by relevance). Until that is applied, the live function returns
// the first 200 vote rows of any kind, so this server-side pass drops the
// unrelated ones from the initial render. After 293 it is a no-op.
async function restrictOutcomesToSector(
  supabase: ReturnType<typeof createServiceClient>,
  payload: GraphPayload,
  sector: string,
): Promise<GraphPayload> {
  if (sector === "all") return payload;
  // The migration-293 function already restricts and orders outcomes.
  if ((payload as GraphPayload & { definition?: string }).definition) return payload;
  const outcomeIds = payload.nodes.filter((n) => n.kind === "outcome").map((n) => n.id);
  if (outcomeIds.length === 0) return payload;

  const keep = new Set<string>();
  const { data: tagged } = await supabase
    .from("policy_outcomes")
    .select("id")
    .in("id", outcomeIds)
    .contains("sectors", [sector]);
  for (const o of tagged || []) keep.add(o.id);

  // Documented positions from sector-tagged entities, filtered through an
  // inner join on the source entity (no id list of sector members in the
  // URL, no 1,000-row slice of them) and paged past the PostgREST cap.
  type RelRow = { id: string; target_outcome_id: string | null; metadata: Record<string, unknown> | null };
  try {
    const { data: rels } = await fetchAll<RelRow>(
      supabase
        .from("relationships")
        .select("id, target_outcome_id, metadata, source:entities!source_entity_id!inner(sectors)")
        .in("target_outcome_id", outcomeIds)
        .in("relationship_type", ["lobbied_for", "advocated_for", "shaped_policy", "commented_on", "priority_bill_for"])
        .contains("source.sectors", [sector]),
      { idColumn: "id" },
    );
    for (const r of rels) {
      if (!r.target_outcome_id) continue;
      if (r.metadata?.inference_basis) continue;
      keep.add(r.target_outcome_id);
    }
  } catch (err) {
    // Keep only the sector-tagged outcomes rather than guessing.
    console.error("money-flow outcome relationship read failed:", err);
  }

  return {
    ...payload,
    nodes: payload.nodes.filter((n) => n.kind !== "outcome" || keep.has(n.id)),
    edges: payload.edges.filter((e) => e.type !== "voted_on" || keep.has(e.target)),
  };
}

export default async function MoneyFlowPage() {
  // Fetch the initial payload server-side. On failure we pass an honest
  // error message down so the client renders a "couldn't load" state
  // instead of hanging on a spinner.
  let initialData: GraphPayload | null = null;
  let initialError: string | null = null;

  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("get_sankey_graph", {
      p_sector: INITIAL_SECTOR,
      p_party: null,
      p_limit: 200,
    });
    if (error) {
      console.error("get_sankey_graph RPC error:", error);
      initialError = error.message;
    } else {
      initialData = await restrictOutcomesToSector(supabase, data as GraphPayload, INITIAL_SECTOR);
    }
  } catch (err) {
    console.error("money-flow server fetch failed:", err);
    initialError = err instanceof Error ? err.message : "unexpected error";
  }

  return (
    <div>
      <BackLink />
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Follow the Money</h1>
      <p className="text-[14px] text-[#64748B] mb-6">
        Follow tracked money from donors through PACs to the candidates who
        received it. Next to it sit the sector&apos;s policy outcomes those
        candidates voted on. The width of each band is the tracked dollar
        amount of the flow. A vote band records that the member voted, not
        why. Independent expenditures against a candidate are drawn as
        opposition, not as money given.
      </p>
      {initialData && !(initialData as GraphPayload & { definition?: string }).definition && (
        <p className="text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-4 max-w-3xl">
          Data note: until migration 293 is applied, the flows on this chart
          come from the earlier graph function. That function does not yet drop
          conduit memo rows, self-transfers or unverified name matches. It also
          counts candidate and party committees carrying a sector tag as
          sector members. Band widths may overstate sector money. When you
          change the sector, the vote column may also include outcomes
          unrelated to that sector.
        </p>
      )}
      <MoneyFlowClient
        initialSector={INITIAL_SECTOR}
        initialData={initialData}
        initialError={initialError}
      />
    </div>
  );
}
