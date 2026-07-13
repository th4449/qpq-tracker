// src/types/database.ts
// TypeScript interfaces and union types matching the Supabase database schema.
// These types are the single source of truth for data shapes across the app.
// If the database schema changes, update these types first, then fix any
// TypeScript errors that surface throughout the codebase.

// =============================================================================
// Union types for enum-like check constraints
// These match the CHECK constraints defined in 001_initial_schema.sql
// =============================================================================

export type EntityType =
  | "person"
  | "organization"
  | "pac"
  | "government_body"
  | "legislative_body"
  | "industry";

export type DonationType =
  | "individual"
  | "pac"
  | "party"
  | "independent_expenditure";

export type OutcomeType =
  | "legislation"
  | "regulation"
  | "enforcement"
  | "executive_order"
  | "appointment"
  | "court_ruling";

export type OutcomeStatus =
  | "introduced"
  | "passed"
  | "failed"
  | "enacted"
  | "dismissed"
  | "pending"
  | "vetoed";

export type RelationshipType =
  | "donated_to"
  | "lobbied_for"
  | "voted_on"
  | "employed_by"
  | "appointed"
  | "advocated_for"
  | "opposed"
  | "enabled"
  | "benefited"
  | "gave_money_to"
  | "part_of_coalition_with"
  | "instrument_of"
  | "opposed_candidate_due_to_position_on"
  | "supported_candidate_due_to_position_on"
  | "priority_bill_for"
  | "worked_for"
  | "invested_in"
  | "advocated_against"
  | "commented_on"
  | "contracted_with"
  | "defrauded"
  | "founded"
  | "funded_by"
  | "funded_research_at"
  | "gave_money_to"
  | "held_office"
  | "investigated_by"
  | "is_target_of"
  | "issued_rule"
  | "member_of"
  | "oversees"
  | "owned_by"
  | "owns_stock_in"
  | "parent_of"
  | "part_of_coalition_with"
  | "priority_bill_for"
  | "proposed_rule"
  | "published_research_for"
  | "rebranded_as"
  | "shaped_policy"
  | "subsidiary_of"
  | "supported_candidate_due_to_position_on"
  | "opposed_candidate_due_to_position_on"
  | "affiliated_with";

export type SourceType =
  | "article"
  | "filing"
  | "court_document"
  | "press_release"
  | "government_record";


// =============================================================================
// Table interfaces
// =============================================================================

// The central table storing every tracked person, organization, PAC,
// government body, and legislative body
export interface Entity {
  id: string;
  name: string;
  type: EntityType;
  description: string | null;
  external_ids: Record<string, string>;
  metadata: Record<string, unknown>;
  image_url: string | null;
  sectors: string[];
  created_at: string;
  updated_at: string;
}

// A financial transaction from a donor entity to a recipient entity
export interface Donation {
  id: string;
  donor_id: string;
  recipient_id: string;
  amount: number;
  date: string;
  fec_filing_id: string | null;
  cycle: number | null;
  type: DonationType | null;
  source_url: string | null;
  metadata: Record<string, unknown>;
}

// A legislative vote, regulatory action, executive order, enforcement
// decision, appointment, or court ruling
export interface PolicyOutcome {
  id: string;
  title: string;
  description: string | null;
  type: OutcomeType | null;
  date: string | null;
  status: OutcomeStatus | null;
  official_url: string | null;
  sectors: string[];
  metadata: Record<string, unknown>;
}

// A connection between two entities, or between an entity and a policy
// outcome. Exactly one of target_entity_id or target_outcome_id is set.
export interface Relationship {
  id: string;
  source_entity_id: string;
  target_entity_id: string | null;
  target_outcome_id: string | null;
  relationship_type: RelationshipType;
  description: string | null;
  date: string | null;
  source_url: string | null;
  metadata: Record<string, unknown>;
}

// An article, filing, or document cited as evidence in the database
export interface Source {
  id: string;
  title: string;
  url: string;
  publication: string | null;
  date: string | null;
  type: SourceType | null;
  extracted_entities: Record<string, unknown>;
}

// Join table connecting data points to their source citations
export interface EntitySourceLink {
  id: string;
  entity_id: string | null;
  donation_id: string | null;
  outcome_id: string | null;
  relationship_id: string | null;
  vote_id: string | null;
  financial_transaction_id: string | null;
  lobbying_filing_id: string | null;
  source_id: string;
}

// An individual roll call vote by a member of Congress
export interface Vote {
  id: string;
  member_entity_id: string;
  outcome_id: string;
  chamber: "house" | "senate";
  congress: number;
  session: number | null;
  roll_number: number;
  vote_position: "yea" | "nay" | "not_voting" | "present";
  vote_date: string | null;
  source_url: string | null;
  metadata: Record<string, unknown>;
}

// A congressional stock trade or financial disclosure item
export type FinancialTransactionType =
  | "purchase"
  | "sale"
  | "exchange"
  | "holding"
  | "income"
  | "liability";

export interface FinancialTransaction {
  id: string;
  member_entity_id: string;
  ticker: string | null;
  asset_name: string;
  transaction_type: FinancialTransactionType;
  amount_range_low: number | null;
  amount_range_high: number | null;
  transaction_date: string | null;
  disclosure_date: string | null;
  chamber: "house" | "senate" | null;
  source_url: string | null;
  metadata: Record<string, unknown>;
}

// A lobbying disclosure filing
export interface LobbyingFiling {
  id: string;
  registrant_entity_id: string | null;
  client_entity_id: string | null;
  filing_type: string | null;
  filing_year: number | null;
  filing_period: string | null;
  amount: number | null;
  issue_area_codes: string[];
  specific_issues: string | null;
  bills_referenced: string[];
  lobbyists: Record<string, unknown>[];
  source_url: string | null;
  filing_uuid: string | null;
  metadata: Record<string, unknown>;
}


// =============================================================================
// Extended interfaces for queries that join across tables
// These are used when fetching an entity with all its connections
// =============================================================================

// A donation with the donor and recipient entity names resolved
export interface DonationWithEntities extends Donation {
  donor: Pick<Entity, "id" | "name" | "type">;
  recipient: Pick<Entity, "id" | "name" | "type">;
}

// A relationship with the source entity and target entity/outcome resolved
export interface RelationshipWithEntities extends Relationship {
  source_entity: Pick<Entity, "id" | "name" | "type">;
  target_entity: Pick<Entity, "id" | "name" | "type"> | null;
  target_outcome: Pick<PolicyOutcome, "id" | "title" | "type"> | null;
}

// An entity profile page needs all of these in one fetch
export interface EntityProfile extends Entity {
  donations_given: DonationWithEntities[];
  donations_received: DonationWithEntities[];
  relationships_outgoing: RelationshipWithEntities[];
  relationships_incoming: RelationshipWithEntities[];
  connected_outcomes: PolicyOutcome[];
  sources: Source[];
}


// =============================================================================
// Graph data types for the D3.js network visualization
// =============================================================================

export interface GraphNode {
  id: string;
  name: string;
  type: EntityType;
  connection_count: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  relationship_type: RelationshipType;
  amount: number | null;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}


// =============================================================================
// API response types for the public REST API
// =============================================================================

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}


// =============================================================================
// Finance -> policy mapping (migration 104_finance_policy_mapping.sql)
// Connects financial-sector political spending to specific capital-requirements
// votes, enforcement decisions, and rulemakings.
// =============================================================================

// A single vote, enforcement decision, or rulemaking.
export type PolicyEventType = "vote" | "enforcement" | "rulemaking";

// The US financial regulator (or Congress) responsible for the event.
export type PolicyRegulator =
  | "fed"
  | "occ"
  | "fdic"
  | "sec"
  | "cftc"
  | "cfpb"
  | "doj"
  | "treasury"
  | "fincen"
  | "fsoc"
  | "congress"
  | "other";

// An entity's stance on a policy event.
export type PolicyPosition = "support" | "oppose" | "neutral" | "unknown";

// The kind of document that establishes an entity's stance.
export type PolicyEvidenceType =
  | "public_statement"
  | "lobbying_disclosure"
  | "trade_association_filing"
  | "regulatory_comment"
  | "testimony"
  | "press_release";

// The broad grouping a taxonomy slug belongs to.
export type FinancialSectorCategory =
  | "banking"
  | "markets"
  | "asset_management"
  | "insurance"
  | "nonbank_credit"
  | "digital_assets";

// Controlled vocabulary of firm categories relevant to capital-requirements
// votes, enforcement, and rulemaking.
export interface FinancialSectorTaxonomy {
  id: string;
  slug: string;
  label: string;
  category: FinancialSectorCategory;
  description: string | null;
  naics_codes: string[];
  sic_codes: string[];
  opensecrets_codes: string[];
  metadata: Record<string, unknown>;
  created_at: string;
}

// One vote / enforcement decision / rulemaking issued or opposed by a
// US financial regulator.
export interface PolicyEvent {
  id: string;
  slug: string;
  event_type: PolicyEventType;
  regulator: PolicyRegulator;
  title: string;
  event_date: string | null;
  comment_period_start: string | null;
  comment_period_end: string | null;
  docket_or_bill_id: string | null;
  official_url: string | null;
  plain_language_summary: string | null;
  taxonomy_slugs: string[];
  outcome_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// One entity's stance on one policy_event, with the citation that
// establishes it (evidence_url is required per credibility invariant #3).
export interface PolicyPositionRow {
  id: string;
  policy_event_id: string;
  entity_id: string;
  position: PolicyPosition;
  evidence_type: PolicyEvidenceType;
  evidence_url: string;
  evidence_date: string | null;
  taxonomy_slug: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

// A policy_position joined to its entity, for detail-view rendering.
export interface PolicyPositionWithEntity extends PolicyPositionRow {
  entity: Pick<Entity, "id" | "name" | "type" | "sectors"> | null;
}

// A policy_event enriched with its positions and an aggregated spending
// figure for the surrounding window (populated in Stage 2).
export interface PolicyEventDetail extends PolicyEvent {
  positions: PolicyPositionWithEntity[];
  aggregated_spending: number;
}
