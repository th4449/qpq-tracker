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

// Re-render at most every 5 minutes — matches the Cache-Control policy
// on /api/v1/graph
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Follow the Money",
  description:
    "Track how money flows from donors through PACs to candidates and ultimately to policy outcomes.",
};

// Default view shown before the user touches any filter — keep in sync
// with the SankeyView initialSector default
const INITIAL_SECTOR = "crypto";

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
      initialData = data as GraphPayload;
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
        Track how money flows from donors through PACs to candidates and
        ultimately to policy outcomes. The width of each band represents
        the dollar amount of the flow.
      </p>
      <MoneyFlowClient
        initialSector={INITIAL_SECTOR}
        initialData={initialData}
        initialError={initialError}
      />
    </div>
  );
}
