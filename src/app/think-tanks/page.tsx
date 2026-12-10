// src/app/think-tanks/page.tsx
// Think Tank influence investigation page. All aggregation is in the
// get_think_tank_data() RPC (migration 156), which keeps funding separated by
// provenance: IRS 990 Schedule I grants (cited to the grantor's filing) versus
// press-reported estimates seeded without a citation. Only the former counts
// toward any total.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { ThinkTanksClient } from "./ThinkTanksClient";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Think Tank Influence",
  description:
    "Who funds think tanks, from the grantors' own IRS Form 990 Schedule I filings, and what those think tanks published or lobbied on. Funding is cited to the filing; policy links carry their evidence type.",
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

// A relationship from a think tank to a policy outcome. relationshipType is
// what the record says the think tank did (published_research_for,
// lobbied_for, shaped_policy, advocated_for); stance is read from the
// relationship text where it states one; editorialInference is true when the
// row is flagged, has no document citation, or is a sector inference.
export type ThinkTankPolicyLink = {
  thinkTankName: string;
  thinkTankId: string;
  outcomeTitle: string;
  outcomeId: string;
  outcomeStatus: string | null;
  outcomeDate?: string | null;
  relationshipType?: string | null;
  stance?: "supporting" | "opposing" | null;
  description: string | null;
  sourceUrl?: string | null;
  evidenceType?: string | null;
  editorialInference?: boolean;
};

export type ThinkTankChainLink = {
  outcomeTitle: string;
  outcomeId: string;
  outcomeStatus: string | null;
  outcomeDate?: string | null;
  relationshipType?: string | null;
  stance?: "supporting" | "opposing" | null;
  description?: string | null;
  sourceUrl?: string | null;
  editorialInference?: boolean;
};

export type ThinkTankInfluenceChain = {
  funderName: string;
  funderId: string;
  thinkTankName: string;
  thinkTankId: string;
  amount: number;
  source: FundingSource;
  // Last day of the funding (end of the grant's tax year, or the donation
  // date). Only outcomes dated after it appear in policyLinks.
  firstFundedThrough?: string | null;
  policyLinks: ThinkTankChainLink[];
  // All policy links the think tank has, including ones that predate the
  // funding and so are not chained to this funder.
  policyLinksTotal?: number;
};

type ThinkTankRpc = {
  thinkTanks: (Omit<ThinkTank, "sectors"> & { sectors: string[] | null })[];
  // Every funder on record (migration 400). The funders list is the top 100.
  funderTotal?: number | string | null;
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

  // Throw rather than render an empty page: this route is ISR, and an
  // error drawn as "no think tanks" was cached for an hour. A thrown error
  // renders uncached, and ISR keeps serving the last good page.
  if (error) throw new Error(`get_think_tank_data failed: ${error.message}`);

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

  // An older cached payload has no funderTotal; the list length is right
  // only while it is under the RPC's cap of 100.
  const funderTotal = rpc.funderTotal == null ? funders.length : num(rpc.funderTotal);

  const policyLinks: ThinkTankPolicyLink[] = (rpc.policyLinks ?? []).map((l) => ({
    ...l,
    editorialInference: !!l.editorialInference,
  }));

  const chains: ThinkTankInfluenceChain[] = (rpc.chains ?? []).map((c) => ({
    funderName: c.funderName,
    funderId: c.funderId,
    thinkTankName: c.thinkTankName,
    thinkTankId: c.thinkTankId,
    amount: num(c.amount),
    source: c.source,
    firstFundedThrough: c.firstFundedThrough ?? null,
    policyLinks: (c.policyLinks ?? []).map((l) => ({ ...l, editorialInference: !!l.editorialInference })),
    policyLinksTotal: num(c.policyLinksTotal),
  }));

  // Publications are not in the RPC (they come from entity metadata which
  // isn't populated yet) — pass empty array for now
  const publications: ThinkTankPublication[] = [];

  return (
    <ThinkTanksClient
      thinkTanks={thinkTanks}
      funders={funders}
      funderTotal={funderTotal}
      publications={publications}
      policyLinks={policyLinks}
      chains={chains}
    />
  );
}
