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
import { sectorHref } from "@/lib/sector-links";
import { createServiceClient } from "@/lib/supabase/server";
import { getIeCycleLabel } from "@/lib/queries/ie-cycles";

// Force dynamic rendering so every request gets fresh data.
// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Sectors",
  description:
    "Browse the QPQ Tracker by industry sector, including crypto, the Israel lobby, energy, defense, and pharmaceuticals.",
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
      "Cryptocurrency exchanges, blockchain companies, and their PACs, active on digital asset regulation. Includes Fairshake, Defend American Jobs, and Protect Progress super PACs.",
    icon: "₿",
  },
  {
    slug: "israel_lobby",
    name: "Israel Lobby",
    color: "text-blue-700",
    bgColor: "bg-blue-50",
    borderColor: "border-blue-200",
    description:
      "PACs, lobbying organizations, and think tanks that advocate for strong US-Israel relations. They are active on Middle East policy. Includes AIPAC, United Democracy Project, DMFI, and J Street.",
    icon: "✡",
  },
  {
    slug: "energy_fossil_fuels",
    name: "Energy / Fossil Fuels",
    color: "text-stone-700",
    bgColor: "bg-stone-50",
    borderColor: "border-stone-200",
    description:
      "Oil, gas, coal, and petrochemical companies, trade associations like the American Petroleum Institute, and their PACs. They lobby on fossil fuel policy and climate regulation.",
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
      "Drug manufacturers, biotech companies, PhRMA, and their PACs. They lobby on drug pricing, patent exclusivity, and Medicare drug price negotiation.",
    icon: "💊",
  },
  {
    slug: "insider_trading",
    name: "Stock Trading / Insider",
    color: "text-red-700",
    bgColor: "bg-red-50",
    borderColor: "border-red-200",
    description:
      "Members of Congress and their stock trades, tracked from mandatory financial disclosures. See where legislative actions and personal investments may conflict.",
    icon: "📈",
  },
  {
    slug: "fara",
    name: "Foreign Influence (FARA)",
    color: "text-purple-700",
    bgColor: "bg-purple-50",
    borderColor: "border-purple-200",
    description:
      "Foreign governments and entities that hire American lobbyists to influence US policy, as disclosed under the Foreign Agents Registration Act. See who pays, who lobbies, and for which countries.",
    icon: "🌐",
  },
  {
    slug: "think_tanks",
    name: "Think Tanks",
    color: "text-teal-700",
    bgColor: "bg-teal-50",
    borderColor: "border-teal-200",
    description:
      "Policy research organizations funded by corporations and billionaires. Their research feeds legislation and regulation. Follow the chain from donor to think tank to publication to policy outcome.",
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
      "Major banks, Wall Street firms, and their PACs, active on financial regulation, consumer protections, and banking oversight. Includes JPMorgan, Goldman Sachs, Citigroup, and trade groups like ABA and SIFMA.",
    icon: "🏦",
  },
  {
    slug: "sugar",
    name: "Sugar",
    color: "text-pink-700",
    bgColor: "bg-pink-50",
    borderColor: "border-pink-200",
    description:
      "Sugar producers, processors, and their PACs, active on import quotas, tariffs, and price supports. Those programs cost American consumers billions. Includes the Fanjul family, American Sugar Alliance, and Florida Crystals.",
    icon: "🍬",
  },
  {
    slug: "corn",
    name: "Corn / Ethanol",
    color: "text-yellow-700",
    bgColor: "bg-yellow-50",
    borderColor: "border-yellow-200",
    description:
      "Corn growers, ethanol producers, agribusiness giants, and their PACs. They lobby on the Renewable Fuel Standard, crop subsidies, and farm bill spending. Includes ADM, Deere, NCGA, and the Renewable Fuels Association.",
    icon: "🌽",
  },
  {
    slug: "utilities",
    name: "Electric Utilities",
    color: "text-sky-700",
    bgColor: "bg-sky-50",
    borderColor: "border-sky-200",
    description:
      "Investor-owned electric utilities and their PACs, active on energy regulation, rate structures, grid policy, and clean energy mandates. Includes Duke Energy, Southern Company, NextEra, Dominion, and the Edison Electric Institute.",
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
  // Set by refresh_sector_page_cache() from migration 293 onwards. Its
  // absence means the cache row still carries the pre-293 definition.
  metric?: "tracked_receipts";
};

// Extra totals that refresh_sector_page_cache() (migration 293) stores
// under type_counts._totals. Absent until the cache is refreshed under 293.
type SectorExtraTotals = {
  total_ie_support: number;
  total_ie_oppose: number;
  total_intra_sector: number;
  total_candidate_committee_receipts_excluded: number;
  definition: string;
};

const fmtCompact = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, notation: "compact" }).format(n);

// What the cached total_donations figure measures, by cache definition.
const RECEIPTS_TOOLTIP_V293 =
  "Tracked direct receipts: countable direct contributions to the sector's organizations and PACs from donors not tagged with the sector. Excludes transfers between sector members, all independent expenditures, conduit memos, self-transfers, unverified name matches, quarantined and superseded rows, and the receipts of candidate, party and leadership committees that carry a sector tag. QPQ Tracker rows only; may undercount FEC cycle totals.";
// Until refresh_sector_page_cache() runs under migration 293, the cached
// total and key players use the old definition: party committees (DCCC,
// state Democratic parties), candidate committees and government bodies
// rank as "key players" and their receipts are summed as sector money
// (pharmaceuticals showed $437.5M on 2026-10-23, almost all of it party
// and candidate committee receipts). Those figures are not rendered; the
// key-player list is filtered by the stopgap below and shown without
// amounts. Once the cache carries the v293 definition both come straight
// from SQL, where the full rule (qpq_is_campaign_committee plus
// qpq_committee_exclusions) applies.
const LEGACY_EXCLUDED_TYPES = new Set(["government_body", "legislative_body", "country"]);
const LEGACY_COMMITTEE_NAME =
  /(\bFOR (CONGRESS|SENATE|US SENATE|PRESIDENT|GOVERNOR|ALL OF US)\b|\b(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\b|CAMPAIGN COMMITTEE|CONGRESSIONAL COMMITTEE|SENATORIAL COMMITTEE|VICTORY|FRIENDS OF|MAJORITY (PAC|FUND|BUILDERS|COMMITTEE)|LEADERSHIP (PAC|FUND)|(DEMOCRATIC|REPUBLICAN) (PARTY|STATE|NATIONAL|CENTRAL|EXECUTIVE|FEDERAL)|FEDERAL ELECTIONS? COMMITTEE|^TEAM [A-Z'.]+$|GOVERNORS'? ASSOCIATION|JOINT FUNDRAISING|CHC BOLD|BLUE DOG|\b(MONTANANS|TEXANS|IOWANS|ALASKANS|NEVADANS|OHIOANS) FOR\b)/i;
// "GILLEN FOR NY", "MAGGIE FOR NH": case-sensitive so "Fund for an ..." is not caught.
const LEGACY_FOR_STATE = /\b(FOR|For) [A-Z]{2}$/;
function legacyKeyPlayer(e: SectorTopEntity): boolean {
  const name = e.entity_name || "";
  return !LEGACY_EXCLUDED_TYPES.has(e.entity_type) && !LEGACY_COMMITTEE_NAME.test(name) && !LEGACY_FOR_STATE.test(name);
}

export default async function SectorsPage() {
  const supabase = createServiceClient();

  // One query for the whole page.
  //
  // This used to call get_sector_summary() and then loop SECTOR_DEFS across
  // three more query families — get_sector_top_entities() per sector, a
  // policy_outcomes select per sector, and a select of up to 10,000 entity
  // rows per sector purely to count them by type in JS. Sixteen sectors made
  // that ~48 concurrent queries per page view, and the RPC was the expensive
  // part: it aggregated every row of `relationships` and every row of
  // `donations` before filtering to a single sector, so the per-sector cost was
  // the whole database each time. Measured at 6,479ms for the summary and
  // 7,034ms per sector; the page took 36 seconds.
  //
  // sector_page_cache (migration 130) precomputes all of it — the two heavy
  // aggregates once rather than once per sector — and is refreshed from
  // refresh_homepage_stats_cache(), so the ingest scripts and the weekly cron
  // keep it current with no change on their side.
  const { data: cacheRows, error: cacheErr } = await supabase
    .from("sector_page_cache")
    .select(
      "sector_slug, entity_count, outcome_count, total_donations, total_connections, top_entities, outcomes, type_counts",
    );

  // Throw rather than render every sector at zero: ISR would cache the
  // zeros for an hour. A thrown error keeps the last good page.
  if (cacheErr) throw new Error(`sector_page_cache read failed: ${cacheErr.message}`);

  type CacheRow = {
    sector_slug: string;
    entity_count: number;
    outcome_count: number;
    total_donations: number;
    total_connections: number;
    top_entities: SectorTopEntity[] | null;
    outcomes: { id: string; title: string; type: string; status: string | null }[] | null;
    type_counts: Record<string, number> | null;
  };

  const cacheMap = new Map<string, CacheRow>();
  for (const row of (cacheRows ?? []) as CacheRow[]) {
    cacheMap.set(row.sector_slug, row);
  }

  // Build sector data
  const sectorData = SECTOR_DEFS.map((def) => {
    const c = cacheMap.get(def.slug);
    const rawCounts = (c?.type_counts ?? {}) as Record<string, unknown>;
    const extra = (rawCounts._totals as SectorExtraTotals | undefined) ?? null;
    const typeCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawCounts)) {
      if (k === "_totals") continue;
      typeCounts[k] = Number(v) || 0;
    }

    return {
      ...def,
      totalEntities: Number(c?.entity_count ?? 0),
      totalOutcomes: Number(c?.outcome_count ?? 0),
      sectorDonationTotal: Number(c?.total_donations ?? 0),
      sectorConnectionTotal: Number(c?.total_connections ?? 0),
      // True once the cache row was produced by the migration-293 refresh.
      receiptsDefinitionV293: extra?.definition === "direct_receipts_external_donors_v293",
      ieSupport: Number(extra?.total_ie_support ?? 0),
      ieOppose: Number(extra?.total_ie_oppose ?? 0),
      intraSector: Number(extra?.total_intra_sector ?? 0),
      typeCounts,
      topEntities: extra?.definition === "direct_receipts_external_donors_v293"
        ? (c?.top_entities ?? [])
        : (c?.top_entities ?? []).filter(legacyKeyPlayer),
      outcomes: c?.outcomes ?? [],
    };
  });

  // Name the cycles each sector's IE figures cover: most hold only 2024,
  // and some add part of 2026 to it.
  const ieCycleLabels = new Map<string, string | null>(
    await Promise.all(
      sectorData
        .filter((sd) => sd.receiptsDefinitionV293 && (sd.ieSupport > 0 || sd.ieOppose > 0))
        .map(async (sd) => [sd.slug, await getIeCycleLabel(supabase, { sector: sd.slug })] as const),
    ),
  );

  return (
    <div className="max-w-5xl">
      {/* Page header */}
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
        Industries
      </h1>
      <p className="text-[13px] text-[#64748B] mb-8 max-w-2xl">
        The QPQ Tracker organizes influence networks by industry sector. Each
        sector maps the chain from companies and trade associations to PACs,
        political donations, and individual recipients. The chain ends at the
        policy outcomes linked to them.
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
                    {sector.receiptsDefinitionV293 && sector.sectorDonationTotal > 0 && (
                      <>
                        {" "}&middot;{" "}
                        <span title={RECEIPTS_TOOLTIP_V293}>
                          {fmtCompact(sector.sectorDonationTotal)} received from donors outside the sector
                        </span>
                      </>
                    )}
                    {!sector.receiptsDefinitionV293 && (
                      <>
                        {" "}&middot;{" "}
                        <span className="italic" title="The cached sector total still counts receipts of party and candidate committees that carry a sector tag. It is not shown until the sector totals are recalculated.">
                          tracked receipts pending recalculation
                        </span>
                      </>
                    )}
                    {sector.receiptsDefinitionV293 && sector.ieSupport > 0 && (
                      <>
                        {" "}&middot;{" "}
                        <span title="Independent expenditures spent FOR candidates by donors tagged with this sector. Outside spending, not receipts; kept separate from the receipts figure.">
                          {fmtCompact(sector.ieSupport)} IE supporting
                        </span>
                      </>
                    )}
                    {sector.receiptsDefinitionV293 && sector.ieOppose > 0 && (
                      <>
                        {" "}&middot;{" "}
                        <span title="Independent expenditures spent AGAINST candidates by donors tagged with this sector. Money spent to defeat candidates; never counted as giving or receipts.">
                          {fmtCompact(sector.ieOppose)} IE opposing
                        </span>
                      </>
                    )}
                    {ieCycleLabels.get(sector.slug) && (
                      <> ({ieCycleLabels.get(sector.slug)})</>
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
                  <p className="text-[11px] font-medium text-[#1A3656] uppercase tracking-wider mb-2" title="The five sector-tagged organizations and PACs with the most tracked relationships. Government bodies, legislatures, and candidate, party and leadership committees are excluded.">
                    Key players
                  </p>
                  <div className="space-y-1.5">
                    {sector.topEntities.length === 0 && (
                      <p className="text-[11px] text-[#94A3B8] italic">
                        Key players are listed once the sector cache is rebuilt
                        without party, candidate and government entries.
                      </p>
                    )}
                    {sector.topEntities.map((entity) => (
                      <div key={entity.entity_id} className="flex items-center gap-2">
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium flex-shrink-0 ${typeBadgeClass(entity.entity_type)}`}>
                          {typeLabel(entity.entity_type).replace(/s$/, "")}
                        </span>
                        <Link
                          href={`/entity/${entity.entity_id}`}
                          prefetch={false}
                          className="text-[13px] text-[#2563EB] hover:text-[#1A3656] transition-colors truncate"
                        >
                          {entity.entity_name}
                        </Link>
                        <span className="text-[10px] text-[#64748B] whitespace-nowrap ml-auto">
                          {entity.degree} connections
                          {entity.metric === "tracked_receipts" && entity.total_donations > 0 && (
                            <>
                              {" "}&middot;{" "}
                              <span title={RECEIPTS_TOOLTIP_V293}>
                                {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(entity.total_donations)}{" "}
                                from donors outside the sector
                              </span>
                            </>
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
                            prefetch={false}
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
                    {sectorHref(sector.slug) && (
                      <Link
                        href={sectorHref(sector.slug)!}
                        prefetch={false}
                        className="text-[12px] font-medium text-[#7A1D1D] hover:text-[#9C2424] transition-colors"
                      >
                        Open {sector.name} →
                      </Link>
                    )}
                    <Link
                      href={`/search?sector=${sector.slug}`}
                      className="text-[12px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
                    >
                      Browse all {sector.totalEntities} entities
                    </Link>
                  </>
                ) : (
                  <span className="text-[12px] text-[#94A3B8] italic">
                    Data collection in progress.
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
