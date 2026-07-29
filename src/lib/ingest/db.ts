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

// Classify an entity type based on its name using common naming patterns.
// Campaign committees, party organizations, and PACs follow predictable
// naming conventions in FEC data. Returns a more specific type when a
// pattern matches, or the provided fallback type otherwise.
export function classifyEntityByName(
  name: string,
  fallback: string = "person",
): string {
  const upper = name.toUpperCase().trim();

  // Campaign committee patterns — these are PACs, not people
  const campaignPatterns = [
    / FOR CONGRESS$/,
    / FOR SENATE$/,
    / FOR PRESIDENT$/,
    / FOR GOVERNOR$/,
    / FOR AMERICA$/,
    / FOR FLORIDA$/,
    / FOR TEXAS$/,
    / FOR CALIFORNIA$/,
    / FOR OHIO$/,
    / FOR PENNSYLVANIA$/,
    / FOR GEORGIA$/,
    / FOR ARIZONA$/,
    / FOR MICHIGAN$/,
    / FOR WISCONSIN$/,
    / FOR NEVADA$/,
    / FOR VIRGINIA$/,
    / FOR COLORADO$/,
    / FOR CAROLINA$/,
    / FOR IOWA$/,
    / FOR TENNESSEE$/,
    / FOR INDIANA$/,
    / FOR MISSOURI$/,
    / FOR KENTUCKY$/,
    / FOR ALABAMA$/,
    / FOR MINNESOTA$/,
    / FOR MARYLAND$/,
    / FOR MONTANA$/,
    / FOR NEW YORK$/,
    / FOR NEW JERSEY$/,
    / FOR NEW MEXICO$/,
    / FOR NEW HAMPSHIRE$/,
    / FOR \w+$/,  // Generic "X FOR STATE/OFFICE" fallback
    /^FRIENDS OF /,
    /^CITIZENS FOR /,
    /^CITIZENS TO ELECT /,
    /^COMMITTEE TO (ELECT|RE-ELECT) /,
    /^PEOPLE FOR /,
    /^TEXANS FOR /,
    /^CALIFORNIANS FOR /,
    /^NEVADANS FOR /,
    /^MONTANANS FOR /,
    /^ARIZONANS FOR /,
    /^OHIOANS FOR /,
    /^GEORGIANS FOR /,
    / CAMPAIGN COMMITTEE$/,
    / EXPLORATORY COMMITTEE$/,
    / VICTORY FUND$/,
    / VICTORY COMMITTEE$/,
    / JOINT FUNDRAISING/,
    / LEADERSHIP PAC$/,
    / LEADERSHIP FUND$/,
  ];

  // Party committee patterns
  const partyPatterns = [
    /DEMOCRATIC PARTY/,
    /REPUBLICAN PARTY/,
    /DEMOCRAT(IC)?[\s-]FARMER[\s-]LABOR/,
    /^(STATE|NATIONAL) (DEMOCRATIC|REPUBLICAN)/,
    /DEMOCRATIC NATIONAL COMMITTEE/,
    /REPUBLICAN NATIONAL COMMITTEE/,
    /^D[CS]CC$/,
    /^NRCC$/,
    /^NRSC$/,
    /DEMOCRATIC SENATORIAL/,
    /REPUBLICAN SENATORIAL/,
    /DEMOCRATIC CONGRESSIONAL/,
    /NATIONAL REPUBLICAN CONGRESSIONAL/,
  ];

  // Organization patterns
  const orgPatterns = [
    / INC\.?$/,
    / LLC$/,
    / LP$/,
    / L\.?P\.?$/,
    / CORP(ORATION)?\.?$/,
    / CO\.?$/,
    / GROUP$/,
    / HOLDINGS$/,
    / ASSOCIATES$/,
    / PARTNERS$/,
    / CONSULTING$/,
    / BANK$/,
    / INSURANCE$/,
    / FOUNDATION$/,
    /^THE .+ FOUNDATION$/,
  ];

  for (const pat of campaignPatterns) {
    if (pat.test(upper)) return "pac";
  }
  for (const pat of partyPatterns) {
    if (pat.test(upper)) return "pac";
  }
  for (const pat of orgPatterns) {
    if (pat.test(upper)) return "organization";
  }

  // If the name contains "PAC" as a standalone word, it's a PAC
  if (/\bPAC\b/.test(upper) && !/ PAC(HECO|IFIC|KARD)/.test(upper)) return "pac";
  // "ACTBLUE" or "WINRED" are platforms/PACs
  if (upper.includes("ACTBLUE") || upper.includes("WINRED")) return "pac";

  return fallback;
}

// Upsert an entity by its internal_key. Returns the entity id.
// ---------------------------------------------------------------------------
// FEC contributor identity
//
// TypeScript twin of the canonical implementation in scripts/ingest/_lib.js;
// keep the two in step. These used to be copied into fec-all-candidates and
// fec-crypto-pacs on both sides — four copies, already drifted.
//
// On an earmarked contribution routed through a conduit (ActBlue, WinRed,
// Democracy Engine), FEC reports the CONDUIT's committee id in contributor_id
// but the ORIGINAL INDIVIDUAL in contributor_name, with entity_type 'PAC' and
// contributor_occupation 'CONDUIT TOTAL LISTED IN AGG. FIELD'. Keying by the
// id while naming by the name is what produced $269.7M of ActBlue pass-through
// booked to two named private individuals (migrations 127-129).
//
// entity_type is 'PAC' on those rows, not 'IND' — so gating on
// `entity_type !== 'IND'` would be a no-op. The occupation marker is the field
// that discriminates.
// ---------------------------------------------------------------------------

const CONDUIT_OCCUPATION_RE = /^\s*CONDUIT\b/i;
const COMMITTEE_ENTITY_TYPES = new Set(["PAC", "PTY", "CCM", "COM"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isConduitAggregateLine(c: any): boolean {
  return CONDUIT_OCCUPATION_RE.test(String(c?.contributor_occupation || ""));
}

/** The name FEC gives for this contributor, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rawContributorName(c: any): string | null {
  return (
    c.contributor_name ||
    [c.contributor_first_name, c.contributor_last_name].filter(Boolean).join(" ") ||
    null
  );
}

/** Per-contributor identity: name | employer | zip. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function compositeContributorKey(c: any): string {
  const parts = [
    rawContributorName(c) || "",
    c.contributor_employer || "",
    c.contributor_zip || "",
  ].map((s: string) => (s || "").toUpperCase().replace(/\s+/g, "_"));
  return `fec_contributor:${parts.join("|")}`;
}

/** True when a conduit line names nobody, so it has to sit on the committee. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function conduitFallsBackToCommittee(c: any): boolean {
  return isConduitAggregateLine(c) && !rawContributorName(c) && Boolean(c.contributor_id);
}

/** The conduit this receipt was routed through, for the DONATION row. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function conduitCommitteeId(c: any): string | null {
  return isConduitAggregateLine(c) && c.contributor_id ? c.contributor_id : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function classifyContributor(c: any): string {
  // On a conduit line entity_type describes the CONDUIT (it reads 'PAC' on all
  // 67,791 ActBlue rows), not the contributor, so it must not be used here.
  if (isConduitAggregateLine(c)) {
    const named = rawContributorName(c);
    return named ? classifyEntityByName(named, "person") : "pac";
  }
  if (c.entity_type === "IND") return "person";
  if (COMMITTEE_ENTITY_TYPES.has(c.entity_type)) return "pac";
  return "organization";
}

/**
 * Stable de-dup key. On a conduit line the FEC names the ORIGINAL INDIVIDUAL
 * and contributor_id is the conduit, and the row's amount is that individual's
 * gift — so key by them and record the conduit on the donation row. Keying by
 * the conduit is what collapsed 56,463 rows onto one entity.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contributorKey(c: any): string {
  if (isConduitAggregateLine(c)) {
    return rawContributorName(c)
      ? compositeContributorKey(c)
      : `fec_committee:${c.contributor_id}`;
  }
  if (c.contributor_id && COMMITTEE_ENTITY_TYPES.has(c.entity_type)) {
    return `fec_committee:${c.contributor_id}`;
  }
  return compositeContributorKey(c);
}

/** Only an unattributable conduit line falls back to a committee placeholder. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contributorName(c: any): string | null {
  const named = rawContributorName(c);
  if (named) return named;
  if (conduitFallsBackToCommittee(c)) return `FEC committee ${c.contributor_id}`;
  return null;
}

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
    /** Keep the existing row's name. Set on conduit aggregate lines, where the
     *  incoming name is the earmarking individual rather than the committee. */
    preserveName?: boolean;
  },
) {
  const ext = { ...opts.external_ids, internal_key: opts.internal_key };
  // Use .limit(1) instead of .maybeSingle() to avoid PGRST116 errors
  // when duplicate entities already exist in the database.
  const { data: rows, error: lookupErr } = await sb
    .from("entities")
    .select("id, name, type, sectors, metadata")
    .filter("external_ids->>internal_key", "eq", opts.internal_key)
    .limit(1);
  if (lookupErr) throw lookupErr;
  const existing = rows && rows.length > 0 ? rows[0] : null;

  // A quarantined row was deliberately relabelled by a human because its
  // contents are known-wrong — see migrations 127-129, which pulled ~$300M of
  // conduit money off entities named after private individuals. Never let an
  // ingest overwrite that. The update below replaces `metadata` wholesale, so
  // without this guard the next run would destroy the quarantine flag, destroy
  // the preserved originals, restore the individual's employer to the public
  // `description`, and silently return the row to the donor leaderboard,
  // because the read-path guard in 127 keys on exactly that flag.
  //
  // Returning the existing id rather than skipping keeps donation rows
  // attaching where they already attach, so nothing else in the pipeline
  // changes shape. The rows are unquarantined by fixing contributorKey() and
  // re-ingesting, not by letting the broken path win.
  const existingMeta = (existing as { metadata?: Record<string, unknown> | null } | null)
    ?.metadata;
  if (existingMeta && existingMeta.quarantined === "true") {
    return existing!.id as string;
  }

  if (existing) {
    const merged = Array.from(
      new Set([...(existing.sectors || []), ...(opts.sectors || [])]),
    );
    // Don't downgrade a specific entity type back to "person" — if the
    // entity already has a non-person type, keep it unless the caller is
    // providing a more specific type.
    const existingType = (existing as { type?: string }).type;
    const newType =
      opts.type === "person" && existingType && existingType !== "person"
        ? existingType
        : opts.type;
    // Merge metadata rather than replace it. A wholesale replace is what let a
    // routine ingest destroy the quarantine flag and every preserved original;
    // it also silently drops any field an earlier pipeline set.
    const existingMetaObj =
      (existing as { metadata?: Record<string, unknown> | null }).metadata ?? {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateFields: Record<string, any> = {
      type: newType,
      external_ids: ext,
      metadata: { ...existingMetaObj, ...(opts.metadata ?? {}) },
    };
    // Only update name if the new name is longer/better than existing
    // (prevents vote ingestion from overwriting full names with last-name-only),
    // and never on a conduit line, where the incoming name is the earmarking
    // individual rather than the committee the receipt belongs to.
    if (
      !opts.preserveName &&
      opts.name &&
      opts.name.length > ((existing as { name?: string }).name?.length ?? 0)
    ) {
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
