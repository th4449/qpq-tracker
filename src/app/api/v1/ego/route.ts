// src/app/api/v1/ego/route.ts
// Returns the ego-graph (immediate neighborhood) for a given entity.
// Used by the Explore page and entity profile to render the interactive
// graph traversal.
//
// Query params:
//   id:    entity UUID (required)
//   limit: max neighbor nodes to return (default 25, max 100)
//
// Returns:
//   center:     the focal entity node
//   nodes:      connected entity nodes (up to `limit`)
//   edges:      all edges between returned nodes and center
//   totalEdges: total edge count before limit was applied (so the
//               client can show "25 of 70 connections")

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { classifyDonation, isExcludedDonationRow } from "@/lib/queries/donations";

type EgoNode = {
  id: string;
  label: string;
  kind: string;
  subtype?: string;
  description?: string | null;
};

type EgoEdge = {
  source: string;
  target: string;
  type: string;
  amount?: number;
  moneyType?: string;
  firstDate?: string;
  lastDate?: string;
  records?: { id: string; date: string | null; amount: number; sourceUrl: string | null }[];
  description?: string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  // Reject non-uuid ids up front. Clients occasionally send id=null (a
  // serialized null), which previously flowed into two uuid-typed
  // queries and logged 'invalid input syntax for type uuid: "null"'
  // on every hit before coming back 404 anyway.
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "Missing or invalid id parameter" }, { status: 400 });
  }

  // Configurable neighbor limit — default 25 for readable graphs,
  // client can request up to 100 when the user clicks "show all"
  const rawLimit = request.nextUrl.searchParams.get("limit");
  const neighborLimit = Math.min(
    Math.max(parseInt(rawLimit || "25", 10) || 25, 1),
    100
  );

  const supabase = createServiceClient();

  // Fetch the center entity
  const { data: entity } = await supabase
    .from("entities")
    .select("id, name, type, description")
    .eq("id", id)
    .single();

  // If not found as entity, check policy_outcomes
  let centerNode: EgoNode;
  if (entity) {
    centerNode = {
      id: entity.id,
      label: entity.name,
      kind: entity.type,
      description: entity.description,
    };
  } else {
    const { data: outcome } = await supabase
      .from("policy_outcomes")
      .select("id, title, type, description")
      .eq("id", id)
      .single();
    if (!outcome) {
      return NextResponse.json({ error: "Entity not found" }, { status: 404 });
    }
    centerNode = {
      id: outcome.id,
      label: outcome.title,
      kind: "outcome",
      subtype: outcome.type ?? undefined,
      description: outcome.description,
    };
  }

  // Fetch ALL relationships and donations (with generous limits) so we
  // can rank by importance and then trim to `neighborLimit`. Sorting
  // donations by amount DESC means the biggest money flows survive the cut.
  const [relAsSource, relAsTarget, donationsOut, donationsIn, votesOut] = await Promise.all([
    supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .eq("source_entity_id", id)
      .limit(200),
    supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .or(`target_entity_id.eq.${id},target_outcome_id.eq.${id}`)
      .limit(200),
    supabase
      .from("donations")
      .select("id, donor_id, recipient_id, amount, type, metadata, date, source_url")
      .eq("donor_id", id)
      .order("amount", { ascending: false })
      .order("id")
      .limit(200),
    supabase
      .from("donations")
      .select("id, donor_id, recipient_id, amount, type, metadata, date, source_url")
      .eq("recipient_id", id)
      .order("amount", { ascending: false })
      .order("id")
      .limit(200),
    supabase
      .from("votes")
      .select("member_entity_id, outcome_id, vote_position")
      .eq("member_entity_id", id)
      .limit(50),
  ]);

  // -------------------------------------------------------------------
  // Build a scored neighbor map. Each neighbor gets a relevance score
  // based on the total dollar amount flowing through them and the number
  // of non-money edges they share with the center.
  // -------------------------------------------------------------------
  type NeighborScore = { id: string; dollarTotal: number; relCount: number };
  const neighborScores = new Map<string, NeighborScore>();

  function ensureNeighbor(nid: string): NeighborScore {
    if (!neighborScores.has(nid)) {
      neighborScores.set(nid, { id: nid, dollarTotal: 0, relCount: 0 });
    }
    return neighborScores.get(nid)!;
  }

  // All raw edges (before filtering to top neighbors)
  const allEdges: EgoEdge[] = [];

  // Relationships where center is source
  for (const r of relAsSource.data ?? []) {
    const targetId = (r.target_entity_id ?? r.target_outcome_id) as string;
    if (targetId && targetId !== id) {
      ensureNeighbor(targetId).relCount += 1;
      allEdges.push({
        source: id,
        target: targetId,
        type: r.relationship_type,
        description: r.description,
      });
    }
  }

  // Relationships where center is target
  for (const r of relAsTarget.data ?? []) {
    if (r.source_entity_id && r.source_entity_id !== id) {
      ensureNeighbor(r.source_entity_id).relCount += 1;
      allEdges.push({
        source: r.source_entity_id,
        target: id,
        type: r.relationship_type,
        description: r.description,
      });
    }
  }

  for (const [side, result] of [["given", donationsOut], ["received", donationsIn]] as const) {
    const byNeighborAndType = new Map<string, EgoEdge>();
    for (const row of result.data ?? []) {
      const neighbor = side === "given" ? row.recipient_id : row.donor_id;
      if (!neighbor || neighbor === id) continue;
      const metadata = row.metadata as Record<string, unknown> | null;
      const internalTransfer = [true, "true"].includes(metadata?.self_transfer as string | boolean);
      const eligibility = internalTransfer ? { ...metadata, self_transfer: false } : metadata;
      if (isExcludedDonationRow(eligibility, "both")) continue;
      const moneyType = internalTransfer ? "internal_transfer" : classifyDonation(row.type, metadata);
      const key = `${neighbor}:${moneyType}`;
      const edge: EgoEdge = byNeighborAndType.get(key) ?? {
        source: row.donor_id,
        target: row.recipient_id,
        type: moneyType === "direct" ? "donation" : moneyType,
        moneyType,
        amount: 0,
        records: [],
      };
      const amount = Number(row.amount);
      edge.amount = (edge.amount ?? 0) + amount;
      edge.records?.push({ id: row.id, date: row.date, amount, sourceUrl: row.source_url });
      if (row.date && (!edge.firstDate || row.date < edge.firstDate)) edge.firstDate = row.date;
      if (row.date && (!edge.lastDate || row.date > edge.lastDate)) edge.lastDate = row.date;
      byNeighborAndType.set(key, edge);
      ensureNeighbor(neighbor).dollarTotal += amount;
    }
    allEdges.push(...byNeighborAndType.values());
  }

  // Votes — connect to outcomes
  for (const v of votesOut.data ?? []) {
    if (v.outcome_id) {
      ensureNeighbor(v.outcome_id).relCount += 1;
      allEdges.push({ source: id, target: v.outcome_id, type: "voted_on" });
    }
  }

  // -------------------------------------------------------------------
  // Rank neighbors and keep the top `neighborLimit`
  // Score = dollar total + 50,000 per relationship edge (so entities
  // with only non-money connections still rank above zero)
  // -------------------------------------------------------------------
  const totalEdgeCount = allEdges.length;
  const rankedNeighbors = Array.from(neighborScores.values())
    .sort((a, b) => {
      const scoreA = a.dollarTotal + a.relCount * 50_000;
      const scoreB = b.dollarTotal + b.relCount * 50_000;
      return scoreB - scoreA;
    })
    .slice(0, neighborLimit);

  const keptIds = new Set(rankedNeighbors.map((n) => n.id));

  // -------------------------------------------------------------------
  // Fetch entity details for the kept neighbors
  // -------------------------------------------------------------------
  const connectedIdArray = Array.from(keptIds);
  const nodes: EgoNode[] = [centerNode];

  if (connectedIdArray.length > 0) {
    const { data: connectedEntities } = await supabase
      .from("entities")
      .select("id, name, type, description")
      .in("id", connectedIdArray.slice(0, 100));

    const foundIds = new Set<string>();
    for (const e of connectedEntities ?? []) {
      nodes.push({
        id: e.id,
        label: e.name,
        kind: e.type,
        description: e.description,
      });
      foundIds.add(e.id);
    }

    // Check policy_outcomes for any IDs not found in entities
    const missingIds = connectedIdArray.filter((eid) => !foundIds.has(eid));
    if (missingIds.length > 0) {
      const { data: connectedOutcomes } = await supabase
        .from("policy_outcomes")
        .select("id, title, type, description")
        .in("id", missingIds.slice(0, 50));

      for (const o of connectedOutcomes ?? []) {
        nodes.push({
          id: o.id,
          label: o.title,
          kind: "outcome",
          subtype: o.type ?? undefined,
          description: o.description,
        });
      }
    }
  }

  // Only keep edges where both endpoints are in the node set
  const nodeIdSet = new Set(nodes.map((n) => n.id));
  const validEdges = allEdges.filter((e) => nodeIdSet.has(e.source) && nodeIdSet.has(e.target));

  return NextResponse.json(
    {
      center: centerNode, nodes, edges: validEdges, totalEdges: totalEdgeCount,
      moneyScope: {
        basis: "loaded_graph_sample",
        dateFilter: null,
        releaseId: null,
        maxRowsPerDirection: 200,
        ordering: "amount_desc",
        eligibility: "Both named parties checked after sampling",
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
