// src/app/israel-lobby/page.tsx
// Dedicated Israel Lobby page showing AIPAC, UDP, DMFI spending by candidate,
// bill positions, and policy outcomes. Server component fetches all data and
// passes aggregated results to the client.

import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { IsraelLobbyClient } from "./IsraelLobbyClient";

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
  recipientCount: number;
};

export type LobbyRecipient = {
  id: string;
  name: string;
  party: string | null;
  state: string | null;
  chamber: string | null;
  totalReceived: number;
  donors: { pacName: string; amount: number }[];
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

async function getIsraelLobbyData() {
  const supabase = await createClient();

  // Fetch all Israel lobby entities
  const { data: entities } = await fetchAll(
    supabase
      .from("entities")
      .select("id, name, type, description, metadata, sectors")
      .contains("sectors", ["israel_lobby"])
      .order("name"),
  );

  // Fetch Israel lobby policy outcomes
  const { data: outcomes } = await fetchAll(
    supabase
      .from("policy_outcomes")
      .select("id, title, type, status, description, sectors")
      .contains("sectors", ["israel_lobby"])
      .order("title"),
  );

  // Fetch all donations where donor is an Israel lobby entity
  const lobbyEntityIds = (entities ?? []).map((e) => e.id);
  const allDonations: { donor_id: string; recipient_id: string; amount: number }[] = [];

  for (let i = 0; i < lobbyEntityIds.length; i += 50) {
    const batch = lobbyEntityIds.slice(i, i + 50);
    const { data: donations } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .in("donor_id", batch);
    if (donations) allDonations.push(...donations);
  }

  // Fetch recipient entity details
  const recipientIds = Array.from(new Set(allDonations.map((d) => d.recipient_id)));
  const recipientMap = new Map<string, { id: string; name: string; party: string | null; state: string | null; chamber: string | null }>();

  for (let i = 0; i < recipientIds.length; i += 50) {
    const batch = recipientIds.slice(i, i + 50);
    const { data: recipients } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .in("id", batch);
    for (const r of recipients ?? []) {
      const meta = r.metadata as Record<string, unknown> | null;
      recipientMap.set(r.id, {
        id: r.id,
        name: r.name,
        party: (meta?.party as string) ?? null,
        state: (meta?.state as string) ?? null,
        chamber: (meta?.chamber as string) ?? null,
      });
    }
  }

  // Build PAC entity name map
  const pacNameMap = new Map<string, string>();
  for (const e of entities ?? []) {
    if (e.type === "pac") pacNameMap.set(e.id, e.name);
  }

  // Aggregate donations by recipient
  const recipientAgg = new Map<string, { totalReceived: number; donors: Map<string, number> }>();
  for (const d of allDonations) {
    const pacName = pacNameMap.get(d.donor_id);
    if (!pacName) continue; // only count PAC donations
    const existing = recipientAgg.get(d.recipient_id) ?? { totalReceived: 0, donors: new Map() };
    existing.totalReceived += Number(d.amount || 0);
    existing.donors.set(pacName, (existing.donors.get(pacName) ?? 0) + Number(d.amount || 0));
    recipientAgg.set(d.recipient_id, existing);
  }

  // Build recipient list sorted by total received
  const lobbyRecipients: LobbyRecipient[] = [];
  for (const [recipientId, agg] of Array.from(recipientAgg.entries())) {
    const info = recipientMap.get(recipientId);
    if (!info) continue;
    lobbyRecipients.push({
      ...info,
      totalReceived: agg.totalReceived,
      donors: Array.from(agg.donors.entries())
        .map(([pacName, amount]) => ({ pacName, amount }))
        .sort((a, b) => b.amount - a.amount),
    });
  }
  lobbyRecipients.sort((a, b) => b.totalReceived - a.totalReceived);

  // Build PAC summary list
  const lobbyPacs: LobbyPac[] = [];
  for (const e of entities ?? []) {
    if (e.type !== "pac") continue;
    const donationsFromPac = allDonations.filter((d) => d.donor_id === e.id);
    const totalSpent = donationsFromPac.reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const recipientCount = new Set(donationsFromPac.map((d) => d.recipient_id)).size;
    lobbyPacs.push({
      id: e.id,
      name: e.name,
      description: e.description,
      totalSpent,
      recipientCount,
    });
  }
  lobbyPacs.sort((a, b) => b.totalSpent - a.totalSpent);

  // Count votes per outcome
  const outcomeIds = (outcomes ?? []).map((o) => o.id);
  const voteCounts = new Map<string, number>();
  for (let i = 0; i < outcomeIds.length; i += 50) {
    const batch = outcomeIds.slice(i, i + 50);
    const { data: rels } = await supabase
      .from("relationships")
      .select("target_outcome_id")
      .eq("relationship_type", "voted_on")
      .in("target_outcome_id", batch);
    for (const r of rels ?? []) {
      voteCounts.set(r.target_outcome_id, (voteCounts.get(r.target_outcome_id) ?? 0) + 1);
    }
  }

  const lobbyOutcomes: LobbyOutcome[] = (outcomes ?? []).map((o) => ({
    id: o.id,
    title: o.title,
    type: o.type,
    status: o.status,
    description: o.description,
    voteCount: voteCounts.get(o.id) ?? 0,
  }));

  // Organizations (non-PAC entities)
  const lobbyOrgs: LobbyOrg[] = (entities ?? [])
    .filter((e) => e.type === "organization")
    .map((e) => ({
      id: e.id,
      name: e.name,
      description: e.description,
    }));

  return { pacs: lobbyPacs, recipients: lobbyRecipients, outcomes: lobbyOutcomes, orgs: lobbyOrgs };
}

export default async function IsraelLobbyPage() {
  const data = await getIsraelLobbyData();
  return <IsraelLobbyClient {...data} />;
}
