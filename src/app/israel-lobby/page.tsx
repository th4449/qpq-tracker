// src/app/israel-lobby/page.tsx
// Dedicated Israel Lobby page: AIPAC PAC, UDP, DMFI and other
// israel_lobby-tagged PACs, their tracked money by kind, the candidates and
// candidate committees that received it, transfers to other committees,
// bill positions and policy outcomes. All aggregation runs in the
// get_israel_lobby_data() RPC (migrations 292 and 324).

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { getIeCycleLabel } from "@/lib/queries/ie-cycles";
import { IsraelLobbyClient } from "./IsraelLobbyClient";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Israel Lobby Influence Tracker",
  description:
    "Track AIPAC, United Democracy Project, DMFI, and other pro-Israel PAC spending on congressional candidates, bill positions, and policy outcomes.",
};

export type FecCycleTotals = {
  cycle: number | null;
  receipts: number | null;
  disbursements: number | null;
  // Form 3X lines 22 + 23: transfers to affiliates plus contributions to
  // other committees. Null until the split is recorded for the committee.
  contributionsAndTransfers: number | null;
  independentExpenditures: number | null;
  sourceUrl: string | null;
};

export type FecDivergence = {
  cycle: number | null;
  inflowPct: number | null;
  outflowPct: number | null;
  auditedAt: string | null;
};

export type LobbyPac = {
  id: string;
  name: string;
  description: string | null;
  // separate measures, never summed
  totalDirect: number;
  totalIeSupport: number;
  totalOppose: number;
  totalTransfers: number;
  // all cycles; shown beside the FEC cross-reference without a percentage
  trackedOutflow: number;
  trackedInflow: number;
  trackedInflowItems: number;
  // tracked money in the cycle of fecCycleTotals only; null when the PAC has
  // no FEC cycle totals. These are what the percentages compare.
  fecCycle: number | null;
  trackedCycleInflow: number | null;
  trackedCycleContribTransfers: number | null;
  trackedCycleIe: number | null;
  recipientCount: number;
  transferCount: number;
  fecCommitteeId: string | null;
  fecCycleTotals: FecCycleTotals | null;
  fecDivergence: FecDivergence | null;
};

export type LobbyDonor = {
  pacName: string;
  amount: number;
  supportOppose: string;
  kind: "direct" | "ie_support" | "ie_oppose";
};

export type LobbyRecipient = {
  id: string;
  name: string;
  party: string | null;
  state: string | null;
  chamber: string | null;
  recipientKind: "candidate" | "candidate_committee";
  totalDirect: number;
  totalIeSupport: number;
  totalOpposed: number;
  donors: LobbyDonor[];
};

export type LobbyTransfer = {
  pacId: string;
  pacName: string;
  recipientId: string;
  recipientName: string;
  recipientType: string;
  amount: number;
  itemCount: number;
};

export type LobbyOutcome = {
  id: string;
  title: string;
  type: string;
  status: string | null;
  description: string | null;
  voteCount: number;
};

export type LobbyOrg = {
  id: string;
  name: string;
  description: string | null;
};

type RpcPac = {
  id: string;
  name: string;
  description: string | null;
  totalDirect: number | string | null;
  totalIeSupport: number | string | null;
  totalOppose: number | string | null;
  totalTransfers: number | string | null;
  trackedOutflow: number | string | null;
  trackedInflow: number | string | null;
  trackedInflowItems: number | string | null;
  fecCycle: number | null;
  trackedCycleInflow: number | string | null;
  trackedCycleContribTransfers: number | string | null;
  trackedCycleIe: number | string | null;
  recipientCount: number | string | null;
  transferCount: number | string | null;
  fecCommitteeId: string | null;
  fecCycleTotals: {
    cycle?: number;
    receipts?: number;
    disbursements?: number;
    contributions_to_committees?: number;
    transfers_to_affiliates?: number;
    independent_expenditures?: number;
    source_url?: string;
  } | null;
  fecDivergencePct: { cycle?: number; inflow?: number; outflow?: number; audited_at?: string } | null;
};

type RpcRecipient = {
  id: string;
  name: string;
  party: string | null;
  state: string | null;
  chamber: string | null;
  recipientKind: "candidate" | "candidate_committee";
  totalDirect: number | string | null;
  totalIeSupport: number | string | null;
  totalOpposed: number | string | null;
  donors: { pacName: string; amount: number | string; supportOppose: string; kind: LobbyDonor["kind"] }[] | null;
};

type RpcTransfer = {
  pacId: string;
  pacName: string;
  recipientId: string;
  recipientName: string;
  recipientType: string;
  amount: number | string;
  itemCount: number | string;
};

type IsraelLobbyRpc = {
  pacs: RpcPac[] | null;
  recipients: RpcRecipient[] | null;
  transfers: RpcTransfer[] | null;
  outcomes: { id: string; title: string; type: string; status: string | null; description: string | null; voteCount: number | string }[] | null;
  orgs: LobbyOrg[] | null;
};

const num = (v: number | string | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const numOrNull = (v: number | string | null | undefined): number | null =>
  v == null ? null : num(v);

export default async function IsraelLobbyPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_israel_lobby_data");

  if (error) {
    throw new Error(`get_israel_lobby_data failed: ${error.message}`);
  }

  const rpc = (data ?? {}) as IsraelLobbyRpc;

  // The IE tiles sum every independent expenditure on file. Name the cycles
  // they cover so a one-cycle total is not read as all-time.
  const ieCycleLabel = await getIeCycleLabel(supabase, {
    donorIds: (rpc.pacs ?? []).map((p) => p.id),
  });

  const pacs: LobbyPac[] = (rpc.pacs ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    totalDirect: num(p.totalDirect),
    totalIeSupport: num(p.totalIeSupport),
    totalOppose: num(p.totalOppose),
    totalTransfers: num(p.totalTransfers),
    trackedOutflow: num(p.trackedOutflow),
    trackedInflow: num(p.trackedInflow),
    trackedInflowItems: num(p.trackedInflowItems),
    fecCycle: p.fecCycle ?? null,
    trackedCycleInflow: numOrNull(p.trackedCycleInflow),
    trackedCycleContribTransfers: numOrNull(p.trackedCycleContribTransfers),
    trackedCycleIe: numOrNull(p.trackedCycleIe),
    recipientCount: num(p.recipientCount),
    transferCount: num(p.transferCount),
    fecCommitteeId: p.fecCommitteeId ?? null,
    fecCycleTotals: p.fecCycleTotals
      ? {
          cycle: p.fecCycleTotals.cycle ?? null,
          receipts: p.fecCycleTotals.receipts ?? null,
          disbursements: p.fecCycleTotals.disbursements ?? null,
          contributionsAndTransfers:
            p.fecCycleTotals.contributions_to_committees == null
              ? null
              : num(p.fecCycleTotals.contributions_to_committees) + num(p.fecCycleTotals.transfers_to_affiliates),
          independentExpenditures: p.fecCycleTotals.independent_expenditures ?? null,
          sourceUrl: p.fecCycleTotals.source_url ?? null,
        }
      : null,
    fecDivergence: p.fecDivergencePct
      ? {
          cycle: p.fecDivergencePct.cycle ?? null,
          inflowPct: p.fecDivergencePct.inflow ?? null,
          outflowPct: p.fecDivergencePct.outflow ?? null,
          auditedAt: p.fecDivergencePct.audited_at ?? null,
        }
      : null,
  }));

  const recipients: LobbyRecipient[] = (rpc.recipients ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    party: r.party,
    state: r.state,
    chamber: r.chamber,
    recipientKind: r.recipientKind === "candidate_committee" ? "candidate_committee" : "candidate",
    totalDirect: num(r.totalDirect),
    totalIeSupport: num(r.totalIeSupport),
    totalOpposed: num(r.totalOpposed),
    donors: (r.donors ?? []).map((d) => ({
      pacName: d.pacName,
      amount: num(d.amount),
      supportOppose: d.supportOppose ?? "S",
      kind: d.kind ?? (d.supportOppose === "O" ? "ie_oppose" : "direct"),
    })),
  }));

  const transfers: LobbyTransfer[] = (rpc.transfers ?? []).map((t) => ({
    pacId: t.pacId,
    pacName: t.pacName,
    recipientId: t.recipientId,
    recipientName: t.recipientName,
    recipientType: t.recipientType,
    amount: num(t.amount),
    itemCount: num(t.itemCount),
  }));

  const outcomes: LobbyOutcome[] = (rpc.outcomes ?? []).map((o) => ({
    id: o.id,
    title: o.title,
    type: o.type,
    status: o.status,
    description: o.description,
    voteCount: num(o.voteCount),
  }));

  const orgs: LobbyOrg[] = rpc.orgs ?? [];

  return (
    <IsraelLobbyClient
      pacs={pacs}
      recipients={recipients}
      transfers={transfers}
      outcomes={outcomes}
      orgs={orgs}
      ieCycleLabel={ieCycleLabel}
    />
  );
}
