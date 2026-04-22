// src/app/page.tsx
// Home page — hero with live search, prominent influence map, curated data panels.
// Editorial transparency aesthetic — bold data, clean layout, investigative tone.

import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { HomeClient } from "@/components/graph/HomeClient";
import { HomeSearch } from "@/components/search/HomeSearch";
import { NetworkGraph } from "@/components/graph/NetworkGraph";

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
  // Use fetchAll to avoid Supabase's 1,000-row default limit.
  const { data: relationships } = await fetchAll(
    supabase.from("relationships").select("source_entity_id, target_entity_id")
  );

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
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section — dark ACA brand panel with title, search, and stats */}
      <div className="bg-[#0F1923] text-white px-4 sm:px-6 lg:px-8 pt-14 pb-10">
        <div className="max-w-[1400px] mx-auto text-center">
          <h1 className="text-[32px] sm:text-[42px] font-bold tracking-[-0.03em] leading-tight mb-2">
            Quid Pro Quo Tracker
          </h1>
          <p className="text-[17px] text-white/70 mb-8">
            Follow the Influence
          </p>

          {/* Live autocomplete search — stays on the homepage */}
          <div className="mb-10">
            <HomeSearch />
          </div>

          {/* Stats bar — key numbers beneath the search */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10 rounded-lg overflow-hidden max-w-3xl mx-auto">
            {[
              { n: entryPoints.totalEntities, label: "Tracked entities" },
              { n: entryPoints.totalRelationships, label: "Connections mapped" },
              { n: entryPoints.totalOutcomes, label: "Policy outcomes" },
              { n: entryPoints.totalFara, label: "FARA registrations" },
            ].map((s) => (
              <div key={s.label} className="bg-white/5 py-4 px-4 text-center">
                <div className="text-[26px] font-bold tracking-tight text-white leading-none">
                  {s.n.toLocaleString()}
                </div>
                <div className="text-[10px] text-[#64748B] mt-1.5 uppercase tracking-[0.08em] font-medium">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Influence Map — prominently featured full-width section */}
      <div className="bg-white border-b border-[#D9DEE4] px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[18px] font-semibold text-[#10132A]">
                Influence Map
              </h2>
              <p className="text-[13px] text-[#64748B] mt-1">
                Interactive network of donors, recipients, lobbying, legislation, and regulatory connections
              </p>
            </div>
          </div>
          <div className="min-h-[600px]">
            <NetworkGraph />
          </div>
        </div>
      </div>

      {/* Data panels — curated entry points below the influence map */}
      <div className="px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-[1400px] mx-auto">
          <HomeClient entryPoints={entryPoints} />
        </div>
      </div>
    </div>
  );
}
