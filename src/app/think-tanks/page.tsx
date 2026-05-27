// src/app/think-tanks/page.tsx
// Think Tank influence investigation page. All aggregation pushed to
// get_think_tank_data() RPC — no fetchAll needed.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { ThinkTanksClient } from "./ThinkTanksClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Think Tank Influence",
  description:
    "Track how corporate and billionaire donors fund think tanks that produce research shaping policy outcomes. Follow the influence pipeline from funding to legislation.",
};

// Types shared with client component
export type ThinkTank = {
  id: string;
  name: string;
  description: string | null;
  sectors: string[];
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
  thinkTanks: { name: string; amount: number }[];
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
  policyLinks: {
    outcomeTitle: string;
    outcomeId: string;
    outcomeStatus: string | null;
  }[];
};

type ThinkTankRpc = {
  thinkTanks: {
    id: string;
    name: string;
    description: string | null;
    sectors: string[] | null;
    totalFunding: number;
    funderCount: number;
    publicationCount: number;
    policyLinkCount: number;
  }[];
  funders: {
    id: string;
    name: string;
    type: string;
    totalDonated: number;
    thinkTanks: { name: string; amount: number }[];
  }[];
  policyLinks: {
    thinkTankName: string;
    thinkTankId: string;
    outcomeTitle: string;
    outcomeId: string;
    outcomeStatus: string | null;
    description: string | null;
  }[];
  chains: {
    funderName: string;
    funderId: string;
    thinkTankName: string;
    thinkTankId: string;
    amount: number;
    policyLinks: {
      outcomeTitle: string;
      outcomeId: string;
      outcomeStatus: string | null;
    }[];
  }[];
};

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
  const thinkTanks: ThinkTank[] = rpc.thinkTanks.map((tt) => ({
    id: tt.id,
    name: tt.name,
    description: tt.description,
    sectors: tt.sectors ?? [],
    totalFunding: Number(tt.totalFunding || 0),
    funderCount: Number(tt.funderCount || 0),
    publicationCount: Number(tt.publicationCount || 0),
    policyLinkCount: Number(tt.policyLinkCount || 0),
  }));

  const funders: ThinkTankFunder[] = rpc.funders.map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    totalDonated: Number(f.totalDonated || 0),
    thinkTanks: (f.thinkTanks ?? []).map((t) => ({
      name: t.name,
      amount: Number(t.amount || 0),
    })),
  }));

  const policyLinks: ThinkTankPolicyLink[] = rpc.policyLinks;

  const chains: ThinkTankInfluenceChain[] = rpc.chains.map((c) => ({
    funderName: c.funderName,
    funderId: c.funderId,
    thinkTankName: c.thinkTankName,
    thinkTankId: c.thinkTankId,
    amount: Number(c.amount || 0),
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
