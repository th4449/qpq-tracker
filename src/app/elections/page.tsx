// src/app/elections/page.tsx
// Electoral results tracking page — shows which special-interest-backed
// candidates won or lost, with Sankey visualization and summary stats.
//
// Server component fetches summary data, ElectionSankeyView handles
// interactive filtering and visualization.

import { createServiceClient } from "@/lib/supabase/server";
import { ElectionSankeyView } from "@/components/graph/ElectionSankeyView";
import Link from "next/link";
import { BackLink } from "@/components/layout/BackLink";

export const metadata = {
  title: "Election Results | PurchasingPolicy.org",
  description: "Track which special-interest-backed candidates won or lost. Follow the money from donors through PACs to election outcomes.",
};

async function getElectionSummary() {
  const supabase = createServiceClient();

  const { count: totalResults } = await supabase
    .from("election_results")
    .select("id", { count: "exact", head: true });

  const { count: totalWon } = await supabase
    .from("election_results")
    .select("id", { count: "exact", head: true })
    .eq("won", true);

  const { data: yearRows } = await supabase
    .from("election_results")
    .select("election_year")
    .order("election_year", { ascending: false });

  const years = Array.from(new Set((yearRows || []).map((r) => r.election_year)));

  const { data: stateRows } = await supabase
    .from("election_results")
    .select("state")
    .order("state");

  const states = Array.from(new Set((stateRows || []).map((r) => r.state)));

  // Top funded winners
  const { data: topFunded } = await supabase
    .from("election_results")
    .select("candidate_entity_id, election_year, office, state, party, total_raised, total_pac_money, won")
    .eq("won", true)
    .not("total_raised", "is", null)
    .order("total_raised", { ascending: false })
    .limit(10);

  // Get entity names for top funded
  const entityIds = (topFunded || []).map((r) => r.candidate_entity_id);
  const { data: entityNames } = await supabase
    .from("entities")
    .select("id, name")
    .in("id", entityIds);

  const nameMap = new Map((entityNames || []).map((e) => [e.id, e.name]));

  const topFundedWithNames = (topFunded || []).map((r) => ({
    ...r,
    name: nameMap.get(r.candidate_entity_id) || "Unknown",
  }));

  return {
    totalResults: totalResults || 0,
    totalWon: totalWon || 0,
    totalLost: (totalResults || 0) - (totalWon || 0),
    years,
    states,
    topFunded: topFundedWithNames,
  };
}

export default async function ElectionsPage() {
  const summary = await getElectionSummary();

  const fmtDollar = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{
          background: "linear-gradient(135deg, #0B1420 0%, #0F1923 40%, #162436 100%)",
        }}
      >
        <div className="max-w-[1400px] mx-auto">
          <BackLink href="/" label="Back to Home" />
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-3">
            Electoral Outcomes
          </div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Follow the Money to the Ballot Box
          </h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            Which candidates backed by special interests won their races? Trace the flow from
            donors and PACs through to election day outcomes.
          </p>

          {/* Stats bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden max-w-3xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {[
              { n: summary.totalResults, label: "Races Tracked" },
              { n: summary.totalWon, label: "Winners" },
              { n: summary.totalLost, label: "Losers" },
              { n: summary.years.length, label: "Election Cycles" },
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

      {/* Main content */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "linear-gradient(180deg, #F0F2F5 0%, #F5F7FA 100%)" }}>
        <div className="max-w-[1400px] mx-auto">
          {/* Primary Sankey visualization */}
          <div className="mb-10">
            <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-2">
              Interactive
            </div>
            <h2 className="text-[22px] text-[#10132A] font-semibold mb-1 tracking-tight">
              Money Flow to Election Outcomes
            </h2>
            <p className="text-[13px] text-[#64748B] mb-6 max-w-lg">
              Visualize how donor money flows through PACs to candidates, and whether those candidates won or lost.
            </p>
            <ElectionSankeyView initialSector="crypto" />
          </div>

          {/* Top funded winners table */}
          {summary.topFunded.length > 0 && (
            <section className="bg-white/80 backdrop-blur-sm border border-[#D9DEE4]/60 rounded-2xl overflow-hidden shadow-sm mb-8">
              <div className="px-5 pt-4 pb-3 border-b border-[#D9DEE4]/40 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
                <h2 className="text-[11px] font-semibold text-white/90 uppercase tracking-[0.08em]">
                  Top Funded Winners
                </h2>
              </div>
              <div className="px-5 py-3">
                <ul className="space-y-2">
                  {summary.topFunded.map((r, i) => (
                    <li key={r.candidate_entity_id + r.election_year} className="flex items-center gap-3 text-[13px]">
                      <span className="text-[11px] text-[#D9DEE4] font-mono w-4 text-right flex-shrink-0">
                        {i + 1}
                      </span>
                      <span
                        className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                        style={{
                          backgroundColor: r.party === "D" ? "#2563EB" : r.party === "R" ? "#DC2626" : "#7C3AED",
                        }}
                      />
                      <Link
                        href={`/entity/${r.candidate_entity_id}`}
                        className="text-[#10132A] hover:text-[#2563EB] truncate transition-colors"
                      >
                        {r.name}
                      </Link>
                      <span className="text-[10px] text-[#64748B] flex-shrink-0 font-medium">
                        {r.party} · {r.state} · {r.election_year}
                      </span>
                      <span className="text-[11px] text-[#16A34A] ml-auto flex-shrink-0 font-mono font-medium">
                        {fmtDollar(Number(r.total_raised || 0))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
