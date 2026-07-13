// src/lib/queries/policy-events.ts
//
// Typed queries for the finance -> policy mapping feature. These read the
// policy_events, policy_positions, and financial_sector_taxonomy tables added
// in migration 104. The tables ship empty (ingestion is Stage 2), so every
// query below returns real, correctly-shaped results that happen to be empty
// until data lands. No spending is fabricated: aggregated_spending is 0 until
// the Stage 2 tagging pass populates donations.financial_sector_tags.

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PolicyEvent,
  PolicyEventDetail,
  PolicyPositionWithEntity,
  PolicyEventType,
  PolicyRegulator,
  FinancialSectorTaxonomy,
} from "@/types/database";

// Filters accepted by the /policy landing route.
export type PolicyEventFilters = {
  eventType?: PolicyEventType;
  regulator?: PolicyRegulator;
  taxonomySlug?: string;
  dateFrom?: string; // ISO date (inclusive)
  dateTo?: string; // ISO date (inclusive)
  limit?: number;
  offset?: number;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

// List policy events, most recent first, with optional filters. Powers the
// /policy landing route and the public list API.
export async function listPolicyEvents(
  supabase: SupabaseClient,
  filters: PolicyEventFilters = {},
): Promise<{ events: PolicyEvent[]; total: number }> {
  const limit = Math.min(filters.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
  const offset = Math.max(filters.offset ?? 0, 0);

  let query = supabase
    .from("policy_events")
    .select("*", { count: "exact" })
    .order("event_date", { ascending: false, nullsFirst: false })
    .range(offset, offset + limit - 1);

  if (filters.eventType) query = query.eq("event_type", filters.eventType);
  if (filters.regulator) query = query.eq("regulator", filters.regulator);
  if (filters.taxonomySlug) {
    query = query.contains("taxonomy_slugs", [filters.taxonomySlug]);
  }
  if (filters.dateFrom) query = query.gte("event_date", filters.dateFrom);
  if (filters.dateTo) query = query.lte("event_date", filters.dateTo);

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to list policy events: ${error.message}`);

  return { events: (data ?? []) as PolicyEvent[], total: count ?? 0 };
}

// Fetch one policy event by its URL slug, with the positions entities have
// taken on it and an aggregated spending figure for the surrounding window.
export async function getPolicyEventBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<PolicyEventDetail | null> {
  const { data: event, error } = await supabase
    .from("policy_events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw new Error(`Failed to load policy event: ${error.message}`);
  if (!event) return null;

  const positions = await getPositionsForEvent(supabase, (event as PolicyEvent).id);
  const aggregated_spending = await getAggregatedSpendingForEvent(
    supabase,
    event as PolicyEvent,
  );

  return {
    ...(event as PolicyEvent),
    positions,
    aggregated_spending,
  };
}

// The positions taken on one event, each joined to its entity for display.
export async function getPositionsForEvent(
  supabase: SupabaseClient,
  policyEventId: string,
): Promise<PolicyPositionWithEntity[]> {
  const { data, error } = await supabase
    .from("policy_positions")
    .select(
      "*, entity:entities!policy_positions_entity_id_fkey(id, name, type, sectors)",
    )
    .eq("policy_event_id", policyEventId)
    .order("evidence_date", { ascending: false, nullsFirst: false });

  if (error) throw new Error(`Failed to load positions: ${error.message}`);
  return (data ?? []) as unknown as PolicyPositionWithEntity[];
}

// Reverse lookup: every event an entity has taken a position on.
export async function getEventsForEntity(
  supabase: SupabaseClient,
  entityId: string,
): Promise<Array<{ position: PolicyPositionWithEntity; event: PolicyEvent }>> {
  const { data, error } = await supabase
    .from("policy_positions")
    .select("*, event:policy_events!policy_positions_policy_event_id_fkey(*)")
    .eq("entity_id", entityId)
    .order("evidence_date", { ascending: false, nullsFirst: false });

  if (error) throw new Error(`Failed to load entity positions: ${error.message}`);

  return (data ?? []).map((row) => {
    const { event, ...position } = row as Record<string, unknown> & {
      event: PolicyEvent;
    };
    return {
      position: position as unknown as PolicyPositionWithEntity,
      event: event as PolicyEvent,
    };
  });
}

// Aggregate the tracked political spending traceable to the sectors this event
// bears on, within the event's comment/decision window. Until Stage 2 tags the
// donation rows this returns 0 rather than a fabricated figure.
export async function getAggregatedSpendingForEvent(
  supabase: SupabaseClient,
  event: PolicyEvent,
): Promise<number> {
  if (!event.taxonomy_slugs || event.taxonomy_slugs.length === 0) return 0;

  // Window: the year leading up to the event (Stage 2 will make this
  // configurable per event_type). Only applied when we know the date.
  let query = supabase
    .from("donations")
    .select("amount")
    .overlaps("financial_sector_tags", event.taxonomy_slugs);

  if (event.event_date) {
    const windowStart = shiftDate(event.event_date, -365);
    query = query.gte("date", windowStart).lte("date", event.event_date);
  }

  const { data, error } = await query.limit(10000);
  if (error) throw new Error(`Failed to aggregate spending: ${error.message}`);

  return (data ?? []).reduce(
    (sum, row) => sum + Number((row as { amount: number }).amount ?? 0),
    0,
  );
}

// The controlled vocabulary, for filter menus.
export async function listTaxonomy(
  supabase: SupabaseClient,
): Promise<FinancialSectorTaxonomy[]> {
  const { data, error } = await supabase
    .from("financial_sector_taxonomy")
    .select("*")
    .order("category")
    .order("label");

  if (error) throw new Error(`Failed to list taxonomy: ${error.message}`);
  return (data ?? []) as FinancialSectorTaxonomy[];
}

// Shift an ISO date (YYYY-MM-DD) by a number of days, returning an ISO date.
// Kept pure and dependency-free so it is unit-testable in isolation.
export function shiftDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
