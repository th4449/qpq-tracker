#!/usr/bin/env node

// scripts/ingest/fec-individual-donors.js
//
// Enriches person entities in the database by pulling their FEC individual
// contribution records (Schedule A). For every person entity in our DB,
// this script searches FEC for contributions made by that person, then
// creates donation rows linking them to the recipient committees (PACs,
// campaign committees, party committees).
//
// This solves the "Peter Thiel has 3 connections" problem — most person
// entities were seeded with only hand-coded relationships, but their real
// FEC giving history has dozens or hundreds of contributions.
//
// The script also creates "donated_to" relationship records to make the
// connections appear in the ego graph and entity profiles.
//
// Usage:
//   node scripts/ingest/fec-individual-donors.js                     # all person entities
//   node scripts/ingest/fec-individual-donors.js --name "Peter Thiel"  # one person
//   node scripts/ingest/fec-individual-donors.js --top 50              # top 50 by existing donation total
//   node scripts/ingest/fec-individual-donors.js --cycle 2024          # FEC cycle (default 2024)
//   node scripts/ingest/fec-individual-donors.js --min-amount 200      # minimum contribution (default 200)
//   node scripts/ingest/fec-individual-donors.js --max-pages 20        # max API pages per person (default 20)
//   node scripts/ingest/fec-individual-donors.js --dry-run             # don't write to DB
//
// Requires FEC_API_KEY in .env.local.

const { supabase, sleep, requireEnv, classifyEntityByName, insertDonationDeduped, refreshHomepageStatsCache,
        nonContributionReason, receiptAuditMetadata, isConduitAggregateLine } = require("./_lib");

// Read on first use, so the tests can require the pure matchers below.
let fecApiKey = null;
const getFecApiKey = () => fecApiKey || (fecApiKey = requireEnv("FEC_API_KEY"));
const FEC_BASE = "https://api.open.fec.gov/v1";
const PER_PAGE = 100;
const SLEEP_MS = 650; // stay under 1000 req/hr

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

// ---------------------------------------------------------------------------
// Parse CLI args
// ---------------------------------------------------------------------------
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    name: null,
    top: null,
    cycle: 2024,
    minAmount: 200,
    maxPages: 20,
    dryRun: false,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--name" && args[i + 1]) opts.name = args[++i];
    if (args[i] === "--top" && args[i + 1]) opts.top = parseInt(args[++i], 10);
    if (args[i] === "--cycle" && args[i + 1]) opts.cycle = parseInt(args[++i], 10);
    if (args[i] === "--min-amount" && args[i + 1]) opts.minAmount = parseInt(args[++i], 10);
    if (args[i] === "--max-pages" && args[i + 1]) opts.maxPages = parseInt(args[++i], 10);
    if (args[i] === "--dry-run") opts.dryRun = true;
  }
  return opts;
}


// ---------------------------------------------------------------------------
// FEC individual contribution search by contributor name.
// The FEC API uses contributor_name for searching Schedule A filings.
// Pagination uses last_index + last_contribution_receipt_amount.
// ---------------------------------------------------------------------------
async function fetchContributions(contributorName, cycle, lastIndex, lastAmount, minAmount) {
  const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
  url.searchParams.set("api_key", getFecApiKey());
  url.searchParams.set("contributor_name", contributorName);
  url.searchParams.set("two_year_transaction_period", String(cycle));
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("sort", "-contribution_receipt_amount");
  url.searchParams.set("sort_hide_null", "false");
  if (minAmount > 0) {
    url.searchParams.set("min_amount", String(minAmount));
  }
  if (lastIndex) {
    url.searchParams.set("last_index", lastIndex);
  }
  if (lastAmount !== null && lastAmount !== undefined) {
    url.searchParams.set("last_contribution_receipt_amount", String(lastAmount));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);

  try {
    const resp = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.warn(`  FEC API ${resp.status}: ${body.slice(0, 200)}`);
      return null;
    }
    return await resp.json();
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === "AbortError") {
      console.warn(`  FEC API timeout (90s) for ${contributorName}`);
    } else {
      console.warn(`  FEC API error: ${err.message}`);
    }
    return null;
  }
}


// ---------------------------------------------------------------------------
// Committee entity cache — find or create the recipient committee.
// Reuses the same pattern as fec-pac-inflows.js.
// ---------------------------------------------------------------------------
const _committeeCache = new Map();

async function findOrCreateCommittee(committeeId, committeeName) {
  if (!committeeId) return null;
  if (_committeeCache.has(committeeId)) return _committeeCache.get(committeeId);

  // Check by FEC committee ID in external_ids
  const { data: byFecId } = await supabase
    .from("entities")
    .select("id")
    .filter("external_ids->>fec_committee_id", "eq", committeeId)
    .maybeSingle();

  if (byFecId) {
    _committeeCache.set(committeeId, byFecId.id);
    return byFecId.id;
  }

  // Legacy rows keyed only by internal_key 'fec_committee:<id>' (fec-pac-inflows
  // convention) are the same committee; adopt them and fill in the ID.
  const { data: byKey } = await supabase
    .from("entities")
    .select("id, external_ids")
    .filter("external_ids->>internal_key", "eq", `fec_committee:${committeeId}`)
    .limit(1)
    .maybeSingle();
  if (byKey) {
    await supabase
      .from("entities")
      .update({ external_ids: { ...(byKey.external_ids || {}), fec_committee_id: committeeId } })
      .eq("id", byKey.id);
    _committeeCache.set(committeeId, byKey.id);
    return byKey.id;
  }

  // Name match, tightened 2026-09-23: only a type='pac' row with the exact
  // committee name AND no FEC ID of its own may be adopted, and its
  // external_ids are merged rather than replaced (the old code wiped
  // internal_key). A row that already carries a different fec_committee_id
  // is a different committee, however similar the name.
  const name = committeeName || committeeId;
  const { data: byName } = await supabase
    .from("entities")
    .select("id, external_ids")
    .eq("type", "pac")
    .ilike("name", name)
    .limit(1)
    .maybeSingle();

  if (byName && !(byName.external_ids || {}).fec_committee_id) {
    await supabase
      .from("entities")
      .update({ external_ids: { ...(byName.external_ids || {}), fec_committee_id: committeeId } })
      .eq("id", byName.id);
    _committeeCache.set(committeeId, byName.id);
    return byName.id;
  }

  // Create new entity
  const type = classifyEntityByName(name, "pac");
  const { data: created, error } = await supabase
    .from("entities")
    .insert({
      name,
      type,
      external_ids: { fec_committee_id: committeeId },
      metadata: { source: "fec_individual_donors" },
    })
    .select("id")
    .maybeSingle();

  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      // Race, or the entities_pac_fec_committee_id_uniq index (migration 155)
      // refused a second row for this committee: look it up by ID again.
      const { data: retry } = await supabase
        .from("entities")
        .select("id")
        .filter("external_ids->>fec_committee_id", "eq", committeeId)
        .limit(1)
        .maybeSingle();
      if (retry) {
        _committeeCache.set(committeeId, retry.id);
        return retry.id;
      }
    }
    console.warn(`  committee create error (${name}): ${error.message.slice(0, 120)}`);
    return null;
  }

  if (created) {
    _committeeCache.set(committeeId, created.id);
    return created.id;
  }
  return null;
}


// ---------------------------------------------------------------------------
// Committee contributors (migration 277, section 11e, audit of 2026-10-22).
//
// The FEC contributor_name search is fuzzy, so searching "Ron Estes" also
// returns lines whose contributor is a committee named after the person
// ("RON ESTES FOR CONGRESS", "MORELLE VICTORY FUND", "HMP"). The token match
// in receiptMatchesPerson let those through, and 1,876 committee transfers
// were credited to politicians' person rows. A line whose FEC entity_type is
// not IND is a committee's money and is resolved here instead: by FEC
// committee id when the line carries one, else by exact name among pac rows,
// else a new pac row keyed fec_contributor_committee:<NAME>. Never a person.
// Conduit aggregate lines are excluded: there entity_type describes the
// conduit, not the contributor (see _lib.js), and nonContributionReason
// already drops them before this is reached.
// ---------------------------------------------------------------------------
const _contributorCache = new Map(); // upper-cased contributor name -> entity_id

function isCommitteeContributor(receipt) {
  const et = (receipt.entity_type || "").toUpperCase();
  return Boolean(et) && et !== "IND" && !isConduitAggregateLine(receipt);
}

async function findOrCreateContributorCommittee(receipt, dryRun) {
  const name = String(receipt.contributor_name || "").trim().toUpperCase();
  if (receipt.contributor_id) {
    const byId = await findOrCreateCommittee(receipt.contributor_id, name || receipt.contributor_id);
    if (byId) return byId;
  }
  if (!name) return null;
  if (_contributorCache.has(name)) return _contributorCache.get(name);

  const key = `fec_contributor_committee:${name}`;
  const { data: byKey } = await supabase
    .from("entities")
    .select("id")
    .filter("external_ids->>internal_key", "eq", key)
    .limit(1)
    .maybeSingle();
  if (byKey) {
    _contributorCache.set(name, byKey.id);
    return byKey.id;
  }

  const { data: byName } = await supabase
    .from("entities")
    .select("id")
    .in("type", ["pac", "organization"])
    .ilike("name", name)
    .limit(1)
    .maybeSingle();
  if (byName) {
    _contributorCache.set(name, byName.id);
    return byName.id;
  }

  if (dryRun) return `dry-run:${key}`;

  const et = (receipt.entity_type || "").toUpperCase();
  const { data: created, error } = await supabase
    .from("entities")
    .insert({
      name,
      type: classifyEntityByName(name, et === "ORG" ? "organization" : "pac"),
      external_ids: { internal_key: key },
      metadata: { source: "fec_individual_donors", fec_entity_type: et, fec_state: receipt.contributor_state || null },
    })
    .select("id")
    .maybeSingle();
  if (error) {
    console.warn(`  contributor committee create error (${name}): ${error.message.slice(0, 120)}`);
    return null;
  }
  if (created) {
    _contributorCache.set(name, created.id);
    return created.id;
  }
  return null;
}


// ---------------------------------------------------------------------------
// Donation type mapping matching donations.type CHECK constraint.
// Migration 277 (sections 11d and 11e): the FEC entity type decides, with the
// same mapping as fec-pac-inflows.js.
// ---------------------------------------------------------------------------
function donationType(receipt) {
  const et = (receipt.entity_type || "").toUpperCase();
  if (et === "IND") return "individual";
  if (et === "ORG") return "corporate";
  if (et === "PTY") return "party";
  if (et === "COM" || et === "PAC" || et === "CAN" || et === "CCM") return "pac";
  return "individual";
}


// ---------------------------------------------------------------------------
// Insert one contribution as a donation row.
// Idempotent on metadata.fec_sub_id, and amendment-aware: a contribution
// re-reported in a later filing updates the existing row (see _lib.js).
// ---------------------------------------------------------------------------
async function insertContribution(receipt, donorEntityId, recipientEntityId, dryRun) {
  const amount = Math.abs(Number(receipt.contribution_receipt_amount || 0));
  if (amount <= 0) return false;
  const date = receipt.contribution_receipt_date || null;
  const subId = receipt.sub_id || null;

  if (dryRun) return true;

  const result = await insertDonationDeduped({
    donor_id: donorEntityId,
    recipient_id: recipientEntityId,
    amount,
    date,
    type: donationType(receipt),
    source_url: `https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=${encodeURIComponent(receipt.contributor_name || "")}`,
    metadata: {
      source: "fec_individual_donors",
      fec_sub_id: subId,
      fec_image_number: receipt.image_number || null,
      fec_transaction_id: receipt.transaction_id || null,
      fec_entity_type: receipt.entity_type || null,
      fec_employer: receipt.contributor_employer || null,
      fec_occupation: receipt.contributor_occupation || null,
      fec_contributor_state: receipt.contributor_state || null,
      fec_contributor_city: receipt.contributor_city || null,
      fec_contributor_zip: receipt.contributor_zip || null,
      fec_transaction_type: receipt.receipt_type || null,
      fec_memo_code: receipt.memo_code || null,
      fec_back_reference_transaction_id: receipt.back_reference_transaction_id || null,
    },
  });

  return result !== "error";
}


// ---------------------------------------------------------------------------
// Ensure a "donated_to" relationship exists between donor and recipient.
// This makes the connection show up in the ego graph and entity profiles.
// ---------------------------------------------------------------------------
const _relCache = new Set();

async function ensureRelationship(donorId, recipientId, recipientName, totalAmount, dryRun) {
  const key = `${donorId}|${recipientId}`;
  if (_relCache.has(key)) return;
  _relCache.add(key);

  if (dryRun) return;

  // Check if relationship already exists
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", donorId)
    .eq("target_entity_id", recipientId)
    .eq("relationship_type", "donated_to")
    .maybeSingle();

  if (existing) return;

  const { error } = await supabase.from("relationships").insert({
    source_entity_id: donorId,
    target_entity_id: recipientId,
    relationship_type: "donated_to",
    description: `Donated ${fmt(totalAmount)} to ${recipientName}`,
    evidence_type: "donation_record",
    source_url: "https://www.fec.gov/data/receipts/individual-contributions/",
  });

  if (error && !/duplicate|unique/i.test(error.message)) {
    console.warn(`  relationship error: ${error.message.slice(0, 120)}`);
  }
}


// ---------------------------------------------------------------------------
// Receipt-to-person binding guard (punchlist item 18 root cause, 2026-08-11).
//
// The FEC contributor_name search is fuzzy: querying "James" returns every
// contributor named James anything. This script used to bind every hit to
// the entity it was searching for — which attached $333.59M across 79,139
// receipts to 208 bioguide-keyed members of Congress (migration 144 flagged
// the damage; this prevents its recreation).
//
// Rules, in order:
//   1. A bioguide-keyed member entity is never a donor-of-record for a
//      name-searched receipt. Members are skipped entirely.
//   2. A person with fewer than two usable name tokens cannot be safely
//      matched by name at all — skipped.
//   3. A receipt binds only if every token of the entity's name appears in
//      the receipt's contributor_name, AND (migration 395, 2026-12-08) the
//      receipt's state is the person's state AND its employer or its ZIP is
//      the person's. A person with no state on record is skipped.
//
// Rule 3 used to need only the name and no state conflict, and a receipt with
// a state bound to a person without one. Same-named people were stored on one
// record: "Michael Smith" (Cornerstone Government Affairs, MD) held 1,766
// lines from 42 states and 181 employers. Migration 395 flagged 39,083 such
// lines, $40.1M. Committee contributors (entity_type not IND) keep the old
// test: their money goes on the committee's row, never on the person.
// ---------------------------------------------------------------------------
const NAME_NOISE = new Set(["MR", "MRS", "MS", "DR", "JR", "SR", "II", "III", "IV"]);

function nameTokens(s) {
  return String(s || "")
    .toUpperCase()
    .replace(/[^A-Z' -]/g, " ")
    .split(/[\s,]+/)
    .filter((t) => t.length > 1 && !NAME_NOISE.has(t));
}

function isBioguideEntity(person) {
  return String(person.external_ids?.internal_key || "").startsWith("bioguide:");
}

// Employer names compared after dropping punctuation and company suffixes, as
// migration 395 did: equal, equal without spaces, one a word prefix of the
// other, or the same first word when that word is not a common one.
const EMPLOYER_NOISE = /\b(INC|INCORPORATED|LLC|LLP|LP|PLLC|PC|PA|CORP|CORPORATION|CO|COMPANY|LTD|THE|GROUP|HOLDINGS|AND|OF)\b/g;
const GENERIC_EMPLOYERS = new Set([
  "", "RETIRED", "NONE", "NOT EMPLOYED", "UNEMPLOYED", "SELF", "SELF EMPLOYED", "SELFEMPLOYED", "N A", "NA",
  "NOT APPLICABLE", "REQUESTED", "HOMEMAKER", "STUDENT", "DISABLED", "REFUSED", "UNKNOWN", "OWNER", "CEO",
  "PRESIDENT", "CONSULTANT", "ATTORNEY", "PHYSICIAN", "INVESTOR", "EMPLOYED", "BEST EFFORTS", "NO", "NOT",
]);
const COMMON_FIRST_WORDS = new Set([
  "UNITED", "AMERICAN", "AMERICA", "NATIONAL", "FIRST", "GLOBAL", "INTERNATIONAL", "GENERAL", "STATE", "CITY",
  "COUNTY", "UNIVERSITY", "DEPARTMENT", "DEPT", "BANK", "OFFICE", "OFFICES", "LAW", "CENTER", "HEALTH",
  "MEDICAL", "SCHOOL", "COLLEGE", "NORTH", "SOUTH", "EAST", "WEST", "CAPITAL", "PACIFIC", "ATLANTIC",
  "FEDERAL", "PUBLIC", "PRIVATE", "SAINT", "MOUNT", "GREAT", "ROYAL", "STANDARD", "ADVANCED", "APPLIED",
  "INTEGRATED", "INDEPENDENT", "PREMIER", "PROFESSIONAL", "COMMUNITY", "CHILDRENS", "ASSOCIATED",
  "CONSOLIDATED", "SOUTHERN", "NORTHERN", "EASTERN", "WESTERN", "CENTRAL", "MIDWEST", "FAMILY", "GOLDEN",
  "EAGLE", "LIBERTY", "SUMMIT", "PIONEER", "ALLIANCE", "USA", "NEW", "DR", "DRS", "ALL", "ONE", "BLUE",
  "GREEN", "RED", "WHITE", "BLACK", "SILVER", "STAR", "SUN", "TRI", "PRO", "BEST", "ACE", "ARMY", "NAVY",
  "AIR", "CONGRESS", "HOUSE", "SENATE", "STATES", "COMMONWEALTH", "JOHNS", "LOS", "SAN", "SANTA",
]);

function normalizeEmployer(s) {
  return String(s || "").toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(EMPLOYER_NOISE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericEmployer(e) {
  return GENERIC_EMPLOYERS.has(e) || e.startsWith("INFORMATION REQUESTED") || e.startsWith("SELF ")
    || e.startsWith("RETIRED") || e.startsWith("NOT EMPLOYED");
}

function employersMatch(a, b) {
  if (!a || !b || isGenericEmployer(a) || isGenericEmployer(b)) return false;
  if (a === b || a.replace(/ /g, "") === b.replace(/ /g, "")) return true;
  if (a.startsWith(`${b} `) || b.startsWith(`${a} `)) return true;
  const fa = a.split(" ")[0];
  return fa === b.split(" ")[0] && fa.length >= 3 && !COMMON_FIRST_WORDS.has(fa);
}

const zip5 = (z) => { const m = String(z || "").match(/^\s*(\d{5})/); return m ? m[1] : null; };

// What the record says about the person: state, employers, ZIPs. Read from the
// entity's metadata and from an fec_contributor:NAME|EMPLOYER|ZIP key.
function personAnchor(person) {
  const md = person.metadata || {};
  const key = String(person.external_ids?.internal_key || "");
  const keyParts = key.startsWith("fec_contributor:") ? key.slice("fec_contributor:".length).split("|") : [];
  const state = String(md.state || md.fec_state || "").trim().toUpperCase() || null;
  const employers = [md.employer, md.fec_employer, keyParts[1] ? keyParts[1].replace(/_/g, " ") : null]
    .map(normalizeEmployer).filter((e) => e && !isGenericEmployer(e));
  const zips = [md.zip, md.fec_zip, md.zip_code, keyParts[2]].map(zip5).filter(Boolean);
  return { state, employers: [...new Set(employers)], zips: [...new Set(zips)] };
}

function receiptMatchesPerson(receipt, personTokens, anchor) {
  const rt = new Set(nameTokens(receipt.contributor_name));
  for (const t of personTokens) {
    if (!rt.has(t)) return false;
  }
  const a = anchor || { state: null, employers: [], zips: [] };
  const rState = String(receipt.contributor_state || "").trim().toUpperCase();
  // A committee's line goes on the committee's row (isCommitteeContributor),
  // so only a state conflict stops it here.
  if (isCommitteeContributor(receipt)) return !(a.state && rState && a.state !== rState);
  if (!a.state || rState !== a.state) return false;
  const rEmployer = normalizeEmployer(receipt.contributor_employer);
  if (a.employers.some((e) => employersMatch(rEmployer, e))) return true;
  const rZip = zip5(receipt.contributor_zip);
  return Boolean(rZip && a.zips.includes(rZip));
}

// ---------------------------------------------------------------------------
// Process one person entity — search FEC for their contributions.
// ---------------------------------------------------------------------------
async function processPerson(person, opts) {
  const { cycle, maxPages, minAmount, dryRun } = opts;
  console.log(`\n  ${person.name}`);

  if (isBioguideEntity(person)) {
    console.log(`    SKIPPED: bioguide-keyed member entity — never a donor-of-record for name-matched receipts`);
    return { inserted: 0, totalAmount: 0, recipientCount: 0 };
  }
  const personTokens = nameTokens(person.name);
  if (personTokens.length < 2) {
    console.log(`    SKIPPED: "${person.name}" has fewer than two usable name tokens — cannot match safely`);
    return { inserted: 0, totalAmount: 0, recipientCount: 0 };
  }
  const anchor = personAnchor(person);
  if (!anchor.state) {
    console.log(`    SKIPPED: "${person.name}" has no state on record — receipts cannot be bound safely`);
    return { inserted: 0, totalAmount: 0, recipientCount: 0 };
  }
  if (!anchor.employers.length && !anchor.zips.length) {
    console.log(`    note: no employer or ZIP on record, so only committee lines can bind`);
  }

  let lastIndex = null;
  let lastAmount = null;
  let pageNum = 0;
  let inserted = 0;
  let skipped = 0;
  let totalAmount = 0;
  let committeeDonorLines = 0;
  const recipientTotals = new Map(); // donorId|recipientId -> { donorId, recipientId, name, total }

  while (pageNum < maxPages) {
    pageNum++;
    const payload = await fetchContributions(person.name, cycle, lastIndex, lastAmount, minAmount);
    await sleep(SLEEP_MS);

    if (!payload || !payload.results) {
      if (pageNum === 1) console.log(`    No FEC results found`);
      break;
    }

    const results = payload.results;
    if (results.length === 0) break;

    for (const c of results) {
      // Memo duplicates and asset-liquidation rows are not gifts (see _lib.js).
      if (nonContributionReason(c)) { skipped++; continue; }

      // The search is fuzzy; the binding must not be.
      if (!receiptMatchesPerson(c, personTokens, anchor)) { skipped++; continue; }

      const committeeId = c.committee_id;
      const committeeName = c.committee?.name || c.committee_name || committeeId;
      if (!committeeId) { skipped++; continue; }

      const recipientId = await findOrCreateCommittee(committeeId, committeeName);
      if (!recipientId) { skipped++; continue; }

      // Migration 277 (section 11e): a committee contributor's money goes on
      // the committee's pac row, never on the person it is named after.
      let donorId = person.id;
      if (isCommitteeContributor(c)) {
        donorId = await findOrCreateContributorCommittee(c, dryRun);
        if (!donorId) { skipped++; continue; }
        committeeDonorLines++;
        if (dryRun) console.log(`    committee contributor "${c.contributor_name}" (${c.entity_type}) -> ${donorId}, type ${donationType(c)}`);
      }
      if (donorId === recipientId) { skipped++; continue; }

      const ok = await insertContribution(c, donorId, recipientId, dryRun);
      if (ok) {
        inserted++;
        const amt = Math.abs(Number(c.contribution_receipt_amount || 0));
        totalAmount += amt;

        // Track per-donor, per-recipient totals for relationship creation
        const totalsKey = `${donorId}|${recipientId}`;
        const prev = recipientTotals.get(totalsKey) || { donorId, recipientId, name: committeeName, total: 0 };
        prev.total += amt;
        recipientTotals.set(totalsKey, prev);
      } else {
        skipped++;
      }
    }

    // Pagination
    const pagination = payload.pagination || {};
    const li = pagination.last_indexes;
    if (!li || !li.last_index) break;
    lastIndex = li.last_index;
    lastAmount = li.last_contribution_receipt_amount ?? null;

    // Progress
    if (pageNum % 5 === 0) {
      console.log(`    page ${pageNum}: ${inserted} contributions, ${fmt(totalAmount)} so far`);
    }
  }

  // Create donated_to relationships for each recipient
  for (const info of recipientTotals.values()) {
    await ensureRelationship(info.donorId, info.recipientId, info.name, info.total, dryRun);
  }

  const recipientCount = new Set(Array.from(recipientTotals.values(), (r) => r.recipientId)).size;
  console.log(`    ${inserted} contributions to ${recipientCount} recipients = ${fmt(totalAmount)}${skipped > 0 ? ` (${skipped} skipped)` : ""}${committeeDonorLines > 0 ? ` (${committeeDonorLines} from committee contributors, credited to the committee)` : ""}${dryRun ? " [DRY RUN]" : ""}`);

  return { inserted, totalAmount, recipientCount };
}


// ---------------------------------------------------------------------------
// Main — query person entities and process them.
// ---------------------------------------------------------------------------
async function main() {
  const opts = parseArgs();
  console.log("=== FEC Individual Donor Enrichment ===");
  console.log(`Cycle ${opts.cycle} | min ${fmt(opts.minAmount)} | max ${opts.maxPages} pages/person${opts.dryRun ? " | DRY RUN" : ""}`);

  let persons;

  if (opts.name) {
    // Single person by name
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, external_ids, metadata")
      .eq("type", "person")
      .ilike("name", `%${opts.name}%`);
    if (error) { console.error("DB error:", error.message); process.exit(1); }
    if (!data || data.length === 0) {
      console.error(`No person entity found matching "${opts.name}"`);
      process.exit(1);
    }
    persons = data;
    console.log(`Found ${persons.length} matching person(s)`);
  } else if (opts.top) {
    // Top N persons by existing outbound donation total
    const { data, error } = await supabase.rpc("exec_sql", {
      query: `
        SELECT e.id, e.name, e.type, e.external_ids, e.metadata, COALESCE(SUM(d.amount), 0) as total_donated
        FROM entities e
        LEFT JOIN donations d ON d.donor_id = e.id
        WHERE e.type = 'person'
        GROUP BY e.id, e.name, e.type, e.external_ids, e.metadata
        ORDER BY total_donated DESC
        LIMIT ${opts.top}
      `,
    });

    // If RPC doesn't exist, fall back to simpler query
    if (error) {
      console.log(`  RPC not available, using simple query...`);
      const { data: fallback, error: fbErr } = await supabase
        .from("entities")
        .select("id, name, type, external_ids, metadata")
        .eq("type", "person")
        .limit(opts.top);
      if (fbErr) { console.error("DB error:", fbErr.message); process.exit(1); }
      persons = fallback || [];
    } else {
      persons = data || [];
    }
    console.log(`Processing top ${persons.length} person entities`);
  } else {
    // All person entities
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, external_ids, metadata")
      .eq("type", "person");
    if (error) { console.error("DB error:", error.message); process.exit(1); }
    if (!data || data.length === 0) {
      console.error("No person entities found in database");
      process.exit(1);
    }
    persons = data;
    console.log(`Processing all ${persons.length} person entities`);
  }

  let totalInserted = 0;
  let totalAmount = 0;
  let totalRecipients = 0;
  let processedCount = 0;

  for (const person of persons) {
    processedCount++;
    if (processedCount % 10 === 0) {
      console.log(`\n--- Progress: ${processedCount}/${persons.length} persons processed ---`);
    }

    try {
      const result = await processPerson(person, opts);
      totalInserted += result.inserted;
      totalAmount += result.totalAmount;
      totalRecipients += result.recipientCount;
    } catch (err) {
      console.error(`  ERROR processing ${person.name}: ${err.message}`);
    }
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  Persons processed: ${processedCount}`);
  console.log(`  Contributions inserted: ${totalInserted}`);
  console.log(`  Unique recipients created/linked: ${totalRecipients}`);
  console.log(`  Total dollar amount: ${fmt(totalAmount)}`);

  // Refresh homepage cache
  if (!opts.dryRun && totalInserted > 0) {
    console.log("\nRefreshing homepage stats cache...");
    try {
      await refreshHomepageStatsCache();
      console.log("  Done.");
    } catch (e) {
      console.warn(`  Cache refresh failed: ${e.message}`);
    }
  }

  console.log("\nDone.");
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
}

module.exports = { donationType, isCommitteeContributor, receiptMatchesPerson, personAnchor, employersMatch,
  normalizeEmployer, nameTokens, findOrCreateContributorCommittee };
