// src/lib/queries/coalition.ts
//
// Coalition aggregation. Public coverage of multi-PAC operations
// (AIPAC + UDP, Fairshake + DAJ + Protect Progress) treats the
// committees as one entity for top-line dollar figures. Database
// stores them as separate entity rows tied by `part_of_coalition_with`
// and `instrument_of` relationships.
//
// This module walks those edges to build a coalition member set, then
// sums tracked donations across the set so entity profile pages can
// render "Coalition view" totals matching the figures readers see in
// Sludge, JNS, OpenSecrets et al.
//
// Filters out abstract umbrella entities (type=industry or
// think_tank like "Israel lobby" or "Crypto industry") so the
// aggregation stays at the operational committee level.

import type { SupabaseClient } from "@supabase/supabase-js";

const COALITION_REL_TYPES = [
  "part_of_coalition_with",
  "instrument_of",
];

const ALLOWED_MEMBER_TYPES = new Set([
  "pac",
  "organization",
]);

const MAX_DEPTH = 2;

export type CoalitionMember = {
  id: string;
  name: string;
  type: string;
  is_self: boolean;
};

export type CoalitionStats = {
  members: CoalitionMember[];
  total_tracked_giving: number;
  total_tracked_receipts: number;
  total_tracked_ie: number;
  total_tracked_oppose: number;
  total_lobbying: number;
};

// ---------------------------------------------------------------------------
// Walk part_of_coalition_with and instrument_of edges (in both directions)
// breadth-first to depth MAX_DEPTH. Filter out abstract umbrellas.
// ---------------------------------------------------------------------------
export async function getCoalitionMembers(
  supabase: SupabaseClient,
  rootId: string,
): Promise<CoalitionMember[]> {
  const visited = new Set<string>([rootId]);
  let frontier = new Set<string>([rootId]);

  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    if (frontier.size === 0) break;
    const frontierIds = Array.from(frontier);

    // Walk both directions on the coalition relationship types
    const { data: outRels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, relationship_type")
      .in("source_entity_id", frontierIds)
      .in("relationship_type", COALITION_REL_TYPES);

    const { data: inRels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, relationship_type")
      .in("target_entity_id", frontierIds)
      .in("relationship_type", COALITION_REL_TYPES);

    const newIds = new Set<string>();
    for (const r of outRels || []) {
      if (r.target_entity_id && !visited.has(r.target_entity_id)) newIds.add(r.target_entity_id);
    }
    for (const r of inRels || []) {
      if (r.source_entity_id && !visited.has(r.source_entity_id)) newIds.add(r.source_entity_id);
    }

    // Look up types of new IDs and filter out abstract umbrellas
    if (newIds.size > 0) {
      const { data: ents } = await supabase
        .from("entities")
        .select("id, type")
        .in("id", Array.from(newIds));
      for (const e of ents || []) {
        if (ALLOWED_MEMBER_TYPES.has(e.type)) {
          visited.add(e.id);
        }
      }
    }
    frontier = new Set(
      Array.from(newIds).filter((id) => visited.has(id)),
    );
  }

  // Resolve names + types for the final member set
  const memberIds = Array.from(visited);
  if (memberIds.length === 0) return [];
  const { data: entities } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("id", memberIds);

  return (entities || []).map((e) => ({
    id: e.id,
    name: e.name,
    type: e.type,
    is_self: e.id === rootId,
  }));
}

// ---------------------------------------------------------------------------
// Sum tracked donations across the coalition member set.
// Returns the combined coalition totals plus the underlying member list.
// ---------------------------------------------------------------------------
export async function getCoalitionStats(
  supabase: SupabaseClient,
  rootId: string,
): Promise<CoalitionStats> {
  const members = await getCoalitionMembers(supabase, rootId);

  // If there's only one member (just the root), no aggregation needed.
  if (members.length <= 1) {
    return {
      members,
      total_tracked_giving: 0,
      total_tracked_receipts: 0,
      total_tracked_ie: 0,
      total_tracked_oppose: 0,
      total_lobbying: 0,
    };
  }

  const memberIds = members.map((m) => m.id);

  // Sum outflows (giving) — donor_id in member set.
  // Exclude IE-opposing from "giving" totals because spending
  // money to defeat a candidate is not "giving to" them.
  const { data: outflows } = await supabase
    .from("donations")
    .select("amount, type, metadata")
    .in("donor_id", memberIds);

  let total_tracked_giving = 0;
  let total_tracked_ie = 0;
  let total_tracked_oppose = 0;
  for (const d of outflows || []) {
    const amt = Number(d.amount) || 0;
    const meta = d.metadata as Record<string, string> | null;
    const isOppose = d.type === "independent_expenditure" && meta?.support_oppose === "O";
    if (isOppose) {
      total_tracked_oppose += amt;
      continue;
    }
    total_tracked_giving += amt;
    if (d.type === "independent_expenditure") total_tracked_ie += amt;
  }

  // Sum inflows (receipts) — recipient_id in member set, excluding
  // intra-coalition transfers (where donor is also a coalition member)
  // and IE-opposing (money spent against them, not received by them).
  const { data: inflows } = await supabase
    .from("donations")
    .select("amount, donor_id, type, metadata")
    .in("recipient_id", memberIds);

  const memberIdSet = new Set(memberIds);
  let total_tracked_receipts = 0;
  for (const d of inflows || []) {
    if (memberIdSet.has(d.donor_id)) continue;  // skip intra-coalition transfers
    const meta = d.metadata as Record<string, string> | null;
    if (d.type === "independent_expenditure" && meta?.support_oppose === "O") continue;
    total_tracked_receipts += Number(d.amount) || 0;
  }

  // Sum lobbying spend across coalition members
  const { data: lobbying } = await supabase
    .from("lobbying_filings")
    .select("amount")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .in("client_entity_id", memberIds);

  const total_lobbying = (lobbying || []).reduce(
    (s, f) => s + (Number(f.amount) || 0),
    0,
  );

  return {
    members,
    total_tracked_giving,
    total_tracked_receipts,
    total_tracked_ie,
    total_tracked_oppose,
    total_lobbying,
  };
}
