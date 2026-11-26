// src/lib/queries/compare.ts
// Fetches side-by-side comparison data for two or more entities.
// Used by the /compare page to show donation totals, relationships,
// sectors, and shared connections between selected entities.
//
// Money figures come from get_compare_entity_metrics(uuid[]) (migration
// 293), which applies the standard exclusions and keeps direct
// contributions, IE support and IE oppose apart. The previous version
// selected every donation row for the entity through supabase-js, which
// PostgREST caps at 1,000 rows: AIPAC PAC showed "Donations 2000" and
// $1.70M given against $7.76M real, and IE support was summed into
// "received". Until 293 is applied the RPC does not exist; the page then
// shows the entity, relationships, sectors and news with the money tiles
// marked unavailable.

import { applyDirectContributionFilter, applyDonationEligibility } from "@/lib/queries/donations";
import { createServiceClient } from "@/lib/supabase/server";
import type { Entity } from "@/types/database";

export interface EntityComparisonData {
  entity: Entity;
  // False until migration 293 is applied: every money field below is 0 and
  // must be rendered as unavailable, not as a figure.
  metricsAvailable: boolean;
  // Countable direct contributions FROM the entity (no IEs).
  directGiven: number;
  // Countable direct contributions TO the entity (no IEs).
  directReceived: number;
  // Independent expenditures spent BY the entity, for / against candidates.
  ieSupportGiven: number;
  ieOpposeGiven: number;
  // Independent expenditures spent FOR / AGAINST the entity by others.
  ieSupportReceived: number;
  ieOpposeReceived: number;
  // Countable donation rows where the entity is donor / recipient.
  givenCount: number;
  receivedCount: number;
  relationshipCount: number;
  topRecipients: { name: string; id: string; total: number }[];
  topDonors: { name: string; id: string; total: number }[];
  sectors: string[];
  newsCount: number;
}

type RpcMetrics = {
  id: string;
  direct_given: number | string;
  direct_received: number | string;
  ie_support_given: number | string;
  ie_oppose_given: number | string;
  ie_support_received: number | string;
  ie_oppose_received: number | string;
  given_count: number;
  received_count: number;
  top_recipients: { id: string; name: string; total: number | string }[];
  top_donors: { id: string; name: string; total: number | string }[];
};

const num = (v: unknown) => Number(v) || 0;

// Fetch full comparison data for a list of entity IDs (2-4 entities).
export async function getComparisonData(
  entityIds: string[]
): Promise<EntityComparisonData[]> {
  const supabase = createServiceClient();
  const results: EntityComparisonData[] = [];
  if (entityIds.length === 0) return results;

  // One SQL call for every entity's money figures.
  const { data: metricsData, error: metricsError } = await supabase.rpc(
    "get_compare_entity_metrics",
    { p_entity_ids: entityIds },
  );
  if (metricsError) console.error("get_compare_entity_metrics RPC error:", metricsError);
  const metricsById = new Map<string, RpcMetrics>();
  for (const m of ((metricsData as RpcMetrics[] | null) || [])) metricsById.set(m.id, m);
  const metricsAvailable = !metricsError && metricsData != null;

  for (const entityId of entityIds) {
    // Fetch the entity itself
    const { data: entity } = await supabase
      .from("entities")
      .select("*")
      .eq("id", entityId)
      .single();

    if (!entity) continue;

    // Relationship count (head request: no row cap involved)
    const { count: relCount } = await supabase
      .from("relationships")
      .select("*", { count: "exact", head: true })
      .or(`source_entity_id.eq.${entityId},target_entity_id.eq.${entityId}`);

    // News article count (head request)
    const { count: newsCount } = await supabase
      .from("news_articles")
      .select("*", { count: "exact", head: true })
      .contains("entity_ids", [entityId]);

    const m = metricsById.get(entityId);

    results.push({
      entity: entity as Entity,
      metricsAvailable: metricsAvailable && m !== undefined,
      directGiven: num(m?.direct_given),
      directReceived: num(m?.direct_received),
      ieSupportGiven: num(m?.ie_support_given),
      ieOpposeGiven: num(m?.ie_oppose_given),
      ieSupportReceived: num(m?.ie_support_received),
      ieOpposeReceived: num(m?.ie_oppose_received),
      givenCount: num(m?.given_count),
      receivedCount: num(m?.received_count),
      relationshipCount: relCount || 0,
      topRecipients: (m?.top_recipients || []).map((r) => ({ id: r.id, name: r.name, total: num(r.total) })),
      topDonors: (m?.top_donors || []).map((d) => ({ id: d.id, name: d.name, total: num(d.total) })),
      sectors: (entity as Entity).sectors || [],
      newsCount: newsCount || 0,
    });
  }

  return results;
}

// Find entities that appear in the relationships or donations of two or
// more of the provided entity IDs — i.e., shared connections.
//
// Each per-entity read is capped at 1,000 rows by PostgREST, so for very
// connected entities this is a sample of their connections, not the whole
// set. The result is a list of names, not a count or a dollar figure, so a
// sample is acceptable here; it is labelled as such on the page.
export async function getSharedConnections(
  entityIds: string[]
): Promise<{ id: string; name: string; type: string; sharedWith: number }[]> {
  if (entityIds.length < 2) return [];

  const supabase = createServiceClient();

  // For each entity, collect the set of connected entity IDs
  const connectionSets: Set<string>[] = [];

  for (const eid of entityIds) {
    const { data: rels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id")
      .or(`source_entity_id.eq.${eid},target_entity_id.eq.${eid}`)
      .limit(1000);

    const connected = new Set<string>();
    for (const r of rels || []) {
      if (r.source_entity_id !== eid) connected.add(r.source_entity_id);
      if (r.target_entity_id && r.target_entity_id !== eid) connected.add(r.target_entity_id);
    }

    // Shared connections name both parties and cover direct gifts.
    const directRows = () => applyDirectContributionFilter(applyDonationEligibility(
      supabase.from("donations").select("donor_id, recipient_id"),
      "both",
    ));
    const { data: donGiven } = await directRows().eq("donor_id", eid).limit(1000);
    for (const d of donGiven || []) connected.add(d.recipient_id);

    const { data: donRecv } = await directRows().eq("recipient_id", eid).limit(1000);
    for (const d of donRecv || []) connected.add(d.donor_id);

    connectionSets.push(connected);
  }

  // Find IDs that appear in at least 2 connection sets
  const countMap = new Map<string, number>();
  for (const set of connectionSets) {
    for (const cid of Array.from(set)) {
      countMap.set(cid, (countMap.get(cid) || 0) + 1);
    }
  }

  // Filter to shared (appear in 2+ sets) and exclude the query entities themselves
  const entityIdSet = new Set(entityIds);
  const sharedIds = Array.from(countMap.entries())
    .filter(([cid, count]) => count >= 2 && !entityIdSet.has(cid))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([cid, count]) => ({ id: cid, sharedWith: count }));

  if (sharedIds.length === 0) return [];

  // Fetch entity names
  const { data: entities } = await supabase
    .from("entities")
    .select("id, name, type")
    .in(
      "id",
      sharedIds.map((s) => s.id)
    );

  const nameMap = new Map(
    (entities || []).map((e) => [e.id, { name: e.name, type: e.type }])
  );

  return sharedIds.map((s) => ({
    id: s.id,
    name: nameMap.get(s.id)?.name || "Unknown",
    type: nameMap.get(s.id)?.type || "unknown",
    sharedWith: s.sharedWith,
  }));
}
