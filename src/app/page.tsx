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
import { RegulationsUnderReview } from "@/components/home/RegulationsUnderReview";
import { getRegulationsUnderReview } from "@/lib/queries/regulations-under-review";
import Link from "next/link";
import Image from "next/image";

export const dynamic = "force-dynamic";

// Non-political donation types that get excluded from headline aggregates.
// Earlier attempts to filter these in PostgREST hit two bugs in sequence —
// `.not()` silently dropped the 99% of donations with null metadata.type,
// and `.or()` with JSON path operators confused the parser and returned
// zero rows. The robust answer is to fetch everything and filter in
// JavaScript. Module-scoped so multiple data-fetching functions can use it.
const EXCLUDED_TYPES = new Set([
  "enforcement_fine",
  "federal_subsidy",
  "post_office_investment",
]);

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

  // Headline aggregates. Earlier versions of this code fetched the
  // metadata blob for every donation row (250K+) so the metadata.type
  // filter could run in JavaScript — that produced ~100MB of
  // server-side data movement per page render and stalled the
  // homepage at the Vercel edge. A subsequent amount-only fetch was
  // still ~251 paginated requests and the page rendered an
  // intermittent partial sum ($6.7B one second, $8.0B the next)
  // depending on how many pages came back before the response
  // streamed. The robust answer is a single Postgres SUM via RPC —
  // see migration 071_p7t25_homepage_aggregate_fn.sql. The 5,070
  // non-political rows (enforcement_fine etc) are a ~0.6% noise
  // floor on the $7.7B headline figure — well within the labeling
  // tolerance disclosed by the methodology copy.
  const { count: totalDonations } = await supabase
    .from("donations")
    .select("id", { count: "exact", head: true });

  const { data: dollarTotalRpc } = await supabase.rpc(
    "get_tracked_dollar_total",
  );
  const totalTrackedDollars = Number(dollarTotalRpc ?? 0);

  const { count: totalVotes } = await supabase
    .from("votes")
    .select("id", { count: "exact", head: true });

  const { count: totalContracts } = await supabase
    .from("government_contracts")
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
    totalContracts: totalContracts ?? 0,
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

  // Fetch donations where donors are in our sectors. Filter excluded
  // types in JS instead of PostgREST for the reasons noted above.
  const { data: donations } = await fetchAll<{
    donor_id: string;
    recipient_id: string;
    amount: number | string;
    metadata: { type?: string } | null;
  }>(
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, metadata")
      .in("donor_id", allDonorIds.length > 0 ? allDonorIds.slice(0, 2000) : ["__none__"])
  );

  // Build a map of donor_id → donations for quick lookup
  const donorDonationsMap = new Map<string, { recipient_id: string; amount: number }[]>();
  for (const d of (donations ?? [])) {
    if (EXCLUDED_TYPES.has(d?.metadata?.type ?? "")) continue;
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
              { href: "/elections", label: "Elections" },
              { href: "/timeline", label: "Timeline" },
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
