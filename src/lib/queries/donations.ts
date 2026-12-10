// src/lib/queries/donations.ts
// Database query functions for the donations table.
// All functions use the server-side Supabase client and return typed results.

import { createClient } from "@/lib/supabase/server";
import type { Donation, DonationWithEntities } from "@/types/database";

// Fetch all donations, ordered by date (most recent first).
export async function getAllDonations(): Promise<Donation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch donations: ${error.message}`);
  return data as Donation[];
}

// Fetch a single donation by its UUID.
export async function getDonationById(id: string): Promise<Donation | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch donation: ${error.message}`);
  }
  return data as Donation;
}

// Fetch all donations where the given entity is the donor.
// Joins the recipient entity name for display.
export async function getDonationsByDonor(
  entityId: string,
  cycle?: number
): Promise<DonationWithEntities[]> {
  const supabase = await createClient();
  let query = supabase
    .from("donations")
    .select(`
      *,
      donor:entities!donor_id(id, name, type),
      recipient:entities!recipient_id(id, name, type)
    `)
    .eq("donor_id", entityId)
    .order("date", { ascending: false });

  if (cycle) query = query.eq("cycle", cycle);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch donations by donor: ${error.message}`);
  return data as DonationWithEntities[];
}

// Fetch all donations where the given entity is the recipient.
// Joins the donor entity name for display.
export async function getDonationsByRecipient(
  entityId: string,
  cycle?: number
): Promise<DonationWithEntities[]> {
  const supabase = await createClient();
  let query = supabase
    .from("donations")
    .select(`
      *,
      donor:entities!donor_id(id, name, type),
      recipient:entities!recipient_id(id, name, type)
    `)
    .eq("recipient_id", entityId)
    .order("date", { ascending: false });

  if (cycle) query = query.eq("cycle", cycle);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch donations by recipient: ${error.message}`);
  return data as DonationWithEntities[];
}

// Fetch donations with optional filters for the public API.
export async function getDonationsPaginated(options?: {
  page?: number;
  limit?: number;
  donor_id?: string;
  recipient_id?: string;
  min_amount?: number;
  max_amount?: number;
  start_date?: string;
  end_date?: string;
  cycle?: number;
}): Promise<{ donations: Donation[]; total: number }> {
  const supabase = await createClient();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 25;
  const offset = (page - 1) * limit;

  let queryBuilder = supabase
    .from("donations")
    .select("*", { count: "exact" })
    .order("date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (options?.donor_id) queryBuilder = queryBuilder.eq("donor_id", options.donor_id);
  if (options?.recipient_id) queryBuilder = queryBuilder.eq("recipient_id", options.recipient_id);
  if (options?.min_amount) queryBuilder = queryBuilder.gte("amount", options.min_amount);
  if (options?.max_amount) queryBuilder = queryBuilder.lte("amount", options.max_amount);
  if (options?.start_date) queryBuilder = queryBuilder.gte("date", options.start_date);
  if (options?.end_date) queryBuilder = queryBuilder.lte("date", options.end_date);
  if (options?.cycle) queryBuilder = queryBuilder.eq("cycle", options.cycle);

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to fetch donations: ${error.message}`);
  return {
    donations: data as Donation[],
    total: count ?? 0,
  };
}

// ── Entity giving / receipts split ───────────────────────────────────────
// Audit 2026-10-22, entity-profile items 10, 11, 12, 22. The profile stats
// cache written before migration 296 sums every donation type into one
// total_given, so a super PAC's "giving" included independent expenditures
// for AND against candidates. Until the cache is recomputed the profile
// either reads the split from a 296-shaped cache row (splitFromStats) or,
// when the entity has few enough rows, recomputes it live from donations
// (getEntityDonationSplitLive). Both paths apply the standard exclusions and
// never add direct contributions, IE support and IE oppose together.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

export type DonationBucket = "direct" | "ie_support" | "ie_oppose" | "ie_unknown" | "ec";

export type EntityDonationSplit = {
  given_direct: number;
  given_direct_count: number;
  given_ie_support: number;
  given_ie_oppose: number;
  given_ie_unknown: number;
  given_ec: number;
  received_direct: number;
  received_direct_count: number;
  received_ie_support: number;
  received_ie_oppose: number;
  received_ie_unknown: number;
  // Electioneering ads naming this entity. Never money received.
  received_ec: number;
  // Any non-IE inflow row exists for the entity in ANY cycle. False means the
  // committee's Schedule A receipts were never ingested (5,076 of 8,556 PACs
  // with tracked giving on 2026-10-23), so "$0 received" is not a finding.
  inflows_ingested: boolean;
  source: "cache" | "live";
};

// Above this many donation rows (both sides) the live recompute is skipped
// and the page renders the honest legacy label instead.
export const LIVE_SPLIT_MAX_ROWS = 20_000;

type Meta = Record<string, unknown> | null | undefined;

function flagged(meta: Meta, key: string): boolean {
  const v = meta?.[key];
  return v === true || v === "true";
}

// scripts/ingest/_lib.js writes superseded_filing as the newer filing's date,
// which is '' when that filing has no date: 40 rows ($39.65M) carry '' and
// are NOT superseded; the 9 superseded rows ($5.13M) carry a date. A bare
// null check drops the 40.
export function isSupersededFiling(meta: Meta): boolean {
  const v = meta?.superseded_filing;
  if (v == null) return false;
  return typeof v === "string" ? v.trim() !== "" : true;
}

// Standard exclusions (COMMON-FIX-RULES "Database"). The name-match flags are
// side-specific: unverified_name_match (migration 144) marks a GIVER matched
// by bare name, unverified_recipient_match (150) a RECIPIENT; each leaves
// only the side whose identity it questions.
export function isExcludedDonationRow(meta: Meta, side: "given" | "received"): boolean {
  if (flagged(meta, "is_conduit_memo") || flagged(meta, "self_transfer") || flagged(meta, "quarantined")) return true;
  if (side === "given" && flagged(meta, "unverified_name_match")) return true;
  if (side === "received" && flagged(meta, "unverified_recipient_match")) return true;
  return isSupersededFiling(meta);
}

export function classifyDonation(type: string | null | undefined, meta: Meta): DonationBucket {
  if (type === "electioneering_communication") return "ec";
  if (type !== "independent_expenditure") return "direct";
  const so = meta?.support_oppose;
  if (so === "S") return "ie_support";
  if (so === "O") return "ie_oppose";
  return "ie_unknown";
}

// A cache row written by migration 296's function carries stats_version and
// the split keys; anything else is the pre-296 shape and returns null.
export function splitFromStats(stats: Record<string, unknown>): EntityDonationSplit | null {
  if (stats.stats_version == null || stats.given_direct == null) return null;
  const n = (k: string) => Number(stats[k] ?? 0) || 0;
  return {
    given_direct: n("given_direct"),
    given_direct_count: n("given_direct_count"),
    given_ie_support: n("given_ie_support"),
    given_ie_oppose: n("given_ie_oppose"),
    given_ie_unknown: n("given_ie_unknown"),
    given_ec: n("given_ec"),
    received_direct: n("received_direct"),
    received_direct_count: n("received_direct_count"),
    received_ie_support: n("received_ie_support"),
    received_ie_oppose: n("received_ie_oppose"),
    received_ie_unknown: n("received_ie_unknown"),
    received_ec: n("received_ec"),
    inflows_ingested: stats.inflows_ingested === true,
    source: "cache",
  };
}

export type SplitRow = { amount: number | string | null; type: string | null; metadata: Meta };

// Pure aggregation over raw rows. inflowsIngested === null means "derive it
// from the received rows" (correct when the rows are not cycle-filtered).
export function splitFromRows(
  given: SplitRow[],
  received: SplitRow[],
  inflowsIngested: boolean | null,
): EntityDonationSplit {
  const s: EntityDonationSplit = {
    given_direct: 0, given_direct_count: 0, given_ie_support: 0, given_ie_oppose: 0, given_ie_unknown: 0, given_ec: 0,
    received_direct: 0, received_direct_count: 0, received_ie_support: 0, received_ie_oppose: 0, received_ie_unknown: 0, received_ec: 0,
    inflows_ingested: false,
    source: "live",
  };
  for (const r of given) {
    if (isExcludedDonationRow(r.metadata, "given")) continue;
    const amt = Number(r.amount) || 0;
    switch (classifyDonation(r.type, r.metadata)) {
      case "direct": s.given_direct += amt; s.given_direct_count += 1; break;
      case "ie_support": s.given_ie_support += amt; break;
      case "ie_oppose": s.given_ie_oppose += amt; break;
      case "ie_unknown": s.given_ie_unknown += amt; break;
      case "ec": s.given_ec += amt; break;
    }
  }
  for (const r of received) {
    if (isExcludedDonationRow(r.metadata, "received")) continue;
    const amt = Number(r.amount) || 0;
    switch (classifyDonation(r.type, r.metadata)) {
      case "ie_support": s.received_ie_support += amt; break;
      case "ie_oppose": s.received_ie_oppose += amt; break;
      case "ie_unknown": s.received_ie_unknown += amt; break;
      // An electioneering ad names the candidate; it is not money received.
      // Until migration 338 it fell through to received_direct, and Kamala
      // Harris's tile read "Tracked donations to candidate $2,087,491" for
      // two ads.
      case "ec": s.received_ec += amt; break;
      default: s.received_direct += amt; s.received_direct_count += 1; break;
    }
  }
  s.inflows_ingested = inflowsIngested ?? s.received_direct_count > 0;
  return s;
}

// Live split for one entity. Returns null when the entity has more than
// maxRows donation rows (both sides), so the caller can fall back to the
// honest legacy label rather than a partial read. Pages by keyset on id
// (fetchAll) because PostgREST caps any single read at 1,000 rows.
export async function getEntityDonationSplitLive(
  supabase: SupabaseClient,
  entityId: string,
  cycle: number | null,
  maxRows: number = LIVE_SPLIT_MAX_ROWS,
): Promise<EntityDonationSplit | null> {
  const [g, r] = await Promise.all([
    supabase.from("donations").select("id", { count: "exact", head: true }).eq("donor_id", entityId),
    supabase.from("donations").select("id", { count: "exact", head: true }).eq("recipient_id", entityId),
  ]);
  if (g.error || r.error || g.count == null || r.count == null) return null;
  if (g.count + r.count > maxRows) return null;

  const rows = (col: "donor_id" | "recipient_id") => {
    let q = supabase.from("donations").select("id, amount, type, metadata").eq(col, entityId);
    if (cycle) q = q.eq("cycle", cycle);
    return q;
  };
  const [given, received] = await Promise.all([
    fetchAll<SplitRow & { id: string }>(rows("donor_id"), { idColumn: "id" }),
    fetchAll<SplitRow & { id: string }>(rows("recipient_id"), { idColumn: "id" }),
  ]);

  // Cycle-scoped view: "no receipts in this cycle" is not "never ingested",
  // so probe every cycle for a non-IE inflow row.
  let inflows: boolean | null = null;
  if (cycle) {
    const { data: probe } = await supabase
      .from("donations")
      .select("id, type, metadata")
      .eq("recipient_id", entityId)
      .or("type.is.null,type.neq.independent_expenditure")
      .limit(50);
    inflows = (probe ?? []).some((row) => !isExcludedDonationRow(row.metadata as Meta, "received"));
  }
  return splitFromRows(given.data, received.data, inflows);
}

// ── A member's campaign committee money (migration 359) ─────────────────────
// The tracker holds a member of Congress twice: the person, and the principal
// campaign committee. Gifts sit on one or the other depending on which loader
// read them, so a member's page adds the committee's figures to its own.
// get_member_committee_money returns the committees, what each received (the
// figure its own page shows) and the 50 largest gifts to them.
export type MemberCommittee = {
  id: string;
  name: string;
  fec_committee_id: string | null;
  received_direct: number;
  received_direct_count: number;
};
export type MemberCommitteeRow = {
  id: string;
  amount: number;
  date: string | null;
  cycle: number | null;
  type: string | null;
  donor_id: string;
  recipient_id: string;
  // Only the name-match flag is carried, so the list can say when the donor
  // named on a row is an unverified name match (migration 144).
  metadata: { unverified_name_match: "true" } | null;
};
export type MemberCommitteeMoney = {
  committees: MemberCommittee[];
  received_direct: number;
  received_direct_count: number;
  rows: MemberCommitteeRow[];
};

// null when the entity has no principal campaign committee on record, or the
// payload is not the shape the function returns.
export function parseMemberCommitteeMoney(raw: unknown): MemberCommitteeMoney | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.committees) || o.committees.length === 0) return null;
  const num = (v: unknown) => Number(v ?? 0) || 0;
  const committees: MemberCommittee[] = [];
  for (const c of o.committees as Record<string, unknown>[]) {
    if (!c || typeof c.id !== "string") continue;
    committees.push({
      id: c.id,
      name: typeof c.name === "string" && c.name ? c.name : c.id,
      fec_committee_id: typeof c.fec_committee_id === "string" && c.fec_committee_id ? c.fec_committee_id : null,
      received_direct: num(c.received_direct),
      received_direct_count: num(c.received_direct_count),
    });
  }
  if (committees.length === 0) return null;
  const rows: MemberCommitteeRow[] = [];
  for (const r of (Array.isArray(o.rows) ? o.rows : []) as Record<string, unknown>[]) {
    if (!r || typeof r.id !== "string" || typeof r.donor_id !== "string" || typeof r.recipient_id !== "string") continue;
    rows.push({
      id: r.id,
      amount: num(r.amount),
      date: typeof r.date === "string" ? r.date : null,
      cycle: r.cycle == null ? null : Number(r.cycle) || null,
      type: typeof r.type === "string" ? r.type : null,
      donor_id: r.donor_id,
      recipient_id: r.recipient_id,
      metadata: r.name_unverified === true ? { unverified_name_match: "true" } : null,
    });
  }
  return {
    committees,
    // Summed here from the committees, so the total and its parts cannot differ.
    received_direct: committees.reduce((s, c) => s + c.received_direct, 0),
    received_direct_count: committees.reduce((s, c) => s + c.received_direct_count, 0),
    rows,
  };
}

// The member's own largest records and the committees' largest gifts as one
// list: no row twice, largest first, cut to the page's limit.
export function combineReceivedRows<A extends { id: string; amount: number | string | null }, B extends { id: string; amount: number | string | null }>(
  own: A[],
  committee: B[],
  limit = 50,
): (A | B)[] {
  const seen = new Set<string>();
  const all: (A | B)[] = [];
  for (const r of [...own, ...committee]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    all.push(r);
  }
  return all
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (Number(b.r.amount) || 0) - (Number(a.r.amount) || 0) || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.r);
}

// The donor on a row was matched to a tracked person by name alone and the
// match has not been verified (migration 144). The money reached the
// recipient; who gave it is not established.
export function isUnverifiedDonorName(meta: Meta): boolean {
  return String(meta?.unverified_name_match ?? "") === "true";
}
