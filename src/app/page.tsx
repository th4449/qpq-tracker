// src/app/page.tsx
// Home page — hero with live search, prominent Sankey money flow
// visualization as the primary view, curated data panels below.
// Network graph is available via the modal popout when clicking Sankey nodes.
//
// Design: OpenSecrets-inspired — frosted glass cards, rounded corners,
// subtle animations, data-dense but elegant.

import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { HomeClient } from "@/components/graph/HomeClient";
import { HomeSearch } from "@/components/search/HomeSearch";
import { SankeyView } from "@/components/graph/SankeyView";

// Fetch curated entry point data server-side
async function getEntryPoints() {
  const supabase = await createClient();

  // Get real total counts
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

  const { count: totalDonations } = await supabase
    .from("donations")
    .select("id", { count: "exact", head: true });

  const { count: totalVotes } = await supabase
    .from("votes")
    .select("id", { count: "exact", head: true });

  // Most-connected entities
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

  const topIds = Array.from(degreeMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id]) => id);

  const { data: topEntityRows } = await supabase
    .from("entities")
    .select("id, name, type, description, sectors")
    .in("id", topIds);

  const allTopEntities = (topEntityRows ?? [])
    .map((e) => ({ ...e, degree: degreeMap.get(e.id) || 0 }))
    .sort((a, b) => b.degree - a.degree);

  const topConnected = allTopEntities
    .filter((e) => e.type !== "government_body")
    .slice(0, 8);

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

  // FARA stats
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
    totalDonations: totalDonations ?? 0,
    totalVotes: totalVotes ?? 0,
  };
}

export default async function HomePage() {
  const entryPoints = await getEntryPoints();

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section — dark panel with title, subtitle, and search */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-14"
        style={{
          background: "linear-gradient(135deg, #0B1420 0%, #0F1923 40%, #162436 100%)",
        }}
      >
        <div className="max-w-[1400px] mx-auto text-center">
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.15em] font-semibold mb-3 animate-fadeIn">
            An Anti-Corruption Action Project
          </div>
          <h1 className="text-[34px] sm:text-[46px] font-bold tracking-[-0.03em] leading-tight mb-2">
            Quid Pro Quo Tracker
          </h1>
          <p className="text-[17px] text-white/55 mb-8 max-w-xl mx-auto">
            Follow the money from special interests to policy outcomes.
            Search any entity, donor, PAC, or bill.
          </p>

          {/* Live autocomplete search */}
          <div className="mb-10">
            <HomeSearch />
          </div>

          {/* Stats bar — frosted glass cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px rounded-2xl overflow-hidden max-w-5xl mx-auto"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {[
              { n: entryPoints.totalEntities, label: "Tracked entities" },
              { n: entryPoints.totalRelationships, label: "Connections" },
              { n: entryPoints.totalOutcomes, label: "Policy outcomes" },
              { n: entryPoints.totalDonations, label: "Donations" },
              { n: entryPoints.totalVotes, label: "Recorded votes" },
              { n: entryPoints.totalFara, label: "FARA filings" },
            ].map((s) => (
              <div
                key={s.label}
                className="py-4 px-3 text-center transition-colors hover:bg-white/5"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <div className="text-[24px] font-bold tracking-tight text-white leading-none">
                  {s.n.toLocaleString()}
                </div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Primary visualization — Sankey "Follow the Money" — HERO POSITION */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-10"
        style={{ background: "linear-gradient(180deg, #EAECF0 0%, #F5F7FA 100%)" }}
      >
        <div className="max-w-[1400px] mx-auto">
          <SankeyView initialSector="all" />
        </div>
      </div>

      {/* Data panels — curated entry points */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F5F7FA" }}>
        <div className="max-w-[1400px] mx-auto">
          <HomeClient entryPoints={entryPoints} />
        </div>
      </div>
    </div>
  );
}
