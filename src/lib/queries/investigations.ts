// src/lib/queries/investigations.ts
// Investigation data engine — pulls all related data for a set of entity
// IDs to power dynamic investigation pages. Given a list of entities,
// this module finds every donation, relationship, policy outcome, and
// news article that connects them, then assembles a structured payload
// for the investigation viewer (Sankey, timeline, relationship explorer).

import { createServiceClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface InvestigationEntity {
  id: string;
  name: string;
  type: string;
  description: string | null;
  sector: string | null;
}

export interface InvestigationDonation {
  id: string;
  donor_id: string;
  recipient_id: string;
  amount: number;
  date: string | null;
  cycle: number | null;
  type: string | null;
  fec_transaction_id: string | null;
  methodology_label: string | null;
}

export interface InvestigationRelationship {
  id: string;
  source_entity_id: string;
  target_entity_id: string | null;
  target_outcome_id: string | null;
  type: string;
  description: string | null;
  date: string | null;
  source_url: string | null;
}

export interface InvestigationOutcome {
  id: string;
  title: string;
  type: string;
  status: string | null;
  description: string | null;
  date_introduced: string | null;
  date_enacted: string | null;
  bill_number: string | null;
}

export interface InvestigationNewsArticle {
  id: string;
  url: string;
  title: string;
  source_domain: string;
  published_at: string;
  tone_score: number | null;
}

export interface InvestigationDraft {
  id: string;
  title: string;
  slug: string;
  status: string;
  anomaly_ids: string[];
  entity_ids: string[];
  summary: string | null;
  methodology: string | null;
  created_at: string;
  updated_at: string;
}

// The assembled payload for an investigation page
export interface InvestigationData {
  entities: InvestigationEntity[];
  donations: InvestigationDonation[];
  relationships: InvestigationRelationship[];
  outcomes: InvestigationOutcome[];
  news: InvestigationNewsArticle[];
  // Aggregated stats
  totalDonationAmount: number;
  donationCount: number;
  relationshipCount: number;
  outcomeCount: number;
}

// ---------------------------------------------------------------------------
// Data engine — fetch all connections for a set of entities
// ---------------------------------------------------------------------------

const BATCH = 200;

/**
 * Given a set of entity UUIDs, fetch every donation, relationship,
 * outcome, and news article that connects any of them. This is the
 * core query engine for investigation pages.
 */
export async function getInvestigationData(
  entityIds: string[]
): Promise<InvestigationData> {
  if (entityIds.length === 0) {
    return {
      entities: [],
      donations: [],
      relationships: [],
      outcomes: [],
      news: [],
      totalDonationAmount: 0,
      donationCount: 0,
      relationshipCount: 0,
      outcomeCount: 0,
    };
  }

  const supabase = createServiceClient();

  // 1. Fetch entity details
  const entities: InvestigationEntity[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("entities")
      .select("id, name, type, description, sector")
      .in("id", batch);
    if (data) entities.push(...(data as InvestigationEntity[]));
  }

  // 2. Fetch donations where BOTH donor and recipient are in the entity set
  // This shows money flowing between investigated entities
  const donations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const donorBatch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("donations")
      .select(
        "id, donor_id, recipient_id, amount, date, cycle, type, fec_transaction_id, methodology_label"
      )
      .in("donor_id", donorBatch)
      .in("recipient_id", entityIds)
      .order("date", { ascending: false })
      .limit(500);
    if (data) donations.push(...(data as InvestigationDonation[]));
  }

  // Also fetch donations where the entity set members are donors to
  // ANY recipient (shows outgoing money flow)
  const outgoingDonations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("donations")
      .select(
        "id, donor_id, recipient_id, amount, date, cycle, type, fec_transaction_id, methodology_label"
      )
      .in("donor_id", batch)
      .order("amount", { ascending: false })
      .limit(200);
    if (data) outgoingDonations.push(...(data as InvestigationDonation[]));
  }

  // Also fetch donations where entity set members are recipients
  const incomingDonations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("donations")
      .select(
        "id, donor_id, recipient_id, amount, date, cycle, type, fec_transaction_id, methodology_label"
      )
      .in("recipient_id", batch)
      .order("amount", { ascending: false })
      .limit(200);
    if (data) incomingDonations.push(...(data as InvestigationDonation[]));
  }

  // Deduplicate donations by id
  const donationMap = new Map<string, InvestigationDonation>();
  for (const d of [...donations, ...outgoingDonations, ...incomingDonations]) {
    donationMap.set(d.id, d);
  }
  const allDonations = Array.from(donationMap.values());

  // 3. Fetch relationships where source OR target is in the entity set
  const relationships: InvestigationRelationship[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data: fromRels } = await supabase
      .from("relationships")
      .select(
        "id, source_entity_id, target_entity_id, target_outcome_id, type, description, date, source_url"
      )
      .in("source_entity_id", batch)
      .order("date", { ascending: false })
      .limit(500);
    if (fromRels)
      relationships.push(...(fromRels as InvestigationRelationship[]));

    const { data: toRels } = await supabase
      .from("relationships")
      .select(
        "id, source_entity_id, target_entity_id, target_outcome_id, type, description, date, source_url"
      )
      .in("target_entity_id", batch)
      .order("date", { ascending: false })
      .limit(500);
    if (toRels) relationships.push(...(toRels as InvestigationRelationship[]));
  }

  // Deduplicate relationships
  const relMap = new Map<string, InvestigationRelationship>();
  for (const r of relationships) relMap.set(r.id, r);
  const allRelationships = Array.from(relMap.values());

  // 4. Collect all outcome IDs from relationships and fetch them
  const outcomeIds = new Set<string>();
  for (const r of allRelationships) {
    if (r.target_outcome_id) outcomeIds.add(r.target_outcome_id);
  }
  const outcomes: InvestigationOutcome[] = [];
  const outcomeIdArr = Array.from(outcomeIds);
  for (let i = 0; i < outcomeIdArr.length; i += BATCH) {
    const batch = outcomeIdArr.slice(i, i + BATCH);
    const { data } = await supabase
      .from("policy_outcomes")
      .select(
        "id, title, type, status, description, date_introduced, date_enacted, bill_number"
      )
      .in("id", batch);
    if (data) outcomes.push(...(data as InvestigationOutcome[]));
  }

  // 5. Fetch news articles mentioning any of the entities
  const news: InvestigationNewsArticle[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    for (const eid of batch) {
      const { data } = await supabase
        .from("news_articles")
        .select("id, url, title, source_domain, published_at, tone_score")
        .contains("entity_ids", [eid])
        .order("published_at", { ascending: false })
        .limit(5);
      if (data) news.push(...(data as InvestigationNewsArticle[]));
    }
  }

  // Deduplicate news by id
  const newsMap = new Map<string, InvestigationNewsArticle>();
  for (const n of news) newsMap.set(n.id, n);
  const allNews = Array.from(newsMap.values()).sort(
    (a, b) =>
      new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
  );

  // 6. Compute aggregated stats. Direct contributions only: an independent
  // expenditure is spent for or against a candidate, not given, and an
  // oppose IE summed into "tracked donations" would read as a gift. The
  // reads above are capped slices (500 / 200 rows per batch), so the page
  // labels this as the sum of the rows loaded, not a total.
  let totalDonationAmount = 0;
  for (const d of allDonations) {
    if (d.type === "independent_expenditure") continue;
    totalDonationAmount += d.amount || 0;
  }

  return {
    entities,
    donations: allDonations,
    relationships: allRelationships,
    outcomes,
    news: allNews.slice(0, 20),
    totalDonationAmount,
    donationCount: allDonations.length,
    relationshipCount: allRelationships.length,
    outcomeCount: outcomes.length,
  };
}

// ---------------------------------------------------------------------------
// Investigation draft CRUD
// ---------------------------------------------------------------------------

/** Fetch all investigation drafts, ordered by most recent */
export async function getInvestigationDrafts(opts?: {
  status?: string;
  limit?: number;
}): Promise<InvestigationDraft[]> {
  const supabase = createServiceClient();
  const limit = opts?.limit || 100;

  let query = supabase
    .from("investigation_drafts")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (opts?.status) query = query.eq("status", opts.status);

  const { data } = await query;
  return (data as InvestigationDraft[]) || [];
}

/** Fetch published investigation drafts (for the public index page) */
export async function getPublishedInvestigations(): Promise<
  InvestigationDraft[]
> {
  return getInvestigationDrafts({ status: "published" });
}

/** Fetch a single investigation draft by slug */
export async function getInvestigationDraftBySlug(
  slug: string
): Promise<InvestigationDraft | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("investigation_drafts")
    .select("*")
    .eq("slug", slug)
    .single();

  if (error || !data) return null;
  return data as InvestigationDraft;
}

/** Fetch a single investigation draft by ID */
export async function getInvestigationDraftById(
  id: string
): Promise<InvestigationDraft | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("investigation_drafts")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) return null;
  return data as InvestigationDraft;
}

/** Get summary stats for the admin dashboard */
export async function getInvestigationStats(): Promise<{
  total: number;
  byStatus: Record<string, number>;
}> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("investigation_drafts")
    .select("status");

  if (!data || data.length === 0) return { total: 0, byStatus: {} };

  const byStatus: Record<string, number> = {};
  for (const row of data) {
    byStatus[row.status] = (byStatus[row.status] || 0) + 1;
  }

  return { total: data.length, byStatus };
}
