// src/app/page.tsx
// Home page with curated entry points and the interactive network graph.
// Editorial transparency aesthetic — bold data, clean layout, investigative tone.

import { createClient } from "@/lib/supabase/server";
import { HomeClient } from "@/components/graph/HomeClient";

// Fetch curated entry point data server-side
async function getEntryPoints() {
  const supabase = await createClient();

  // Get real total counts using Supabase head:true count queries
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

  const { count: totalRelationships } = await supabase
    .from("relationships")
    .select("id", { count: "exact", head: true });

  // Find the most-connected entities by counting relationships directly.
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

  // Sort all entity IDs by degree and take top 20 (we filter agencies out client-side)
  const topIds = Array.from(degreeMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id]) => id);

  const { data: topEntityRows } = await supabase
    .from("entities")
    .select("id, name, type, description, sectors")
    .in("id", topIds);

  // Re-attach degree and sort — separate agencies from other entities
  const allTopEntities = (topEntityRows ?? [])
    .map((e) => ({ ...e, degree: degreeMap.get(e.id) || 0 }))
    .sort((a, b) => b.degree - a.degree);

  // Non-agency entities for "Most Connected"
  const topConnected = allTopEntities
    .filter((e) => e.type !== "government_body")
    .slice(0, 8);

  // Government bodies for "Tracked Agencies"
  const { data: agencyRows } = await supabase
    .from("entities")
    .select("id, name, description, sectors")
    .eq("type", "government_body")
    .order("name");

  const trackedAgencies = (agencyRows ?? []).map((a) => ({
    ...a,
    degree: degreeMap.get(a.id) || 0,
  })).sort((a, b) => b.degree - a.degree).slice(0, 8);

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
  // Exclude empty / "Unknown" from the ranked list, count them separately
  const { data: faraEntities } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .contains("sectors", ["fara"])
    .limit(5000);

  const countryCount = new Map<string, number>();
  let unknownCount = 0;
  for (const e of faraEntities ?? []) {
    const raw = (e.metadata as Record<string, unknown>)?.country as string || "";
    const country = raw.trim();
    if (!country || country.toLowerCase() === "unknown" || country === "") {
      unknownCount++;
    } else {
      countryCount.set(country, (countryCount.get(country) || 0) + 1);
    }
  }
  const topCountries = Array.from(countryCount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([country, count]) => ({ country, count }));

  return {
    topConnected,
    trackedAgencies,
    billsWithVotes,
    topCountries,
    unknownFaraCount: unknownCount,
    totalEntities: totalEntities ?? 0,
    totalOutcomes: totalOutcomes ?? 0,
    totalFara: totalFara ?? 0,
    totalRelationships: totalRelationships ?? 0,
  };
}

export default async function HomePage() {
  const entryPoints = await getEntryPoints();

  return (
    <div>
      {/* Hero section — editorial transparency style */}
      <div className="mb-10">
        <h1 className="text-[32px] font-bold tracking-[-0.03em] text-slate-900 leading-tight mb-3">
          Follow the influence.
        </h1>
        <p className="text-[16px] text-slate-500 max-w-2xl leading-relaxed">
          An open-source investigative database tracking money, votes, regulatory
          capture, and foreign influence across U.S. politics.
        </p>
        <p className="text-[13px] text-slate-400 mt-2">
          Built by the Dekleptocracy Alliance, a Texas 501(c)(4) nonprofit.
        </p>
      </div>
      <HomeClient entryPoints={entryPoints} />
    </div>
  );
}
