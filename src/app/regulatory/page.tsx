// src/app/regulatory/page.tsx
// Regulatory Capture overview. One RPC (migration 153) aggregates every
// government body's officials, their industry ties, edge-linked dismissed
// enforcement, industry contacts and public commenters, plus per-agency
// counts so the client can show a single agency or every agency at once.
// The earlier version read every inbound relationship through PostgREST,
// which caps responses at 1,000 rows, and silently lost most officials.
// The totals at the top come from a second RPC (migration 399h) that counts
// each person once; adding up the per-agency counts double-counted anyone
// listed under more than one agency.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { RegulatoryClient } from "./RegulatoryClient";
import { parseRegulatoryTotals, type RegulatoryTotals } from "./totals";

// Reads searchParams, so the page renders per request; its Supabase reads
// are cached for an hour (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Regulatory Capture",
  description:
    "Indicators of regulatory capture at federal agencies: revolving-door ties, dismissed enforcement actions, and recorded industry influence on regulatory bodies.",
};

export type AgencyLeaderTie = {
  type: string;
  target_id: string | null;
  target_name: string;
  description: string | null;
  source_url: string | null;
};

export type AgencyLeader = {
  id: string;
  name: string;
  role: string | null;
  relationship_type: string;
  source_url: string | null;
  editorial: boolean;
  ties: AgencyLeaderTie[];
};

export type AgencyData = {
  id: string;
  name: string;
  description: string | null;
  sectors: string[];
  fr_slug: string | null;
  leaders: AgencyLeader[];
  dismissed: { id: string; name: string; description: string | null; date: string | null }[];
  influence: { id: string; name: string; type: string; rel_type: string }[];
  influence_count: number;
  commenters: { id: string; name: string; type: string; description: string | null }[];
  commenter_count: number;
  rules_issued: number;
  other_actions: number;
};

async function getRegulatoryData(): Promise<AgencyData[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_regulatory_capture_data");
  // Throw rather than return []: an empty list under ISR cached an outage
  // as "no agencies" for an hour.
  if (error) throw new Error(`get_regulatory_capture_data failed: ${error.message}`);
  return ((data ?? []) as AgencyData[]).map((a) => ({
    ...a,
    sectors: a.sectors ?? [],
    leaders: (a.leaders ?? []).map((l) => ({ ...l, ties: l.ties ?? [] })),
    dismissed: a.dismissed ?? [],
    influence: a.influence ?? [],
    commenters: a.commenters ?? [],
    influence_count: Number(a.influence_count ?? 0),
    commenter_count: Number(a.commenter_count ?? 0),
    rules_issued: Number(a.rules_issued ?? 0),
    other_actions: Number(a.other_actions ?? 0),
  }));
}

async function getRegulatoryTotals(): Promise<RegulatoryTotals> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_regulatory_capture_totals");
  // Throw for the same reason as above: a cached zero reads as a finding.
  if (error) throw new Error(`get_regulatory_capture_totals failed: ${error.message}`);
  return parseRegulatoryTotals(data);
}

export default async function RegulatoryCapturePage({
  searchParams,
}: {
  searchParams: Promise<{ agency?: string; view?: string }>;
}) {
  const { agency, view } = await searchParams;
  const [agencies, totals] = await Promise.all([getRegulatoryData(), getRegulatoryTotals()]);
  return (
    <RegulatoryClient
      agencies={agencies}
      totals={totals}
      initialAgencyId={agency ?? null}
      initialView={view === "all" ? "all" : "detail"}
    />
  );
}
