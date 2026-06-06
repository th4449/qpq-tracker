// src/app/elections/page.tsx
// Elections page — shows which special-interest-backed candidates won,
// with race cards displaying the full influence chain:
// donors → candidate → election result → votes on legislation.
//
// Replaces the old Sankey-based view with a more investigative layout
// that tells the QPQ story race-by-race.

import { getElectionImpact } from "@/lib/queries/election-impact";
import { ElectionsClient } from "./ElectionsClient";
import { BackLink } from "@/components/layout/BackLink";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Election Influence | PurchasingPolicy.org",
  description:
    "Who donated to impact elections, and what policy changes resulted? Trace the full chain from donors through candidates to legislative votes.",
};

export default async function ElectionsPage() {
  // Fetch race data with the full influence chain (donors → candidate → votes)
  const data = await getElectionImpact({ limit: 100 });

  // Extract filter options from the data
  const years = data.stats.cycles.sort((a, b) => b - a);
  const stateSet = new Set<string>();
  for (const r of data.races) {
    if (r.state) stateSet.add(r.state);
  }
  const states = Array.from(stateSet).sort();

  const fmtDollar = (n: number) => {
    if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
    if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  };

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{
          background:
            "linear-gradient(135deg, #0B1420 0%, #1A1020 40%, #251525 100%)",
        }}
      >
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/" label="Back to Home" />
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-3">
            Election Influence
          </div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Who Bought the Election?
          </h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            Trace the full chain from donors through candidates to legislative
            votes. See who gave money, which candidates won or lost, and how
            PAC spending shaped election outcomes.
          </p>

          {/* Stats bar */}
          <div
            className="grid grid-cols-2 sm:grid-cols-5 gap-px rounded-2xl overflow-hidden max-w-4xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {[
              {
                n: data.stats.totalRaces.toLocaleString(),
                label: "Races tracked",
              },
              {
                n: data.stats.pacFundedWinners.toLocaleString(),
                label: "PAC-funded winners",
              },
              {
                n: data.stats.pacTargetedDefeats.toLocaleString(),
                label: "PAC-targeted defeats",
              },
              {
                n: data.stats.fullChainCandidates.toLocaleString(),
                label: "Full chain (donor to vote)",
              },
              {
                n: fmtDollar(data.stats.totalPacMoney),
                label: "Tracked PAC money",
              },
            ].map((s) => (
              <div
                key={s.label}
                className="py-4 px-3 text-center transition-colors hover:bg-white/5"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <div className="text-[22px] font-bold tracking-tight text-white leading-none">
                  {s.n}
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
      <div
        className="px-4 sm:px-6 lg:px-8 py-8"
        style={{
          background: "linear-gradient(180deg, #F0F2F5 0%, #F5F7FA 100%)",
        }}
      >
        <div className="max-w-[1200px] mx-auto">
          <div className="mb-4">
            <h2 className="text-[20px] text-[#10132A] font-semibold tracking-tight mb-1">
              Race-by-Race Influence Map
            </h2>
            <p className="text-[13px] text-[#64748B] max-w-xl">
              Each card shows one candidate and the influence chain around
              them — who donated, how much PAC money flowed, whether they won
              or lost, and how winners voted on key legislation after taking
              office.
            </p>
          </div>
          <ElectionsClient
            races={data.races}
            years={years}
            states={states}
          />
        </div>
      </div>
    </div>
  );
}
