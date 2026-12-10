// src/lib/queries/policy-events.ts
//
// Typed queries for the finance -> policy mapping feature. These read the
// policy_events / policy_positions / financial_sector_taxonomy tables and
// INTEGRATE them with the tracker's existing data:
//   * a policy_event links to an existing policy_outcomes row (outcome_id), so
//     the stance edges and issuing-agency edges already in `relationships`
//     surface on the event.
//   * lobbying comes from lobbying_filings joined by LDA issue code.
//   * spending comes from the get_policy_event_spending RPC (donations filtered
//     by the donor's existing sector tags).
// No dollar figure is fabricated: spending falls back to 0 when nothing matches.
//
// A database error throws instead. /policy/[slug] is ISR (revalidate 3600),
// and a failed read that rendered as $0 or "no positions" was cached as a
// real zero for an hour. A thrown error renders uncached, and ISR keeps
// serving the last good page.

import { fit21PolicySlug, readVerifiedPassage } from "@/lib/policy/verified-positions";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PolicyEvent,
  PolicyEventDetail,
  PolicyPositionWithEntity,
  PolicyEventType,
  PolicyRegulator,
  PolicyPosition,
  EntityType,
  FinancialSectorTaxonomy,
  DerivedPosition,
  IssuingAgency,
  LinkedOutcome,
  LobbyingClient,
  EntityPolicyPosition,
} from "@/types/database";
import { parseSpending } from "@/lib/policy/schemas";
import { fetchAll } from "@/lib/supabase/fetch-all";

// How the /policy list may be ordered.
export type PolicyEventSort = "date_desc" | "date_asc" | "regulator";

// Filters accepted by the /policy landing route.
export type PolicyEventFilters = {
  eventType?: PolicyEventType;
  regulator?: PolicyRegulator;
  taxonomySlug?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: PolicyEventSort;
  limit?: number;
  offset?: number;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

// The relationship_type values that represent a stance on a rule/bill, and how
// each maps to a support/oppose/neutral reading. The signal lives in the
// relationship_type itself, not in metadata.
//
// lobbied_for is NEUTRAL: an LDA filing records that a client lobbied ON an
// issue or bill, not which way. The 2026-10-22 audit found it rendered as
// "Supported" here and as "Lobbied for <bill>" on profiles (finding 16).
const STANCE_TYPES: Record<string, PolicyPosition> = {
  advocated_for: "support",
  supported_candidate_due_to_position_on: "support",
  priority_bill_for: "support",
  shaped_policy: "support",
  lobbied_for: "neutral", // direction unknown: "Lobbied on"
  opposed: "oppose",
  advocated_against: "oppose",
  opposed_candidate_due_to_position_on: "oppose",
  commented_on: "neutral",
};

const ISSUING_TYPES = new Set(["issued_rule", "proposed_rule"]);

// Pure, unit-testable: map a relationship_type to a stance.
export function stanceFromRelationshipType(relType: string): PolicyPosition {
  return STANCE_TYPES[relType] ?? "unknown";
}

// Human label for a stance edge. Direction-neutral types get a neutral verb
// so a lobbying filing never reads as support.
export function stanceEdgeLabel(relType: string): string {
  switch (relType) {
    case "lobbied_for":
      return "Lobbied on";
    case "commented_on":
      return "Commented on";
    case "advocated_for":
      return "Advocated for";
    case "advocated_against":
      return "Advocated against";
    case "opposed":
      return "Opposed";
    case "shaped_policy":
      return "Shaped";
    case "priority_bill_for":
      return "Priority bill";
    default:
      return relType.replace(/_/g, " ");
  }
}

// An "editorial inference" edge is one the ingest derived rather than cited:
// 2,069 advocated_for rows carry inference_basis "Inferred from PAC donations
// to candidates who voted on or advocated for this outcome" (audit finding
// 7). Treating such an edge as a stance and then scoring the recipient's
// vote against it is circular: the donation produced the "position", so the
// position cannot corroborate the donation. Every stance derivation in this
// package drops these edges; where a page shows them at all it says "gave to
// legislators who voted on this".
export function isInferredStanceEdge(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") return false;
  const m = metadata as Record<string, unknown>;
  if (typeof m.inference_basis === "string" && m.inference_basis.trim() !== "") return true;
  return m.editorial_inference === true || m.editorial_inference === "true";
}

// List policy events, most recent first, with optional filters.
export async function listPolicyEvents(
  supabase: SupabaseClient,
  filters: PolicyEventFilters = {},
): Promise<{ events: PolicyEvent[]; total: number }> {
  const limit = Math.min(filters.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
  const offset = Math.max(filters.offset ?? 0, 0);

  let query = supabase
    .from("policy_events")
    .select("*", { count: "exact" })
    .range(offset, offset + limit - 1);

  // Ordering. Every branch has a stable secondary key so pages don't shuffle.
  if (filters.sort === "date_asc") {
    query = query.order("event_date", { ascending: true, nullsFirst: false });
  } else if (filters.sort === "regulator") {
    query = query
      .order("regulator", { ascending: true })
      .order("event_date", { ascending: false, nullsFirst: false });
  } else {
    query = query.order("event_date", { ascending: false, nullsFirst: false });
  }

  if (filters.eventType) query = query.eq("event_type", filters.eventType);
  if (filters.regulator) query = query.eq("regulator", filters.regulator);
  if (filters.taxonomySlug) query = query.contains("taxonomy_slugs", [filters.taxonomySlug]);
  if (filters.dateFrom) query = query.gte("event_date", filters.dateFrom);
  if (filters.dateTo) query = query.lte("event_date", filters.dateTo);

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to list policy events: ${error.message}`);
  return { events: (data ?? []) as PolicyEvent[], total: count ?? 0 };
}

// Full detail for one event, assembled from the existing datasets.
export async function getPolicyEventBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<PolicyEventDetail | null> {
  const { data: eventRow, error } = await supabase
    .from("policy_events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Failed to load policy event: ${error.message}`);
  if (!eventRow) return null;
  const event = eventRow as PolicyEvent;

  const [spendingRaw, outcomeAndEdges, curated, lobbying] = await Promise.all([
    supabase.rpc("get_policy_event_spending", { p_event_slug: slug }),
    getOutcomeAndEdges(supabase, event.outcome_id),
    getCuratedPositions(supabase, event.id),
    getTopLobbyingClients(supabase, event),
  ]);

  if (spendingRaw.error) {
    throw new Error(`get_policy_event_spending failed: ${spendingRaw.error.message}`);
  }

  return {
    ...event,
    outcome: outcomeAndEdges.outcome,
    issuing_agencies: outcomeAndEdges.issuing_agencies,
    derived_positions: slug === fit21PolicySlug
      ? outcomeAndEdges.derived_positions.filter(p => p.stance === "neutral" || p.stance === "unknown")
      : outcomeAndEdges.derived_positions,
    curated_positions: curated,
    top_lobbying_clients: lobbying,
    spending: parseSpending(spendingRaw.data),
  };
}

// Fetch the linked outcome plus the stance and issuing-agency edges on it,
// resolving entity names in one batched lookup (no fragile embedded joins).
async function getOutcomeAndEdges(
  supabase: SupabaseClient,
  outcomeId: string | null,
): Promise<{
  outcome: LinkedOutcome | null;
  issuing_agencies: IssuingAgency[];
  derived_positions: DerivedPosition[];
}> {
  if (!outcomeId) return { outcome: null, issuing_agencies: [], derived_positions: [] };

  // Every stance edge, paged by id. The old read took .limit(300) with no
  // order, and FIT21 alone has 322 edges, so which ones showed was arbitrary.
  const [{ data: outcomeRow, error: outcomeError }, { data: edges }] = await Promise.all([
    supabase
      .from("policy_outcomes")
      .select("id, title, type, status, official_url, metadata")
      .eq("id", outcomeId)
      .maybeSingle(),
    fetchAll<{
      id: string;
      source_entity_id: string;
      relationship_type: string;
      description: string | null;
      source_url: string | null;
      date: string | null;
      metadata: unknown;
    }>(
      supabase
        .from("relationships")
        .select("id, source_entity_id, relationship_type, description, source_url, date, metadata")
        .eq("target_outcome_id", outcomeId)
        .in("relationship_type", [...Object.keys(STANCE_TYPES), ...ISSUING_TYPES]),
      { idColumn: "id" },
    ),
  ]);
  if (outcomeError) throw new Error(`policy_outcomes read failed: ${outcomeError.message}`);

  const outcome: LinkedOutcome | null = outcomeRow
    ? {
        id: outcomeRow.id,
        title: outcomeRow.title,
        type: outcomeRow.type,
        status: outcomeRow.status ?? null,
        official_url: outcomeRow.official_url ?? null,
        rule_action:
          ((outcomeRow.metadata as Record<string, unknown> | null)?.["rule_action"] as
            | string
            | null) ?? null,
      }
    : null;

  const rows = edges ?? [];
  const entityIds = Array.from(new Set(rows.map((r) => r.source_entity_id).filter(Boolean)));
  const names = await fetchEntityNames(supabase, entityIds);

  const issuing_agencies: IssuingAgency[] = [];
  const derived_positions: DerivedPosition[] = [];
  for (const r of rows) {
    const ent = names.get(r.source_entity_id);
    if (ISSUING_TYPES.has(r.relationship_type)) {
      issuing_agencies.push({
        entity_id: r.source_entity_id,
        entity_name: ent?.name ?? "Unknown",
        relationship_type: r.relationship_type,
      });
    } else if (r.relationship_type in STANCE_TYPES) {
      // Donation-derived "positions" are not positions (see isInferredStanceEdge).
      if (isInferredStanceEdge(r.metadata)) continue;
      derived_positions.push({
        entity_id: r.source_entity_id,
        entity_name: ent?.name ?? "Unknown",
        entity_type: ent?.type ?? "organization",
        relationship_type: r.relationship_type,
        stance: stanceFromRelationshipType(r.relationship_type),
        description: r.description ?? null,
        source_url: r.source_url ?? null,
        date: r.date ?? null,
      });
    }
  }
  return { outcome, issuing_agencies, derived_positions };
}

// Curated positions from the policy_positions table.
export async function getCuratedPositions(
  supabase: SupabaseClient,
  eventId: string,
): Promise<PolicyPositionWithEntity[]> {
  const { data, error } = await supabase
    .from("policy_positions")
    .select("*")
    .eq("policy_event_id", eventId)
    .order("evidence_date", { ascending: false, nullsFirst: false });
  if (error) throw new Error(`policy_positions read failed: ${error.message}`);

  const rows = (data ?? []) as PolicyPositionWithEntity[];
  const names = await fetchEntityNames(
    supabase,
    rows.map((r) => r.entity_id),
  );
  return rows.map((r) => {
    const ent = names.get(r.entity_id);
    return {
      ...r,
      entity: ent
        ? { id: ent.id, name: ent.name, type: ent.type as EntityType, sectors: ent.sectors ?? [] }
        : null,
    };
  });
}

// Top lobbying clients that filed on the event's issue codes in the window.
async function getTopLobbyingClients(
  supabase: SupabaseClient,
  event: PolicyEvent,
): Promise<LobbyingClient[]> {
  const codes = await resolveIssueCodes(supabase, event);
  if (codes.length === 0) return [];

  // Every matching filing, paged by id. The old read took .limit(1000) with
  // no order, so the ranking saw an arbitrary quarter of the ~3,900 BAN/FIN
  // filings in a two-year window. The view skips reports an amendment
  // replaces (268) and excluded rows. counts_for_client keeps a client's own
  // report and drops the outside firms' reports for the same quarter, which
  // the own report already includes (394c).
  let query = supabase
    .from("lobbying_filings_counted")
    .select("id, amount, client_entity_id, registrant_entity_id, filing_year")
    .eq("counts_for_client", true)
    .overlaps("issue_area_codes", codes);

  if (event.event_date) {
    const year = new Date(`${event.event_date}T00:00:00Z`).getUTCFullYear();
    query = query.gte("filing_year", year - 1).lte("filing_year", year);
  }

  const { data: rows } = await fetchAll<{
    id: string;
    amount: number | string | null;
    client_entity_id: string | null;
    registrant_entity_id: string | null;
    filing_year: number | null;
  }>(query, { idColumn: "id" });

  const byClient = new Map<string, { amount: number; count: number }>();
  for (const r of rows) {
    const id = (r.client_entity_id ?? r.registrant_entity_id) as string | null;
    if (!id) continue;
    const cur = byClient.get(id) ?? { amount: 0, count: 0 };
    cur.amount += Number(r.amount ?? 0);
    cur.count += 1;
    byClient.set(id, cur);
  }

  // Rank first, then name only the eight shown: the full client list runs
  // to thousands of ids, too many for one .in() lookup.
  const top = Array.from(byClient.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 8);
  const names = await fetchEntityNames(supabase, top.map(([id]) => id));
  return top.map(([id, v]) => ({
    entity_id: id,
    name: names.get(id)?.name ?? "Unknown client",
    amount: v.amount,
    filing_count: v.count,
  }));
}

// The LDA issue codes for an event: its own override, else the union of its
// taxonomy categories' codes.
async function resolveIssueCodes(
  supabase: SupabaseClient,
  event: PolicyEvent,
): Promise<string[]> {
  if (event.lda_issue_codes && event.lda_issue_codes.length > 0) return event.lda_issue_codes;
  if (!event.taxonomy_slugs || event.taxonomy_slugs.length === 0) return [];
  const { data, error } = await supabase
    .from("financial_sector_taxonomy")
    .select("lda_issue_codes")
    .in("slug", event.taxonomy_slugs);
  if (error) throw new Error(`financial_sector_taxonomy read failed: ${error.message}`);
  const set = new Set<string>();
  for (const row of data ?? []) for (const c of row.lda_issue_codes ?? []) set.add(c);
  return Array.from(set);
}

// Reverse lookup: every policy event an entity has a position on. Draws from
// BOTH sources the detail view uses: the existing relationships graph (stance
// edges on an event's linked outcome) and the curated policy_positions table.
export async function getEventsForEntity(
  supabase: SupabaseClient,
  entityId: string,
): Promise<EntityPolicyPosition[]> {
  const [{ data: edges }, { data: curated }] = await Promise.all([
    // 1a. Stance edges this entity has on any outcome.
    supabase
      .from("relationships")
      .select("target_outcome_id, relationship_type, source_url, metadata")
      .eq("source_entity_id", entityId)
      .not("target_outcome_id", "is", null)
      .in("relationship_type", Object.keys(STANCE_TYPES))
      .limit(500),
    // 1b. Curated positions this entity holds on any event.
    supabase
      .from("policy_positions")
      .select("policy_event_id, position, evidence_type, evidence_url, evidence_date, metadata")
      .eq("entity_id", entityId)
      .order("evidence_date", { ascending: false, nullsFirst: false })
      .limit(500),
  ]);

  // Inferred (donation-derived) edges are not positions the entity took.
  const edgeRows = (edges ?? []).filter((r) => !isInferredStanceEdge(r.metadata));
  const curatedRows = curated ?? [];
  if (edgeRows.length === 0 && curatedRows.length === 0) return [];

  // Resolve the events reachable via outcome stance edges...
  const outcomeIds = Array.from(
    new Set(edgeRows.map((r) => r.target_outcome_id).filter(Boolean)),
  );
  // ...and the events named directly by curated positions.
  const positionEventIds = Array.from(
    new Set(curatedRows.map((r) => r.policy_event_id).filter(Boolean)),
  );

  const [{ data: eventsByOutcome }, { data: eventsById }] = await Promise.all([
    outcomeIds.length
      ? supabase.from("policy_events").select("*").in("outcome_id", outcomeIds)
      : Promise.resolve({ data: [] as PolicyEvent[] }),
    positionEventIds.length
      ? supabase.from("policy_events").select("*").in("id", positionEventIds)
      : Promise.resolve({ data: [] as PolicyEvent[] }),
  ]);

  const eventByOutcome = new Map<string, PolicyEvent>();
  for (const e of (eventsByOutcome ?? []) as PolicyEvent[]) {
    if (e.outcome_id) eventByOutcome.set(e.outcome_id, e);
  }
  const eventById = new Map<string, PolicyEvent>();
  for (const e of (eventsById ?? []) as PolicyEvent[]) eventById.set(e.id, e);

  const seen = new Set<string>();
  const out: EntityPolicyPosition[] = [];

  for (const r of curatedRows) {
    const event = eventById.get(r.policy_event_id);
    const passage = readVerifiedPassage(r.metadata);
    if (!event || seen.has(event.id) || !passage || !["support","oppose"].includes(r.position)) continue;
    seen.add(event.id);
    out.push({
      event,
      stance: r.position as EntityPolicyPosition["stance"],
      relationship_type: r.evidence_type,
      source_url: r.evidence_url ?? null,
      evidence_metadata:r.metadata,
    });
  }

  for (const r of edgeRows) {
    const event = eventByOutcome.get(r.target_outcome_id);
    if (!event || seen.has(event.id)) continue;
    const stance = stanceFromRelationshipType(r.relationship_type);
    if (event.slug === fit21PolicySlug && (stance === "support" || stance === "oppose")) continue;
    seen.add(event.id);
    out.push({
      event,
      stance,
      relationship_type: r.relationship_type,
      source_url: r.source_url ?? null,
    });
  }
  for (const r of curatedRows) {
    const event = eventById.get(r.policy_event_id);
    if (!event || seen.has(event.id)) continue;
    seen.add(event.id);
    out.push({
      event,
      stance: r.position as EntityPolicyPosition["stance"],
      relationship_type: r.evidence_type,
      source_url: r.evidence_url ?? null,
    });
  }
  return out;
}

// Batched entity-name lookup used across the module.
async function fetchEntityNames(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, { id: string; name: string; type: string; sectors: string[] }>> {
  const map = new Map<string, { id: string; name: string; type: string; sectors: string[] }>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  // Batches of 200 keep the .in() list inside PostgREST's URL limit.
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, sectors")
      .in("id", unique.slice(i, i + 200));
    if (error) throw new Error(`entities name lookup failed: ${error.message}`);
    for (const e of data ?? []) {
      map.set(e.id, { id: e.id, name: e.name, type: e.type, sectors: e.sectors ?? [] });
    }
  }
  return map;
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
