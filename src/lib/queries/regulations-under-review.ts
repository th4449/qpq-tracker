// src/lib/queries/regulations-under-review.ts
//
// Server-side query for the homepage Regulations Under Review section
// (Phase 5 P5-T1). Pulls active proposed regulations and their top
// commenters split into supporting/opposing sides. Also surfaces
// recently-rolled-back rules (rule_action = repealed or withdrawn).
//
// We deliberately rank by total relationship count so the most
// fought-over rules surface first, which is the right signal for the
// "money in, policy out" narrative.

import { createPublicClient } from "@/lib/supabase/server";

export type CommenterPosition = {
  entityId: string;
  entityName: string;
  side: "supporting" | "opposing";
};

export type RegulationCard = {
  id: string;
  title: string;
  status: string;
  agency: string | null;
  ruleAction: string | null; // proposed | finalized | withdrawn | repealed | amended
  commenterCount: number;
  topCommenters: CommenterPosition[];
};

export type RegulationsUnderReview = {
  proposed: RegulationCard[]; // rules currently open for comment
  rolledBack: RegulationCard[]; // rules withdrawn or repealed this cycle
};

export async function getRegulationsUnderReview(): Promise<RegulationsUnderReview> {
  const supabase = createPublicClient();

  // 1) Pull proposed and pending rules, with relationship counts.
  const { data: proposedRows } = await supabase
    .from("policy_outcomes")
    .select("id, title, status, type, metadata")
    .in("status", ["proposed", "pending"])
    .in("type", ["regulation"])
    .limit(150);

  // 2) Pull rolled-back rules (withdrawn / repealed via metadata.rule_action).
  const { data: rolledBackRows } = await supabase
    .from("policy_outcomes")
    .select("id, title, status, type, metadata")
    .or("metadata->>rule_action.eq.withdrawn,metadata->>rule_action.eq.repealed")
    .limit(150);

  const allIds = [
    ...(proposedRows ?? []).map((r) => r.id),
    ...(rolledBackRows ?? []).map((r) => r.id),
  ];

  // 3) Fetch all relationships pointing at these outcomes in one trip.
  const { data: rels } = allIds.length > 0
    ? await supabase
        .from("relationships")
        .select("target_outcome_id, source_entity_id, relationship_type")
        .in("target_outcome_id", allIds)
        .in("relationship_type", ["advocated_for", "opposed", "lobbied_for", "advocated_against", "commented_on"])
    : { data: [] };

  // 4) Group relationships per outcome and tally support/oppose.
  type GroupedRel = {
    advocates: Map<string, "supporting" | "opposing">;
  };
  const grouped = new Map<string, GroupedRel>();
  for (const r of rels ?? []) {
    const side: "supporting" | "opposing" =
      r.relationship_type === "opposed" || r.relationship_type === "advocated_against"
        ? "opposing"
        : "supporting";
    if (!grouped.has(r.target_outcome_id)) {
      grouped.set(r.target_outcome_id, { advocates: new Map() });
    }
    grouped.get(r.target_outcome_id)!.advocates.set(r.source_entity_id, side);
  }

  // 5) Look up entity names for the top commenters across all outcomes.
  const allCommenterIds = new Set<string>();
  grouped.forEach((g) => g.advocates.forEach((_v, k) => allCommenterIds.add(k)));
  const { data: commenterRows } = allCommenterIds.size > 0
    ? await supabase.from("entities").select("id, name").in("id", Array.from(allCommenterIds))
    : { data: [] };
  const commenterNames = new Map<string, string>();
  for (const e of commenterRows ?? []) commenterNames.set(e.id, e.name);

  // 6) Build the cards. Sort each list by commenter count (proxy for
  //    how fought-over a rule is). Limit to 6 / 3.
  function makeCard(row: { id: string; title: string; status: string; metadata: Record<string, unknown> | null }): RegulationCard {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const agencies = (meta.fr_agencies as string[] | undefined) ?? [];
    const agency = agencies[0] ?? null;
    const g = grouped.get(row.id);
    const commenterCount = g ? g.advocates.size : 0;

    const topCommenters: CommenterPosition[] = [];
    if (g) {
      // Take up to 4 commenters, alternating sides where possible.
      const supporting: CommenterPosition[] = [];
      const opposing: CommenterPosition[] = [];
      g.advocates.forEach((side, eid) => {
        const name = commenterNames.get(eid);
        if (!name) return;
        const item: CommenterPosition = { entityId: eid, entityName: name, side };
        (side === "supporting" ? supporting : opposing).push(item);
      });
      // Two from each side first, then fill remaining.
      topCommenters.push(...supporting.slice(0, 2));
      topCommenters.push(...opposing.slice(0, 2));
    }

    return {
      id: row.id,
      title: row.title,
      status: row.status,
      agency,
      ruleAction: (meta.rule_action as string | null) ?? null,
      commenterCount,
      topCommenters,
    };
  }

  const proposed = (proposedRows ?? [])
    .map((r) => makeCard(r as never))
    .sort((a, b) => b.commenterCount - a.commenterCount)
    .slice(0, 6);

  const rolledBack = (rolledBackRows ?? [])
    .map((r) => makeCard(r as never))
    .sort((a, b) => b.commenterCount - a.commenterCount)
    .slice(0, 3);

  return { proposed, rolledBack };
}
