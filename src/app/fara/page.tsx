// src/app/fara/page.tsx
// Foreign Agents Registration Act (FARA) country-centric view.
// Server component fetches FARA entities and relationships, groups
// principals by country, and passes aggregated data to the client.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { FaraClient } from "./FaraClient";

export const metadata: Metadata = {
  title: "Foreign Influence Map (FARA)",
  description:
    "Country-by-country view of FARA-registered foreign agents, the foreign principals they represent, and their connections to the American political system.",
};

// Types shared with the client component
export type FaraPrincipal = {
  id: string;
  name: string;
  description: string | null;
  country: string;
};

export type FaraAgent = {
  id: string;
  name: string;
  description: string | null;
  principalIds: string[];
};

export type CountryData = {
  country: string;
  principals: FaraPrincipal[];
  agents: FaraAgent[];
  totalRegistrations: number;
};

async function getFaraData(): Promise<CountryData[]> {
  const supabase = createServiceClient();

  // Fetch all FARA-sector entities (3,400+ rows — must paginate)
  const { data: faraEntities } = await fetchAll(
    supabase.from("entities").select("id, name, description, metadata").contains("sectors", ["fara"]).order("name")
  );

  const entities = faraEntities ?? [];

  // Separate principals (those with country metadata) from agents
  const principalMap = new Map<string, FaraPrincipal>();
  const allEntityIds = new Set<string>();

  for (const e of entities) {
    allEntityIds.add(e.id);
    const meta = e.metadata as Record<string, unknown> | null;
    const country = meta?.country as string | undefined;
    if (country) {
      principalMap.set(e.id, {
        id: e.id,
        name: e.name,
        description: e.description,
        country,
      });
    }
  }

  // Fetch employed_by relationships connecting agents to principals
  const principalIds = Array.from(principalMap.keys());
  if (principalIds.length === 0) return [];

  // Batch the relationship queries (Supabase .in() has a practical limit)
  const allRels: { source_entity_id: string; target_entity_id: string }[] = [];
  for (let i = 0; i < principalIds.length; i += 50) {
    const batch = principalIds.slice(i, i + 50);
    const { data: rels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id")
      .eq("relationship_type", "employed_by")
      .in("target_entity_id", batch);
    if (rels) allRels.push(...rels);
  }

  // Build agent-to-principal mapping
  const agentPrincipalMap = new Map<string, Set<string>>();
  for (const rel of allRels) {
    const existing = agentPrincipalMap.get(rel.source_entity_id) ?? new Set();
    existing.add(rel.target_entity_id);
    agentPrincipalMap.set(rel.source_entity_id, existing);
  }

  // Look up agent entity details
  const agentIds = Array.from(agentPrincipalMap.keys());
  const agentEntityMap = new Map<string, { id: string; name: string; description: string | null }>();

  // Some agents may be in the FARA entities set already; fetch any missing ones
  const missingAgentIds = agentIds.filter((id) => !allEntityIds.has(id));
  const knownAgents = entities.filter((e) => agentPrincipalMap.has(e.id));

  for (const e of knownAgents) {
    agentEntityMap.set(e.id, { id: e.id, name: e.name, description: e.description });
  }

  if (missingAgentIds.length > 0) {
    for (let i = 0; i < missingAgentIds.length; i += 50) {
      const batch = missingAgentIds.slice(i, i + 50);
      const { data } = await supabase.from("entities").select("id, name, description").in("id", batch);
      for (const e of data ?? []) {
        agentEntityMap.set(e.id, { id: e.id, name: e.name, description: e.description });
      }
    }
  }

  // Group principals by country
  const countryMap = new Map<string, { principals: FaraPrincipal[]; agentIds: Set<string> }>();

  for (const principal of Array.from(principalMap.values())) {
    const entry = countryMap.get(principal.country) ?? { principals: [], agentIds: new Set() };
    entry.principals.push(principal);

    // Find agents for this principal
    for (const rel of allRels) {
      if (rel.target_entity_id === principal.id) {
        entry.agentIds.add(rel.source_entity_id);
      }
    }

    countryMap.set(principal.country, entry);
  }

  // Build final CountryData array
  const countries: CountryData[] = [];

  for (const [country, data] of Array.from(countryMap.entries())) {
    const agents: FaraAgent[] = [];
    for (const agentId of Array.from(data.agentIds)) {
      const entity = agentEntityMap.get(agentId);
      if (!entity) continue;
      const principalIdsForAgent = Array.from(agentPrincipalMap.get(agentId) ?? []);
      // Only include principal IDs from this country
      const countryPrincipalIds = data.principals.map((p) => p.id);
      const relevantPrincipalIds = principalIdsForAgent.filter((pid) =>
        countryPrincipalIds.includes(pid)
      );
      agents.push({
        id: entity.id,
        name: entity.name,
        description: entity.description,
        principalIds: relevantPrincipalIds,
      });
    }

    // Total registrations = number of agent-to-principal links in this country
    const totalRegistrations = agents.reduce((sum, a) => sum + a.principalIds.length, 0);

    countries.push({
      country,
      principals: data.principals.sort((a, b) => a.name.localeCompare(b.name)),
      agents: agents.sort((a, b) => a.name.localeCompare(b.name)),
      totalRegistrations,
    });
  }

  // Sort by number of registrations (descending)
  countries.sort((a, b) => b.totalRegistrations - a.totalRegistrations);

  return countries;
}

export default async function FaraPage() {
  const countryData = await getFaraData();
  return <FaraClient countries={countryData} />;
}
