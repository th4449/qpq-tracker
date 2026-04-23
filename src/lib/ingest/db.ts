// src/lib/ingest/db.ts
// Shared database helpers for ingestion pipelines. These mirror the functions
// in scripts/ingest/_lib.js but are written in TypeScript and use the
// server-side Supabase client so they can run inside Next.js API routes
// (including Vercel cron jobs).

import { createClient } from "@supabase/supabase-js";

// Build a service-role Supabase client for ingestion work.
// Service role bypasses RLS so the pipeline can write freely.
export function createIngestClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

export type SupabaseClient = ReturnType<typeof createIngestClient>;

// Polite delay between external API calls
export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Upsert an entity by its internal_key. Returns the entity id.
export async function upsertEntity(
  sb: SupabaseClient,
  opts: {
    name: string;
    type: string;
    description?: string | null;
    internal_key: string;
    metadata?: Record<string, unknown>;
    external_ids?: Record<string, unknown>;
    sectors?: string[];
  },
) {
  const ext = { ...opts.external_ids, internal_key: opts.internal_key };
  // Use .limit(1) instead of .maybeSingle() to avoid PGRST116 errors
  // when duplicate entities already exist in the database.
  const { data: rows, error: lookupErr } = await sb
    .from("entities")
    .select("id, name, sectors")
    .filter("external_ids->>internal_key", "eq", opts.internal_key)
    .limit(1);
  if (lookupErr) throw lookupErr;
  const existing = rows && rows.length > 0 ? rows[0] : null;

  if (existing) {
    const merged = Array.from(
      new Set([...(existing.sectors || []), ...(opts.sectors || [])]),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateFields: Record<string, any> = {
      type: opts.type,
      external_ids: ext,
      metadata: opts.metadata ?? {},
    };
    // Only update name if the new name is longer/better than existing
    // (prevents vote ingestion from overwriting full names with last-name-only)
    if (opts.name && opts.name.length > ((existing as { name?: string }).name?.length ?? 0)) {
      updateFields.name = opts.name;
    }
    // Only update description if provided
    if (opts.description) {
      updateFields.description = opts.description;
    }
    if ((opts.sectors ?? []).length > 0) updateFields.sectors = merged;
    const { error: updateErr } = await sb
      .from("entities")
      .update(updateFields)
      .eq("id", existing.id);
    if (updateErr) throw updateErr;
    return existing.id as string;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const insertFields: Record<string, any> = {
    name: opts.name,
    type: opts.type,
    description: opts.description ?? null,
    external_ids: ext,
    metadata: opts.metadata ?? {},
  };
  if ((opts.sectors ?? []).length > 0) insertFields.sectors = opts.sectors;
  const { data: inserted, error: insErr } = await sb
    .from("entities")
    .insert(insertFields)
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id as string;
}

// Find an entity id by internal_key
export async function findEntityIdByKey(
  sb: SupabaseClient,
  internal_key: string,
) {
  const { data: rows, error } = await sb
    .from("entities")
    .select("id")
    .filter("external_ids->>internal_key", "eq", internal_key)
    .limit(1);
  if (error) throw error;
  return rows && rows.length > 0 ? (rows[0].id as string) : null;
}

// Find a policy_outcome by bill_slug
export async function findOutcomeIdBySlug(
  sb: SupabaseClient,
  slug: string,
) {
  const { data: rows, error } = await sb
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>bill_slug", "eq", slug)
    .limit(1);
  if (error) throw error;
  return rows && rows.length > 0 ? (rows[0].id as string) : null;
}

// Upsert a source citation (idempotent by URL)
export async function upsertSource(
  sb: SupabaseClient,
  opts: {
    title: string;
    url: string;
    publication?: string;
    date?: string | null;
    type?: string;
  },
) {
  const { data: srcRows, error: lookupErr } = await sb
    .from("sources")
    .select("id")
    .eq("url", opts.url)
    .limit(1);
  if (lookupErr) throw lookupErr;
  if (srcRows && srcRows.length > 0) return srcRows[0].id as string;
  const { data: inserted, error: insErr } = await sb
    .from("sources")
    .insert(opts)
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id as string;
}

// Upsert a relationship (idempotent by source + target + type)
export async function upsertRelationship(
  sb: SupabaseClient,
  opts: {
    source_entity_id: string;
    target_entity_id?: string;
    target_outcome_id?: string;
    relationship_type: string;
    description?: string;
    date?: string | null;
    source_url?: string;
  },
) {
  let q = sb
    .from("relationships")
    .select("id")
    .eq("source_entity_id", opts.source_entity_id)
    .eq("relationship_type", opts.relationship_type);
  if (opts.target_entity_id) q = q.eq("target_entity_id", opts.target_entity_id);
  if (opts.target_outcome_id)
    q = q.eq("target_outcome_id", opts.target_outcome_id);
  const { data: relRows, error: lookupErr } = await q.limit(1);
  if (lookupErr) throw lookupErr;
  if (relRows && relRows.length > 0) return relRows[0].id as string;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row: Record<string, any> = {
    source_entity_id: opts.source_entity_id,
    relationship_type: opts.relationship_type,
    description: opts.description,
    date: opts.date,
    source_url: opts.source_url,
  };
  if (opts.target_entity_id) row.target_entity_id = opts.target_entity_id;
  if (opts.target_outcome_id) row.target_outcome_id = opts.target_outcome_id;
  const { data: inserted, error: insErr } = await sb
    .from("relationships")
    .insert(row)
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id as string;
}

// Upsert a policy outcome by bill_slug
export async function upsertOutcome(
  sb: SupabaseClient,
  opts: {
    title: string;
    description?: string | null;
    type: string;
    date?: string | null;
    status: string;
    official_url?: string;
    bill_slug: string;
    metadata?: Record<string, unknown>;
  },
) {
  const meta = { ...opts.metadata, bill_slug: opts.bill_slug };
  const { data: outcomeRows, error: lookupErr } = await sb
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>bill_slug", "eq", opts.bill_slug)
    .limit(1);
  if (lookupErr) throw lookupErr;
  if (outcomeRows && outcomeRows.length > 0) {
    const existingId = outcomeRows[0].id;
    const { error: updateErr } = await sb
      .from("policy_outcomes")
      .update({
        title: opts.title,
        description: opts.description,
        type: opts.type,
        date: opts.date,
        status: opts.status,
        official_url: opts.official_url,
        metadata: meta,
      })
      .eq("id", existingId);
    if (updateErr) throw updateErr;
    return existingId as string;
  }
  const { data: inserted, error: insErr } = await sb
    .from("policy_outcomes")
    .insert({
      title: opts.title,
      description: opts.description,
      type: opts.type,
      date: opts.date,
      status: opts.status,
      official_url: opts.official_url,
      metadata: meta,
    })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id as string;
}

// Upsert a vote record
export async function upsertVote(
  sb: SupabaseClient,
  opts: {
    member_entity_id: string;
    outcome_id: string;
    chamber: string;
    congress: number;
    session?: number | null;
    roll_number: number | string;
    vote_position: string;
    vote_date?: string | null;
    source_url?: string;
  },
) {
  const { data: voteRows, error: lookupErr } = await sb
    .from("votes")
    .select("id")
    .eq("member_entity_id", opts.member_entity_id)
    .eq("outcome_id", opts.outcome_id)
    .eq("roll_number", opts.roll_number)
    .limit(1);
  if (lookupErr) throw lookupErr;
  if (voteRows && voteRows.length > 0) return voteRows[0].id as string;
  const { data: inserted, error: insErr } = await sb
    .from("votes")
    .insert(opts)
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id as string;
}
