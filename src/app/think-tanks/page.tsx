// src/app/think-tanks/page.tsx
// Think Tank influence investigation page. Server component fetches all
// think tank entities, their funders (donors), publications, and linked
// policy outcomes from Supabase, then passes aggregated data to the client
// for interactive visualization of the influence pipeline:
//   Donor → Think Tank → Research/Publication → Policy Outcome

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ThinkTanksClient } from "./ThinkTanksClient";

export const metadata: Metadata = {
  title: "Think Tank Influence",
  description:
    "Track how corporate and billionaire donors fund think tanks that produce research shaping policy outcomes. Follow the influence pipeline from funding to legislation.",
};

// Types shared with client component
export type ThinkTank = {
  id: string;
  name: string;
  description: string | null;
  sectors: string[];
  totalFunding: number;
  funderCount: number;
  publicationCount: number;
  policyLinkCount: number;
};

export type ThinkTankFunder = {
  id: string;
  name: string;
  type: string;
  totalDonated: number;
  thinkTanks: { name: string; amount: number }[];
};

export type ThinkTankPublication = {
  title: string;
  thinkTankName: string;
  thinkTankId: string;
  year: number | null;
  policyArea: string | null;
  description: string | null;
};

export type ThinkTankPolicyLink = {
  thinkTankName: string;
  thinkTankId: string;
  outcomeTitle: string;
  outcomeId: string;
  outcomeStatus: string | null;
  description: string | null;
};

export type ThinkTankInfluenceChain = {
  funderName: string;
  funderId: string;
  thinkTankName: string;
  thinkTankId: string;
  amount: number;
  policyLinks: {
    outcomeTitle: string;
    outcomeId: string;
    outcomeStatus: string | null;
  }[];
};

async function getThinkTankData() {
  const supabase = createServiceClient();

  // 1. Fetch all think tank entities (type = organization, sectors contains think_tanks)
  const { data: thinkTankEntities } = await fetchAll(
    supabase
      .from("entities")
      .select("id, name, type, description, sectors, metadata")
      .contains("sectors", ["think_tanks"])
      .order("name"),
  );

  const thinkTankIds = (thinkTankEntities ?? []).map((e) => e.id);

  // 2. Fetch donations TO think tanks (think tank is recipient)
  const allDonations: {
    donor_id: string;
    recipient_id: string;
    amount: number;
    date: string | null;
  }[] = [];

  for (let i = 0; i < thinkTankIds.length; i += 50) {
    const batch = thinkTankIds.slice(i, i + 50);
    const { data: donations } = await supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, date")
      .in("recipient_id", batch);
    if (donations) allDonations.push(...donations);
  }

  // 3. Fetch donor entity details
  const donorIds = Array.from(new Set(allDonations.map((d) => d.donor_id)));
  const donorMap = new Map<
    string,
    { id: string; name: string; type: string }
  >();

  for (let i = 0; i < donorIds.length; i += 50) {
    const batch = donorIds.slice(i, i + 50);
    const { data: donors } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", batch);
    for (const d of donors ?? []) {
      donorMap.set(d.id, { id: d.id, name: d.name, type: d.type });
    }
  }

  // 4. Fetch relationships that link think tanks to policy outcomes
  //    (funded_research_at, influenced, advocated_for, produced_research_for)
  const allPolicyRels: {
    source_entity_id: string;
    target_outcome_id: string | null;
    relationship_type: string;
    description: string | null;
  }[] = [];

  for (let i = 0; i < thinkTankIds.length; i += 50) {
    const batch = thinkTankIds.slice(i, i + 50);
    const { data: rels } = await supabase
      .from("relationships")
      .select(
        "source_entity_id, target_outcome_id, relationship_type, description",
      )
      .in("source_entity_id", batch)
      .not("target_outcome_id", "is", null);
    if (rels) allPolicyRels.push(...rels);
  }

  // 5. Fetch policy outcome details for linked outcomes
  const outcomeIds = Array.from(
    new Set(
      allPolicyRels
        .map((r) => r.target_outcome_id)
        .filter((id): id is string => id !== null),
    ),
  );
  const outcomeMap = new Map<
    string,
    { id: string; title: string; status: string | null; description: string | null }
  >();

  for (let i = 0; i < outcomeIds.length; i += 50) {
    const batch = outcomeIds.slice(i, i + 50);
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title, status, description")
      .in("id", batch);
    for (const o of outcomes ?? []) {
      outcomeMap.set(o.id, {
        id: o.id,
        title: o.title,
        status: o.status,
        description: o.description,
      });
    }
  }

  // 6. Fetch publications from metadata on think tank entities
  //    (stored as metadata.publications array in seed script)
  const publications: ThinkTankPublication[] = [];
  for (const tt of thinkTankEntities ?? []) {
    const meta = tt.metadata as Record<string, unknown> | null;
    const pubs = (meta?.publications ?? []) as {
      title: string;
      year?: number;
      policy_area?: string;
      description?: string;
    }[];
    for (const p of pubs) {
      publications.push({
        title: p.title,
        thinkTankName: tt.name,
        thinkTankId: tt.id,
        year: p.year ?? null,
        policyArea: p.policy_area ?? null,
        description: p.description ?? null,
      });
    }
  }

  // Build think tank name map
  const ttNameMap = new Map<string, string>();
  for (const tt of thinkTankEntities ?? []) {
    ttNameMap.set(tt.id, tt.name);
  }

  // Build policy links
  const policyLinks: ThinkTankPolicyLink[] = [];
  for (const rel of allPolicyRels) {
    if (!rel.target_outcome_id) continue;
    const outcome = outcomeMap.get(rel.target_outcome_id);
    if (!outcome) continue;
    policyLinks.push({
      thinkTankName: ttNameMap.get(rel.source_entity_id) ?? "Unknown",
      thinkTankId: rel.source_entity_id,
      outcomeTitle: outcome.title,
      outcomeId: outcome.id,
      outcomeStatus: outcome.status,
      description: rel.description,
    });
  }

  // Build funder aggregation
  const funderAgg = new Map<
    string,
    { totalDonated: number; thinkTanks: Map<string, number> }
  >();
  for (const d of allDonations) {
    const existing = funderAgg.get(d.donor_id) ?? {
      totalDonated: 0,
      thinkTanks: new Map(),
    };
    const amt = Number(d.amount || 0);
    existing.totalDonated += amt;
    const ttName = ttNameMap.get(d.recipient_id) ?? "Unknown";
    existing.thinkTanks.set(
      ttName,
      (existing.thinkTanks.get(ttName) ?? 0) + amt,
    );
    funderAgg.set(d.donor_id, existing);
  }

  const funders: ThinkTankFunder[] = [];
  for (const [funderId, agg] of Array.from(funderAgg.entries())) {
    const info = donorMap.get(funderId);
    if (!info) continue;
    funders.push({
      id: info.id,
      name: info.name,
      type: info.type,
      totalDonated: agg.totalDonated,
      thinkTanks: Array.from(agg.thinkTanks.entries())
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
    });
  }
  funders.sort((a, b) => b.totalDonated - a.totalDonated);

  // Build think tank summary
  const thinkTanks: ThinkTank[] = (thinkTankEntities ?? []).map((tt) => {
    const funding = allDonations
      .filter((d) => d.recipient_id === tt.id)
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const funderCount = new Set(
      allDonations.filter((d) => d.recipient_id === tt.id).map((d) => d.donor_id),
    ).size;
    const pubCount = publications.filter((p) => p.thinkTankId === tt.id).length;
    const policyCount = policyLinks.filter(
      (l) => l.thinkTankId === tt.id,
    ).length;

    return {
      id: tt.id,
      name: tt.name,
      description: tt.description,
      sectors: tt.sectors ?? [],
      totalFunding: funding,
      funderCount,
      publicationCount: pubCount,
      policyLinkCount: policyCount,
    };
  });
  thinkTanks.sort((a, b) => b.totalFunding - a.totalFunding);

  // Build influence chains: donor -> think tank -> policy outcomes
  const chains: ThinkTankInfluenceChain[] = [];
  for (const d of allDonations) {
    const donor = donorMap.get(d.donor_id);
    const ttName = ttNameMap.get(d.recipient_id);
    if (!donor || !ttName) continue;

    const linkedOutcomes = policyLinks
      .filter((l) => l.thinkTankId === d.recipient_id)
      .map((l) => ({
        outcomeTitle: l.outcomeTitle,
        outcomeId: l.outcomeId,
        outcomeStatus: l.outcomeStatus,
      }));

    chains.push({
      funderName: donor.name,
      funderId: donor.id,
      thinkTankName: ttName,
      thinkTankId: d.recipient_id,
      amount: Number(d.amount || 0),
      policyLinks: linkedOutcomes,
    });
  }

  return { thinkTanks, funders, publications, policyLinks, chains };
}

export default async function ThinkTanksPage() {
  const data = await getThinkTankData();
  return <ThinkTanksClient {...data} />;
}
