// src/lib/queries/regulation-costs.ts
//
// Server-side queries for /regulations: which federal regulations attract
// the most lobbying, and the lobbying clients connected to them.
//
// Everything is aggregated in SQL (migration 291) over the full tables.
// The earlier version read policy_outcomes, relationships and
// lobbying_filings through PostgREST, which caps every request at 1,000
// rows, so the page ranked the first 1,000 regulations alphabetically and
// summed the first 1,000 filings. It also counted a rule and each of its
// corrections separately, added a client's whole LDA total once per sector,
// and read cost fields (estimated_cost_from_abstract, eo12866_significant)
// that no row in the database carries.
//
// Terms used here:
//   * rule family: a rule, its proposed/final versions and its corrections,
//     grouped by RIN plus title stem, counted once.
//   * named position: a stance edge whose source names the rule — an LDA
//     filing that lists it, a docket record, or a curated stance
//     (advocated_for / opposed / advocated_against / commented_on).
//   * keyword match: a lobbied_for edge a loader made by matching a keyword
//     in a filing's issue text to the rule. Reported as a count only; never
//     ranked or summed into dollars.
//   * clients' LDA spend, all issues: the sum of each named lobbying
//     client's whole LDA total (superseded and excluded filings skipped),
//     each client once per card. It is never spend on the rule itself.
//
// lobbied_for is direction-neutral: an LDA filing says a client lobbied on
// an issue, not which way.
//
// Every read throws on an RPC error. /regulations is ISR (revalidate 3600),
// and returning zeros or [] cached an outage as real zeros for an hour. A
// thrown error renders uncached, and ISR keeps serving the last good page.

import { createServiceClient } from "@/lib/supabase/server";

export type PositionType =
  | "lobbied_for"
  | "advocated_for"
  | "opposed"
  | "commented_on";

export type RegulationPosition = {
  entityId: string;
  entityName: string;
  entityType: string;
  relationshipType: PositionType;
  // The client's whole LDA total across all issues, 0 when none ingested.
  ldaSpendAllIssues: number;
};

export type LobbiedRegulation = {
  id: string; // representative document (links to /bill/[id])
  familyKey: string;
  title: string;
  status: string;
  sectors: string[];
  ruleAction: string | null;
  publishedOn: string | null;
  documentCount: number; // Federal Register documents in the family
  namedCount: number; // entities whose filing or record names the rule
  keywordMatchCount: number; // entities linked only by a keyword match
  lobbiedCount: number;
  supportedCount: number;
  opposedCount: number;
  commentedCount: number;
  clientsWithFilings: number;
  clientsLdaSpendAllIssues: number;
  positions: RegulationPosition[];
};

export type SectorLobbyingSummary = {
  sector: string;
  familyCount: number;
  documentCount: number;
  familiesWithNamedPositions: number;
  familiesKeywordOnly: number;
  namedEntities: number;
  keywordOnlyEntities: number;
  lobbyingClients: number;
  clientsWithFilings: number;
  clientsLdaSpendAllIssues: number;
  topRegulationId: string | null;
  topRegulationTitle: string | null;
  topRegulationNamedCount: number;
};

export type RegulationLobbyingStats = {
  documentCount: number;
  familyCount: number;
  familiesWithNamedPositions: number;
  familiesKeywordOnly: number;
  namedEntities: number;
  namedEdges: number;
  keywordOnlyEntities: number;
  keywordEdges: number;
  namedClients: number;
  namedClientsWithFilings: number;
  namedClientsLdaSpendAllIssues: number;
  keywordClients: number;
  keywordClientsLdaSpendAllIssues: number;
};

const EMPTY_STATS: RegulationLobbyingStats = {
  documentCount: 0,
  familyCount: 0,
  familiesWithNamedPositions: 0,
  familiesKeywordOnly: 0,
  namedEntities: 0,
  namedEdges: 0,
  keywordOnlyEntities: 0,
  keywordEdges: 0,
  namedClients: 0,
  namedClientsWithFilings: 0,
  namedClientsLdaSpendAllIssues: 0,
  keywordClients: 0,
  keywordClientsLdaSpendAllIssues: 0,
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toPositionType(v: unknown): PositionType {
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

// Headline numbers for the page, computed in SQL over every regulation,
// relationship and filing (get_regulation_lobbying_stats, migration 291).
export async function getRegulationLobbyingStats(): Promise<RegulationLobbyingStats> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_regulation_lobbying_stats");
  if (error) throw new Error(`get_regulation_lobbying_stats failed: ${error.message}`);
  if (!data) return EMPTY_STATS;
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    documentCount: num(r.document_count),
    familyCount: num(r.family_count),
    familiesWithNamedPositions: num(r.families_with_named_positions),
    familiesKeywordOnly: num(r.families_topical_only),
    namedEntities: num(r.named_entities),
    namedEdges: num(r.named_edges),
    keywordOnlyEntities: num(r.topical_only_entities),
    keywordEdges: num(r.topical_edges),
    namedClients: num(r.named_clients),
    namedClientsWithFilings: num(r.named_clients_with_filings),
    namedClientsLdaSpendAllIssues: num(r.named_clients_all_issue_spend),
    keywordClients: num(r.topical_clients),
    keywordClientsLdaSpendAllIssues: num(r.topical_clients_all_issue_spend),
  };
}

// Rule families ranked by the number of entities whose filing or record
// names the rule (get_most_lobbied_regulations, migration 291). Families
// with only keyword matches are not returned.
export async function getMostLobbiedRegulations(
  limit = 30,
): Promise<LobbiedRegulation[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_most_lobbied_regulations", {
    p_limit: limit,
  });
  if (error) throw new Error(`get_most_lobbied_regulations failed: ${error.message}`);

  type Row = {
    family_key: string;
    outcome_id: string;
    title: string;
    status: string | null;
    sectors: string[] | null;
    rule_action: string | null;
    published_on: string | null;
    document_count: number;
    named_count: number;
    topical_count: number;
    lobbied_count: number;
    supported_count: number;
    opposed_count: number;
    commented_count: number;
    clients_with_filings: number;
    clients_all_issue_spend: number | string;
    top_entities:
      | {
          id: string;
          name: string | null;
          type: string | null;
          relationship_type: string;
          lda_spend: number | string;
        }[]
      | null;
  };

  return ((data ?? []) as Row[]).map((r) => ({
    id: r.outcome_id,
    familyKey: r.family_key,
    title: r.title,
    status: r.status ?? "",
    sectors: r.sectors ?? [],
    ruleAction: r.rule_action ?? null,
    publishedOn: r.published_on ?? null,
    documentCount: num(r.document_count),
    namedCount: num(r.named_count),
    keywordMatchCount: num(r.topical_count),
    lobbiedCount: num(r.lobbied_count),
    supportedCount: num(r.supported_count),
    opposedCount: num(r.opposed_count),
    commentedCount: num(r.commented_count),
    clientsWithFilings: num(r.clients_with_filings),
    clientsLdaSpendAllIssues: num(r.clients_all_issue_spend),
    positions: (r.top_entities ?? []).map((p) => ({
      entityId: p.id,
      entityName: p.name ?? "Unknown",
      entityType: p.type ?? "unknown",
      relationshipType: toPositionType(p.relationship_type),
      ldaSpendAllIssues: num(p.lda_spend),
    })),
  }));
}

// Per-sector cards (get_regulation_sector_lobbying, migration 291). A
// client is counted once per card however many of the sector's rules it
// touched; the dollar figure is the named clients' all-issue LDA spend.
export async function getSectorLobbyingSummaries(): Promise<SectorLobbyingSummary[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_regulation_sector_lobbying");
  if (error) throw new Error(`get_regulation_sector_lobbying failed: ${error.message}`);

  type Row = {
    sector: string;
    family_count: number;
    document_count: number;
    families_with_named_positions: number;
    families_topical_only: number;
    named_entities: number;
    topical_only_entities: number;
    lobbying_clients: number;
    clients_with_filings: number;
    clients_all_issue_spend: number | string;
    top_family_outcome_id: string | null;
    top_family_title: string | null;
    top_family_named_count: number | null;
  };

  return ((data ?? []) as Row[]).map((r) => ({
    sector: r.sector,
    familyCount: num(r.family_count),
    documentCount: num(r.document_count),
    familiesWithNamedPositions: num(r.families_with_named_positions),
    familiesKeywordOnly: num(r.families_topical_only),
    namedEntities: num(r.named_entities),
    keywordOnlyEntities: num(r.topical_only_entities),
    lobbyingClients: num(r.lobbying_clients),
    clientsWithFilings: num(r.clients_with_filings),
    clientsLdaSpendAllIssues: num(r.clients_all_issue_spend),
    topRegulationId: r.top_family_outcome_id ?? null,
    topRegulationTitle: r.top_family_title ?? null,
    topRegulationNamedCount: num(r.top_family_named_count),
  }));
}
