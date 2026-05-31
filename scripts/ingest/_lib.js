// scripts/ingest/_lib.js
// Shared helpers for ingestion scripts. Loads .env.local, builds a Supabase
// admin client, and exposes a couple of utility functions for upserting
// entities and inserting source citations.

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

function loadEnvFile() {
  const envPath = path.resolve(__dirname, "..", "..", ".env.local");
  if (!fs.existsSync(envPath)) {
    console.error("ERROR, .env.local not found at", envPath);
    process.exit(1);
  }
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

const SUPABASE_URL = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_KEY = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Polite delay between API calls so we never burst past rate limits.
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Classify an entity type based on its name using common naming patterns.
// Campaign committees, party organizations, and PACs follow predictable
// naming conventions in FEC data.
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
async function upsertEntity({ name, type, description, internal_key, metadata = {}, external_ids = {}, sectors = [] }) {
  const ext = { ...external_ids, internal_key };
  // Use .limit(1) instead of .maybeSingle() to handle pre-existing duplicates
  // gracefully. If duplicates exist, we update the first match and return its id
  // rather than throwing "multiple rows returned".
  const { data: rows, error: lookupErr } = await supabase
    .from("entities")
    .select("id, type, sectors")
    .filter("external_ids->>internal_key", "eq", internal_key)
    .limit(1);
  if (lookupErr) throw lookupErr;
  const existing = rows && rows.length > 0 ? rows[0] : null;
  if (existing) {
    // Don't downgrade a specific entity type back to "person"
    const resolvedType = (type === "person" && existing.type && existing.type !== "person")
      ? existing.type : type;
    // Merge sectors (add new ones without removing existing)
    const merged = Array.from(new Set([...(existing.sectors || []), ...sectors]));
    const updateFields = { name, type: resolvedType, description, external_ids: ext, metadata };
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
      .from("lobbying_filings").select("id").eq("filing_uuid", filing_uuid).limit(1);
    if (lookupErr) throw lookupErr;
    if (lobbyRows && lobbyRows.length > 0) return lobbyRows[0].id;
  }
  const { data: inserted, error: insErr } = await supabase
    .from("lobbying_filings")
    .insert({ registrant_entity_id, client_entity_id, filing_type, filing_year, filing_period, amount, issue_area_codes: issue_area_codes || [], specific_issues, bills_referenced: bills_referenced || [], lobbyists: lobbyists || [], source_url, filing_uuid, metadata })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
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
  return true;
}

module.exports = {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, findOutcomeIdBySlug,
  upsertSource, upsertRelationship, upsertOutcome,
  upsertVote, upsertTransaction, upsertLobbyingFiling,
  classifyEntityByName,
  refreshHomepageStatsCache,
};
