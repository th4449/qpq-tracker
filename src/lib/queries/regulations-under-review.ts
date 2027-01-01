// src/lib/queries/regulations-under-review.ts
//
// Server-side query for the homepage Regulations Under Review section
// (Phase 5 P5-T1). Pulls active proposed regulations and their top
// commenters, by side. Also surfaces recently-rolled-back rules
// (rule_action = repealed or withdrawn).
//
// Rules are ranked by how many entities have a position on record, across
// every candidate rule. The old read took 150 proposed rules with no order
// (of about 6,700) and ranked only those, so the rules with the most
// positions were usually not among them. The positions read now starts
// from the rules and pulls only those that have a position edge, through
// the relationships foreign key, so it covers all of them in one request.
//
// lobbied_for and commented_on are direction-neutral: an LDA filing says a
// client lobbied ON the rule, and a comment can argue either way. They
// show as "Lobbied on" and "Commented", never as support (the bill page
// and policy-events.ts read them the same way). Edges the ingest inferred
// from donations are not positions and are left out.
//
// A database error throws. The home page is ISR, and an error that
// rendered as an empty section was cached for an hour.

import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isInferredStanceEdge } from "@/lib/queries/policy-events";

export type CommenterSide = "supporting" | "opposing" | "lobbied" | "commented";

export type CommenterPosition = {
  entityId: string;
  entityName: string;
  side: CommenterSide;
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

const POSITION_TYPES = ["advocated_for", "opposed", "lobbied_for", "advocated_against", "commented_on"];

const PROPOSED_SHOWN = 6;
const ROLLED_BACK_SHOWN = 3;

type OutcomeRow = {
  id: string;
  title: string;
  status: string;
  metadata: Record<string, unknown> | null;
};

type OutcomeWithEdges = OutcomeRow & {
  relationships: { source_entity_id: string; relationship_type: string; metadata: unknown }[] | null;
};

// Where a relationship type puts an entity. Directional types win over
// neutral ones when one entity has both on the same rule.
function sideOf(relType: string): CommenterSide {
  if (relType === "opposed" || relType === "advocated_against") return "opposing";
  if (relType === "advocated_for") return "supporting";
  if (relType === "commented_on") return "commented";
  return "lobbied";
}

const SIDE_RANK: Record<CommenterSide, number> = { opposing: 3, supporting: 3, commented: 2, lobbied: 1 };

// The service client, not the anon one: the rules read probes every one of
// the ~6,700 proposed rules for an edge, and on a cold cache that ran past
// the anon role's 3 s statement timeout (seen 2026-12-08). The service
// role allows 45 s. Everything read here is public.
type Client = ReturnType<typeof createServiceClient>;

// Rules matching `scope` that carry at least one position edge, each with
// its edges. `relationships!inner` keeps only rules with a matching edge.
async function rulesWithPositions(
  supabase: Client,
  scope: "proposed" | "rolledBack",
): Promise<OutcomeWithEdges[]> {
  let query = supabase
    .from("policy_outcomes")
    .select("id, title, status, metadata, relationships!inner(source_entity_id, relationship_type, metadata)")
    .in("relationships.relationship_type", POSITION_TYPES);
  query =
    scope === "proposed"
      ? query.in("status", ["proposed", "pending"]).eq("type", "regulation")
      : query.or("metadata->>rule_action.eq.withdrawn,metadata->>rule_action.eq.repealed");
  const { data } = await fetchAll<OutcomeWithEdges>(query, { idColumn: "id" });
  return data;
}

// The most recent rules in `scope`, to fill the list when fewer rules than
// it shows have a position on record.
async function recentRules(
  supabase: Client,
  scope: "proposed" | "rolledBack",
  limit: number,
): Promise<OutcomeRow[]> {
  if (limit <= 0) return [];
  let query = supabase.from("policy_outcomes").select("id, title, status, metadata");
  query =
    scope === "proposed"
      ? query.in("status", ["proposed", "pending"]).eq("type", "regulation")
      : query.or("metadata->>rule_action.eq.withdrawn,metadata->>rule_action.eq.repealed");
  const { data, error } = await query
    .order("date", { ascending: false, nullsFirst: false })
    .order("id", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`policy_outcomes read failed: ${error.message}`);
  return (data ?? []) as OutcomeRow[];
}

export async function getRegulationsUnderReview(): Promise<RegulationsUnderReview> {
  const supabase = createServiceClient();

  // 1) Every candidate rule that has a position, with its edges.
  const [proposedWithEdges, rolledBackWithEdges] = await Promise.all([
    rulesWithPositions(supabase, "proposed"),
    rulesWithPositions(supabase, "rolledBack"),
  ]);

  // 2) One side per entity per rule. Inferred edges are dropped.
  const grouped = new Map<string, Map<string, CommenterSide>>();
  for (const row of [...proposedWithEdges, ...rolledBackWithEdges]) {
    const sides = grouped.get(row.id) ?? new Map<string, CommenterSide>();
    for (const r of row.relationships ?? []) {
      if (isInferredStanceEdge(r.metadata)) continue;
      const side = sideOf(r.relationship_type);
      const prev = sides.get(r.source_entity_id);
      if (!prev || SIDE_RANK[side] > SIDE_RANK[prev]) sides.set(r.source_entity_id, side);
    }
    grouped.set(row.id, sides);
  }

  const count = (id: string) => grouped.get(id)?.size ?? 0;
  const rank = (rows: OutcomeRow[], shown: number) =>
    rows
      .filter((r) => count(r.id) > 0)
      .sort((a, b) => count(b.id) - count(a.id) || a.title.localeCompare(b.title))
      .slice(0, shown);

  const proposedRanked = rank(proposedWithEdges, PROPOSED_SHOWN);
  const rolledBackRanked = rank(rolledBackWithEdges, ROLLED_BACK_SHOWN);

  // 3) Fill out each list with the most recent rules that have no position.
  const [proposedFill, rolledBackFill] = await Promise.all([
    // Asking for the full count covers any overlap with the ranked rules.
    recentRules(supabase, "proposed", proposedRanked.length < PROPOSED_SHOWN ? PROPOSED_SHOWN : 0),
    recentRules(supabase, "rolledBack", rolledBackRanked.length < ROLLED_BACK_SHOWN ? ROLLED_BACK_SHOWN : 0),
  ]);
  const fill = (ranked: OutcomeRow[], extra: OutcomeRow[], shown: number) => {
    const seen = new Set(ranked.map((r) => r.id));
    return [...ranked, ...extra.filter((r) => !seen.has(r.id))].slice(0, shown);
  };
  const proposedRows = fill(proposedRanked, proposedFill, PROPOSED_SHOWN);
  const rolledBackRows = fill(rolledBackRanked, rolledBackFill, ROLLED_BACK_SHOWN);

  // 4) Names for the entities shown, in batches that fit the URL limit.
  const shownIds = new Set<string>();
  for (const r of [...proposedRows, ...rolledBackRows]) {
    grouped.get(r.id)?.forEach((_side, eid) => shownIds.add(eid));
  }
  const ids = Array.from(shownIds);
  const commenterNames = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from("entities").select("id, name").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`entities name lookup failed: ${error.message}`);
    for (const e of data ?? []) commenterNames.set(e.id, e.name);
  }

  function makeCard(row: OutcomeRow): RegulationCard {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const agencies = (meta.fr_agencies as string[] | undefined) ?? [];
    const sides = grouped.get(row.id);

    // Up to two from each directional side, then fill to four with
    // entities that lobbied or commented.
    const bySide: Record<CommenterSide, CommenterPosition[]> = {
      supporting: [], opposing: [], lobbied: [], commented: [],
    };
    sides?.forEach((side, eid) => {
      const name = commenterNames.get(eid);
      if (name) bySide[side].push({ entityId: eid, entityName: name, side });
    });
    const top = [...bySide.supporting.slice(0, 2), ...bySide.opposing.slice(0, 2)];
    for (const c of [...bySide.commented, ...bySide.lobbied]) {
      if (top.length >= 4) break;
      top.push(c);
    }

    return {
      id: row.id,
      title: row.title,
      status: row.status,
      agency: agencies[0] ?? null,
      ruleAction: (meta.rule_action as string | null) ?? null,
      commenterCount: sides?.size ?? 0,
      topCommenters: top,
    };
  }

  return {
    proposed: proposedRows.map(makeCard),
    rolledBack: rolledBackRows.map(makeCard),
  };
}
