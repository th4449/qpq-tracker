// src/app/money-flow/page.tsx
// One sector's tracked money by stage: donors, the sector's PACs, the
// candidates and committees they gave to or spent on, and sector bills those
// candidates voted on.
//
// This is a Server Component: the first sector's payload is fetched here
// through get_sector_money_flow() (migration 330), the same function
// /api/v1/graph calls, so the page renders real content without client-side
// JavaScript. The client component fetches only when the reader changes the
// sector or the cycle.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";
import type { GraphPayload } from "@/components/graph/SankeyView";
import { MoneyFlowClient } from "./MoneyFlowClient";

// Re-render at most every 5 minutes, the Cache-Control policy on /api/v1/graph
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Follow the Money",
  description:
    "Track how money moves from donors through PACs to candidates, alongside the policy outcomes those candidates voted on.",
};

// The sector shown before the reader chooses one
const INITIAL_SECTOR = "crypto";

export default async function MoneyFlowPage() {
  // On failure an honest message goes down to the client, which shows it
  // with a retry link.
  let initialData: GraphPayload | null = null;
  let initialError: string | null = null;

  try {
    const supabase = createServiceClient();
    const [{ data, error }, employees] = await Promise.all([
      supabase.rpc("get_sector_money_flow", {
        p_sector: INITIAL_SECTOR,
        p_cycle: null,
        p_party: null,
      }),
      supabase.rpc("get_sector_employee_giving", { p_sector: INITIAL_SECTOR, p_cycle: null }),
    ]);
    if (error) {
      console.error("get_sector_money_flow RPC error:", error);
      initialError = error.message;
    } else {
      initialData = { ...(data as GraphPayload), employees: employees.error ? null : employees.data };
    }
  } catch (err) {
    console.error("money-flow server fetch failed:", err);
    initialError = err instanceof Error ? err.message : "unexpected error";
  }

  return (
    <div>
      <BackLink />
      <h1 className="font-display text-[34px] leading-tight text-[#10132A] mb-2">Follow the Money</h1>
      <p className="text-[15px] text-[#374151] leading-relaxed mb-6 max-w-3xl">
        This chart follows one sector&apos;s tracked money. Donors fund the sector&apos;s PACs.
        The PACs give to candidates and committees, and some spend on their own for or
        against a candidate. The last column shows sector bills those candidates voted on.
        Choose a sector and an election cycle.
      </p>
      <MoneyFlowClient
        initialSector={INITIAL_SECTOR}
        initialData={initialData}
        initialError={initialError}
      />
    </div>
  );
}
