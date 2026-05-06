// src/app/page.tsx
// Home page — editorial, investigative homepage inspired by OpenSecrets
// meets Bloomberg Terminal. Warm design with featured investigation cards,
// live search, Sankey money flow visualizations, and curated data panels.
//
// Server Component — all data fetching at the top level.
// force-dynamic ensures fresh data on every request.

import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { HomeClient } from "@/components/graph/HomeClient";
import { HomeSearch } from "@/components/search/HomeSearch";
import { SankeyView } from "@/components/graph/SankeyView";
import { ElectionSankeyView } from "@/components/graph/ElectionSankeyView";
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
    .not("metadata->>source", "eq", "usaspending")
    .not("metadata->>type", "eq", "enforcement_fine")
    .not("metadata->>type", "eq", "federal_subsidy")
    .not("metadata->>type", "eq", "post_office_investment");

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
      .not("metadata->>source", "eq", "usaspending")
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
  const [entryPoints, sectorCards] = await Promise.all([
    getEntryPoints(),
    getSectorInvestigationData(),
  ]);

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">

      {/* ================================================================== */}
      {/* Hero section — warm dark gradient, editorial tone                   */}
      {/* ================================================================== */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{
          background: "linear-gradient(160deg, #1a1a2e 0%, #16213e 50%, #1a1a2e 100%)",
        }}
      >
        <div className="max-w-[1200px] mx-auto text-center">
          {/* Logo */}
          <div className="mb-5">
            <Image
              src="/purchasing_policy_logo_web.svg"
              alt="PurchasingPolicy.org"
              width={120}
              height={75}
              className="mx-auto"
              priority
            />
          </div>

          {/* Project attribution */}
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.15em] font-semibold mb-3">
            An Anti-Corruption Action Project
          </div>

          {/* Title — no bold per user preference */}
          <h1 className="text-[30px] sm:text-[42px] font-normal tracking-[-0.03em] leading-tight mb-3">
            PurchasingPolicy.org{" "}
            <span className="text-[16px] sm:text-[20px] font-medium text-amber-400 align-super">
              BETA
            </span>
          </h1>

          {/* Tagline — editorial, not developer-speak */}
          <p className="text-[16px] text-slate-300/80 mb-8 max-w-lg mx-auto leading-relaxed">
            See what special interests bought with their money —
            the elections they won, the laws they passed, the regulations they killed,
            and the trades they timed to insider knowledge.
          </p>

          {/* Live autocomplete search */}
          <div className="mb-6">
            <HomeSearch />
          </div>

          {/* Featured investigation hook */}
          <div className="mb-10">
            <div className="inline-block px-4 py-2 rounded-full border border-amber-400/20 bg-amber-400/5">
              <span className="text-[12px] text-amber-400/90 tracking-wide">
                Latest investigation — {" "}
              </span>
              <Link
                href="/elections"
                className="text-[12px] text-amber-300 hover:text-amber-200 underline underline-offset-2 decoration-amber-400/30 hover:decoration-amber-300/60 transition-colors"
              >
                Crypto super PACs spent over $135M on the 2024 elections. See who won.
              </Link>
            </div>
          </div>

          {/* Stats bar — warm data-dense cards */}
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
                <div className="font-data text-[22px] tracking-tight text-white leading-none">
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

      {/* ================================================================== */}
      {/* User Journey — clear "follow the money" narrative                  */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-10" style={{ background: "white" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="text-[11px] text-[#C62828] uppercase tracking-[0.12em] font-semibold mb-2">
            Follow the Money
          </div>
          <h2 className="text-[24px] sm:text-[28px] text-slate-900 font-normal tracking-[-0.02em] mb-3">
            From donors to results — trace every step
          </h2>
          <p className="text-[14px] text-slate-500 leading-relaxed max-w-2xl mb-6">
            Special interests spend money to get results. We track every step of that
            pipeline — who gave, who received, and what happened next.
          </p>

          {/* Money pipeline visual — shows the user journey from source to outcome */}
          <div className="flex flex-col lg:flex-row items-stretch gap-0 mb-8 max-w-4xl mx-auto">
            {/* Source column */}
            <div className="flex-1 bg-slate-50 rounded-l-xl p-5 border border-slate-200 border-r-0">
              <div className="text-[10px] text-slate-400 uppercase tracking-[0.1em] mb-3">Where the money starts</div>
              <div className="space-y-2">
                <Link href="/explore" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Corporate donors and billionaires</Link>
                <Link href="/explore" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Industry PACs and super PACs</Link>
                <Link href="/fara" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Foreign governments and agents</Link>
              </div>
            </div>
            {/* Arrow */}
            <div className="flex items-center justify-center bg-slate-50 border-y border-slate-200 px-2">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" className="hidden lg:block"><path d="M5 12h14m-4-4l4 4-4 4" /></svg>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" className="lg:hidden"><path d="M12 5v14m-4-4l4 4 4-4" /></svg>
            </div>
            {/* Channels column */}
            <div className="flex-1 bg-slate-50 p-5 border border-slate-200 border-x-0">
              <div className="text-[10px] text-slate-400 uppercase tracking-[0.1em] mb-3">How it flows</div>
              <div className="space-y-2">
                <Link href="/elections" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Campaign donations and independent expenditures</Link>
                <Link href="/explore" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Lobbying and direct advocacy</Link>
                <Link href="/think-tanks" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Think tank research and policy papers</Link>
              </div>
            </div>
            {/* Arrow */}
            <div className="flex items-center justify-center bg-slate-50 border-y border-slate-200 px-2">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" className="hidden lg:block"><path d="M5 12h14m-4-4l4 4-4 4" /></svg>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" className="lg:hidden"><path d="M12 5v14m-4-4l4 4 4-4" /></svg>
            </div>
            {/* Results column */}
            <div className="flex-1 bg-slate-50 rounded-r-xl p-5 border border-slate-200 border-l-0">
              <div className="text-[10px] text-slate-400 uppercase tracking-[0.1em] mb-3">What they got</div>
              <div className="space-y-2">
                <Link href="/elections" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Elections won and lost</Link>
                <Link href="/votes" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Legislation passed or killed</Link>
                <Link href="/regulatory" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Regulations weakened or blocked</Link>
                <Link href="/insider-trading" className="block text-[13px] text-slate-700 hover:text-blue-600 transition-colors">Trades timed to insider knowledge</Link>
              </div>
            </div>
          </div>

          {/* Quick navigation tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              {
                label: "Elections",
                desc: "How special interests influenced elections",
                href: "/elections",
                color: "#2563EB",
              },
              {
                label: "Legislation",
                desc: "How donors shaped specific bills and votes",
                href: "/votes",
                color: "#8B5CF6",
              },
              {
                label: "Regulations",
                desc: "How industry weakened or blocked agency rules",
                href: "/regulatory",
                color: "#EF4444",
              },
              {
                label: "Lobbying",
                desc: "How lobbyists connected money to outcomes",
                href: "/explore",
                color: "#D97706",
              },
              {
                label: "Insider Trading",
                desc: "How trades lined up with policy decisions",
                href: "/insider-trading",
                color: "#059669",
              },
              {
                label: "Foreign Influence",
                desc: "How foreign agents lobbied U.S. officials",
                href: "/fara",
                color: "#DC2626",
              },
              {
                label: "Think Tanks",
                desc: "How corporate-funded research shaped policy",
                href: "/think-tanks",
                color: "#14B8A6",
              },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="group bg-white border border-slate-200 rounded-xl p-4 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                style={{ borderTop: `3px solid ${item.color}` }}
              >
                <div
                  className="text-[13px] font-semibold mb-1 group-hover:underline"
                  style={{ color: item.color }}
                >
                  {item.label}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {item.desc}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Featured Investigations — editorial sector cards                    */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-12" style={{ background: "#f8f9fb" }}>
        <div className="max-w-[1400px] mx-auto">
          {/* Section header */}
          <div className="max-w-[1200px] mx-auto mb-8">
            <div className="text-[11px] text-amber-600 uppercase tracking-[0.12em] font-semibold mb-2">
              Featured Investigations
            </div>
            <h2 className="text-[24px] sm:text-[28px] text-slate-900 font-normal tracking-[-0.02em] mb-2">
              The favors they got
            </h2>
            <p className="text-[14px] text-slate-500 leading-relaxed max-w-2xl">
              Each card traces a complete money trail from industry donors through
              PACs to the candidates they backed — and the policy outcomes those
              donors received in return. Click any card to explore the full investigation.
            </p>
          </div>

          {/* Investigation cards grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-[1200px] mx-auto">
            {sectorCards.map((card) => (
              <InvestigationCard key={card.sector} card={card} />
            ))}
          </div>

          {/* Link to all sectors */}
          <div className="text-center mt-8">
            <Link
              href="/sectors"
              className="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700 transition-colors underline underline-offset-2 decoration-slate-300 hover:decoration-slate-500"
            >
              View all tracked sectors
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M6 3l5 5-5 5" />
              </svg>
            </Link>
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Election Outcomes Sankey                                            */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-10" style={{ background: "white" }}>
        <div className="max-w-[1400px] mx-auto">
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-2">
            Elections
          </div>
          <h2 className="text-[22px] sm:text-[26px] text-slate-900 font-normal mb-2 tracking-[-0.02em]">
            How special interests influenced elections
          </h2>
          <p className="text-[14px] text-slate-500 mb-8 max-w-2xl leading-relaxed">
            Money flowed from industry donors and PACs to individual
            candidates — and most of those candidates won their races.
            Filter by industry, year, state, or office to see the pattern. Dollar
            amounts reflect only tracked donations from the selected industry — not a
            candidate&apos;s full campaign total.
          </p>
          <ElectionSankeyView initialSector="crypto" />
        </div>
      </div>

      {/* ================================================================== */}
      {/* Money Flow Sankey                                                   */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-10" style={{ background: "#f8f9fb" }}>
        <div className="max-w-[1400px] mx-auto">
          <div className="max-w-[1200px] mx-auto">
            <div className="text-[11px] text-amber-600 uppercase tracking-[0.12em] font-semibold mb-2">
              Money Flow
            </div>
            <h2 className="text-[22px] sm:text-[26px] text-slate-900 font-normal mb-2 tracking-[-0.02em]">
              How donors purchased policy outcomes
            </h2>
            <p className="text-[14px] text-slate-500 mb-8 max-w-2xl leading-relaxed">
              Follow the full chain of influence — from corporate donors
              and wealthy individuals through PACs and lobbyists to the policy outcomes
              they secured. Click any node to explore its connections.
            </p>
          </div>
          <div className="max-w-[1200px] mx-auto">
            <SankeyView initialSector="all" />
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Data Panels — curated entry points                                  */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-10" style={{ background: "white" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="text-[11px] text-slate-400 uppercase tracking-[0.12em] font-semibold mb-2">
            Explore the Database
          </div>
          <h2 className="text-[22px] sm:text-[26px] text-slate-900 font-normal mb-6 tracking-[-0.02em]">
            Key players, agencies, and legislation
          </h2>
          <HomeClient entryPoints={entryPoints} />
        </div>
      </div>
    </div>
  );
}
