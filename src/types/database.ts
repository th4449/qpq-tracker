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
  | "industry"
  // Used by the ProPublica 990 ingest and rendered across the UI (search,
  // leaderboard, entity pages). Included here so the type surface matches the
  // runtime data instead of disagreeing with it.
  | "think_tank";

export type DonationType =
  | "individual"
  | "pac"
  | "party"
  | "independent_expenditure"
  | "electioneering_communication"
  // Direct corporate treasury giving, legal in Virginia and reported by
  // VPAP under the corporation's own name (scripts/ingest/vpap-contributions.js).
  | "corporate";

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
  | "affiliated_with"
  // Migration 369
  | "provided_secured_financing_to"
  | "lent_to"
  | "repaid_debt_through"
  | "took_regulatory_action"
  | "subject_of_regulatory_action"
  | "awarded_grant_to"
  | "met_with"
  | "partnered_with";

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
// votes, enforcement, and rulemaking. Slugs map onto entities.sectors and LDA
// lobbying issue codes so the money side of the join lands on real rows.
export interface FinancialSectorTaxonomy {
  id: string;
  slug: string;
  label: string;
  category: FinancialSectorCategory;
  description: string | null;
  naics_codes: string[];
  sic_codes: string[];
  opensecrets_codes: string[];
  entity_sector_slugs: string[];
  lda_issue_codes: string[];
  metadata: Record<string, unknown>;
  created_at: string;
}

// One vote / enforcement decision / rulemaking issued or opposed by a
// US financial regulator, optionally linked to an existing policy_outcomes row.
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
  lda_issue_codes: string[];
  outcome_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// One entity's curated stance on one policy_event, with the citation that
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

// A curated policy_position joined to its entity, for detail-view rendering.
export interface PolicyPositionWithEntity extends PolicyPositionRow {
  entity: Pick<Entity, "id" | "name" | "type" | "sectors"> | null;
}

// A stance derived from the existing relationships graph (advocated_for,
// opposed, lobbied_for, commented_on, shaped_policy) on the event's linked
// outcome. This is how the feature reuses the tracker's existing position data.
export interface DerivedPosition {
  entity_id: string;
  entity_name: string;
  entity_type: string;
  relationship_type: string;
  stance: PolicyPosition;
  description: string | null;
  source_url: string | null;
  date: string | null;
}

// The regulator/body that issued or proposed the linked rule.
export interface IssuingAgency {
  entity_id: string;
  entity_name: string;
  relationship_type: string; // issued_rule | proposed_rule
}

// The existing regulation/enforcement row a policy_event links to.
export interface LinkedOutcome {
  id: string;
  title: string;
  type: string;
  status: string | null;
  official_url: string | null;
  rule_action: string | null;
}

// One lobbying client's spend on the event's issue codes in the window.
export interface LobbyingClient {
  entity_id: string | null;
  name: string;
  amount: number;
  filing_count: number;
}

// The aggregated spending/lobbying figures from get_policy_event_spending.
// Every figure is window- and sector-scoped tracked data, never a total.
export interface PolicyEventSpending {
  sector_slugs: string[];
  issue_codes: string[];
  total_giving: number;
  support_giving: number;
  oppose_spending: number;
  donation_count: number;
  lobbying_total: number;
  lobbying_count: number;
  // Provenance stamped by refresh_policy_event_spending_cache (migration 151).
  computed_at?: string;
  donations_through?: string;
  lobbying_through?: number;
}

// A policy_event enriched with everything the detail view needs, drawn from
// the existing datasets (relationships, lobbying_filings, donations) plus any
// curated positions.
export interface PolicyEventDetail extends PolicyEvent {
  outcome: LinkedOutcome | null;
  issuing_agencies: IssuingAgency[];
  derived_positions: DerivedPosition[];
  curated_positions: PolicyPositionWithEntity[];
  top_lobbying_clients: LobbyingClient[];
  spending: PolicyEventSpending;
}

// A policy_event paired with an entity's stance on it, for the entity-profile
// reverse lookup.
export interface EntityPolicyPosition {
  event: PolicyEvent;
  stance: PolicyPosition;
  relationship_type: string;
  source_url: string | null;
  evidence_metadata?: Record<string, unknown>;
}
