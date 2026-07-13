// src/app/page.tsx
// Home page — editorial, investigative homepage inspired by OpenSecrets
// meets Bloomberg Terminal. Warm design with featured investigation cards,
// live search, Sankey money flow visualizations, and curated data panels.
//
// Server Component — all data fetching at the top level.
// force-dynamic ensures fresh data on every request.

import { createServiceClient } from "@/lib/supabase/server";
import { HomeSearch } from "@/components/search/HomeSearch";
import { FeaturedStory } from "@/components/home/FeaturedStory";
import { getFeaturedStory } from "@/lib/queries/featured-story";
import { RegulationsUnderReview } from "@/components/home/RegulationsUnderReview";
import { getRegulationsUnderReview } from "@/lib/queries/regulations-under-review";
import Link from "next/link";
import Image from "next/image";

export const dynamic = "force-dynamic";

// Self-referential canonical so the homepage never competes with query-string
// or alternate-host variants of "/".
export const metadata = {
  alternates: { canonical: "/" },
};

// Non-political donation types excluded from headline aggregates.
// These are now filtered in SQL inside the RPC functions
// (get_sector_investigation_stats, get_top_donors, etc.) using:
//   coalesce((d.metadata->>'type'), '') not in ('enforcement_fine', ...)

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
    href: "/industries/defense",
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
  const supabase = createServiceClient();

  // Read all headline counts from the pre-computed cache table.
  // Migration 072 introduced the cache for dollar totals; migration 076
  // expanded it to cover every homepage stat. The cache is refreshed
  // by refresh_homepage_stats_cache() — called by ingest scripts after
  // each load, and by the migration itself on first deploy.
  //
  // All heavy aggregation (degree counts, vote counts, FARA stats) is
  // pushed to database RPC functions to avoid Vercel serverless timeouts.
  const [
    { data: statsRow },
    { data: topConnectedRaw },
    { data: trackedAgenciesRaw },
    { data: billsWithVotesRaw },
    { data: faraByCountryRaw },
  ] = await Promise.all([
    supabase
      .from("homepage_stats_cache")
      .select("*")
      .eq("id", 1)
      .single(),
    supabase.rpc("get_homepage_top_connected", { n: 8 }),
    supabase.rpc("get_homepage_tracked_agencies", { n: 8 }),
    supabase.rpc("get_top_voted_bills", { n: 6 }),
    supabase.rpc("get_fara_by_country", { n: 10 }),
  ]);

  const totalEntities = Number(statsRow?.total_entities ?? 0);
  const totalOutcomes = Number(statsRow?.total_outcomes ?? 0);
  const totalFara = Number(statsRow?.total_fara ?? 0);
  const totalRelationships = Number(statsRow?.total_relationships ?? 0);
  const totalDonations = Number(statsRow?.total_donations ?? 0);
  const totalTrackedDollars = Number(statsRow?.total_tracked_dollars ?? 0);
  const totalVotes = Number(statsRow?.total_votes ?? 0);
  const totalContracts = Number(statsRow?.total_contracts ?? 0);

  // Map RPC results to the shape the template expects
  const topConnected = (topConnectedRaw ?? []).map((r: { entity_id: string; entity_name: string; entity_type: string; entity_description: string | null; sectors: string[]; degree: number }) => ({
    id: r.entity_id,
    name: r.entity_name,
    type: r.entity_type,
    description: r.entity_description,
    sectors: r.sectors,
    degree: Number(r.degree),
  }));

  const trackedAgencies = (trackedAgenciesRaw ?? []).map((r: { entity_id: string; entity_name: string; entity_description: string | null; sectors: string[]; degree: number }) => ({
    id: r.entity_id,
    name: r.entity_name,
    description: r.entity_description,
    sectors: r.sectors,
    degree: Number(r.degree),
  }));

  const billsWithVotes = (billsWithVotesRaw ?? []).map((r: { outcome_id: string; outcome_title: string; outcome_status: string | null; vote_count: number }) => ({
    id: r.outcome_id,
    title: r.outcome_title,
    status: r.outcome_status,
    voteCount: Number(r.vote_count),
  }));

  const topCountries = (faraByCountryRaw ?? []).map((r: { country: string; registration_count: number }) => ({
    country: r.country,
    count: Number(r.registration_count),
  }));

  return {
    topConnected,
    trackedAgencies,
    billsWithVotes,
    topCountries,
    unknownFaraCount: 0, // not worth a separate query for homepage display
    totalEntities,
    totalOutcomes,
    totalFara,
    totalRelationships,
    totalDonations,
    totalTrackedDollars,
    totalVotes,
    totalContracts,
  };
}

// =============================================================================
// Data fetching — investigation cards per sector
// =============================================================================

async function getSectorInvestigationData(): Promise<SectorCardData[]> {
  // All heavy aggregation is pushed to the database via the
  // get_sector_investigation_stats() RPC function, which computes
  // per-sector totals, election win/loss counts, and top PACs in a
  // single SQL query. This replaces the previous approach that fetched
  // all entities, all donations, and all election results into JS —
  // which caused Vercel serverless function timeouts once the database
  // grew past ~100K rows.
  const supabase = createServiceClient();

  const { data: sectorStats } = await supabase.rpc("get_sector_investigation_stats");

  // Build a lookup from the RPC results
  const statsMap = new Map<string, {
    total_amount: number;
    candidate_count: number;
    won_count: number;
    lost_count: number;
    top_pacs: string[];
  }>();

  for (const row of sectorStats ?? []) {
    statsMap.set(row.sector, {
      total_amount: Number(row.total_amount ?? 0),
      candidate_count: Number(row.candidate_count ?? 0),
      won_count: Number(row.won_count ?? 0),
      lost_count: Number(row.lost_count ?? 0),
      top_pacs: Array.isArray(row.top_pacs) ? row.top_pacs : [],
    });
  }

  // Merge RPC stats with our static SECTOR_CONFIGS for headlines,
  // descriptions, and visual styling
  return SECTOR_CONFIGS.map((config) => {
    const stats = statsMap.get(config.sector);
    return {
      sector: config.sector,
      sectorLabel: config.sectorLabel,
      headline: config.headline,
      description: config.description,
      totalAmount: stats?.total_amount ?? 0,
      candidateCount: stats?.candidate_count ?? 0,
      wonCount: stats?.won_count ?? 0,
      lostCount: stats?.lost_count ?? 0,
      topPacs: stats?.top_pacs ?? [],
      flowSteps: config.flowSteps,
      href: config.href,
      accentColor: config.accentColor,
    };
  });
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

// Compressed sector card (Phase 2 P2-T1). Roughly half the vertical
// height of the original. Drops the description paragraph, the
// Recipients stat, and the Key Players footer — the description was
// redundant with the headline, and Recipients/Key Players are
// available on the linked sector page. Keeps the headline, one
// compact flow trail, and the two facts that matter for the QPQ
// pattern: tracked spending and candidates-won-of-backed.
function InvestigationCard({ card }: { card: SectorCardData }) {
  const wonTotal = card.wonCount + card.lostCount;
  return (
    <Link href={card.href} className="block group">
      <div
        className="relative h-full bg-[#FBF7EF] rounded-xl border border-[#8B2D1B]/12 overflow-hidden transition-all duration-300 hover:border-[#8B2D1B]/30 hover:-translate-y-0.5 hover:shadow-md"
        style={{ borderLeft: `3px solid ${card.accentColor}` }}
      >
        <div className="px-5 py-4 sm:px-6 sm:py-5">
          {/* Sector label */}
          <div
            className="text-[9px] uppercase tracking-[0.16em] font-semibold mb-1.5"
            style={{ color: card.accentColor }}
          >
            {card.sectorLabel}
          </div>

          {/* Headline */}
          <h3
            className="text-[18px] sm:text-[20px] leading-[1.2] tracking-[-0.015em] text-[#1F1A17] mb-3 pr-6 group-hover:text-[#6B1A1A] transition-colors"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            {card.headline}
          </h3>

          {/* Compact flow trail */}
          <div className="flex items-center gap-1 text-[10px] text-[#8B2D1B]/50 mb-3 overflow-hidden whitespace-nowrap">
            {card.flowSteps.map((step, i) => (
              <span key={step} className="flex items-center gap-1">
                <span className="text-[#3A3530]">{step}</span>
                {i < card.flowSteps.length - 1 && <span>→</span>}
              </span>
            ))}
          </div>

          {/* Two facts — tracked $ and won/lost */}
          <div className="flex items-baseline gap-5 pt-3 border-t border-[#8B2D1B]/12">
            {card.totalAmount > 0 && (
              <div>
                <div
                  className="text-[20px] tabular-nums text-[#6B1A1A] leading-none"
                  style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                >
                  {fmtDollar(card.totalAmount)}
                </div>
                <div className="text-[9px] text-[#8B2D1B]/55 uppercase tracking-[0.12em] mt-1">
                  Tracked
                </div>
              </div>
            )}
            {wonTotal > 0 && (
              <div>
                <div
                  className="text-[20px] tabular-nums text-[#6B1A1A] leading-none"
                  style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                >
                  {card.wonCount}/{wonTotal}
                </div>
                <div className="text-[9px] text-[#8B2D1B]/55 uppercase tracking-[0.12em] mt-1">
                  Won
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hover arrow */}
        <div className="absolute top-4 right-4 text-[#8B2D1B]/35 group-hover:text-[#8B2D1B] group-hover:translate-x-0.5 transition-all">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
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
  const [entryPoints, sectorCards, featuredStory, regsUnderReview] = await Promise.all([
    getEntryPoints(),
    getSectorInvestigationData(),
    getFeaturedStory(),
    getRegulationsUnderReview(),
  ]);

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">

      {/* ================================================================== */}
      {/* Hero — graph database is the lead story                             */}
      {/* ================================================================== */}
      <div
        className="relative px-4 sm:px-6 lg:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24"
        style={{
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
              "url(\"data:image/svg+xml;utf8,<svg xmlns=’http://www.w3.org/2000/svg’ width=’160’ height=’160’><filter id=’n’><feTurbulence type=’fractalNoise’ baseFrequency=’0.9’ numOctaves=’2’/></filter><rect width=’100%’ height=’100%’ filter=’url(%23n)’/></svg>\")",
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

          {/* Lead with what the site IS — a graph you can explore */}
          <h1
            className="text-[40px] sm:text-[56px] md:text-[72px] leading-[0.98] tracking-[-0.025em] text-[#F5EFE6] mb-6"
            style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
          >
            Every connection between{" "}
            <span className="italic text-[#E0A458]">money and power</span>,{" "}
            mapped.
          </h1>

          <p className="text-[16px] sm:text-[18px] leading-[1.55] text-[#F5EFE6]/65 max-w-[640px] mb-8">
            Trace donations from corporate donors through PACs to candidates,
            then on to the federal contracts and policy outcomes they
            shape. {entryPoints.totalEntities.toLocaleString()} entities — donors,
            PACs, candidates, agencies, and
            contractors — linked
            by {entryPoints.totalRelationships.toLocaleString()} documented
            connections built from FEC filings, USASpending.gov contract
            records, OpenCorporates corporate data, and Congressional
            voting records.
          </p>

          {/* Primary CTA — explore the graph */}
          <div className="flex flex-col sm:flex-row items-start gap-4 mb-12">
            <Link
              href="/explore"
              className="group inline-flex items-center gap-3 px-8 py-4 rounded-lg text-white text-[17px] transition-all hover:-translate-y-0.5 hover:shadow-xl"
              style={{
                background: "linear-gradient(135deg, #E0A458, #C4873A)",
                fontFamily: "’Instrument Serif’, Georgia, serif",
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-6 h-6">
                <circle cx="12" cy="12" r="3" />
                <circle cx="4" cy="6" r="2" /><circle cx="20" cy="6" r="2" />
                <circle cx="4" cy="18" r="2" /><circle cx="20" cy="18" r="2" />
                <path d="M6 7l4.5 3.5M14.5 10.5L18 7M6 17l4.5-3.5M14.5 13.5L18 17" />
              </svg>
              Explore the connection graph
              <span className="group-hover:translate-x-1 transition-transform">→</span>
            </Link>
            <div className="max-w-[420px]">
              <HomeSearch />
            </div>
          </div>

          {/* Four stats — the data underneath the graph */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 pt-10 border-t border-[#F5EFE6]/15">
            <Stat
              n={entryPoints.totalEntities.toLocaleString()}
              label="entities mapped in the graph"
            />
            <Stat
              n={entryPoints.totalRelationships.toLocaleString()}
              label="connections documented"
            />
            <Stat
              n={entryPoints.totalDonations.toLocaleString()}
              label="donations traced"
            />
            <Stat
              n={entryPoints.totalContracts.toLocaleString()}
              label="federal contracts tracked"
            />
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Investigation paths — show the graph in action                     */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18 bg-white">
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[720px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              Start your investigation
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3"
              style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
            >
              Pick a thread. Pull it.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Not sure where to start? These investigations drop you into the
              graph at a key entity. Click any node to expand its connections —
              donors reveal their PACs, PACs reveal their candidates, candidates
              reveal their votes and the government contracts they steer. Pull
              corporate records on any donor. Go wherever the data takes you.
            </p>
          </div>

          {/* Curated investigation paths */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
            {[
              {
                title: "Follow AIPAC’s money",
                subtitle: "See how $100M+ flowed from donors through AIPAC’s PAC network to reshape Congressional primaries",
                steps: ["Donors", "AIPAC", "United Democracy Project", "Primary challengers", "Votes"],
                href: "/explore?start=AIPAC",
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
                    <circle cx="12" cy="5" r="3" /><circle cx="4" cy="19" r="3" /><circle cx="20" cy="19" r="3" />
                    <path d="M12 8v3M8.5 14.5L5.5 16.5M15.5 14.5l3 2" />
                  </svg>
                ),
              },
              {
                title: "Trace crypto to the Senate",
                subtitle: "Fairshake and affiliates spent $135M+ backing crypto-friendly candidates — see who gave, who won, and what changed",
                steps: ["Crypto firms", "Fairshake PAC", "Senate candidates", "Legislation"],
                href: "/explore?start=Fairshake",
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
                    <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                  </svg>
                ),
              },
              {
                title: "Defense contractor loop",
                subtitle: "Defense companies donate to Armed Services Committee members who approve their contracts — trace the donations and pull the USASpending.gov contract data",
                steps: ["Lockheed Martin", "PACs", "Armed Services members", "Federal contracts"],
                href: "/explore?start=Lockheed+Martin",
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5">
                    <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
                    <path d="M16.24 7.76l-4.24 4.24m0 0l-4.24 4.24m4.24-4.24l4.24 4.24m-4.24-4.24L7.76 7.76" />
                  </svg>
                ),
              },
            ].map((path) => (
              <Link
                key={path.title}
                href={path.href}
                className="group block bg-[#FBF7EF] rounded-xl border border-[#8B2D1B]/10 p-6 hover:border-[#8B2D1B]/30 hover:-translate-y-0.5 hover:shadow-md transition-all"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-lg bg-[#1F1410] flex items-center justify-center text-[#E0A458]">{path.icon}</div>
                  <h3
                    className="text-[18px] leading-[1.2] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors"
                    style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
                  >
                    {path.title}
                  </h3>
                </div>
                <p className="text-[13px] leading-[1.5] text-[#64748B] mb-4">
                  {path.subtitle}
                </p>
                {/* Visual path trail */}
                <div className="flex items-center gap-1 text-[10px] text-[#8B2D1B]/50 overflow-hidden whitespace-nowrap">
                  {path.steps.map((step, i) => (
                    <span key={step} className="flex items-center gap-1">
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#8B2D1B]/30" />
                      <span className="text-[#3A3530]">{step}</span>
                      {i < path.steps.length - 1 && (
                        <span className="text-[#8B2D1B]/40">→</span>
                      )}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>

          {/* How it works — explain the graph in three steps */}
          <div className="mt-14 pt-12 border-t border-[#8B2D1B]/10">
            <h3
              className="text-[22px] sm:text-[26px] text-center text-[#1F1A17] mb-10"
              style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
            >
              Your investigation. The government&apos;s data. We organized it and built the tool so you can explore it.
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
              {[
                {
                  step: "1",
                  title: "Search any name",
                  body: "Type a donor, PAC, candidate, company, or agency. The graph loads every documented connection — donations, federal contracts, corporate filings, and voting records.",
                },
                {
                  step: "2",
                  title: "Click any node to dig deeper",
                  body: "Every node is a doorway. Click a PAC to see who funds it. Click a candidate to see their donors, their votes, and the government contracts awarded to their backers.",
                },
                {
                  step: "3",
                  title: "Follow the chain wherever it leads",
                  body: "Trace money from corporate donor to PAC to candidate to federal contract. Pull corporate records from OpenCorporates. Every link cites FEC filings, USASpending.gov, Congressional records, or lobbying disclosures.",
                },
              ].map((item) => (
                <div key={item.step} className="text-center px-4">
                  <div
                    className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#1F1410] text-[#E0A458] text-[18px] mb-4"
                    style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
                  >
                    {item.step}
                  </div>
                  <h4
                    className="text-[17px] text-[#1F1A17] mb-2"
                    style={{ fontFamily: "’Instrument Serif’, Georgia, serif" }}
                  >
                    {item.title}
                  </h4>
                  <p className="text-[13px] leading-[1.6] text-[#64748B]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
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
              fund the members who approve their contracts — and we track both
              the donations and the federal contracts via USASpending.gov.
              Israel-lobby PACs reshape the Democratic caucus through primary
              spending. Each card traces money in to the policy out, with
              corporate records from OpenCorporates on every donor.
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
      {/* Regulations Under Review — Phase 5 P5-T1                            */}
      {/* ================================================================== */}
      <RegulationsUnderReview data={regsUnderReview} />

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
            {entryPoints.totalEntities.toLocaleString()} entities. {entryPoints.totalRelationships.toLocaleString()} connections. Start anywhere.
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5 sm:gap-6">
            {[
              { href: "/explore", label: "Connection graph" },
              { href: "/leaderboard", label: "Top donors" },
              { href: "/sectors", label: "By sector" },
              { href: "/regulations", label: "Regulation costs" },
              { href: "/elections", label: "Elections" },
              { href: "/timeline", label: "Timeline" },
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
