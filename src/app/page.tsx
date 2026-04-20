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

  // Get real total counts using Supabase head:true count queries
  // (these return only the count, not the rows, so they are fast)
  const { count: totalEntities } = await supabase
    .from("entities")
    .select("id", { count: "exact", head: true });

  const { count: totalOutcomes } = await supabase
    .from("policy_outcomes")
    .select("id", { count: "exact", head: true });

  const { count: totalFara } = await supabase
    .from("entities")
    .select("id", { count: "exact", head: true })
    .contains("sectors", ["fara"]);

  // Find the most-connected entities by counting relationships directly.
  // We pull all relationship pairs, tally degrees, then fetch the top
  // entity details in a second query. This avoids the old bug where
  // only the first 500 alphabetical entities were considered.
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

  // Sort all entity IDs by degree and take top 12 (fetch a few extra
  // in case some IDs were deleted from the entities table)
  const topIds = Array.from(degreeMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([id]) => id);

  const { data: topEntityRows } = await supabase
    .from("entities")
    .select("id, name, type, description, sectors")
    .in("id", topIds);

  // Re-attach degree and sort for display
  const topConnected = (topEntityRows ?? [])
    .map((e) => ({ ...e, degree: degreeMap.get(e.id) || 0 }))
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 6);

  // Policy outcomes with vote counts
  const { data: outcomes } = await supabase
    .from("policy_outcomes")
    .select("id, title, type, status, sectors")
    .order("title")
    .limit(100);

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

  // FARA stats — country breakdown for display
  const { data: faraEntities } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .contains("sectors", ["fara"])
    .limit(2000);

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
    totalEntities: totalEntities ?? 0,
    totalOutcomes: totalOutcomes ?? 0,
    totalFara: totalFara ?? 0,
  };
}

export default async function HomePage() {
  const entryPoints = await getEntryPoints();

  return (
    <div>
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900 mb-1">Influence Map</h1>
      <p className="text-[15px] text-slate-500 mb-8 max-w-2xl leading-relaxed">
        Tracking money, votes, regulatory capture, and foreign influence across
        U.S. politics. An open-source investigative database by the Dekleptocracy Alliance.
      </p>
      <HomeClient entryPoints={entryPoints} />
    </div>
  );
}
