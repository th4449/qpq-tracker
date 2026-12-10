// src/lib/queries/industry.ts
//
// Industry-level aggregation. The user can click an industry (Crypto,
// Israel lobby, Defense, Pharmaceutical, etc) and see the full donor →
// PAC → candidate → outcome chain for that sector.
//
// All money aggregation happens in the get_industry_network(p_sector) SQL
// function (migration 293). The previous version of this module read
// donation rows through supabase-js and summed them in JS; PostgREST caps
// every such read at 1,000 rows, none of the standard exclusions (conduit
// memos, self transfers, unverified name matches) were applied, and
// Fairshake -> Defend American Jobs transfers were counted as both sector
// giving and sector receipts. Until migration 293 is applied the RPC does
// not exist; in that case this module returns the entity cohort with
// `totals_available: false` and the page renders an honest "unavailable"
// state rather than a wrong number.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

export type IndustryMember = {
  id: string;
  name: string;
  type: string;
  description: string | null;
  // Metric depends on the cohort: direct giving to candidates for PACs,
  // direct contributions into sector PACs for donors, direct receipts for
  // recipients. Always countable (standard exclusions applied), never IEs.
  tracked_dollars: number;
  // IE support spent by (PACs) or for (recipients) the entity, kept apart.
  ie_support?: number;
  ie_oppose?: number;
  // Direct contributions from a sector PAC to other committees (not candidates).
  to_committees?: number;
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
  // False until migration 293 (get_industry_network) is applied: the cohort
  // lists are present but every dollar figure is 0 and must not be shown.
  totals_available: boolean;
  unavailable_reason: string | null;
  // The PAC cohort tagged with this sector (candidate, party and leadership
  // committees excluded by rule), top 10 by direct giving + IE support.
  pacs: IndustryMember[];
  // Full count of the PAC cohort (the list above is a slice).
  pac_count: number;
  // Donors (not tagged with the sector) that gave directly to those PACs.
  top_donors: IndustryMember[];
  // Candidates the PACs gave to directly or supported with IEs.
  top_recipients: IndustryMember[];
  // Policy outcomes the sector's members took documented positions on.
  top_outcomes: IndustryOutcome[];
  // Summary stats — all countable, each kind kept separate.
  total_pac_giving: number;            // direct contributions to candidate recipients
  total_pac_to_committees: number;     // direct contributions to other PACs / orgs
  total_intra_sector: number;          // subset of the above going to sector-tagged recipients
  total_pac_receipts: number;          // direct contributions INTO sector PACs from outside the sector
  total_lobbying: number;              // LDA client spend of sector members (whole filings; own report or firms', migration 394c)
  total_independent_expenditures: number; // IE support spent by sector PACs
  total_oppose_spending: number;       // IE oppose spent by sector PACs
  member_count: number;
};

type RpcNetwork = {
  slug: string;
  member_count: number;
  pac_count: number;
  pacs: IndustryMember[];
  top_donors: IndustryMember[];
  top_recipients: IndustryMember[];
  top_outcomes: IndustryOutcome[];
  total_pac_giving: number | string;
  total_pac_to_committees: number | string;
  total_intra_sector: number | string;
  total_independent_expenditures: number | string;
  total_oppose_spending: number | string;
  total_pac_receipts: number | string;
  total_lobbying: number | string;
};

const num = (v: unknown) => Number(v) || 0;

function emptyNetwork(slug: string, reason: string): IndustryNetwork {
  return {
    slug,
    totals_available: false,
    unavailable_reason: reason,
    pacs: [],
    pac_count: 0,
    top_donors: [],
    top_recipients: [],
    top_outcomes: [],
    total_pac_giving: 0,
    total_pac_to_committees: 0,
    total_intra_sector: 0,
    total_pac_receipts: 0,
    total_lobbying: 0,
    total_independent_expenditures: 0,
    total_oppose_spending: 0,
    member_count: 0,
  };
}

export async function getIndustryNetwork(
  supabase: SupabaseClient,
  sectorSlug: string,
): Promise<IndustryNetwork> {
  const { data, error } = await supabase.rpc("get_industry_network", {
    p_sector: sectorSlug,
  });

  // Throw on an RPC error: a fallback page with every total withheld was
  // cached by ISR for an hour after a blip. A thrown error keeps the last
  // good page.
  if (error) throw new Error(`get_industry_network failed: ${error.message}`);

  if (!data) {
    // Fall back to an exact count of the sector's tagged entities
    // (a head request, so no row cap) and nothing else: the PAC cohort
    // needs the campaign-committee rule in SQL (a JS filter on a capped
    // read listed DCCC-style party committees as "sector PACs"), and every
    // dollar figure needs the SQL aggregate.
    const { count: memberCount } = await supabase
      .from("entities")
      .select("id", { count: "exact", head: true })
      .contains("sectors", [sectorSlug]);
    const net = emptyNetwork(sectorSlug, "the sector aggregate returned no data");
    net.member_count = memberCount ?? 0;
    return net;
  }

  const rpc = data as RpcNetwork;
  const fixMember = (m: IndustryMember): IndustryMember => ({
    ...m,
    tracked_dollars: num(m.tracked_dollars),
    ie_support: m.ie_support === undefined ? undefined : num(m.ie_support),
    ie_oppose: m.ie_oppose === undefined ? undefined : num(m.ie_oppose),
    to_committees: m.to_committees === undefined ? undefined : num(m.to_committees),
  });

  return {
    slug: sectorSlug,
    totals_available: true,
    unavailable_reason: null,
    pacs: (rpc.pacs || []).map(fixMember),
    pac_count: num(rpc.pac_count),
    top_donors: (rpc.top_donors || []).map(fixMember),
    top_recipients: (rpc.top_recipients || []).map(fixMember),
    top_outcomes: (rpc.top_outcomes || []).map((o) => ({ ...o, position_count: num(o.position_count) })),
    total_pac_giving: num(rpc.total_pac_giving),
    total_pac_to_committees: num(rpc.total_pac_to_committees),
    total_intra_sector: num(rpc.total_intra_sector),
    total_pac_receipts: num(rpc.total_pac_receipts),
    total_lobbying: num(rpc.total_lobbying),
    total_independent_expenditures: num(rpc.total_independent_expenditures),
    total_oppose_spending: num(rpc.total_oppose_spending),
    member_count: num(rpc.member_count),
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
  type: string;         // donated_to, ie (support), ie_oppose, influenced
};

export type IndustryGraphData = {
  nodes: GraphNode[];
  edges: GraphEdge[];
};

// Standard exclusions, applied in JS to the small edge set read below.
function countable(meta: Record<string, unknown> | null): boolean {
  if (!meta) return true;
  const flag = (k: string) => String(meta[k] ?? "") === "true";
  return !flag("is_conduit_memo") && !flag("self_transfer") && !flag("unverified_name_match")
    && !flag("unverified_recipient_match") && !flag("quarantined") && meta.superseded_filing == null;
}

/**
 * Build graph-shaped data from an IndustryNetwork.
 * Queries actual donation edges between the entities in the network. The
 * node set is at most ~40 ids, so the edge read stays far below the
 * PostgREST row cap.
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
    nodes.push({ id: p.id, label: p.name, kind: p.type, cohort: "pac", dollars: p.tracked_dollars + (p.ie_support ?? 0) });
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
    nodes.push({ id: r.id, label: r.name, kind: r.type, cohort: "recipient", dollars: r.tracked_dollars + (r.ie_support ?? 0) });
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
    // Donations where both donor and recipient are in our node set. Paged
    // with fetchAll so a busy PAC -> candidate pair cannot push the edge
    // set past the 1,000-row PostgREST cap; on a failed read the graph
    // draws no money edges rather than a partial set.
    type EdgeRow = { id: string; donor_id: string; recipient_id: string; amount: number; type: string | null; metadata: Record<string, unknown> | null };
    let donations: EdgeRow[] = [];
    try {
      donations = (await fetchAll<EdgeRow>(
        supabase
          .from("donations")
          .select("id, donor_id, recipient_id, amount, type, metadata")
          .in("donor_id", ids)
          .in("recipient_id", ids),
      )).data;
    } catch (err) {
      console.error("industry graph edge read failed:", err);
      donations = [];
    }

    // Aggregate donations by donor→recipient pair and kind. Oppose IEs are
    // kept as their own edge type so the graph never draws money spent
    // against a candidate as money given to them.
    const edgeMap = new Map<string, { amount: number; type: string }>();
    for (const d of donations) {
      if (!nodeIds.has(d.donor_id) || !nodeIds.has(d.recipient_id)) continue;
      const meta = d.metadata as Record<string, unknown> | null;
      if (!countable(meta)) continue;
      const kind =
        d.type === "independent_expenditure"
          ? (meta?.support_oppose === "O" ? "ie_oppose" : "ie")
          : d.type === "electioneering_communication"
            ? "ie"
            : "donated_to";
      const key = `${d.donor_id}→${d.recipient_id}→${kind}`;
      const prev = edgeMap.get(key);
      if (prev) {
        prev.amount += Number(d.amount) || 0;
      } else {
        edgeMap.set(key, { amount: Number(d.amount) || 0, type: kind });
      }
    }

    for (const [key, val] of Array.from(edgeMap.entries())) {
      const [source, target] = key.split("→");
      edges.push({ source, target, amount: val.amount, type: val.type });
    }

    // Relationships linking entities to outcomes (documented positions only;
    // rows carrying metadata.inference_basis are inferred and skipped).
    const outcomeIds = network.top_outcomes.map((o) => o.id);
    if (outcomeIds.length > 0) {
      const { data: rels } = await supabase
        .from("relationships")
        .select("source_entity_id, target_outcome_id, metadata")
        .in("source_entity_id", ids)
        .in("target_outcome_id", outcomeIds)
        .in("relationship_type", [
          "lobbied_for", "advocated_for", "commented_on", "shaped_policy",
          "priority_bill_for",
        ])
        .limit(1000);
      const relSet = new Set<string>();
      for (const r of rels || []) {
        if (!r.source_entity_id || !r.target_outcome_id) continue;
        if ((r.metadata as Record<string, unknown> | null)?.inference_basis) continue;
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
// (1) Donors gave $X directly to sector PACs.
// (2) Those PACs gave $Y directly to candidates and spent $Z supporting them.
// (3) The outcomes with the most documented positions from sector members.
// Every figure names what it measures; no figure sums kinds together.
// top_outcomes is capped at 10 by the RPC, so act 3 names outcomes and
// gives no count. ieCycleLabel names the cycles the IE figures cover.
export function composeIndustryNarrative(
  network: IndustryNetwork,
  ieCycleLabel: string | null = null,
): {
  act1: string;
  act2: string;
  act3: string;
} {
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, notation: "compact" }).format(n);

  const pacNames = network.pacs.slice(0, 3).map((p) => p.name).join(", ");
  const topRecipientNames = network.top_recipients.slice(0, 3).map((r) => r.name).join(", ");
  const topOutcomeTitles = network.top_outcomes.slice(0, 3).map((o) => o.title.slice(0, 60)).join("; ");

  if (!network.totals_available) {
    return {
      act1: `${network.member_count.toLocaleString("en-US")} entities are tagged with this sector. The sector PAC cohort and its dollar totals are unavailable.`,
      act2: `Sector PAC giving and independent expenditures are not shown rather than shown from a capped read.`,
      act3: `Documented policy-outcome positions are listed once the sector aggregate is available.`,
    };
  }

  const act2Parts: string[] = [];
  if (network.total_pac_giving > 0) act2Parts.push(`gave ${fmt(network.total_pac_giving)} directly to candidates`);
  if (network.total_independent_expenditures > 0) act2Parts.push(`spent ${fmt(network.total_independent_expenditures)} in independent expenditures supporting candidates`);
  if (network.total_oppose_spending > 0) act2Parts.push(`spent ${fmt(network.total_oppose_spending)} against candidates`);
  const hasIe = network.total_independent_expenditures > 0 || network.total_oppose_spending > 0;
  const ieNote = hasIe && ieCycleLabel ? ` The independent-expenditure figures cover the ${ieCycleLabel}.` : "";
  if (network.total_pac_to_committees > 0) act2Parts.push(`transferred ${fmt(network.total_pac_to_committees)} to other committees${network.total_intra_sector > 0 ? ` (${fmt(network.total_intra_sector)} of it to other PACs in this sector)` : ""}`);

  return {
    act1: network.total_pac_receipts > 0
      ? `Donors outside the sector gave ${fmt(network.total_pac_receipts)} in tracked direct contributions to the ${network.pac_count} sector PACs tracked here${pacNames ? `, led by ${pacNames}` : ""}.`
      : `${network.pac_count} sector PACs tracked here${pacNames ? ` (led by ${pacNames})` : ""}. No tracked direct contributions into them from outside the sector.`,
    act2: act2Parts.length > 0
      ? `Those PACs ${act2Parts.join("; ")}${topRecipientNames ? `. The top tracked candidates by direct giving plus IE support were ${topRecipientNames}` : ""}.${ieNote}`
      : `No tracked outflows from the sector PACs.`,
    act3: network.top_outcomes.length > 0
      ? `The policy outcomes with the most documented positions from sector PACs and clients include ${topOutcomeTitles}.`
      : `Policy-outcome positions are still being mapped for this sector.`,
  };
}
