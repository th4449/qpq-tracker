// src/app/page.tsx
// Home page — a case study in concentrated money.
//
// The page leads with the national donor-concentration debate (a tiny
// fraction of Americans supplies most federal campaign money) and then
// demonstrates what this database uniquely adds to it: named donors with
// tracked totals, the PACs their money flows through, the elections that
// money reshaped, and the laws and regulations that followed — every
// figure either computed live from the database (and labeled "tracked")
// or cited to a primary external source (OpenSecrets, Pew Research
// Center). See CLAUDE.md credibility invariants: no bare dollar figures,
// no uncited claims, unambiguous direction.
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

// Non-political donation types excluded from headline aggregates.
// These are filtered in SQL inside the RPC functions
// (get_sector_investigation_stats, get_hero_donor_cards, etc.) using:
//   coalesce((d.type), '') not in ('enforcement_fine', ...)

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

type DonorCardData = {
  id: string;
  displayName: string;
  descriptor: string;
  trackedTotal: number;
  topRecipientId: string | null;
  topRecipientName: string | null;
  topRecipientAmount: number;
  // Largest single cycle of tracked giving, computed by the RPC. Used to
  // state where a donor's tracked money sits in time instead of asserting it.
  topCycle: number | null;
  topCycleAmount: number;
  // OpenSecrets full-2024-cycle total, where the donor appears on the
  // OpenSecrets "Biggest Donors" top-25 for 2024. Cross-reference per
  // credibility invariant 2 (reconcile against primary sources, disclose
  // divergence). null = not on that list; verified against the list itself,
  // not assumed.
  openSecrets2024: number | null;
};

// =============================================================================
// Curated hero donors
// =============================================================================
//
// The ten donors featured in "The few" section. IDs are entity UUIDs in
// this database; tracked totals, top recipients, and the largest tracked
// cycle are computed live by get_hero_donor_cards().
//
// openSecrets2024 = the donor's "All Federal Contributions, 2023-2024"
// total from the OpenSecrets Biggest Donors top-25 for the 2024 cycle
// (https://www.opensecrets.org/elections-overview/biggest-donors?cycle=2024),
// checked against that list on July 26, 2026. null means the donor is not
// on that top-25 list — for Soros and Thiel, whose tracked giving here is
// concentrated in the 2022 cycle (96% and 89% respectively).

const HERO_DONORS: {
  id: string;
  displayName: string;
  descriptor: string;
  openSecrets2024: number | null;
}[] = [
  {
    id: "82ba9cc6-babc-4d99-b42d-755dbcc65813",
    displayName: "Timothy Mellon",
    descriptor: "Banking-family heir; former Pan Am Systems chairman",
    openSecrets2024: 197047200,
  },
  {
    id: "56e1f503-74c4-4af4-9441-fa2392a7c389",
    displayName: "George Soros",
    descriptor: "Investor; Open Society Foundations founder",
    openSecrets2024: null,
  },
  {
    id: "17bf63c8-abcd-4a35-bf31-018dadffd841",
    displayName: "Kenneth Griffin",
    descriptor: "Citadel founder and CEO",
    openSecrets2024: 108402284,
  },
  {
    id: "4885ab40-c4ba-4bb8-bcdb-65b8f99584de",
    displayName: "Stephen Schwarzman",
    descriptor: "Blackstone co-founder and CEO",
    openSecrets2024: 40202039,
  },
  {
    id: "c9a9880b-29f2-413e-a5a4-dfe797e1ea34",
    displayName: "Miriam Adelson",
    descriptor: "Las Vegas Sands majority owner",
    openSecrets2024: 148304900,
  },
  {
    id: "e2c56603-1116-46f2-95af-0dd6a45133fa",
    displayName: "Marc Andreessen",
    descriptor: "Andreessen Horowitz co-founder",
    openSecrets2024: 42365113,
  },
  {
    id: "3ae1eb36-9a1c-4522-881a-0a39a4709d6d",
    displayName: "Ben Horowitz",
    descriptor: "Andreessen Horowitz co-founder",
    openSecrets2024: 42114154,
  },
  {
    id: "3fd584ca-395a-4630-8b08-cef8141e463b",
    displayName: "Dustin Moskovitz",
    descriptor: "Facebook and Asana co-founder",
    openSecrets2024: 50671800,
  },
  {
    id: "98473a19-1d68-4570-8b47-745976a72589",
    displayName: "Paul Singer",
    descriptor: "Elliott Management founder",
    openSecrets2024: 66800800,
  },
  {
    id: "1bbd2f3d-fd81-42cb-a60b-b4dcda3b1763",
    displayName: "Peter Thiel",
    descriptor: "Founders Fund partner; Palantir co-founder",
    openSecrets2024: null,
  },
];

// Key entity IDs used for case-study deep links (all verified in DB).
const IDS = {
  fairshake: "3cdf9a85-2bf8-4d54-9055-8cdf932bda88",
  defendAmericanJobs: "36920a21-cc58-482a-825c-94872cd09538",
  protectProgress: "08b7ee9b-0d25-4750-9108-61a122d84700",
  coinbase: "70e92255-099b-4a50-bdcb-fe6ba580af87",
  jumpCrypto: "42184545-6568-4526-871a-bad2cae032d9",
  andreessen: "e2c56603-1116-46f2-95af-0dd6a45133fa",
  horowitz: "3ae1eb36-9a1c-4522-881a-0a39a4709d6d",
  moreno: "22c4448a-da80-497d-9b61-eff27185b4a2",
  brown: "e941b87a-edc4-40f7-9074-ce4c0d948eea",
  porter: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
  bowman: "61048e27-9cb3-49bd-98c3-7c6adbcb3e9c",
  bush: "716fb72d-391c-4088-8018-a0e100d01325",
  udp: "d5532e7a-f019-4b5e-853d-b2344493f62f",
  thiel: "1bbd2f3d-fd81-42cb-a60b-b4dcda3b1763",
  geniusAct: "fa10df76-fad7-4023-ad02-a621790eb48e",
  clarityAct: "d716cf09-547f-4889-8021-6932f89b9a59",
} as const;

// External primary sources cited on this page.
const SOURCES = {
  osDonorDemographics:
    "https://www.opensecrets.org/elections-overview/donor-demographics?cycle=2024&display=A",
  osBiggestDonors:
    "https://www.opensecrets.org/elections-overview/biggest-donors?cycle=2024",
  pewMoneyInPolitics:
    "https://www.pewresearch.org/politics/2023/09/19/money-power-and-the-influence-of-ordinary-people-in-american-politics/",
  // Fairshake PAC's own FEC-reported 2024 outside spending ($40.7M).
  osFairshakeOutside:
    "https://www.opensecrets.org/outside-spending/detail/2024?cmte=C00835959&tab=summary",
  // CNBC, Nov 5 2024: crypto-aligned super PACs "collectively spent more
  // than $135 million this cycle" — the network figure, not Fairshake alone.
  cnbcCryptoSpending:
    "https://www.cnbc.com/2024/11/05/cryptos-245-million-campaign-finance-operation-funded-non-crypto-ads.html",
  // Public Citizen: crypto corporations put more than $170M toward
  // intervening in 2024 congressional races.
  citizenBigCrypto:
    "https://www.citizen.org/article/big-crypto-big-spending-2024/",
  // Politico, Jun 25 2024: NY-16 was the most expensive House primary.
  politicoBowman:
    "https://www.politico.com/news/2024/06/25/jamaal-bowman-loses-george-latimer-00164997",
  // NPR, Aug 6 2024: Cori Bush loses MO-01 primary to Wesley Bell.
  nprBush:
    "https://www.npr.org/2024/08/06/nx-s1-5064639/missouri-congresswoman-cori-bush-faces-a-primary-challenger-backed-by-pro-israel-groups",
  // NPR, Mar 5 2024: Schiff and Garvey advance from the CA Senate primary.
  nprCaSenate:
    "https://www.npr.org/2024/03/05/1236116786/california-senate-primary-schiff-porter-garvey",
} as const;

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
  // expanded it to cover every homepage stat; migration 114 added the
  // donor-concentration and lobbying columns. The cache is refreshed by
  // refresh_homepage_stats_cache() — called by ingest scripts after
  // each load.
  const { data: statsRow, error } = await supabase
    .from("homepage_stats_cache")
    .select("*")
    .eq("id", 1)
    .single();

  // When the read fails — a statement timeout under database load is the
  // common case — every field below would coalesce to 0 and the page would
  // publish "0 entities" and "$0 in tracked giving" as though they were
  // findings. On an investigative site a confident wrong number is worse
  // than a visible gap, so failure is reported as unavailable and the
  // affected figures are suppressed rather than rendered as zero.
  if (error || !statsRow) {
    console.error("homepage_stats_cache read failed:", error?.message);
  }
  const available = !error && !!statsRow;

  return {
    available,
    totalEntities: Number(statsRow?.total_entities ?? 0),
    totalOutcomes: Number(statsRow?.total_outcomes ?? 0),
    totalFara: Number(statsRow?.total_fara ?? 0),
    totalRelationships: Number(statsRow?.total_relationships ?? 0),
    totalDonations: Number(statsRow?.total_donations ?? 0),
    totalTrackedDollars: Number(statsRow?.total_tracked_dollars ?? 0),
    totalVotes: Number(statsRow?.total_votes ?? 0),
    totalContracts: Number(statsRow?.total_contracts ?? 0),
    personDonorCount: Number(statsRow?.person_donor_count ?? 0),
    personDonorTotal: Number(statsRow?.person_donor_total ?? 0),
    top25PersonTotal: Number(statsRow?.top25_person_total ?? 0),
    lobbyingTrackedTotal: Number(statsRow?.lobbying_tracked_total ?? 0),
    lobbyingFilingCount: Number(statsRow?.lobbying_filing_count ?? 0),
  };
}

// =============================================================================
// Data fetching — hero donor cards + case-study rule count
// =============================================================================

async function getHeroDonorCards(): Promise<DonorCardData[]> {
  const supabase = createServiceClient();

  const { data } = await supabase.rpc("get_hero_donor_cards", {
    donor_ids: HERO_DONORS.map((d) => d.id),
  });

  const byId = new Map<
    string,
    {
      tracked_total: number;
      top_recipient_id: string | null;
      top_recipient_name: string | null;
      top_recipient_amount: number;
      top_cycle: number | null;
      top_cycle_amount: number;
    }
  >();
  for (const row of data ?? []) {
    byId.set(row.donor_id, {
      tracked_total: Number(row.tracked_total ?? 0),
      top_recipient_id: row.top_recipient_id ?? null,
      top_recipient_name: row.top_recipient_name ?? null,
      top_recipient_amount: Number(row.top_recipient_amount ?? 0),
      top_cycle: row.top_cycle == null ? null : Number(row.top_cycle),
      top_cycle_amount: Number(row.top_cycle_amount ?? 0),
    });
  }

  return HERO_DONORS.map((cfg) => {
    const live = byId.get(cfg.id);
    return {
      id: cfg.id,
      displayName: cfg.displayName,
      descriptor: cfg.descriptor,
      trackedTotal: live?.tracked_total ?? 0,
      topRecipientId: live?.top_recipient_id ?? null,
      topRecipientName: live?.top_recipient_name ?? null,
      topRecipientAmount: live?.top_recipient_amount ?? 0,
      topCycle: live?.top_cycle ?? null,
      topCycleAmount: live?.top_cycle_amount ?? 0,
      openSecrets2024: cfg.openSecrets2024,
    };
  })
    .filter((d) => d.trackedTotal > 0)
    .sort((a, b) => b.trackedTotal - a.trackedTotal);
}

// Count the stablecoin-framework regulations tracked since the GENIUS Act
// was signed (July 18, 2025) — the "rules change" step of the case study.
async function getStablecoinRuleCount(): Promise<number> {
  const supabase = createServiceClient();
  const { count } = await supabase
    .from("policy_outcomes")
    .select("id", { count: "exact", head: true })
    .eq("type", "regulation")
    .gte("date", "2025-07-18")
    .or("title.ilike.%GENIUS%,title.ilike.%stablecoin%");
  return count ?? 0;
}

// =============================================================================
// Data fetching — investigation cards per sector
// =============================================================================

async function getSectorInvestigationData(): Promise<SectorCardData[]> {
  // Read the precomputed sector stats (migration 126). Calling
  // get_sector_investigation_stats() here instead — as this did until
  // 2026-07-27 — walks 21,203 tagged entities into ~79,000 donation rows and
  // takes roughly twenty seconds, on every single request, which timed the
  // homepage out under any concurrent load. sector_stats_cache holds the
  // same 23 rows and is refreshed by refresh_homepage_stats_cache().
  const supabase = createServiceClient();

  const { data: sectorStats } = await supabase
    .from("sector_stats_cache")
    .select("sector, total_amount, candidate_count, won_count, lost_count, top_pacs");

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

// Small editorial stat block used in the warm hero.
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

// One donor in "The few" grid. Every number is labeled: the big figure is
// what this database tracks (FEC-itemized), the small OpenSecrets line is
// the external cross-reference where available.
function DonorCard({ donor }: { donor: DonorCardData }) {
  return (
    <Link href={`/entity/${donor.id}`} className="group block h-full">
      <div className="h-full bg-white rounded-xl border border-[#8B2D1B]/12 px-5 py-4 transition-all duration-300 hover:border-[#8B2D1B]/30 hover:-translate-y-0.5 hover:shadow-md">
        <div
          className="text-[19px] leading-[1.15] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          {donor.displayName}
        </div>
        <div className="mt-0.5 text-[11px] leading-snug text-[#64748B]">
          {donor.descriptor}
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <span
            className="text-[24px] tabular-nums text-[#6B1A1A] leading-none"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            {fmtDollar(donor.trackedTotal)}
          </span>
        </div>
        <div className="mt-1 text-[9px] uppercase tracking-[0.12em] text-[#8B2D1B]/55">
          Tracked federal giving in this graph
        </div>

        {donor.topRecipientName && (
          <div className="mt-3 pt-3 border-t border-[#8B2D1B]/10 text-[11px] leading-snug text-[#3A3530]">
            <span className="text-[#8B2D1B]/60">Largest tracked recipient:</span>{" "}
            {donor.topRecipientName}{" "}
            <span className="tabular-nums text-[#6B1A1A]">
              ({fmtDollar(donor.topRecipientAmount)})
            </span>
          </div>
        )}

        <div className="mt-2 text-[10px] text-[#64748B]">
          {donor.openSecrets2024 !== null
            ? `OpenSecrets, 2024 cycle: ${fmtDollar(donor.openSecrets2024)}`
            : donor.topCycle !== null
              ? `Largest tracked cycle: ${donor.topCycle} (${fmtDollar(donor.topCycleAmount)})`
              : null}
        </div>
      </div>
    </Link>
  );
}

// One step of the crypto case study.
function CaseStep({
  step,
  title,
  children,
}: {
  step: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative pl-12">
      <div
        className="absolute left-0 top-0 flex items-center justify-center w-8 h-8 rounded-full bg-[#E0A458]/15 border border-[#E0A458]/40 text-[#E0A458] text-[15px]"
        style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
      >
        {step}
      </div>
      <h4
        className="text-[19px] text-[#F5EFE6] mb-1.5"
        style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
      >
        {title}
      </h4>
      <div className="text-[13.5px] leading-[1.65] text-[#F5EFE6]/70">
        {children}
      </div>
    </div>
  );
}

// Inline link used inside case-study prose (dark background).
function CaseLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="text-[#E0A458] underline decoration-[#E0A458]/40 underline-offset-2 hover:decoration-[#E0A458] transition-colors"
    >
      {children}
    </Link>
  );
}

// Compressed sector card. Keeps the headline, one compact flow trail, and
// the two facts that matter for the QPQ pattern: tracked spending and
// candidates-won-of-backed.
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
  const [entryPoints, donorCards, stablecoinRuleCount, sectorCards, featuredStory, regsUnderReview] =
    await Promise.all([
      getEntryPoints(),
      getHeroDonorCards(),
      getStablecoinRuleCount(),
      getSectorInvestigationData(),
      getFeaturedStory(),
      getRegulationsUnderReview(),
    ]);

  // Share of tracked individual giving supplied by the 25 largest
  // individual donors in this database (computed by the cache refresh).
  const top25Share =
    entryPoints.personDonorTotal > 0
      ? Math.round((entryPoints.top25PersonTotal / entryPoints.personDonorTotal) * 100)
      : 0;

  const donorCardsTotal = donorCards.reduce((sum, d) => sum + d.trackedTotal, 0);

  // Render helpers for figures that come out of the database. When the read
  // failed, show an em-dash rather than a zero: "0 entities" or "$0 in
  // tracked giving" reads as a finding, and publishing a confident wrong
  // number is the exact failure mode CLAUDE.md's invariants exist to stop.
  const ok = entryPoints.available;
  const num = (n: number) => (ok ? n.toLocaleString() : "—");
  const money = (n: number) => (ok ? fmtDollar(n) : "—");

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">

      {/* ================================================================== */}
      {/* Hero — donor concentration is the lead story                        */}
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

          {/* Lead — the concentration story */}
          <h1
            className="text-[38px] sm:text-[54px] md:text-[66px] leading-[1.02] tracking-[-0.025em] text-[#F5EFE6] mb-6 max-w-[900px]"
            style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
          >
            A fraction of one percent of Americans pays for our politics.{" "}
            <span className="italic text-[#E0A458]">See what it buys.</span>
          </h1>

          <p className="text-[16px] sm:text-[17px] leading-[1.6] text-[#F5EFE6]/65 max-w-[700px] mb-4">
            In the 2024 federal elections, donors who gave $2,600 or more —
            about 0.14% of the U.S. population — supplied $8.1 billion, more
            than three-quarters of all itemized individual giving.{" "}
            <a
              href={SOURCES.osDonorDemographics}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E0A458]/90 underline decoration-[#E0A458]/30 underline-offset-2 hover:decoration-[#E0A458]"
            >
              (OpenSecrets)
            </a>{" "}
            Eight in ten Americans, across both parties, say those donors have
            too much influence in Washington.{" "}
            <a
              href={SOURCES.pewMoneyInPolitics}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E0A458]/90 underline decoration-[#E0A458]/30 underline-offset-2 hover:decoration-[#E0A458]"
            >
              (Pew Research Center)
            </a>
          </p>
          <p className="text-[16px] sm:text-[17px] leading-[1.6] text-[#F5EFE6]/65 max-w-[700px] mb-8">
            This project turns that debate into something you can check: a
            graph of {num(entryPoints.totalEntities)} entities
            and {num(entryPoints.totalRelationships)} documented
            connections that traces money from donor to PAC to candidate — and
            on to the votes, regulations, federal contracts, and lobbying
            campaigns that follow. Built from FEC filings, the Federal
            Register, USASpending.gov, Congressional voting records, and
            lobbying disclosures.
          </p>

          {/* Primary CTA — explore the graph */}
          <div className="flex flex-col sm:flex-row items-start gap-4 mb-12">
            <Link
              href="/explore"
              className="group inline-flex items-center gap-3 px-8 py-4 rounded-lg text-white text-[17px] transition-all hover:-translate-y-0.5 hover:shadow-xl"
              style={{
                background: "linear-gradient(135deg, #E0A458, #C4873A)",
                fontFamily: "'Instrument Serif', Georgia, serif",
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

          {/* ============================================================== */}
          {/* Case-study callout — what the database adds to reporting that  */}
          {/* has already been done. Every figure here is quoted from the    */}
          {/* companion analysis at /newsroom/michigan-super-pac-primary-2026 */}
          {/* and is itemized there with a primary-source link, so this box   */}
          {/* asserts nothing the article does not already evidence.          */}
          {/* ============================================================== */}
          <Link
            href="/newsroom/michigan-super-pac-primary-2026"
            className="group block mb-12 rounded-lg border border-[#E0A458]/30 bg-[#F5EFE6]/[0.04] hover:bg-[#F5EFE6]/[0.07] hover:border-[#E0A458]/50 transition-colors"
          >
            <div className="border-l-2 border-[#E0A458] rounded-l-[3px] p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
                <span className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#E0A458] px-2 py-1 rounded border border-[#E0A458]/30">
                  Case study
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/45 font-medium">
                  Republished from OpenSecrets, with our analysis
                </span>
              </div>

              <h2
                className="text-[22px] sm:text-[27px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-4 max-w-[760px]"
                style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
              >
                OpenSecrets found $52 million of outside money in one Senate
                primary.{" "}
                <span className="italic text-[#E0A458]">
                  We followed it one layer further — and it stops.
                </span>
              </h2>

              <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-[#F5EFE6]/70 max-w-[760px] mb-5">
                The United Democracy Project&rsquo;s $80.3 million war chest is
                usually described as pro-Israel donor money. Itemized, it is
                more specific than that: AIPAC&rsquo;s own 501(c)(4) treasury
                supplied <strong className="text-[#F5EFE6] font-semibold">$51.6 million</strong>{" "}
                of it in direct transfers since 2022 — including $25 million on
                a single day in September 2025. Because that 501(c)(4) is a
                nonprofit and does not disclose its own donors, more than a
                third of the money behind the blitz is, in disclosure terms, a
                dead end by design.
              </p>

              <div className="flex flex-wrap gap-x-8 gap-y-3 pt-4 border-t border-[#F5EFE6]/10">
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $51.6M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    from AIPAC&rsquo;s own c4 since 2022
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $5M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    passed through to another state&rsquo;s race
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $500K
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    from ConocoPhillips and Chevron into the &ldquo;centrist
                    Democrat&rdquo; machine
                  </div>
                </div>
              </div>

              <div className="mt-5 inline-flex items-center gap-2 text-[13px] text-[#E0A458] font-medium">
                Read the story and our analysis
                <span className="group-hover:translate-x-1 transition-transform">
                  →
                </span>
              </div>
            </div>
          </Link>

          {/* ============================================================== */}
          {/* Case-study callout — "The Rules Came First". Original ACA      */}
          {/* investigation of money, lobbying and produce-safety            */}
          {/* deregulation. Distinct rust accent so the two case-study boxes */}
          {/* read as different things at a glance. Figures are quoted from  */}
          {/* the study, where each is verified against FEC/LDA filings.     */}
          {/* ============================================================== */}
          <Link
            href="/newsroom/the-rules-came-first"
            className="group block mb-12 rounded-lg border border-[#C4552D]/40 bg-[#C4552D]/[0.06] hover:bg-[#C4552D]/[0.10] hover:border-[#C4552D]/60 transition-colors"
          >
            <div className="border-l-2 border-[#C4552D] rounded-l-[3px] p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
                <span className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#E8845A] px-2 py-1 rounded border border-[#C4552D]/40">
                  New case study
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/45 font-medium">
                  An original QPQ Tracker investigation
                </span>
              </div>

              <h2
                className="text-[22px] sm:text-[27px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-4 max-w-[780px]"
                style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
              >
                The lettuce outbreak story is a million-dollar check and a
                dinner.{" "}
                <span className="italic text-[#E8845A]">
                  The record is longer, and worse.
                </span>
              </h2>

              <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-[#F5EFE6]/70 max-w-[780px] mb-5">
                Before contaminated lettuce reached American consumers, the
                numeric water-safety standard had been deleted and the
                traceability rule defunded. This study reads the contribution
                ledger, the lobbying filings, and the rulemaking calendar side
                by side, every figure verified against the FEC and the Senate
                lobbying database.
              </p>

              <div className="flex flex-wrap gap-x-8 gap-y-3 pt-4 border-t border-[#F5EFE6]/10">
                <div>
                  <div className="text-[17px] text-[#E8845A] font-semibold tabular-nums">
                    $3.45M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    in corporate super-PAC money since 2022, verified receipt
                    by receipt
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E8845A] font-semibold tabular-nums">
                    $710K
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    of lobbying on &ldquo;food regulation&rdquo; aimed at
                    Congress, never the FDA
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E8845A] font-semibold tabular-nums">
                    2028
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    the year the defunded traceability rule can next be
                    enforced
                  </div>
                </div>
              </div>

              <div className="mt-5 inline-flex items-center gap-2 text-[13px] text-[#E8845A] font-medium">
                Read the case study
                <span className="group-hover:translate-x-1 transition-transform">
                  →
                </span>
              </div>
            </div>
          </Link>

          {/* Four stats — concentration outside and inside the database */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 pt-10 border-t border-[#F5EFE6]/15">
            <Stat
              n="0.14%"
              label="of Americans supplied $8.1B of 2024 itemized giving (OpenSecrets)"
            />
            <Stat
              n="80%"
              label="of Americans say big donors have too much influence (Pew)"
            />
            <Stat
              n={num(entryPoints.personDonorCount)}
              label="individual donors tracked in this graph"
            />
            <Stat
              n={ok ? `${top25Share}%` : "—"}
              label="of that tracked individual giving comes from just 25 people"
            />
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* The few — named donors with tracked totals                          */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-8 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The few
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              Ten donors. {money(donorCardsTotal)} in tracked giving.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              These ten are among the largest individual donors tracked in this
              database — out
              of {num(entryPoints.personDonorCount)} individual
              donors in the graph. Their giving spans both parties and every
              major spending vehicle. Each card shows where the largest share
              of their tracked money went; click through to see the donor&apos;s
              full network — the PACs they fund, the candidates those PACs
              support or oppose, and the policy record that follows.
            </p>
          </div>

          {donorCards.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {donorCards.map((donor) => (
                <DonorCard key={donor.id} donor={donor} />
              ))}
            </div>
          ) : (
            /* Say the figures are missing rather than showing an empty grid
               under a headline that promises ten donors. */
            <div className="rounded-xl border border-[#8B2D1B]/15 bg-white px-5 py-6 text-[13px] leading-[1.6] text-[#3A3530]">
              Donor figures are temporarily unavailable — the database did not
              respond in time for this request. Nothing here is zero; the
              numbers simply could not be read.{" "}
              <Link href="/leaderboard" className="underline underline-offset-2 hover:text-[#6B1A1A]">
                Try the donor leaderboard
              </Link>{" "}
              or reload in a moment.
            </div>
          )}

          <p className="mt-6 text-[11px] leading-[1.6] text-[#64748B] max-w-[860px]">
            Tracked totals are FEC-itemized federal contributions ingested into
            this database, deduplicated for amended filings, spanning the
            2016–2024 cycles — coverage varies by donor, so these are a floor,
            not a full-cycle total, and will differ from figures reported
            elsewhere. Cross-reference:{" "}
            <a
              href={SOURCES.osBiggestDonors}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-[#6B1A1A]"
            >
              OpenSecrets, Biggest Donors, 2024 cycle
            </a>
            . See <Link href="/methodology" className="underline underline-offset-2 hover:text-[#6B1A1A]">methodology</Link>.
          </p>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Case study — the crypto industry, money in to rules out             */}
      {/* ================================================================== */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20"
        style={{ background: "#1F1410", color: "#F5EFE6" }}
      >
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
              Case study — what QPQ data can show
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#F5EFE6] mb-3"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              The crypto industry, 2024–2026: from checks to law in eighteen months.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#F5EFE6]/65">
              One industry, one election cycle, one complete chain in the data —
              donors to PACs, PACs to races, races to legislation, legislation
              to the agency rulebook. Every step below links into the graph.
              Crypto corporations put more than $170M into intervening in 2024
              congressional races, more than a third of all disclosed corporate
              election spending that cycle{" "}
              <a
                href={SOURCES.citizenBigCrypto}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#E0A458]/80 underline decoration-[#E0A458]/30 underline-offset-2"
              >
                (Public Citizen)
              </a>
              .
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
            <CaseStep step="1" title="The money goes in">
              A short list of corporate and individual funders —{" "}
              <CaseLink href={`/entity/${IDS.coinbase}`}>Coinbase</CaseLink>,{" "}
              <CaseLink href={`/entity/${IDS.jumpCrypto}`}>Jump Crypto</CaseLink>,{" "}
              <CaseLink href={`/entity/${IDS.andreessen}`}>Marc Andreessen</CaseLink>, and{" "}
              <CaseLink href={`/entity/${IDS.horowitz}`}>Ben Horowitz</CaseLink> among
              them — supplies the{" "}
              <CaseLink href={`/entity/${IDS.fairshake}`}>Fairshake</CaseLink> super-PAC
              network and its affiliates{" "}
              <CaseLink href={`/entity/${IDS.defendAmericanJobs}`}>Defend American Jobs</CaseLink> and{" "}
              <CaseLink href={`/entity/${IDS.protectProgress}`}>Protect Progress</CaseLink>.
              Coinbase alone accounts for $75.5M of that across the 2024 FEC
              cycle — $50.5M before election day, and another $25.0M banked in
              December 2024, after the votes were counted. Each funder&apos;s
              itemized contributions, with FEC filing links, are on their
              entity page.
            </CaseStep>

            <CaseStep step="2" title="The money is spent">
              The crypto-aligned super PACs together spent more than $135M in
              the 2024 cycle, on candidates of both parties{" "}
              <a
                href={SOURCES.cnbcCryptoSpending}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#E0A458]/80 underline decoration-[#E0A458]/30 underline-offset-2"
              >
                (CNBC)
              </a>
              ; Fairshake&apos;s own FEC-reported outside spending was $40.7M{" "}
              <a
                href={SOURCES.osFairshakeOutside}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#E0A458]/80 underline decoration-[#E0A458]/30 underline-offset-2"
              >
                (OpenSecrets)
              </a>
              . Defend American Jobs backed{" "}
              <CaseLink href={`/entity/${IDS.moreno}`}>Bernie Moreno</CaseLink> against
              Senator <CaseLink href={`/entity/${IDS.brown}`}>Sherrod Brown</CaseLink>,
              who chaired the Senate Banking Committee and was among the
              industry&apos;s most prominent skeptics. Fairshake spent $10.1M
              in tracked independent expenditures opposing{" "}
              <CaseLink href={`/entity/${IDS.porter}`}>Katie Porter</CaseLink> in
              California&apos;s open Senate primary.
            </CaseStep>

            <CaseStep step="3" title="The seats change">
              Moreno won; Brown, a three-term incumbent, lost. Porter finished
              third in her primary. Across the map, the industry entered 2025
              with a Congress measurably friendlier to digital-asset
              legislation.{" "}
              <CaseLink href="/elections">See every race the money touched →</CaseLink>
            </CaseStep>

            <CaseStep step="4" title="The rules change">
              On July 17, 2025 the{" "}
              <CaseLink href={`/bill/${IDS.clarityAct}`}>CLARITY Act</CaseLink> passed
              the House; on July 18, 2025 the{" "}
              <CaseLink href={`/bill/${IDS.geniusAct}`}>GENIUS Act</CaseLink> — the
              stablecoin framework the industry sought — was signed into law.
              Since then this database has
              tracked {stablecoinRuleCount} federal implementing regulations
              writing that framework into the agency rulebook.{" "}
              <CaseLink href="/regulations">Follow the rulemaking →</CaseLink>
            </CaseStep>
          </div>

          <div className="mt-12 pt-8 border-t border-[#F5EFE6]/15 flex flex-col sm:flex-row sm:items-center gap-5 justify-between">
            <p className="text-[13px] leading-[1.6] text-[#F5EFE6]/55 max-w-[560px]">
              Correlation is not proof of causation — but every link in this
              chain is a public record: an FEC filing, a certified election
              result, a roll-call vote, a Federal Register entry. Follow it
              yourself.
            </p>
            <Link
              href="/explore?start=Fairshake"
              className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-lg text-[15px] text-[#1F1410] transition-all hover:-translate-y-0.5 hover:shadow-xl"
              style={{
                background: "linear-gradient(135deg, #E0A458, #C4873A)",
                fontFamily: "'Instrument Serif', Georgia, serif",
              }}
            >
              Open this network in the graph
              <span>→</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* Elections reshaped — who concentrated money removed                 */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18 bg-white">
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-8 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              Elections reshaped
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              Concentrated money doesn&apos;t just elect. It removes.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Independent-expenditure campaigns funded by a handful of donors
              decided who appeared on November ballots at all. Three documented
              removals from the 2024 cycle — and one reminder that money
              doesn&apos;t always win.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                name: "Jamaal Bowman",
                office: "U.S. House, NY-16",
                body: (
                  <>
                    <Link href={`/entity/${IDS.udp}`} className="underline underline-offset-2 hover:text-[#6B1A1A]">United Democracy Project</Link>{" "}
                    (AIPAC&apos;s super PAC) spent $9.9M in tracked independent
                    expenditures opposing him, in what Politico called the{" "}
                    <a
                      href={SOURCES.politicoBowman}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[#6B1A1A]"
                    >
                      most expensive House primary
                    </a>{" "}
                    on record. He lost the June 2024 primary with 41.2% of the
                    vote.
                  </>
                ),
                href: `/entity/${IDS.bowman}`,
              },
              {
                name: "Cori Bush",
                office: "U.S. House, MO-01",
                body: (
                  <>
                    United Democracy Project spent $5.2M in tracked independent
                    expenditures opposing her. She{" "}
                    <a
                      href={SOURCES.nprBush}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[#6B1A1A]"
                    >
                      lost her August 2024 primary
                    </a>{" "}
                    to Wesley Bell.
                  </>
                ),
                href: `/entity/${IDS.bush}`,
              },
              {
                name: "Katie Porter",
                office: "U.S. Senate primary, CA",
                body: (
                  <>
                    <Link href={`/entity/${IDS.fairshake}`} className="underline underline-offset-2 hover:text-[#6B1A1A]">Fairshake</Link>{" "}
                    spent $10.1M in tracked independent expenditures opposing
                    her. She finished third in California&apos;s open primary;{" "}
                    <a
                      href={SOURCES.nprCaSenate}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[#6B1A1A]"
                    >
                      Schiff and Garvey advanced
                    </a>
                    .
                  </>
                ),
                href: `/entity/${IDS.porter}`,
              },
              {
                name: "Money isn't destiny",
                office: "The counter-example",
                body: (
                  <>
                    In 2022, <Link href={`/entity/${IDS.thiel}`} className="underline underline-offset-2 hover:text-[#6B1A1A]">Peter Thiel</Link>{" "}
                    put $20M (tracked) into Saving Arizona PAC backing Blake
                    Masters and $15M into Protect Ohio Values backing J.D.
                    Vance. Vance won his Senate race; Masters lost his.
                    Concentrated money shapes the ballot — it doesn&apos;t
                    guarantee the outcome.
                  </>
                ),
                href: `/entity/${IDS.thiel}`,
              },
            ].map((card) => (
              /* Not an outer <Link>: the body prose contains its own entity
                 links, and nested anchors are invalid HTML (hydration error).
                 The card title is the link instead. */
              <div
                key={card.name}
                className="group h-full bg-[#FBF7EF] rounded-xl border border-[#8B2D1B]/10 p-5 hover:border-[#8B2D1B]/30 hover:-translate-y-0.5 hover:shadow-md transition-all"
              >
                <h3
                  className="text-[18px] leading-[1.2]"
                  style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                >
                  <Link
                    href={card.href}
                    className="text-[#1F1A17] hover:text-[#6B1A1A] transition-colors"
                  >
                    {card.name}
                  </Link>
                </h3>
                <div className="mt-0.5 mb-3 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/60">
                  {card.office}
                </div>
                <div className="text-[12.5px] leading-[1.6] text-[#3A3530]">
                  {card.body}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-6 text-[11px] leading-[1.6] text-[#64748B] max-w-[860px]">
            &quot;Tracked&quot; figures are the independent-expenditure filings
            ingested into this database and can undercount full-cycle totals
            reported by the FEC. Every figure links to its filings on the
            entity page.
          </p>
        </div>
      </div>

      {/* ================================================================== */}
      {/* The gap — what Americans say vs. what the record shows              */}
      {/* ================================================================== */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The gap
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              Americans of both parties think money runs Washington. This data
              lets you check.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Public opinion tells you what Americans believe. Public records
              tell you what actually happened. This project connects the two —
              so the debate about money in politics can run on receipts instead
              of suspicion.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            {/* What Americans say — Pew */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#8B2D1B]/70 mb-4">
                What Americans say
              </div>
              <div className="space-y-5">
                {[
                  { n: "80%", label: "say big campaign donors have too much influence on decisions made by members of Congress" },
                  { n: "73%", label: "say the same of lobbyists and special interests" },
                  { n: "72%", label: "support limits on campaign spending — with comparable majorities in both parties" },
                ].map((s) => (
                  <div key={s.n} className="flex items-baseline gap-4">
                    <div
                      className="text-[34px] leading-none tabular-nums text-[#6B1A1A] w-[86px] shrink-0"
                      style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                    >
                      {s.n}
                    </div>
                    <div className="text-[13px] leading-[1.55] text-[#3A3530]">{s.label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 text-[11px] text-[#64748B]">
                Source:{" "}
                <a
                  href={SOURCES.pewMoneyInPolitics}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 hover:text-[#6B1A1A]"
                >
                  Pew Research Center, September 2023
                </a>{" "}
                (survey of 8,480 U.S. adults)
              </div>
            </div>

            {/* What the record shows — this database */}
            <div>
              <div className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#8B2D1B]/70 mb-4">
                What the record shows — tracked in this database
              </div>
              <div className="space-y-5">
                {[
                  {
                    n: money(entryPoints.lobbyingTrackedTotal),
                    label: `in lobbying client spend across ${num(entryPoints.lobbyingFilingCount)} LDA filings — searchable by client, bill, and issue`,
                    href: "/lobbying",
                  },
                  {
                    n: num(entryPoints.totalOutcomes),
                    label: "policy outcomes tracked — laws, regulations, executive actions, and enforcement — linked to the money around them",
                    href: "/regulations",
                  },
                  {
                    n: num(entryPoints.totalVotes),
                    label: "roll-call votes connected to the donors and PACs behind the members casting them",
                    href: "/votes",
                  },
                ].map((s) => (
                  <Link key={s.href + s.n} href={s.href} className="group flex items-baseline gap-4">
                    <div
                      className="text-[34px] leading-none tabular-nums text-[#6B1A1A] w-[86px] shrink-0"
                      style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
                    >
                      {s.n}
                    </div>
                    <div className="text-[13px] leading-[1.55] text-[#3A3530] group-hover:text-[#6B1A1A] transition-colors">
                      {s.label} <span className="text-[#8B2D1B]/60">→</span>
                    </div>
                  </Link>
                ))}
              </div>
              <div className="mt-4 text-[11px] text-[#64748B]">
                Dollar figures are tracked totals from filings ingested into
                this database, labeled by source. See{" "}
                <Link href="/methodology" className="underline underline-offset-2 hover:text-[#6B1A1A]">
                  methodology
                </Link>.
              </div>
            </div>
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
            {num(entryPoints.totalEntities)} entities. {num(entryPoints.totalRelationships)} connections. Start anywhere.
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
            <span>{num(entryPoints.totalEntities)} entities</span>
            <span>·</span>
            <span>{num(entryPoints.totalRelationships)} relationships</span>
            <span>·</span>
            <span>{num(entryPoints.totalVotes)} votes</span>
            <span>·</span>
            <span>{num(entryPoints.totalFara)} FARA filings</span>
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
