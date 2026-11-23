// src/lib/queries/coalition.ts
//
// Coalition aggregation. Public coverage of multi-PAC operations
// (AIPAC + UDP, Fairshake + DAJ + Protect Progress) treats the
// committees as one entity for top-line dollar figures. Database
// stores them as separate entity rows tied by `part_of_coalition_with`
// and `instrument_of` relationships.
//
// This module walks those edges to build a coalition member set, then
// asks get_coalition_stats() (migration 338) for the totals. Until
// 2026-11-23 the totals were summed here from two PostgREST reads with
// no set-aside flags, no pagination past the 1,000-row default, and
// transfers between members counted as giving and again as the ads the
// receiving member bought with them. Fairshake's panel read "Combined
// direct giving + IE support $233.9M" with its $86.25M of transfers to
// its own arms inside, and United Democracy Project's "combined receipts"
// were $10.1M against $153.4M for UDP alone. The function applies the
// side-aware counting rule, counts money once where it leaves or enters
// the coalition, and reads every row.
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

// Every figure is its own thing and none is added to another: direct
// giving to candidates and committees outside the coalition, independent
// expenditures supporting candidates, independent expenditures opposing
// candidates, receipts from outside the coalition, and lobbying spend.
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
// Totals across the coalition member set, from get_coalition_stats().
// ---------------------------------------------------------------------------
export async function getCoalitionStats(
  supabase: SupabaseClient,
  rootId: string,
): Promise<CoalitionStats> {
  const members = await getCoalitionMembers(supabase, rootId);

  const empty: CoalitionStats = {
    members,
    total_tracked_giving: 0,
    total_tracked_receipts: 0,
    total_tracked_ie: 0,
    total_tracked_oppose: 0,
    total_lobbying: 0,
  };
  // If there's only one member (just the root), no aggregation needed.
  if (members.length <= 1) return empty;

  const { data, error } = await supabase.rpc("get_coalition_stats", {
    member_ids: members.map((m) => m.id),
  });
  if (error || !data) {
    console.error("get_coalition_stats failed:", error?.message);
    // A panel of zeros would read as a finding. The caller hides the panel
    // when the figures are unavailable.
    return { ...empty, members: [] };
  }
  const row = (Array.isArray(data) ? data[0] : data) as {
    direct_giving: number | string;
    ie_support: number | string;
    ie_oppose: number | string;
    receipts: number | string;
    lobbying: number | string;
  } | undefined;
  if (!row) return { ...empty, members: [] };

  return {
    members,
    total_tracked_giving: Number(row.direct_giving) || 0,
    total_tracked_receipts: Number(row.receipts) || 0,
    total_tracked_ie: Number(row.ie_support) || 0,
    total_tracked_oppose: Number(row.ie_oppose) || 0,
    total_lobbying: Number(row.lobbying) || 0,
  };
}
