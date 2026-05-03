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
import { ElectionSankeyView } from "@/components/graph/ElectionSankeyView";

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
    .select("id", { count: "exact", head: true })
    .neq("type", "government_contract");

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
      {/* Hero section — warmer gradient with inviting design */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-12 pb-10"
        style={{
          background: "linear-gradient(160deg, #111827 0%, #1E293B 50%, #1A2744 100%)",
        }}
      >
        <div className="max-w-[1200px] mx-auto text-center">
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.15em] font-semibold mb-3">
            An Anti-Corruption Action Project
          </div>
          <h1 className="text-[30px] sm:text-[42px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Quid Pro Quo Tracker <span className="text-[16px] sm:text-[20px] font-medium text-amber-400 align-super">BETA</span>
          </h1>
          <p className="text-[16px] text-slate-300/80 mb-8 max-w-lg mx-auto leading-relaxed">
            Follow the money from special interests to policy outcomes.
            Search any entity, donor, PAC, or bill.
          </p>

          {/* Live autocomplete search */}
          <div className="mb-8">
            <HomeSearch />
          </div>

          {/* Stats bar — softer rounded cards with warmer highlights */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 max-w-4xl mx-auto">
            {[
              { n: entryPoints.totalEntities, label: "Tracked entities", color: "#3B82F6" },
              { n: entryPoints.totalRelationships, label: "Connections", color: "#8B5CF6" },
              { n: entryPoints.totalOutcomes, label: "Policy outcomes", color: "#EC4899" },
              { n: entryPoints.totalDonations, label: "Donations", color: "#10B981" },
              { n: entryPoints.totalVotes, label: "Recorded votes", color: "#F59E0B" },
              { n: entryPoints.totalFara, label: "FARA filings", color: "#EF4444" },
            ].map((s) => (
              <div
                key={s.label}
                className="py-3.5 px-3 text-center rounded-xl transition-all duration-200 hover:scale-105 hover:shadow-lg cursor-default"
                style={{ background: "rgba(255,255,255,0.06)", borderTop: `2px solid ${s.color}40` }}
              >
                <div className="text-[22px] font-bold tracking-tight text-white leading-none">
                  {s.n.toLocaleString()}
                </div>
                <div className="text-[9px] text-white/50 mt-1.5 uppercase tracking-[0.1em] font-medium">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Primary visualization — Election Outcomes */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F5F7FA" }}>
        <div className="max-w-[1400px] mx-auto">
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-2">
            Elections
          </div>
          <h2 className="text-[22px] text-[#10132A] font-semibold mb-1 tracking-tight">
            Did Special-Interest Money Win Elections?
          </h2>
          <p className="text-[13px] text-[#64748B] mb-6 max-w-xl leading-relaxed">
            This chart traces donations from industry donors and PACs to individual
            candidates, then shows whether each candidate won or lost their race.
            Use the filters to focus on a specific industry, year, state, or office.
            Dollar amounts reflect only tracked donations from the selected industry,
            not a candidate&apos;s full campaign total.
          </p>
          <ElectionSankeyView initialSector="crypto" />
        </div>
      </div>

      {/* Secondary visualization — Money Flow Sankey */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-8"
        style={{ background: "#F0F2F5" }}
      >
        <div className="max-w-[1200px] mx-auto">
          <SankeyView initialSector="all" />
        </div>
      </div>

      {/* Data panels — curated entry points */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F5F7FA" }}>
        <div className="max-w-[1200px] mx-auto">
          <HomeClient entryPoints={entryPoints} />
        </div>
      </div>
    </div>
  );
}
