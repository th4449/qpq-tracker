// src/app/regulatory/page.tsx
// Regulatory Capture overview page. Agency-centric view with dropdown
// selector. For each agency, shows its leaders, their industry connections
// (revolving door), dismissed enforcement actions, and lobbying pressure.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { RegulatoryClient } from "./RegulatoryClient";

export const metadata: Metadata = {
  title: "Regulatory Capture",
  description:
    "How industry captures the agencies meant to regulate it. Tracking revolving doors, dismissed enforcement, and industry influence on regulatory bodies.",
};

export type AgencyData = {
  id: string;
  name: string;
  description: string | null;
  sectors: string[];
  leaders: {
    id: string;
    name: string;
    role: string | null;
    industryTies: {
      type: string;
      targetName: string;
      targetId: string | null;
      description: string | null;
    }[];
  }[];
  dismissedActions: {
    name: string;
    description: string | null;
  }[];
  lobbyists: {
    id: string;
    name: string;
    type: string;
    relType: string;
  }[];
  commenters: {
    id: string;
    name: string;
    type: string;
    description: string | null;
  }[];
  otherActions: {
    name: string;
    relType: string;
    targetId: string | null;
    description: string | null;
  }[];
};

async function getRegulatoryData(): Promise<AgencyData[]> {
  const supabase = createServiceClient();

  // All government body entities (exclude Virginia SCC which is state-level)
  const { data: agencies } = await supabase
    .from("entities")
    .select("id, name, description, sectors")
    .eq("type", "government_body")
    .order("name");

  const agencyList = (agencies ?? []).filter(
    (a) => a.name !== "Virginia State Corporation Commission"
  );
  const agencyIds = agencyList.map((a) => a.id);
  if (agencyIds.length === 0) return [];

  // All inbound relationships (who targets these agencies)
  const { data: inbound } = await supabase
    .from("relationships")
    .select("source_entity_id, target_entity_id, relationship_type, description")
    .in("target_entity_id", agencyIds);

  // All outbound relationships (what agencies do)
  const { data: outbound } = await supabase
    .from("relationships")
    .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
    .in("source_entity_id", agencyIds);

  // Identify leaders (employed_by)
  const leaderRels = (inbound ?? []).filter((r) => r.relationship_type === "employed_by");
  const leaderIds = leaderRels.map((r) => r.source_entity_id);

  // Fetch leader details
  const leaderMap = new Map<string, { id: string; name: string; type: string }>();
  if (leaderIds.length > 0) {
    const { data } = await supabase.from("entities").select("id, name, type").in("id", leaderIds);
    for (const e of data ?? []) leaderMap.set(e.id, e);
  }

  // Fetch leader OTHER relationships (industry ties)
  const leaderTiesMap = new Map<string, { type: string; targetName: string; targetId: string | null; description: string | null }[]>();
  if (leaderIds.length > 0) {
    const { data: tieRels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .in("source_entity_id", leaderIds)
      .neq("relationship_type", "employed_by");

    // Collect IDs for name lookup
    const tieTargetIds = new Set<string>();
    const tieOutcomeIds = new Set<string>();
    for (const r of tieRels ?? []) {
      if (r.target_entity_id) tieTargetIds.add(r.target_entity_id);
      if (r.target_outcome_id) tieOutcomeIds.add(r.target_outcome_id);
    }

    const tieNameMap = new Map<string, string>();
    if (tieTargetIds.size > 0) {
      const idArr = Array.from(tieTargetIds);
      for (let i = 0; i < idArr.length; i += 50) {
        const { data } = await supabase.from("entities").select("id, name").in("id", idArr.slice(i, i + 50));
        for (const e of data ?? []) tieNameMap.set(e.id, e.name);
      }
    }
    const outcomeNameMap = new Map<string, string>();
    if (tieOutcomeIds.size > 0) {
      const idArr = Array.from(tieOutcomeIds);
      for (let i = 0; i < idArr.length; i += 50) {
        const { data } = await supabase.from("policy_outcomes").select("id, title").in("id", idArr.slice(i, i + 50));
        for (const o of data ?? []) outcomeNameMap.set(o.id, o.title);
      }
    }

    for (const r of tieRels ?? []) {
      const ties = leaderTiesMap.get(r.source_entity_id) ?? [];
      ties.push({
        type: r.relationship_type,
        targetName: r.target_entity_id ? (tieNameMap.get(r.target_entity_id) ?? "Unknown") : (r.target_outcome_id ? (outcomeNameMap.get(r.target_outcome_id) ?? "Unknown") : "Unknown"),
        targetId: r.target_entity_id ?? null,
        description: r.description,
      });
      leaderTiesMap.set(r.source_entity_id, ties);
    }
  }

  // Fetch names for non-leader inbound entities
  const nonLeaderInbound = (inbound ?? []).filter((r) => r.relationship_type !== "employed_by");
  const lobbyistIds = new Set(nonLeaderInbound.map((r) => r.source_entity_id));
  const lobbyistNameMap = new Map<string, { name: string; type: string }>();
  if (lobbyistIds.size > 0) {
    const idArr = Array.from(lobbyistIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const { data } = await supabase.from("entities").select("id, name, type").in("id", idArr.slice(i, i + 50));
      for (const e of data ?? []) lobbyistNameMap.set(e.id, { name: e.name, type: e.type });
    }
  }

  // Fetch dismissed enforcement actions from policy_outcomes
  // These are enforcement actions with status "dismissed" linked to agencies
  // via relationships (target_outcome_id) or by matching sector tags
  const { data: dismissedOutcomes } = await supabase
    .from("policy_outcomes")
    .select("id, title, type, status, description, sectors")
    .eq("type", "enforcement")
    .eq("status", "dismissed");

  // Also fetch all enforcement outcomes (fines, penalties) linked to agencies
  // via outbound relationships that point to policy_outcomes
  const { data: allEnforcement } = await supabase
    .from("policy_outcomes")
    .select("id, title, type, status, description, sectors")
    .eq("type", "enforcement");

  // Build maps of enforcement outcomes by agency sector overlap
  const enforcementByAgency = new Map<string, { name: string; description: string | null }[]>();
  for (const outcome of dismissedOutcomes ?? []) {
    const outcomeSectors = (outcome.sectors as string[]) ?? [];
    for (const agency of agencyList) {
      const agencySectors = (agency.sectors as string[]) ?? [];
      const overlap = agencySectors.some((s) => outcomeSectors.includes(s));
      if (overlap) {
        const list = enforcementByAgency.get(agency.id) ?? [];
        list.push({ name: outcome.title, description: outcome.description });
        enforcementByAgency.set(agency.id, list);
      }
    }
  }

  // Also check outbound relationships that target policy_outcomes
  const outboundOutcomeRels = (outbound ?? []).filter(
    (r) => r.target_outcome_id && r.relationship_type === "enabled"
  );
  const dismissedOutcomeIds = new Set((dismissedOutcomes ?? []).map((o) => o.id));
  const allEnforcementMap = new Map<string, { title: string; description: string | null }>();
  for (const e of allEnforcement ?? []) allEnforcementMap.set(e.id, { title: e.title, description: e.description });

  for (const rel of outboundOutcomeRels) {
    if (rel.target_outcome_id && dismissedOutcomeIds.has(rel.target_outcome_id)) {
      const outcome = allEnforcementMap.get(rel.target_outcome_id);
      if (outcome) {
        const list = enforcementByAgency.get(rel.source_entity_id) ?? [];
        // Avoid duplicates
        if (!list.some((d) => d.name === outcome.title)) {
          list.push({ name: outcome.title, description: outcome.description ?? rel.description });
          enforcementByAgency.set(rel.source_entity_id, list);
        }
      }
    }
  }

  // Fetch names for outbound targets
  const outTargetIds = new Set<string>();
  const outOutcomeIds = new Set<string>();
  for (const r of outbound ?? []) {
    if (r.target_entity_id) outTargetIds.add(r.target_entity_id);
    if (r.target_outcome_id) outOutcomeIds.add(r.target_outcome_id);
  }
  const outNameMap = new Map<string, string>();
  if (outTargetIds.size > 0) {
    const idArr = Array.from(outTargetIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const { data } = await supabase.from("entities").select("id, name").in("id", idArr.slice(i, i + 50));
      for (const e of data ?? []) outNameMap.set(e.id, e.name);
    }
  }
  const outOutcomeNameMap = new Map<string, string>();
  if (outOutcomeIds.size > 0) {
    const idArr = Array.from(outOutcomeIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const { data } = await supabase.from("policy_outcomes").select("id, title").in("id", idArr.slice(i, i + 50));
      for (const o of data ?? []) outOutcomeNameMap.set(o.id, o.title);
    }
  }

  // Build agency data objects
  return agencyList.map((agency) => {
    // Leaders
    const agencyLeaderRels = leaderRels.filter((r) => r.target_entity_id === agency.id);
    const leaders = agencyLeaderRels.map((rel) => {
      const person = leaderMap.get(rel.source_entity_id);
      return {
        id: rel.source_entity_id,
        name: person?.name ?? "Unknown",
        role: rel.description,
        industryTies: leaderTiesMap.get(rel.source_entity_id) ?? [],
      };
    });

    // Dismissed enforcement actions — from both relationships and policy_outcomes
    const dismissedFromRels = (outbound ?? [])
      .filter((r) => r.source_entity_id === agency.id && r.relationship_type === "enabled")
      .map((r) => ({
        name: r.target_entity_id ? (outNameMap.get(r.target_entity_id) ?? "Unknown") : (r.target_outcome_id ? (outOutcomeNameMap.get(r.target_outcome_id) ?? "Unknown") : (r.description ?? "Unknown")),
        description: r.description,
      }));
    const dismissedFromOutcomes = enforcementByAgency.get(agency.id) ?? [];
    // Merge and deduplicate
    const seenNames = new Set(dismissedFromRels.map((d) => d.name));
    const dismissed = [
      ...dismissedFromRels,
      ...dismissedFromOutcomes.filter((d) => !seenNames.has(d.name)),
    ];

    // Lobbyists (non-comment relationships)
    const agencyLobbyists = nonLeaderInbound
      .filter((r) => r.target_entity_id === agency.id && r.relationship_type !== "commented_on")
      .map((r) => {
        const info = lobbyistNameMap.get(r.source_entity_id);
        return {
          id: r.source_entity_id,
          name: info?.name ?? "Unknown",
          type: info?.type ?? "unknown",
          relType: r.relationship_type,
        };
      });

    // Public commenters (commented_on relationships from regulations.gov)
    const agencyCommentersMap = new Map<string, { id: string; name: string; type: string; description: string | null }>();
    for (const r of nonLeaderInbound.filter((r) => r.target_entity_id === agency.id && r.relationship_type === "commented_on")) {
      if (!agencyCommentersMap.has(r.source_entity_id)) {
        const info = lobbyistNameMap.get(r.source_entity_id);
        agencyCommentersMap.set(r.source_entity_id, {
          id: r.source_entity_id,
          name: info?.name ?? "Unknown",
          type: info?.type ?? "unknown",
          description: r.description,
        });
      }
    }
    const agencyCommenters = Array.from(agencyCommentersMap.values()).sort((a, b) => a.name.localeCompare(b.name));

    // Other outbound actions
    const otherActs = (outbound ?? [])
      .filter((r) => r.source_entity_id === agency.id && r.relationship_type !== "enabled")
      .map((r) => ({
        name: r.target_entity_id ? (outNameMap.get(r.target_entity_id) ?? "Unknown") : (r.target_outcome_id ? (outOutcomeNameMap.get(r.target_outcome_id) ?? "Unknown") : (r.description ?? "Unknown")),
        relType: r.relationship_type,
        targetId: r.target_entity_id ?? null,
        description: r.description,
      }));

    return {
      id: agency.id,
      name: agency.name,
      description: agency.description,
      sectors: (agency.sectors as string[]) ?? [],
      leaders,
      dismissedActions: dismissed,
      lobbyists: agencyLobbyists,
      commenters: agencyCommenters,
      otherActions: otherActs,
    };
  });
}

export default async function RegulatoryCapturePage() {
  const agencyData = await getRegulatoryData();
  return <RegulatoryClient agencies={agencyData} />;
}
