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
  sectors: string[] | null;
}

export interface InvestigationDonation {
  id: string;
  donor_id: string;
  recipient_id: string;
  amount: number;
  date: string | null;
  cycle: number | null;
  type: string | null;
  fec_filing_id: string | null;
  source_url: string | null;
}

export interface InvestigationRelationship {
  id: string;
  source_entity_id: string;
  target_entity_id: string | null;
  target_outcome_id: string | null;
  // relationships.relationship_type, aliased to `type` in the select.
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
  date: string | null;
  // metadata->>bill_number. Set on a few dozen rows; null on the rest.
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

// Column lists match the live schema. A select naming a column that does not
// exist fails the whole read, and the old code treated that failure as "no
// rows", so every investigation came back empty. Each read now throws instead.
const ENTITY_COLS = "id, name, type, description, sectors";
const DONATION_COLS =
  "id, donor_id, recipient_id, amount, date, cycle, type, fec_filing_id, source_url";
const RELATIONSHIP_COLS =
  "id, source_entity_id, target_entity_id, target_outcome_id, type:relationship_type, description, date, source_url";
const OUTCOME_COLS =
  "id, title, type, status, description, date, bill_number:metadata->>bill_number";

function check(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`investigation read failed (${what}): ${error.message}`);
}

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
    const { data, error } = await supabase
      .from("entities")
      .select(ENTITY_COLS)
      .in("id", batch);
    check(error, "entities");
    entities.push(...((data ?? []) as InvestigationEntity[]));
  }

  // 2. Fetch donations where BOTH donor and recipient are in the entity set
  // This shows money flowing between investigated entities
  const donations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const donorBatch = entityIds.slice(i, i + BATCH);
    const { data, error } = await supabase
      .from("donations")
      .select(DONATION_COLS)
      .in("donor_id", donorBatch)
      .in("recipient_id", entityIds)
      .order("date", { ascending: false })
      .limit(500);
    check(error, "donations between entities");
    donations.push(...((data ?? []) as InvestigationDonation[]));
  }

  // Also fetch donations where the entity set members are donors to
  // ANY recipient (shows outgoing money flow)
  const outgoingDonations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data, error } = await supabase
      .from("donations")
      .select(DONATION_COLS)
      .in("donor_id", batch)
      .order("amount", { ascending: false })
      .limit(200);
    check(error, "outgoing donations");
    outgoingDonations.push(...((data ?? []) as InvestigationDonation[]));
  }

  // Also fetch donations where entity set members are recipients
  const incomingDonations: InvestigationDonation[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data, error } = await supabase
      .from("donations")
      .select(DONATION_COLS)
      .in("recipient_id", batch)
      .order("amount", { ascending: false })
      .limit(200);
    check(error, "incoming donations");
    incomingDonations.push(...((data ?? []) as InvestigationDonation[]));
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
    const { data: fromRels, error: fromErr } = await supabase
      .from("relationships")
      .select(RELATIONSHIP_COLS)
      .in("source_entity_id", batch)
      .order("date", { ascending: false })
      .limit(500);
    check(fromErr, "relationships from entities");
    relationships.push(
      ...((fromRels ?? []) as unknown as InvestigationRelationship[])
    );

    const { data: toRels, error: toErr } = await supabase
      .from("relationships")
      .select(RELATIONSHIP_COLS)
      .in("target_entity_id", batch)
      .order("date", { ascending: false })
      .limit(500);
    check(toErr, "relationships to entities");
    relationships.push(
      ...((toRels ?? []) as unknown as InvestigationRelationship[])
    );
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
    const { data, error } = await supabase
      .from("policy_outcomes")
      .select(OUTCOME_COLS)
      .in("id", batch);
    check(error, "policy outcomes");
    outcomes.push(...((data ?? []) as unknown as InvestigationOutcome[]));
  }

  // 5. Fetch news articles mentioning any of the entities
  const news: InvestigationNewsArticle[] = [];
  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    for (const eid of batch) {
      const { data, error } = await supabase
        .from("news_articles")
        .select("id, url, title, source_domain, published_at, tone_score")
        .contains("entity_ids", [eid])
        .order("published_at", { ascending: false })
        .limit(5);
      check(error, "news articles");
      news.push(...((data ?? []) as InvestigationNewsArticle[]));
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

  const { data, error } = await query;
  check(error, "investigation drafts");
  return (data ?? []) as InvestigationDraft[];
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
    .maybeSingle();

  check(error, `investigation draft ${slug}`);
  return (data as InvestigationDraft | null) ?? null;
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
    .maybeSingle();

  check(error, `investigation draft ${id}`);
  return (data as InvestigationDraft | null) ?? null;
}

/** Get summary stats for the admin dashboard */
export async function getInvestigationStats(): Promise<{
  total: number;
  byStatus: Record<string, number>;
}> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("investigation_drafts")
    .select("status");
  check(error, "investigation draft stats");

  if (!data || data.length === 0) return { total: 0, byStatus: {} };

  const byStatus: Record<string, number> = {};
  for (const row of data) {
    byStatus[row.status] = (byStatus[row.status] || 0) + 1;
  }

  return { total: data.length, byStatus };
}
