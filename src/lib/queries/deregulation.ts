// src/lib/queries/deregulation.ts
//
// Cross-industry deregulation page: completed rollbacks (a final rule that
// repeals or rescinds a rule, or the withdrawal of an issued rule), with the
// lobbying clients and other entities whose records touch each one.
// Petition notices, proposals and withdrawn proposals are not rollbacks
// (migration 397); withdrawn proposals are counted apart.
//
// Everything is aggregated in SQL (migration 291) over every rolled-back
// rule. The earlier version stopped at .limit(500) of 2,308 rules, summed
// lobbying from PostgREST pages capped at 1,000 rows, counted the issuing
// agency's shaped_policy edge as an "advocate", read a metadata.sector key
// that is always null, and counted edges rather than distinct rules.
//
// Terms used here:
//   * named position: a stance edge whose source names the rule — an LDA
//     filing that lists it, a docket record, or a curated stance.
//   * keyword match: a lobbied_for edge a loader made by matching a keyword
//     in a filing's issue text to the rule. Reported as a count, styled
//     apart, and never summed into a headline dollar figure.
//   * all-issue LDA spend: a client's whole LDA total (superseded and
//     excluded filings skipped). It is never spend on the rule itself.
//
// Edges from government and legislative bodies are not positions; the
// issuing agency is rendered separately as "Issued by". lobbied_for is
// direction-neutral: an LDA filing says a client lobbied on an issue, not
// which way, so nothing here is "advocacy for the rollback".

import type { SupabaseClient } from "@supabase/supabase-js";

export type StanceType =
  | "lobbied_for"
  | "advocated_for"
  | "opposed"
  | "commented_on";

export type EvidenceClass = "named" | "keyword";

export type RuleEntity = {
  id: string;
  name: string;
  type: string;
  relationshipType: StanceType;
  evidence: EvidenceClass;
  ldaSpendAllIssues: number;
};

// A rule that was rolled back (repealed, an issued rule withdrawn, or an
// amendment an editor marked as a rollback)
export type RolledBackRule = {
  id: string;
  title: string;
  status: string;
  ruleAction: string; // withdrawn | repealed | amended
  issuedBy: string[]; // agencies from the Federal Register record
  publishedOn: string | null;
  effectiveOn: string | null;
  sectors: string[];
  namedCount: number; // entities whose filing or record names the rule
  keywordMatchCount: number; // entities linked only by a keyword match
  lobbiedCount: number;
  supportedCount: number;
  opposedCount: number;
  commentedCount: number;
  topEntities: RuleEntity[];
};

// A non-government entity with stance edges on rolled-back rules
export type DeregulationAdvocate = {
  id: string;
  name: string;
  type: string;
  ruleCount: number; // distinct rolled-back rules
  namedRuleCount: number; // of which named in a filing or record
  keywordRuleCount: number; // of which keyword matches only
  edgeCount: number;
  ldaSpendAllIssues: number;
  hasFilings: boolean;
};

export type DeregulationStats = {
  totalWithdrawn: number; // issued rules withdrawn
  totalRepealed: number;
  totalAmended: number; // amendments marked as rollbacks
  total: number; // withdrawn + repealed + amended
  withdrawnProposals: number; // proposals withdrawn; not in total
  rulesWithNamedPositions: number;
  rulesKeywordOnly: number;
  namedEntities: number;
  keywordOnlyEntities: number;
  namedEdges: number;
  keywordEdges: number;
  edgesDatedBeforePublication: number;
  namedClients: number;
  namedClientsWithFilings: number;
  namedClientsLdaSpendAllIssues: number;
  keywordClients: number;
  keywordClientsWithFilings: number;
  keywordClientsLdaSpendAllIssues: number;
};

export type DeregulationNetwork = {
  rules: RolledBackRule[];
  topAdvocates: DeregulationAdvocate[];
  stats: DeregulationStats;
  sectorBreakdown: { sector: string; count: number }[];
};

const EMPTY_STATS: DeregulationStats = {
  totalWithdrawn: 0,
  totalRepealed: 0,
  totalAmended: 0,
  total: 0,
  withdrawnProposals: 0,
  rulesWithNamedPositions: 0,
  rulesKeywordOnly: 0,
  namedEntities: 0,
  keywordOnlyEntities: 0,
  namedEdges: 0,
  keywordEdges: 0,
  edgesDatedBeforePublication: 0,
  namedClients: 0,
  namedClientsWithFilings: 0,
  namedClientsLdaSpendAllIssues: 0,
  keywordClients: 0,
  keywordClientsWithFilings: 0,
  keywordClientsLdaSpendAllIssues: 0,
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toStanceType(v: unknown): StanceType {
  switch (v) {
    case "advocated_for":
      return "advocated_for";
    case "opposed":
    case "advocated_against":
      return "opposed";
    case "commented_on":
      return "commented_on";
    default:
      return "lobbied_for";
  }
}

export async function getDeregulationNetwork(
  supabase: SupabaseClient,
  options: { ruleLimit?: number; advocateLimit?: number } = {},
): Promise<DeregulationNetwork> {
  const { ruleLimit = 50, advocateLimit = 20 } = options;

  const [statsRes, rulesRes, advocatesRes, sectorsRes] = await Promise.all([
    supabase.rpc("get_deregulation_stats"),
    supabase.rpc("get_deregulation_rules", { p_limit: ruleLimit }),
    supabase.rpc("get_deregulation_advocates", { p_limit: advocateLimit }),
    supabase.rpc("get_deregulation_sector_breakdown"),
  ]);

  for (const [name, res] of [
    ["get_deregulation_stats", statsRes],
    ["get_deregulation_rules", rulesRes],
    ["get_deregulation_advocates", advocatesRes],
    ["get_deregulation_sector_breakdown", sectorsRes],
  ] as const) {
    // Throw rather than render zeros: /deregulation is ISR, and an error
    // drawn as 0 rules was cached for an hour. A thrown error renders
    // uncached, and ISR keeps serving the last good page.
    if (res.error) throw new Error(`${name} failed: ${res.error.message}`);
  }

  // 1. Hero counts over every rolled-back rule
  const s = (statsRes.data ?? {}) as Record<string, unknown>;
  const stats: DeregulationStats = !statsRes.data
    ? EMPTY_STATS
    : {
        totalWithdrawn: num(s.withdrawn),
        totalRepealed: num(s.repealed),
        totalAmended: num(s.amended),
        total: num(s.total),
        withdrawnProposals: num(s.withdrawn_proposals),
        rulesWithNamedPositions: num(s.rules_with_named_positions),
        rulesKeywordOnly: num(s.rules_topical_only),
        namedEntities: num(s.named_entities),
        keywordOnlyEntities: num(s.topical_only_entities),
        namedEdges: num(s.named_edges),
        keywordEdges: num(s.topical_edges),
        edgesDatedBeforePublication: num(s.edges_dated_before_publication),
        namedClients: num(s.named_clients),
        namedClientsWithFilings: num(s.named_clients_with_filings),
        namedClientsLdaSpendAllIssues: num(s.named_clients_all_issue_spend),
        keywordClients: num(s.topical_clients),
        keywordClientsWithFilings: num(s.topical_clients_with_filings),
        keywordClientsLdaSpendAllIssues: num(s.topical_clients_all_issue_spend),
      };

  // 2. Rules, most-named first, then most keyword matches, then newest
  type RuleRow = {
    id: string;
    title: string;
    status: string | null;
    rule_action: string | null;
    issued_by: string[] | null;
    published_on: string | null;
    effective_on: string | null;
    sectors: string[] | null;
    named_count: number;
    topical_count: number;
    lobbied_count: number;
    supported_count: number;
    opposed_count: number;
    commented_count: number;
    top_entities:
      | {
          id: string;
          name: string | null;
          type: string | null;
          relationship_type: string;
          evidence_class: string;
          lda_spend: number | string;
        }[]
      | null;
  };

  const rules: RolledBackRule[] = ((rulesRes.data ?? []) as RuleRow[]).map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status ?? "",
    ruleAction: r.rule_action ?? "",
    issuedBy: r.issued_by ?? [],
    publishedOn: r.published_on ?? null,
    effectiveOn: r.effective_on ?? null,
    sectors: r.sectors ?? [],
    namedCount: num(r.named_count),
    keywordMatchCount: num(r.topical_count),
    lobbiedCount: num(r.lobbied_count),
    supportedCount: num(r.supported_count),
    opposedCount: num(r.opposed_count),
    commentedCount: num(r.commented_count),
    topEntities: (r.top_entities ?? []).map((e) => ({
      id: e.id,
      name: e.name ?? "Unknown",
      type: e.type ?? "unknown",
      relationshipType: toStanceType(e.relationship_type),
      evidence: e.evidence_class === "named" ? "named" : "keyword",
      ldaSpendAllIssues: num(e.lda_spend),
    })),
  }));

  // 3. Entities with the most rolled-back rules touched (distinct rules)
  type AdvocateRow = {
    entity_id: string;
    name: string | null;
    type: string | null;
    rule_count: number;
    named_rule_count: number;
    topical_rule_count: number;
    edge_count: number;
    all_issue_lda_spend: number | string;
    has_filings: boolean;
  };

  const topAdvocates: DeregulationAdvocate[] = ((advocatesRes.data ?? []) as AdvocateRow[]).map(
    (a) => ({
      id: a.entity_id,
      name: a.name ?? "Unknown",
      type: a.type ?? "unknown",
      ruleCount: num(a.rule_count),
      namedRuleCount: num(a.named_rule_count),
      keywordRuleCount: num(a.topical_rule_count),
      edgeCount: num(a.edge_count),
      ldaSpendAllIssues: num(a.all_issue_lda_spend),
      hasFilings: Boolean(a.has_filings),
    }),
  );

  // 4. Sector breakdown from the sectors array; a rule tagged with two
  //    sectors appears under both, untagged rules under "untagged"
  const sectorBreakdown = ((sectorsRes.data ?? []) as { sector: string; rule_count: number }[]).map(
    (row) => ({ sector: row.sector, count: num(row.rule_count) }),
  );

  return { rules, topAdvocates, stats, sectorBreakdown };
}
