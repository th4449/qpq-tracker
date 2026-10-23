// src/lib/queries/industry.ts
//
// Industry-level aggregation. The user can click an industry (Crypto,
// Israel lobby, Defense, Pharmaceutical, etc) and see the full donor →
// PAC → candidate → outcome chain for that sector. Same logic the
// entity Money Trail uses at the entity scale, applied at the sector
// scale.

import type { SupabaseClient } from "@supabase/supabase-js";

export type IndustryMember = {
  id: string;
  name: string;
  type: string;
  description: string | null;
  tracked_dollars: number;  // outflows for donors/PACs, inflows for recipients
};

export type IndustryOutcome = {
  id: string;
  title: string;
  type: string;
  status: string;
  rule_action: string | null;
  position_count: number;  // PACs/clients who lobbied for or commented on
};

export type IndustryNetwork = {
  slug: string;
  // The PAC cohort tagged with this sector
  pacs: IndustryMember[];
  // Donors that gave to those PACs
  top_donors: IndustryMember[];
  // Recipients of money from those PACs (candidates + other entities)
  top_recipients: IndustryMember[];
  // Policy outcomes that the sector's PACs/clients lobbied on or commented on
  top_outcomes: IndustryOutcome[];
  // Summary stats
  total_pac_giving: number;
  total_pac_receipts: number;
  total_lobbying: number;
  total_independent_expenditures: number;
  total_oppose_spending: number;
  member_count: number;
};

const TOP_N = 10;

export async function getIndustryNetwork(
  supabase: SupabaseClient,
  sectorSlug: string,
): Promise<IndustryNetwork> {
  // 1. Sector-tagged entities. Use the sectors array contains filter.
  const { data: sectorEntities } = await supabase
    .from("entities")
    .select("id, name, type, description, sectors")
    .contains("sectors", [sectorSlug])
    .limit(2000);

  const allMembers = sectorEntities || [];
  const pacIds = allMembers.filter((e) => e.type === "pac").map((e) => e.id);
  const allMemberIds = allMembers.map((e) => e.id);

  // 2. PAC outflows. Donations where donor_id is a sector PAC.
  // Exclude IE-opposing from "giving" totals and recipient inflows
  // because that money was spent AGAINST candidates, not given to them.
  let pacGivingTotal = 0;
  let pacIeTotal = 0;
  let pacOpposeTotal = 0;
  const pacOutflowByPac = new Map<string, number>();
  const recipientInflow = new Map<string, number>();
  if (pacIds.length > 0) {
    const { data: outflows } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, type, metadata")
      .in("donor_id", pacIds);
    for (const d of outflows || []) {
      const amt = Number(d.amount) || 0;
      const meta = d.metadata as Record<string, string> | null;
      const isOppose = d.type === "independent_expenditure" && meta?.support_oppose === "O";
      if (isOppose) {
        pacOpposeTotal += amt;
        continue; // Do not count oppose IEs in giving totals or recipient inflows
      }
      pacGivingTotal += amt;
      if (d.type === "independent_expenditure") pacIeTotal += amt;
      pacOutflowByPac.set(d.donor_id, (pacOutflowByPac.get(d.donor_id) || 0) + amt);
      recipientInflow.set(d.recipient_id, (recipientInflow.get(d.recipient_id) || 0) + amt);
    }
  }

  // 3. PAC inflows. Donations where recipient_id is a sector PAC.
  let pacReceiptsTotal = 0;
  const donorOutflow = new Map<string, number>();
  if (pacIds.length > 0) {
    const { data: inflows } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .in("recipient_id", pacIds);
    for (const d of inflows || []) {
      const amt = Number(d.amount) || 0;
      pacReceiptsTotal += amt;
      donorOutflow.set(d.donor_id, (donorOutflow.get(d.donor_id) || 0) + amt);
    }
  }

  // 4. Lobbying spend across sector members
  let lobbyingTotal = 0;
  if (allMemberIds.length > 0) {
    const { data: lobbying } = await supabase
      .from("lobbying_filings")
      .select("amount")
      .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
      .in("client_entity_id", allMemberIds);
    for (const f of lobbying || []) {
      lobbyingTotal += Number(f.amount) || 0;
    }
  }

  // 5. Policy outcomes the sector's PACs/clients touched
  // Find via relationships of type lobbied_for, shaped_policy, advocated_for, etc
  const outcomeMap = new Map<string, { count: number; outcome: IndustryOutcome | null }>();
  if (allMemberIds.length > 0) {
    const { data: rels } = await supabase
      .from("relationships")
      .select("target_outcome_id, relationship_type")
      .in("source_entity_id", allMemberIds)
      .in("relationship_type", [
        "lobbied_for", "advocated_for", "commented_on", "shaped_policy",
        "issued_rule", "proposed_rule", "priority_bill_for",
      ])
      .not("target_outcome_id", "is", null);
    for (const r of rels || []) {
      if (!r.target_outcome_id) continue;
      const prev = outcomeMap.get(r.target_outcome_id) || { count: 0, outcome: null };
      prev.count++;
      outcomeMap.set(r.target_outcome_id, prev);
    }
    // Resolve outcome details for the top N
    const topOutcomeIds = Array.from(outcomeMap.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, TOP_N)
      .map(([id]) => id);
    if (topOutcomeIds.length > 0) {
      const { data: outcomes } = await supabase
        .from("policy_outcomes")
        .select("id, title, type, status, metadata")
        .in("id", topOutcomeIds);
      for (const o of outcomes || []) {
        const entry = outcomeMap.get(o.id);
        if (!entry) continue;
        entry.outcome = {
          id: o.id,
          title: o.title,
          type: o.type,
          status: o.status,
          rule_action: (o.metadata as { rule_action?: string } | null)?.rule_action || null,
          position_count: entry.count,
        };
      }
    }
  }

  // 6. Resolve donor and recipient entity names. Use Array.from on
  //    the Map keys because the project's TS target rejects direct
  //    MapIterator iteration without downlevelIteration.
  const externalIds = new Set<string>();
  Array.from(donorOutflow.keys()).forEach((id) => {
    if (!allMembers.find((e) => e.id === id)) externalIds.add(id);
  });
  Array.from(recipientInflow.keys()).forEach((id) => {
    if (!allMembers.find((e) => e.id === id)) externalIds.add(id);
  });
  const externalEntityMap = new Map<string, { name: string; type: string; description: string | null }>();
  if (externalIds.size > 0) {
    const ids = Array.from(externalIds);
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data: ents } = await supabase
        .from("entities")
        .select("id, name, type, description")
        .in("id", chunk);
      for (const e of ents || []) {
        externalEntityMap.set(e.id, { name: e.name, type: e.type, description: e.description });
      }
    }
  }
  const resolve = (id: string) => {
    const member = allMembers.find((e) => e.id === id);
    if (member) return { name: member.name, type: member.type, description: member.description };
    return externalEntityMap.get(id) || null;
  };

  // 7. Assemble cohorts
  const pacs: IndustryMember[] = pacIds
    .map((id) => {
      const ent = allMembers.find((e) => e.id === id);
      if (!ent) return null;
      return {
        id: ent.id,
        name: ent.name,
        type: ent.type,
        description: ent.description,
        tracked_dollars: pacOutflowByPac.get(id) || 0,
      };
    })
    .filter((x): x is IndustryMember => x !== null)
    .sort((a, b) => b.tracked_dollars - a.tracked_dollars)
    .slice(0, TOP_N);

  const top_donors: IndustryMember[] = Array.from(donorOutflow.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_N)
    .map(([id, total]) => {
      const r = resolve(id);
      if (!r) return null;
      return { id, name: r.name, type: r.type, description: r.description, tracked_dollars: total };
    })
    .filter((x): x is IndustryMember => x !== null);

  const top_recipients: IndustryMember[] = Array.from(recipientInflow.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_N)
    .map(([id, total]) => {
      const r = resolve(id);
      if (!r) return null;
      return { id, name: r.name, type: r.type, description: r.description, tracked_dollars: total };
    })
    .filter((x): x is IndustryMember => x !== null);

  const top_outcomes: IndustryOutcome[] = Array.from(outcomeMap.values())
    .map((v) => v.outcome)
    .filter((x): x is IndustryOutcome => x !== null)
    .sort((a, b) => b.position_count - a.position_count)
    .slice(0, TOP_N);

  return {
    slug: sectorSlug,
    pacs,
    top_donors,
    top_recipients,
    top_outcomes,
    total_pac_giving: pacGivingTotal,
    total_pac_receipts: pacReceiptsTotal,
    total_lobbying: lobbyingTotal,
    total_independent_expenditures: pacIeTotal,
    total_oppose_spending: pacOpposeTotal,
    member_count: allMembers.length,
  };
}

// ---------------------------------------------------------------------------
// Graph data for the force-directed network graph on industry pages.
// Returns nodes + edges suitable for D3 force simulation.
// ---------------------------------------------------------------------------

export type GraphNode = {
  id: string;
  label: string;
  kind: string;        // person, pac, organization, outcome, etc.
  cohort: string;       // "pac" | "donor" | "recipient" | "outcome"
  dollars: number;      // tracked_dollars or position_count for outcomes
};

export type GraphEdge = {
  source: string;
  target: string;
  amount: number;
  type: string;         // donated_to, funded, influenced
};

export type IndustryGraphData = {
  nodes: GraphNode[];
  edges: GraphEdge[];
};

/**
 * Build graph-shaped data from an IndustryNetwork.
 * Queries actual donation edges between the entities in the network.
 */
export async function getIndustryGraphData(
  supabase: SupabaseClient,
  network: IndustryNetwork,
): Promise<IndustryGraphData> {
  const nodes: GraphNode[] = [];
  const nodeIds = new Set<string>();

  // Add PAC nodes
  for (const p of network.pacs) {
    if (nodeIds.has(p.id)) continue;
    nodeIds.add(p.id);
    nodes.push({ id: p.id, label: p.name, kind: p.type, cohort: "pac", dollars: p.tracked_dollars });
  }

  // Add donor nodes
  for (const d of network.top_donors) {
    if (nodeIds.has(d.id)) continue;
    nodeIds.add(d.id);
    nodes.push({ id: d.id, label: d.name, kind: d.type, cohort: "donor", dollars: d.tracked_dollars });
  }

  // Add recipient nodes
  for (const r of network.top_recipients) {
    if (nodeIds.has(r.id)) continue;
    nodeIds.add(r.id);
    nodes.push({ id: r.id, label: r.name, kind: r.type, cohort: "recipient", dollars: r.tracked_dollars });
  }

  // Add outcome nodes
  for (const o of network.top_outcomes) {
    if (nodeIds.has(o.id)) continue;
    nodeIds.add(o.id);
    nodes.push({ id: o.id, label: o.title.slice(0, 60), kind: "outcome", cohort: "outcome", dollars: o.position_count });
  }

  // Query actual donation edges between the entities in our node set
  const ids = Array.from(nodeIds);
  const edges: GraphEdge[] = [];

  if (ids.length > 1) {
    // Donations where both donor and recipient are in our node set
    const { data: donations } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, type")
      .in("donor_id", ids)
      .in("recipient_id", ids);

    // Aggregate donations by donor→recipient pair
    const edgeMap = new Map<string, { amount: number; type: string }>();
    for (const d of donations || []) {
      if (!nodeIds.has(d.donor_id) || !nodeIds.has(d.recipient_id)) continue;
      const key = `${d.donor_id}→${d.recipient_id}`;
      const prev = edgeMap.get(key);
      if (prev) {
        prev.amount += Number(d.amount) || 0;
      } else {
        edgeMap.set(key, {
          amount: Number(d.amount) || 0,
          type: d.type === "independent_expenditure" ? "ie" : "donated_to",
        });
      }
    }

    for (const [key, val] of Array.from(edgeMap.entries())) {
      const [source, target] = key.split("→");
      edges.push({ source, target, amount: val.amount, type: val.type });
    }

    // Relationships linking entities to outcomes
    const outcomeIds = network.top_outcomes.map((o) => o.id);
    if (outcomeIds.length > 0) {
      const { data: rels } = await supabase
        .from("relationships")
        .select("source_entity_id, target_outcome_id")
        .in("source_entity_id", ids)
        .in("target_outcome_id", outcomeIds)
        .in("relationship_type", [
          "lobbied_for", "advocated_for", "commented_on", "shaped_policy",
          "priority_bill_for",
        ]);
      const relSet = new Set<string>();
      for (const r of rels || []) {
        if (!r.source_entity_id || !r.target_outcome_id) continue;
        const key = `${r.source_entity_id}→${r.target_outcome_id}`;
        if (relSet.has(key)) continue;
        relSet.add(key);
        edges.push({ source: r.source_entity_id, target: r.target_outcome_id, amount: 0, type: "influenced" });
      }
    }
  }

  return { nodes, edges };
}

// Compose a money-trail-style narrative for the industry. Three acts:
// (1) Donors gave $X to sector PACs.
// (2) Those PACs spent $Y on Z candidates and IE.
// (3) Those candidates/recipients shaped N policy outcomes.
export function composeIndustryNarrative(network: IndustryNetwork): {
  act1: string;
  act2: string;
  act3: string;
} {
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, notation: "compact" }).format(n);

  const pacNames = network.pacs.slice(0, 3).map((p) => p.name).join(", ");
  const topRecipientNames = network.top_recipients.slice(0, 3).map((r) => r.name).join(", ");
  const topOutcomeTitles = network.top_outcomes.slice(0, 3).map((o) => o.title.slice(0, 60)).join("; ");

  return {
    act1: network.total_pac_receipts > 0
      ? `Donors put ${fmt(network.total_pac_receipts)} into ${network.pacs.length} sector PACs tracked here${pacNames ? `, led by ${pacNames}` : ""}.`
      : `${network.pacs.length} sector PACs tracked here${pacNames ? ` (led by ${pacNames})` : ""}. PAC receipt ingest pending.`,
    act2: network.total_pac_giving > 0
      ? `Those PACs spent ${fmt(network.total_pac_giving)} supporting candidates and on independent expenditures${topRecipientNames ? `, with the top tracked recipients being ${topRecipientNames}` : ""}.`
      : `Sector PAC outflows pending ingest.`,
    act3: network.top_outcomes.length > 0
      ? `Sector PACs and clients took documented positions on ${network.top_outcomes.length} policy outcomes${topOutcomeTitles ? `, including ${topOutcomeTitles}` : ""}.`
      : `Policy-outcome positions are still being mapped for this sector.`,
  };
}
