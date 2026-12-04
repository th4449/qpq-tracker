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
import { isExcludedDonationRow } from "@/lib/queries/donations";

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
    // Flag guards as on the entity profile (migrations 134, 144, 150):
    // memo annotations are not gifts; a bare-name-matched giver must not
    // draw an edge out of a legislator; a bare-name-matched recipient must
    // not draw an edge into a private donor.
    // Rows set aside as repeats or self-transfers (quarantined,
    // self_transfer) are left out here as well, and isExcludedDonationRow
    // below applies the whole counting rule, superseded filings included.
    // Until 2026-12-04 this route skipped those flags, so a row set aside as
    // a copy of another still added to the edge it sat on.
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, type, metadata")
      .eq("donor_id", id)
      .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
      .or("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true")
      .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
      .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
      .order("amount", { ascending: false })
      .limit(200),
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, type, metadata")
      .eq("recipient_id", id)
      .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
      .or("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true")
      .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
      .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
      .order("amount", { ascending: false })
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

  // Donations outgoing — aggregate by recipient
  const donOutAgg = new Map<string, number>();
  for (const d of donationsOut.data ?? []) {
    if (isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "given")) continue;
    if (d.recipient_id && d.recipient_id !== id) {
      const amt = Number(d.amount || 0);
      donOutAgg.set(d.recipient_id, (donOutAgg.get(d.recipient_id) || 0) + amt);
      ensureNeighbor(d.recipient_id).dollarTotal += amt;
    }
  }
  Array.from(donOutAgg.entries()).forEach(([recipientId, amount]) => {
    allEdges.push({ source: id, target: recipientId, type: "donation", amount });
  });

  // Donations incoming — aggregate by donor.
  // Exclude IE-opposing: that money was spent AGAINST this entity,
  // not received by them. Including it inflates the ego graph.
  const donInAgg = new Map<string, number>();
  for (const d of donationsIn.data ?? []) {
    if (isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "received")) continue;
    if (d.donor_id && d.donor_id !== id) {
      const meta = (d as Record<string, unknown>).metadata as Record<string, string> | null;
      if ((d as Record<string, unknown>).type === "independent_expenditure" && meta?.support_oppose === "O") continue;
      const amt = Number(d.amount || 0);
      donInAgg.set(d.donor_id, (donInAgg.get(d.donor_id) || 0) + amt);
      ensureNeighbor(d.donor_id).dollarTotal += amt;
    }
  }
  Array.from(donInAgg.entries()).forEach(([donorId, amount]) => {
    allEdges.push({ source: donorId, target: id, type: "donation", amount });
  });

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
    { center: centerNode, nodes, edges: validEdges, totalEdges: totalEdgeCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}
