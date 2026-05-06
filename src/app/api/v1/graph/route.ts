// src/app/api/v1/graph/route.ts
// Returns the network graph as a compact JSON payload.
//
// Supports optional sector filtering via ?sector=crypto query parameter.
// When a sector is specified, only entities and outcomes tagged with that
// sector are included as nodes, and only edges between those nodes are kept.
// When sector is "all" or omitted, the full graph is returned.
//
// Also returns a list of available sectors for the dropdown.

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

type NodeKind =
  | "person"
  | "organization"
  | "pac"
  | "government_body"
  | "legislative_body"
  | "industry"
  | "outcome";

type Node = {
  id: string;
  label: string;
  kind: NodeKind;
  subtype?: string;
  description?: string | null;
  metadata?: Record<string, unknown>;
  external_ids?: Record<string, unknown>;
  official_url?: string | null;
  status?: string | null;
  sectors?: string[];
};

type Edge = {
  source: string;
  target: string;
  type: string;
  description?: string | null;
  date?: string | null;
  source_url?: string | null;
  amount?: number;
  count?: number;
};

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const sector = request.nextUrl.searchParams.get("sector") || "all";
  const party = request.nextUrl.searchParams.get("party"); // "D", "R", or null
  const strict = request.nextUrl.searchParams.get("strict") === "true"; // skip one-hop expansion

  // Build queries with optional sector and party filtering
  let entitiesQuery = supabase.from("entities").select("id, name, type, description, metadata, external_ids, sectors");
  let outcomesQuery = supabase.from("policy_outcomes").select("id, title, type, description, date, status, official_url, metadata, sectors");

  if (sector !== "all") {
    entitiesQuery = entitiesQuery.contains("sectors", [sector]);
    outcomesQuery = outcomesQuery.contains("sectors", [sector]);
  }

  // Party filter — filter person entities by party in metadata
  // We apply this after fetching, since metadata filtering is complex
  // and we still need non-person entities (PACs, orgs) in the graph

  const [entitiesRes, outcomesRes, relationshipsRes, donationsRes, votesRes] = await Promise.all([
    fetchAll(entitiesQuery),
    fetchAll(outcomesQuery),
    fetchAll(
      supabase
        .from("relationships")
        .select(
          "source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url"
        ),
    ),
    fetchAll(
      supabase
        .from("donations")
        .select("donor_id, recipient_id, amount, date, metadata")
        .not("metadata->>source", "eq", "usaspending")
        .not("metadata->>type", "eq", "enforcement_fine")
        .not("metadata->>type", "eq", "federal_subsidy")
        .not("metadata->>type", "eq", "post_office_investment"),
    ),
    // Also fetch votes to connect members to outcomes for the Sankey
    fetchAll(
      supabase
        .from("votes")
        .select("member_entity_id, outcome_id, vote_position"),
    ),
  ]);

  const firstError =
    entitiesRes.error?.message ??
    outcomesRes.error?.message ??
    relationshipsRes.error?.message ??
    donationsRes.error?.message ??
    votesRes.error?.message;
  if (firstError) {
    return NextResponse.json({ error: firstError }, { status: 500 });
  }

  // Build node set
  const nodes: Node[] = [];
  const nodeIds = new Set<string>();

  for (const entity of entitiesRes.data ?? []) {
    // Party filter: when active, only include person entities whose
    // metadata.party matches the requested party. Persons without a
    // party field are excluded so the filter actually narrows results.
    if (party && entity.type === "person") {
      const entityParty = (entity.metadata as Record<string, unknown>)?.party as string | undefined;
      if (!entityParty) continue; // no party data — skip when filtering
      const normalizedParty = entityParty.charAt(0).toUpperCase(); // "D", "R", "I"
      if (normalizedParty !== party.charAt(0).toUpperCase()) continue;
    }
    nodes.push({
      id: entity.id,
      label: entity.name,
      kind: entity.type,
      description: entity.description,
      metadata: entity.metadata ?? undefined,
      external_ids: entity.external_ids ?? undefined,
      sectors: entity.sectors ?? [],
    });
    nodeIds.add(entity.id);
  }
  for (const outcome of outcomesRes.data ?? []) {
    nodes.push({
      id: outcome.id,
      label: outcome.title,
      kind: "outcome",
      subtype: outcome.type ?? undefined,
      description: outcome.description,
      metadata: outcome.metadata ?? undefined,
      official_url: outcome.official_url ?? undefined,
      status: outcome.status ?? null,
      sectors: outcome.sectors ?? [],
    });
    nodeIds.add(outcome.id);
  }

  // When filtering by sector, optionally include entities that are connected to
  // sector-tagged entities via relationships (one hop out). This ensures
  // the graph shows the full immediate neighborhood.
  // When strict=true, skip this expansion to keep the Sankey clean.
  if (sector !== "all" && !strict) {
    const sectorNodeIds = new Set(nodeIds);

    // Find entities connected to sector-tagged entities
    const connectedEntityIds = new Set<string>();
    for (const rel of relationshipsRes.data ?? []) {
      if (sectorNodeIds.has(rel.source_entity_id)) {
        if (rel.target_entity_id) connectedEntityIds.add(rel.target_entity_id);
        if (rel.target_outcome_id) connectedEntityIds.add(rel.target_outcome_id);
      }
      if (rel.target_entity_id && sectorNodeIds.has(rel.target_entity_id)) {
        connectedEntityIds.add(rel.source_entity_id);
      }
      if (rel.target_outcome_id && sectorNodeIds.has(rel.target_outcome_id)) {
        connectedEntityIds.add(rel.source_entity_id);
      }
    }

    // Also include donors/recipients connected via donations
    for (const d of donationsRes.data ?? []) {
      if (sectorNodeIds.has(d.donor_id)) connectedEntityIds.add(d.recipient_id);
      if (sectorNodeIds.has(d.recipient_id)) connectedEntityIds.add(d.donor_id);
    }

    // Fetch connected entities that aren't already in the node set.
    // Chunk the .in() calls to avoid PostgREST URL length limits.
    const missingIds = Array.from(connectedEntityIds).filter((id) => !nodeIds.has(id));
    const CHUNK = 200;
    for (let i = 0; i < missingIds.length; i += CHUNK) {
      const chunk = missingIds.slice(i, i + CHUNK);

      const { data: extraEntities } = await supabase
        .from("entities")
        .select("id, name, type, description, metadata, external_ids, sectors")
        .in("id", chunk);
      for (const entity of extraEntities ?? []) {
        if (!nodeIds.has(entity.id)) {
          nodes.push({
            id: entity.id,
            label: entity.name,
            kind: entity.type,
            description: entity.description,
            metadata: entity.metadata ?? undefined,
            external_ids: entity.external_ids ?? undefined,
            sectors: entity.sectors ?? [],
          });
          nodeIds.add(entity.id);
        }
      }

      // Also fetch connected outcomes in this chunk
      const { data: extraOutcomes } = await supabase
        .from("policy_outcomes")
        .select("id, title, type, description, date, status, official_url, metadata, sectors")
        .in("id", chunk);
      for (const outcome of extraOutcomes ?? []) {
        if (!nodeIds.has(outcome.id)) {
          nodes.push({
            id: outcome.id,
            label: outcome.title,
            kind: "outcome",
            subtype: outcome.type ?? undefined,
            description: outcome.description,
            metadata: outcome.metadata ?? undefined,
            official_url: outcome.official_url ?? undefined,
            status: outcome.status ?? null,
            sectors: outcome.sectors ?? [],
          });
          nodeIds.add(outcome.id);
        }
      }
    }
  }

  // Relationship edges — only include edges where both endpoints are in nodeIds
  const edges: Edge[] = [];
  for (const rel of relationshipsRes.data ?? []) {
    const target = (rel.target_entity_id ?? rel.target_outcome_id) as string;
    if (nodeIds.has(rel.source_entity_id) && nodeIds.has(target)) {
      edges.push({
        source: rel.source_entity_id,
        target,
        type: rel.relationship_type,
        description: rel.description,
        date: rel.date,
        source_url: rel.source_url,
      });
    }
  }

  // Donation edges, aggregated by donor + recipient
  const donationAgg = new Map<string, { source: string; target: string; amount: number; count: number; last_date: string | null }>();
  for (const d of donationsRes.data ?? []) {
    if (!d.donor_id || !d.recipient_id) continue;
    if (!nodeIds.has(d.donor_id) || !nodeIds.has(d.recipient_id)) continue;
    const key = `${d.donor_id}|${d.recipient_id}`;
    const cur = donationAgg.get(key) || {
      source: d.donor_id, target: d.recipient_id,
      amount: 0, count: 0, last_date: null,
    };
    cur.amount += Number(d.amount || 0);
    cur.count += 1;
    if (!cur.last_date || (d.date && d.date > cur.last_date)) cur.last_date = d.date;
    donationAgg.set(key, cur);
  }
  for (const agg of Array.from(donationAgg.values())) {
    edges.push({
      source: agg.source,
      target: agg.target,
      type: "donation",
      date: agg.last_date,
      amount: agg.amount,
      count: agg.count,
    });
  }

  // Vote edges — connect members to the outcomes they voted on.
  // Aggregate by member+outcome to avoid duplicate edges.
  // This fills the Sankey's rightmost column (policy outcomes).
  const voteEdgeSet = new Set<string>();
  for (const v of votesRes.data ?? []) {
    if (!v.member_entity_id || !v.outcome_id) continue;
    // Only add if the member is in the graph and the outcome exists
    if (!nodeIds.has(v.member_entity_id)) continue;
    const edgeKey = `${v.member_entity_id}|${v.outcome_id}`;
    if (voteEdgeSet.has(edgeKey)) continue;
    voteEdgeSet.add(edgeKey);

    // Make sure the outcome node is in the graph
    if (!nodeIds.has(v.outcome_id)) {
      // Fetch this outcome and add it
      const outcomeData = (outcomesRes.data ?? []).find((o) => o.id === v.outcome_id);
      if (outcomeData) {
        nodes.push({
          id: outcomeData.id,
          label: outcomeData.title,
          kind: "outcome",
          subtype: outcomeData.type ?? undefined,
          description: outcomeData.description,
          status: outcomeData.status ?? null,
          sectors: outcomeData.sectors ?? [],
        });
        nodeIds.add(outcomeData.id);
      }
    }

    if (nodeIds.has(v.outcome_id)) {
      edges.push({
        source: v.member_entity_id,
        target: v.outcome_id,
        type: "voted_on",
      });
    }
  }

  // Collect distinct sectors from all entities and outcomes for the dropdown.
  // Some sectors are internal tags (pep, poi, fara, sanctioned) or too thin
  // to display meaningfully — hide them from the UI dropdown.
  const HIDDEN_SECTORS = new Set([
    "fiscal", "deregulation", "media", "sanctioned", "pep", "poi",
    "chemicals", "foreign_policy", "judicial", "labor", "fara",
  ]);

  const allSectors = new Set<string>();
  for (const entity of entitiesRes.data ?? []) {
    for (const s of entity.sectors ?? []) {
      if (!HIDDEN_SECTORS.has(s)) allSectors.add(s);
    }
  }
  // If we fetched only filtered data, also scan the full entity set for sectors
  // via a lightweight query
  if (sector !== "all") {
    const { data: allSectorData } = await supabase
      .from("entities")
      .select("sectors")
      .not("sectors", "eq", "{}");
    for (const row of allSectorData ?? []) {
      for (const s of row.sectors ?? []) {
        if (!HIDDEN_SECTORS.has(s)) allSectors.add(s);
      }
    }
  }

  return NextResponse.json(
    {
      nodes,
      edges,
      sectors: ["all"].concat(Array.from(allSectors).sort()),
      activeSector: sector,
      meta: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        donationEdgeCount: donationAgg.size,
        relationshipEdgeCount: edges.length - donationAgg.size,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
