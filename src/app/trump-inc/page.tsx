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
// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Trump Inc: Follow the Money",
  description:
    "Donations to Trump-aligned committees, transfers between Trump's own committees, and the documented benefits recorded against Trump-linked entities, with the evidence behind each.",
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
  // Part of totalReceived that arrived as a payment processor's line (WinRed)
  // because the donors behind it are not itemized here (migration 326).
  viaConduit?: number;
};

export type TrumpOutcome = {
  id: string;
  title: string;
  type: string;
  status: string | null;
  description: string | null;
  date?: string | null;
  officialUrl?: string | null;
  beneficiaryCount: number;
};

// Transfers out of Trump's own committees (JFCs, the campaign, America First
// Action). These are committee-to-committee movements, not donations, and are
// reported separately from donors.
export type TrumpCommitteeTransfer = {
  fromId: string;
  fromName: string;
  toId: string | null;
  toName: string;
  amount: number;
  count: number;
};

// A `benefited` relationship from a Trump-linked entity to an outcome, with
// its citation. editorialInference is true when the row carries the flag or
// cites only a bare domain.
export type TrumpBenefit = {
  relationshipId: string;
  sourceId: string;
  sourceName: string;
  sourceType: string | null;
  outcomeId: string | null;
  outcomeTitle: string | null;
  outcomeDate: string | null;
  outcomeStatus: string | null;
  outcomeType: string | null;
  description: string | null;
  sourceUrl: string | null;
  evidenceType: string | null;
  editorialInference: boolean;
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
  editorialInference?: boolean;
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
        outsideDonorCount: 0,
        viaConduitTotal: 0,
        committeeTransfers: [] as TrumpCommitteeTransfer[],
        committeeTransfersTotal: 0,
        outcomesTaggedTotal: 0,
        outcomesFederalRegisterBulk: 0,
        benefits: [] as TrumpBenefit[],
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
    outsideDonorCount?: number;
    viaConduitTotal?: number;
    committeeTransfers?: TrumpCommitteeTransfer[];
    committeeTransfersTotal?: number;
    outcomesTaggedTotal?: number;
    outcomesFederalRegisterBulk?: number;
    benefits?: TrumpBenefit[];
  };

  return {
    donors: rpc.donors ?? [],
    pacs: (rpc.pacs ?? []).map((p) => ({ ...p, totalReceived: Number(p.totalReceived ?? 0), viaConduit: Number(p.viaConduit ?? 0) })),
    outcomes: rpc.outcomes ?? [],
    people: rpc.people ?? [],
    relationships: rpc.relationships ?? [],
    totalDonated: Number(rpc.totalDonated ?? 0),
    // The payload lists the 300 largest outside donors; the count and the
    // total cover all of them (migration 321).
    outsideDonorCount: Number(rpc.outsideDonorCount ?? (rpc.donors ?? []).length),
    viaConduitTotal: Number(rpc.viaConduitTotal ?? 0),
    committeeTransfers: (rpc.committeeTransfers ?? []).map((t) => ({ ...t, amount: Number(t.amount ?? 0), count: Number(t.count ?? 0) })),
    committeeTransfersTotal: Number(rpc.committeeTransfersTotal ?? 0),
    outcomesTaggedTotal: Number(rpc.outcomesTaggedTotal ?? 0),
    outcomesFederalRegisterBulk: Number(rpc.outcomesFederalRegisterBulk ?? 0),
    benefits: (rpc.benefits ?? []).map((b) => ({ ...b, editorialInference: !!b.editorialInference })),
  };
}

export default async function TrumpIncPage() {
  const data = await getTrumpIncData();
  return <TrumpIncClient {...data} />;
}
