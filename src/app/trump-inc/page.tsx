// src/app/trump-inc/page.tsx
// Dedicated Trump Inc investigation page. All heavy aggregation is pushed
// to the database via the get_trump_inc_data() RPC function, which returns
// a pre-built JSON object with donors, PACs, outcomes, people, and
// relationships. This replaces the previous approach of fetching raw
// donation rows (44,000+) which hit Supabase's 1000-row default limit.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { TrumpIncClient } from "./TrumpIncClient";

// Render on demand, not at build time. get_trump_inc_data() takes longer than
// Next's 60-second static-generation budget, and because this page had no
// rendering directive it was being prerendered during `next build` — so all
// three retries timed out and the BUILD ITSELF failed:
//
//   Error: Static page generation for /trump-inc is still timing out after
//   3 attempts.
//
// That broke every deploy from 2026-07-26 onward while production stayed
// pinned to a 4-day-old build. It survived locally only because the third
// retry happened to beat the timeout. Every other database-backed page here
// already sets this; /trump-inc was the outlier.
//
// This unblocks deploys. The RPC is still slow and should get the treatment
// migrations 091 and 092 gave the FARA and money-flow queries.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Trump Inc — Quid Pro Quo Investigation",
  description:
    "An investigation into donations to Trump-aligned PACs and the policy outcomes that followed. Connecting mega-donors, dark money groups, and executive actions.",
};

// Types shared with client
export type TrumpDonor = {
  id: string;
  name: string;
  type: string;
  description: string | null;
  totalDonated: number;
  recipients: { name: string; amount: number }[];
  benefitedOutcomes: string[];
};

export type TrumpPac = {
  id: string;
  name: string;
  description: string | null;
  totalReceived: number;
  donorCount: number;
};

export type TrumpOutcome = {
  id: string;
  title: string;
  type: string;
  status: string | null;
  description: string | null;
  beneficiaryCount: number;
};

export type TrumpPerson = {
  id: string;
  name: string;
  description: string | null;
  role: string | null;
};

export type TrumpRelationship = {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  type: string;
  targetOutcomeId: string | null;
  targetOutcomeName: string | null;
};

async function getTrumpIncData() {
  const supabase = createServiceClient();

  // Serve from trump_inc_cache (migration 139), which holds the prebuilt JSON
  // from get_trump_inc_data() and is refreshed with the other caches by
  // refresh_homepage_stats_cache() — the ingest scripts and the weekly cron.
  // The RPC itself takes ~4.5s even after the vacuum work, which under
  // force-dynamic was 4.5s on every request; the cache read is milliseconds.
  // Fall back to the live RPC only if the cache row is missing, so a fresh
  // environment still renders.
  const { data: cached, error: cacheErr } = await supabase
    .from("trump_inc_cache")
    .select("payload")
    .eq("id", 1)
    .maybeSingle();

  let data: unknown = cached?.payload ?? null;

  if (!data) {
    if (cacheErr) console.error("trump_inc_cache read error:", cacheErr);
    const { data: live, error } = await supabase.rpc("get_trump_inc_data");
    if (error) {
      console.error("get_trump_inc_data RPC error:", error);
      return {
        donors: [] as TrumpDonor[],
        pacs: [] as TrumpPac[],
        outcomes: [] as TrumpOutcome[],
        people: [] as TrumpPerson[],
        relationships: [] as TrumpRelationship[],
        totalDonated: 0,
      };
    }
    data = live;
  }

  const rpc = data as {
    donors: TrumpDonor[];
    pacs: TrumpPac[];
    outcomes: TrumpOutcome[];
    people: TrumpPerson[];
    relationships: TrumpRelationship[];
    totalDonated: number;
  };

  return {
    donors: rpc.donors ?? [],
    pacs: rpc.pacs ?? [],
    outcomes: rpc.outcomes ?? [],
    people: rpc.people ?? [],
    relationships: rpc.relationships ?? [],
    totalDonated: Number(rpc.totalDonated ?? 0),
  };
}

export default async function TrumpIncPage() {
  const data = await getTrumpIncData();
  return <TrumpIncClient {...data} />;
}
