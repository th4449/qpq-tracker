// src/app/entity/[id]/entity-profile.tsx
// Shared entity-profile renderer used by both routes:
//   /entity/[id]              → all-cycles view (ISR cached)
//   /entity/[id]/cycle/[c]    → single-cycle view (ISR cached per cycle)
// Fetches the entity, its donations (given and received), relationships,
// votes, and connected policy outcomes from Supabase.
//
// Data fetching runs in three bounded phases (entity row → everything
// keyed on the entity → name/title lookups on the results) instead of
// the ~15 sequential await stages that caused the July 2026 /entity/[id]
// 504s: the per-section timeout guards alone (4s money trail + 8s PAC
// + 5s helpers) could exceed the old 15s function ceiling before the
// unguarded queries even ran.

import { partyLabel, positionLabel } from "@/lib/outcome-labels";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { CommitteeReconciliation } from "@/components/committee/CommitteeReconciliation";
import { fairshakeId } from "@/lib/reconciliation/committee";
import { EntityGraph } from "@/components/graph/EntityGraph";
import { computeQPQScore, DONOR_ALIGNMENT_LABEL, DONOR_ALIGNMENT_CAVEAT } from "@/lib/qpq-score";
import { getMoneyTrail, MONEY_TRAIL_ROW_LIMIT } from "@/lib/queries/money-trail";
import { MoneyTrail } from "@/components/entity/MoneyTrail";
import { MoneyTile, MoneyNoticeTile } from "@/components/entity/MoneyTile";
import {
  classifyDonation,
  combineReceivedRows,
  getEntityDonationSplitLive,
  isExcludedDonationRow,
  isUnverifiedDonorName,
  parseMemberCommitteeMoney,
  splitFromStats,
  LIVE_SPLIT_MAX_ROWS,
  type EntityDonationSplit,
  type MemberCommitteeMoney,
} from "@/lib/queries/donations";
import { CoalitionView } from "@/components/entity/CoalitionView";
import { CycleSelector } from "@/components/entity/CycleSelector";
import { getCoalitionStats } from "@/lib/queries/coalition";
import { getCompanyContractProfile, getConnectedCompanyContracts } from "@/lib/queries/government-contracts";
import { GovernmentContractsSection } from "@/components/entity/ContractHoverCard";
import { getEntityNews } from "@/lib/queries/entity-news";
import { getEntityLobbyingProfile } from "@/lib/queries/lobbying";
import { getPacAttributionSummary, getPacAttributionPaths } from "@/lib/queries/pac-attribution";
import { MoneyTrailChain } from "@/components/entity/MoneyTrailChain";
import { getEventsForEntity } from "@/lib/queries/policy-events";
import { EntityPolicyPositions } from "@/components/entity/EntityPolicyPositions";
import { TYPE_COLORS, TYPE_LABELS, fecBadge, relationshipDetail } from "@/lib/entity-display";

// Human-readable labels for relationship types when the viewed entity
// is the SOURCE of the relationship. Reads like "Bernie Moreno
// donated_to Donald Trump" -> "Donated to Donald Trump".
const REL_LABELS: Record<string, string> = {
  donated_to: "Donated to",
  // An LDA filing records that the client lobbied ON a bill; it carries no
  // direction, so it must not read as support (audit item 16).
  lobbied_for: "Lobbied on",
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
  issued_rule: "Issued rule",
  proposed_rule: "Proposed rule",
  commented_on: "Commented on",
  shaped_policy: "Shaped policy",
  // Migration 369: loans, regulatory decisions, grants, meetings and
  // partnerships are their own facts and must not read as gifts.
  provided_secured_financing_to: "Provided secured financing to",
  lent_to: "Lent to",
  repaid_debt_through: "Repaid debt through",
  took_regulatory_action: "Took regulatory action",
  subject_of_regulatory_action: "Subject of regulatory action",
  awarded_grant_to: "Awarded grant to",
  met_with: "Met with",
  partnered_with: "Partnered with",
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
  lobbied_for: "Lobbied on by",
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
  provided_secured_financing_to: "Received secured financing from",
  lent_to: "Borrowed from",
  repaid_debt_through: "Received debt repayment from",
  awarded_grant_to: "Received grant from",
  // Symmetric relationships keep the same wording in both directions.
  part_of_coalition_with: "Coalition with",
  affiliated_with: "Affiliated with",
  met_with: "Met with",
  partnered_with: "Partnered with",
};

// employed_by carries two different facts. 4,637 rows are LDA retainers:
// source = the CLIENT, target = the lobbying FIRM, description "Hired <firm>
// to lobby (<period>)". Rendering those with the employment wording put
// "Employed by Akin Gump" on DaVita's profile and "Employs DaVita" on the
// firm's (audit item 17). The other rows (FARA registrations, PLUM
// appointments) are genuine employment and keep the old wording.
function isLobbyingRetainer(description: string | null | undefined): boolean {
  return /\bto lobby\b/i.test(description ?? "");
}

function relLabelForSource(rel: string, description?: string | null): string {
  if (rel === "employed_by" && isLobbyingRetainer(description)) return "Retained";
  return REL_LABELS[rel] || rel;
}

function relLabelForTarget(rel: string, description?: string | null): string {
  if (rel === "employed_by" && isLobbyingRetainer(description)) return "Retained by";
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
    timeZone: "UTC",
  });
}

type ServiceClient = ReturnType<typeof createServiceClient>;

// Every query on this page runs behind an abort timer. The service role's
// statement_timeout is 45s and Vercel ends the function at 60s, so one
// unguarded query behind a saturated database (2026-09-09 0300 UTC: 45s
// cancels, gateway 520s, a server restart at 0304) was enough to 504 the
// page even though the slow sections had JS-side guards. abortSignal cancels
// the HTTP request, which PostgREST turns into a cancelled statement, so the
// database stops working on it too; the client returns { data: null, error }.
const deadline = (ms = 8000) => AbortSignal.timeout(ms);

// Resolve entity names for a set of ids in parallel 50-id chunks
// (chunked to stay under PostgREST URL length limits). Previously each
// caller ran its own sequential chunk loop.
async function fetchEntityNames(
  supabase: ServiceClient,
  ids: Set<string>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const idArr = Array.from(ids);
  const chunks: string[][] = [];
  for (let i = 0; i < idArr.length; i += 50) chunks.push(idArr.slice(i, i + 50));
  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase.from("entities").select("id, name").in("id", chunk).abortSignal(deadline()),
    ),
  );
  for (const { data } of results) {
    for (const n of data ?? []) map.set(n.id, n.name);
  }
  return map;
}

async function fetchOutcomeTitles(
  supabase: ServiceClient,
  ids: Set<string>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.size === 0) return map;
  const { data } = await supabase
    .from("policy_outcomes")
    .select("id, title")
    .in("id", Array.from(ids))
    .abortSignal(deadline());
  for (const o of data ?? []) map.set(o.id, o.title);
  return map;
}

// A merged-away entity UUID is recorded in entity_redirects (migration 152)
// so public links to the retired row keep working. Returns the survivor's
// id, or null when the id was never merged.
async function findEntityRedirect(
  supabase: ServiceClient,
  id: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("entity_redirects")
    .select("new_id")
    .eq("old_id", id)
    .maybeSingle();
  return (data?.new_id as string | undefined) ?? null;
}

export async function entityProfileMetadata(id: string): Promise<Metadata> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("entities")
    .select("name, type")
    .eq("id", id)
    .abortSignal(deadline(5000))
    .maybeSingle();

  if (!data) {
    // Merged-away id: describe the survivor instead.
    const survivorId = await findEntityRedirect(supabase, id);
    if (survivorId) return entityProfileMetadata(survivorId);
    return { title: "Entity Not Found" };
  }
  return {
    title: `${data.name} - ${TYPE_LABELS[data.type] || data.type}`,
    description: `Profile of ${data.name}: tracked connections, donations, and policy outcomes, each with its source.`,
  };
}

export async function EntityProfile({
  id,
  cycle,
}: {
  id: string;
  cycle: number | null;
}) {
  const supabase = createServiceClient();
  // When set, donation queries and stat tiles scope to that election cycle.
  const validCycle = cycle;

  // ── Phase 1: the entity row (everything else keys off it) ────────────
  const { data: entity, error: entityError } = await supabase
    .from("entities")
    .select("*")
    .eq("id", id)
    .abortSignal(deadline(10000))
    .maybeSingle();

  // A failed read is not a missing entity: throw so the error page renders
  // rather than a 404 for a row that exists.
  if (entityError) throw new Error(`Failed to load entity: ${entityError.message}`);
  if (!entity) {
    // Merged-away id: send the reader to the survivor, keeping the cycle.
    const survivorId = await findEntityRedirect(supabase, id);
    if (survivorId) {
      permanentRedirect(
        validCycle ? `/entity/${survivorId}/cycle/${validCycle}` : `/entity/${survivorId}`,
      );
    }
    // Bills and rules live in policy_outcomes, rendered at /bill/[id]. Some
    // pages linked them as /entity/[id]; send those readers to the bill.
    const { data: outcome } = await supabase
      .from("policy_outcomes")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (outcome) permanentRedirect(`/bill/${id}`);
    notFound();
  }

  // Metadata fields
  const meta = (entity.metadata as Record<string, unknown>) ?? {};
  const sectors = (entity.sectors as string[]) ?? [];
  const isCompanyProfile = entity.type === "organization";

  const safeCall = <T,>(fn: () => Promise<T>, fallback: T, ms = 5000): Promise<T> =>
    Promise.race([fn(), new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

  // Flag guards on the visible lists, matching migration 145's aggregate
  // guards. PostgREST `neq` on an absent jsonb key evaluates NULL and would
  // drop every unflagged row, so each guard is an explicit is-null-or-neq.
  // metadata is selected so the table can badge independent expenditures
  // (support / oppose) and drop the few superseded_filing rows in JS — that
  // key is '' on 40 live rows, which a PostgREST is-null test cannot tell
  // from a real supersession (see isSupersededFiling).
  let givenQuery = supabase
    .from("donations")
    .select("id, amount, date, cycle, type, recipient_id, metadata")
    .eq("donor_id", id)
    .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
    .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
    .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
    .or("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true")
    .order("amount", { ascending: false })
    .limit(50)
    .abortSignal(deadline());
  if (validCycle) givenQuery = givenQuery.eq("cycle", validCycle);

  // A donor-side name-match flag (144) leaves the row here: the money really
  // reached this recipient, only the giver is unverified. A recipient-side
  // name-match flag (150) removes it: the money never reached this entity,
  // its name merely matched the FEC candidate or payee.
  let receivedQuery = supabase
    .from("donations")
    .select("id, amount, date, cycle, type, donor_id, metadata")
    .eq("recipient_id", id)
    .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
    .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
    .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
    .or("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true")
    .order("amount", { ascending: false })
    .limit(50)
    .abortSignal(deadline());
  if (validCycle) receivedQuery = receivedQuery.eq("cycle", validCycle);

  // ── Phase 2: every query that needs only the entity, in ONE parallel
  // batch. Wall-clock time is the slowest member, not the sum.
  const [
    // Aggregated stats via RPC (migration 094): SUM/DISTINCT server-side
    // in Postgres — replaced the "fetch ALL rows" queries that caused an
    // earlier round of 504s once donations passed 500K rows.
    { data: statsRaw, error: statsError },
    // Display queries (all LIMITed, on indexed columns)
    [
      { data: donationsGiven },
      { data: donationsReceived },
      { data: relsAsSource },
      { data: relsAsTarget },
      { data: votes },
      { data: electionResults },
    ],
    // Dark money display + Schedule I queries (Phase 10 P10-T5)
    [
      { data: darkMoneySpentIERaw },
      { data: darkMoneySpentECRaw },
      { data: darkMoneyTargetingIERaw },
      { data: darkMoneyTargetingECRaw },
      { data: scheduleIGiven },
      { data: scheduleIReceived },
    ],
    // Coalition aggregation (P7-T9): walks part_of_coalition_with /
    // instrument_of edges and sums tracked donations across the set.
    coalitionStats,
    // Money Trail (P3-T3): editorial narrative block; timeout-guarded so
    // a slow response degrades to the stat-tile fallback, not a 504.
    moneyTrail,
    // PAC Chain Attribution (P9-T4): summary rows, then hop-by-hop paths
    // for the first 8 — both guarded.
    { pacSummary, pacPaths },
    // Helper functions with their own sub-queries, each guarded.
    [contractProfile, connectedContractBundles, newsArticles, lobbyingProfile, policyPositions, govBodyCounts, relCounts],
    // A member's campaign committee money (migration 359).
    memberCommitteeRaw,
  ] = await Promise.all([
    // Write-through cache (migration 145): ~2ms warm, computes-and-stores on
    // miss. Invalidated by the homepage_stats_cache watermark on every ingest.
    // The page's headline figures. Given a longer window than the lists
    // because a cold compute is ~2s; on failure the page throws (below)
    // rather than rendering $0 for money that exists.
    supabase.rpc("get_entity_profile_stats_cached", {
      p_entity_id: id,
      p_cycle: validCycle ? String(validCycle) : null,
    }).abortSignal(deadline(15000)),
    Promise.all([
      givenQuery,
      receivedQuery,
      supabase
        .from("relationships")
        .select("id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata")
        .eq("source_entity_id", id)
        .limit(100)
        .abortSignal(deadline()),
      supabase
        .from("relationships")
        .select("id, source_entity_id, relationship_type, description, date, source_url, metadata")
        .eq("target_entity_id", id)
        .limit(100)
        .abortSignal(deadline()),
      supabase
        .from("votes")
        .select("id, outcome_id, chamber, vote_position, vote_date, roll_number")
        .eq("member_entity_id", id)
        .order("vote_date", { ascending: false })
        .limit(50)
        .abortSignal(deadline()),
      supabase
        .from("election_results")
        // NB: no vote_share here — that column never existed
        // (election_results has vote_percentage, which this page doesn't
        // render). Selecting it made PostgREST 400 the whole query, so
        // the Election Results section silently never appeared.
        .select("id, election_year, office, state, party, won, total_raised, total_pac_money, metadata")
        .eq("candidate_entity_id", id)
        .order("election_year", { ascending: false })
        .abortSignal(deadline()),
    ]),
    Promise.all([
      supabase.from("donations")
        .select("id, amount, date, recipient_id, metadata, type")
        .eq("donor_id", id).eq("type", "independent_expenditure")
        .order("amount", { ascending: false }).limit(50)
        .abortSignal(deadline()),
      supabase.from("donations")
        .select("id, amount, date, recipient_id, metadata, type")
        .eq("donor_id", id).eq("type", "electioneering_communication")
        .order("amount", { ascending: false }).limit(50)
        .abortSignal(deadline()),
      supabase.from("donations")
        .select("id, amount, date, donor_id, metadata, type")
        .eq("recipient_id", id).eq("type", "independent_expenditure")
        .order("amount", { ascending: false }).limit(50)
        .abortSignal(deadline()),
      supabase.from("donations")
        .select("id, amount, date, donor_id, metadata, type")
        .eq("recipient_id", id).eq("type", "electioneering_communication")
        .order("amount", { ascending: false }).limit(50)
        .abortSignal(deadline()),
      supabase.from("relationships")
        .select("id, target_entity_id, description, date, source_url, metadata")
        .eq("source_entity_id", id).eq("relationship_type", "gave_money_to")
        .not("metadata->>source_type", "is", null)
        .eq("metadata->>source_type", "irs_990_schedule_i")
        .order("date", { ascending: false }).limit(50)
        .abortSignal(deadline()),
      supabase.from("relationships")
        .select("id, source_entity_id, description, date, source_url, metadata")
        .eq("target_entity_id", id).eq("relationship_type", "gave_money_to")
        .not("metadata->>source_type", "is", null)
        .eq("metadata->>source_type", "irs_990_schedule_i")
        .order("date", { ascending: false }).limit(50)
        .abortSignal(deadline()),
    ]),
    // Walks coalition edges with its own sub-queries; degrades to no
    // coalition section rather than holding the page.
    safeCall(() => getCoalitionStats(supabase, id), {
      members: [],
      total_tracked_giving: 0,
      total_tracked_receipts: 0,
      total_tracked_ie: 0,
      total_tracked_oppose: 0,
      total_lobbying: 0,
    }),
    (async (): Promise<Awaited<ReturnType<typeof getMoneyTrail>>> => {
      try {
        return await Promise.race([
          getMoneyTrail(id, MONEY_TRAIL_ROW_LIMIT),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("money-trail-timeout")), 4000),
          ),
        ]);
      } catch {
        // If the money trail query times out, skip it — the page still
        // renders with dossier, graph, and other sections.
        return [];
      }
    })(),
    (async () => {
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
        // If pac attribution queries time out, skip — the page still
        // renders with all other sections.
      }
      return { pacSummary, pacPaths };
    })(),
    Promise.all([
      // Per-fiscal-year federal awards (migration 149), with the legacy
      // award rows as a fallback; 8s because it fans out one query per year.
      isCompanyProfile
        ? safeCall(() => getCompanyContractProfile(id), null, 8000)
        : Promise.resolve(null),
      !isCompanyProfile
        ? safeCall(() => getConnectedCompanyContracts(id), [])
        : Promise.resolve([]),
      safeCall(() => getEntityNews(id, 5), []),
      safeCall(() => getEntityLobbyingProfile(id), null),
      // Reverse lookup: finance -> policy events this entity took a stance on.
      safeCall(() => getEventsForEntity(supabase, id), []),
      // Government bodies: connection counts over EVERY relationship row
      // (migration 296; the Department of Transportation has 3,929 edges and
      // the 100-row list reads above cannot count them). null until the
      // function exists → the page counts the sample and says so.
      entity.type === "government_body"
        ? safeCall<Record<string, number> | null>(async () => {
            const { data, error } = await supabase
              .rpc("get_government_body_connection_counts", { p_entity_id: id })
              .abortSignal(deadline());
            return error || !data ? null : (data as Record<string, number>);
          }, null)
        : Promise.resolve(null),
      // Counts for the "Connections" tile. The tile used to show the number
      // of relationship rows, so two records tied by several rows were
      // counted once for each row. get_entity_connection_counts (migration
      // 377) returns the rows and the distinct other records they tie this
      // one to; the tile shows the records and states the rows. Before the
      // function exists the page falls back to the row count and says so.
      safeCall<{ rows: number; records: number | null } | null>(async () => {
        const { data, error } = await supabase
          .rpc("get_entity_connection_counts", { p_entity_id: id })
          .abortSignal(deadline());
        if (!error && data && typeof (data as { records?: unknown }).records === "number") {
          const d = data as { rows: number; records: number };
          return { rows: Number(d.rows) || 0, records: d.records };
        }
        const [s, t] = await Promise.all([
          supabase.from("relationships").select("id", { count: "exact", head: true })
            .eq("source_entity_id", id).abortSignal(deadline()),
          supabase.from("relationships").select("id", { count: "exact", head: true })
            .eq("target_entity_id", id).abortSignal(deadline()),
        ]);
        if (s.error || t.error || s.count == null || t.count == null) return null;
        return { rows: s.count + t.count, records: null };
      }, null),
    ]),
    // The tracker holds a member twice: the person, and the principal
    // campaign committee. This returns the committees linked to the person,
    // what each received (the figure its own page shows) and the 50 largest
    // gifts to them. Guarded: on a timeout the page shows the member's own
    // record alone, as it did before.
    entity.type === "person"
      ? safeCall<unknown>(async () => {
          const { data, error } = await supabase
            .rpc("get_member_committee_money", {
              p_entity_id: id,
              p_cycle: validCycle ? String(validCycle) : null,
            })
            .abortSignal(deadline());
          return error ? null : data;
        }, null, 8000)
      : Promise.resolve(null),
  ]);

  if (statsError) throw new Error(`Failed to load entity stats: ${statsError.message}`);
  const stats = (statsRaw ?? {}) as Record<string, unknown>;
  const availableCycles = (
    (Array.isArray(stats.available_cycles) ? stats.available_cycles : []) as number[]
  ).sort((a, b) => b - a);
  // ── Giving / receipts split (audit items 10, 11, 12, 22) ─────────────
  // A cache row written by migration 296 carries the split (direct, IE
  // support, IE oppose, IE unknown) with the standard exclusions. A pre-296
  // row only has total_given, which sums every type — Fairshake's $152.3M
  // "giving" was $86.3M of contributions plus $66.0M of independent
  // expenditures, $14.7M of it spent AGAINST candidates. Until the cache is
  // recomputed, entities with few enough rows get the split computed live;
  // the rest render total_given under a label that says what it contains.
  const cachedSplit = splitFromStats(stats);
  const split: EntityDonationSplit | null =
    cachedSplit ??
    (await safeCall(
      () => getEntityDonationSplitLive(supabase, id, validCycle, LIVE_SPLIT_MAX_ROWS).catch(() => null),
      null,
      8000,
    ));
  const totalGivenLegacy = Number(stats.total_given ?? 0);
  const totalReceivedDirect = split ? split.received_direct : Number(stats.total_received_direct ?? 0);
  // A member's page adds in the money on the member's campaign committee
  // (migration 359). totalReceivedDirect stays the person's own record;
  // the committee's figure is the one the committee's own page shows.
  const committeeMoney: MemberCommitteeMoney | null = parseMemberCommitteeMoney(memberCommitteeRaw);
  const committeeReceivedDirect = committeeMoney ? committeeMoney.received_direct : 0;
  const showCommitteeMoney = committeeMoney !== null && committeeReceivedDirect > 0;
  const totalReceivedIESupport = split ? split.received_ie_support : Number(stats.total_received_ie_support ?? 0);
  const totalReceivedIEOppose = split ? split.received_ie_oppose : Number(stats.total_received_ie_oppose ?? 0);
  const totalReceivedIEUnknown = split ? split.received_ie_unknown : Number(stats.total_received_ie_unknown ?? 0);
  const hasAnyGiving = split
    ? split.given_direct + split.given_ie_support + split.given_ie_oppose + split.given_ie_unknown + split.given_ec > 0
    : totalGivenLegacy > 0;
  const hasIEReceipts = totalReceivedIESupport + totalReceivedIEOppose + totalReceivedIEUnknown > 0;
  // Pre-296 rows have no inflow probe; a direct receipt is the only evidence.
  const inflowsIngested = split ? split.inflows_ingested : totalReceivedDirect > 0;
  // Dark money aggregate totals (cross-cycle, from the same RPC).
  // total_dm_ie_spent sums EVERY independent expenditure the entity made,
  // so on its own it labelled $1.73B of registered super PACs' itemized,
  // donor-disclosing IEs (Fairshake's $66.0M among them) as Form 5 "dark
  // money" (2026-10-23 review). Only a non-committee filer (FEC id C9...,
  // or dark_money_filer) or a nonprofit that does not disclose donors
  // gets these figures; a registered PAC's IEs are in its header tiles.
  const taxStatus = String((meta as Record<string, unknown>).tax_status ?? "");
  const spendsUndisclosed =
    meta.dark_money_filer === true ||
    ((entity.external_ids as Record<string, string> | null)?.fec_committee_id || "").startsWith("C9") ||
    /^501\(c\)\((4|5|6)\)$/.test(taxStatus) ||
    taxStatus === "unknown_nonprofit";
  const totalDarkMoneyIESpent = spendsUndisclosed ? Number(stats.total_dm_ie_spent ?? 0) : 0;
  const totalDarkMoneyECSpent = spendsUndisclosed ? Number(stats.total_dm_ec_spent ?? 0) : 0;
  const totalDarkMoneySpent = totalDarkMoneyIESpent + totalDarkMoneyECSpent;

  // Lobbying client set (P7-T10): this entity plus anything it is an
  // `instrument_of` (either direction) — covers cases like AIPAC where
  // the lobbying registers under the 501c4 but readers expect it on the
  // PAC profile.
  const lobbyingClientIds = new Set<string>([id]);
  for (const r of relsAsSource ?? []) {
    if (r.relationship_type === "instrument_of" && r.target_entity_id) lobbyingClientIds.add(r.target_entity_id);
  }
  for (const r of relsAsTarget ?? []) {
    if (r.relationship_type === "instrument_of" && r.source_entity_id) lobbyingClientIds.add(r.source_entity_id);
  }

  // Collect every counterpart entity id that needs a display name:
  // donation counterparts, relationship counterparts, dark money
  // counterparts, and Schedule I grant chain members. One unified map
  // replaces the three sequential chunk loops that ran before.
  // superseded_filing is '' on 40 rows that are NOT superseded, so the
  // PostgREST read cannot test it; the 9 real supersessions leave here.
  const givenList = (donationsGiven ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "given"));
  // The outside-spending lists follow the same rule. Until 2026-12-04 they
  // listed every row, so a row set aside as a repeat still appeared in them.
  const darkMoneySpentIE = (darkMoneySpentIERaw ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "given"));
  const darkMoneySpentEC = (darkMoneySpentECRaw ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "given"));
  const darkMoneyTargetingIE = (darkMoneyTargetingIERaw ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "received"));
  const darkMoneyTargetingEC = (darkMoneyTargetingECRaw ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "received"));
  const ownReceivedList = (donationsReceived ?? []).filter(
    (d) => !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "received"));
  // The member's own largest records and the campaign committee's largest
  // gifts as one list, largest first.
  const receivedList = showCommitteeMoney && committeeMoney
    ? combineReceivedRows(ownReceivedList, committeeMoney.rows)
    : ownReceivedList;
  const committeeNameById = new Map<string, string>(
    (committeeMoney?.committees ?? []).map((c) => [c.id, c.name]));
  const counterpartIds = new Set<string>();
  for (const d of givenList) if (d.recipient_id) counterpartIds.add(d.recipient_id);
  for (const d of receivedList) if (d.donor_id) counterpartIds.add(d.donor_id);
  for (const r of relsAsSource ?? []) if (r.target_entity_id) counterpartIds.add(r.target_entity_id);
  for (const r of relsAsTarget ?? []) if (r.source_entity_id) counterpartIds.add(r.source_entity_id);
  for (const d of darkMoneySpentIE ?? []) if (d.recipient_id) counterpartIds.add(d.recipient_id);
  for (const d of darkMoneySpentEC ?? []) if (d.recipient_id) counterpartIds.add(d.recipient_id);
  for (const d of darkMoneyTargetingIE ?? []) if (d.donor_id) counterpartIds.add(d.donor_id);
  for (const d of darkMoneyTargetingEC ?? []) if (d.donor_id) counterpartIds.add(d.donor_id);
  for (const r of scheduleIGiven ?? []) if (r.target_entity_id) counterpartIds.add(r.target_entity_id);
  for (const r of scheduleIReceived ?? []) if (r.source_entity_id) counterpartIds.add(r.source_entity_id);

  // Outcome ids referenced by relationships and votes
  const outcomeIds = new Set<string>();
  for (const r of relsAsSource ?? []) if (r.target_outcome_id) outcomeIds.add(r.target_outcome_id);
  const voteOutcomeIds = new Set<string>();
  for (const v of votes ?? []) if (v.outcome_id) voteOutcomeIds.add(v.outcome_id);

  // Compute QPQ Score for person entities (legislators)
  const isLegislator = entity.type === "person" && (votes?.length ?? 0) > 0;

  // ── Phase 3: lookups that depend on Phase 2 results, in ONE parallel
  // batch. QPQ runs its own sub-queries, so it gets a guard.
  const [entityNameMap, outcomeMap, voteOutcomeMap, { data: lobbyingFilings }, qpq] =
    await Promise.all([
      fetchEntityNames(supabase, counterpartIds),
      fetchOutcomeTitles(supabase, outcomeIds),
      fetchOutcomeTitles(supabase, voteOutcomeIds),
      // The view skips reports an amendment replaces (268) and excluded
      // rows. counts_for_client keeps a client's own report and drops the
      // outside firms' reports for that quarter, which the own report
      // already includes (394c).
      supabase
        .from("lobbying_filings_counted")
        .select("amount, filing_year, filing_period, source_url, client_entity_id")
        .eq("counts_for_client", true)
        .in("client_entity_id", Array.from(lobbyingClientIds))
        .order("filing_year", { ascending: false })
        .abortSignal(deadline()),
      isLegislator
        ? safeCall<Awaited<ReturnType<typeof computeQPQScore>> | null>(
            () => computeQPQScore(id), null, 8000)
        : Promise.resolve(null),
    ]);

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

  const totalRelationships = (relsAsSource?.length ?? 0) + (relsAsTarget?.length ?? 0);
  // The two relationship reads stop at 100 rows each; the tile shows the
  // exact count when it could be read, else says it is a floor.
  const relationshipsSampled =
    (relsAsSource?.length ?? 0) >= 100 || (relsAsTarget?.length ?? 0) >= 100;
  // Distinct other records when the count function answered; relationship
  // rows otherwise (the exact row count, or the size of the two reads).
  const connectionRows = relCounts?.rows ?? totalRelationships;
  const connectionRecords = relCounts?.records ?? null;
  const connectionsCount = connectionRecords ?? connectionRows;

  // Money Trail renders as the primary narrative when it has at least
  // 3 rows; otherwise the page falls back to the stat tiles.
  const showMoneyTrail = moneyTrail.length >= 3;

  // Check if this entity is a dark money filer
  const isDarkMoneyFiler = meta.dark_money_filer === true ||
    ((entity.external_ids as Record<string, string> | null)?.fec_committee_id || "").startsWith("C9");

  const totalScheduleIGiven = (scheduleIGiven ?? []).reduce(
    (s, r) => s + Number((r.metadata as Record<string, unknown>)?.amount || 0), 0
  );
  const totalScheduleIReceived = (scheduleIReceived ?? []).reduce(
    (s, r) => s + Number((r.metadata as Record<string, unknown>)?.amount || 0), 0
  );
  // The grant reads above stop at 50 rows. 194 grantmakers have more, so a
  // sum of the 50 is not the total (audit 2026-12-08: $4.9M shown for a
  // funder with $1.19B in grants). Count the full set; when it runs past 50
  // the page labels the figure as the 50 most recent instead of a total.
  const countScheduleI = (col: "source_entity_id" | "target_entity_id") =>
    safeCall<number | null>(async () => {
      const { count, error } = await supabase
        .from("relationships")
        .select("id", { count: "exact", head: true })
        .eq(col, id)
        .eq("relationship_type", "gave_money_to")
        .eq("metadata->>source_type", "irs_990_schedule_i")
        .abortSignal(deadline());
      return error ? null : count;
    }, null);
  const [scheduleIGivenCount, scheduleIReceivedCount] = await Promise.all([
    (scheduleIGiven?.length ?? 0) >= 50 ? countScheduleI("source_entity_id") : Promise.resolve(scheduleIGiven?.length ?? 0),
    (scheduleIReceived?.length ?? 0) >= 50 ? countScheduleI("target_entity_id") : Promise.resolve(scheduleIReceived?.length ?? 0),
  ]);
  // null (count failed) is treated as possibly more than 50.
  const scheduleIGivenPartial = (scheduleIGiven?.length ?? 0) >= 50 && (scheduleIGivenCount == null || scheduleIGivenCount > 50);
  const scheduleIReceivedPartial = (scheduleIReceived?.length ?? 0) >= 50 && (scheduleIReceivedCount == null || scheduleIReceivedCount > 50);

  // Determine if dark money section should render
  const hasDarkMoneyData =
    totalDarkMoneySpent > 0 ||
    (darkMoneyTargetingIE?.length ?? 0) > 0 ||
    (darkMoneyTargetingEC?.length ?? 0) > 0 ||
    (scheduleIGiven?.length ?? 0) > 0 ||
    (scheduleIReceived?.length ?? 0) > 0;

  // Net flow: direct contributions only, and only when it can be stated
  // honestly. The old figure subtracted (direct + IE support) from a total
  // that included IEs, so Ruben Gallego's header read "Tracked receipts
  // exceed tracked giving by $16.5M" on $61K of contributions (audit item
  // 11). Omitted when: the split is unknown (pre-296 cache, too many rows
  // to recompute live); a candidate has outside spending for or against
  // them; or a PAC's inflows were never ingested (5,076 of 8,556 PACs with
  // tracked giving — item 12).
  const isCandidateProfile =
    entity.type === "person" &&
    (isLegislator ||
      (electionResults?.length ?? 0) > 0 ||
      Boolean((entity.external_ids as Record<string, unknown> | null)?.fec_candidate_id) ||
      Boolean((entity.external_ids as Record<string, unknown> | null)?.bioguide) ||
      Boolean((entity.external_ids as Record<string, unknown> | null)?.bioguide_id));
  const showNetFlow =
    split !== null &&
    inflowsIngested &&
    !(entity.type === "person" && hasIEReceipts) &&
    (split.given_direct > 0 || split.received_direct > 0 || committeeReceivedDirect > 0);
  // For a member the receipts side is the member's record plus the campaign
  // committee's, the same figure as the tile.
  const netFlow = split ? split.given_direct - (split.received_direct + committeeReceivedDirect) : 0;
  // Label discloses that the figure is computed from QPQ-tracked direct
  // contributions only, not the entity's full FEC cycle activity. Per the
  // credibility invariants, no bare "Net Donor / Net Recipient" labels.
  const flowLabel = netFlow > 0
    ? "Tracked direct giving exceeds tracked direct receipts by"
    : netFlow < 0
    ? "Tracked direct receipts exceed tracked direct giving by"
    : "Tracked direct giving and receipts net to";

  const fecBadgeInfo = fecBadge(meta);

  const fecCommitteeId: string | null =
    ((entity.external_ids as Record<string, string> | null) ?? {}).fec_committee_id || null;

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
        <div className="bg-[#1a1a2e] px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-[10px] text-white/50 uppercase tracking-widest">
                  Entity Dossier
                </span>
                <span className={`text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${TYPE_COLORS[entity.type] || "bg-[#F5F7FA] text-[#10132A]"}`}>
                  {TYPE_LABELS[entity.type] || entity.type}
                </span>
                {/* FEC comparison badge: a dated reading, worded as one (fecBadge). */}
                {id === fairshakeId ? (
                  <a href="#committee-reconciliation" className="text-xs text-blue-200 underline">Compare with FEC filings</a>
                ) : fecBadgeInfo ? (
                  <span
                    className={`text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${
                      fecBadgeInfo.kind === "verified" ? "bg-green-500/15 text-green-200" : "bg-yellow-500/15 text-yellow-200"
                    }`}
                    title={fecBadgeInfo.title}
                  >
                    {fecBadgeInfo.label}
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
                  {[partyLabel(meta.party as string), meta.state as string, meta.country as string].filter(Boolean).join(" \u00B7 ")}
                </p>
              )}
            </div>
            {/* Net flow indicator */}
            {showNetFlow && (
              <div className="text-right flex-shrink-0 max-w-[260px]">
                <p className="text-[10px] text-white/40 uppercase tracking-wide mb-0.5 leading-tight">
                  {flowLabel}
                </p>
                <p
                  className="text-[20px] font-mono text-white/90"
                  title="Computed from QPQ-tracked direct contributions only (independent expenditures excluded). Not the full FEC cycle activity for this entity."
                >
                  {formatCurrency(Math.abs(netFlow))}
                </p>
                {/* A super PAC spends most of its money on independent
                    expenditures, which this figure leaves out. Fairshake read
                    "receipts exceed giving by $88.6M" beside $40.7M of them
                    (review 2026-11-23, L15). */}
                {split && split.given_ie_support + split.given_ie_oppose + split.given_ie_unknown > 0 && (
                  <p className="text-[10px] text-white/50 leading-tight mt-1">
                    Not counting {formatCurrency(split.given_ie_support + split.given_ie_oppose + split.given_ie_unknown)} of
                    independent expenditures it reported
                  </p>
                )}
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
            {/* Giving side (audit items 10, 24). Direct contributions, IE
                spent supporting and IE spent opposing candidates are separate
                labelled figures and are never added together. */}
            {split ? (
              <>
                {(split.given_direct > 0 || (!hasAnyGiving && !isCandidateProfile)) && (
                  <MoneyTile
                    amount={split.given_direct}
                    metric="tracked_direct_giving"
                    tone="given"
                    description="Direct contributions FROM this entity to committees and candidates we track. Independent expenditures are shown separately. May undercount the FEC cycle total."
                    fecCommitteeId={fecCommitteeId}
                  />
                )}
                {split.given_ie_support > 0 && (
                  <MoneyTile
                    amount={split.given_ie_support}
                    metric="independent_expenditures"
                    tone="ie"
                    label="IE spent supporting candidates"
                    description="Independent expenditures this entity reported FOR candidates (FEC Schedule E, support). Paid to ad and mail vendors; not given to the candidates."
                  />
                )}
                {split.given_ie_oppose > 0 && (
                  <MoneyTile
                    amount={split.given_ie_oppose}
                    metric="independent_expenditures"
                    tone="ie_oppose"
                    label="IE spent opposing candidates"
                    description="Independent expenditures this entity reported AGAINST candidates (FEC Schedule E, oppose). Money spent to defeat someone: not giving, and never added to any other figure."
                  />
                )}
                {split.given_ie_unknown > 0 && (
                  <MoneyTile
                    amount={split.given_ie_unknown}
                    metric="independent_expenditures"
                    tone="neutral"
                    label="IE, support/oppose not recorded"
                    description="Independent expenditures whose filing row carries no support/oppose code in our data. Counted as neither support nor opposition."
                  />
                )}
              </>
            ) : totalGivenLegacy > 0 ? (
              <MoneyTile
                amount={totalGivenLegacy}
                metric="tracked_pac_giving"
                tone="given"
                label="Tracked PAC spending incl. independent expenditures (split unavailable)"
                description="Direct contributions plus independent expenditures for AND against candidates, summed by the previous stats version. The split into direct giving, IE support and IE oppose has not been computed for this entity yet, so do not read this figure as giving."
                fecCommitteeId={fecCommitteeId}
              />
            ) : !isCandidateProfile ? (
              <MoneyTile
                amount={0}
                metric="tracked_direct_giving"
                tone="given"
                fecCommitteeId={fecCommitteeId}
              />
            ) : null}
            {/* Receipts side (items 11, 12, 24). Direct receipts only; an
                organisation never gets the candidate caption; a PAC whose
                Schedule A receipts were never ingested gets a notice, not $0. */}
            {showCommitteeMoney && committeeMoney ? (
              <MoneyTile
                amount={totalReceivedDirect + committeeReceivedDirect}
                metric="tracked_donations_to_candidate"
                tone="received"
                label="Tracked donations to candidate and campaign committee"
                description="Direct contributions in the filings we have ingested, on this person's own record and on the record of the principal campaign committee, added together. A gift stored on both records is counted once. May undercount the candidate's full FEC receipts."
                fecCommitteeId={committeeMoney.committees.length === 1 ? committeeMoney.committees[0].fec_committee_id : null}
              />
            ) : totalReceivedDirect > 0 ? (
              <MoneyTile
                amount={totalReceivedDirect}
                metric={isCandidateProfile ? "tracked_donations_to_candidate" : "tracked_receipts"}
                tone="received"
                fecCommitteeId={fecCommitteeId}
              />
            ) : entity.type === "pac" && hasAnyGiving && !inflowsIngested ? (
              <MoneyNoticeTile
                label="Tracked receipts"
                notice="Inflows not ingested"
                description="This committee's receipts (FEC Schedule A) have not been loaded into the tracker, so its receipts are unknown, not zero. No net flow is computed for it."
              />
            ) : inflowsIngested ? (
              <MoneyTile
                amount={0}
                metric={isCandidateProfile ? "tracked_donations_to_candidate" : "tracked_receipts"}
                tone="received"
                fecCommitteeId={fecCommitteeId}
              />
            ) : isCandidateProfile ? (
              <MoneyNoticeTile
                label="Tracked donations to candidate"
                notice="None in tracked data"
                description="No direct contribution to this candidate appears in the filings we have ingested. That is a limit of our coverage, not a finding that the candidate raised nothing."
              />
            ) : null}
            {/* Outside spending ABOUT this entity: paid to vendors by other
                groups, never received by its committee. */}
            {totalReceivedIESupport > 0 && (
              <MoneyTile
                amount={totalReceivedIESupport}
                metric="independent_expenditures_supporting"
                tone="ie"
                label="IE for this entity (not received)"
              />
            )}
            {totalReceivedIEOppose > 0 && (
              <MoneyTile
                amount={totalReceivedIEOppose}
                metric="independent_expenditures_opposing"
                tone="ie_oppose"
                label="IE against this entity (not received)"
              />
            )}
            {totalReceivedIEUnknown > 0 && (
              <MoneyTile
                amount={totalReceivedIEUnknown}
                metric="independent_expenditures"
                tone="neutral"
                label="IE about this entity, direction not recorded (not received)"
                description="Independent expenditures naming this entity whose filing row carries no support/oppose code in our data. Paid to vendors by outside groups; none of it reached this entity's committee."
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
              {/* Audit 2026-12-08: a donor with millions in gifts showed
                  "Connections 0", because the count covers relationship
                  records only. The label now says so. */}
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">Relationships</p>
              <p
                className="text-[16px] font-mono text-[#10132A]"
                title={
                  connectionRecords != null
                    ? "Other records (people, organizations, bills and other outcomes) tied to this one by at least one relationship record. Two records tied by several relationship records count once. Gifts are not counted here; they appear in the money figures."
                    : "Relationship records in which this entity is the source or the target. Gifts are not counted here; they appear in the money figures."
                }
              >
                {connectionsCount.toLocaleString("en-US")}
                {relCounts == null && relationshipsSampled ? "+" : ""}
              </p>
              {connectionRecords != null && connectionRows !== connectionRecords && (
                <p className="text-[9px] text-[#94A3B8]">
                  from {connectionRows.toLocaleString("en-US")} relationship records
                </p>
              )}
              {connectionRecords == null && relCounts != null && (
                <p className="text-[9px] text-[#94A3B8]">relationship records</p>
              )}
              {relCounts == null && relationshipsSampled && (
                <p className="text-[9px] text-[#94A3B8]">first 100 per direction counted</p>
              )}
              <p className="text-[9px] text-[#94A3B8]">gifts counted separately</p>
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
                  {DONOR_ALIGNMENT_LABEL}
                </p>
                <p className="text-[16px] font-mono text-[#10132A]">
                  {(qpq.score * 100).toFixed(0)}%
                </p>
                <p className="text-[9px] text-[#94A3B8]">
                  {qpq.alignedVotes}/{qpq.totalTrackable} votes in donors&apos; direction
                </p>
              </div>
            )}
          </div>

          {showCommitteeMoney && committeeMoney && (
            <p className="text-[10px] text-[#94A3B8] leading-relaxed mt-3">
              Tracked donations add two records together:{" "}
              {formatCurrency(totalReceivedDirect)} on {entity.name}&apos;s own record
              {committeeMoney.committees.map((c) => (
                <span key={c.id}>
                  {" "}and {formatCurrency(c.received_direct)} on{" "}
                  <Link href={`/entity/${c.id}`} prefetch={false} className="text-[#2563EB] hover:underline">{c.name}</Link>
                </span>
              ))}
              , the principal campaign committee. A gift stored on both records is counted once.
            </p>
          )}

          {hasIEReceipts && (
            <p className="text-[10px] text-[#94A3B8] leading-relaxed mt-3">
              Independent expenditures are paid by outside groups to ad and mail
              vendors. None of that money reached this entity&apos;s committee, and
              none of it is counted as a receipt.
            </p>
          )}

          {/* Donor-position alignment caveat (qpq-score.ts owns the wording) */}
          {qpq?.score != null && (
            <div className="mt-3 pt-3 border-t border-[#F0F2F4]">
              <p className="text-[10px] text-[#94A3B8] leading-relaxed">
                {DONOR_ALIGNMENT_CAVEAT} Here, {qpq.alignedVotes} of {qpq.totalTrackable}{" "}
                scored votes went in the direction of a cited position held by one
                of this legislator&apos;s {qpq.donorCount} tracked direct donors. The
                scored votes carry {qpq.forPositions} donor &ldquo;for&rdquo;{" "}
                position{qpq.forPositions === 1 ? "" : "s"} and{" "}
                {qpq.againstPositions} &ldquo;against&rdquo;.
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

      {id === fairshakeId && <CommitteeReconciliation cycle={validCycle} />}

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
            Outside Spending and Dark Money
          </h2>
          <p className="text-[12px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
            Dark money is election spending by organizations that do not disclose
            their donors: 501(c)(4) social welfare organizations, 501(c)(6) trade
            associations, and similar non-committee filers (FEC Form 5 and Form 9).
            Registered super PACs also make independent expenditures. But they
            itemize their donors with the FEC, so their spending is not dark money.
            Figures below are never combined with disclosed-donor totals.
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
          {spendsUndisclosed && (darkMoneySpentIE?.length ?? 0) > 0 && (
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
                              <Link href={`/entity/${d.recipient_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                                {entityNameMap.get(d.recipient_id) || d.recipient_id}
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
          {spendsUndisclosed && (darkMoneySpentEC?.length ?? 0) > 0 && (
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
                            <Link href={`/entity/${d.recipient_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                              {entityNameMap.get(d.recipient_id) || d.recipient_id}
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
                Outside Spending About This Entity
              </p>
              <p className="text-[10px] text-[#94A3B8] mb-2 max-w-2xl">
                Every independent expenditure and electioneering communication in
                the tracked filings that names this entity, by any filer. Most
                filers here are super PACs that disclose their donors. Only the
                non-committee nonprofits among them are dark money.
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
                                <Link href={`/entity/${d.donor_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                                  {entityNameMap.get(d.donor_id) || d.donor_id}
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
                Grants between organizations are one route for dark money. A
                nonprofit may receive a grant from one entity and then spend
                that money on election ads.
              </p>

              {/* Grants given */}
              {(scheduleIGiven?.length ?? 0) > 0 && (
                <div className="mb-3">
                  <div className="flex items-center gap-2 mb-2">
                    {scheduleIGivenPartial ? (
                      <p className="text-[12px] text-[#64748B]">
                        The 50 most recent grants given
                        {scheduleIGivenCount != null ? ` of ${scheduleIGivenCount.toLocaleString("en-US")}` : ""}.
                        They sum to {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(totalScheduleIGiven)}{scheduleIGivenCount != null ? "; the full total is higher" : ""}.
                      </p>
                    ) : (
                      <MoneyTile
                        amount={totalScheduleIGiven}
                        metric="schedule_i_grants_given"
                        tone="given"
                      />
                    )}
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
                                <Link href={`/entity/${r.target_entity_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                                  {entityNameMap.get(r.target_entity_id) || r.target_entity_id}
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
                    {scheduleIReceivedPartial ? (
                      <p className="text-[12px] text-[#64748B]">
                        The 50 most recent grants received
                        {scheduleIReceivedCount != null ? ` of ${scheduleIReceivedCount.toLocaleString("en-US")}` : ""}.
                        They sum to {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(totalScheduleIReceived)}{scheduleIReceivedCount != null ? "; the full total is higher" : ""}.
                      </p>
                    ) : (
                      <MoneyTile
                        amount={totalScheduleIReceived}
                        metric="schedule_i_grants_received"
                        tone="received"
                      />
                    )}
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
                                <Link href={`/entity/${r.source_entity_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                                  {entityNameMap.get(r.source_entity_id) || r.source_entity_id}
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
              from benchmarks like the Brennan Center&apos;s estimates. QPQ
              includes all Form 5 filers, while some benchmarks count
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
      {((contractProfile && (contractProfile.years.length > 0 || contractProfile.legacyAwards.length > 0)) ||
        connectedContractBundles.length > 0) && (
        <div className="mb-10">
          <GovernmentContractsSection
            bundles={connectedContractBundles}
            entityName={entity.name}
            isCompanyProfile={isCompanyProfile}
            profile={contractProfile}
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

      {/* Finance -> policy events this entity has taken a position on */}
      <EntityPolicyPositions positions={policyPositions} />

      {/* Lobbying Activity Detail — issues, lobbyists, bills */}
      {lobbyingProfile && (
        <div className="mb-10">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Lobbying Activity Detail
          </h2>
          <p className="text-[12px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
            Disclosed lobbying expenditures from LDA filings where this entity is
            the client. Dollar amounts represent what was reported to the Senate
            Office of Public Records. A client that files its own report includes
            what it paid outside firms in that report. Totals count the client&apos;s
            own report for a quarter when it filed one, and the firms&apos; reports
            otherwise. Each firm below shows the income it reported from this client.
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
            {(lobbyingProfile.registrants.length > 0 || lobbyingProfile.in_house_spent > 0) && (
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
                <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-3">
                  Lobbying Firms Retained
                </p>
                <div className="space-y-2">
                  {lobbyingProfile.in_house_spent > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-[#10132A]">
                        In-house lobbying (its own reports)
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {lobbyingProfile.in_house_spent >= 1_000_000
                          ? `$${(lobbyingProfile.in_house_spent / 1_000_000).toFixed(1)}M`
                          : lobbyingProfile.in_house_spent >= 1_000
                          ? `$${(lobbyingProfile.in_house_spent / 1_000).toFixed(0)}K`
                          : `$${lobbyingProfile.in_house_spent.toFixed(0)}`}
                      </span>
                    </div>
                  )}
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
        {/* Donor-position alignment, vote by vote — shown when details exist */}
        {qpq?.details && qpq.details.length > 0 && (
          <section>
            <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              {DONOR_ALIGNMENT_LABEL}, vote by vote
            </h2>
            <p className="text-[12px] text-[#64748B] mb-3 leading-relaxed max-w-2xl">
              Each row is a yea/nay vote on an outcome where a direct donor to this
              legislator holds a cited advocacy position. &ldquo;In donors&apos;
              direction&rdquo; means the vote went the same way as that position. It
              records agreement, not a reason for the vote.
            </p>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Bill / Outcome</th>
                    <th className="px-4 py-2.5 font-medium">Vote</th>
                    <th className="px-4 py-2.5 font-medium">Donor Position</th>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium">In donors&apos; direction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {qpq.details.map((d, i) => (
                    <tr key={i} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/bill/${d.outcomeId}`}
                          prefetch={false}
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
                        <span className="text-xs text-[#10132A] font-medium">
                          {d.aligned ? "Yes" : "No"}
                        </span>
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
                    <th className="px-4 py-2.5 font-medium text-right">Tracked direct PAC giving</th>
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
                        {/* Migration 292: won=false on the FEC-summary rows is a
                            load default and no row cites a result, so Won/Lost
                            renders only when the row names its source. */}
                        {(() => {
                          const erMeta = (er.metadata as Record<string, unknown> | null) ?? {};
                          const sourced = Boolean(erMeta.result_source_url || erMeta.result_source);
                          if (!sourced || er.won == null) {
                            return (
                              <span
                                className="text-xs px-2 py-0.5 rounded font-medium text-[#64748B] bg-[#F5F7FA]"
                                title="No sourced election result is on file for this row."
                              >
                                Result not sourced
                              </span>
                            );
                          }
                          return (
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                              er.won ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"
                            }`}>
                              {er.won ? "Won" : "Lost"}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_raised ? formatCurrency(Number(er.total_raised)) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_pac_money != null ? formatCurrency(Number(er.total_pac_money)) : "—"}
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
              Regulatory capture is when an agency advances the interests of the
              industry it oversees (Stigler 1971; Carpenter &amp; Moss 2013). The
              counts below are records in this tracker that connect outside parties
              to this agency. They are context for that question, not evidence that
              capture occurred.
            </p>

            {(() => {
              const sampled = govBodyCounts == null;
              const industry = sampled
                ? (relsAsTarget ?? []).filter((r) =>
                    ["lobbied_for", "gave_money_to", "invested_in", "funded_research_at", "contracted_with"].includes(r.relationship_type)
                  ).length
                : Number(govBodyCounts.industry_edges ?? 0);
              const stance = sampled
                ? (relsAsSource ?? []).filter((r) =>
                    ["opposed", "enabled", "benefited"].includes(r.relationship_type)
                  ).length
                : Number(govBodyCounts.stance_edges ?? 0);
              const revolving = sampled
                ? (relsAsSource ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length + (relsAsTarget ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length
                : Number(govBodyCounts.revolving_door_edges ?? 0);
              const tiles: { label: string; value: number; title: string }[] = [
                {
                  label: "Industry connection records",
                  value: industry,
                  title: "Lobbying, money, investment, research-funding and contract records pointing at this agency.",
                },
                {
                  label: "Opposed / enabled / benefited records",
                  value: stance,
                  title: "Relationship records of type opposed, enabled or benefited with this agency as the source. Not a count of enforcement actions.",
                },
                {
                  label: "Revolving-door records",
                  value: revolving,
                  title: "Employment and appointment records linking people to this agency, in either direction.",
                },
              ];
              if (!sampled) {
                tiles.push({
                  label: "Rules issued or proposed",
                  value: Number(govBodyCounts.rules_issued ?? 0),
                  title: "Distinct rules this agency issued or proposed, from Federal Register records.",
                });
              }
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-2">
                    {tiles.map((t) => (
                      <div key={t.label} className="border border-[#D9DEE4] rounded p-3">
                        <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">{t.label}</div>
                        <div className="text-lg font-semibold text-[#10132A]" title={t.title}>
                          {t.value.toLocaleString("en-US")}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-[#94A3B8] mb-4">
                    {sampled
                      ? "Counted from a 100-row sample of this agency's relationship records in each direction; the full counts are not available yet."
                      : `Counted over all ${Number(govBodyCounts.total_edges ?? 0).toLocaleString("en-US")} relationship records for this agency.`}
                  </p>
                </>
              );
            })()}

            <Link
              href="/regulatory"
              className="text-[12px] text-[#2563EB] hover:text-[#1A3656]"
            >
              View all tracked agencies &rarr;
            </Link>
          </section>
        )}

        {/* Donations Given */}
        {givenList.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">Donations Given and Outside Spending</h2>
            <p className="text-[11px] text-[#94A3B8] mb-3 max-w-2xl">
              Largest 50 records. Rows badged &ldquo;Spent to support&rdquo; or &ldquo;Spent to
              oppose&rdquo; are independent expenditures this entity paid to vendors
              for or against the named candidate. That money was not given to them.
            </p>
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
                  {givenList.map((d) => {
                    // An independent expenditure is money this entity spent
                    // for or against the named candidate, paid to vendors; it
                    // is badged and never presented as a gift (audit item 10).
                    const bucket = classifyDonation(d.type, d.metadata as Record<string, unknown> | null);
                    const isOppose = bucket === "ie_oppose";
                    return (
                    <tr key={d.id} className={`hover:bg-[#F5F7FA] ${isOppose ? "bg-red-50/40" : ""}`}>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.recipient_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                          {entityNameMap.get(d.recipient_id) || d.recipient_id}
                        </Link>
                        {isOppose && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium uppercase tracking-wide">
                            Spent to oppose
                          </span>
                        )}
                        {bucket === "ie_support" && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium uppercase tracking-wide">
                            Spent to support
                          </span>
                        )}
                        {bucket === "ie_unknown" && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5F7FA] text-[#64748B] font-medium uppercase tracking-wide">
                            IE, direction not recorded
                          </span>
                        )}
                        {bucket === "ec" && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5F7FA] text-[#64748B] font-medium uppercase tracking-wide">
                            Electioneering ad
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

        {/* Donations Received */}
        {receivedList.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">Donations Received and Outside Spending</h2>
            <p className="text-[11px] text-[#94A3B8] mb-3 max-w-2xl">
              Largest 50 records{showCommitteeMoney ? ", from this record and the campaign committee's record together" : ""}. Badged rows are independent expenditures other
              groups paid to vendors for or against this entity. That money did not
              reach its committee.
            </p>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Cycle</th>
                    {showCommitteeMoney && <th className="px-4 py-2.5 font-medium">Recorded on</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {receivedList.map((d) => {
                    // A row from the campaign committee's record carries its recipient.
                    const rid = (d as { recipient_id?: unknown }).recipient_id;
                    const onCommittee = typeof rid === "string" && rid !== id ? rid : null;
                    const bucket = classifyDonation(d.type, d.metadata as Record<string, unknown> | null);
                    const isOppose = bucket === "ie_oppose";
                    const isIeSupport = bucket === "ie_support";
                    return (
                    <tr key={d.id} className={`hover:bg-[#F5F7FA] ${isOppose ? "bg-red-50/40" : ""}`}>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.donor_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                          {entityNameMap.get(d.donor_id) || d.donor_id}
                        </Link>
                        {isUnverifiedDonorName(d.metadata as Record<string, unknown> | null) && (
                          <span
                            className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5F7FA] text-[#64748B] font-medium uppercase tracking-wide"
                            title="The filing names a contributor that was matched to this record by name alone. The money reached the recipient; who gave it has not been verified, and it is not counted as this donor's giving."
                          >
                            Name match not verified
                          </span>
                        )}
                        {isOppose && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium uppercase tracking-wide">
                            Spent to oppose
                          </span>
                        )}
                        {isIeSupport && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium uppercase tracking-wide">
                            Spent to support
                          </span>
                        )}
                        {bucket === "ie_unknown" && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#F5F7FA] text-[#64748B] font-medium uppercase tracking-wide">
                            IE, direction not recorded
                          </span>
                        )}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono ${isOppose ? "text-red-600" : ""}`}>
                        {isOppose ? "−" : ""}{formatCurrency(Number(d.amount))}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDate(d.date)}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{d.cycle ?? ""}</td>
                      {showCommitteeMoney && (
                        <td className="px-4 py-2.5 text-[#64748B]">
                          {onCommittee ? (
                            <Link href={`/entity/${onCommittee}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                              {committeeNameById.get(onCommittee) || "Campaign committee"}
                            </Link>
                          ) : (
                            "Own record"
                          )}
                        </td>
                      )}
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
                          <Link href={`/bill/${v.outcome_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voteOutcomeMap.get(v.outcome_id) || v.outcome_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${posColor}`}>
                            {positionLabel(v.vote_position)}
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
                        {relLabelForSource(r.relationship_type, r.description)}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.target_entity_id ? (
                          <Link href={`/entity/${r.target_entity_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                            {entityNameMap.get(r.target_entity_id) || r.target_entity_id}
                          </Link>
                        ) : r.target_outcome_id ? (
                          <Link href={`/bill/${r.target_outcome_id}`} prefetch={false} className="text-purple-700 hover:underline">
                            {outcomeMap.get(r.target_outcome_id) || r.target_outcome_id}
                          </Link>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {relationshipDetail(r.relationship_type, r.description)}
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
                        {relLabelForTarget(r.relationship_type, r.description)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${r.source_entity_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                          {entityNameMap.get(r.source_entity_id) || r.source_entity_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {relationshipDetail(r.relationship_type, r.description)}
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
        {givenList.length === 0 &&
         receivedList.length === 0 &&
         (votes?.length ?? 0) === 0 &&
         (electionResults?.length ?? 0) === 0 &&
         totalRelationships === 0 && (
          <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
            <p>No financial connections, votes, or relationships recorded for this entity yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}
