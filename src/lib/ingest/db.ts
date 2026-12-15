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

// ---------------------------------------------------------------------------
// One filed line, one row.
//
// The FEC gives every filed Schedule A line an id of its own (sub_id). The
// weekly loaders used to ask only whether the same donor record already had a
// row for the same recipient, day and amount. That misses a line stored under
// another record for the same contributor (COINBASE INC and Coinbase, Inc.),
// and when two rows matched the lookup returned an error that was read as
// "not stored", so a third copy went in. The helpers below ask the question
// by the line's own id first.
// ---------------------------------------------------------------------------

/** The FEC's id for one filed line, as text, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fecLineId(c: any): string | null {
  const v = c?.sub_id;
  if (v === null || v === undefined) return null;
  const text = String(v).trim();
  return text === "" ? null : text;
}

/** True when the FEC marks the line as a memo item, which restates money reported on another line. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isMemoLine(c: any): boolean {
  return String(c?.memo_code || "").trim().toUpperCase() === "X";
}

/** The line details a weekly loader stores with a new row, so later checks can match it by line. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lineDetailsFor(c: any): Record<string, unknown> {
  const lineId = fecLineId(c);
  if (!lineId) return {};
  return {
    fec_line_id_read: lineId,
    fec_image_number: c.image_number ? String(c.image_number) : null,
    fec_line_number: c.line_number || null,
    fec_entity_type: c.entity_type || null,
    fec_memo_code: c.memo_code || null,
    line_detail_source: "Stored by the weekly loader from the FEC API line",
  };
}

/**
 * True when a row already carries this FEC line id, under either key. Asked
 * before a donor record is looked up or made, so a line that is already
 * stored does not leave an empty second record for its contributor behind
 * (the weekly loader made a second "Ben Horowitz" that way). A failed lookup
 * answers true.
 */
export async function lineIdStored(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  lineId: string | null,
): Promise<boolean> {
  if (!lineId) return false;
  for (const key of ["fec_sub_id", "fec_line_id_read"]) {
    const { data, error } = await sb
      .from("donations")
      .select("id")
      .eq(`metadata->>${key}`, lineId)
      .limit(1);
    if (error) return true;
    if (data && data.length > 0) return true;
  }
  return false;
}

/**
 * True when the donations table already holds this filed line under any donor
 * or recipient record, or holds a row for the same donor, recipient, day and
 * amount. Several matching rows count as stored. A lookup that fails also
 * answers true, so a line is never added on the strength of a failed check.
 *
 * When the incoming line has a line id, a same-tuple row only counts if it
 * carries no line id of its own (an early row that may be this gift). A row
 * that carries a different line id is a different filed line: two identical
 * gifts on the same day are two gifts, and reading the second as stored
 * dropped it. Rows with no line id keep the plain tuple match.
 *
 * otherRecipientIds names further records the same money may already sit on.
 * The member loader passes the member's own record, where the early loaders
 * put a campaign committee's gifts, so a gift stored there is not stored a
 * second time on the committee. With transactionId, a row on any of those
 * records with the same FEC transaction id, day and amount also counts as
 * stored, whichever donor record it is under.
 */
export async function donationAlreadyStored(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  row: {
    lineId: string | null;
    donorId: string;
    recipientId: string;
    date: string | null;
    amount: number;
    otherRecipientIds?: string[];
    transactionId?: string | null;
  },
): Promise<boolean> {
  if (row.lineId) {
    for (const key of ["fec_sub_id", "fec_line_id_read"]) {
      const { data, error } = await sb
        .from("donations")
        .select("id")
        .eq(`metadata->>${key}`, row.lineId)
        .limit(1);
      if (error) return true;
      if (data && data.length > 0) return true;
    }
  }
  const recipients = [row.recipientId, ...(row.otherRecipientIds ?? [])].filter(Boolean);
  for (const recipientId of recipients) {
    let q = sb
      .from("donations")
      .select("id")
      .eq("donor_id", row.donorId)
      .eq("recipient_id", recipientId)
      .eq("amount", row.amount);
    q = row.date ? q.eq("date", row.date) : q.is("date", null);
    const { data, error } = await q.limit(1);
    if (error) return true;
    if (data && data.length > 0) {
      if (!row.lineId) return true;
      // The line id lookups above found no row with this line id, so every
      // same-tuple row that carries a line id is another filed line. Count
      // the match only if one of the rows carries none.
      let bare = sb
        .from("donations")
        .select("id")
        .eq("donor_id", row.donorId)
        .eq("recipient_id", recipientId)
        .eq("amount", row.amount);
      bare = row.date ? bare.eq("date", row.date) : bare.is("date", null);
      const { data: bareRows, error: bareErr } = await bare
        .is("metadata->>fec_sub_id", null)
        .is("metadata->>fec_line_id_read", null)
        .limit(1);
      if (bareErr) return true;
      if (bareRows && bareRows.length > 0) return true;
    }

    if (row.transactionId && row.date) {
      const { data: byTxn, error: txnErr } = await sb
        .from("donations")
        .select("id")
        .eq("recipient_id", recipientId)
        .eq("amount", row.amount)
        .eq("date", row.date)
        .eq("metadata->>fec_transaction_id", row.transactionId)
        .limit(1);
      if (txnErr) return true;
      if (byTxn && byTxn.length > 0) return true;
    }
  }
  return false;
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

// ---------------------------------------------------------------------------
// Person name normalization
//
// TypeScript twin of personDisplayName()/personNameKey() in
// scripts/ingest/_lib.js; migration 149's person_display_name() and
// person_name_key() are the SQL originals. Keep all three in step —
// scripts/ingest/person-name.test.ts pins JS/TS parity against fixtures the
// SQL functions produced on production.
//
// FEC prints one human several ways across filings ("ANDREESSEN, MARC",
// "ANDREESSEN, MARC MR.", "ANDREESSEN, MARC LOWELL MR."), and each spelling
// used to become its own entity row. Rules: drop honorifics (MR, MRS, MS, DR,
// MISS, HON, REV, SIR, ESQ); keep generational suffixes (JR, SR, II, III, IV)
// but move them to the end; "LAST, FIRST [MIDDLE]" becomes "FIRST [MIDDLE]
// LAST"; an all-caps name is title-cased, a mixed-case one keeps its casing.
// Middle names, initials and spellings are deliberately NOT collapsed: a name
// alone cannot prove "Marc Andreessen" and "Marc L Andreessen" are one person
// (migration 144).
// ---------------------------------------------------------------------------
const HONORIFIC_RE = /\b(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\b\.?/gi;
const NAME_SUFFIX_RE = /\b(JR|SR|II|III|IV)\b\.?/gi;

function personNameParts(raw: string | null | undefined): { cleaned: string; suffix: string | null } {
  let s = String(raw || "").replace(HONORIFIC_RE, " ");
  const m = /\b(JR|SR|II|III|IV)\b\.?/i.exec(s);
  const suffix = m ? m[1].toUpperCase() : null;
  s = s.replace(NAME_SUFFIX_RE, " ");
  const comma = s.indexOf(",");
  if (comma >= 0) s = `${s.slice(comma + 1)} ${s.slice(0, comma)}`;
  s = s.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  return { cleaned: s, suffix };
}

// Postgres initcap() as the production server runs it: first letter of every
// letter run upper, the rest lower, with the apostrophe NOT a separator
// ("O'BRIEN" -> "O'brien", measured 2026-09-03) and "MCDONALD" -> "Mcdonald"
// (066's convention).
// Letters are the Latin ranges (FEC data is ASCII); the tsconfig target
// predates the /u flag, so \p{L} is not available here.
function initcap(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[^a-z0-9'\u00C0-\u024F])([a-z\u00C0-\u024F])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** The name a person entity row should carry. */
export function personDisplayName(raw: string | null | undefined): string {
  const { cleaned, suffix } = personNameParts(raw);
  if (!cleaned) return String(raw || "").trim();
  const base = cleaned === cleaned.toUpperCase() ? initcap(cleaned) : cleaned;
  const suf = suffix === "JR" ? "Jr." : suffix === "SR" ? "Sr." : suffix;
  return suf ? `${base} ${suf}` : base;
}

/** Two spellings with the same key are the same name. */
export function personNameKey(raw: string | null | undefined): string {
  const { cleaned, suffix } = personNameParts(raw);
  return `${cleaned} ${suffix || ""}`
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** contributorName() in the form the entity row should carry: display form
 *  for a person, untouched for a committee, organization or the committee
 *  placeholder a nameless conduit line falls back to. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contributorDisplayName(c: any): string | null {
  const name = contributorName(c);
  if (!name) return null;
  return classifyContributor(c) === "person" ? personDisplayName(name) : name;
}

/** The FEC committee ID a caller is asserting, from either key convention. */
export function fecCommitteeIdFrom(
  ext: Record<string, unknown> | null | undefined,
): string | null {
  if (ext && ext.fec_committee_id) return String(ext.fec_committee_id);
  const key = ext?.internal_key;
  if (typeof key === "string" && key.startsWith("fec_committee:")) {
    return key.slice("fec_committee:".length);
  }
  return null;
}

/**
 * Merge incoming external_ids into an existing row's. Existing keys win,
 * except that a missing fec_committee_id is filled in; a differing
 * internal_key is kept as an alias in internal_key_aliases.
 */
export function mergeExternalIds(
  existingIds: Record<string, unknown> | null | undefined,
  incoming: Record<string, unknown>,
): Record<string, unknown> {
  const cur = { ...(existingIds ?? {}) };
  const out: Record<string, unknown> = { ...incoming, ...cur };
  if (!cur.fec_committee_id && incoming.fec_committee_id) {
    out.fec_committee_id = incoming.fec_committee_id;
  }
  if (
    typeof cur.internal_key === "string" &&
    typeof incoming.internal_key === "string" &&
    cur.internal_key !== incoming.internal_key
  ) {
    const prior = Array.isArray(cur.internal_key_aliases) ? (cur.internal_key_aliases as string[]) : [];
    out.internal_key = cur.internal_key;
    out.internal_key_aliases = Array.from(new Set([...prior, incoming.internal_key]));
  }
  return out;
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
  // An FEC committee is identified by its committee ID, not by name or by
  // which pipeline first saw it. Two key conventions coexist in the table
  // (external_ids.fec_committee_id and internal_key 'fec_committee:<id>'),
  // and matching on internal_key alone let each convention mint its own row
  // for the same committee (2026-09-23 PAC dedup). So: when the caller knows
  // the committee ID, look that up FIRST, under either convention.
  const fecCommitteeId = fecCommitteeIdFrom(ext);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let existing: any = null;
  if (fecCommitteeId) {
    const { data: byFec, error: fecErr } = await sb
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .or(`external_ids->>fec_committee_id.eq.${fecCommitteeId},external_ids->>internal_key.eq.fec_committee:${fecCommitteeId}`)
      .order("created_at", { ascending: true })
      .limit(1);
    if (fecErr) throw fecErr;
    existing = byFec && byFec.length > 0 ? byFec[0] : null;
  }
  if (!existing) {
    // Use .limit(1) instead of .maybeSingle() to avoid PGRST116 errors
    // when duplicate entities already exist in the database.
    const { data: rows, error: lookupErr } = await sb
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .filter("external_ids->>internal_key", "eq", opts.internal_key)
      .limit(1);
    if (lookupErr) throw lookupErr;
    existing = rows && rows.length > 0 ? rows[0] : null;
  }

  // A merged duplicate's key lives on in the survivor's internal_key_aliases
  // (migration 149). Without this lookup the next weekly run would mint the
  // duplicate again — which is how "ANDREESSEN, MARC LOWELL MR." came back
  // with zero donations after every earlier dedup pass.
  let viaAlias = false;
  if (!existing) {
    const { data: aliasRows, error: aliasErr } = await sb
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .contains("external_ids", { internal_key_aliases: [opts.internal_key] })
      .limit(1);
    if (aliasErr) throw aliasErr;
    if (aliasRows && aliasRows.length > 0) {
      existing = aliasRows[0];
      viaAlias = true;
    }
  }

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
    // Merge external_ids rather than replace them: a wholesale replace drops
    // every id another source attached (bioguide, fec_committee_id, the
    // aliases above). Through an alias match the survivor keeps its own
    // internal_key; the caller's key is already recorded as its alias.
    const existingExt =
      (existing as { external_ids?: Record<string, unknown> | null }).external_ids ?? {};
    // Through mergeExternalIds a verified fec_committee_id is never dropped and
    // a differing internal_key becomes an alias of the survivor's.
    const mergedExternalIds = mergeExternalIds(existingExt, viaAlias ? (opts.external_ids ?? {}) : ext);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateFields: Record<string, any> = {
      type: newType,
      external_ids: mergedExternalIds,
      metadata: { ...existingMetaObj, ...(opts.metadata ?? {}) },
    };
    // Only update name if the new name is longer/better than existing
    // (prevents vote ingestion from overwriting full names with last-name-only),
    // never on a conduit line, where the incoming name is the earmarking
    // individual rather than the committee the receipt belongs to, and never
    // through an alias match, where the incoming name is the merged variant.
    if (
      !opts.preserveName &&
      !viaAlias &&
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
    if (updateErr) {
      // (lower(name), type) is unique. When the longer incoming spelling (or a
      // type change) collides with a different row, that row owns the spelling;
      // this one keeps its own name and type and still receives the merge.
      // Without this every fec_* and fara_filings cron run died on the first
      // such collision (2026-06-01 through 2026-09-07).
      if ((updateErr as { code?: string }).code !== "23505") throw updateErr;
      delete updateFields.name;
      delete updateFields.type;
      const { error: retryErr } = await sb
        .from("entities")
        .update(updateFields)
        .eq("id", existing.id);
      if (retryErr && (retryErr as { code?: string }).code !== "23505") throw retryErr;
    }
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
  if (insErr) {
    // (lower(name), type) is unique. A name that normalizes to one another
    // row already carries IS that row — the same fallback scripts/ingest/_lib.js
    // has had; without it the weekly cron aborted on the first such donor.
    if ((insErr as { code?: string }).code === "23505") {
      // ilike reads % _ \ as pattern characters; the name is a literal.
      const literal = opts.name.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data: dup } = await sb
          .from("entities")
          .select("id")
          .eq("type", opts.type)
          .ilike("name", literal)
          .limit(1);
        if (dup && dup.length > 0) return dup[0].id as string;
        await sleep(500);
      }
    }
    throw insErr;
  }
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
    evidence_type?: string;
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
  if (opts.evidence_type) row.evidence_type = opts.evidence_type;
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
