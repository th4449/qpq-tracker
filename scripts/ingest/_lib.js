// scripts/ingest/_lib.js
// Shared helpers for ingestion scripts. Loads .env.local, builds a Supabase
// admin client, and exposes a couple of utility functions for upserting
// entities and inserting source citations.

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

function loadEnvFile() {
  const envPath = path.resolve(__dirname, "..", "..", ".env.local");
  // A missing file is not fatal here: the pure helpers below are unit
  // tested without one. requireEnv() reports the missing keys when a
  // script actually needs the database.
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

function requireEnv(name) {
  const v = process.env[name];
  if (!v || v.startsWith("your-") || v.startsWith("paste-")) {
    console.error(`ERROR, ${name} is not set in .env.local`);
    process.exit(1);
  }
  return v;
}

// The admin client is built on first use so that requiring this module
// for its pure helpers does not demand database credentials.
let adminClient = null;
function getSupabase() {
  if (!adminClient) {
    adminClient = createClient(
      requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
  }
  return adminClient;
}
const supabase = new Proxy({}, {
  get(_target, prop) {
    const client = getSupabase();
    const value = client[prop];
    return typeof value === "function" ? value.bind(client) : value;
  },
});

// Polite delay between API calls so we never burst past rate limits.
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// FEC contributor identity
//
// Canonical implementation. src/lib/ingest/db.ts carries the TypeScript twin
// for the Next-side pipelines; keep the two in step. These used to be copied
// into fec-all-candidates and fec-crypto-pacs on both sides — four copies,
// already drifted (the crypto-pacs pair built names with
// `first + " " + last`, producing "undefined undefined" when both were absent).
//
// WHY THIS IS DELICATE. On an earmarked contribution routed through a conduit
// (ActBlue, WinRed, Democracy Engine), FEC reports:
//
//     contributor_id         the CONDUIT's committee id
//     contributor_name       the ORIGINAL INDIVIDUAL who earmarked the gift
//     entity_type            'PAC'  (the conduit's type, not the individual's)
//     contributor_occupation 'CONDUIT TOTAL LISTED IN AGG. FIELD'
//
// The id and the name describe different parties. Keying by the id while
// naming by the name produced an entity keyed as ActBlue and called
// "ZAFFIRINI, CARLOS" that accumulated $143M of other people's money, and a
// second called "ABDUL-WAHAB, ANDREW" with $126.6M over 56,463 rows. See
// migrations 127-129.
//
// Note that entity_type is 'PAC' on those rows, NOT 'IND' — measured across
// 67,791 of them. An earlier plan to gate on `entity_type !== 'IND'` would
// have been a no-op. The occupation marker is the field that actually
// discriminates: 119,012 rows across 103 donor entities carry it.
// ---------------------------------------------------------------------------

/** FEC filers put this in contributor_occupation on a conduit's aggregate line. */
const CONDUIT_OCCUPATION_RE = /^\s*CONDUIT\b/i;

/**
 * contributor_id is the contributor's OWN id only when the contributor is a
 * registered committee. For IND and ORG it is absent, or refers to a conduit.
 */
const COMMITTEE_ENTITY_TYPES = new Set(["PAC", "PTY", "CCM", "COM"]);

function isConduitAggregateLine(c) {
  return CONDUIT_OCCUPATION_RE.test(String(c.contributor_occupation || ""));
}

/** The name FEC gives for this contributor, or null. */
function rawContributorName(c) {
  return (
    c.contributor_name ||
    [c.contributor_first_name, c.contributor_last_name].filter(Boolean).join(" ") ||
    null
  );
}

/** Per-contributor identity: name | employer | zip. */
function compositeContributorKey(c) {
  const parts = [
    rawContributorName(c) || "",
    c.contributor_employer || "",
    c.contributor_zip || "",
  ].map((s) => (s || "").toUpperCase().replace(/\s+/g, "_"));
  return `fec_contributor:${parts.join("|")}`;
}

/**
 * True when a conduit line carries no usable contributor name, so there is
 * nobody to attribute it to and it has to sit on the committee instead.
 */
function conduitFallsBackToCommittee(c) {
  return isConduitAggregateLine(c) && !rawContributorName(c) && Boolean(c.contributor_id);
}

/** The conduit this receipt was routed through, for the DONATION row. */
function conduitCommitteeId(c) {
  return isConduitAggregateLine(c) && c.contributor_id ? c.contributor_id : null;
}

function classifyContributor(c) {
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
 * Stable de-dup key.
 *
 * On a conduit line the FEC names the ORIGINAL INDIVIDUAL and contributor_id is
 * the conduit, and the row's amount is that individual's gift — the conduit's
 * own total lives in the aggregate field, which is what the occupation marker
 * is announcing. So the contribution belongs to the individual: key by them and
 * record the conduit on the donation row. Keying by the conduit instead is what
 * collapsed 56,463 rows onto one entity.
 */
function contributorKey(c) {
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

/**
 * The name to store. Normally the FEC's own; only an unattributable conduit
 * line falls back to a committee placeholder, and the caller should pass
 * preserveName in that case so an existing committee row is not renamed to it.
 */
function contributorName(c) {
  const named = rawContributorName(c);
  if (named) return named;
  if (conduitFallsBackToCommittee(c)) return `FEC committee ${c.contributor_id}`;
  return null;
}

// Classify an entity type based on its name using common naming patterns.
// Campaign committees, party organizations, and PACs follow predictable
// naming conventions in FEC data.
// "KAINE, TIMOTHY MICHAEL" -> "Timothy Michael Kaine"; "CARL, JERRY LEE, JR" ->
// "Jerry Lee Carl Jr.". The FEC files names surname-first in upper case;
// migrations 066 and 149 normalised stored rows to "First Last", and new rows
// should be born that way so the same contributor is not minted twice.
// Honorifics (MR, MRS, DR, SEN, REP ...) are dropped; suffixes kept.
function fecDisplayName(fecName) {
  if (!fecName) return null;
  const parts = String(fecName).split(",").map((s) => s.trim()).filter(Boolean);
  const cap = (w) => w.toLowerCase()
    .replace(/(^|[\s\-'’.])([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase());
  const titles = /^(MR|MRS|MS|DR|SEN|REP|HON|MISS|MX|SENATOR|REPRESENTATIVE)\.?$/i;
  const suffixes = /^(JR|SR|II|III|IV|V)\.?$/i;
  if (parts.length === 1) return cap(parts[0]);
  const last = parts[0];
  const rest = parts.slice(1).join(" ").split(/\s+/).filter((w) => w && !titles.test(w));
  const suffix = rest.filter((w) => suffixes.test(w))
    .map((w) => (/^(II|III|IV|V)\.?$/i.test(w) ? w.replace(/\.$/, "").toUpperCase() : cap(w.replace(/\.$/, "")) + "."));
  const given = rest.filter((w) => !suffixes.test(w));
  return [...given.map(cap), cap(last), ...suffix].join(" ").trim();
}

function classifyEntityByName(name, fallback = "person") {
  const upper = (name || "").toUpperCase().trim();
  const campaignPats = [
    / FOR CONGRESS$/, / FOR SENATE$/, / FOR PRESIDENT$/, / FOR GOVERNOR$/,
    / FOR AMERICA$/, / FOR \w+$/, /^FRIENDS OF /, /^CITIZENS FOR /,
    /^CITIZENS TO ELECT /, /^COMMITTEE TO (ELECT|RE-ELECT) /, /^PEOPLE FOR /,
    /^TEXANS FOR /, /^CALIFORNIANS FOR /, /^NEVADANS FOR /,
    / CAMPAIGN COMMITTEE$/, / EXPLORATORY COMMITTEE$/,
    / VICTORY FUND$/, / VICTORY COMMITTEE$/, / JOINT FUNDRAISING/,
    / LEADERSHIP PAC$/, / LEADERSHIP FUND$/,
  ];
  const partyPats = [
    /DEMOCRATIC PARTY/, /REPUBLICAN PARTY/, /DEMOCRAT(IC)?[\s-]FARMER[\s-]LABOR/,
    /DEMOCRATIC NATIONAL COMMITTEE/, /REPUBLICAN NATIONAL COMMITTEE/,
    /DEMOCRATIC SENATORIAL/, /REPUBLICAN SENATORIAL/,
    /DEMOCRATIC CONGRESSIONAL/, /NATIONAL REPUBLICAN CONGRESSIONAL/,
  ];
  const orgPats = [
    / INC\.?$/, / LLC$/, / LP$/, / CORP(ORATION)?\.?$/, / CO\.?$/,
    / GROUP$/, / HOLDINGS$/, / ASSOCIATES$/, / PARTNERS$/,
    / CONSULTING$/, / BANK$/, / INSURANCE$/, / FOUNDATION$/,
  ];
  for (const p of campaignPats) { if (p.test(upper)) return "pac"; }
  for (const p of partyPats) { if (p.test(upper)) return "pac"; }
  for (const p of orgPats) { if (p.test(upper)) return "organization"; }
  if (/\bPAC\b/.test(upper) && !/ PAC(HECO|IFIC|KARD)/.test(upper)) return "pac";
  if (upper.includes("ACTBLUE") || upper.includes("WINRED")) return "pac";
  return fallback;
}

// Upsert an entity by its internal_key. Returns the entity id.
// internal_key is stored in external_ids as the canonical de-dup key.
async function upsertEntity({ name, type, description, internal_key, metadata = {}, external_ids = {}, sectors = [], preserveName = false }) {
  const ext = { ...external_ids, internal_key };
  // An FEC committee is identified by its committee ID, not by name or by
  // which pipeline first saw it. Two key conventions coexist in the table
  // (external_ids.fec_committee_id and internal_key 'fec_committee:<id>'),
  // and matching on internal_key alone let each convention mint its own row
  // for the same committee (2026-09-23 PAC dedup). So: when the caller knows
  // the committee ID, look that up FIRST, under either convention.
  const fecCommitteeId = fecCommitteeIdFrom(ext);
  let existing = null;
  if (fecCommitteeId) {
    const { data: byFec, error: fecErr } = await supabase
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .or(`external_ids->>fec_committee_id.eq.${fecCommitteeId},external_ids->>internal_key.eq.fec_committee:${fecCommitteeId}`)
      .order("created_at", { ascending: true })
      .limit(1);
    if (fecErr) throw fecErr;
    existing = byFec && byFec.length > 0 ? byFec[0] : null;
  }
  if (!existing) {
    // Use .limit(1) instead of .maybeSingle() to handle pre-existing duplicates
    // gracefully. If duplicates exist, we update the first match and return its id
    // rather than throwing "multiple rows returned".
    const { data: rows, error: lookupErr } = await supabase
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .filter("external_ids->>internal_key", "eq", internal_key)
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
    const { data: aliasRows, error: aliasErr } = await supabase
      .from("entities")
      .select("id, name, type, sectors, metadata, external_ids")
      .contains("external_ids", { internal_key_aliases: [internal_key] })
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
  // ingest overwrite that.
  //
  // This path is the more destructive of the two: unlike src/lib/ingest/db.ts
  // it rewrites `name` unconditionally, with no length guard, so a re-run of
  // fec-pac-inflows.js would put a private individual's name back on a
  // committee's money — which is how MITZNER, IRA came to show $8.4M received
  // in the first place. It also replaces `metadata` wholesale, destroying the
  // quarantine flag, the preserved originals, and the read-path guard that
  // keeps the row off the public leaderboard.
  //
  // Returning the existing id keeps donation rows attaching where they already
  // attach. Rows are unquarantined by fixing contributorKey() and re-ingesting,
  // not by letting the broken path win.
  if (existing && existing.metadata && existing.metadata.quarantined === "true") {
    return existing.id;
  }

  if (existing) {
    // Don't downgrade a specific entity type back to "person"
    const resolvedType = (type === "person" && existing.type && existing.type !== "person")
      ? existing.type : type;
    // Merge sectors (add new ones without removing existing)
    const merged = Array.from(new Set([...(existing.sectors || []), ...sectors]));
    // Merge metadata rather than replace it. A wholesale replace is what let a
    // routine ingest destroy the quarantine flag and every preserved original;
    // it also silently drops any field an earlier pipeline set.
    const mergedMetadata = { ...(existing.metadata || {}), ...metadata };
    // preserveName: on a conduit aggregate line the incoming name is the
    // individual who earmarked the gift, not the committee the receipt belongs
    // to, so an existing well-named committee row must keep its own name.
    // Merge external_ids rather than replace them: a caller that only knows
    // the internal_key must not wipe a verified fec_committee_id, and a row
    // adopted via its FEC ID or via an alias keeps its own internal_key (ours
    // becomes an alias).
    const mergedExternalIds = mergeExternalIds(existing.external_ids, viaAlias ? external_ids : ext);
    const updateFields = { type: resolvedType, description, external_ids: mergedExternalIds, metadata: mergedMetadata };
    // ...and never through an alias match, where the incoming name is the
    // merged variant of a survivor that was chosen on purpose.
    if (!preserveName && !viaAlias && name) updateFields.name = name;
    if (sectors.length > 0) updateFields.sectors = merged;
    const { error: updateErr } = await supabase
      .from("entities")
      .update(updateFields)
      .eq("id", existing.id);
    if (updateErr) {
      // If the update fails because the name conflicts with another
      // entity's (lower(name), type) pair, just return the existing id
      // without updating the name. This happens when two ingestion
      // sources know the same entity under different internal_keys.
      if (updateErr.code === "23505") {
        console.warn(`  upsertEntity update conflict: "${name}" (type=${type}) — keeping existing id`);
        return existing.id;
      }
      throw updateErr;
    }
    return existing.id;
  }
  const insertFields = { name, type, description, external_ids: ext, metadata };
  if (sectors.length > 0) insertFields.sectors = sectors;
  let inserted, insErr;
  try {
    const result = await supabase
      .from("entities")
      .insert(insertFields)
      .select("id")
      .single();
    inserted = result.data;
    insErr = result.error;
  } catch (thrown) {
    // Supabase .single() can throw on insert failure instead of
    // returning { error }. Treat the thrown object as the error.
    insErr = thrown;
  }
  if (insErr) {
    const code = insErr.code || insErr?.details?.code || "";
    const msg = insErr.message || insErr.details || "";
    if (code === "23505" || /duplicate|unique/i.test(String(msg))) {
      // First attempt — immediate lookup.
      const { data: dup } = await supabase
        .from("entities")
        .select("id")
        .ilike("name", name)
        .eq("type", type)
        .limit(1);
      if (dup && dup.length > 0) return dup[0].id;
      // Second attempt — wait 500ms for read-replica lag.
      await sleep(500);
      const { data: dup2 } = await supabase
        .from("entities")
        .select("id")
        .eq("type", type)
        .ilike("name", name)
        .limit(1);
      if (dup2 && dup2.length > 0) return dup2[0].id;
      // Last resort — return null instead of crashing.
      console.warn(`  upsertEntity 23505 fallback: could not resolve "${name}" (type=${type}) — skipping`);
      return null;
    }
    throw insErr;
  }
  return inserted.id;
}

// The FEC committee ID a caller is asserting, from either key convention.
function fecCommitteeIdFrom(ext) {
  if (ext && ext.fec_committee_id) return String(ext.fec_committee_id);
  const key = ext && ext.internal_key;
  if (typeof key === "string" && key.startsWith("fec_committee:")) return key.slice("fec_committee:".length);
  return null;
}

// Merge incoming external_ids into an existing row's. Existing keys win
// except that a missing fec_committee_id is filled in; a differing
// internal_key is kept as an alias in internal_key_aliases.
function mergeExternalIds(existingIds, incoming) {
  const cur = { ...(existingIds || {}) };
  const out = { ...incoming, ...cur };
  if (!cur.fec_committee_id && incoming.fec_committee_id) out.fec_committee_id = incoming.fec_committee_id;
  if (cur.internal_key && incoming.internal_key && cur.internal_key !== incoming.internal_key) {
    const aliases = new Set([...(cur.internal_key_aliases || []), incoming.internal_key]);
    out.internal_key = cur.internal_key;
    out.internal_key_aliases = Array.from(aliases);
  }
  return out;
}

// Look up an existing entity by internal_key. Returns id or null.
async function findEntityIdByKey(internal_key) {
  const { data, error } = await supabase
    .from("entities")
    .select("id")
    .filter("external_ids->>internal_key", "eq", internal_key)
    .limit(1);
  if (error) throw error;
  return data && data.length > 0 ? data[0].id : null;
}

// Look up an existing policy_outcome by metadata bill_slug.
async function findOutcomeIdBySlug(slug) {
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>bill_slug", "eq", slug)
    .limit(1);
  if (error) throw error;
  return data && data.length > 0 ? data[0].id : null;
}

// Insert a source row, idempotent by URL (sources.url is UNIQUE).
async function upsertSource({ title, url, publication, date, type }) {
  const { data: srcRows, error: lookupErr } = await supabase
    .from("sources").select("id").eq("url", url).limit(1);
  if (lookupErr) throw lookupErr;
  if (srcRows && srcRows.length > 0) return srcRows[0].id;
  const { data: inserted, error: insErr } = await supabase
    .from("sources")
    .insert({ title, url, publication, date, type })
    .select("id").single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Insert a relationship if it does not already exist.
// evidence_type tracks how we know about this connection:
//   public_comment, lobbying_disclosure, committee_oversight,
//   vote_record, donation_record, government_record, sector_inference, news_report
async function upsertRelationship({
  source_entity_id, target_entity_id, target_outcome_id,
  relationship_type, description, date, source_url, evidence_type,
}) {
  // Composite key, source + (target_entity OR target_outcome) + relationship_type
  let q = supabase.from("relationships")
    .select("id")
    .eq("source_entity_id", source_entity_id)
    .eq("relationship_type", relationship_type);
  if (target_entity_id) q = q.eq("target_entity_id", target_entity_id);
  if (target_outcome_id) q = q.eq("target_outcome_id", target_outcome_id);
  const { data: rows, error: lookupErr } = await q.limit(1);
  if (lookupErr) throw lookupErr;
  if (rows && rows.length > 0) return rows[0].id;
  const row = {
    source_entity_id, relationship_type, description, date, source_url,
    ...(target_entity_id ? { target_entity_id } : {}),
    ...(target_outcome_id ? { target_outcome_id } : {}),
    ...(evidence_type ? { evidence_type } : {}),
  };
  const { data: inserted, error: insErr } = await supabase
    .from("relationships").insert(row).select("id").single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Upsert a policy outcome by metadata bill_slug. Returns the outcome id.
async function upsertOutcome({ title, description, type, date, status, official_url, bill_slug, metadata = {} }) {
  const meta = { ...metadata, bill_slug };
  const { data: outcomeRows, error: lookupErr } = await supabase
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>bill_slug", "eq", bill_slug)
    .limit(1);
  if (lookupErr) throw lookupErr;
  if (outcomeRows && outcomeRows.length > 0) {
    const { error: updateErr } = await supabase
      .from("policy_outcomes")
      .update({ title, description, type, date, status, official_url, metadata: meta })
      .eq("id", outcomeRows[0].id);
    if (updateErr) throw updateErr;
    return outcomeRows[0].id;
  }
  const { data: inserted, error: insErr } = await supabase
    .from("policy_outcomes")
    .insert({ title, description, type, date, status, official_url, metadata: meta })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Insert a vote record if it does not already exist. Returns the vote id.
async function upsertVote({ member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url }) {
  const { data: voteRows, error: lookupErr } = await supabase
    .from("votes")
    .select("id")
    .eq("member_entity_id", member_entity_id)
    .eq("outcome_id", outcome_id)
    .eq("roll_number", roll_number)
    .limit(1);
  if (lookupErr) throw lookupErr;
  if (voteRows && voteRows.length > 0) return voteRows[0].id;
  const { data: inserted, error: insErr } = await supabase
    .from("votes")
    .insert({ member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Insert a financial transaction record. Returns the transaction id.
async function upsertTransaction({ member_entity_id, ticker, asset_name, transaction_type, amount_range_low, amount_range_high, transaction_date, disclosure_date, chamber, source_url, metadata = {} }) {
  // Dedup on member + asset + date + type
  let q = supabase.from("financial_transactions").select("id")
    .eq("member_entity_id", member_entity_id)
    .eq("asset_name", asset_name)
    .eq("transaction_type", transaction_type);
  if (transaction_date) q = q.eq("transaction_date", transaction_date);
  const { data: rows, error: lookupErr } = await q.limit(1);
  if (lookupErr) throw lookupErr;
  if (rows && rows.length > 0) return rows[0].id;
  const { data: inserted, error: insErr } = await supabase
    .from("financial_transactions")
    .insert({ member_entity_id, ticker, asset_name, transaction_type, amount_range_low, amount_range_high, transaction_date, disclosure_date, chamber, source_url, metadata })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Insert a lobbying filing record. Returns the filing id.
async function upsertLobbyingFiling({ registrant_entity_id, client_entity_id, filing_type, filing_year, filing_period, amount, issue_area_codes, specific_issues, bills_referenced, lobbyists, source_url, filing_uuid, metadata = {} }) {
  if (filing_uuid) {
    const { data: lobbyRows, error: lookupErr } = await supabase
      .from("lobbying_filings").select("id, lobbyists").eq("filing_uuid", filing_uuid).limit(1);
    if (lookupErr) throw lookupErr;
    if (lobbyRows && lobbyRows.length > 0) {
      // Rows written before 2026-09 carry an empty lobbyist list (the script
      // read a `name` field the LDA API never returned); backfill in place.
      const existing = lobbyRows[0];
      const hadNone = !Array.isArray(existing.lobbyists) || existing.lobbyists.length === 0;
      if (hadNone && Array.isArray(lobbyists) && lobbyists.length > 0) {
        await supabase.from("lobbying_filings").update({ lobbyists }).eq("id", existing.id);
      }
      return existing.id;
    }
  }
  const { data: inserted, error: insErr } = await supabase
    .from("lobbying_filings")
    .insert({ registrant_entity_id, client_entity_id, filing_type, filing_year, filing_period, amount, issue_area_codes: issue_area_codes || [], specific_issues, bills_referenced: bills_referenced || [], lobbyists: lobbyists || [], source_url, filing_uuid, metadata })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
}

// Read every row of a large table, by keyset, refusing to return a short read.
//
// Two failure modes this exists to prevent, both found in live scripts on
// 2026-07-27:
//
//   1. Offset pagination. `.range(offset, …)` makes Postgres walk every
//      preceding row, so page cost grows with depth and a deep scan
//      eventually exceeds the statement timeout. entities is 532k rows and
//      relationships 308k, so these scans get deep.
//   2. Returning what was read so far when a page fails. A partial read looks
//      exactly like a small table, and the caller goes on to compute totals,
//      write rows, or report an audit from it. pac-chain-attribution.js
//      attributed $556,608 from 53,000 of 1,088,028 donations this way.
//
// `buildQuery` receives the supabase client and returns a query with its
// table, columns and filters applied — this helper adds the ordering, the
// keyset predicate and the limit. The selected columns must include `id`.
//
//   const orgs = await fetchAllByKeyset(
//     (sb) => sb.from("entities").select("id, name").eq("type", "organization"),
//     { label: "organizations" },
//   );
//
// Pass `onPage` to stream instead of accumulating, for tables too large to
// hold in memory, and `client` for scripts that build their own Supabase
// client rather than importing this one.
async function fetchAllByKeyset(buildQuery, opts = {}) {
  const { pageSize = 1000, label = "rows", onPage = null, client = supabase } = opts;
  const all = [];
  let afterId = "00000000-0000-0000-0000-000000000000";
  let read = 0;

  for (;;) {
    let page = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4 && !page; attempt++) {
      const { data, error } = await buildQuery(client)
        .gt("id", afterId)
        .order("id", { ascending: true })
        .limit(pageSize);
      if (error) {
        lastErr = error;
        await sleep(2000 * (attempt + 1));
      } else {
        page = data || [];
      }
    }

    if (!page) {
      console.error(`  FATAL: ${label} could not be read past id ${afterId} after ${read} rows: ${lastErr && lastErr.message}`);
      console.error(`  Refusing to continue from a partial read.`);
      process.exit(1);
    }

    // Stop only on an empty page: PostgREST caps a response at its max-rows
    // setting, so a short page means "that is all the server hands over at
    // once", not "that is all the data".
    if (page.length === 0) break;
    read += page.length;
    afterId = page[page.length - 1].id;
    if (onPage) await onPage(page);
    else all.push(...page);
  }

  return all;
}


// Insert a donation, collapsing amended filings instead of duplicating them.
//
// The FEC publishes an amended filing as a fresh set of records: new sub_ids,
// new transaction ids, new image numbers. A plain insert therefore records the
// same contribution twice, and the sub_id unique index (migration 117) cannot
// see it. The same happens when a committee reports an expenditure on a
// 24/48-hour notice and again in its periodic report, and when we ingest one
// payment from both sides (recipient Schedule A and payer Schedule B/E).
// Migration 117 deleted 10,503 such rows carrying $1.1B; this keeps them out.
//
// The filing is identified by the YYYYMMDD prefix of fec_image_number — a
// single report spans many consecutive image pages, so the image number alone
// does not identify a filing, but its date does.
//
// Rules, mirroring migration 117 so ingest and cleanup agree:
//   * same fec_sub_id already present  -> skip, we have this exact record
//   * same (donor, recipient, date, amount, type) from a DIFFERENT filing
//       - incoming filing is newer -> update that row in place
//       - incoming filing is older -> skip, we already have the newer report
//   * same tuple, same filing -> insert. FEC itemisation legitimately repeats
//     an amount inside one report (primary + general, or many small earmarks
//     through one conduit), unless it is the conduit-transfer-total pattern:
//     five or more copies of a large, non-round amount, which is one transfer
//     written onto every earmark line.
//
// Returns 'inserted' | 'updated' | 'duplicate' | 'superseded' | 'error'.
function filingDateOf(metadata) {
  const img = metadata && metadata.fec_image_number;
  return img ? String(img).slice(0, 8) : "";
}

// Move one donation row to donations_superseded (migration 203; primary key
// from 249) and delete it from donations. Returns false and changes nothing
// if any step fails.
async function supersedeDonation(id, reason) {
  const { data, error } = await supabase.from("donations").select("*").eq("id", id).maybeSingle();
  if (error || !data) return false;
  const { error: archErr } = await supabase.from("donations_superseded").upsert(
    { ...data, superseded_at: new Date().toISOString(), superseded_reason: reason },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (archErr) { console.warn(`  supersede archive error: ${archErr.message.slice(0, 160)}`); return false; }
  const { error: delErr } = await supabase.from("donations").delete().eq("id", id);
  if (delErr) { console.warn(`  supersede delete error: ${delErr.message.slice(0, 160)}`); return false; }
  return true;
}

// Rows a proofing pass retired stay retired when a state loader runs again.
//
// The state loaders skip a row when its key is already in donations. A row a
// later pass removed (migration 236's Louisiana non-contribution lines, 245's
// later-report copies in PA, NC and LA, 267's duplicates, a TX amendment the
// loader itself superseded) is no longer in donations, so a reload would add
// it back. Those rows are kept in donations_superseded or
// qpq_proof_removed_donations. For the state sources, an incoming row is
// skipped when one of its key fields (*_row_key, *_transaction_id) or its
// donor, recipient, amount and date matches a retired row from the same
// source. Checked 2026-12-07: 202 retired rows across la_ethics, pa_dos,
// nc_sbe, ca_calaccess and in_ied would otherwise have come back.
const STATE_SOURCES = new Set([
  "nc_sbe", "in_ied", "mi_mitn", "pa_dos", "mn_cfb", "wi_cfis", "la_ethics", "tx_tec", "az_sos",
  "ga_gtcfc", "tn_tref", "il_isbe", "wv_cfrs", "ca_calaccess", "or_orestar", "oh_sos", "vpap",
]);
const RETIRED_TABLES = ["donations_superseded", "qpq_proof_removed_donations"];
const retiredBySource = new Map(); // source -> Promise<{ keys: Set, sigs: Set }>
const retiredSkipped = new Map(); // source -> count, printed on exit
const isKeyField = (k) => /_(row_key|transaction_id)$/.test(k);
const retiredSig = (r) => `${r.donor_id}|${r.recipient_id}|${Number(r.amount)}|${r.date || ""}`;

function retiredRowsFor(source) {
  if (!retiredBySource.has(source)) {
    retiredBySource.set(source, (async () => {
      const keys = new Set();
      const sigs = new Set();
      for (const table of RETIRED_TABLES) {
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from(table).select("id, donor_id, recipient_id, amount, date, metadata")
            .filter("metadata->>source", "eq", source).order("id").range(from, from + 999);
          if (error) throw new Error(`reading ${table} for ${source}: ${error.message}`);
          for (const r of data || []) {
            sigs.add(retiredSig(r));
            for (const [k, v] of Object.entries(r.metadata || {})) if (isKeyField(k) && v != null && v !== "") keys.add(`${k}=${v}`);
          }
          if (!data || data.length < 1000) break;
        }
      }
      if (sigs.size) console.log(`  ${sigs.size} retired ${source} rows on file; a reload will not add them back`);
      return { keys, sigs };
    })());
  }
  return retiredBySource.get(source);
}

async function isRetiredStateRow(row) {
  const source = row.metadata && row.metadata.source;
  if (!source || !STATE_SOURCES.has(source)) return false;
  const { keys, sigs } = await retiredRowsFor(source);
  if (!sigs.size) return false;
  const keyHit = Object.entries(row.metadata).some(([k, v]) => isKeyField(k) && v != null && keys.has(`${k}=${v}`));
  if (!keyHit && !sigs.has(retiredSig(row))) return false;
  if (!retiredSkipped.size) {
    process.on("exit", () => {
      for (const [s, n] of retiredSkipped) console.log(`${n} ${s} rows matched a retired row and were not added back (counted as duplicate)`);
    });
  }
  retiredSkipped.set(source, (retiredSkipped.get(source) || 0) + 1);
  return true;
}

async function insertDonationDeduped(row) {
  // A retired state row is reported as a duplicate so each loader's counts
  // stay as they are.
  if (await isRetiredStateRow(row)) return "duplicate";

  const incomingFiling = filingDateOf(row.metadata);
  const subId = row.metadata && row.metadata.fec_sub_id;

  let q = supabase
    .from("donations")
    .select("id, type, source_url, cycle, metadata")
    .eq("donor_id", row.donor_id)
    .eq("recipient_id", row.recipient_id)
    .eq("amount", row.amount);
  q = row.date == null ? q.is("date", null) : q.eq("date", row.date);

  const { data: existing, error: lookupErr } = await q.limit(200);
  if (lookupErr) {
    console.warn(`  donation lookup error: ${lookupErr.message.slice(0, 160)}`);
    return "error";
  }

  let twins = (existing || []).filter(
    (r) => (r.type || "") === (row.type || ""),
  );

  if (subId && twins.some((r) => r.metadata && r.metadata.fec_sub_id === subId)) {
    return "duplicate";
  }

  // One payment, two filers. A PAC-to-PAC transfer is on the payer's Schedule
  // B (fec-pac-outflows) and the recipient's Schedule A (fec-pac-inflows); when
  // both committees file on the same day the filing-date rule below cannot
  // tell them apart and the transfer was counted twice (Leading the Future's
  // $5M to American Mission and to Think Big, 2026-10-14). Same tuple from the
  // other side of the ledger is the same money.
  // The two sides rarely agree on the date: the payer books the check when it
  // is cut, the recipient when it is deposited, four to fifteen days later in
  // the rows checked on 2026-10-14 (8,178 such pairs, $32.1M, before this).
  // So the other side is looked for within a two-week window.
  //
  // Which side wins (2026-10-16). A recipient-side copy arriving after the
  // payer's line is dropped. A payer-side line arriving after a recipient-side
  // copy used to be dropped too, which left the PAC's own filed line missing
  // whenever a copy had been loaded first (International Dairy Foods: two
  // $5,000 Klobuchar lines refused against one recipient copy). The payer's
  // Schedule B is the itemized record of what the PAC gave, so its line now
  // replaces one copy, nearest date first: the copy is moved to
  // donations_superseded (reversible) and the line is inserted.
  const ledgerSide = (m) => (m && m.source === "fec_pac_outflows") ? "payer" : (m && m.source === "fec_pac_inflows") ? "recipient" : null;
  const incomingSide = ledgerSide(row.metadata);
  if (incomingSide) {
    let other = twins.filter((r) => { const s = ledgerSide(r.metadata); return s && s !== incomingSide; })
      .map((r) => ({ id: r.id, gap: 0 }));
    if (!other.length && row.date && (row.type || "") !== "independent_expenditure") {
      const d = new Date(row.date + "T00:00:00Z");
      const shift = (days) => new Date(d.getTime() + days * 86400000).toISOString().slice(0, 10);
      const { data: near } = await supabase
        .from("donations")
        .select("id, date, type, metadata")
        .eq("donor_id", row.donor_id)
        .eq("recipient_id", row.recipient_id)
        .eq("amount", row.amount)
        .gte("date", shift(-14))
        .lte("date", shift(14))
        .limit(50);
      other = (near || [])
        .filter((r) => (r.type || "") === (row.type || "") && (() => { const s = ledgerSide(r.metadata); return s && s !== incomingSide; })())
        .map((r) => ({ id: r.id, gap: Math.abs(Date.parse(r.date + "T00:00:00Z") - d.getTime()) }));
    }
    if (other.length) {
      if (incomingSide === "recipient") return "duplicate";
      const pick = other.sort((a, b) => a.gap - b.gap)[0];
      const moved = await supersedeDonation(pick.id, `cross-filer rule: recipient-side copy replaced by the payer's own Schedule B line${subId ? ` (fec_sub_id ${subId})` : ""}`);
      if (!moved) return "duplicate";
      twins = twins.filter((r) => r.id !== pick.id);
    }
  }

  // Same contribution, reported in a different filing.
  const otherFiling = twins.filter((r) => filingDateOf(r.metadata) !== incomingFiling);
  if (otherFiling.length > 0) {
    const newest = otherFiling
      .slice()
      .sort((a, b) => filingDateOf(a.metadata).localeCompare(filingDateOf(b.metadata)))
      .pop();
    if (filingDateOf(newest.metadata) > incomingFiling) return "superseded";

    // The incoming filing is the newer report of this contribution, so the
    // existing row is updated in place and STAYS COUNTABLE. The filing it
    // replaced is kept under amended_from_filing.
    //
    // Until 2026-11-23 this wrote superseded_filing on the surviving row.
    // Every site total reads that key as "an amendment replaced this row",
    // so the one remaining copy of the contribution was dropped: 43 rows,
    // $39.77M, among them $27.1M of Protect Progress independent
    // expenditures. When the replaced filing had no image number the value
    // was '' and the SQL test `superseded_filing is null` still dropped the
    // row. Migration 336 renamed the key on the affected rows.
    const mergedMetadata = { ...(newest.metadata || {}), ...row.metadata };
    delete mergedMetadata.superseded_filing;
    const replacedFiling = filingDateOf(newest.metadata);
    if (replacedFiling) mergedMetadata.amended_from_filing = replacedFiling;

    const { error: updErr } = await supabase
      .from("donations")
      .update({
        source_url: row.source_url,
        cycle: row.cycle !== undefined ? row.cycle : newest.cycle,
        metadata: mergedMetadata,
      })
      .eq("id", newest.id);
    if (updErr) {
      console.warn(`  donation amend-update error: ${updErr.message.slice(0, 160)}`);
      return "error";
    }
    return "updated";
  }

  // Same filing: a conduit transfer total repeated once per earmark line?
  const amount = Number(row.amount);
  const nonRound = Math.round(amount * 100) % 100 !== 0;
  if (twins.length >= 4 && amount >= 1000 && nonRound) return "duplicate";

  const { error: insErr } = await supabase.from("donations").insert(row);
  if (insErr) {
    if (/duplicate|unique/i.test(insErr.message)) return "duplicate";
    console.warn(`  donation insert error: ${insErr.message.slice(0, 160)}`);
    return "error";
  }
  return "inserted";
}

// Refresh the homepage stats cache. The homepage's headline tracked-dollar
// total is served from a one-row summary table populated by Postgres
// (migration 072). Every ingest script that touches donations should call
// this at the end of its run so the homepage reflects the new data without
// waiting for the next scheduled refresh.
async function refreshHomepageStatsCache() {
  const { error } = await supabase.rpc("refresh_homepage_stats_cache");
  if (error) {
    console.warn(
      "WARNING, refresh_homepage_stats_cache failed:",
      error.message,
    );
    return false;
  }
  console.log("homepage_stats_cache refreshed");

  // Best-effort entity-cache pre-warm (migration 146), after the watermark
  // bump above. May exceed the client timeout on a slow day; the nightly
  // pg_cron job (migration 147) is the guarantee, so a failure here only
  // means lazy per-page fills until 05:00 UTC.
  const { error: prewarmErr } = await supabase.rpc("refresh_entity_profile_stats_cache");
  if (prewarmErr) {
    console.warn("NOTE, entity cache pre-warm deferred to nightly cron:", prewarmErr.message);
  } else {
    console.log("entity_profile_stats_cache pre-warmed");
  }
  return true;
}

// ---------------------------------------------------------------------------
// Schedule A rows that are NOT contributions to the filing committee.
//
// Every FEC Schedule A ingester must run its receipts through this before
// creating a donor entity or inserting a donation. Two classes, both of
// which used to be booked as gifts (see migration 115):
//
//   * RESTATEMENT MEMOS — rows that re-report money itemized elsewhere in
//     the same filing, e.g. "24,999,995 USDC CONTRIBUTION PREVIOUSLY
//     DISCLOSED".
//
//     Note carefully: the test is the RESTATEMENT TEXT, never memo_code on
//     its own. memo_code='X' also marks ATTRIBUTION memos, which are the
//     opposite — the only line naming the human behind a partnership's
//     money. Marc Andreessen's Fairshake giving is memo-flagged in exactly
//     this way ($12.5M 2024-05-30, $11.5M 2024-11-06, and so on, each
//     paired with an identical Ben Horowitz line), and it is $35.25M of his
//     $40.88M in our data. Dropping memo rows wholesale would leave him at
//     $5.6M against OpenSecrets' $42.4M for the cycle — deleting the
//     evidence rather than a double count. Attribution memos carry no
//     receipt text at all, which is what separates them.
//
//   * ASSET LIQUIDATIONS — when a committee is given crypto or stock it
//     files the gift itself AND a second row for converting that asset to
//     cash, putting the EXCHANGE OR BROKER in the contributor field:
//     "15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN". That is the
//     same money a second time, credited to a company that gave nothing.
//     This is how "Coinbase Commerce (Exchange)" came to look like a
//     $40.5M donor, and how Trump 47 Committee — which cannot legally take
//     corporate money at all (52 U.S.C. 30118) — came to show corporate
//     "contributions" from Coinbase and Gemini.
//
// Filtering on line 17 alone would be WRONG: line 17 also carries real
// contributions (Coinbase's $500K to House Majority PAC is one). The
// discriminator is the receipt text, not the line number.
// ---------------------------------------------------------------------------
const LIQUIDATION_RE =
  /\bSOLD VIA\b|\bPROCEEDS FROM (?:THE )?SALE\b|\bPURCHASER UNKNOWN\b/i;

// "DISCLOSED\w*" absorbs the run-together spelling FEC actually files
// ("CONTRIBUTION DISCLOSEDON ON LINE 11(A)").
// "AS PREVIOUSLY REPORTED" / "ORIGINAL CONTRIBUTION AS PREVIOUSLY REPORTED"
// (2026-10-15): an amended report restating a line from the original one,
// memo-coded; Guthrie's Q3 2025 amendment repeats Kent Walker's $7,000 this way.
// Redesignations and reattributions are memo pairs (+X to one election or
// spouse, -X from the other) that annotate a contribution already itemized;
// the FEC totals exclude them, so counting the positive half adds money that
// was never received.
const RESTATEMENT_RE =
  /\bPREVIOUSLY (?:DISCLOSED|REPORTED)\b|\bDISCLOSED\w*\s+ON\s+LINE\b|\bALREADY (?:REPORTED|DISCLOSED)\b|\bREDESIGNAT(?:ION|ED)\b|\bREATTRIBUT(?:ION|ED)\b/i;

// A conduit's earmark memo is an ANNOTATION on the contribution above it in
// the filing, naming the organisation the gift was routed through. It is not a
// second gift. Verified against FEC by image number on three conduits and two
// cycles — Democracy Engine 2024, ActBlue PAC 2024 and 2018 — every one reading:
//
//     contributor_name        the CONDUIT, e.g. 'ACTBLUE PAC'
//     memo_code               'X'
//     memo_text               'NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION'
//     contributor_occupation  'CONDUIT TOTAL LISTED IN AGG. FIELD'
//
// Ingesting them as donations put 119,009 rows and $189.3M on conduit entities:
// about a sixth double-counting a contribution we already held, and the rest
// standing in for one we never ingested at all. Migration 134.
//
// Deliberately narrow. It must NOT catch the other memo_code='X' rows: a memo
// with no restatement text is a partner ATTRIBUTION and is real money — that is
// the $35.25M each for Marc Andreessen and Ben Horowitz against a16z's
// Fairshake giving, and rejecting those would delete evidence rather than a
// double count. Hence matching on the earmark wording, not on memo_code.
const EARMARK_MEMO_RE = /\bEARMARKED\s+THROUGH\s+THIS\s+ORGANIZATION\b/i;

// The occupation marker is a second, independent signal for the same rows —
// used because some filers supply it without the memo text.
const CONDUIT_TOTAL_RE = /^\s*CONDUIT\s+TOTAL\b/i;

// A partnership or LLC gift is itemised twice: the entity's own line, whose
// memo text says "SEE ATTRIBUTION BELOW", and one memo-coded line per partner
// ("PARTNERSHIP ATTRIBUTION"). The FEC's receipts total counts the money once.
// We keep the partner lines - they name who actually gave, which is what the
// site is for, and they are what OpenSecrets and the FEC trackers report - and
// drop the parent line. Found 2026-10-14 on Leading the Future, where A16Z
// Capital Management's two $25M lines sat beside Andreessen's and Horowitz's
// four $12.5M attributions and the committee read $125.8M against FEC's $75.8M.
//
// 2026-12-05: filers word the firm's line several ways and put it in either
// field. Defend American Jobs writes "SEE PARTNER MEMOS" in the description,
// not the memo text, so both fields are read and that wording is matched.
// src/lib/ingest/receipt-rules.ts carries the TypeScript copy for the weekly
// loaders; keep the two in step (receipt-rules.test.ts compares them).
const ATTRIBUTED_PARENT_RE = /\bSEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW\b|\bATTRIBUTED\s+TO\s+PARTNERS\b|\bSEE\s+PARTNER(?:SHIP)?\s+MEMOS?\b/i;

function isPartnershipParent(receipt) {
  if (String(receipt.memo_code || "").trim().toUpperCase() === "X") return false;
  return ATTRIBUTED_PARENT_RE.test(`${receipt.memo_text || ""} ${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""}`);
}

// A partner's memo line that points back at a firm's own line is a partner
// attribution even when the filer gave it a joint fundraising code. The
// Republican National Committee files trusts this way: the trust's line reads
// "SEE ATTRIBUTION BELOW" and the person's memo line carries code 30J, 31J or
// 32J and a back reference to the trust's line. Read alone, the memo line
// looks like a joint fundraising memo and the trust's line like a firm line,
// and both were skipped, so the gift was not stored at all. A loader that
// reads a page of lines passes the transaction ids of the firm lines it has
// seen, and a memo line pointing back at one of them is kept.
function isPartnerLineOf(receipt, parentTransactionIds) {
  if (!parentTransactionIds || parentTransactionIds.size === 0) return false;
  if (String(receipt.memo_code || "").trim().toUpperCase() !== "X") return false;
  const back = String(receipt.back_reference_transaction_id || "").trim();
  return back !== "" && parentTransactionIds.has(back);
}

// A joint fundraising committee (JFC) participant files the JFC's transfer
// as one receipt (receipt type 18G, or 30G/31G/32G into a party's convention,
// headquarters and legal accounts) and then a memo line per original donor
// attributing a share of it, each back-referencing the transfer. The FEC's
// totals count the transfer only; storing the memos as well counted the same
// money twice (migration 256: 99,081 rows, $568.4M, on 283 committees; DNC
// 2026 line 12 read $39.1M against the FEC's $19.0M). The FEC marks these
// memos with receipt types ending in J (15J individual, 18J committee, 11J,
// 30J-32J party accounts) or F (30F-32F, from a registered filer), and labels
// 15J/18J "MEMO (FILER'S % OF CONTRIBUTION GIVEN TO JOINT FUNDRAISING
// COMMITTEE)". The test needs memo_code X as well, so a coded non-memo line
// is never dropped. Partnership attribution memos (receipt type 15, no J/F)
// are untouched.
const JFC_MEMO_RECEIPT_TYPE_RE = /^\d{2}[JF]$/i;
const JFC_MEMO_LABEL_RE = /\bFILER'?S\s*%\s*OF\s+CONTRIBUTION\s+GIVEN\s+TO\s+JOIN/i;

function isJfcMemoAttribution(receipt) {
  if (String(receipt.memo_code || "").toUpperCase() !== "X") return false;
  return JFC_MEMO_RECEIPT_TYPE_RE.test(String(receipt.receipt_type || "").trim())
    || JFC_MEMO_LABEL_RE.test(`${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""}`);
}

// Schedule A lines that are not gifts (migration 255, 2026-10-17): loans
// received, loan repayments received, offsets to operating expenditures
// (refunds and rebates paid back to the committee) and refunds of
// contributions the committee had made. Keyed form-line, as the FEC files them;
// a bare line number (no form on the row) is read as Form 3X.
const NON_CONTRIBUTION_LINES = new Set([
  "F3X-13", "F3X-14", "F3X-15", "F3X-16",
  "F3-13A", "F3-13B", "F3-14",
  "F3P-19A", "F3P-19B", "F3P-20A", "F3P-20B", "F3P-20C",
]);
// "Other receipts" lines hold interest and dividends, but on hybrid PACs also
// real gifts to the non-contribution account, so they are judged by text.
// Migration 362 (2026-11-27) added list sales and rentals, investment gains,
// changes in market value and insurance claims, found counted as gifts.
const OTHER_RECEIPT_LINES = new Set(["F3X-17", "F3-15", "F3P-21"]);
const NON_GIFT_RE = /\b(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS|LIST SALE|LIST RENTAL|RENTAL INCOME|GAIN ON INVESTMENT|INVESTMENT ACCOUNT GAIN|INVESTMENT GAIN|UNREALIZED|CHANGE IN MARKET VALUE|INSURANCE CLAIM)/i;

function nonContributionLine(receipt) {
  const line = String(receipt.line_number || "").toUpperCase();
  if (!line) return null;
  const form = String(receipt.filing_form || "F3X").toUpperCase().replace(/[NA]$/, "");
  const key = `${form}-${line}`;
  if (NON_CONTRIBUTION_LINES.has(key)) return "non_contribution_line";
  const text = `${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""} ${receipt.memo_text || ""}`;
  // Transfers of joint fundraising proceeds are filed on line 17 with the
  // word PROCEEDS; they are real money between committees and stay.
  if (OTHER_RECEIPT_LINES.has(key) && NON_GIFT_RE.test(text) && !/JOINT FUNDRAISING|TRANSFER IN/i.test(text)) return "other_receipt_not_gift";
  return null;
}

function nonContributionReason(receipt, parentTransactionIds = null) {
  const text = `${receipt.receipt_type_full || ""} ${receipt.memo_text || ""}`;
  if (LIQUIDATION_RE.test(text)) return "liquidation";
  if (isPartnershipParent(receipt)) return "partnership_parent";
  // A memo line tied by the filing to a firm line already seen is the
  // partner's share of that gift, whatever code the filer gave it.
  if (isPartnerLineOf(receipt, parentTransactionIds) && !RESTATEMENT_RE.test(text)) return null;
  // Restatements are memo rows that say they are restatements. A memo with
  // no text is an attribution and must be kept — see the note above.
  if (String(receipt.memo_code || "").toUpperCase() === "X" && RESTATEMENT_RE.test(text)) {
    return "restatement";
  }
  if (isJfcMemoAttribution(receipt)) return "jfc_memo_attribution";
  if (EARMARK_MEMO_RE.test(text) || CONDUIT_TOTAL_RE.test(String(receipt.contributor_occupation || ""))) {
    return "conduit_earmark_memo";
  }
  return nonContributionLine(receipt);
}

// Diagnostic fields worth persisting on every donation row so this class of
// problem stays detectable in SQL instead of needing a re-fetch from FEC.
function receiptAuditMetadata(receipt) {
  return {
    fec_line_number: receipt.line_number || null,
    fec_filing_form: receipt.filing_form || null,
    fec_memo_code: receipt.memo_code || null,
    fec_memo_text: receipt.memo_text || null,
    fec_receipt_type: receipt.receipt_type_full || receipt.receipt_type_desc || null,
    // The FEC's code (15J, 18G, ...) and the parent line a memo annotates, so
    // a memo whose parent is also stored can be found in SQL (migration 256).
    fec_receipt_type_code: receipt.receipt_type || null,
    fec_back_reference_transaction_id: receipt.back_reference_transaction_id || null,
  };
}

// ---------------------------------------------------------------------------
// Person name normalization
//
// FEC prints one human several ways across filings: "ANDREESSEN, MARC",
// "ANDREESSEN, MARC MR.", "ANDREESSEN, MARC LOWELL MR.". Each spelling used
// to become its own entity row (migration 149 merged 56K of them) because
// the ingest matched on the exact string. These functions define the
// display form an ingest writes and the key it matches on. Migration 149's
// person_display_name() / person_name_key() implement the same rules in
// SQL and src/lib/ingest/db.ts carries the TypeScript copy; keep all three
// in step — scripts/ingest/person-name.test.ts pins JS/TS parity against
// fixtures the SQL functions produced on production.
//
// Rules: drop honorifics (MR, MRS, MS, DR, MISS, HON, REV, SIR, ESQ); keep
// generational suffixes (JR, SR, II, III, IV) but move them to the end;
// "LAST, FIRST [MIDDLE]" becomes "FIRST [MIDDLE] LAST"; an all-caps name is
// title-cased, a mixed-case one keeps its casing ("Ann McDonald"). The key
// is the display form lower-cased with punctuation removed. Middle names,
// initials and spellings are deliberately NOT collapsed: "Marc Andreessen"
// and "Marc L Andreessen" stay distinct, because a name alone cannot prove
// they are one person (migration 144).
// ---------------------------------------------------------------------------
const HONORIFIC_RE = /\b(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\b\.?/gi;
const NAME_SUFFIX_RE = /\b(JR|SR|II|III|IV)\b\.?/gi;

function personNameParts(raw) {
  let s = String(raw || "").replace(HONORIFIC_RE, " ");
  const m = /\b(JR|SR|II|III|IV)\b\.?/i.exec(s);
  const suffix = m ? m[1].toUpperCase() : null;
  s = s.replace(NAME_SUFFIX_RE, " ");
  const comma = s.indexOf(",");
  if (comma >= 0) s = `${s.slice(comma + 1)} ${s.slice(0, comma)}`;
  s = s.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  return { cleaned: s, suffix };
}

// Postgres initcap() as the production server runs it: first letter of
// every letter run upper, the rest lower, with the apostrophe NOT a
// separator ("O'BRIEN" -> "O'brien", measured 2026-09-03) and "MCDONALD"
// -> "Mcdonald" (066's convention; a mixed-case input never reaches this). Letters are the Latin
// ranges, matching the TypeScript twin, whose tsconfig target predates /u.
function initcap(s) {
  return s
    .toLowerCase()
    .replace(/(^|[^a-z0-9'\u00C0-\u024F])([a-z\u00C0-\u024F])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

/** The name a person entity row should carry. */
function personDisplayName(raw) {
  const { cleaned, suffix } = personNameParts(raw);
  if (!cleaned) return String(raw || "").trim();
  const base = cleaned === cleaned.toUpperCase() ? initcap(cleaned) : cleaned;
  const suf = suffix === "JR" ? "Jr." : suffix === "SR" ? "Sr." : suffix;
  return suf ? `${base} ${suf}` : base;
}

/** Two spellings with the same key are the same name. */
function personNameKey(raw) {
  const { cleaned, suffix } = personNameParts(raw);
  return `${cleaned} ${suffix || ""}`
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// ---------------------------------------------------------------------------
// Recipient resolution by name
//
// May a PAC's disbursement or independent expenditure be attached to this
// entity on the strength of a name match alone? A committee or
// organization: yes. A person who carries an FEC candidate id or a
// bioguide id: yes, the id is the identity and the name only found it. A
// person row that is itself an FEC contributor record (employer,
// occupation, zip, a fec_contributor internal_key) and carries no candidate
// or member id: no. Nothing but a shared name ties that donor to the
// candidate the PAC actually spent on, and that is how $4.7M of spending
// against Rep. Mike Garcia landed on a retired builder named Michael
// Garcia, and three defense-and-oil PAC gifts landed on Marc Andreessen
// (migration 150). The caller creates a candidate stub instead.
// ---------------------------------------------------------------------------
function canResolveRecipientByName(entity) {
  if (!entity) return false;
  if (entity.type !== "person") return true;
  const ext = entity.external_ids || {};
  if (ext.fec_candidate_id || ext.bioguide || ext.bioguide_id) return true;
  const m = entity.metadata || {};
  const isContributorRow =
    Boolean(m.employer || m.fec_employer || m.occupation || m.fec_occupation || m.zip || m.fec_contributor_lookup) ||
    String(ext.internal_key || "").startsWith("fec_contributor:");
  return !isContributorRow;
}

/** contributorName() in the form the entity row should carry: display form
 *  for a person, untouched for a committee, organization or the committee
 *  placeholder a nameless conduit line falls back to. */
function contributorDisplayName(c) {
  const name = contributorName(c);
  if (!name) return null;
  return classifyContributor(c) === "person" ? personDisplayName(name) : name;
}

// Same-name people are different people unless the filing says otherwise.
// upsertEntity() answers a (lower(name), type) collision with the existing
// row, so a loader that creates a person under a plain name attaches that
// person's money to whoever already holds the name (found 2026-10-20: Virginia
// Attorney General Jay Jones's VPAP receipts sat on a Florida attorney's FEC
// row; repaired by scripts/cleanup/state-person-identity-repair.js). Call this
// before creating a person. It returns { id } when a same-name person's
// recorded city AND state equal the filing's (the caller's key is added to that
// row's internal_key_aliases so the next run finds it by key), otherwise
// { name } with the first of `variants` that no person row holds yet.
async function resolveDistinctPerson({ name, internal_key, place = {}, variants = [] }) {
  const esc = (v) => String(v).replace(/[\\%_]/g, (c) => "\\" + c);
  const up = (v) => String(v || "").trim().toUpperCase();
  const { data, error } = await supabase.from("entities").select("id, name, external_ids, metadata")
    .eq("type", "person").ilike("name", esc(name)).limit(25);
  if (error) throw error;
  if (!data || data.length === 0) return { name };
  if (place.city && place.state) {
    const hit = data.find((e) => {
      const m = e.metadata || {};
      return up(m.fec_city || m.city) === up(place.city) && up(m.fec_state || m.state) === up(place.state);
    });
    if (hit) {
      const ext = hit.external_ids || {};
      if (internal_key && ext.internal_key !== internal_key && !(ext.internal_key_aliases || []).includes(internal_key)) {
        const aliases = [...new Set([...(ext.internal_key_aliases || []), internal_key])];
        const { error: upErr } = await supabase.from("entities").update({ external_ids: { ...ext, internal_key_aliases: aliases } }).eq("id", hit.id);
        if (upErr) throw upErr;
      }
      return { id: hit.id };
    }
  }
  for (const v of variants) {
    const { data: taken, error: tErr } = await supabase.from("entities").select("id").eq("type", "person").ilike("name", esc(v)).limit(1);
    if (tErr) throw tErr;
    if (!taken || taken.length === 0) return { name: v };
  }
  throw new Error(`resolveDistinctPerson: every name variant for "${name}" is taken (${variants.join(" | ")})`);
}

module.exports = {
  supabase, sleep, requireEnv,
  upsertEntity, resolveDistinctPerson, findEntityIdByKey, findOutcomeIdBySlug, fecCommitteeIdFrom, mergeExternalIds,
  upsertSource, upsertRelationship, upsertOutcome,
  upsertVote, upsertTransaction, upsertLobbyingFiling,
  classifyEntityByName,
  fecDisplayName,
  classifyContributor, contributorKey, contributorName, isConduitAggregateLine,
  conduitCommitteeId, conduitFallsBackToCommittee, rawContributorName,
  personDisplayName, personNameKey, contributorDisplayName,
  canResolveRecipientByName,
  fetchAllByKeyset,
  insertDonationDeduped, supersedeDonation, isRetiredStateRow,
  refreshHomepageStatsCache,
  nonContributionReason, receiptAuditMetadata, isPartnershipParent, isPartnerLineOf,
};
