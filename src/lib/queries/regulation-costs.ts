// src/lib/queries/regulation-costs.ts
//
// Server-side query for the Regulation Cost Tracker page (/regulations).
// Fetches the most-lobbied and highest-cost regulations with their
// lobbying connections, sector tags, and estimated costs.

import { createClient } from "@/lib/supabase/server";

export type RegulationWithCost = {
  id: string;
  title: string;
  status: string;
  sectors: string[];
  ruleAction: string | null;
  estimatedCost: number | null;
  costContext: string | null; // "cost" | "benefit" | "unknown"
  isSignificant: boolean;
  lobbyingPositions: {
    entityId: string;
    entityName: string;
    entityType: string;
    relationshipType: string;
  }[];
  lobbyingDollars: number;
  positionCount: number;
};

export type SectorCostSummary = {
  sector: string;
  regulationCount: number;
  totalEstimatedCost: number;
  totalLobbyingDollars: number;
  significantCount: number;
  topRegulation: string | null;
};

// Fetch the most-lobbied regulations with cost data and lobbying connections.
export async function getMostLobbiedRegulations(
  limit = 20,
): Promise<RegulationWithCost[]> {
  const supabase = await createClient();

  // Get regulations ordered by number of lobbying positions
  const { data: regs } = await supabase
    .from("policy_outcomes")
    .select("id, title, status, sectors, metadata")
    .eq("type", "regulation")
    .order("title")
    .limit(5000);

  if (!regs || regs.length === 0) return [];

  // Get all lobbying/advocacy relationships pointing at regulations
  const regIds = regs.map((r) => r.id);

  // Batch the relationship query to avoid URL length limits
  const allPositions: {
    source_entity_id: string;
    target_outcome_id: string;
    relationship_type: string;
  }[] = [];

  for (let i = 0; i < regIds.length; i += 500) {
    const batch = regIds.slice(i, i + 500);
    const { data: positions } = await supabase
      .from("relationships")
      .select("source_entity_id, target_outcome_id, relationship_type")
      .in("target_outcome_id", batch)
      .in("relationship_type", [
        "lobbied_for",
        "advocated_for",
        "opposed",
        "advocated_against",
        "commented_on",
      ]);
    if (positions) allPositions.push(...positions);
  }

  // Count positions per regulation
  const positionCounts = new Map<string, number>();
  const positionsByReg = new Map<
    string,
    { entityId: string; relType: string }[]
  >();
  for (const p of allPositions) {
    const count = positionCounts.get(p.target_outcome_id) ?? 0;
    positionCounts.set(p.target_outcome_id, count + 1);
    const list = positionsByReg.get(p.target_outcome_id) ?? [];
    list.push({ entityId: p.source_entity_id, relType: p.relationship_type });
    positionsByReg.set(p.target_outcome_id, list);
  }

  // Sort regulations by position count, take top N
  const sorted = regs
    .map((r) => ({
      ...r,
      positionCount: positionCounts.get(r.id) ?? 0,
      meta: (r.metadata ?? {}) as Record<string, unknown>,
    }))
    .filter((r) => r.positionCount > 0)
    .sort((a, b) => b.positionCount - a.positionCount)
    .slice(0, limit);

  // Fetch entity names for the top regulations' lobbying positions
  const entityIdsNeeded = new Set<string>();
  for (const reg of sorted) {
    const positions = positionsByReg.get(reg.id) ?? [];
    for (const p of positions.slice(0, 10)) {
      entityIdsNeeded.add(p.entityId);
    }
  }

  const entityNameMap = new Map<
    string,
    { name: string; type: string }
  >();
  if (entityIdsNeeded.size > 0) {
    const idArr = Array.from(entityIdsNeeded);
    for (let i = 0; i < idArr.length; i += 100) {
      const { data: entities } = await supabase
        .from("entities")
        .select("id, name, type")
        .in("id", idArr.slice(i, i + 100));
      for (const e of entities ?? []) {
        entityNameMap.set(e.id, { name: e.name, type: e.type });
      }
    }
  }

  // Get total lobbying dollars for clients connected to each regulation
  // This is an approximation — sum of all lobbying filing amounts for
  // entities that have a lobbied_for relationship to this regulation.
  const clientIds = new Set<string>();
  for (const p of allPositions) {
    if (p.relationship_type === "lobbied_for") {
      clientIds.add(p.source_entity_id);
    }
  }

  const lobbyDollarsByClient = new Map<string, number>();
  if (clientIds.size > 0) {
    const clientArr = Array.from(clientIds);
    for (let i = 0; i < clientArr.length; i += 100) {
      const { data: filings } = await supabase
        .from("lobbying_filings")
        .select("client_entity_id, amount")
        .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
        .in("client_entity_id", clientArr.slice(i, i + 100));
      for (const f of filings ?? []) {
        const prev = lobbyDollarsByClient.get(f.client_entity_id) ?? 0;
        lobbyDollarsByClient.set(
          f.client_entity_id,
          prev + Number(f.amount ?? 0),
        );
      }
    }
  }

  // Build final results
  return sorted.map((reg) => {
    const positions = (positionsByReg.get(reg.id) ?? []).slice(0, 10);

    // Sum lobbying dollars for entities that lobbied for this regulation
    let lobbyingDollars = 0;
    const lobbyClientIdsForReg = new Set<string>();
    for (const p of positionsByReg.get(reg.id) ?? []) {
      if (p.relType === "lobbied_for") {
        lobbyClientIdsForReg.add(p.entityId);
      }
    }
    Array.from(lobbyClientIdsForReg).forEach((cid) => {
      lobbyingDollars += lobbyDollarsByClient.get(cid) ?? 0;
    });

    return {
      id: reg.id,
      title: reg.title,
      status: reg.status,
      sectors: (reg.sectors as string[]) ?? [],
      ruleAction: (reg.meta.rule_action as string) ?? null,
      estimatedCost: reg.meta.estimated_cost_from_abstract
        ? Number(reg.meta.estimated_cost_from_abstract)
        : null,
      costContext: (reg.meta.cost_context as string) ?? null,
      isSignificant: reg.meta.eo12866_significant === true,
      lobbyingPositions: positions.map((p) => ({
        entityId: p.entityId,
        entityName: entityNameMap.get(p.entityId)?.name ?? "Unknown",
        entityType: entityNameMap.get(p.entityId)?.type ?? "unknown",
        relationshipType: p.relType,
      })),
      lobbyingDollars,
      positionCount: reg.positionCount,
    };
  });
}

// Aggregate regulation costs by sector.
export async function getSectorCostSummaries(): Promise<SectorCostSummary[]> {
  const supabase = await createClient();

  const { data: regs } = await supabase
    .from("policy_outcomes")
    .select("id, title, sectors, metadata")
    .eq("type", "regulation")
    .limit(25000);

  const sectorMap = new Map<
    string,
    {
      count: number;
      totalCost: number;
      significantCount: number;
      topCostTitle: string | null;
      topCost: number;
    }
  >();

  for (const reg of regs ?? []) {
    const meta = (reg.metadata ?? {}) as Record<string, unknown>;
    const sectors = (reg.sectors as string[]) ?? [];
    const cost = meta.estimated_cost_from_abstract
      ? Number(meta.estimated_cost_from_abstract)
      : 0;
    const significant = meta.eo12866_significant === true;

    for (const sector of sectors) {
      const existing = sectorMap.get(sector) ?? {
        count: 0,
        totalCost: 0,
        significantCount: 0,
        topCostTitle: null,
        topCost: 0,
      };
      existing.count++;
      existing.totalCost += cost;
      if (significant) existing.significantCount++;
      if (cost > existing.topCost) {
        existing.topCost = cost;
        existing.topCostTitle = reg.title;
      }
      sectorMap.set(sector, existing);
    }
  }

  // Get lobbying dollars by sector
  const { data: lobbyData } = await supabase
    .from("lobbying_filings")
    .select("client_entity_id, amount")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .gt("amount", 0);

  const clientIds = new Set(
    (lobbyData ?? []).map((f) => f.client_entity_id).filter(Boolean),
  );
  const clientSectorMap = new Map<string, string[]>();
  if (clientIds.size > 0) {
    const idArr = Array.from(clientIds);
    for (let i = 0; i < idArr.length; i += 200) {
      const { data: entities } = await supabase
        .from("entities")
        .select("id, sectors")
        .in("id", idArr.slice(i, i + 200));
      for (const e of entities ?? []) {
        clientSectorMap.set(e.id, (e.sectors as string[]) ?? []);
      }
    }
  }

  const lobbyDollarsBySector = new Map<string, number>();
  for (const f of lobbyData ?? []) {
    const sectors = clientSectorMap.get(f.client_entity_id) ?? [];
    const amount = Number(f.amount ?? 0);
    for (const s of sectors) {
      lobbyDollarsBySector.set(s, (lobbyDollarsBySector.get(s) ?? 0) + amount);
    }
  }

  return Array.from(sectorMap.entries())
    .map(([sector, data]) => ({
      sector,
      regulationCount: data.count,
      totalEstimatedCost: data.totalCost,
      totalLobbyingDollars: lobbyDollarsBySector.get(sector) ?? 0,
      significantCount: data.significantCount,
      topRegulation: data.topCostTitle,
    }))
    .sort((a, b) => b.totalLobbyingDollars - a.totalLobbyingDollars);
}
