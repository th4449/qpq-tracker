// src/lib/queries/deregulation.ts
//
// Cross-industry deregulation page. Shows rules that have been
// withdrawn, repealed, or amended — the "industry pays, rule dies"
// pattern — along with which industries, PACs, and lobbyists pushed
// for each rollback. This is a dedicated page, not a sector page,
// because deregulation cuts across all sectors.
//
// Follows the same query + typed-return pattern as industry.ts.

import type { SupabaseClient } from "@supabase/supabase-js";

// A rule that was rolled back (withdrawn, repealed, or amended)
export type RolledBackRule = {
  id: string;
  title: string;
  status: string;
  ruleAction: string;          // withdrawn | repealed | amended
  agency: string | null;
  effectiveDate: string | null;
  sector: string | null;       // primary sector tag if any
  advocateCount: number;       // entities that lobbied for / advocated for rollback
  topAdvocates: {
    id: string;
    name: string;
    type: string;
    side: "supporting" | "opposing";
  }[];
};

// An entity (PAC, org, person) that pushed for deregulatory outcomes
export type DeregulationAdvocate = {
  id: string;
  name: string;
  type: string;
  rulesInfluenced: number;     // how many rolled-back rules this entity touched
  lobbyingSpend: number;       // LDA lobbying dollars from this entity
  totalDonations: number;      // tracked donations (giving)
};

// Summary stats for the deregulation page hero tiles
export type DeregulationStats = {
  totalWithdrawn: number;
  totalRepealed: number;
  totalAmended: number;
  totalAdvocates: number;     // distinct entities that took a position
  totalLobbyingSpend: number; // sum of lobbying by advocates
};

export type DeregulationNetwork = {
  rules: RolledBackRule[];
  topAdvocates: DeregulationAdvocate[];
  stats: DeregulationStats;
  sectorBreakdown: { sector: string; count: number }[];
};

export async function getDeregulationNetwork(
  supabase: SupabaseClient,
): Promise<DeregulationNetwork> {
  // 1. Pull all rules with deregulatory rule_action
  const { data: ruleRows } = await supabase
    .from("policy_outcomes")
    .select("id, title, status, type, metadata")
    .or(
      "metadata->>rule_action.eq.withdrawn," +
      "metadata->>rule_action.eq.repealed," +
      "metadata->>rule_action.eq.amended"
    )
    .limit(500);

  const rules = ruleRows || [];
  const ruleIds = rules.map((r) => r.id);

  // Count by action type
  let totalWithdrawn = 0;
  let totalRepealed = 0;
  let totalAmended = 0;
  for (const r of rules) {
    const meta = r.metadata as Record<string, unknown> | null;
    const action = (meta?.rule_action as string) || "";
    if (action === "withdrawn") totalWithdrawn++;
    else if (action === "repealed") totalRepealed++;
    else if (action === "amended") totalAmended++;
  }

  // 2. Fetch all relationships pointing at these rules
  const relTypes = [
    "advocated_for", "lobbied_for", "commented_on",
    "advocated_against", "opposed", "shaped_policy",
  ];
  let rels: { source_entity_id: string; target_outcome_id: string; relationship_type: string }[] = [];
  if (ruleIds.length > 0) {
    // Chunk ruleIds in case there are many
    for (let i = 0; i < ruleIds.length; i += 100) {
      const chunk = ruleIds.slice(i, i + 100);
      const { data } = await supabase
        .from("relationships")
        .select("source_entity_id, target_outcome_id, relationship_type")
        .in("target_outcome_id", chunk)
        .in("relationship_type", relTypes);
      if (data) rels = rels.concat(data);
    }
  }

  // 3. Group advocates per rule, count per entity
  const ruleAdvocateMap = new Map<string, Map<string, "supporting" | "opposing">>();
  const entityRuleCount = new Map<string, number>();
  const allEntityIds = new Set<string>();

  for (const r of rels) {
    if (!r.target_outcome_id || !r.source_entity_id) continue;
    const side: "supporting" | "opposing" =
      r.relationship_type === "opposed" || r.relationship_type === "advocated_against"
        ? "opposing"
        : "supporting";

    if (!ruleAdvocateMap.has(r.target_outcome_id)) {
      ruleAdvocateMap.set(r.target_outcome_id, new Map());
    }
    ruleAdvocateMap.get(r.target_outcome_id)!.set(r.source_entity_id, side);
    allEntityIds.add(r.source_entity_id);

    // Count distinct rules each entity touched
    const key = r.source_entity_id;
    const counted = entityRuleCount.get(key) || 0;
    entityRuleCount.set(key, counted + 1);
  }

  // 4. Resolve entity names in bulk
  const entityMap = new Map<string, { name: string; type: string }>();
  const entityIds = Array.from(allEntityIds);
  for (let i = 0; i < entityIds.length; i += 100) {
    const chunk = entityIds.slice(i, i + 100);
    const { data: ents } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", chunk);
    for (const e of ents || []) {
      entityMap.set(e.id, { name: e.name, type: e.type });
    }
  }

  // 5. Fetch lobbying spend for all advocates
  const lobbyingByEntity = new Map<string, number>();
  if (entityIds.length > 0) {
    for (let i = 0; i < entityIds.length; i += 100) {
      const chunk = entityIds.slice(i, i + 100);
      const { data: lobbying } = await supabase
        .from("lobbying_filings")
        .select("client_entity_id, amount")
        .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
        .in("client_entity_id", chunk);
      for (const f of lobbying || []) {
        const amt = Number(f.amount) || 0;
        lobbyingByEntity.set(
          f.client_entity_id,
          (lobbyingByEntity.get(f.client_entity_id) || 0) + amt,
        );
      }
    }
  }

  // 6. Fetch tracked donations (as donor) for top advocates
  const donationsByEntity = new Map<string, number>();
  if (entityIds.length > 0) {
    for (let i = 0; i < entityIds.length; i += 100) {
      const chunk = entityIds.slice(i, i + 100);
      const { data: donations } = await supabase
        .from("donations")
        .select("donor_id, amount, type, metadata")
        .in("donor_id", chunk);
      for (const d of donations || []) {
        const meta = d.metadata as Record<string, string> | null;
        // Exclude oppose IEs per site-wide convention
        if (d.type === "independent_expenditure" && meta?.support_oppose === "O") continue;
        const amt = Number(d.amount) || 0;
        donationsByEntity.set(
          d.donor_id,
          (donationsByEntity.get(d.donor_id) || 0) + amt,
        );
      }
    }
  }

  // 7. Build the rules list with top advocates per rule
  const builtRules: RolledBackRule[] = rules.map((r) => {
    const meta = (r.metadata ?? {}) as Record<string, unknown>;
    const agencies = (meta.fr_agencies as string[] | undefined) ?? [];
    const sector = (meta.sector as string | undefined) ?? null;
    const advocateMap = ruleAdvocateMap.get(r.id);
    const advocateCount = advocateMap ? advocateMap.size : 0;

    const topAdvocates: RolledBackRule["topAdvocates"] = [];
    if (advocateMap) {
      const supporting: RolledBackRule["topAdvocates"] = [];
      const opposing: RolledBackRule["topAdvocates"] = [];
      advocateMap.forEach((side, eid) => {
        const ent = entityMap.get(eid);
        if (!ent) return;
        const item = { id: eid, name: ent.name, type: ent.type, side };
        (side === "supporting" ? supporting : opposing).push(item);
      });
      // Two from each side for balance
      topAdvocates.push(...supporting.slice(0, 2));
      topAdvocates.push(...opposing.slice(0, 2));
    }

    return {
      id: r.id,
      title: r.title,
      status: r.status,
      ruleAction: (meta.rule_action as string) || "",
      agency: agencies[0] ?? null,
      effectiveDate: (meta.effective_on as string | undefined) ?? null,
      sector,
      advocateCount,
      topAdvocates,
    };
  });

  // Sort by advocate count descending (most-fought-over rules first)
  builtRules.sort((a, b) => b.advocateCount - a.advocateCount);

  // 8. Build the top advocates list
  const topAdvocates: DeregulationAdvocate[] = Array.from(entityRuleCount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id, rulesInfluenced]) => {
      const ent = entityMap.get(id);
      if (!ent) return null;
      return {
        id,
        name: ent.name,
        type: ent.type,
        rulesInfluenced,
        lobbyingSpend: lobbyingByEntity.get(id) || 0,
        totalDonations: donationsByEntity.get(id) || 0,
      };
    })
    .filter((x): x is DeregulationAdvocate => x !== null);

  // 9. Sector breakdown — count rules by sector tag
  const sectorCounts = new Map<string, number>();
  for (const r of builtRules) {
    const s = r.sector || "untagged";
    sectorCounts.set(s, (sectorCounts.get(s) || 0) + 1);
  }
  const sectorBreakdown = Array.from(sectorCounts.entries())
    .map(([sector, count]) => ({ sector, count }))
    .sort((a, b) => b.count - a.count);

  // 10. Compute total lobbying across all advocates
  let totalLobbyingSpend = 0;
  for (const amt of Array.from(lobbyingByEntity.values())) {
    totalLobbyingSpend += amt;
  }

  return {
    rules: builtRules,
    topAdvocates,
    stats: {
      totalWithdrawn,
      totalRepealed,
      totalAmended,
      totalAdvocates: allEntityIds.size,
      totalLobbyingSpend,
    },
    sectorBreakdown,
  };
}
