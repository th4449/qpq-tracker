// src/app/api/v1/ego/route.ts
// Returns the ego-graph (immediate neighborhood) for a given entity.
// Used by the Explore page to render the interactive graph traversal.
//
// Query params:
//   id: entity UUID (required)
//
// Returns:
//   center: the focal entity node
//   nodes: all connected entities (1-hop neighbors)
//   edges: all edges connecting center to neighbors

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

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
  description?: string | null;
};

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id parameter" }, { status: 400 });
  }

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

  // Fetch relationships where this entity is source or target
  const [relAsSource, relAsTarget, donationsOut, donationsIn, votesOut] = await Promise.all([
    supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .eq("source_entity_id", id)
      .limit(50),
    supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type, description")
      .or(`target_entity_id.eq.${id},target_outcome_id.eq.${id}`)
      .limit(50),
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .eq("donor_id", id)
      .limit(30),
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .eq("recipient_id", id)
      .limit(30),
    supabase
      .from("votes")
      .select("member_entity_id, outcome_id, vote_position")
      .eq("member_entity_id", id)
      .limit(20),
  ]);

  // Collect all connected entity IDs
  const connectedIds = new Set<string>();
  const edges: EgoEdge[] = [];

  // Relationships where center is source
  for (const r of relAsSource.data ?? []) {
    const targetId = (r.target_entity_id ?? r.target_outcome_id) as string;
    if (targetId && targetId !== id) {
      connectedIds.add(targetId);
      edges.push({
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
      connectedIds.add(r.source_entity_id);
      edges.push({
        source: r.source_entity_id,
        target: id,
        type: r.relationship_type,
        description: r.description,
      });
    }
  }

  // Donations outgoing — aggregate by recipient
  const donOutAgg = new Map<string, number>();
  for (const d of donationsOut.data ?? []) {
    if (d.recipient_id && d.recipient_id !== id) {
      connectedIds.add(d.recipient_id);
      donOutAgg.set(d.recipient_id, (donOutAgg.get(d.recipient_id) || 0) + Number(d.amount || 0));
    }
  }
  Array.from(donOutAgg.entries()).forEach(([recipientId, amount]) => {
    edges.push({ source: id, target: recipientId, type: "donation", amount });
  });

  // Donations incoming — aggregate by donor
  const donInAgg = new Map<string, number>();
  for (const d of donationsIn.data ?? []) {
    if (d.donor_id && d.donor_id !== id) {
      connectedIds.add(d.donor_id);
      donInAgg.set(d.donor_id, (donInAgg.get(d.donor_id) || 0) + Number(d.amount || 0));
    }
  }
  Array.from(donInAgg.entries()).forEach(([donorId, amount]) => {
    edges.push({ source: donorId, target: id, type: "donation", amount });
  });

  // Votes — connect to outcomes
  for (const v of votesOut.data ?? []) {
    if (v.outcome_id) {
      connectedIds.add(v.outcome_id);
      edges.push({ source: id, target: v.outcome_id, type: "voted_on" });
    }
  }

  // Fetch all connected entities
  const connectedIdArray = Array.from(connectedIds);
  const nodes: EgoNode[] = [centerNode];

  if (connectedIdArray.length > 0) {
    // Fetch from entities table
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
  const validEdges = edges.filter((e) => nodeIdSet.has(e.source) && nodeIdSet.has(e.target));

  return NextResponse.json(
    { center: centerNode, nodes, edges: validEdges },
    { headers: { "Cache-Control": "no-store" } }
  );
}
