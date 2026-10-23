// src/app/think-tanks/page.tsx
// Think Tank influence investigation page. All aggregation is in the
// get_think_tank_data() RPC (migration 156), which keeps funding separated by
// provenance: IRS 990 Schedule I grants (cited to the grantor's filing) versus
// press-reported estimates seeded without a citation. Only the former counts
// toward any total.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { ThinkTanksClient } from "./ThinkTanksClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Think Tank Influence",
  description:
    "Track how corporate and billionaire donors fund think tanks that produce research shaping policy outcomes. Follow the influence pipeline from funding to legislation.",
};

// Where a funding figure comes from. Only irs_990_schedule_i and
// tracked_donation carry a citation; press_estimate never enters a total.
export type FundingSource = "irs_990_schedule_i" | "press_estimate" | "tracked_donation";

// Types shared with client component
export type ThinkTank = {
  id: string;
  name: string;
  description: string | null;
  sectors: string[];
  ein: string | null;
  revenue990: number | null;
  revenueYear: string | null;
  scheduleITotal: number;
  scheduleIGrants: number;
  scheduleIFrom: string | null;
  scheduleITo: string | null;
  estimatedFunding: number;
  trackedDonations: number;
  totalFunding: number;
  funderCount: number;
  publicationCount: number;
  policyLinkCount: number;
};

export type ThinkTankFunder = {
  id: string;
  name: string;
  type: string;
  totalDonated: number;
  grantsTotal: number;
  estimatedTotal: number;
  donationsTotal: number;
  thinkTanks: { id: string; name: string; amount: number; source: FundingSource; tax_year: string | null }[];
};

export type ThinkTankPublication = {
  title: string;
  thinkTankName: string;
  thinkTankId: string;
  year: number | null;
  policyArea: string | null;
  description: string | null;
};

export type ThinkTankPolicyLink = {
  thinkTankName: string;
  thinkTankId: string;
  outcomeTitle: string;
  outcomeId: string;
  outcomeStatus: string | null;
  description: string | null;
};

export type ThinkTankInfluenceChain = {
  funderName: string;
  funderId: string;
  thinkTankName: string;
  thinkTankId: string;
  amount: number;
  source: FundingSource;
  policyLinks: {
    outcomeTitle: string;
    outcomeId: string;
    outcomeStatus: string | null;
  }[];
};

type ThinkTankRpc = {
  thinkTanks: (Omit<ThinkTank, "sectors"> & { sectors: string[] | null })[];
  funders: ThinkTankFunder[];
  policyLinks: ThinkTankPolicyLink[];
  chains: ThinkTankInfluenceChain[];
};

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export default async function ThinkTanksPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_think_tank_data");

  if (error) {
    console.error("get_think_tank_data RPC error:", error);
  }

  const rpc = (data ?? {
    thinkTanks: [],
    funders: [],
    policyLinks: [],
    chains: [],
  }) as ThinkTankRpc;

  // Ensure numeric types from jsonb and map to exported types
  const thinkTanks: ThinkTank[] = (rpc.thinkTanks ?? []).map((tt) => ({
    id: tt.id,
    name: tt.name,
    description: tt.description,
    sectors: tt.sectors ?? [],
    ein: tt.ein ?? null,
    revenue990: tt.revenue990 == null ? null : num(tt.revenue990),
    revenueYear: tt.revenueYear ? String(tt.revenueYear) : null,
    scheduleITotal: num(tt.scheduleITotal),
    scheduleIGrants: num(tt.scheduleIGrants),
    scheduleIFrom: tt.scheduleIFrom ? String(tt.scheduleIFrom) : null,
    scheduleITo: tt.scheduleITo ? String(tt.scheduleITo) : null,
    estimatedFunding: num(tt.estimatedFunding),
    trackedDonations: num(tt.trackedDonations),
    totalFunding: num(tt.totalFunding),
    funderCount: num(tt.funderCount),
    publicationCount: num(tt.publicationCount),
    policyLinkCount: num(tt.policyLinkCount),
  }));

  const funders: ThinkTankFunder[] = (rpc.funders ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    totalDonated: num(f.totalDonated),
    grantsTotal: num(f.grantsTotal),
    estimatedTotal: num(f.estimatedTotal),
    donationsTotal: num(f.donationsTotal),
    thinkTanks: (f.thinkTanks ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      amount: num(t.amount),
      source: t.source,
      tax_year: t.tax_year ? String(t.tax_year) : null,
    })),
  }));

  const policyLinks: ThinkTankPolicyLink[] = rpc.policyLinks ?? [];

  const chains: ThinkTankInfluenceChain[] = (rpc.chains ?? []).map((c) => ({
    funderName: c.funderName,
    funderId: c.funderId,
    thinkTankName: c.thinkTankName,
    thinkTankId: c.thinkTankId,
    amount: num(c.amount),
    source: c.source,
    policyLinks: c.policyLinks ?? [],
  }));

  // Publications are not in the RPC (they come from entity metadata which
  // isn't populated yet) — pass empty array for now
  const publications: ThinkTankPublication[] = [];

  return (
    <ThinkTanksClient
      thinkTanks={thinkTanks}
      funders={funders}
      publications={publications}
      policyLinks={policyLinks}
      chains={chains}
    />
  );
}
