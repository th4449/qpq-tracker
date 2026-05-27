// src/app/sectors/page.tsx
// Sector browsing page — shows each tracked industry with entity counts,
// key players, policy outcomes, and links to filtered views.
//
// All heavy aggregation is pushed to database RPC functions so the page
// loads in < 1 second regardless of table size. Previously this page
// fetched ALL entities (177K), ALL relationships (113K), and ALL donations
// (507K) and aggregated in JS, which caused Vercel serverless timeouts.

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";

// Force dynamic rendering so every request gets fresh data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sectors",
  description:
    "Browse the PurchasingPolicy.org by industry sector — crypto, Israel lobby, energy, defense, pharmaceuticals, and more.",
};

// Sector definitions with display metadata
const SECTOR_DEFS: {
  slug: string;
  name: string;
  color: string;
  bgColor: string;
  borderColor: string;
  description: string;
  icon: string;
}[] = [
  {
    slug: "crypto",
    name: "Crypto / Digital Assets",
    color: "text-amber-700",
    bgColor: "bg-amber-50",
    borderColor: "border-amber-200",
    description:
      "Cryptocurrency exchanges, blockchain companies, and their PACs spending to shape digital asset regulation. Includes Fairshake, Defend American Jobs, and Protect Progress super PACs.",
    icon: "₿",
  },
  {
    slug: "israel_lobby",
    name: "Israel Lobby",
    color: "text-blue-700",
    bgColor: "bg-blue-50",
    borderColor: "border-blue-200",
    description:
      "PACs, lobbying organizations, and think tanks that advocate for strong US-Israel relations and influence Middle East policy. Includes AIPAC, United Democracy Project, DMFI, and J Street.",
    icon: "✡",
  },
  {
    slug: "energy_fossil_fuels",
    name: "Energy / Fossil Fuels",
    color: "text-stone-700",
    bgColor: "bg-stone-50",
    borderColor: "border-stone-200",
    description:
      "Oil, gas, coal, and petrochemical companies, trade associations like the American Petroleum Institute, and their PACs lobbying to protect fossil fuel interests and oppose climate regulations.",
    icon: "⛽",
  },
  {
    slug: "defense",
    name: "Defense / Military-Industrial",
    color: "text-[#10132A]",
    bgColor: "bg-[#F5F7FA]",
    borderColor: "border-[#D9DEE4]",
    description:
      "The largest weapons manufacturers, their PACs, and the revolving door between the Pentagon and defense contractors. Includes Lockheed Martin, RTX (Raytheon), Northrop Grumman, Boeing, and General Dynamics.",
    icon: "🛡",
  },
  {
    slug: "pharmaceuticals",
    name: "Pharmaceuticals",
    color: "text-emerald-700",
    bgColor: "bg-emerald-50",
    borderColor: "border-emerald-200",
    description:
      "Drug manufacturers, biotech companies, PhRMA, and their PACs fighting to protect pricing power and patent exclusivity while opposing Medicare drug price negotiation.",
    icon: "💊",
  },
  {
    slug: "insider_trading",
    name: "Stock Trading / Insider",
    color: "text-red-700",
    bgColor: "bg-red-50",
    borderColor: "border-red-200",
    description:
      "Members of Congress and their stock trades, tracked from mandatory financial disclosures. Highlights potential conflicts of interest between legislative actions and personal investments.",
    icon: "📈",
  },
  {
    slug: "fara",
    name: "Foreign Influence (FARA)",
    color: "text-purple-700",
    bgColor: "bg-purple-50",
    borderColor: "border-purple-200",
    description:
      "Foreign governments and entities that hire American lobbyists to influence US policy, as disclosed under the Foreign Agents Registration Act. Tracks who is paying, who is lobbying, and for which countries.",
    icon: "🌐",
  },
  {
    slug: "think_tanks",
    name: "Think Tanks",
    color: "text-teal-700",
    bgColor: "bg-teal-50",
    borderColor: "border-teal-200",
    description:
      "Policy research organizations funded by corporations and billionaires that produce research shaping legislation and regulation. Tracks the influence chain from donor to think tank to publication to policy outcome.",
    icon: "🏛",
  },
  {
    slug: "tech_ai",
    name: "Tech / AI",
    color: "text-cyan-700",
    bgColor: "bg-cyan-50",
    borderColor: "border-cyan-200",
    description:
      "Big Tech companies, their PACs, and trade associations lobbying on antitrust, AI regulation, Section 230, and data privacy. Includes Google, Meta, Microsoft, Amazon, Apple, and industry groups like CCIA and TechNet.",
    icon: "🤖",
  },
  {
    slug: "finance_banking",
    name: "Finance / Banking",
    color: "text-indigo-700",
    bgColor: "bg-indigo-50",
    borderColor: "border-indigo-200",
    description:
      "Major banks, Wall Street firms, and their PACs working to shape financial regulation, consumer protections, and banking oversight. Includes JPMorgan, Goldman Sachs, Citigroup, and trade groups like ABA and SIFMA.",
    icon: "🏦",
  },
  {
    slug: "sugar",
    name: "Sugar",
    color: "text-pink-700",
    bgColor: "bg-pink-50",
    borderColor: "border-pink-200",
    description:
      "Sugar producers, processors, and their PACs that lobby to maintain import quotas, tariffs, and price supports that cost American consumers billions. Includes the Fanjul family, American Sugar Alliance, and Florida Crystals.",
    icon: "🍬",
  },
  {
    slug: "corn",
    name: "Corn / Ethanol",
    color: "text-yellow-700",
    bgColor: "bg-yellow-50",
    borderColor: "border-yellow-200",
    description:
      "Corn growers, ethanol producers, agribusiness giants, and their PACs lobbying to protect the Renewable Fuel Standard, crop subsidies, and farm bill spending. Includes ADM, Deere, NCGA, and the Renewable Fuels Association.",
    icon: "🌽",
  },
  {
    slug: "utilities",
    name: "Electric Utilities",
    color: "text-sky-700",
    bgColor: "bg-sky-50",
    borderColor: "border-sky-200",
    description:
      "Investor-owned electric utilities and their PACs influencing energy regulation, rate structures, grid policy, and clean energy mandates. Includes Duke Energy, Southern Company, NextEra, Dominion, and the Edison Electric Institute.",
    icon: "⚡",
  },
  {
    slug: "insurance",
    name: "Insurance / Health Plans",
    color: "text-rose-700",
    bgColor: "bg-rose-50",
    borderColor: "border-rose-200",
    description:
      "Health insurers, property/casualty carriers, and their PACs lobbying on healthcare policy, ACA provisions, prior authorization rules, and antitrust exemptions. Includes UnitedHealth, Cigna, BCBSA, AHIP, and MetLife.",
    icon: "🏥",
  },
];

// Entity type display labels
function typeLabel(type: string): string {
  const labels: Record<string, string> = {
    person: "People",
    pac: "PACs",
    organization: "Organizations",
    industry: "Industries",
    government_body: "Government Bodies",
    think_tank: "Think Tanks",
    country: "Countries",
  };
  return labels[type] || type;
}

// Color classes for entity type badges
function typeBadgeClass(type: string): string {
  const classes: Record<string, string> = {
    person: "bg-blue-100 text-blue-700",
    pac: "bg-orange-100 text-orange-700",
    organization: "bg-green-100 text-green-700",
    industry: "bg-[#F5F7FA] text-[#10132A]",
    think_tank: "bg-purple-100 text-purple-700",
    government_body: "bg-red-100 text-red-700",
    country: "bg-indigo-100 text-indigo-700",
  };
  return classes[type] || "bg-gray-100 text-gray-700";
}

type SectorTopEntity = {
  entity_id: string;
  entity_name: string;
  entity_type: string;
  entity_description: string | null;
  degree: number;
  total_donations: number;
};

export default async function SectorsPage() {
  const supabase = createServiceClient();

  // Fetch sector summary stats from the database RPC function
  const { data: sectorStats } = await supabase.rpc("get_sector_summary");

  // Build a map of sector → stats for quick lookup
  const statsMap = new Map<string, { entity_count: number; outcome_count: number; total_donations: number; total_connections: number }>();
  for (const row of sectorStats ?? []) {
    statsMap.set(row.sector, {
      entity_count: Number(row.entity_count),
      outcome_count: Number(row.outcome_count),
      total_donations: Number(row.total_donations),
      total_connections: Number(row.total_connections),
    });
  }

  // Fetch top entities and outcomes per sector in parallel
  const sectorSlugs = SECTOR_DEFS.map((d) => d.slug);

  const [topEntitiesResults, outcomesResults, typeCountsResults] = await Promise.all([
    // Top 5 entities per sector
    Promise.all(
      sectorSlugs.map((slug) =>
        supabase.rpc("get_sector_top_entities", { sector_slug: slug, n: 5 })
      )
    ),
    // Top 3 outcomes per sector (lightweight query with limit)
    Promise.all(
      sectorSlugs.map((slug) =>
        supabase
          .from("policy_outcomes")
          .select("id, title, type, status, sectors")
          .contains("sectors", [slug])
          .order("title")
          .limit(3)
      )
    ),
    // Entity type breakdown per sector (lightweight: just type + count)
    Promise.all(
      sectorSlugs.map((slug) =>
        supabase
          .from("entities")
          .select("type")
          .contains("sectors", [slug])
          .limit(10000)
      )
    ),
  ]);

  // Build sector data
  const sectorData = SECTOR_DEFS.map((def, i) => {
    const stats = statsMap.get(def.slug) || { entity_count: 0, outcome_count: 0, total_donations: 0, total_connections: 0 };
    const topEntities: SectorTopEntity[] = (topEntitiesResults[i].data ?? []) as SectorTopEntity[];
    const outcomes = outcomesResults[i].data ?? [];

    // Count by entity type
    const typeCounts: Record<string, number> = {};
    for (const e of typeCountsResults[i].data ?? []) {
      typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
    }

    return {
      ...def,
      totalEntities: stats.entity_count,
      totalOutcomes: stats.outcome_count,
      sectorDonationTotal: stats.total_donations,
      sectorConnectionTotal: stats.total_connections,
      typeCounts,
      topEntities,
      outcomes: outcomes.slice(0, 3),
    };
  });

  return (
    <div className="max-w-5xl">
      {/* Page header */}
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
        Industries
      </h1>
      <p className="text-[13px] text-[#64748B] mb-8 max-w-2xl">
        The PurchasingPolicy.org organizes influence networks by industry sector. Each
        sector maps the full chain from companies and trade associations to
        PACs, political donations, individual recipients, and the policy
        outcomes they shape.
      </p>

      {/* Sector cards */}
      <div className="space-y-6">
        {sectorData.map((sector) => (
          <div
            key={sector.slug}
            className={`border ${sector.borderColor} rounded-lg overflow-hidden`}
          >
            {/* Sector header */}
            <div className={`${sector.bgColor} px-6 py-4`}>
              <div className="flex items-center gap-3">
                <span className="text-2xl">{sector.icon}</span>
                <div>
                  <h2
                    className={`text-[17px] font-semibold ${sector.color}`}
                  >
                    {sector.name}
                  </h2>
                  <p className="text-[12px] text-[#64748B] mt-0.5">
                    {sector.totalEntities} entities &middot;{" "}
                    {sector.sectorConnectionTotal.toLocaleString()} connections &middot;{" "}
                    {sector.totalOutcomes} policy outcomes
                    {sector.sectorDonationTotal > 0 && (
                      <>
                        {" "}&middot;{" "}
                        <span title="Sum of donations from sector-tagged donors plus donations to sector-tagged recipients across all of QPQ-tracked data. May undercount the FEC cycle totals for individual sector PACs.">
                          {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, notation: "compact" }).format(sector.sectorDonationTotal)} tracked
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <p className="text-[13px] text-[#10132A]/80 mt-3 leading-relaxed">
                {sector.description}
              </p>
            </div>

            {/* Sector body */}
            <div className="px-6 py-4 bg-white">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Left column — entity type breakdown + top entities */}
                <div>
                  {/* Type breakdown pills */}
                  <p className="text-[11px] font-medium text-[#1A3656] uppercase tracking-wider mb-2">
                    Entity breakdown
                  </p>
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {Object.entries(sector.typeCounts)
                      .sort((a, b) => b[1] - a[1])
                      .map(([type, count]) => (
                        <span
                          key={type}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${typeBadgeClass(type)}`}
                        >
                          {count} {typeLabel(type)}
                        </span>
                      ))}
                  </div>

                  {/* Top entities */}
                  <p className="text-[11px] font-medium text-[#1A3656] uppercase tracking-wider mb-2">
                    Key players
                  </p>
                  <div className="space-y-1.5">
                    {sector.topEntities.map((entity) => (
                      <div key={entity.entity_id} className="flex items-center gap-2">
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium flex-shrink-0 ${typeBadgeClass(entity.entity_type)}`}>
                          {typeLabel(entity.entity_type).replace(/s$/, "")}
                        </span>
                        <Link
                          href={`/entity/${entity.entity_id}`}
                          className="text-[13px] text-[#2563EB] hover:text-[#1A3656] transition-colors truncate"
                        >
                          {entity.entity_name}
                        </Link>
                        <span className="text-[10px] text-[#64748B] whitespace-nowrap ml-auto">
                          {entity.degree} connections
                          {entity.total_donations > 0 && (
                            <> &middot; {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(entity.total_donations)}</>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right column — policy outcomes */}
                <div>
                  <p className="text-[11px] font-medium text-[#1A3656] uppercase tracking-wider mb-2">
                    Key policy outcomes
                  </p>
                  {sector.outcomes.length > 0 ? (
                    <div className="space-y-2">
                      {sector.outcomes.map((outcome: { id: string; title: string; type: string; status: string | null }) => (
                        <div key={outcome.id}>
                          <Link
                            href={`/bill/${outcome.id}`}
                            className="text-[13px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
                          >
                            {outcome.title}
                          </Link>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-[#64748B]">
                              {outcome.type === "legislation"
                                ? "Legislation"
                                : outcome.type === "regulation"
                                  ? "Regulation"
                                  : outcome.type === "executive_action"
                                    ? "Executive action"
                                    : outcome.type === "executive_order"
                                      ? "Executive order"
                                      : outcome.type === "court_ruling"
                                        ? "Court ruling"
                                        : outcome.type === "enforcement"
                                          ? "Enforcement"
                                          : outcome.type}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded ${
                                outcome.status === "enacted"
                                  ? "bg-green-100 text-green-700"
                                  : outcome.status === "passed"
                                    ? "bg-blue-100 text-blue-700"
                                    : outcome.status === "challenged"
                                      ? "bg-amber-100 text-amber-700"
                                      : outcome.status === "pending"
                                        ? "bg-[#F5F7FA] text-[#64748B]"
                                        : "bg-[#F5F7FA] text-[#64748B]"
                              }`}
                            >
                              {outcome.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-[#64748B] italic">
                      No policy outcomes tracked yet
                    </p>
                  )}
                </div>
              </div>

              {/* Browse link */}
              <div className="mt-4 pt-3 border-t border-[#D9DEE4] flex items-center gap-4">
                {sector.totalEntities > 0 ? (
                  <>
                    <Link
                      href={`/industries/${sector.slug}`}
                      className="text-[12px] font-medium text-[#7A1D1D] hover:text-[#9C2424] transition-colors"
                    >
                      Open {sector.name} influence map →
                    </Link>
                    <Link
                      href={`/search?sector=${sector.slug}`}
                      className="text-[12px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
                    >
                      Browse all {sector.totalEntities} entities
                    </Link>
                  </>
                ) : (
                  <span className="text-[12px] text-[#94A3B8] italic">
                    Data collection in progress — check back soon
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
