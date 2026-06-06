// src/lib/queries/compare.ts
// Fetches side-by-side comparison data for two or more entities.
// Used by the /compare page to show donation totals, relationships,
// sectors, and shared connections between selected entities.

import { createServiceClient } from "@/lib/supabase/server";
import type { Entity } from "@/types/database";

export interface EntityComparisonData {
  entity: Entity;
  totalGiven: number;
  totalReceived: number;
  donationCount: number;
  relationshipCount: number;
  topRecipients: { name: string; id: string; total: number }[];
  topDonors: { name: string; id: string; total: number }[];
  sectors: string[];
  newsCount: number;
}

// Fetch full comparison data for a list of entity IDs (2-4 entities).
export async function getComparisonData(
  entityIds: string[]
): Promise<EntityComparisonData[]> {
  const supabase = createServiceClient();
  const results: EntityComparisonData[] = [];

  for (const entityId of entityIds) {
    // Fetch the entity itself
    const { data: entity } = await supabase
      .from("entities")
      .select("*")
      .eq("id", entityId)
      .single();

    if (!entity) continue;

    // Total given (as donor) — excludes IE-opposing since spending
    // money to defeat a candidate is not "giving"
    const { data: givenRows } = await supabase
      .from("donations")
      .select("amount, type, metadata")
      .eq("donor_id", entityId);
    const totalGiven = (givenRows || []).reduce(
      (sum, r) => {
        const meta = r.metadata as Record<string, string> | null;
        if (r.type === "independent_expenditure" && meta?.support_oppose === "O") return sum;
        return sum + (r.amount || 0);
      },
      0
    );

    // Total received (as recipient) — excludes IE-opposing since that
    // money was spent AGAINST this entity, not received by them
    const { data: receivedRows } = await supabase
      .from("donations")
      .select("amount, type, metadata")
      .eq("recipient_id", entityId);
    const totalReceived = (receivedRows || []).reduce(
      (sum, r) => {
        const meta = r.metadata as Record<string, string> | null;
        if (r.type === "independent_expenditure" && meta?.support_oppose === "O") return sum;
        return sum + (r.amount || 0);
      },
      0
    );

    // Donation count
    const donationCount = (givenRows?.length || 0) + (receivedRows?.length || 0);

    // Relationship count
    const { count: relCount } = await supabase
      .from("relationships")
      .select("*", { count: "exact", head: true })
      .or(`source_entity_id.eq.${entityId},target_entity_id.eq.${entityId}`);

    // Top recipients — aggregate donations grouped by recipient
    // Excludes IE-opposing from recipient totals
    const { data: recipDonations } = await supabase
      .from("donations")
      .select("recipient_id, amount, type, metadata, recipient:entities!recipient_id(id, name)")
      .eq("donor_id", entityId);

    const recipMap = new Map<string, { name: string; id: string; total: number }>();
    for (const d of recipDonations || []) {
      const meta = d.metadata as Record<string, string> | null;
      if (d.type === "independent_expenditure" && meta?.support_oppose === "O") continue;
      const rid = d.recipient_id;
      const existing = recipMap.get(rid);
      const rec = d.recipient as unknown as { id: string; name: string } | null;
      if (existing) {
        existing.total += d.amount || 0;
      } else {
        recipMap.set(rid, {
          id: rid,
          name: rec?.name || "Unknown",
          total: d.amount || 0,
        });
      }
    }
    const topRecipients = Array.from(recipMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    // Top donors — aggregate donations grouped by donor
    // Excludes IE-opposing from donor totals
    const { data: donorDonations } = await supabase
      .from("donations")
      .select("donor_id, amount, type, metadata, donor:entities!donor_id(id, name)")
      .eq("recipient_id", entityId);

    const donorMap = new Map<string, { name: string; id: string; total: number }>();
    for (const d of donorDonations || []) {
      const meta = d.metadata as Record<string, string> | null;
      if (d.type === "independent_expenditure" && meta?.support_oppose === "O") continue;
      const did = d.donor_id;
      const existing = donorMap.get(did);
      const don = d.donor as unknown as { id: string; name: string } | null;
      if (existing) {
        existing.total += d.amount || 0;
      } else {
        donorMap.set(did, {
          id: did,
          name: don?.name || "Unknown",
          total: d.amount || 0,
        });
      }
    }
    const topDonors = Array.from(donorMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    // News article count
    const { data: newsRows } = await supabase
      .from("news_articles")
      .select("id")
      .contains("entity_ids", [entityId]);

    results.push({
      entity: entity as Entity,
      totalGiven,
      totalReceived,
      donationCount,
      relationshipCount: relCount || 0,
      topRecipients,
      topDonors,
      sectors: (entity as Entity).sectors || [],
      newsCount: newsRows?.length || 0,
    });
  }

  return results;
}

// Find entities that appear in the relationships or donations of ALL
// provided entity IDs — i.e., shared connections.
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
      .or(`source_entity_id.eq.${eid},target_entity_id.eq.${eid}`);

    const connected = new Set<string>();
    for (const r of rels || []) {
      if (r.source_entity_id !== eid) connected.add(r.source_entity_id);
      if (r.target_entity_id !== eid) connected.add(r.target_entity_id);
    }

    // Also include donation connections
    const { data: donGiven } = await supabase
      .from("donations")
      .select("recipient_id")
      .eq("donor_id", eid);
    for (const d of donGiven || []) connected.add(d.recipient_id);

    const { data: donRecv } = await supabase
      .from("donations")
      .select("donor_id")
      .eq("recipient_id", eid);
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
