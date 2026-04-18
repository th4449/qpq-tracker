// src/app/page.tsx
// Home page with curated entry points and the interactive network graph.
// Users see a set of quick-start cards (top PAC spenders, most-connected
// bills, FARA registrants) and a search bar before the full graph. This
// gives a focused starting point rather than dumping everyone into the
// entire network at once.

import { createClient } from "@/lib/supabase/server";
import { HomeClient } from "@/components/graph/HomeClient";

// Fetch curated entry point data server-side
async function getEntryPoints() {
  const supabase = await createClient();

  // Top entities by connection count (proxy via relationship counts)
  const { data: topEntities } = await supabase
    .from("entities")
    .select("id, name, type, description, sectors")
    .order("name")
    .limit(500);

  // Count relationships per entity
  const { data: relationships } = await supabase
    .from("relationships")
    .select("source_entity_id, target_entity_id");

  const degreeMap = new Map<string, number>();
  for (const r of relationships ?? []) {
    degreeMap.set(r.source_entity_id, (degreeMap.get(r.source_entity_id) || 0) + 1);
    if (r.target_entity_id) {
      degreeMap.set(r.target_entity_id, (degreeMap.get(r.target_entity_id) || 0) + 1);
    }
  }

  // Top connected entities
  const entitiesWithDegree = (topEntities ?? []).map((e) => ({
    ...e,
    degree: degreeMap.get(e.id) || 0,
  }));
  const topConnected = entitiesWithDegree
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 6);

  // Policy outcomes
  const { data: outcomes } = await supabase
    .from("policy_outcomes")
    .select("id, title, type, status, sectors")
    .order("title")
    .limit(50);

  // Count votes per bill
  const { data: voteCounts } = await supabase
    .from("votes")
    .select("outcome_id");

  const voteCountMap = new Map<string, number>();
  for (const v of voteCounts ?? []) {
    voteCountMap.set(v.outcome_id, (voteCountMap.get(v.outcome_id) || 0) + 1);
  }

  const billsWithVotes = (outcomes ?? [])
    .map((o) => ({ ...o, voteCount: voteCountMap.get(o.id) || 0 }))
    .filter((o) => o.voteCount > 0)
    .sort((a, b) => b.voteCount - a.voteCount)
    .slice(0, 6);

  // FARA stats
  const { data: faraEntities } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .contains("sectors", ["fara"])
    .limit(1000);

  const countryCount = new Map<string, number>();
  for (const e of faraEntities ?? []) {
    const country = (e.metadata as Record<string, unknown>)?.country as string || "Unknown";
    countryCount.set(country, (countryCount.get(country) || 0) + 1);
  }
  const topCountries = Array.from(countryCount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([country, count]) => ({ country, count }));

  return {
    topConnected,
    billsWithVotes,
    topCountries,
    totalEntities: topEntities?.length ?? 0,
    totalOutcomes: outcomes?.length ?? 0,
    totalFara: faraEntities?.length ?? 0,
  };
}

export default async function HomePage() {
  const entryPoints = await getEntryPoints();

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Influence Map</h1>
      <p className="text-slate-600 mb-6">
        Track money, votes, and foreign influence across U.S. politics.
        Search for any entity, explore curated starting points below, or
        open the full network graph.
      </p>
      <HomeClient entryPoints={entryPoints} />
    </div>
  );
}
