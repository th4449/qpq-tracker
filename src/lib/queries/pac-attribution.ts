// src/lib/queries/pac-attribution.ts
//
// Server-side query module for the PAC chain attribution data.
// Returns the end-to-end money flow paths from original donors through
// intermediary PACs to terminal candidates, as stored in the
// pac_attribution table (migration 088).
//
// Two levels of data:
//   1. Summary — aggregated totals per origin-terminal pair per cycle,
//      used for the overview cards in the entity profile.
//   2. Detail — individual attributed paths with hop-by-hop entity
//      names, used when the user expands a chain to see the full route.
//
// The entity profile calls getPacAttributionSummary() for the overview
// and getPacAttributionPaths() for expanded detail.

import { createServiceClient } from "@/lib/supabase/server";

// ------------------------------------------------------------------
// Types
// ------------------------------------------------------------------

export type PacAttributionEntity = {
  id: string;
  name: string;
  type: string;
};

// What the paths in a summary row end in (migration 337). "direct" and
// "support" are money that reached or backed the terminal; "oppose" is money
// spent AGAINST the terminal and must never be summed as funding;
// "electioneering" is an ad that named the terminal.
export type PacAttributionKind = "direct" | "support" | "oppose" | "electioneering";

export function pathKind(p: { supportOppose: "S" | "O" | null; terminalTransactionType: string | null }): PacAttributionKind {
  if (p.supportOppose === "O") return "oppose";
  if (p.supportOppose === "S") return "support";
  if (p.terminalTransactionType === "electioneering_communication") return "electioneering";
  return "direct";
}

// One row from the summary view (aggregated per origin-terminal-cycle-kind).
export type PacAttributionSummaryRow = {
  origin: PacAttributionEntity;
  terminal: PacAttributionEntity;
  cycle: number;
  kind: PacAttributionKind;
  totalAttributed: number;
  pathCount: number;
  minHops: number;
  maxHops: number;
  anyCrossCycle: boolean;
  bestConfidence: "high" | "medium" | "low";
};

// One hop in an attributed path (enriched with entity name).
export type PathHop = {
  entityId: string;
  entityName: string;
  entityType: string;
};

// One individual path from the pac_attribution table.
export type PacAttributionPath = {
  id: string;
  originEntityId: string;
  terminalEntityId: string;
  // Modeled estimate from proportional apportionment — NOT a reported
  // transaction. Render with a "modeled estimate" label.
  attributedAmount: number;
  // The SMALLEST SINGLE LEG along the path (min of the reported
  // transaction amounts hop by hop). It is not an end-to-end floor: the
  // ingest does not record how much of each leg came from the previous
  // one, so no amount is provably documented origin to terminal. Render as
  // "smallest single documented leg" (audit finding 18). NULL on rows
  // created before migration 090.
  floorAmount: number | null;
  // True when every hop was apportioned using only inflows dated on or
  // before the outflow. False when date ordering could not be enforced.
  // NULL on rows created before migration 090.
  dateOrdered: boolean | null;
  path: PathHop[];
  hopCount: number;
  cycle: number;
  crossCycle: boolean;
  confidence: "high" | "medium" | "low";
  terminalTransactionType: string | null;
  supportOppose: "S" | "O" | null;
};

// ------------------------------------------------------------------
// Entity resolution
// ------------------------------------------------------------------

// Resolve entity ids to {id, name, type}. An id that no longer exists in
// entities is looked up in entity_redirects (an entity merge leaves one row
// per retired id) and resolved to the surviving entity; an id that resolves
// nowhere is rendered as a merged/retired entity, never as "Unknown Entity"
// (audit finding 18). The returned map is keyed by the ORIGINAL id.
async function resolveEntities(
  supabase: ReturnType<typeof createServiceClient>,
  ids: string[],
): Promise<Map<string, PacAttributionEntity>> {
  const map = new Map<string, PacAttributionEntity>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return map;

  const { data: entityRows } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("id", unique);
  for (const e of entityRows ?? []) {
    map.set(e.id, { id: e.id, name: e.name, type: e.type });
  }

  const missing = unique.filter((id) => !map.has(id));
  if (missing.length === 0) return map;

  const { data: redirects } = await supabase
    .from("entity_redirects")
    .select("old_id, new_id, old_name")
    .in("old_id", missing);
  const redirectRows = redirects ?? [];
  const newIds = Array.from(new Set(redirectRows.map((r) => r.new_id).filter(Boolean)));
  const { data: targets } = newIds.length
    ? await supabase.from("entities").select("id, name, type").in("id", newIds)
    : { data: [] as { id: string; name: string; type: string }[] };
  const targetMap = new Map<string, { id: string; name: string; type: string }>();
  for (const t of targets ?? []) targetMap.set(t.id, t);

  for (const r of redirectRows) {
    const t = targetMap.get(r.new_id);
    if (t) {
      // Link to the surviving entity; keep the retired name visible.
      map.set(r.old_id, { id: t.id, name: t.name, type: t.type });
    } else {
      map.set(r.old_id, {
        id: r.old_id,
        name: r.old_name ? `${r.old_name} (merged entity)` : "Merged entity",
        type: "organization",
      });
    }
  }
  for (const id of missing) {
    if (!map.has(id)) map.set(id, { id, name: "Merged or retired entity", type: "organization" });
  }
  return map;
}

// ------------------------------------------------------------------
// Summary query — used by the entity profile overview
// ------------------------------------------------------------------

export async function getPacAttributionSummary(
  entityId: string,
  cycle?: number,
): Promise<PacAttributionSummaryRow[]> {
  const supabase = createServiceClient();

  // Query the summary view for rows where this entity is either the
  // origin (donor) or the terminal (recipient/candidate).
  let query = supabase
    .from("pac_attribution_summary")
    .select(
      "origin_entity_id, terminal_entity_id, cycle, kind, total_attributed, path_count, min_hops, max_hops, any_cross_cycle, best_confidence",
    )
    .or(
      `origin_entity_id.eq.${entityId},terminal_entity_id.eq.${entityId}`,
    )
    .order("total_attributed", { ascending: false })
    .limit(50);

  if (cycle) {
    query = query.eq("cycle", cycle);
  }

  const { data: rawRows } = await query;
  const rows = rawRows ?? [];
  if (rows.length === 0) return [];

  // Collect all entity IDs we need names for.
  const entityIds = new Set<string>();
  for (const r of rows) {
    entityIds.add(r.origin_entity_id);
    entityIds.add(r.terminal_entity_id);
  }

  const entityMap = await resolveEntities(supabase, Array.from(entityIds));

  const fallback = (id: string): PacAttributionEntity => ({
    id,
    name: "Merged or retired entity",
    type: "organization",
  });

  return rows.map((r) => ({
    origin: entityMap.get(r.origin_entity_id) ?? fallback(r.origin_entity_id),
    terminal: entityMap.get(r.terminal_entity_id) ?? fallback(r.terminal_entity_id),
    cycle: r.cycle,
    // A row written before migration 337 carries no kind; it is read as
    // direct, the view's own default.
    kind: (["direct", "support", "oppose", "electioneering"].includes(r.kind) ? r.kind : "direct") as PacAttributionKind,
    totalAttributed: Number(r.total_attributed),
    pathCount: r.path_count,
    minHops: r.min_hops,
    maxHops: r.max_hops,
    anyCrossCycle: r.any_cross_cycle,
    bestConfidence: r.best_confidence as "high" | "medium" | "low",
  }));
}

// pac_attribution.path is jsonb and SHOULD be a JSON array of entity
// ids. The original ingest run double-encoded it as a jsonb string
// (fixed in migration 110 + the ingest script), which made `for..of`
// iterate characters — flooding Postgres with uuid "[" errors and
// rendering per-character "Unknown" hops. Normalize defensively so a
// re-run of an unfixed script can never break the page again.
function normalizePathIds(raw: unknown): string[] {
  let value: unknown = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return []; }
  }
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string" && x.length > 0);
}

// ------------------------------------------------------------------
// Detail query — individual paths for an origin-terminal pair
// ------------------------------------------------------------------

export async function getPacAttributionPaths(
  originEntityId: string,
  terminalEntityId: string,
  cycle?: number,
): Promise<PacAttributionPath[]> {
  const supabase = createServiceClient();

  let query = supabase
    .from("pac_attribution")
    .select(
      "id, origin_entity_id, terminal_entity_id, attributed_amount, floor_amount, date_ordered, path, hop_count, cycle, cross_cycle, confidence, terminal_transaction_type, support_oppose",
    )
    .eq("origin_entity_id", originEntityId)
    .eq("terminal_entity_id", terminalEntityId)
    .order("attributed_amount", { ascending: false })
    .limit(20);

  if (cycle) {
    query = query.eq("cycle", cycle);
  }

  const { data: rawPaths } = await query;
  const paths = rawPaths ?? [];
  if (paths.length === 0) return [];

  // Collect every entity ID that appears in any path array so we can
  // resolve names in one batch query.
  const entityIds = new Set<string>();
  for (const p of paths) {
    for (const eid of normalizePathIds(p.path)) entityIds.add(eid);
  }

  const entityMap = await resolveEntities(supabase, Array.from(entityIds));

  return paths.map((p) => {
    const pathArr = normalizePathIds(p.path);
    const enrichedPath: PathHop[] = pathArr.map((eid) => {
      const entity = entityMap.get(eid);
      return {
        // Link to the surviving entity when the hop id was merged away.
        entityId: entity?.id ?? eid,
        entityName: entity?.name ?? "Merged or retired entity",
        entityType: entity?.type ?? "organization",
      };
    });

    return {
      id: p.id,
      originEntityId: p.origin_entity_id,
      terminalEntityId: p.terminal_entity_id,
      attributedAmount: Number(p.attributed_amount),
      // Defensive: both columns are NULL on rows written before
      // migration 090 added them.
      floorAmount: p.floor_amount != null ? Number(p.floor_amount) : null,
      dateOrdered: typeof p.date_ordered === "boolean" ? p.date_ordered : null,
      path: enrichedPath,
      hopCount: p.hop_count,
      cycle: p.cycle,
      crossCycle: p.cross_cycle,
      confidence: p.confidence as "high" | "medium" | "low",
      terminalTransactionType: p.terminal_transaction_type,
      supportOppose: p.support_oppose as "S" | "O" | null,
    };
  });
}
