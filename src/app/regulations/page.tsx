// src/app/regulations/page.tsx
//
// Regulation Cost Tracker — Phase 3 page showing the most-lobbied
// regulations with estimated costs, lobbying connections, and sector
// breakdowns. This is the public-facing answer to "how much are
// industry-pushed regulations costing Americans?"

import type { Metadata } from "next";
import Link from "next/link";
import {
  getMostLobbiedRegulations,
  getSectorCostSummaries,
} from "@/lib/queries/regulation-costs";

export const metadata: Metadata = {
  title: "Regulation Cost Tracker | PurchasingPolicy.org",
  description:
    "Track the cost of industry-lobbied federal regulations. See who lobbied, how much they spent, and what it costs Americans.",
};

function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  if (n === 0) return "$0";
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

const SECTOR_LABELS: Record<string, string> = {
  defense: "Defense",
  energy_fossil_fuels: "Energy / Fossil Fuels",
  pharmaceuticals: "Pharmaceuticals",
  finance_banking: "Finance / Banking",
  insurance: "Insurance",
  tech_ai: "Tech / AI",
  crypto: "Crypto",
  utilities: "Utilities",
  sugar: "Sugar",
  corn: "Corn / Ethanol",
  agriculture: "Agriculture",
  housing: "Housing",
  immigration: "Immigration",
  labor: "Labor",
  environment: "Environment",
  israel_lobby: "Israel Lobby",
  fara: "Foreign Agents",
  trump_inc: "Trump Inc.",
};

const ACTION_COLORS: Record<string, string> = {
  proposed: "bg-blue-100 text-blue-800",
  finalized: "bg-green-100 text-green-800",
  withdrawn: "bg-amber-100 text-amber-800",
  repealed: "bg-red-100 text-red-800",
  amended: "bg-stone-100 text-stone-700",
  executive_action: "bg-purple-100 text-purple-800",
};

export default async function RegulationCostPage() {
  const [regulations, sectorSummaries] = await Promise.all([
    getMostLobbiedRegulations(30),
    getSectorCostSummaries(),
  ]);

  const totalLobbyDollars = sectorSummaries.reduce(
    (s, sec) => s + sec.totalLobbyingDollars,
    0,
  );
  const totalRegulations = sectorSummaries.reduce(
    (s, sec) => s + sec.regulationCount,
    0,
  );
  const totalSignificant = sectorSummaries.reduce(
    (s, sec) => s + sec.significantCount,
    0,
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <Link
        href="/"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-4 inline-block transition-colors"
      >
        &larr; Back to Influence Map
      </Link>

      {/* Hero */}
      <div
        className="rounded-xl overflow-hidden mb-10 px-6 sm:px-10 py-8 sm:py-12"
        style={{
          background:
            "linear-gradient(135deg, #1F1410 0%, #3A1510 50%, #1F1410 100%)",
        }}
      >
        <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#D4A574] mb-2">
          Regulation Cost Tracker
        </div>
        <h1
          className="text-[28px] sm:text-[38px] tracking-[-0.02em] text-white leading-[1.15] mb-4"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          How much do industry-lobbied regulations cost?
        </h1>
        <p className="text-[15px] text-white/70 max-w-2xl leading-relaxed mb-8">
          Industries spend billions lobbying federal agencies to shape
          regulations. We track which companies and trade groups lobbied
          for each rule, how much they spent, and — where available — the
          estimated cost of the regulation to consumers and businesses.
        </p>

        {/* Summary stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div
              className="text-[24px] sm:text-[30px] tabular-nums text-[#D4A574] leading-none"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              {fmtDollar(totalLobbyDollars)}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Tracked lobbying spend
            </div>
          </div>
          <div>
            <div
              className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              {totalRegulations.toLocaleString()}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Regulations tracked
            </div>
          </div>
          <div>
            <div
              className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              {totalSignificant}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Economically significant
            </div>
          </div>
          <div>
            <div
              className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              {regulations.length}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              With lobbying positions
            </div>
          </div>
        </div>
      </div>

      {/* Sector breakdown */}
      {sectorSummaries.length > 0 && (
        <section className="mb-10">
          <h2
            className="text-[22px] tracking-[-0.015em] text-[#1F1A17] mb-5"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            Lobbying spend by sector
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sectorSummaries
              .filter((s) => s.totalLobbyingDollars > 0)
              .slice(0, 12)
              .map((s) => (
                <Link
                  key={s.sector}
                  href={`/industries/${s.sector}`}
                  className="block rounded-lg border border-[#8B2D1B]/12 bg-[#FBF7EF] px-5 py-4 hover:border-[#8B2D1B]/30 transition-colors"
                >
                  <div className="text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B] font-semibold mb-1">
                    {SECTOR_LABELS[s.sector] ?? s.sector}
                  </div>
                  <div
                    className="text-[22px] tabular-nums text-[#6B1A1A] leading-none mb-2"
                    style={{
                      fontFamily: "'Instrument Serif', Georgia, serif",
                    }}
                  >
                    {fmtDollar(s.totalLobbyingDollars)}
                  </div>
                  <div className="text-[11px] text-[#3A3530]/70">
                    {s.regulationCount.toLocaleString()} regulations
                    {s.significantCount > 0 &&
                      ` · ${s.significantCount} economically significant`}
                  </div>
                </Link>
              ))}
          </div>
        </section>
      )}

      {/* Most-lobbied regulations */}
      <section>
        <h2
          className="text-[22px] tracking-[-0.015em] text-[#1F1A17] mb-2"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          Most-lobbied regulations
        </h2>
        <p className="text-[13px] text-[#64748B] mb-6">
          Federal regulations ranked by the number of entities that
          took a lobbying or advocacy position. Click any regulation to
          see the full position breakdown.
        </p>

        <div className="space-y-4">
          {regulations.map((reg) => (
            <Link
              key={reg.id}
              href={`/bill/${reg.id}`}
              className="block rounded-lg border border-[#D9DEE4] bg-white px-5 py-4 hover:border-[#8B2D1B]/30 hover:shadow-sm transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    {reg.ruleAction && (
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${ACTION_COLORS[reg.ruleAction] ?? "bg-stone-100 text-stone-700"}`}
                      >
                        {reg.ruleAction.replace(/_/g, " ")}
                      </span>
                    )}
                    {reg.isSignificant && (
                      <span className="text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-red-50 text-red-700">
                        Economically significant
                      </span>
                    )}
                    {reg.sectors.map((s) => (
                      <span
                        key={s}
                        className="text-[9px] px-2 py-0.5 rounded bg-[#F5F7FA] text-[#64748B]"
                      >
                        {SECTOR_LABELS[s] ?? s}
                      </span>
                    ))}
                  </div>
                  <h3 className="text-[15px] text-[#1F1A17] leading-snug mb-2">
                    {reg.title.length > 120
                      ? reg.title.slice(0, 120) + "…"
                      : reg.title}
                  </h3>

                  {/* Who lobbied */}
                  <div className="flex flex-wrap gap-1.5">
                    {reg.lobbyingPositions.slice(0, 5).map((p) => (
                      <span
                        key={p.entityId}
                        className="text-[10px] px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B]"
                      >
                        {p.entityName.length > 30
                          ? p.entityName.slice(0, 30) + "…"
                          : p.entityName}
                      </span>
                    ))}
                    {reg.positionCount > 5 && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#F5F7FA] text-[#64748B]">
                        +{reg.positionCount - 5} more
                      </span>
                    )}
                  </div>
                </div>

                {/* Right side stats */}
                <div className="text-right flex-shrink-0">
                  {reg.estimatedCost != null && reg.estimatedCost > 0 && (
                    <div className="mb-2">
                      <div
                        className="text-[20px] tabular-nums text-[#6B1A1A] leading-none"
                        style={{
                          fontFamily:
                            "'Instrument Serif', Georgia, serif",
                        }}
                      >
                        {fmtDollar(reg.estimatedCost)}
                      </div>
                      <div className="text-[9px] text-[#8B2D1B]/60 uppercase tracking-wide mt-0.5">
                        Est. {reg.costContext === "benefit"
                          ? "benefit"
                          : reg.costContext === "cost"
                          ? "annual cost"
                          : "impact"}
                      </div>
                    </div>
                  )}
                  <div className="text-[11px] text-[#64748B]">
                    {reg.positionCount} position
                    {reg.positionCount === 1 ? "" : "s"}
                  </div>
                  {reg.lobbyingDollars > 0 && (
                    <div className="text-[11px] text-[#8B2D1B]">
                      {fmtDollar(reg.lobbyingDollars)} lobbying
                    </div>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Methodology footer */}
      <div className="mt-12 pt-6 border-t border-[#D9DEE4] text-[11px] text-[#64748B] leading-relaxed max-w-3xl">
        <p className="mb-2">
          Lobbying data from Senate LDA filings. Cost estimates are
          parsed from Federal Register rule abstracts and represent the
          figures cited by the issuing agency, not independent
          calculations. &quot;Economically significant&quot; means the
          rule has an estimated annual effect on the economy of $100
          million or more, as designated under Executive Order 12866.
          Lobbying dollar amounts are the total reported by each client
          across all their LDA filings, not the amount spent
          specifically on the listed regulation.
        </p>
        <p>
          Sources include{" "}
          <a
            href="https://lda.senate.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            Senate LDA
          </a>
          ,{" "}
          <a
            href="https://www.federalregister.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            Federal Register
          </a>
          , and{" "}
          <a
            href="https://www.reginfo.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            OIRA RegInfo
          </a>
          .
        </p>
      </div>
    </div>
  );
}
