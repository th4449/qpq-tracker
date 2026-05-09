// src/app/page.tsx
// Home page — editorial, investigative homepage inspired by OpenSecrets
// meets Bloomberg Terminal. Warm design with featured investigation cards,
// live search, Sankey money flow visualizations, and curated data panels.
//
// Server Component — all data fetching at the top level.
// force-dynamic ensures fresh data on every request.

import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { HomeSearch } from "@/components/search/HomeSearch";
import { FeaturedStory } from "@/components/home/FeaturedStory";
import { getFeaturedStory } from "@/lib/queries/featured-story";
import Link from "next/link";
import Image from "next/image";

export const dynamic = "force-dynamic";

// =============================================================================
// Types
// =============================================================================

type SectorCardData = {
  sector: string;
  sectorLabel: string;
  headline: string;
  description: string;
  totalAmount: number;
  candidateCount: number;
  wonCount: number;
  lostCount: number;
  topPacs: string[];
  flowSteps: string[];
  href: string;
  accentColor: string;
};

// =============================================================================
// Sector investigation card definitions
// =============================================================================

const SECTOR_CONFIGS = [
  {
    sector: "crypto",
    sectorLabel: "Crypto Industry",
    headline: "Crypto super PACs spent $135M+ to reshape Congress",
    description:
      "Fairshake and its affiliates poured unprecedented sums into congressional races, backing candidates who pledged to loosen digital asset regulation — and most of them won.",
    flowSteps: ["Crypto firms", "Super PACs", "Candidates", "Looser regulation"],
    href: "/elections",
    accentColor: "#3B82F6",
  },
  {
    sector: "israel_lobby",
    sectorLabel: "Israel Lobby",
    headline: "AIPAC set spending records to reshape the Democratic caucus",
    description:
      "Pro-Israel PACs, led by AIPAC's United Democracy Project, targeted primary challengers and spent record sums shaping which Democrats made it to Congress.",
    flowSteps: ["Donors", "AIPAC / UDP", "Primary challengers", "Reshaped caucus"],
    href: "/israel-lobby",
    accentColor: "#8B5CF6",
  },
  {
    sector: "defense",
    sectorLabel: "Defense / Military-Industrial",
    headline: "Defense contractors funded the lawmakers who approve their contracts",
    description:
      "Defense giants funneled millions through PACs to Armed Services Committee members, creating a self-reinforcing cycle where campaign money led to contract approvals.",
    flowSteps: ["Contractors", "PACs", "Armed Services members", "Contract approvals"],
    href: "/sectors",
    accentColor: "#EF4444",
  },
  {
    sector: "think_tanks",
    sectorLabel: "Think Tanks",
    headline: "Corporate-funded research became the basis for legislation",
    description:
      "Corporations and billionaires funded think tanks that produced policy recommendations — which then became the laws and regulations those same donors wanted.",
    flowSteps: ["Corporate donors", "Think tanks", "Policy papers", "Laws and regulations"],
    href: "/think-tanks",
    accentColor: "#14B8A6",
  },
];

// =============================================================================
// Data fetching — overview stats
// =============================================================================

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
    .not("metadata->>type", "eq", "enforcement_fine")
    .not("metadata->>type", "eq", "federal_subsidy")
    .not("metadata->>type", "eq", "post_office_investment");

  // Total dollars tracked — used in the new hero headline.
  const { data: dollarRows } = await fetchAll(
    supabase
      .from("donations")
      .select("amount")
      .not("metadata->>type", "eq", "enforcement_fine")
      .not("metadata->>type", "eq", "federal_subsidy")
      .not("metadata->>type", "eq", "post_office_investment")
  );
  const totalTrackedDollars = (dollarRows ?? []).reduce(
    (s: number, r: { amount: number | string }) => s + Number(r.amount),
    0,
  );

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
    totalTrackedDollars,
    totalVotes: totalVotes ?? 0,
  };
}

// =============================================================================
// Data fetching — investigation cards per sector
// =============================================================================

async function getSectorInvestigationData(): Promise<SectorCardData[]> {
  const supabase = await createClient();
  const sectorSlugs = SECTOR_CONFIGS.map((s) => s.sector);

  // Fetch all entities that belong to our target sectors
  // Entities have a sectors array — we need donors/PACs per sector
  const { data: sectorEntities } = await fetchAll(
    supabase
      .from("entities")
      .select("id, name, type, sectors")
      .overlaps("sectors", sectorSlugs)
  );

  // Build a map of sector → entity IDs (donors/PACs)
  const sectorEntityMap = new Map<string, { id: string; name: string; type: string }[]>();
  for (const slug of sectorSlugs) {
    sectorEntityMap.set(slug, []);
  }
  for (const entity of sectorEntities ?? []) {
    for (const slug of sectorSlugs) {
      if (entity.sectors?.includes(slug)) {
        sectorEntityMap.get(slug)!.push(entity);
      }
    }
  }

  // Fetch all independent expenditure donations from these entities
  const allDonorIds = (sectorEntities ?? []).map((e) => e.id);

  // Fetch donations where donors are in our sectors
  const { data: donations } = await fetchAll(
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount")
      .in("donor_id", allDonorIds.length > 0 ? allDonorIds.slice(0, 2000) : ["__none__"])
      .not("metadata->>type", "eq", "enforcement_fine")
      .not("metadata->>type", "eq", "federal_subsidy")
      .not("metadata->>type", "eq", "post_office_investment")
  );

  // Build a map of donor_id → donations for quick lookup
  const donorDonationsMap = new Map<string, { recipient_id: string; amount: number }[]>();
  for (const d of donations ?? []) {
    if (!donorDonationsMap.has(d.donor_id)) {
      donorDonationsMap.set(d.donor_id, []);
    }
    donorDonationsMap.get(d.donor_id)!.push({ recipient_id: d.recipient_id, amount: Number(d.amount || 0) });
  }

  // Get all unique recipient IDs to fetch election results
  const allRecipientIds = Array.from(new Set((donations ?? []).map((d) => d.recipient_id)));

  // Fetch election results for these candidates
  const { data: electionResults } = await fetchAll(
    supabase
      .from("election_results")
      .select("candidate_entity_id, won")
      .in("candidate_entity_id", allRecipientIds.length > 0 ? allRecipientIds.slice(0, 2000) : ["__none__"])
  );

  // Build a map of candidate_entity_id → won boolean
  const electionMap = new Map<string, boolean>();
  for (const er of electionResults ?? []) {
    // If a candidate has multiple results, any win counts
    if (er.won || !electionMap.has(er.candidate_entity_id)) {
      electionMap.set(er.candidate_entity_id, er.won);
    }
  }

  // Now compute per-sector stats
  const cards: SectorCardData[] = [];

  for (const config of SECTOR_CONFIGS) {
    const entities = sectorEntityMap.get(config.sector) ?? [];
    const entityIds = new Set(entities.map((e) => e.id));

    // Aggregate donations from this sector's entities
    let totalAmount = 0;
    const recipientSet = new Set<string>();

    for (const entityId of Array.from(entityIds)) {
      const entityDonations = donorDonationsMap.get(entityId) ?? [];
      for (const d of entityDonations) {
        totalAmount += d.amount;
        recipientSet.add(d.recipient_id);
      }
    }

    // Count wins and losses among recipients
    let wonCount = 0;
    let lostCount = 0;
    for (const recipientId of Array.from(recipientSet)) {
      const won = electionMap.get(recipientId);
      if (won === true) wonCount++;
      else if (won === false) lostCount++;
    }

    // Top PACs — entities of type "pac" in this sector, sorted by donation volume
    const pacEntities = entities.filter((e) => e.type === "pac");
    const pacVolumes = pacEntities.map((pac) => {
      const pacDonations = donorDonationsMap.get(pac.id) ?? [];
      const volume = pacDonations.reduce((sum, d) => sum + d.amount, 0);
      return { name: pac.name, volume };
    }).sort((a, b) => b.volume - a.volume);

    const topPacs = pacVolumes.slice(0, 3).map((p) => p.name);

    cards.push({
      sector: config.sector,
      sectorLabel: config.sectorLabel,
      headline: config.headline,
      description: config.description,
      totalAmount,
      candidateCount: recipientSet.size,
      wonCount,
      lostCount,
      topPacs,
      flowSteps: config.flowSteps,
      href: config.href,
      accentColor: config.accentColor,
    });
  }

  return cards;
}

// =============================================================================
// Helper — format dollar amounts
// =============================================================================

function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) {
    return `$${(n / 1_000_000_000).toFixed(1)}B`;
  }
  if (n >= 1_000_000) {
    return `$${(n / 1_000_000).toFixed(1)}M`;
  }
  if (n >= 1_000) {
    return `$${(n / 1_000).toFixed(0)}K`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

// =============================================================================
// Sub-components (named exports)
// =============================================================================

// Small editorial stat block used in the warm hero. Three of these
// replace the six-tile color-coded grid the old hero had.
function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <div
        className="text-[26px] sm:text-[34px] leading-[1.0] tracking-[-0.01em] text-[#F5EFE6] tabular-nums"
        style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
      >
        {n}
      </div>
      <div className="mt-2 text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-[#F5EFE6]/45 font-medium leading-snug">
        {label}
      </div>
    </div>
  );
}

function InvestigationCard({ card }: { card: SectorCardData }) {
  return (
    <Link href={card.href} className="block group">
      <div
        className="relative bg-white rounded-2xl border border-slate-200/80 overflow-hidden transition-all duration-300 hover:shadow-lg hover:shadow-slate-200/50 hover:-translate-y-0.5"
        style={{ borderLeft: `4px solid ${card.accentColor}` }}
      >
        <div className="p-5 sm:p-6">
          {/* Sector label */}
          <div
            className="text-[10px] uppercase tracking-[0.14em] font-semibold mb-2"
            style={{ color: card.accentColor }}
          >
            {card.sectorLabel}
          </div>

          {/* Headline */}
          <h3 className="text-[17px] sm:text-[19px] text-slate-900 font-normal leading-snug mb-2 tracking-[-0.01em] group-hover:text-slate-700 transition-colors">
            {card.headline}
          </h3>

          {/* Description */}
          <p className="text-[13px] text-slate-500 leading-relaxed mb-4">
            {card.description}
          </p>

          {/* Money trail visualization — always visible */}
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 overflow-x-auto pb-1 mb-4">
            {card.flowSteps.map((step, i) => (
              <span key={step} className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                  style={{
                    background: `${card.accentColor}10`,
                    color: card.accentColor,
                  }}
                >
                  {step}
                </span>
                {i < card.flowSteps.length - 1 && (
                  <span className="text-slate-300">→</span>
                )}
              </span>
            ))}
          </div>

          {/* Stats row — show what we have, skip what we don't */}
          <div className="flex flex-wrap gap-4 mb-3">
            {card.totalAmount > 0 && (
              <div>
                <div className="font-data text-[18px] text-slate-900 tracking-tight leading-none">
                  {fmtDollar(card.totalAmount)}
                </div>
                <div className="text-[9px] text-slate-400 uppercase tracking-[0.08em] mt-1">
                  Tracked spending
                </div>
              </div>
            )}
            {card.candidateCount > 0 && (
              <div>
                <div className="font-data text-[18px] text-slate-900 tracking-tight leading-none">
                  {card.candidateCount.toLocaleString()}
                </div>
                <div className="text-[9px] text-slate-400 uppercase tracking-[0.08em] mt-1">
                  Recipients
                </div>
              </div>
            )}
            {card.wonCount + card.lostCount > 0 && (
              <div>
                <div className="font-data text-[18px] text-slate-900 tracking-tight leading-none">
                  {card.wonCount} of {card.wonCount + card.lostCount} won
                </div>
                <div className="text-[9px] text-slate-400 uppercase tracking-[0.08em] mt-1">
                  Backed candidates
                </div>
              </div>
            )}
          </div>

          {/* Top PACs */}
          {card.topPacs.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[9px] text-slate-400 uppercase tracking-[0.08em] mb-1">
                Key players
              </div>
              <div className="text-[12px] text-slate-600 leading-relaxed">
                {card.topPacs.join(" · ")}
              </div>
            </div>
          )}
        </div>

        {/* Hover indicator */}
        <div className="absolute top-5 right-5 text-slate-300 group-hover:text-slate-500 transition-colors">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </div>
      </div>
    </Link>
  );
}

// =============================================================================
// Page component
// =============================================================================

export default async function HomePage() {
  const [entryPoints, sectorCards, featuredStory] = await Promise.all([
    getEntryPoints(),
    getSectorInvestigationData(),
    getFeaturedStory(),
  ]);

  // Format the headline number from total tracked dollars. Round to the
  // nearest hundred million so the number stays jarring without false
  // precision.
  const totalBillions = entryPoints.totalTrackedDollars / 1_000_000_000;
  const heroDollar =
    totalBillions >= 1
      ? `$${totalBillions.toFixed(1)} billion`
      : `$${Math.round(entryPoints.totalTrackedDollars / 1_000_000)} million`;

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">

      {/* ================================================================== */}
      {/* Hero — warm editorial broadsheet                                    */}
      {/* ================================================================== */}
      <div
        className="relative px-4 sm:px-6 lg:px-8 pt-14 pb-20 sm:pt-20 sm:pb-28"
        style={{
          // Deep warm oxblood with a subtle vignette.
          background:
            "radial-gradient(ellipse at 50% 0%, #2A1A18 0%, #1F1410 60%, #160E0B 100%)",
        }}
      >
        {/* Subtle paper grain via inline SVG noise. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.04] mix-blend-screen"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
          }}
        />

        <div className="relative max-w-[1100px] mx-auto">
          {/* Top row — logo + project chip */}
          <div className="flex items-center justify-between mb-12">
            <div className="flex items-center gap-3">
              <Image
                src="/purchasing_policy_logo_web.svg"
                alt="PurchasingPolicy.org"
                width={44}
                height={28}
                priority
              />
              <span className="text-[13px] tracking-[-0.01em] text-[#F5EFE6]/80">
                PurchasingPolicy.org
              </span>
              <span className="text-[9px] uppercase tracking-[0.16em] font-medium text-[#E0A458] px-1.5 py-0.5 rounded border border-[#E0A458]/25">
                Beta
              </span>
            </div>
            <div className="hidden sm:block text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/40 font-medium">
              An Anti-Corruption Action project
            </div>
          </div>

          {/* The jarring stat — serif display, paper cream */}
          <h1
            className="text-[44px] sm:text-[64px] md:text-[80px] leading-[0.98] tracking-[-0.025em] text-[#F5EFE6] mb-6"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            {heroDollar} flowed into{" "}
            <span className="italic text-[#E0A458]">federal politics</span>.
            <br className="hidden sm:block" />
            Here&rsquo;s what they bought.
          </h1>

          <p className="text-[16px] sm:text-[18px] leading-[1.55] text-[#F5EFE6]/65 max-w-[640px] mb-10">
            Donor by donor, dollar by dollar, vote by vote. PurchasingPolicy
            traces the money from special interests through PACs to the
            candidates they backed and the policy outcomes they bought.
          </p>

          {/* Search */}
          <div className="mb-12 max-w-[640px]">
            <HomeSearch />
          </div>

          {/* Three jarring stats — no more 6-tile clutter */}
          <div className="grid grid-cols-3 gap-6 sm:gap-12 max-w-[720px] pt-10 border-t border-[#F5EFE6]/15">
            <Stat
              n={heroDollar}
              label="tracked across donors, PACs, and committees"
            />
            <Stat
              n={entryPoints.totalDonations.toLocaleString()}
              label="donations recorded"
            />
            <Stat
              n={entryPoints.totalOutcomes.toLocaleString()}
              label="policy outcomes linked"
            />
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Featured Story — Bernie Moreno told as 3 acts                      */}
      {/* ================================================================== */}
      <FeaturedStory story={featuredStory} />

      {/* ================================================================== */}
      {/* Pattern grid — the same QPQ pattern repeats across sectors          */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[720px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The pattern repeats
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17]"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              Different industry. Same playbook.
            </h2>
            <p className="mt-4 text-[15px] leading-[1.6] text-[#3A3530]">
              Crypto bought the Senate Banking subcommittee. Defense contractors
              fund the members who approve their contracts. Israel-lobby PACs
              reshape the Democratic caucus through primary spending. Each card
              traces money in to the policy out.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {sectorCards.map((card) => (
              <InvestigationCard key={card.sector} card={card} />
            ))}
          </div>

          <div className="mt-10">
            <Link
              href="/sectors"
              className="inline-flex items-baseline gap-2 text-[14px] text-[#6B1A1A] hover:text-[#8B2D1B] transition-colors"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              <span className="text-[18px]">View all tracked sectors</span>
              <span>→</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Drill-down strip — entry points to the deeper data                  */}
      {/* ================================================================== */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-12"
        style={{ background: "#1F1410", color: "#F5EFE6" }}
      >
        <div className="max-w-[1100px] mx-auto">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
            Go deeper
          </div>
          <h2
            className="text-[24px] sm:text-[30px] leading-[1.15] tracking-[-0.015em] text-[#F5EFE6] mb-8 max-w-[720px]"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            Browse every donor, candidate, and policy outcome.
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 sm:gap-6">
            {[
              { href: "/leaderboard", label: "Top donors" },
              { href: "/sectors", label: "By sector" },
              { href: "/elections", label: "Elections" },
              { href: "/timeline", label: "Timeline" },
              { href: "/insider-trading", label: "Insider trading" },
              { href: "/api-docs", label: "API" },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="group block py-3 border-t border-[#F5EFE6]/15 hover:border-[#E0A458] transition-colors"
              >
                <div
                  className="text-[18px] tracking-[-0.01em] text-[#F5EFE6] group-hover:text-[#E0A458] transition-colors"
                  style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                >
                  {link.label}
                </div>
                <div className="mt-1 text-[11px] uppercase tracking-[0.12em] text-[#F5EFE6]/40">
                  Explore →
                </div>
              </Link>
            ))}
          </div>

          {/* Methodology strip */}
          <div className="mt-12 pt-8 border-t border-[#F5EFE6]/15 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-[12px] text-[#F5EFE6]/55">
            <span>{entryPoints.totalEntities.toLocaleString()} entities</span>
            <span>·</span>
            <span>{entryPoints.totalRelationships.toLocaleString()} relationships</span>
            <span>·</span>
            <span>{entryPoints.totalVotes.toLocaleString()} votes</span>
            <span>·</span>
            <span>{entryPoints.totalFara.toLocaleString()} FARA filings</span>
            <span>·</span>
            <Link href="/about" className="hover:text-[#E0A458] transition-colors underline-offset-2">
              Methodology
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
