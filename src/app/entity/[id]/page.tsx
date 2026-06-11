// src/app/entity/[id]/page.tsx
// Entity profile page showing all information about a single entity.
// Fetches the entity, its donations (given and received), relationships,
// votes, and connected policy outcomes from Supabase.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { EntityGraph } from "@/components/graph/EntityGraph";
import { computeQPQScore } from "@/lib/qpq-score";
import { getMoneyTrail } from "@/lib/queries/money-trail";
import { MoneyTrail } from "@/components/entity/MoneyTrail";
import { MoneyTile } from "@/components/entity/MoneyTile";
import { CoalitionView } from "@/components/entity/CoalitionView";
import { CycleSelector } from "@/components/entity/CycleSelector";
import { getCoalitionStats } from "@/lib/queries/coalition";
import { getDirectContracts, getConnectedCompanyContracts } from "@/lib/queries/government-contracts";
import { GovernmentContractsSection } from "@/components/entity/ContractHoverCard";
import { getEntityNews } from "@/lib/queries/entity-news";
import { getEntityLobbyingProfile } from "@/lib/queries/lobbying";
import { getPacAttributionSummary, getPacAttributionPaths } from "@/lib/queries/pac-attribution";
import { MoneyTrailChain } from "@/components/entity/MoneyTrailChain";

// Color mapping for entity type badges
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

// Human-readable labels for entity types
const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
};

// Human-readable labels for relationship types when the viewed entity
// is the SOURCE of the relationship. Reads like "Bernie Moreno
// donated_to Donald Trump" -> "Donated to Donald Trump".
const REL_LABELS: Record<string, string> = {
  donated_to: "Donated to",
  lobbied_for: "Lobbied for",
  voted_on: "Voted on",
  employed_by: "Employed by",
  appointed: "Appointed",
  advocated_for: "Advocated for",
  advocated_against: "Advocated against",
  opposed: "Opposed",
  enabled: "Enabled",
  benefited: "Benefited",
  gave_money_to: "Gave money to",
  part_of_coalition_with: "Coalition with",
  instrument_of: "Instrument of",
  opposed_candidate_due_to_position_on: "Opposed candidate over",
  supported_candidate_due_to_position_on: "Supported candidate over",
  priority_bill_for: "Priority bill for",
  worked_for: "Worked for",
  invested_in: "Invested in",
  funded_research_at: "Funded research at",
  published_research_for: "Published research for",
  founded: "Founded",
  held_office: "Held office",
  member_of: "Member of",
  oversees: "Oversees",
  investigated_by: "Investigated by",
  defrauded: "Defrauded",
  rebranded_as: "Rebranded as",
  is_target_of: "Targeted by",
  funded_by: "Funded by",
  subsidiary_of: "Subsidiary of",
  owned_by: "Owned by",
  parent_of: "Parent of",
  affiliated_with: "Affiliated with",
  owns_stock_in: "Owns stock in",
  contracted_with: "Contracted with",
};

// Inverse labels: when the viewed entity is the TARGET of the
// relationship the row reads in the wrong direction without
// rewording. The bug surfaced May 2026 had AIPAC's profile reading
// "Donated to (target) Miriam Adelson" when the underlying row was
// "Adelson donated_to AIPAC". Inverse phrasing fixes that ambiguity.
// Symmetric relationships like coalition_with can keep the same label.
const REL_LABELS_TARGET: Record<string, string> = {
  donated_to: "Received donation from",
  gave_money_to: "Received money from",
  lobbied_for: "Lobbied by",
  employed_by: "Employs",
  worked_for: "Employed",
  appointed: "Appointed by",
  enabled: "Enabled by",
  benefited: "Benefited by",
  instrument_of: "Has as instrument",
  founded: "Founded by",
  funded_research_at: "Hosts research funded by",
  funded_by: "Funder of",
  invested_in: "Has investor",
  investigated_by: "Investigates",
  defrauded: "Defrauded by",
  rebranded_as: "Rebranded from",
  is_target_of: "Targeting",
  held_office: "Office held by",
  member_of: "Member includes",
  oversees: "Overseen by",
  advocated_for: "Advocated for by",
  advocated_against: "Advocated against by",
  opposed: "Opposed by",
  priority_bill_for: "Priority bill of",
  published_research_for: "Hosted research from",
  subsidiary_of: "Parent of",
  owned_by: "Owner of",
  parent_of: "Subsidiary of",
  owns_stock_in: "Stock held by",
  contracted_with: "Contracted by",
  // Symmetric relationships keep the same wording in both directions.
  part_of_coalition_with: "Coalition with",
  affiliated_with: "Affiliated with",
};

function relLabelForTarget(rel: string): string {
  return REL_LABELS_TARGET[rel] || REL_LABELS[rel] || rel;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(date: string | null): string {
  if (!date) return "Unknown";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("entities")
    .select("name, type")
    .eq("id", id)
    .maybeSingle();

  if (!data) return { title: "Entity Not Found" };
  return {
    title: `${data.name} - ${TYPE_LABELS[data.type] || data.type}`,
    description: `Profile of ${data.name} showing all connections, donations, and policy outcomes.`,
  };
}

export default async function EntityProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cycle?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = createServiceClient();

  // Parse the optional cycle filter from URL search params (e.g. ?cycle=2024).
  // When set, donation queries and stat tiles scope to that election cycle.
  const selectedCycle = sp.cycle ? parseInt(sp.cycle, 10) : null;
  const validCycle = selectedCycle && !isNaN(selectedCycle) ? selectedCycle : null;

  // Fetch the entity
  const { data: entity } = await supabase
    .from("entities")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!entity) notFound();

  // Discover which cycles this entity has donation data in (for the
  // cycle selector UI). We query distinct cycle values from both given
  // and received donations.
  const { data: givenCycles } = await supabase
    .from("donations")
    .select("cycle")
    .eq("donor_id", id)
    .not("cycle", "is", null);
  const { data: receivedCycles } = await supabase
    .from("donations")
    .select("cycle")
    .eq("recipient_id", id)
    .not("cycle", "is", null);
  const cycleSet = new Set<number>();
  for (const r of givenCycles ?? []) if (r.cycle) cycleSet.add(Number(r.cycle));
  for (const r of receivedCycles ?? []) if (r.cycle) cycleSet.add(Number(r.cycle));
  const availableCycles = Array.from(cycleSet).sort((a, b) => b - a);

  // Build donation queries with optional cycle filter
  let givenQuery = supabase
    .from("donations")
    .select("id, amount, date, cycle, type, recipient_id")
    .eq("donor_id", id)
    .order("amount", { ascending: false })
    .limit(50);
  if (validCycle) givenQuery = givenQuery.eq("cycle", validCycle);
  const { data: donationsGiven } = await givenQuery;

  // Fetch donations received by this entity. We filter excluded
  // metadata.type values in JS after the query — PostgREST .not()
  // drops null-type rows and .or() with JSON paths is fragile.
  let receivedQuery = supabase
    .from("donations")
    .select("id, amount, date, cycle, type, donor_id, metadata")
    .eq("recipient_id", id)
    .order("amount", { ascending: false })
    .limit(50);
  if (validCycle) receivedQuery = receivedQuery.eq("cycle", validCycle);
  const { data: donationsReceived } = await receivedQuery;

  // Aggregate query — sums every donation, not just the top 50 we display.
  // Without this the stat tiles would silently understate any entity that
  // has more than 50 donor rows.
  let receivedAggQuery = supabase
    .from("donations")
    .select("amount, type, metadata")
    .eq("recipient_id", id);
  if (validCycle) receivedAggQuery = receivedAggQuery.eq("cycle", validCycle);
  const { data: receivedAgg } = await receivedAggQuery;

  let givenAggQuery = supabase
    .from("donations")
    .select("amount, type, metadata")
    .eq("donor_id", id);
  if (validCycle) givenAggQuery = givenAggQuery.eq("cycle", validCycle);
  const { data: givenAgg } = await givenAggQuery;

  // Look up names for donation counterparts
  const counterpartIds = new Set<string>();
  for (const d of donationsGiven ?? []) if (d.recipient_id) counterpartIds.add(d.recipient_id);
  for (const d of donationsReceived ?? []) if (d.donor_id) counterpartIds.add(d.donor_id);

  const nameMap = new Map<string, string>();
  if (counterpartIds.size > 0) {
    // Chunk the IDs to avoid URL length limits
    const idArr = Array.from(counterpartIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data: names } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", chunk);
      for (const n of names ?? []) nameMap.set(n.id, n.name);
    }
  }

  // Fetch relationships where this entity is the source
  const { data: relsAsSource } = await supabase
    .from("relationships")
    .select("id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata")
    .eq("source_entity_id", id)
    .limit(100);

  // Fetch relationships where this entity is the target
  const { data: relsAsTarget } = await supabase
    .from("relationships")
    .select("id, source_entity_id, relationship_type, description, date, source_url, metadata")
    .eq("target_entity_id", id)
    .limit(100);

  // Look up names for relationship counterparts
  const relEntityIds = new Set<string>();
  for (const r of relsAsSource ?? []) if (r.target_entity_id) relEntityIds.add(r.target_entity_id);
  for (const r of relsAsTarget ?? []) if (r.source_entity_id) relEntityIds.add(r.source_entity_id);

  const relNameMap = new Map<string, string>();
  if (relEntityIds.size > 0) {
    const idArr = Array.from(relEntityIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data: names } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", chunk);
      for (const n of names ?? []) relNameMap.set(n.id, n.name);
    }
  }

  // Lobbying client spend (P7-T10). Sum LDA filings where this entity
  // is the client. Also pull all filings for related entities the
  // entity is `instrument_of` or in coalition with — covers cases like
  // AIPAC where the lobbying registers under "AMERICAN ISRAEL PUBLIC
  // AFFAIRS COMMITTEE" (the 501c4) but readers expect to see it on
  // the AIPAC PAC profile.
  const lobbyingClientIds = new Set<string>([id]);
  for (const r of relsAsSource ?? []) {
    if (r.relationship_type === "instrument_of" && r.target_entity_id) lobbyingClientIds.add(r.target_entity_id);
  }
  for (const r of relsAsTarget ?? []) {
    if (r.relationship_type === "instrument_of" && r.source_entity_id) lobbyingClientIds.add(r.source_entity_id);
  }
  const { data: lobbyingFilings } = await supabase
    .from("lobbying_filings")
    .select("amount, filing_year, filing_period, source_url, client_entity_id")
    .in("client_entity_id", Array.from(lobbyingClientIds))
    .order("filing_year", { ascending: false });
  const totalLobbying = (lobbyingFilings ?? []).reduce(
    (s, f) => s + (Number(f.amount) || 0), 0
  );
  const lobbyingByYear = new Map<number, number>();
  for (const f of lobbyingFilings ?? []) {
    const y = Number(f.filing_year);
    if (!y) continue;
    lobbyingByYear.set(y, (lobbyingByYear.get(y) || 0) + (Number(f.amount) || 0));
  }
  const recentLobbying = (lobbyingByYear.get(2024) || 0) + (lobbyingByYear.get(2025) || 0);

  // Coalition aggregation (P7-T9). For multi-PAC operations like AIPAC + UDP
  // or Fairshake + DAJ + Protect Progress, walk part_of_coalition_with and
  // instrument_of edges and sum tracked donations across the whole coalition.
  // Returns members.length === 1 if the entity isn't part of a coalition.
  const coalitionStats = await getCoalitionStats(supabase, id);

  // Look up policy outcome names for relationships targeting outcomes
  const outcomeIds = new Set<string>();
  for (const r of relsAsSource ?? []) if (r.target_outcome_id) outcomeIds.add(r.target_outcome_id);

  const outcomeMap = new Map<string, string>();
  if (outcomeIds.size > 0) {
    const idArr = Array.from(outcomeIds);
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", idArr);
    for (const o of outcomes ?? []) outcomeMap.set(o.id, o.title);
  }

  // Fetch votes by this entity
  const { data: votes } = await supabase
    .from("votes")
    .select("id, outcome_id, chamber, vote_position, vote_date, roll_number")
    .eq("member_entity_id", id)
    .order("vote_date", { ascending: false })
    .limit(50);

  // Look up outcome names for votes
  const voteOutcomeIds = new Set<string>();
  for (const v of votes ?? []) if (v.outcome_id) voteOutcomeIds.add(v.outcome_id);

  const voteOutcomeMap = new Map<string, string>();
  if (voteOutcomeIds.size > 0) {
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", Array.from(voteOutcomeIds));
    for (const o of outcomes ?? []) voteOutcomeMap.set(o.id, o.title);
  }

  // Fetch election results for this entity (if it's a candidate)
  const { data: electionResults } = await supabase
    .from("election_results")
    .select("id, election_year, office, state, party, won, total_raised, total_pac_money, vote_share")
    .eq("candidate_entity_id", id)
    .order("election_year", { ascending: false });

  // Compute stats from the AGGREGATE query (every donation row), not the
  // top-50 display set. Without this the stat tiles silently understated
  // any entity with more than 50 inflows.
  //
  // Break received money into three buckets because direct contributions
  // and IE-supporting and IE-opposing are legally and politically distinct.
  //   - Direct: dollars that flowed INTO the entity's committee.
  //   - IE supporting: super-PAC dollars spent FOR this candidate on ads
  //     and mailers. The money funded vendors, not the candidate.
  //   - IE opposing: super-PAC dollars spent AGAINST this candidate. This
  //     is not money received by the entity — it is money spent to defeat
  //     them. Rendering it as inflow is a credibility bug that the May
  //     2026 audit caught on 110 entity profiles (Sherrod Brown's profile
  //     was showing ~$60M of crypto IEs that paid to defeat him as
  //     "incoming donations").
  type DonationAggRow = {
    amount: number | string;
    type: string | null;
    metadata: { support_oppose?: string } | null;
  };
  const totalGiven = (givenAgg ?? []).reduce(
    (sum: number, d: DonationAggRow) => sum + Number(d.amount),
    0,
  );
  const totalReceivedDirect = (receivedAgg ?? [])
    .filter((d: DonationAggRow) => d.type !== "independent_expenditure")
    .reduce((sum: number, d: DonationAggRow) => sum + Number(d.amount), 0);
  // IE with support_oppose === "S" is money spent supporting the entity.
  // IE with support_oppose === "O" is money spent opposing them.
  // IE with null support_oppose is UNKNOWN direction — per credibility
  // invariant #1, do not assume it's supporting. Bucket it separately.
  const totalReceivedIESupport = (receivedAgg ?? [])
    .filter(
      (d: DonationAggRow) =>
        d.type === "independent_expenditure" &&
        d.metadata?.support_oppose === "S",
    )
    .reduce((sum: number, d: DonationAggRow) => sum + Number(d.amount), 0);
  const totalReceivedIEOppose = (receivedAgg ?? [])
    .filter(
      (d: DonationAggRow) =>
        d.type === "independent_expenditure" && d.metadata?.support_oppose === "O",
    )
    .reduce((sum: number, d: DonationAggRow) => sum + Number(d.amount), 0);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const totalReceivedIEUnknown = (receivedAgg ?? [])
    .filter(
      (d: DonationAggRow) =>
        d.type === "independent_expenditure" &&
        d.metadata?.support_oppose !== "S" &&
        d.metadata?.support_oppose !== "O",
    )
    .reduce((sum: number, d: DonationAggRow) => sum + Number(d.amount), 0);
  // The "tracked received" line uses direct + IE-supporting only.
  // IE-opposing is money spent AGAINST the entity. IE with unknown
  // direction is excluded to avoid misrepresentation (credibility
  // invariant #1 — no unlabeled partial figures).
  const totalReceived = totalReceivedDirect + totalReceivedIESupport;
  const totalRelationships = (relsAsSource?.length ?? 0) + (relsAsTarget?.length ?? 0);

  // Metadata fields
  const meta = entity.metadata as Record<string, unknown> ?? {};
  const sectors = (entity.sectors as string[]) ?? [];

  // Compute QPQ Score for person entities (legislators)
  const isLegislator = entity.type === "person" && (votes?.length ?? 0) > 0;
  const qpq = isLegislator ? await computeQPQScore(id) : null;

  // Money Trail (Phase 3 P3-T3). The Money Trail is the new editorial
  // narrative block that replaces the disconnected stat tiles for
  // entities with enough connected data. We render it when it has at
  // least 3 rows; otherwise the page falls back to showing the stat
  // tiles as the primary content.
  // Fetch money trail with a timeout guard so a slow Supabase response
  // doesn't 504 the entire page. 15 rows is enough data for narrative
  // aggregation (typically 3-5 counterparty paragraphs).
  let moneyTrail: Awaited<ReturnType<typeof getMoneyTrail>> = [];
  try {
    moneyTrail = await Promise.race([
      getMoneyTrail(id, 15),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("money-trail-timeout")), 4000),
      ),
    ]);
  } catch {
    // If the money trail query times out, skip it — the page still
    // renders with dossier, graph, and other sections.
  }
  const showMoneyTrail = moneyTrail.length >= 3;

  // PAC Chain Attribution (Phase 9 P9-T4). Shows end-to-end money flow
  // paths from original donors through intermediary PACs to the terminal
  // candidate. Uses the pac_attribution table (migration 088) populated
  // by the pac-chain-attribution.js script.
  let pacSummary: Awaited<ReturnType<typeof getPacAttributionSummary>> = [];
  let pacPaths: Awaited<ReturnType<typeof getPacAttributionPaths>> = [];
  try {
    pacSummary = await Promise.race([
      getPacAttributionSummary(id),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("pac-attribution-timeout")), 4000),
      ),
    ]);
    // Fetch detailed paths for up to the first 8 summary rows so the
    // component can show hop-by-hop chains inline.
    if (pacSummary.length > 0) {
      const pathPromises = pacSummary.slice(0, 8).map((row) =>
        getPacAttributionPaths(row.origin.id, row.terminal.id, row.cycle),
      );
      const pathResults = await Promise.race([
        Promise.all(pathPromises),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("pac-paths-timeout")), 4000),
        ),
      ]);
      pacPaths = pathResults.flat();
    }
  } catch {
    // If pac attribution queries time out, skip — the page still renders
    // with all other sections.
  }

  // ── Dark Money Spending (Phase 10 P10-T5) ──────────────────────────
  //
  // Dark money = election spending by entities that do not disclose their
  // donors.  Two filing types:
  //   Form 5 → independent_expenditure type in donations table where
  //            donor has metadata.dark_money_filer = true
  //   Form 9 → electioneering_communication type in donations table
  //
  // We query BOTH directions: money this entity SPENT as dark money
  // (entity is the donor), and dark money spent targeting this entity
  // (entity is the recipient).
  //
  // Schedule I grants (IRS 990) — inter-nonprofit transfers that fund
  // dark money operations. Stored as "gave_money_to" relationships
  // with metadata.source_type = "irs_990_schedule_i".

  // Dark money this entity SPENT (Form 5 IEs + Form 9 ECs as donor)
  const { data: darkMoneySpentIE } = await supabase
    .from("donations")
    .select("id, amount, date, recipient_id, metadata, type")
    .eq("donor_id", id)
    .eq("type", "independent_expenditure")
    .order("amount", { ascending: false })
    .limit(50);

  const { data: darkMoneySpentEC } = await supabase
    .from("donations")
    .select("id, amount, date, recipient_id, metadata, type")
    .eq("donor_id", id)
    .eq("type", "electioneering_communication")
    .order("amount", { ascending: false })
    .limit(50);

  // Dark money TARGETING this entity (Form 5 IEs + Form 9 ECs as recipient)
  const { data: darkMoneyTargetingIE } = await supabase
    .from("donations")
    .select("id, amount, date, donor_id, metadata, type")
    .eq("recipient_id", id)
    .eq("type", "independent_expenditure")
    .order("amount", { ascending: false })
    .limit(50);

  const { data: darkMoneyTargetingEC } = await supabase
    .from("donations")
    .select("id, amount, date, donor_id, metadata, type")
    .eq("recipient_id", id)
    .eq("type", "electioneering_communication")
    .order("amount", { ascending: false })
    .limit(50);

  // Aggregate dark money totals (all rows, not just top 50)
  const { data: dmSpentIEAgg } = await supabase
    .from("donations")
    .select("amount")
    .eq("donor_id", id)
    .eq("type", "independent_expenditure");
  const { data: dmSpentECAgg } = await supabase
    .from("donations")
    .select("amount")
    .eq("donor_id", id)
    .eq("type", "electioneering_communication");

  const totalDarkMoneyIESpent = (dmSpentIEAgg ?? []).reduce(
    (s, r) => s + Number(r.amount), 0
  );
  const totalDarkMoneyECSpent = (dmSpentECAgg ?? []).reduce(
    (s, r) => s + Number(r.amount), 0
  );
  const totalDarkMoneySpent = totalDarkMoneyIESpent + totalDarkMoneyECSpent;

  // Check if this entity is a dark money filer
  const isDarkMoneyFiler = meta.dark_money_filer === true ||
    ((entity.external_ids as Record<string, string> | null)?.fec_committee_id || "").startsWith("C9");

  // Schedule I grant relationships — giving and receiving
  const { data: scheduleIGiven } = await supabase
    .from("relationships")
    .select("id, target_entity_id, description, date, source_url, metadata")
    .eq("source_entity_id", id)
    .eq("relationship_type", "gave_money_to")
    .not("metadata->>source_type", "is", null)
    .eq("metadata->>source_type", "irs_990_schedule_i")
    .order("date", { ascending: false })
    .limit(50);

  const { data: scheduleIReceived } = await supabase
    .from("relationships")
    .select("id, source_entity_id, description, date, source_url, metadata")
    .eq("target_entity_id", id)
    .eq("relationship_type", "gave_money_to")
    .not("metadata->>source_type", "is", null)
    .eq("metadata->>source_type", "irs_990_schedule_i")
    .order("date", { ascending: false })
    .limit(50);

  const totalScheduleIGiven = (scheduleIGiven ?? []).reduce(
    (s, r) => s + Number((r.metadata as Record<string, unknown>)?.amount || 0), 0
  );
  const totalScheduleIReceived = (scheduleIReceived ?? []).reduce(
    (s, r) => s + Number((r.metadata as Record<string, unknown>)?.amount || 0), 0
  );

  // Collect entity names for dark money counterparts
  const dmCounterpartIds = new Set<string>();
  for (const d of darkMoneySpentIE ?? []) if (d.recipient_id) dmCounterpartIds.add(d.recipient_id);
  for (const d of darkMoneySpentEC ?? []) if (d.recipient_id) dmCounterpartIds.add(d.recipient_id);
  for (const d of darkMoneyTargetingIE ?? []) if (d.donor_id) dmCounterpartIds.add(d.donor_id);
  for (const d of darkMoneyTargetingEC ?? []) if (d.donor_id) dmCounterpartIds.add(d.donor_id);
  for (const r of scheduleIGiven ?? []) if (r.target_entity_id) dmCounterpartIds.add(r.target_entity_id);
  for (const r of scheduleIReceived ?? []) if (r.source_entity_id) dmCounterpartIds.add(r.source_entity_id);

  const dmNameMap = new Map<string, string>();
  if (dmCounterpartIds.size > 0) {
    const idArr = Array.from(dmCounterpartIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data: names } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", chunk);
      for (const n of names ?? []) dmNameMap.set(n.id, n.name);
    }
  }

  // Determine if dark money section should render
  const hasDarkMoneyData =
    totalDarkMoneySpent > 0 ||
    (darkMoneyTargetingIE?.length ?? 0) > 0 ||
    (darkMoneyTargetingEC?.length ?? 0) > 0 ||
    (scheduleIGiven?.length ?? 0) > 0 ||
    (scheduleIReceived?.length ?? 0) > 0;

  // Government contracts — for company profiles, fetch contracts received
  // directly; for politician profiles, traverse stock holdings, donations,
  // and employment to find connected companies and their contracts.
  const isCompanyProfile = entity.type === "organization";
  const directContracts = isCompanyProfile ? await getDirectContracts(id) : [];
  const connectedContractBundles = !isCompanyProfile ? await getConnectedCompanyContracts(id) : [];

  // Recent news articles linked to this entity via the news_articles table.
  // Uses the get_entity_news() Postgres function (migration 078).
  const newsArticles = await getEntityNews(id, 5);

  // Detailed lobbying profile — issue breakdown, lobbyist roster, bills
  // lobbied. Only populated when entity has lobbying_filings as client.
  const lobbyingProfile = await getEntityLobbyingProfile(id);

  // Compute net flow direction
  const netFlow = totalGiven - totalReceived;
  // Net flow label discloses that the figure is computed from QPQ-tracked
  // donations only, not the entity's full FEC cycle activity. Per the
  // credibility invariants, no bare "Net Donor / Net Recipient" labels.
  const flowLabel = netFlow > 0
    ? "Tracked giving exceeds tracked receipts by"
    : netFlow < 0
    ? "Tracked receipts exceed tracked giving by"
    : "Tracked giving and receipts net to";
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const flowColor = netFlow > 0 ? "text-green-700" : netFlow < 0 ? "text-blue-700" : "text-[#64748B]";

  return (
    <div className="max-w-4xl mx-auto">
      <Link
        href="/"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-6 inline-block transition-colors"
      >
        &larr; Back to Influence Map
      </Link>

      {/* Dossier header */}
      <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden mb-8">
        <div className="bg-gradient-to-r from-[#1a1a2e] to-[#16213e] px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-[10px] text-white/50 uppercase tracking-widest">
                  Entity Dossier
                </span>
                <span className={`text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${TYPE_COLORS[entity.type] || "bg-[#F5F7FA] text-[#10132A]"}`}>
                  {TYPE_LABELS[entity.type] || entity.type}
                </span>
                {/* FEC reconciliation badge — shows when our SUM(donations) compared
                    to ReadTheDonation's FEC total has been computed (Phase 0 P0-T4).
                    Verified within 5%: green check.
                    Divergent more than 5%: yellow warning with the percentage. */}
                {meta.fec_verified === true && (
                  <span
                    className="text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-green-500/15 text-green-200"
                    title={`Reconciled to FEC within ${
                      typeof meta.fec_divergence_pct === "object" && meta.fec_divergence_pct !== null
                        ? Math.round(Math.min(
                            (meta.fec_divergence_pct as Record<string, number>).inflow ?? 100,
                            (meta.fec_divergence_pct as Record<string, number>).outflow ?? 100
                          ))
                        : meta.fec_divergence_pct ?? 5
                    }% via ReadTheDonation.com`}
                  >
                    FEC verified
                  </span>
                )}
                {meta.fec_verified === false && meta.fec_divergence_pct != null ? (
                  <span
                    className="text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-yellow-500/15 text-yellow-200"
                    title={`Our database total differs from FEC by ${
                      typeof meta.fec_divergence_pct === "object" && meta.fec_divergence_pct !== null
                        ? Math.round(Math.max(
                            (meta.fec_divergence_pct as Record<string, number>).inflow ?? 0,
                            (meta.fec_divergence_pct as Record<string, number>).outflow ?? 0
                          ))
                        : Number(meta.fec_divergence_pct) || 0
                    }% (via ReadTheDonation.com)`}
                  >
                    {`Differs from FEC by ${
                      typeof meta.fec_divergence_pct === "object" && meta.fec_divergence_pct !== null
                        ? Math.round(Math.max(
                            (meta.fec_divergence_pct as Record<string, number>).inflow ?? 0,
                            (meta.fec_divergence_pct as Record<string, number>).outflow ?? 0
                          ))
                        : Number(meta.fec_divergence_pct) || 0
                    }%`}
                  </span>
                ) : null}
                {(entity.external_ids as Record<string, unknown> | null)?.littlesis_id ? (
                  <a
                    href={`https://littlesis.org/entities/${(entity.external_ids as Record<string, unknown>).littlesis_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 transition-colors"
                    title="This entity is cross-referenced with the LittleSis power-mapping database (CC BY-SA 4.0)"
                  >
                    LittleSis linked
                  </a>
                ) : null}
              </div>
              <h1 className="text-[24px] font-normal tracking-[-0.02em] text-white mb-2">
                {entity.name}
              </h1>
              {Boolean(meta.party || meta.state || meta.country) && (
                <p className="text-[13px] text-white/60">
                  {[meta.party as string, meta.state as string, meta.country as string].filter(Boolean).join(" \u00B7 ")}
                </p>
              )}
            </div>
            {/* Net flow indicator */}
            {(totalGiven > 0 || totalReceived > 0) && (
              <div className="text-right flex-shrink-0 max-w-[260px]">
                <p className="text-[10px] text-white/40 uppercase tracking-wide mb-0.5 leading-tight">
                  {flowLabel}
                </p>
                <p
                  className="text-[20px] font-mono text-white/90"
                  title="Computed from QPQ-tracked donations only. Not the full FEC cycle activity for this entity."
                >
                  {formatCurrency(Math.abs(netFlow))}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4">
          {entity.description && (
            <p className="text-[13px] text-[#64748B] leading-relaxed mb-3">
              {entity.description}
            </p>
          )}
          {/* LittleSis summary — longer narrative from the LittleSis database,
              shown when the entity has been crosswalked and enriched */}
          {meta.littlesis_summary ? (
            <details className="mb-3">
              <summary className="text-[11px] text-[#94A3B8] cursor-pointer hover:text-[#64748B]">
                Additional context from LittleSis
              </summary>
              <p className="text-[12px] text-[#64748B] leading-relaxed mt-2 pl-3 border-l-2 border-purple-200">
                {String(meta.littlesis_summary).length > 800
                  ? String(meta.littlesis_summary).slice(0, 800) + "..."
                  : String(meta.littlesis_summary)}
              </p>
              <p className="text-[9px] text-[#94A3B8] mt-1 pl-3">
                Source:{" "}
                <a
                  href={`https://littlesis.org/entities/${(entity.external_ids as Record<string, unknown> | null)?.littlesis_id || ""}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] hover:underline"
                >
                  LittleSis
                </a>{" "}
                (CC BY-SA 4.0, Public Accountability Initiative)
              </p>
            </details>
          ) : null}
          {sectors.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {sectors.map((s: string) => (
                <span key={s} className="text-[10px] bg-[#F5F7FA] text-[#64748B] px-2 py-0.5 rounded">
                  {s.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          )}

          {/* Cycle selector — lets readers toggle between election cycles
              (e.g. 2024, 2022, 2020) when multi-cycle data exists. Only
              renders when there are 2+ distinct cycles in the entity's
              donation data. */}
          {availableCycles.length > 1 && (
            <div className="pt-3 border-t border-[#F0F2F4] mb-3">
              <CycleSelector
                availableCycles={availableCycles}
                activeCycle={validCycle}
              />
              {validCycle && (
                <p className="text-[10px] text-[#94A3B8] mt-1.5">
                  Showing {validCycle} election cycle only. Figures below reflect this cycle.
                </p>
              )}
            </div>
          )}

          {/* Stats row. When the entity has independent expenditure money
              flowing in, break the Received tile into two tiles so users see
              direct contributions and IE-supporting spending as separate
              categories. */}
          <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 ${availableCycles.length <= 1 ? "pt-3 border-t border-[#F0F2F4]" : ""}`}>
            <MoneyTile
              amount={totalGiven}
              metric={entity.type === "pac" ? "tracked_pac_giving" : "tracked_direct_giving"}
              tone="given"
              fecCommitteeId={(entity.external_ids || {}).fec_committee_id || null}
            />
            {/*
              Three-bucket inflow rendering. We split independent expenditures
              by support_oppose so a candidate's profile does not display
              attack-ad money as if it were donations received. Each tile is
              only rendered when its bucket is non-zero, so a simple direct-
              contribution-only entity collapses to a single tile.
            */}
            {totalReceivedDirect > 0 && (
              <MoneyTile
                amount={totalReceivedDirect}
                metric={entity.type === "pac" ? "tracked_receipts" : "tracked_donations_to_candidate"}
                tone="received"
                fecCommitteeId={(entity.external_ids || {}).fec_committee_id || null}
              />
            )}
            {totalReceivedIESupport > 0 && (
              <MoneyTile
                amount={totalReceivedIESupport}
                metric="independent_expenditures_supporting"
                tone="ie"
              />
            )}
            {totalReceivedIEOppose > 0 && (
              <MoneyTile
                amount={totalReceivedIEOppose}
                metric="independent_expenditures_opposing"
                tone="ie_oppose"
              />
            )}
            {totalReceivedDirect === 0 && totalReceivedIESupport === 0 && totalReceivedIEOppose === 0 && (
              <MoneyTile
                amount={0}
                metric={entity.type === "pac" ? "tracked_receipts" : "tracked_donations_to_candidate"}
                tone="received"
                fecCommitteeId={(entity.external_ids || {}).fec_committee_id || null}
              />
            )}
            {totalLobbying > 0 && (
              <MoneyTile
                amount={recentLobbying > 0 ? recentLobbying : totalLobbying}
                metric="lobbying_client_spend"
                tone="warn"
              />
            )}
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">Connections</p>
              <p className="text-[16px] font-mono text-[#10132A]">{totalRelationships}</p>
            </div>
            {(votes?.length ?? 0) > 0 && (
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">Votes</p>
              <p className="text-[16px] font-mono text-purple-700">{votes?.length ?? 0}</p>
            </div>
            )}
            {qpq?.score != null && (
              <div>
                <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">
                  QPQ Score
                </p>
                <p className={`text-[16px] font-mono ${
                  qpq.score >= 0.8 ? "text-red-600" :
                  qpq.score >= 0.6 ? "text-orange-600" :
                  "text-[#10132A]"
                }`}>
                  {(qpq.score * 100).toFixed(0)}%
                </p>
                <p className="text-[9px] text-[#94A3B8]">
                  {qpq.alignedVotes}/{qpq.totalTrackable} aligned
                </p>
              </div>
            )}
          </div>

          {/* QPQ Score methodology note */}
          {qpq?.score != null && (
            <div className="mt-3 pt-3 border-t border-[#F0F2F4]">
              <p className="text-[10px] text-[#94A3B8] leading-relaxed">
                The QPQ Score measures how often this legislator voted in line with
                their donors&apos; advocacy positions. {qpq.alignedVotes} of{" "}
                {qpq.totalTrackable} trackable votes aligned with donor interests
                across {qpq.donorCount} donors. This metric shows correlation, not
                causation.
              </p>
            </div>
          )}

          {/* Coalition view (P7-T9). Shown when the entity is part of a
              multi-PAC operation (AIPAC + UDP, Fairshake + DAJ + Protect
              Progress, etc). Combined totals match the figures public sources
              quote in coverage. */}
          <CoalitionView rootName={entity.name} stats={coalitionStats} />
        </div>
      </div>

      {/* Money Trail — Phase 3 P3-T3.
          When the entity has at least 3 trail rows we render the new
          editorial Money Trail block as the primary narrative content.
          When the trail is shorter, we fall through to the existing
          Connection Graph + stats which work well for sparser entities. */}
      {showMoneyTrail && (
        <MoneyTrail entityName={entity.name} rows={moneyTrail} />
      )}

      {/* PAC Chain Attribution — Phase 9 P9-T4.
          Shows attributed money flow paths from original donors through
          intermediary PACs to the terminal candidate. Renders only when
          there is pac_attribution data for this entity. */}
      {pacSummary.length > 0 && (
        <MoneyTrailChain
          entityId={id}
          entityName={entity.name}
          summaryRows={pacSummary}
          detailPaths={pacPaths}
        />
      )}

      {/* ── Dark Money Spending — Phase 10 P10-T5 ──────────────────
          Per credibility invariant #1: every dark money figure carries a
          methodology label explaining what it measures.  Never aggregated
          with disclosed-donor spending into a single unlabeled total.

          Renders only when this entity has dark money data (as spender,
          target, or grant chain participant). */}
      {hasDarkMoneyData && (
        <div className="mb-10">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-1">
            Dark Money Spending
          </h2>
          <p className="text-[12px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
            Election spending by organizations that do not disclose their donors.
            Dark money flows through 501(c)(4) social welfare organizations,
            501(c)(6) trade associations, and similar entities that are not required
            to reveal their funders. Figures below are never combined with
            disclosed-donor totals.
          </p>

          {/* Dark money stat tiles — methodology-labeled */}
          {totalDarkMoneySpent > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
              {totalDarkMoneyIESpent > 0 && (
                <MoneyTile
                  amount={totalDarkMoneyIESpent}
                  metric="dark_money_form5_ies"
                  tone="warn"
                />
              )}
              {totalDarkMoneyECSpent > 0 && (
                <MoneyTile
                  amount={totalDarkMoneyECSpent}
                  metric="dark_money_form9_ecs"
                  tone="warn"
                />
              )}
              {totalDarkMoneyIESpent > 0 && totalDarkMoneyECSpent > 0 && (
                <MoneyTile
                  amount={totalDarkMoneySpent}
                  metric="dark_money_combined"
                  tone="warn"
                />
              )}
            </div>
          )}

          {/* Dark money spending table — Form 5 IEs this entity filed */}
          {(darkMoneySpentIE?.length ?? 0) > 0 && (
            <div className="mb-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-2">
                Form 5 Independent Expenditures Filed
              </p>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded">
                <table className="w-full text-sm">
                  <thead className="bg-[#44403C] text-left text-white/80">
                    <tr>
                      <th className="px-4 py-2 font-medium">Target Candidate</th>
                      <th className="px-4 py-2 font-medium text-right">Amount</th>
                      <th className="px-4 py-2 font-medium">Support/Oppose</th>
                      <th className="px-4 py-2 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {(darkMoneySpentIE ?? []).slice(0, 20).map((d) => {
                      const so = (d.metadata as Record<string, string> | null)?.support_oppose;
                      return (
                        <tr key={d.id} className="hover:bg-[#F5F7FA]">
                          <td className="px-4 py-2">
                            {d.recipient_id ? (
                              <Link href={`/entity/${d.recipient_id}`} className="text-[#2563EB] hover:underline">
                                {dmNameMap.get(d.recipient_id) || d.recipient_id}
                              </Link>
                            ) : "Unknown"}
                          </td>
                          <td className="px-4 py-2 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                          <td className="px-4 py-2">
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium uppercase ${
                              so === "S" ? "bg-green-50 text-green-700" :
                              so === "O" ? "bg-red-50 text-red-700" :
                              "bg-gray-50 text-gray-600"
                            }`}>
                              {so === "S" ? "Supporting" : so === "O" ? "Opposing" : "Unknown"}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-[#64748B]">{formatDate(d.date)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[9px] text-[#94A3B8] mt-1">
                Source: FEC Form 5 filings. Independent expenditures by organizations
                not registered as political committees.
              </p>
            </div>
          )}

          {/* Form 9 Electioneering Communications this entity filed */}
          {(darkMoneySpentEC?.length ?? 0) > 0 && (
            <div className="mb-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-2">
                Form 9 Electioneering Communications Filed
              </p>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded">
                <table className="w-full text-sm">
                  <thead className="bg-[#44403C] text-left text-white/80">
                    <tr>
                      <th className="px-4 py-2 font-medium">Target Candidate</th>
                      <th className="px-4 py-2 font-medium text-right">Amount</th>
                      <th className="px-4 py-2 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {(darkMoneySpentEC ?? []).slice(0, 20).map((d) => (
                      <tr key={d.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2">
                          {d.recipient_id ? (
                            <Link href={`/entity/${d.recipient_id}`} className="text-[#2563EB] hover:underline">
                              {dmNameMap.get(d.recipient_id) || d.recipient_id}
                            </Link>
                          ) : "Unknown"}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                        <td className="px-4 py-2 text-[#64748B]">{formatDate(d.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[9px] text-[#94A3B8] mt-1">
                Source: FEC Form 9 filings. Broadcast, cable, or satellite ads mentioning a
                federal candidate within 30/60 days of an election.
              </p>
            </div>
          )}

          {/* Dark money TARGETING this entity (candidate is the recipient) */}
          {((darkMoneyTargetingIE?.length ?? 0) > 0 || (darkMoneyTargetingEC?.length ?? 0) > 0) && (
            <div className="mb-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-2">
                Dark Money Targeting This Entity
              </p>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded">
                <table className="w-full text-sm">
                  <thead className="bg-[#78350F] text-left text-white/80">
                    <tr>
                      <th className="px-4 py-2 font-medium">Filer</th>
                      <th className="px-4 py-2 font-medium text-right">Amount</th>
                      <th className="px-4 py-2 font-medium">Type</th>
                      <th className="px-4 py-2 font-medium">Support/Oppose</th>
                      <th className="px-4 py-2 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {[...(darkMoneyTargetingIE ?? []), ...(darkMoneyTargetingEC ?? [])]
                      .sort((a, b) => Number(b.amount) - Number(a.amount))
                      .slice(0, 20)
                      .map((d) => {
                        const so = (d.metadata as Record<string, string> | null)?.support_oppose;
                        const isEC = d.type === "electioneering_communication";
                        return (
                          <tr key={d.id} className="hover:bg-[#F5F7FA]">
                            <td className="px-4 py-2">
                              {d.donor_id ? (
                                <Link href={`/entity/${d.donor_id}`} className="text-[#2563EB] hover:underline">
                                  {dmNameMap.get(d.donor_id) || d.donor_id}
                                </Link>
                              ) : "Unknown"}
                            </td>
                            <td className="px-4 py-2 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                            <td className="px-4 py-2">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                                {isEC ? "Form 9 EC" : "Form 5 IE"}
                              </span>
                            </td>
                            <td className="px-4 py-2">
                              {so ? (
                                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium uppercase ${
                                  so === "S" ? "bg-green-50 text-green-700" :
                                  so === "O" ? "bg-red-50 text-red-700" :
                                  "bg-gray-50 text-gray-600"
                                }`}>
                                  {so === "S" ? "Supporting" : so === "O" ? "Opposing" : so}
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#94A3B8]">N/A</span>
                              )}
                            </td>
                            <td className="px-4 py-2 text-[#64748B]">{formatDate(d.date)}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              <p className="text-[9px] text-[#94A3B8] mt-1">
                Money spent by non-disclosing organizations on ads and communications
                referencing this candidate. These dollars do not flow to the
                candidate&apos;s committee.
              </p>
            </div>
          )}

          {/* Schedule I Grant Chain — inter-nonprofit transfers */}
          {((scheduleIGiven?.length ?? 0) > 0 || (scheduleIReceived?.length ?? 0) > 0) && (
            <div className="mb-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-2">
                IRS 990 Schedule I Grant Chain
              </p>
              <p className="text-[12px] text-[#64748B] mb-3 leading-relaxed max-w-2xl">
                Grants between nonprofits reported on IRS Form 990 Schedule I.
                These inter-organizational transfers are a key pathway in dark
                money flows — a nonprofit may receive a grant from one entity
                and then spend that money on election ads.
              </p>

              {/* Grants given */}
              {(scheduleIGiven?.length ?? 0) > 0 && (
                <div className="mb-3">
                  <div className="flex items-center gap-2 mb-2">
                    <MoneyTile
                      amount={totalScheduleIGiven}
                      metric="schedule_i_grants_given"
                      tone="given"
                    />
                  </div>
                  <div className="overflow-x-auto border border-[#E2E8F0] rounded">
                    <table className="w-full text-sm">
                      <thead className="bg-[#365314] text-left text-white/80">
                        <tr>
                          <th className="px-4 py-2 font-medium">Grantee</th>
                          <th className="px-4 py-2 font-medium text-right">Amount</th>
                          <th className="px-4 py-2 font-medium">Tax Year</th>
                          <th className="px-4 py-2 font-medium">Purpose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {(scheduleIGiven ?? []).map((r) => {
                          const rMeta = r.metadata as Record<string, unknown> | null;
                          return (
                            <tr key={r.id} className="hover:bg-[#F5F7FA]">
                              <td className="px-4 py-2">
                                <Link href={`/entity/${r.target_entity_id}`} className="text-[#2563EB] hover:underline">
                                  {dmNameMap.get(r.target_entity_id) || r.target_entity_id}
                                </Link>
                              </td>
                              <td className="px-4 py-2 text-right font-mono">
                                {formatCurrency(Number(rMeta?.amount || 0))}
                              </td>
                              <td className="px-4 py-2 text-[#64748B]">
                                {String(rMeta?.tax_year || "Unknown")}
                              </td>
                              <td className="px-4 py-2 text-[#64748B] text-xs max-w-[200px] truncate">
                                {rMeta?.purpose ? String(rMeta.purpose) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Grants received */}
              {(scheduleIReceived?.length ?? 0) > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <MoneyTile
                      amount={totalScheduleIReceived}
                      metric="schedule_i_grants_received"
                      tone="received"
                    />
                  </div>
                  <div className="overflow-x-auto border border-[#E2E8F0] rounded">
                    <table className="w-full text-sm">
                      <thead className="bg-[#1E3A5F] text-left text-white/80">
                        <tr>
                          <th className="px-4 py-2 font-medium">Grantor</th>
                          <th className="px-4 py-2 font-medium text-right">Amount</th>
                          <th className="px-4 py-2 font-medium">Tax Year</th>
                          <th className="px-4 py-2 font-medium">Purpose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {(scheduleIReceived ?? []).map((r) => {
                          const rMeta = r.metadata as Record<string, unknown> | null;
                          return (
                            <tr key={r.id} className="hover:bg-[#F5F7FA]">
                              <td className="px-4 py-2">
                                <Link href={`/entity/${r.source_entity_id}`} className="text-[#2563EB] hover:underline">
                                  {dmNameMap.get(r.source_entity_id) || r.source_entity_id}
                                </Link>
                              </td>
                              <td className="px-4 py-2 text-right font-mono">
                                {formatCurrency(Number(rMeta?.amount || 0))}
                              </td>
                              <td className="px-4 py-2 text-[#64748B]">
                                {String(rMeta?.tax_year || "Unknown")}
                              </td>
                              <td className="px-4 py-2 text-[#64748B] text-xs max-w-[200px] truncate">
                                {rMeta?.purpose ? String(rMeta.purpose) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <p className="text-[9px] text-[#94A3B8] mt-2">
                Source: IRS Form 990 Schedule I (Grants and Other Assistance to
                Organizations) via{" "}
                <a
                  href="https://projects.propublica.org/nonprofits/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] hover:underline"
                >
                  ProPublica Nonprofit Explorer
                </a>{" "}
                and IRS 990 XML e-files. Grant amounts represent the most recent
                filing year available.
              </p>
              <p className="text-[9px] text-[#94A3B8] mt-1">
                IRS 990 data lags a year or more behind filing. Grants shown
                are for the stated tax year and do not establish current-cycle
                funding.
              </p>
            </div>
          )}

          {/* Dark money methodology disclosure — always shown when section renders */}
          <div className="mt-4 p-4 bg-amber-50/50 border border-amber-200 rounded-lg">
            <p className="text-[10px] text-amber-800 uppercase tracking-wider mb-1.5 font-medium">
              Methodology Disclosure
            </p>
            <p className="text-[11px] text-amber-900/80 leading-relaxed">
              Dark money figures are derived from FEC Form 5 (independent
              expenditures by non-committee organizations) and Form 9
              (electioneering communications). These filings capture spending
              on ads and election communications but do not reveal the
              identity of the organization&apos;s donors. QPQ totals may differ
              from benchmarks like the Brennan Center&apos;s estimates because
              QPQ includes all Form 5 filers, while some benchmarks count
              only a subset of non-disclosing nonprofits. Grant chain data
              is from IRS Form 990 Schedule I and may not include all years
              or all grantee organizations.
            </p>
            {isDarkMoneyFiler && Boolean(meta.ein) && (
              <p className="text-[11px] text-amber-900/80 mt-2">
                <a
                  href={`https://projects.propublica.org/nonprofits/organizations/${String(meta.ein)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] hover:underline"
                >
                  View this organization&apos;s full IRS filings on ProPublica
                </a>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Government Contracts — shows direct contracts for companies,
          or connected-company contracts for politicians via stock
          holdings, donations, and employment relationships. */}
      {(directContracts.length > 0 || connectedContractBundles.length > 0) && (
        <div className="mb-10">
          <GovernmentContractsSection
            bundles={connectedContractBundles}
            entityName={entity.name}
            isCompanyProfile={isCompanyProfile}
            directContracts={directContracts}
          />
        </div>
      )}

      {/* Recent News — articles from GDELT / MediaCloud linked to this
          entity via the news_articles table (migration 078). Only renders
          when at least one article exists. */}
      {newsArticles.length > 0 && (
        <div className="mb-10">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Recent News
          </h2>
          <div className="space-y-3">
            {newsArticles.map((article) => {
              const pubDate = new Date(article.published_at);
              const dateStr = pubDate.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              });
              // Tone score from GDELT ranges roughly -10 (negative) to +10
              // (positive). We show a subtle indicator when available.
              const toneLabel =
                article.tone_score !== null
                  ? article.tone_score > 2
                    ? "Positive"
                    : article.tone_score < -2
                    ? "Negative"
                    : "Neutral"
                  : null;
              const toneColor =
                toneLabel === "Positive"
                  ? "text-green-600"
                  : toneLabel === "Negative"
                  ? "text-red-600"
                  : "text-[#64748B]";

              return (
                <a
                  key={article.id}
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-lg border border-[#E2E8F0] bg-white p-4 hover:border-[#2563EB] hover:shadow-sm transition-all"
                >
                  <p className="text-[13px] text-[#1A3656] leading-snug mb-1">
                    {article.title}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
                    <span>{article.source_domain}</span>
                    <span>·</span>
                    <span>{dateStr}</span>
                    {toneLabel && (
                      <>
                        <span>·</span>
                        <span className={toneColor}>{toneLabel} tone</span>
                      </>
                    )}
                  </div>
                </a>
              );
            })}
          </div>
          <p className="text-[10px] text-[#94A3B8] mt-2">
            News articles sourced from GDELT Project. Tone analysis is automated and approximate.
          </p>
        </div>
      )}

      {/* Lobbying Activity Detail — issues, lobbyists, bills */}
      {lobbyingProfile && (
        <div className="mb-10">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Lobbying Activity Detail
          </h2>
          <p className="text-[12px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
            Disclosed lobbying expenditures from LDA filings where this entity is
            the client. Dollar amounts represent what was reported to the Senate
            Office of Public Records.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Issue breakdown */}
            {lobbyingProfile.top_issues.length > 0 && (
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
                <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-3">
                  Top Lobbying Issues
                </p>
                <div className="space-y-2">
                  {lobbyingProfile.top_issues.map((issue) => {
                    const maxAmt = lobbyingProfile.top_issues[0]?.amount || 1;
                    const pct = (issue.amount / maxAmt) * 100;
                    return (
                      <div key={issue.code}>
                        <div className="flex items-center justify-between mb-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#6366F1] font-mono">
                              {issue.code}
                            </span>
                            <span className="text-[12px] text-[#10132A]">
                              {issue.label}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#64748B]">
                            {issue.amount >= 1_000_000
                              ? `$${(issue.amount / 1_000_000).toFixed(1)}M`
                              : issue.amount >= 1_000
                              ? `$${(issue.amount / 1_000).toFixed(0)}K`
                              : `$${issue.amount.toFixed(0)}`}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#A855F7] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Lobbying firms used */}
            {lobbyingProfile.registrants.length > 0 && (
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
                <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-3">
                  Lobbying Firms Retained
                </p>
                <div className="space-y-2">
                  {lobbyingProfile.registrants.map((reg) => (
                    <div
                      key={reg.name}
                      className="flex items-center justify-between"
                    >
                      <span className="text-[12px] text-[#10132A]">
                        {reg.name}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {reg.amount >= 1_000_000
                          ? `$${(reg.amount / 1_000_000).toFixed(1)}M`
                          : reg.amount >= 1_000
                          ? `$${(reg.amount / 1_000).toFixed(0)}K`
                          : `$${reg.amount.toFixed(0)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Lobbyist roster */}
          {lobbyingProfile.lobbyists.length > 0 && (
            <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-3">
                Registered Lobbyists
              </p>
              <div className="flex flex-wrap gap-2">
                {lobbyingProfile.lobbyists.map((lob) => (
                  <span
                    key={lob.name}
                    className={`text-[11px] px-2 py-1 rounded ${
                      lob.is_former_official
                        ? "bg-red-50 text-red-700"
                        : "bg-[#F1F5F9] text-[#64748B]"
                    }`}
                  >
                    {lob.name}
                    {lob.is_former_official && (
                      <span className="text-[9px] ml-1 text-red-500">
                        former govt
                      </span>
                    )}
                  </span>
                ))}
              </div>
              {lobbyingProfile.lobbyists.some((l) => l.is_former_official) && (
                <p className="text-[9px] text-[#94A3B8] mt-2">
                  Red badges indicate lobbyists who previously held covered
                  government positions (revolving door).
                </p>
              )}
            </div>
          )}

          {/* Bills lobbied */}
          {lobbyingProfile.bills_lobbied.length > 0 && (
            <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-3">
                Bills Referenced in Lobbying Filings
              </p>
              <div className="flex flex-wrap gap-1.5">
                {lobbyingProfile.bills_lobbied.map((b) => (
                  <span
                    key={`${b.bill}_${b.congress}`}
                    className="text-[10px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B] font-mono"
                  >
                    {b.bill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Methodology */}
          <p className="text-[9px] text-[#94A3B8] mt-3 max-w-2xl">
            Lobbying data from Senate LDA filings and the{" "}
            <a
              href="https://www.lobbyview.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              LobbyView
            </a>{" "}
            dataset (MIT/NSF, CC-BY-4.0). Dollar figures represent disclosed
            expenditures only and may not capture all influence activity. Issue
            codes follow the LDA general issue classification.
          </p>
        </div>
      )}

      {/* Connection Graph — click-to-expand traversal */}
      <div className="mb-10">
        <EntityGraph entityId={id} entityName={entity.name} />
      </div>

      <div className="space-y-10">
        {/* QPQ Score Breakdown — shown when score exists with details */}
        {qpq?.details && qpq.details.length > 0 && (
          <section>
            <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              QPQ Score Breakdown
            </h2>
            <p className="text-[12px] text-[#64748B] mb-3 leading-relaxed max-w-2xl">
              Each row shows a vote where this legislator&apos;s donors had an advocacy
              position. &ldquo;Aligned&rdquo; means the vote matched what donors wanted.
            </p>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Bill / Outcome</th>
                    <th className="px-4 py-2.5 font-medium">Vote</th>
                    <th className="px-4 py-2.5 font-medium">Donor Position</th>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium">Aligned</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {qpq.details.map((d, i) => (
                    <tr key={i} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/bill/${d.outcomeId}`}
                          className="text-[#2563EB] hover:underline"
                        >
                          {d.outcomeTitle.length > 60
                            ? d.outcomeTitle.slice(0, 58) + "..."
                            : d.outcomeTitle}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                          d.votePosition === "yea"
                            ? "text-green-700 bg-green-50"
                            : "text-red-700 bg-red-50"
                        }`}>
                          {d.votePosition}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] capitalize">
                        {d.donorAdvocacy === "for" ? "Advocated for" : "Advocated against"}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs truncate max-w-[150px]">
                        {d.donorName}
                      </td>
                      <td className="px-4 py-2.5">
                        {d.aligned ? (
                          <span className="text-xs text-red-600 font-medium">Yes</span>
                        ) : (
                          <span className="text-xs text-green-700 font-medium">No</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Election Results — shown if this entity has election results */}
        {(electionResults?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Election Results</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Year</th>
                    <th className="px-4 py-2.5 font-medium">Office</th>
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Party</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Raised</th>
                    <th className="px-4 py-2.5 font-medium text-right">PAC Money</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(electionResults ?? []).map((er) => (
                    <tr key={er.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 font-mono">{er.election_year}</td>
                      <td className="px-4 py-2.5">{er.office}</td>
                      <td className="px-4 py-2.5">{er.state}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                          style={{
                            backgroundColor:
                              er.party === "Republican" || er.party === "R" ? "#DC2626" :
                              er.party === "Democratic" || er.party === "D" ? "#2563EB" : "#7C3AED",
                          }}
                        />
                        {er.party}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                          er.won ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"
                        }`}>
                          {er.won ? "Won" : "Lost"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_raised ? formatCurrency(Number(er.total_raised)) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_pac_money ? formatCurrency(Number(er.total_pac_money)) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Regulatory Capture section — only for government_body entities */}
        {entity.type === "government_body" && (
          <section className="border-l-2 border-[#D93025]/40 pl-5 py-2">
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Regulatory Capture Assessment
            </h2>
            <p className="text-[13px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
              Regulatory capture occurs when a regulatory agency advances the
              interests of the industry it is meant to oversee. The indicators
              below track evidence of capture for this agency. According to the
              academic literature (Stigler 1971, Carpenter &amp; Moss 2013),
              captured agencies exhibit declining enforcement, revolving door
              personnel pipelines, and rule-making that favors incumbents over
              public interest.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Industry connections</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsTarget ?? []).filter((r) =>
                    ["lobbied_for", "gave_money_to", "invested_in", "funded_research_at"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Enforcement actions</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsSource ?? []).filter((r) =>
                    ["opposed", "enabled", "benefited"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Revolving door</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsSource ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length + (relsAsTarget ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
            </div>

            <Link
              href="/regulatory"
              className="text-[12px] text-[#2563EB] hover:text-[#1A3656]"
            >
              View all tracked agencies &rarr;
            </Link>
          </section>
        )}

        {/* Donations Given */}
        {(donationsGiven?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Donations Given</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Recipient</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Cycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(donationsGiven ?? []).map((d) => (
                    <tr key={d.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.recipient_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {nameMap.get(d.recipient_id) || d.recipient_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDate(d.date)}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{d.cycle ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Donations Received */}
        {(donationsReceived?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Donations Received</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Cycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(donationsReceived ?? []).map((d) => {
                    const isOppose = d.type === "independent_expenditure"
                      && (d.metadata as Record<string, string> | null)?.support_oppose === "O";
                    const isIeSupport = d.type === "independent_expenditure"
                      && (d.metadata as Record<string, string> | null)?.support_oppose !== "O";
                    return (
                    <tr key={d.id} className={`hover:bg-[#F5F7FA] ${isOppose ? "bg-red-50/40" : ""}`}>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.donor_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {nameMap.get(d.donor_id) || d.donor_id}
                        </Link>
                        {isOppose && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium uppercase tracking-wide">
                            Spent to oppose
                          </span>
                        )}
                        {isIeSupport && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium uppercase tracking-wide">
                            IE support
                          </span>
                        )}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono ${isOppose ? "text-red-600" : ""}`}>
                        {isOppose ? "−" : ""}{formatCurrency(Number(d.amount))}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDate(d.date)}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{d.cycle ?? ""}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Votes */}
        {(votes?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Voting Record</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium">Position</th>
                    <th className="px-4 py-2.5 font-medium">Chamber</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(votes ?? []).map((v) => {
                    const posColor =
                      v.vote_position === "yea" ? "text-green-700 bg-green-50" :
                      v.vote_position === "nay" ? "text-red-700 bg-red-50" :
                      "text-[#64748B] bg-[#F5F7FA]";
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/bill/${v.outcome_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voteOutcomeMap.get(v.outcome_id) || v.outcome_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${posColor}`}>
                            {v.vote_position}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B] capitalize">{v.chamber}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{formatDate(v.vote_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Relationships */}
        {((relsAsSource?.length ?? 0) + (relsAsTarget?.length ?? 0)) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Relationships</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Connected To</th>
                    <th className="px-4 py-2.5 font-medium">Details</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(relsAsSource ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 text-[#10132A]">
                        {REL_LABELS[r.relationship_type] || r.relationship_type}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.target_entity_id ? (
                          <Link href={`/entity/${r.target_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {relNameMap.get(r.target_entity_id) || r.target_entity_id}
                          </Link>
                        ) : r.target_outcome_id ? (
                          <Link href={`/bill/${r.target_outcome_id}`} className="text-purple-700 hover:underline">
                            {outcomeMap.get(r.target_outcome_id) || r.target_outcome_id}
                          </Link>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {r.description || ""}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.source_url ? (
                          <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656] text-xs">
                            Source
                          </a>
                        ) : (r.metadata as { editorial_inference?: boolean } | null)?.editorial_inference ? (
                          <span
                            className="inline-block text-[10px] uppercase tracking-wide bg-[#FBF6EC] text-[#7A5A2C] border border-[#E4D9C8] px-1.5 py-0.5 rounded"
                            title={String((r.metadata as { editorial_inference_note?: string } | null)?.editorial_inference_note || "Relationship asserted editorially without a specific transactional citation.")}
                          >
                            Editorial
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {(relsAsTarget ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 text-[#10132A]">
                        {relLabelForTarget(r.relationship_type)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${r.source_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {relNameMap.get(r.source_entity_id) || r.source_entity_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {r.description || ""}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.source_url ? (
                          <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656] text-xs">
                            Source
                          </a>
                        ) : (r.metadata as { editorial_inference?: boolean } | null)?.editorial_inference ? (
                          <span
                            className="inline-block text-[10px] uppercase tracking-wide bg-[#FBF6EC] text-[#7A5A2C] border border-[#E4D9C8] px-1.5 py-0.5 rounded"
                            title={String((r.metadata as { editorial_inference_note?: string } | null)?.editorial_inference_note || "Relationship asserted editorially without a specific transactional citation.")}
                          >
                            Editorial
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* LittleSis attribution — shown when entity is cross-referenced */}
        {(entity.external_ids as Record<string, unknown> | null)?.littlesis_id ? (
          <section className="border-t border-[#E2E8F0] pt-4 mt-6">
            <div className="flex items-start gap-3 text-[11px] text-[#94A3B8]">
              <span className="text-purple-400 text-lg leading-none mt-[-2px]">⬡</span>
              <div>
                <p className="leading-relaxed">
                  Some relationship data on this page comes from{" "}
                  <a
                    href={`https://littlesis.org/entities/${(entity.external_ids as Record<string, unknown>).littlesis_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline"
                  >
                    LittleSis
                  </a>
                  , a free database of who-knows-who at the top of the power structure,
                  maintained by the{" "}
                  <a
                    href="https://public-accountability.org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline"
                  >
                    Public Accountability Initiative
                  </a>
                  . Used under{" "}
                  <a
                    href="https://creativecommons.org/licenses/by-sa/4.0/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline"
                  >
                    CC BY-SA 4.0
                  </a>
                  .
                </p>
                {Array.isArray(meta.littlesis_types) && (meta.littlesis_types as string[]).length > 0 ? (
                  <p className="mt-1">
                    LittleSis classifications:{" "}
                    {(meta.littlesis_types as string[]).join(", ")}
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {/* Empty state */}
        {(donationsGiven?.length ?? 0) === 0 &&
         (donationsReceived?.length ?? 0) === 0 &&
         (votes?.length ?? 0) === 0 &&
         (electionResults?.length ?? 0) === 0 &&
         totalRelationships === 0 && (
          <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
            <p>No financial connections, votes, or relationships recorded for this entity yet.</p>
            <p className="text-xs mt-2">Run the ingestion pipelines to populate data.</p>
          </div>
        )}
      </div>
    </div>
  );
}
