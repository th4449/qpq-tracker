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
// Center). See the credibility invariants in docs/ENGINEERING.md: no bare dollar figures,
// no uncited claims, unambiguous direction.
//
// Server Component — all data fetching at the top level.

import { createServiceClient } from "@/lib/supabase/server";
import { HomeSearch } from "@/components/search/HomeSearch";
import { FeaturedStory } from "@/components/home/FeaturedStory";
import { getFeaturedStory } from "@/lib/queries/featured-story";
import { RegulationsUnderReview } from "@/components/home/RegulationsUnderReview";
import { getRegulationsUnderReview } from "@/lib/queries/regulations-under-review";
import { getDataCenterStudy } from "@/lib/data-centers";
import type { Metadata } from "next";
import Link from "next/link";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: { absolute: "Quid Pro Quo (QPQ) Tracker | Who pays for American politics, and what follows" },
  description:
    "A free, nonpartisan public database from Anti-Corruption Action that follows political money from the donor to the vote, the rule and the contract. Campaign finance, lobbying, FARA, insider trading and the data center study, every figure linked to its public filing.",
  // The layout's "./" resolves to /index on this page, because the
  // prerendered root route is named "index" internally. The homepage then
  // told search engines its address was /index (found 2026-12-20), so it
  // names "/" itself. A page's openGraph replaces the layout's, so the rest
  // of the layout's block is restated beside the url.
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    url: "/",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
};

// Non-political donation types excluded from headline aggregates.
// These are filtered in SQL inside the RPC functions
// (get_sector_investigation_stats, get_hero_donor_cards, etc.) using:
//   coalesce((d.type), '') not in ('enforcement_fine', ...)

// Types

type SectorCardData = {
  sector: string;
  sectorLabel: string;
  headline: string;
  description: string;
  // Legacy: direct giving (candidates + committees), one hop, standard
  // exclusions. Kept for callers that still read total_amount.
  totalAmount: number;
  candidateCount: number;
  // won/lost are computed by get_sector_investigation_stats() from
  // election_results but are NOT rendered: no row of that table yet names
  // the source of its result (won=false is a load default; migration 292),
  // so since migration 290 §6 the function counts only sourced results and
  // returns 0/0. No win-rate claim is made anywhere on this page.
  wonCount: number;
  lostCount: number;
  // The five money figures the card renders, each labelled. A donation whose
  // recipient also carries the sector tag is not counted (no counting at
  // every hop); party/candidate/JFC committees are not sector donors.
  directToCandidates: number;
  directToCommittees: number;
  ieSupport: number;
  ieOppose: number;
  ieUnspecified: number;
  // Distinct 2024-cycle candidates the sector gave to or spent IE support on.
  backed2024: number;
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
  // The 2024 cycle alone, from get_hero_donor_cycle_cards(), so the
  // OpenSecrets 2024 figure is set beside a figure for the same period
  // (review 2026-11-23, L11). null when that read failed.
  tracked2024: number | null;
  topRecipient2024Name: string | null;
  topRecipient2024Amount: number;
  // OpenSecrets full-2024-cycle total, where the donor appears on the
  // OpenSecrets "Biggest Donors" top-25 for 2024. Cross-reference per
  // credibility invariant 2 (reconcile against primary sources, disclose
  // divergence). null = not on that list; verified against the list itself,
  // not assumed.
  openSecrets2024: number | null;
};

// Curated hero donors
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
  moreno: "16b8de15-1e52-48c3-a64b-3f81b6d1b46f",
  brown: "e941b87a-edc4-40f7-9074-ce4c0d948eea",
  porter: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
  bowman: "61048e27-9cb3-49bd-98c3-7c6adbcb3e9c",
  bush: "9c54a765-fc0c-4359-82d1-582e5c69107c",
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
  // Pew, Sep 19 2023, "Americans' Dismal Views of the Nation's Politics":
  // the report overview carries the 80% / 73% / 72% figures and the 8,480
  // sample size (the old link pointed at one chapter of the report).
  pewMoneyInPolitics:
    "https://www.pewresearch.org/politics/2023/09/19/americans-dismal-views-of-the-nations-politics/",
  // Fairshake PAC's own FEC-reported 2024 outside spending ($40.7M).
  osFairshakeOutside:
    "https://www.opensecrets.org/outside-spending/detail/2024?cmte=C00835959&tab=summary",
  // CNBC, Nov 5 2024: crypto-aligned super PACs "collectively spent more
  // than $135 million this cycle" — the network figure, not Fairshake alone.
  cnbcCryptoSpending:
    "https://www.cnbc.com/2024/11/05/cryptos-245-million-campaign-finance-operation-funded-non-crypto-ads.html",
  // Public Citizen, "Corporate Supremacist Super PACs" (2026): crypto
  // corporations put more than $170M toward intervening in 2024
  // congressional races, more than a third of disclosed corporate spending.
  citizenBigCrypto:
    "https://www.citizen.org/article/corporate-supremacist-super-pacs-500-million-midterm-crypto-ai-sports-betting/",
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

// Sector investigation card definitions

const SECTOR_CONFIGS = [
  {
    sector: "crypto",
    sectorLabel: "Crypto Industry",
    headline: "Crypto super PACs spent $135M+ in the 2024 congressional races",
    description:
      "Fairshake and its affiliates spent record sums for candidates who favoured lighter digital-asset rules. They spent against those who did not. The GENIUS Act, the industry's stablecoin framework, became law eight months after the election.",
    flowSteps: ["Crypto firms", "Super PACs", "Candidates", "Stablecoin law"],
    href: "/elections",
    accentColor: "#3B82F6",
  },
  {
    sector: "israel_lobby",
    sectorLabel: "Israel Lobby",
    headline: "AIPAC-aligned PACs set spending records in Democratic primaries",
    description:
      "Pro-Israel PACs, led by AIPAC's United Democracy Project, spent record sums for and against candidates in 2024 Democratic primaries. The filings show who paid and who was targeted.",
    flowSteps: ["Donors", "AIPAC / UDP", "Primary spending", "Primary results"],
    href: "/israel-lobby",
    accentColor: "#8B5CF6",
  },
  {
    sector: "defense",
    sectorLabel: "Defense / Military-Industrial",
    headline: "Defense contractor PACs give to the members who write the Pentagon budget",
    description:
      "Boeing, Lockheed Martin and General Dynamics PACs give to members of the Armed Services and Appropriations committees. We track the donations and the USASpending.gov contract awards side by side.",
    flowSteps: ["Contractors", "PACs", "Armed Services members", "Contract awards"],
    href: "/industries/defense",
    accentColor: "#EF4444",
  },
  {
    sector: "think_tanks",
    sectorLabel: "Think Tanks",
    headline: "Who funds the think tanks whose papers reach Congress",
    description:
      "Think tanks disclose few donors. Thus the tracked money here is thin. This database records what is disclosed. It links think-tank output to the bills and rulemakings that cite it.",
    flowSteps: ["Disclosed donors", "Think tanks", "Policy papers", "Bills and rules"],
    href: "/think-tanks",
    accentColor: "#14B8A6",
  },
];

// Data fetching — overview stats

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

// Data fetching — hero donor cards + case-study rule count

// Returns null when the read fails or returns nothing, so the page prints a
// dash rather than "Ten donors account for $0" (review 2026-11-23, L14).
async function getHeroDonorCards(): Promise<DonorCardData[] | null> {
  const supabase = createServiceClient();
  const donorIds = HERO_DONORS.map((d) => d.id);

  const [all, cycle] = await Promise.all([
    supabase.rpc("get_hero_donor_cards", { donor_ids: donorIds }),
    supabase.rpc("get_hero_donor_cycle_cards", { donor_ids: donorIds, p_cycle: 2024 }),
  ]);
  if (all.error || !all.data || all.data.length === 0) {
    console.error("get_hero_donor_cards failed:", all.error?.message ?? "no rows");
    return null;
  }
  if (cycle.error) console.error("get_hero_donor_cycle_cards failed:", cycle.error.message);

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
  for (const row of all.data) {
    byId.set(row.donor_id, {
      tracked_total: Number(row.tracked_total ?? 0),
      top_recipient_id: row.top_recipient_id ?? null,
      top_recipient_name: row.top_recipient_name ?? null,
      top_recipient_amount: Number(row.top_recipient_amount ?? 0),
      top_cycle: row.top_cycle == null ? null : Number(row.top_cycle),
      top_cycle_amount: Number(row.top_cycle_amount ?? 0),
    });
  }
  const cycleById = new Map<
    string,
    { tracked_cycle: number; top_recipient_name: string | null; top_recipient_amount: number }
  >();
  for (const row of cycle.data ?? []) {
    cycleById.set(row.donor_id, {
      tracked_cycle: Number(row.tracked_cycle ?? 0),
      top_recipient_name: row.top_recipient_name ?? null,
      top_recipient_amount: Number(row.top_recipient_amount ?? 0),
    });
  }

  return HERO_DONORS.map((cfg) => {
    const live = byId.get(cfg.id);
    const c = cycleById.get(cfg.id);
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
      // null when the cycle read failed; 0 when it ran and found no 2024 rows.
      tracked2024: cycle.error ? null : (c?.tracked_cycle ?? 0),
      topRecipient2024Name: c?.top_recipient_name ?? null,
      topRecipient2024Amount: c?.top_recipient_amount ?? 0,
      openSecrets2024: cfg.openSecrets2024,
    };
  })
    .filter((d) => d.trackedTotal > 0)
    .sort((a, b) => b.trackedTotal - a.trackedTotal);
}

// Count the stablecoin-framework rulemakings tracked since the GENIUS Act
// was signed (July 18, 2025) — the "rules change" step of the case study.
// Counted by distinct title, not by row: the Federal Register ingest stores
// a proposed rule and its re-publication as separate rows with the same
// title (16 rows were 13 rulemakings on 2026-10-23). Final rules are the
// rows whose status is enacted; everything else is a proposed rule.
async function getStablecoinRuleCounts(): Promise<{ rulemakings: number; finalRules: number }> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("policy_outcomes")
    .select("title, status")
    .eq("type", "regulation")
    .gte("date", "2025-07-18")
    .or("title.ilike.%GENIUS%,title.ilike.%stablecoin%")
    .limit(1000);
  const titles = new Set<string>();
  const finalTitles = new Set<string>();
  for (const row of data ?? []) {
    const t = (row.title ?? "").trim().toLowerCase();
    if (!t) continue;
    titles.add(t);
    if (row.status === "enacted") finalTitles.add(t);
  }
  return { rulemakings: titles.size, finalRules: finalTitles.size };
}

// Data fetching — investigation cards per sector

async function getSectorInvestigationData(): Promise<SectorCardData[]> {
  // Read the precomputed sector stats (migration 126). Calling
  // get_sector_investigation_stats() here instead — as this did until
  // 2026-07-27 — walks 21,203 tagged entities into ~79,000 donation rows and
  // takes roughly twenty seconds, on every single request, which timed the
  // homepage out under any concurrent load. sector_stats_cache holds the
  // same 23 rows and is refreshed by refresh_homepage_stats_cache().
  const supabase = createServiceClient();

  // Migration 290 split the old all-in total into direct giving to
  // candidates, direct giving to other committees, IE support, IE oppose
  // and IE of unrecorded direction, and added the distinct count of
  // 2024-cycle candidates backed.
  const { data: sectorStats } = await supabase
    .from("sector_stats_cache")
    .select("sector, total_amount, candidate_count, won_count, lost_count, top_pacs, direct_to_candidates, direct_to_committees, ie_support, ie_oppose, ie_unspecified, backed_2024");

  const statsMap = new Map<string, {
    total_amount: number;
    candidate_count: number;
    won_count: number;
    lost_count: number;
    direct_to_candidates: number;
    direct_to_committees: number;
    ie_support: number;
    ie_oppose: number;
    ie_unspecified: number;
    backed_2024: number;
    top_pacs: string[];
  }>();

  for (const row of sectorStats ?? []) {
    statsMap.set(row.sector, {
      total_amount: Number(row.total_amount ?? 0),
      candidate_count: Number(row.candidate_count ?? 0),
      won_count: Number(row.won_count ?? 0),
      lost_count: Number(row.lost_count ?? 0),
      direct_to_candidates: Number(row.direct_to_candidates ?? 0),
      direct_to_committees: Number(row.direct_to_committees ?? 0),
      ie_support: Number(row.ie_support ?? 0),
      ie_oppose: Number(row.ie_oppose ?? 0),
      ie_unspecified: Number(row.ie_unspecified ?? 0),
      backed_2024: Number(row.backed_2024 ?? 0),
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
      directToCandidates: stats?.direct_to_candidates ?? 0,
      directToCommittees: stats?.direct_to_committees ?? 0,
      ieSupport: stats?.ie_support ?? 0,
      ieOppose: stats?.ie_oppose ?? 0,
      ieUnspecified: stats?.ie_unspecified ?? 0,
      backed2024: stats?.backed_2024 ?? 0,
      topPacs: stats?.top_pacs ?? [],
      flowSteps: config.flowSteps,
      href: config.href,
      accentColor: config.accentColor,
    };
  });
}

// Helper — format dollar amounts

// The unit is chosen after rounding, so $999,950,000 prints as $1.0B and
// $999,500 as $1.0M, not "$1000.0M" and "$1000K".
function fmtDollar(n: number): string {
  if (Math.round(n / 100_000_000) >= 10) {
    return `$${(n / 1_000_000_000).toFixed(1)}B`;
  }
  if (Math.round(n / 100_000) >= 10) {
    return `$${(n / 1_000_000).toFixed(1)}M`;
  }
  if (Math.round(n / 1_000) >= 1) {
    return `$${(n / 1_000).toFixed(0)}K`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

// Sub-components (named exports)

// Small editorial stat block used in the warm hero.
function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <div
        className="text-[26px] sm:text-[34px] leading-[1.0] tracking-[-0.01em] text-[#F5EFE6] tabular-nums font-display"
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
      <div className="h-full bg-white rounded-md border border-[#8B2D1B]/12 px-5 py-4 transition-colors hover:border-[#8B2D1B]/30">
        <div
          className="text-[19px] leading-[1.15] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors font-display"
        >
          {donor.displayName}
        </div>
        <div className="mt-0.5 text-[11px] leading-snug text-[#64748B]">
          {donor.descriptor}
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <span
            className="text-[24px] tabular-nums text-[#6B1A1A] leading-none font-display"
          >
            {fmtDollar(donor.trackedTotal)}
          </span>
        </div>
        <div className="mt-1 text-[9px] uppercase tracking-[0.12em] text-[#8B2D1B]/55">
          Tracked federal giving in this graph, all cycles through 2024
        </div>

        {donor.topRecipientName && (
          <div className="mt-3 pt-3 border-t border-[#8B2D1B]/10 text-[11px] leading-snug text-[#3A3530]">
            <span className="text-[#8B2D1B]/60">Largest tracked recipient, all cycles:</span>{" "}
            {donor.topRecipientName}{" "}
            <span className="tabular-nums text-[#6B1A1A]">
              ({fmtDollar(donor.topRecipientAmount)})
            </span>
          </div>
        )}

        {/* The 2024 cycle on its own, so the OpenSecrets 2024 figure sits
            beside a figure for the same period (review 2026-11-23, L11). */}
        {donor.openSecrets2024 !== null ? (
          <div className="mt-2 text-[10px] leading-snug text-[#64748B]">
            <div>
              Tracked 2024 cycle:{" "}
              <span className="tabular-nums">
                {donor.tracked2024 === null ? "\u2014" : fmtDollar(donor.tracked2024)}
              </span>
              {donor.topRecipient2024Name && donor.tracked2024 !== null && (
                <>
                  , largest recipient {donor.topRecipient2024Name}{" "}
                  <span className="tabular-nums">({fmtDollar(donor.topRecipient2024Amount)})</span>
                </>
              )}
            </div>
            <div>OpenSecrets, 2024 cycle (incl. family): {fmtDollar(donor.openSecrets2024)}</div>
          </div>
        ) : donor.topCycle !== null ? (
          <div className="mt-2 text-[10px] text-[#64748B]">
            Largest tracked cycle: {donor.topCycle} ({fmtDollar(donor.topCycleAmount)})
          </div>
        ) : null}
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
        className="absolute left-0 top-0 flex items-center justify-center w-8 h-8 rounded-full bg-[#E0A458]/15 border border-[#E0A458]/40 text-[#E0A458] text-[15px] font-display"
      >
        {step}
      </div>
      <h4
        className="text-[19px] text-[#F5EFE6] mb-1.5 font-display"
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
// the sector's money as separate labelled figures: direct giving to
// candidates, independent expenditures for, independent expenditures
// against, plus the number of distinct 2024-cycle candidates backed. A
// figure under $100K is not shown as a headline number (the think-tank
// sector has $5K of tracked giving, which would read as a finding under a
// sweeping headline). Win/loss tallies are withheld until election_results
// is repaired (see SectorCardData).
function InvestigationCard({ card }: { card: SectorCardData }) {
  const MIN_SHOWN = 100_000;
  const figures: { n: string; label: string }[] = [];
  if (card.directToCandidates >= MIN_SHOWN) {
    figures.push({ n: fmtDollar(card.directToCandidates), label: "Direct to candidates" });
  }
  if (card.ieSupport >= MIN_SHOWN) {
    figures.push({ n: fmtDollar(card.ieSupport), label: "IE for" });
  }
  if (card.ieOppose >= MIN_SHOWN) {
    figures.push({ n: fmtDollar(card.ieOppose), label: "IE against" });
  }
  if (card.ieUnspecified >= MIN_SHOWN) {
    figures.push({ n: fmtDollar(card.ieUnspecified), label: "IE, direction not recorded" });
  }
  if (card.backed2024 > 1) {
    figures.push({ n: card.backed2024.toLocaleString(), label: "Candidates backed, 2024" });
  }
  return (
    <Link href={card.href} className="block group">
      <div
        className="relative h-full bg-[#FBF7EF] rounded-md border border-[#8B2D1B]/12 overflow-hidden transition-colors hover:border-[#8B2D1B]/30"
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
            className="text-[18px] sm:text-[20px] leading-[1.2] tracking-[-0.015em] text-[#1F1A17] mb-3 pr-6 group-hover:text-[#6B1A1A] transition-colors font-display"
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

          {/* Labelled figures — never summed */}
          {figures.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-3 pt-3 border-t border-[#8B2D1B]/12">
              {figures.map((f) => (
                <div key={f.label}>
                  <div className="text-[18px] tabular-nums text-[#6B1A1A] leading-none font-display">
                    {f.n}
                  </div>
                  <div className="text-[9px] text-[#8B2D1B]/55 uppercase tracking-[0.12em] mt-1">
                    {f.label}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="pt-3 border-t border-[#8B2D1B]/12 text-[11px] leading-snug text-[#64748B]">
              Under $100K of tracked giving, too little to headline. Disclosed
              funding is listed on the sector page.
            </div>
          )}
        </div>

      </div>
    </Link>
  );
}

// Page component

export default async function HomePage() {
  const [entryPoints, donorCards, stablecoinRules, sectorCards, featuredStory, regsUnderReview, dataCenterStudy] =
    await Promise.all([
      getEntryPoints(),
      getHeroDonorCards(),
      getStablecoinRuleCounts(),
      getSectorInvestigationData(),
      getFeaturedStory(),
      getRegulationsUnderReview(),
      getDataCenterStudy(),
    ]);

  // Data center callout figures, read from data_center_study_cache rather
  // than hardcoded (finding 20: the page said $33.8M where the cache held
  // $33.72M). Payer money is corporate and PAC direct giving in the states'
  // filing systems; the LDA figure is whole-filing client spend on filings
  // that mention data centers, an upper bound by construction.
  // The Georgia Power -> Kemp sentence is quoted from the itemized Georgia
  // rows: the company treasury gave six contributions, $1,125,000, from
  // 2023-11-13 to 2026-06-02 ($50,000 before the 2024-05-07 veto; the two
  // $500,000 cheques are dated 2025-10-10 and 2026-01-19). The company's
  // State Employee PAC, a separate donor, gave a further $25,000 on
  // 2023-10-04. The old copy said "$1.1 million ... in two cheques", which
  // the rows do not support.
  // The sentence names one state per company, so it reads that state's
  // amount from by_state. The family total (amt) spans every state: since
  // West Virginia joined, Dominion's is Virginia plus West Virginia, and the
  // old copy called that sum its Virginia figure (audit 2026-12-08, F2).
  const dcFamilyIn = (name: string, st: string) =>
    dataCenterStudy?.study.families.find((f) => f.family === name)?.by_state?.[st] ?? null;
  const dcDominion = dcFamilyIn("Dominion Energy", "VA");
  const dcPge = dcFamilyIn("PG&E", "CA");
  const dcLda = dataCenterStudy?.study.totals.lda_amount ?? null;
  const dcStates = dataCenterStudy?.study.totals.states ?? null;
  const dcYear = (d: string | null | undefined) => (d ? d.slice(0, 4) : null);
  const dcFirstYear = dcYear(dataCenterStudy?.study.totals.first_date);
  const dcLastYear = dcYear(dataCenterStudy?.study.totals.last_date);
  const fmtMillion = (n: number | null) =>
    n === null ? "—" : `$${(n / 1_000_000).toFixed(1)} million`;

  // Share of tracked FEC-itemized individual giving supplied by the 25
  // largest individual donors in this database, duplicate person records
  // combined by name (migration 290: donor_concentration_key()). State
  // filing-system rows are excluded so a $115M Illinois self-funder does
  // not read as a federal donor.
  const top25Share =
    entryPoints.personDonorTotal > 0
      ? Math.round((entryPoints.top25PersonTotal / entryPoints.personDonorTotal) * 100)
      : 0;

  // A failed or empty hero read is unavailable, not $0 (review 2026-11-23, L14).
  const donorCardsOk = donorCards !== null && donorCards.length > 0;
  const cards = donorCards ?? [];
  const donorCardsTotal = cards.reduce((sum, d) => sum + d.trackedTotal, 0);

  // Render helpers for figures that come out of the database. When the read
  // failed, show an em-dash rather than a zero: "0 entities" or "$0 in
  // tracked giving" reads as a finding, and publishing a confident wrong
  // number is the exact failure mode the credibility invariants exist to stop.
  const ok = entryPoints.available;
  const num = (n: number) => (ok ? n.toLocaleString() : "—");
  const money = (n: number) => (ok ? fmtDollar(n) : "—");

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero — donor concentration is the lead story */}
      <div
        className="relative px-4 sm:px-6 lg:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24"
        style={{ background: "#1F1410" }}
      >

        <div className="relative max-w-[1100px] mx-auto">
          {/* Top row — logo + project chip */}
          <div className="flex items-center justify-between mb-12">
            <div className="text-[13px] tracking-[-0.01em] text-[#F5EFE6]/80">
              Quid Pro Quo (QPQ) Tracker
            </div>
            <div className="hidden sm:block text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/40 font-medium">
              An Anti-Corruption Action project
            </div>
          </div>

          {/* Lead — the concentration story */}
          <h1
            className="text-[38px] sm:text-[54px] md:text-[66px] leading-[1.02] tracking-[-0.025em] text-[#F5EFE6] mb-6 max-w-[900px] font-display"
          >
            A fraction of one percent of Americans pays for our politics.
          </h1>

          {/* The case the tracker exists to make, stated before the detail. */}
          <p className="text-[20px] sm:text-[24px] leading-[1.35] text-[#E0A458] max-w-[760px] mb-6 font-display">
            Money in politics is an epidemic. Before we can change it, we have
            to see where it is and what it does. That is why we built the QPQ
            Tracker.
          </p>

          <p className="text-[18px] sm:text-[20px] leading-[1.5] text-[#F5EFE6] max-w-[760px] mb-6">
            The Quid Pro Quo (QPQ) Tracker is a free, nonpartisan public
            database from Anti-Corruption Action, a 501(c)(3), that shows where
            political money comes from and which votes, rules and contracts
            follow.
          </p>

          <p className="text-[16px] sm:text-[17px] leading-[1.6] text-[#F5EFE6]/65 max-w-[700px] mb-4">
            In the 2024 federal elections, donors who gave $3,300 or more
            supplied $8.2 billion. That is more than three-quarters of all
            itemized individual giving. Those donors are roughly 0.16% of
            U.S. adults: 430,347 such donors in OpenSecrets&rsquo; count,
            against the Census Bureau&rsquo;s estimate of nearly 267 million
            adults in 2024.{" "}
            <a
              href={SOURCES.osDonorDemographics}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E0A458]/90 underline decoration-[#E0A458]/30 underline-offset-2 hover:decoration-[#E0A458]"
            >
              (OpenSecrets)
            </a>{" "}
            <a
              href="https://www.census.gov/newsroom/press-releases/2024/population-estimates-international-migration.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E0A458]/90 underline decoration-[#E0A458]/30 underline-offset-2 hover:decoration-[#E0A458]"
            >
              (Census Bureau)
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
            You can check that debate yourself. The tracker is a graph
            of {num(entryPoints.totalEntities)} entities
            and {num(entryPoints.totalRelationships)} documented
            connections. It traces money from donor to PAC to candidate, then
            on to the votes, regulations, federal contracts, and lobbying
            campaigns that follow. The data comes from FEC filings, the
            Federal Register, USASpending.gov, Congressional voting records,
            and lobbying disclosures.
          </p>

          {/* Primary CTA — explore the graph */}
          <div className="flex flex-col sm:flex-row items-start gap-4 mb-12">
            <Link
              href="/explore"
              className="group inline-flex items-center gap-3 px-8 py-4 rounded-md bg-[#E0A458] hover:bg-[#C4873A] text-[#1F1410] text-[17px] transition-colors font-display"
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
          {/* Why this exists — the transparency problem, and ACA attribution */}
          <section className="mb-12 rounded-lg border border-[#E0A458]/35 bg-[#E0A458]/[0.06]">
            <div className="border-l-2 border-[#E0A458] rounded-l-[3px] p-6 sm:p-8">
              <div className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#E0A458] mb-4">
                Why this exists
              </div>
              <h2 className="text-[22px] sm:text-[28px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-5 max-w-[820px] font-display">
                American politics has an epidemic of money and a transparency problem.
              </h2>
              <div className="space-y-4 text-[15px] sm:text-[16px] leading-[1.65] text-[#F5EFE6]/75 max-w-[820px]">
                <p>
                  Americans who try to track the money in politics find it
                  spread across many databases. Each is difficult to access and
                  built for a narrow use. The Quid Pro Quo (QPQ) Tracker
                  combines those separate, tedious datasets into one database
                  that every American can search.
                </p>
                <p>
                  We start from campaign-finance filings. We parsed and labeled
                  federal regulations and the comments filed with regulators
                  such as the SEC and CFTC. We added the federal lobbying
                  disclosure database, the Foreign Agents Registration Act
                  (FARA) database, and election results. You can follow money
                  into the political system and see who it supported. You can
                  see which lobbying and regulatory fights it was part of. And
                  you can follow it all the way to how the outcome affects you.
                </p>
                <p className="text-[#F5EFE6]">
                  Fighting a corrupt system requires transparency. It also
                  requires citizens to understand how that system affects them.
                  The QPQ Tracker exists to show American citizens how money in
                  politics affects them directly.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-[#F5EFE6]/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
                <span className="text-[#F5EFE6]/60">
                  A project of Anti-Corruption Action, a 501(c)(3) nonprofit.
                </span>
                <a
                  href="https://www.anticorruptionaction.org/about"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#E0A458] hover:text-[#F5EFE6] transition-colors"
                >
                  About Anti-Corruption Action &rarr;
                </a>
              </div>
            </div>
          </section>
          {/* Lead callout — the data center study. It has its own hub, */}
          {/* findings, report and case study (/data-centers). Figures are */}
          {/* quoted from the study, where each is verified against the */}
          {/* state filing system or federal record it came from. */}
          <Link
            href="/data-centers"
            className="group block mb-12 rounded-lg border border-[#7FB3D5]/40 bg-[#7FB3D5]/[0.07] hover:bg-[#7FB3D5]/[0.12] hover:border-[#7FB3D5]/60 transition-colors"
          >
            <div className="border-l-2 border-[#7FB3D5] rounded-l-[3px] p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
                <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#7FB3D5]">
                  Lead investigation
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/45 font-medium">
                  {dcStates ?? "—"} states and Washington
                  {dcFirstYear && dcLastYear ? `, ${dcFirstYear}–${dcLastYear}` : ""}
                </span>
              </div>

              <h2 className="text-[22px] sm:text-[27px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-4 max-w-[780px] font-display">
                Who paid for the data centers and what they received
              </h2>

              <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-[#F5EFE6]/70 max-w-[780px] mb-5">
                The payer of record is usually the utility, not the hyperscaler.
                Dominion gave {fmtMillion(dcDominion)} in Virginia. PG&amp;E
                gave {fmtMillion(dcPge)} in California. Both are corporate and
                PAC direct giving in the state filing systems. Georgia
                Power&rsquo;s treasury gave Gov. Brian Kemp&rsquo;s leadership
                committee, Georgians First, $1.125 million in
                six contributions from November 2023 to June 2026. Of that,
                $50,000 came before his May 7, 2024 veto of the bill that would
                have paused the sales-tax exemption. Two $500,000 cheques, $1.0
                million in all, came on October 10, 2025 and January 19, 2026,
                17 and 20 months after the veto. Its employee PAC gave him
                another $25,000 in October 2023. We read the filings beside the
                votes, the vetoes and the commission orders in{" "}
                {dcStates ?? "the"} states, and beside the two floor votes in
                Congress. We verified every figure against the record it came
                from.
              </p>

              <div className="flex flex-wrap gap-x-8 gap-y-3 pt-4 border-t border-[#F5EFE6]/10">
                <div>
                  <div className="text-[17px] text-[#7FB3D5] font-semibold tabular-nums">{dcStates ?? "—"}</div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    states&rsquo; campaign-finance filing systems read, each payer row linked to its filing
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#7FB3D5] font-semibold tabular-nums">{dcLda === null ? "—" : fmtDollar(dcLda)}</div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    of lobbying client spend (LDA, whole filing) on filings that
                    mention data centers (an upper bound)
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#7FB3D5] font-semibold tabular-nums">99&ndash;1</div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    the Senate vote of July 1, 2025 that struck the ten-year
                    moratorium on state AI laws from H.R. 1
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-medium">
                <span className="inline-flex items-center gap-2 text-[#7FB3D5]">
                  Follow the money, state by state
                  <span className="group-hover:translate-x-1 transition-transform">&rarr;</span>
                </span>
                <span className="text-[#F5EFE6]/45">Findings &middot; The report &middot; Case study</span>
              </div>
            </div>
          </Link>
          {/* Case-study callout — "The Rules Came First". Original ACA */}
          {/* investigation of money, lobbying and produce-safety */}
          {/* deregulation. Distinct rust accent so the two case-study boxes */}
          {/* read as different things at a glance. Figures are quoted from */}
          {/* the study, where each is verified against FEC/LDA filings. */}
          <Link
            href="/newsroom/the-rules-came-first"
            className="group block mb-12 rounded-lg border border-[#C4552D]/40 bg-[#C4552D]/[0.06] hover:bg-[#C4552D]/[0.10] hover:border-[#C4552D]/60 transition-colors"
          >
            <div className="border-l-2 border-[#C4552D] rounded-l-[3px] p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
                <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#E8845A]">
                  New case study
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/45 font-medium">
                  An original QPQ Tracker investigation
                </span>
              </div>

              <h2
                className="text-[22px] sm:text-[27px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-4 max-w-[780px] font-display"
              >
                Before the 2026 lettuce outbreak, the produce-safety rules had
                already been rolled back
              </h2>

              <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-[#F5EFE6]/70 max-w-[780px] mb-5">
                Before contaminated lettuce reached American consumers, the
                numeric water-safety standard had been deleted. The
                traceability rule had been defunded. This study reads the
                contribution ledger, the lobbying filings, and the rulemaking
                calendar side by side. Every figure is verified against the FEC
                and the Senate lobbying database.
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
                    of lobbying on &ldquo;Regulation of food safety&rdquo;
                    aimed at Congress, never the FDA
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
          {/* Case-study callout — what the database adds to reporting that */}
          {/* has already been done. Every figure here is quoted from the */}
          {/* companion analysis at /newsroom/michigan-super-pac-primary-2026 */}
          {/* and is itemized there with a primary-source link, so this box */}
          {/* asserts nothing the article does not already evidence. */}
          <Link
            href="/newsroom/michigan-super-pac-primary-2026"
            className="group block mb-12 rounded-lg border border-[#E0A458]/30 bg-[#F5EFE6]/[0.04] hover:bg-[#F5EFE6]/[0.07] hover:border-[#E0A458]/50 transition-colors"
          >
            <div className="border-l-2 border-[#E0A458] rounded-l-[3px] p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
                <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#E0A458]">
                  Case study
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-[#F5EFE6]/45 font-medium">
                  Republished from OpenSecrets, with our analysis
                </span>
              </div>

              <h2
                className="text-[22px] sm:text-[27px] leading-[1.2] tracking-[-0.015em] text-[#F5EFE6] mb-4 max-w-[760px] font-display"
              >
                Outside money ran eleven to one against the winner of
                Michigan&rsquo;s Senate primary. We traced who paid.
              </h2>

              <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-[#F5EFE6]/70 max-w-[760px] mb-5">
                Groups spent $54.3 million for Haley Stevens or against Abdul
                El-Sayed in the August 2026 primary. They spent $5.0 million
                on the other side. El-Sayed won, and won again in November.
                The United Democracy Project (UDP) spent the most, $30.7
                million. Its largest funder is AIPAC&rsquo;s own 501(c)(4)
                treasury, which supplied{" "}
                <strong className="text-[#F5EFE6] font-semibold">$30 million</strong>{" "}
                in the 2026 cycle. That nonprofit does not disclose its own
                donors. Three more nonprofits gave $11.9 million in July to
                groups backing Stevens. Voters first saw those gifts in
                reports filed after the vote.
              </p>

              <div className="flex flex-wrap gap-x-8 gap-y-3 pt-4 border-t border-[#F5EFE6]/10">
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $51.5M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    from AIPAC&rsquo;s own c4 to UDP, 2022&ndash;2026 cycles
                    ($30M in the 2026 cycle)
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $11.9M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    given in July by three nonprofits, first reported after
                    the August 4 primary
                  </div>
                </div>
                <div>
                  <div className="text-[17px] text-[#E0A458] font-semibold tabular-nums">
                    $12M
                  </div>
                  <div className="text-[11px] leading-[1.4] text-[#F5EFE6]/45 max-w-[190px]">
                    from UDP to another super PAC in October, itemized 30 days
                    after the general election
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

          {/* Four stats — concentration outside and inside the database */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 pt-10 border-t border-[#F5EFE6]/15">
            <Stat
              n="0.16%"
              label="of U.S. adults supplied $8.2B of 2024 itemized giving (430,347 donors of $3,300 or more in OpenSecrets' count, against the Census Bureau's 267 million adults)"
            />
            <Stat
              n="80%"
              label="of Americans say big donors have too much influence (Pew)"
            />
            <Stat
              n={num(entryPoints.personDonorCount)}
              label="individual federal donors tracked in this graph (duplicate records combined by name)"
            />
            <Stat
              n={ok ? `${top25Share}%` : "—"}
              label="of that tracked federal individual giving comes from the 25 largest donors"
            />
          </div>
        </div>
      </div>
      {/* The few — named donors with tracked totals */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-8 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The few
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3 font-display"
            >
              Ten donors account for {donorCardsOk ? money(donorCardsTotal) : "\u2014"} in tracked giving.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              These ten are among the largest individual donors tracked in this
              database. The graph holds {num(entryPoints.personDonorCount)}{" "}
              individual federal donors, duplicate records combined by name.
              Their giving spans both parties and every major spending
              vehicle. Each card shows where the largest share of their
              tracked money went. Click through to see the donor&apos;s full
              network: the PACs they fund, the candidates those PACs support
              or oppose, and the policy record that follows.
            </p>
          </div>

          {donorCardsOk ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {cards.map((donor) => (
                <DonorCard key={donor.id} donor={donor} />
              ))}
            </div>
          ) : (
            /* Say the figures are missing rather than showing an empty grid
               under a headline that promises ten donors. */
            <div className="rounded-md border border-[#8B2D1B]/15 bg-white px-5 py-6 text-[13px] leading-[1.6] text-[#3A3530]">
              Donor figures are temporarily unavailable. The database did not
              respond in time for this request. Nothing here is zero. The
              numbers could not be read.{" "}
              <Link href="/leaderboard" className="underline underline-offset-2 hover:text-[#6B1A1A]">
                Try the donor leaderboard
              </Link>{" "}
              or reload in a moment.
            </div>
          )}

          <p className="mt-6 text-[11px] leading-[1.6] text-[#64748B] max-w-[860px]">
            Tracked totals are FEC-itemized federal contributions ingested into
            this database. They are deduplicated for amended filings and span
            the 2016–2024 cycles. Coverage varies by donor, so these are a
            floor, not a full-cycle total. They will differ from figures
            reported elsewhere. Cross-reference:{" "}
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
      {/* Case study — the crypto industry, money in to rules out */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20"
        style={{ background: "#1F1410", color: "#F5EFE6" }}
      >
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
              Case study: what this data can show
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#F5EFE6] mb-3 font-display"
            >
              Crypto industry money in the 2024 elections, and the 2025 law that followed
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#F5EFE6]/65">
              This case follows one industry through one election cycle. It
              runs from donors to PACs, PACs to races, races to legislation,
              and legislation to agency rules. Every step below links into the
              graph. Crypto corporations put more than $170M into intervening
              in 2024 congressional races. That was more than a third of all
              disclosed corporate election spending that cycle{" "}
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
              A short list of corporate and individual funders, including{" "}
              <CaseLink href={`/entity/${IDS.coinbase}`}>Coinbase</CaseLink>,{" "}
              <CaseLink href={`/entity/${IDS.jumpCrypto}`}>Jump Crypto</CaseLink>,{" "}
              <CaseLink href={`/entity/${IDS.andreessen}`}>Marc Andreessen</CaseLink>, and{" "}
              <CaseLink href={`/entity/${IDS.horowitz}`}>Ben Horowitz</CaseLink>,
              supplies the{" "}
              <CaseLink href={`/entity/${IDS.fairshake}`}>Fairshake</CaseLink> super-PAC
              network and its affiliates{" "}
              <CaseLink href={`/entity/${IDS.defendAmericanJobs}`}>Defend American Jobs</CaseLink> and{" "}
              <CaseLink href={`/entity/${IDS.protectProgress}`}>Protect Progress</CaseLink>.
              Coinbase alone gave $75.5M to federal super PACs across the 2024
              FEC cycle. Of that, $73.5M went to Fairshake, Defend American
              Jobs and Protect Progress, and $2.0M to the four congressional
              leadership super PACs. $50.5M arrived before election day. The
              other $25.0M was banked in December 2024, after the votes were
              counted. Each funder&apos;s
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
              . Fairshake&apos;s own FEC-reported outside spending was $40.7M{" "}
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
              Senator <CaseLink href={`/entity/${IDS.brown}`}>Sherrod Brown</CaseLink>.
              Brown chaired the Senate Banking Committee and was among the
              industry&apos;s most prominent skeptics. Fairshake spent $10.0M
              in tracked independent expenditures opposing{" "}
              <CaseLink href={`/entity/${IDS.porter}`}>Katie Porter</CaseLink> in
              California&apos;s open Senate primary.
            </CaseStep>

            <CaseStep step="3" title="The seats change">
              Moreno won. Brown, a three-term incumbent, lost. Porter finished
              third in her primary. By July, the Congress seated in January
              2025 had enacted the GENIUS Act and the House had passed the
              CLARITY Act, the industry&apos;s two priority bills.{" "}
              <CaseLink href="/elections">See every race the money touched →</CaseLink>
            </CaseStep>

            <CaseStep step="4" title="The rules change">
              On July 17, 2025 the{" "}
              <CaseLink href={`/bill/${IDS.clarityAct}`}>CLARITY Act</CaseLink> passed
              the House. On July 18, 2025 the{" "}
              <CaseLink href={`/bill/${IDS.geniusAct}`}>GENIUS Act</CaseLink>, the
              stablecoin framework the industry sought, became law. Since
              then this database has
              tracked {stablecoinRules.rulemakings} distinct federal
              rulemakings implementing that framework
              ({stablecoinRules.finalRules} final, the rest proposed rules).{" "}
              <CaseLink href="/regulations">Follow the rulemaking →</CaseLink>
            </CaseStep>
          </div>

          <div className="mt-12 pt-8 border-t border-[#F5EFE6]/15 flex flex-col sm:flex-row sm:items-center gap-5 justify-between">
            <p className="text-[13px] leading-[1.6] text-[#F5EFE6]/55 max-w-[560px]">
              Every link in this chain is a public record: an FEC filing, a
              certified election result, a roll-call vote or a Federal
              Register entry. All of the conduct on this page is lawful and
              publicly disclosed. We allege no violation of law and make no
              causal claim.
            </p>
            <Link
              href="/explore?start=3cdf9a85-2bf8-4d54-9055-8cdf932bda88"
              className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-md bg-[#E0A458] hover:bg-[#C4873A] text-[15px] text-[#1F1410] transition-colors font-display"
            >
              Open this network in the graph
              <span>→</span>
            </Link>
          </div>
        </div>
      </div>
      {/* Elections reshaped — who concentrated money removed */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18 bg-white">
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-8 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              Elections reshaped
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3 font-display"
            >
              Concentrated money is also spent to defeat incumbents.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Independent-expenditure campaigns funded by a handful of donors
              spent heavily against three Democrats in 2024 primaries. All
              three lost: two incumbents and one open-seat candidate. The
              fourth card shows a split result.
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
                    expenditures opposing him. Politico called it the{" "}
                    <a
                      href={SOURCES.politicoBowman}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 hover:text-[#6B1A1A]"
                    >
                      most expensive House primary
                    </a>{" "}
                    on record. He lost the June 2024 primary with 41.3% of the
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
                    spent $10.0M in tracked independent expenditures opposing
                    her. She finished third in California&apos;s open primary.{" "}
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
                name: "Peter Thiel, 2022",
                office: "A split result",
                body: (
                  <>
                    In 2022, <Link href={`/entity/${IDS.thiel}`} className="underline underline-offset-2 hover:text-[#6B1A1A]">Peter Thiel</Link>{" "}
                    put $20M (tracked) into Saving Arizona PAC, which backed
                    Blake Masters. He put $15M into Protect Ohio Values, which
                    backed J.D. Vance. Vance won his Senate race. Masters lost
                    his. Concentrated money shapes the ballot. But it does not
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
                className="group h-full bg-[#FBF7EF] rounded-md border border-[#8B2D1B]/10 p-5 hover:border-[#8B2D1B]/40 transition-colors"
              >
                <h3
                  className="text-[18px] leading-[1.2] font-display"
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
            ingested into this database. They can undercount full-cycle
            totals reported by the FEC. Every figure links to its filings on
            the entity page.
          </p>
        </div>
      </div>
      {/* The gap — what Americans say vs. what the record shows */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[760px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The gap
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3 font-display"
            >
              Americans of both parties think money runs Washington. This data
              lets you check.
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Polls show what Americans believe about money in politics. Public
              records show what was given and what happened next. The QPQ
              Tracker puts the two side by side.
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
                  { n: "72%", label: "support limits on campaign spending, with comparable majorities in both parties" },
                ].map((s) => (
                  <div key={s.n} className="flex items-baseline gap-4">
                    <div
                      className="text-[34px] leading-none tabular-nums text-[#6B1A1A] w-[86px] shrink-0 font-display"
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
                What the record shows (tracked in this database)
              </div>
              <div className="space-y-5">
                {[
                  {
                    n: money(entryPoints.lobbyingTrackedTotal),
                    label: `in lobbying client spend across ${num(entryPoints.lobbyingFilingCount)} LDA filings, searchable by client, bill and issue`,
                    href: "/lobbying",
                  },
                  {
                    n: num(entryPoints.totalOutcomes),
                    label: "policy outcomes tracked (laws, regulations, executive actions and enforcement), linked to the money around them",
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
                      className="text-[34px] leading-none tabular-nums text-[#6B1A1A] w-[86px] shrink-0 font-display"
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
      {/* Investigation paths — show the graph in action */}
      <div className="px-4 sm:px-6 lg:px-8 py-14 sm:py-18 bg-white">
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[720px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              Start your investigation
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-3 font-display"
            >
              Start with an investigation
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#3A3530]">
              Each of these opens the graph at a key entity. Click any node to
              expand its connections. Donors lead to their PACs, PACs to their
              candidates, and candidates to their votes and to federal
              contracts. Corporate records are available for any donor.
            </p>
          </div>

          {/* Curated investigation paths */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
            {[
              {
                title: "Follow AIPAC’s money",
                subtitle: "$150M+ in tracked receipts to AIPAC’s PAC and the United Democracy Project, 2022–2026 cycles, followed into the Democratic primaries",
                steps: ["Donors", "AIPAC", "United Democracy Project", "Primary challengers", "Votes"],
                href: "/explore?start=3bd220d4-aa74-4708-a9dd-7123a791a290", // AIPAC PAC, C00797670
              },
              {
                title: "Trace crypto to the Senate",
                subtitle: "Fairshake and affiliates spent $135M+ for and against candidates in 2024. See who gave, where it was spent and what legislation followed",
                steps: ["Crypto firms", "Fairshake PAC", "Senate candidates", "Legislation"],
                href: "/explore?start=3cdf9a85-2bf8-4d54-9055-8cdf932bda88", // Fairshake, C00835959
              },
              {
                title: "Defense contractor loop",
                subtitle: "Defense contractor PACs give to members of the committees that authorize Pentagon spending. Trace the donations beside the USASpending.gov contract awards",
                steps: ["Lockheed Martin", "PACs", "Armed Services members", "Federal contracts"],
                href: "/explore?start=80ffe896-f011-42ce-8001-891e8dba15f6", // Lockheed Martin
              },
            ].map((path) => (
              <Link
                key={path.title}
                href={path.href}
                className="group block bg-[#FBF7EF] rounded-md border border-[#8B2D1B]/10 p-6 hover:border-[#8B2D1B]/40 transition-colors"
              >
                <div className="mb-3">
                  <h3
                    className="text-[18px] leading-[1.2] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors font-display"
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

        </div>
      </div>
      {/* Featured story: rendered only while a row is in its active window. */}
      {featuredStory && <FeaturedStory story={featuredStory} />}
      {/* Pattern grid — the same QPQ pattern repeats across sectors */}
      <div className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20" style={{ background: "#FBF7EF" }}>
        <div className="max-w-[1100px] mx-auto">
          <div className="mb-10 max-w-[720px]">
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
              The pattern repeats
            </div>
            <h2
              className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] font-display"
            >
              The same pattern appears across industries
            </h2>
            <p className="mt-4 text-[15px] leading-[1.6] text-[#3A3530]">
              Crypto super PACs spent against the Senate Banking chairman and
              for his challenger. Defense contractor PACs give to the members
              who sit on the committees that authorize their programs. We
              track both the donations and the federal contracts, via
              USASpending.gov. Israel-lobby PACs spend heavily for and against
              candidates in Democratic primaries. Each card lays the money
              beside the policy record that followed. Every donor carries
              corporate records from OpenCorporates.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {sectorCards.map((card) => (
              <InvestigationCard key={card.sector} card={card} />
            ))}
          </div>
          <p className="mt-4 text-[11px] leading-[1.6] text-[#64748B] max-w-[860px]">
            Figures are tracked FEC and state filings ingested into this
            database, one hop from the sector&apos;s own firms and PACs, summed
            across every cycle the tracker holds (2016 to 2026). The candidate
            count beside them is for 2024 alone. Direct
            giving to candidates, independent expenditures for, independent
            expenditures against, and independent expenditures whose filing
            does not record a direction are reported separately and never summed.
            Party, candidate and joint-fundraising committees are not counted
            as sector donors. These cards show no win/loss tallies. The
            elections page counts wins only for candidates whose result is
            sourced. See{" "}
            <Link href="/methodology" className="underline underline-offset-2 hover:text-[#6B1A1A]">methodology</Link>.
          </p>

          <div className="mt-10">
            <Link
              href="/sectors"
              className="inline-flex items-baseline gap-2 text-[14px] text-[#6B1A1A] hover:text-[#8B2D1B] transition-colors font-display"
            >
              <span className="text-[18px]">View all tracked sectors</span>
              <span>→</span>
            </Link>
          </div>
        </div>
      </div>
      {/* Regulations Under Review — Phase 5 P5-T1 */}
      <RegulationsUnderReview data={regsUnderReview} />
      {/* Drill-down strip — entry points to the deeper data */}
      <div
        className="px-4 sm:px-6 lg:px-8 py-12"
        style={{ background: "#1F1410", color: "#F5EFE6" }}
      >
        <div className="max-w-[1100px] mx-auto">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
            Go deeper
          </div>
          <h2
            className="text-[24px] sm:text-[30px] leading-[1.15] tracking-[-0.015em] text-[#F5EFE6] mb-8 max-w-[720px] font-display"
          >
            {num(entryPoints.totalEntities)} entities. {num(entryPoints.totalRelationships)} connections. Start anywhere.
          </h2>

          <ul className="flex flex-wrap gap-x-8 gap-y-3 text-[18px] font-display">
            {[
              { href: "/explore", label: "Connection graph" },
              { href: "/leaderboard", label: "Top donors" },
              { href: "/sectors", label: "By sector" },
              { href: "/regulations", label: "Regulation lobbying" },
              { href: "/elections", label: "Elections" },
              { href: "/timeline", label: "Timeline" },
            ].map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-[#F5EFE6] hover:text-[#E0A458] border-b border-[#F5EFE6]/25 hover:border-[#E0A458] transition-colors"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>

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
            <Link href="/methodology" className="hover:text-[#E0A458] transition-colors underline-offset-2">
              Methodology
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
