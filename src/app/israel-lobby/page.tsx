// src/app/israel-lobby/page.tsx
// Dedicated Israel Lobby page showing AIPAC, UDP, DMFI spending by candidate,
// bill positions, and policy outcomes. All aggregation pushed to
// get_israel_lobby_data() RPC.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { IsraelLobbyClient } from "./IsraelLobbyClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Israel Lobby — Influence Tracker",
  description:
    "Track AIPAC, United Democracy Project, DMFI, and other pro-Israel PAC spending on congressional candidates, bill positions, and policy outcomes.",
};

// Types shared with client
export type LobbyPac = {
  id: string;
  name: string;
  description: string | null;
  totalSpent: number;
  totalSupport: number;
  totalOppose: number;
  recipientCount: number;
};

export type LobbyRecipient = {
  id: string;
  name: string;
  party: string | null;
  state: string | null;
  chamber: string | null;
  totalReceived: number;
  totalOpposed: number;
  donors: { pacName: string; amount: number; supportOppose: string }[];
  qpqScore: number | null;
  qpqDetails: {
    outcomeId: string;
    outcomeTitle: string;
    lobbyPosition: "for" | "against";
    votePosition: string;
    aligned: boolean;
  }[];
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

type IsraelLobbyRpc = {
  pacs: {
    id: string;
    name: string;
    description: string | null;
    totalSpent: number;
    totalSupport: number;
    totalOppose: number;
    recipientCount: number;
  }[];
  recipients: {
    id: string;
    name: string;
    party: string | null;
    state: string | null;
    chamber: string | null;
    totalReceived: number;
    totalOpposed: number;
    donors: { pacName: string; amount: number; supportOppose: string }[];
    qpqScore: number | null;
    qpqDetails: unknown[];
  }[];
  outcomes: {
    id: string;
    title: string;
    type: string;
    status: string | null;
    description: string | null;
    voteCount: number;
  }[];
  orgs: {
    id: string;
    name: string;
    description: string | null;
  }[];
};

export default async function IsraelLobbyPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_israel_lobby_data");

  if (error) {
    console.error("get_israel_lobby_data RPC error:", error);
  }

  const rpc = (data ?? {
    pacs: [],
    recipients: [],
    outcomes: [],
    orgs: [],
  }) as IsraelLobbyRpc;

  // Ensure numeric types from jsonb
  const pacs: LobbyPac[] = rpc.pacs.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    totalSpent: Number(p.totalSpent || 0),
    totalSupport: Number(p.totalSupport || 0),
    totalOppose: Number(p.totalOppose || 0),
    recipientCount: Number(p.recipientCount || 0),
  }));

  const recipients: LobbyRecipient[] = rpc.recipients.map((r) => ({
    id: r.id,
    name: r.name,
    party: r.party,
    state: r.state,
    chamber: r.chamber,
    totalReceived: Number(r.totalReceived || 0),
    totalOpposed: Number(r.totalOpposed || 0),
    donors: (r.donors ?? []).map((d) => ({
      pacName: d.pacName,
      amount: Number(d.amount || 0),
      supportOppose: d.supportOppose ?? "S",
    })),
    // QPQ score is computed as null in the RPC for now — the full
    // per-recipient vote-alignment computation would need enhancement later
    qpqScore: r.qpqScore != null ? Number(r.qpqScore) : null,
    qpqDetails: (r.qpqDetails ?? []) as LobbyRecipient["qpqDetails"],
  }));

  const outcomes: LobbyOutcome[] = rpc.outcomes.map((o) => ({
    id: o.id,
    title: o.title,
    type: o.type,
    status: o.status,
    description: o.description,
    voteCount: Number(o.voteCount || 0),
  }));

  const orgs: LobbyOrg[] = rpc.orgs;

  return (
    <IsraelLobbyClient
      pacs={pacs}
      recipients={recipients}
      outcomes={outcomes}
      orgs={orgs}
    />
  );
}
