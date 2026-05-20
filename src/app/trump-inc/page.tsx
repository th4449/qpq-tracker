// src/app/trump-inc/page.tsx
// Dedicated Trump Inc investigation page. Server component fetches all
// trump_inc sector entities, donations, relationships, and policy outcomes
// from Supabase and passes aggregated data to the client component.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { TrumpIncClient } from "./TrumpIncClient";

export const metadata: Metadata = {
  title: "Trump Inc — Quid Pro Quo Investigation",
  description:
    "An investigation into donations to Trump-aligned PACs and the policy outcomes that followed. Connecting mega-donors, dark money groups, and executive actions.",
};

// Types shared with client
export type TrumpDonor = {
  id: string;
  name: string;
  type: string;
  description: string | null;
  totalDonated: number;
  recipients: { name: string; amount: number }[];
  benefitedOutcomes: string[];
};

export type TrumpPac = {
  id: string;
  name: string;
  description: string | null;
  totalReceived: number;
  donorCount: number;
};

export type TrumpOutcome = {
  id: string;
  title: string;
  type: string;
  status: string | null;
  description: string | null;
  beneficiaryCount: number;
};

export type TrumpPerson = {
  id: string;
  name: string;
  description: string | null;
  role: string | null;
};

export type TrumpRelationship = {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  type: string;
  targetOutcomeId: string | null;
  targetOutcomeName: string | null;
};

async function getTrumpIncData() {
  const supabase = createServiceClient();

  // Fetch all trump_inc sector entities
  const { data: entities } = await fetchAll(
    supabase
      .from("entities")
      .select("id, name, type, description, metadata, sectors")
      .contains("sectors", ["trump_inc"])
      .order("name"),
  );

  // Fetch trump_inc policy outcomes
  const { data: outcomes } = await fetchAll(
    supabase
      .from("policy_outcomes")
      .select("id, title, type, status, description, sectors")
      .contains("sectors", ["trump_inc"])
      .order("title"),
  );

  // Fetch all donations where donor or recipient is a trump_inc entity
  const entityIds = (entities ?? []).map((e) => e.id);
  const allDonations: { donor_id: string; recipient_id: string; amount: number }[] = [];

  for (let i = 0; i < entityIds.length; i += 50) {
    const batch = entityIds.slice(i, i + 50);
    const { data: donationsOut } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .in("donor_id", batch);
    if (donationsOut) allDonations.push(...donationsOut);
    const { data: donationsIn } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .in("recipient_id", batch);
    if (donationsIn) allDonations.push(...donationsIn);
  }

  // Deduplicate donations (fetched from both directions)
  const donationSet = new Set<string>();
  const uniqueDonations: typeof allDonations = [];
  for (const d of allDonations) {
    const key = `${d.donor_id}|${d.recipient_id}|${d.amount}`;
    if (!donationSet.has(key)) {
      donationSet.add(key);
      uniqueDonations.push(d);
    }
  }

  // Fetch relationships involving trump_inc entities
  const allRelationships: {
    source_entity_id: string;
    target_entity_id: string | null;
    target_outcome_id: string | null;
    relationship_type: string;
  }[] = [];

  for (let i = 0; i < entityIds.length; i += 50) {
    const batch = entityIds.slice(i, i + 50);
    const { data: rels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, target_outcome_id, relationship_type")
      .in("source_entity_id", batch);
    if (rels) allRelationships.push(...rels);
  }

  // Build lookup maps
  const entityMap = new Map<string, (typeof entities extends (infer T)[] | null ? T : never)>();
  for (const e of entities ?? []) {
    entityMap.set(e.id, e);
  }
  const outcomeMap = new Map<string, { id: string; title: string; type: string; status: string | null; description: string | null }>();
  for (const o of outcomes ?? []) {
    outcomeMap.set(o.id, o);
  }

  // Identify PACs
  const pacs = (entities ?? []).filter((e) => e.type === "pac");
  const pacIds = new Set(pacs.map((p) => p.id));

  // Build PAC summary
  const trumpPacs: TrumpPac[] = pacs.map((pac) => {
    const incomingDonations = uniqueDonations.filter((d) => d.recipient_id === pac.id);
    const totalReceived = incomingDonations.reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const donorCount = new Set(incomingDonations.map((d) => d.donor_id)).size;
    return {
      id: pac.id,
      name: pac.name,
      description: pac.description,
      totalReceived,
      donorCount,
    };
  }).sort((a, b) => b.totalReceived - a.totalReceived);

  // Build donor summary (people and orgs who donated)
  const donorAgg = new Map<string, { totalDonated: number; recipients: Map<string, number> }>();
  for (const d of uniqueDonations) {
    const donorEntity = entityMap.get(d.donor_id);
    if (!donorEntity) continue;
    // Only count as donor if they donated to a PAC or another trump_inc entity
    const existing = donorAgg.get(d.donor_id) ?? { totalDonated: 0, recipients: new Map() };
    const recipientName = entityMap.get(d.recipient_id)?.name ?? "Unknown";
    existing.totalDonated += Number(d.amount || 0);
    existing.recipients.set(recipientName, (existing.recipients.get(recipientName) ?? 0) + Number(d.amount || 0));
    donorAgg.set(d.donor_id, existing);
  }

  // Find which outcomes each donor "benefited" from
  const benefitedMap = new Map<string, string[]>();
  for (const rel of allRelationships) {
    if (rel.relationship_type === "benefited" && rel.target_outcome_id) {
      const outcomes = benefitedMap.get(rel.source_entity_id) ?? [];
      const outcomeName = outcomeMap.get(rel.target_outcome_id)?.title ?? "";
      if (outcomeName) outcomes.push(outcomeName);
      benefitedMap.set(rel.source_entity_id, outcomes);
    }
  }

  const trumpDonors: TrumpDonor[] = [];
  for (const [donorId, agg] of Array.from(donorAgg.entries())) {
    const entity = entityMap.get(donorId);
    if (!entity) continue;
    // Don't list PACs as donors in the main donor table
    if (pacIds.has(donorId)) continue;
    trumpDonors.push({
      id: entity.id,
      name: entity.name,
      type: entity.type,
      description: entity.description,
      totalDonated: agg.totalDonated,
      recipients: Array.from(agg.recipients.entries())
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
      benefitedOutcomes: benefitedMap.get(donorId) ?? [],
    });
  }
  trumpDonors.sort((a, b) => b.totalDonated - a.totalDonated);

  // Build outcomes with beneficiary counts
  const trumpOutcomes: TrumpOutcome[] = (outcomes ?? []).map((o) => {
    const beneficiaries = allRelationships.filter(
      (r) => r.relationship_type === "benefited" && r.target_outcome_id === o.id,
    );
    return {
      id: o.id,
      title: o.title,
      type: o.type,
      status: o.status,
      description: o.description,
      beneficiaryCount: beneficiaries.length,
    };
  });

  // Build people list (persons in the orbit)
  const trumpPeople: TrumpPerson[] = (entities ?? [])
    .filter((e) => e.type === "person")
    .map((e) => {
      const meta = e.metadata as Record<string, unknown> | null;
      return {
        id: e.id,
        name: e.name,
        description: e.description,
        role: (meta?.role as string) ?? (meta?.title as string) ?? null,
      };
    });

  // Build relationships for the network view
  const trumpRelationships: TrumpRelationship[] = allRelationships.map((r) => ({
    sourceId: r.source_entity_id,
    sourceName: entityMap.get(r.source_entity_id)?.name ?? "Unknown",
    targetId: r.target_entity_id ?? "",
    targetName: r.target_entity_id ? (entityMap.get(r.target_entity_id)?.name ?? "Unknown") : "",
    type: r.relationship_type,
    targetOutcomeId: r.target_outcome_id,
    targetOutcomeName: r.target_outcome_id ? (outcomeMap.get(r.target_outcome_id)?.title ?? "Unknown") : null,
  }));

  // Compute totals
  const totalDonated = trumpDonors.reduce((sum, d) => sum + d.totalDonated, 0);

  return {
    donors: trumpDonors,
    pacs: trumpPacs,
    outcomes: trumpOutcomes,
    people: trumpPeople,
    relationships: trumpRelationships,
    totalDonated,
  };
}

export default async function TrumpIncPage() {
  const data = await getTrumpIncData();
  return <TrumpIncClient {...data} />;
}
