#!/usr/bin/env node

// scripts/ingest/propublica-schedule-i.js
//
// Phase 10-T2 — ProPublica 990 Schedule I Grant Chain Ingestion
//
// Traces the flow of money BETWEEN nonprofits by parsing IRS Form 990
// Schedule I (Grants and Other Assistance to Organizations). This is the
// key data source for dark money transfer chains — a 501(c)(4) that
// spends on elections (Form 5/9) may have received its funding from
// another nonprofit via a Schedule I grant.
//
// Data pipeline:
//   1. Find dark money filers (or all nonprofits with EINs) in our DB
//   2. Fetch their filing object_ids from ProPublica Nonprofit Explorer
//   3. Download the IRS 990 XML e-file from S3
//   4. Parse Schedule I to extract grants TO other organizations
//   5. Upsert grantee entities and create "gave_money_to" relationships
//   6. Recursively follow grantee EINs to trace chains 3+ hops deep
//
// IRS 990 XML e-files:
//   https://s3.amazonaws.com/irs-form-990/{OBJECT_ID}_public.xml
//
// ProPublica Nonprofit Explorer API (for filing metadata):
//   https://projects.propublica.org/nonprofits/api/v2
//   Free, no API key required. Attribution to ProPublica required.
//
// Usage:
//   node scripts/ingest/propublica-schedule-i.js                    # dark money filers only (default)
//   node scripts/ingest/propublica-schedule-i.js --type all         # all entities with EINs
//   node scripts/ingest/propublica-schedule-i.js --hops 5           # trace 5 hops deep (default 3)
//   node scripts/ingest/propublica-schedule-i.js --limit 10         # process first 10 entities
//   node scripts/ingest/propublica-schedule-i.js --min-grant 10000  # minimum grant amount (default $5,000)
//   node scripts/ingest/propublica-schedule-i.js --dry-run           # preview without writing
//   node scripts/ingest/propublica-schedule-i.js --force             # re-process already-ingested
//   node scripts/ingest/propublica-schedule-i.js --ein 131655210     # process a single EIN
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local.

const {
  supabase, sleep, upsertEntity, upsertSource,
} = require("./_lib");
const { XMLParser } = require("fast-xml-parser");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const TYPE_FLAG = args.includes("--type") ? args[args.indexOf("--type") + 1] : "dark_money";
const MAX_HOPS = args.includes("--hops") ? parseInt(args[args.indexOf("--hops") + 1], 10) : 3;
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;
const MIN_GRANT = args.includes("--min-grant") ? parseInt(args[args.indexOf("--min-grant") + 1], 10) : 5000;
const SINGLE_EIN = args.includes("--ein") ? args[args.indexOf("--ein") + 1] : null;

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";
const IRS_S3_BASE = "https://s3.amazonaws.com/irs-form-990";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

// XML parser — configured to handle IRS 990 quirks
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // IRS XML uses nested elements; we need to preserve array structure
  // for elements that can appear multiple times (like grant records)
  isArray: (name) => {
    const arrayTags = [
      "RecipientTable",
      "GrantsOtherAsstToOrgsInUSGrp",
      "GrantOrContributionPdDurYrGrp",
      "GrntAsstBnftIntrstdPrsnGrp",
      "GrantsToOrganizationsTable",
    ];
    return arrayTags.includes(name);
  },
});

// Track entities we've already processed (by EIN) to avoid infinite loops
const processedEINs = new Set();
// Track grant chains for depth limiting
let totalGrants = 0;
let totalEntitiesCreated = 0;
let totalRelationships = 0;
let xmlFetchErrors = 0;

// ── ProPublica API helpers ──────────────────────────────────────────

async function ppFetch(path) {
  const url = `${PP_BASE}${path}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
  });
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  Rate limited by ProPublica — waiting 30 seconds...");
      await sleep(30000);
      return ppFetch(path);
    }
    throw new Error(`ProPublica ${r.status} for ${path}`);
  }
  await sleep(500); // polite pacing
  return r.json();
}

async function fetchOrgData(ein) {
  try {
    const data = await ppFetch(`/organizations/${ein}.json`);
    if (!data || !data.organization) return null;
    return {
      org: data.organization,
      filings_with_data: data.filings_with_data || [],
    };
  } catch (err) {
    console.warn(`  ProPublica org fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

// ── IRS 990 XML e-file fetching ─────────────────────────────────────

async function fetchIRS990XML(objectId) {
  // IRS 990 XML e-files are publicly available on AWS S3
  const url = `${IRS_S3_BASE}/${objectId}_public.xml`;
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database)" },
    });
    if (!r.ok) {
      if (r.status === 404) return null; // filing not e-filed
      throw new Error(`IRS S3 ${r.status} for object ${objectId}`);
    }
    return await r.text();
  } catch (err) {
    console.warn(`  IRS XML fetch failed for ${objectId}: ${err.message}`);
    xmlFetchErrors++;
    return null;
  }
}

// ── Schedule I grant extraction ─────────────────────────────────────

// IRS 990 XML schema changed across versions. Schedule I grants can
// appear under several different element names depending on the filing
// year and form version. This function handles all known variants.

function extractScheduleIGrants(xmlObj) {
  const grants = [];

  // Navigate to the return data — structure is:
  // <Return> → <ReturnData> → <IRS990ScheduleI> → grant records
  const returnData = xmlObj?.Return?.ReturnData;
  if (!returnData) return grants;

  const schedI = returnData.IRS990ScheduleI;
  if (!schedI) return grants;

  // Variant 1: RecipientTable (most common in recent filings)
  const recipientTable = schedI.RecipientTable || [];
  for (const rec of recipientTable) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 2: GrantsOtherAsstToOrgsInUSGrp (newer XML schema)
  const grantsInUS = schedI.GrantsOtherAsstToOrgsInUSGrp || [];
  for (const rec of grantsInUS) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 3: GrantOrContributionPdDurYrGrp (990-PF variant)
  const grantContrib = schedI.GrantOrContributionPdDurYrGrp || [];
  for (const rec of grantContrib) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Variant 4: Older schema — GrantsToOrganizationsTable
  const grantsToOrgs = schedI.GrantsToOrganizationsTable || [];
  for (const rec of grantsToOrgs) {
    const grant = parseGrantRecord(rec);
    if (grant) grants.push(grant);
  }

  // Also check 990-PF Part XV (grants paid)
  const schedIPF = returnData.IRS990PF;
  if (schedIPF) {
    const pfGrants = schedIPF.GrantOrContributionPdDurYrGrp || [];
    for (const rec of Array.isArray(pfGrants) ? pfGrants : [pfGrants]) {
      if (!rec) continue;
      const grant = parseGrantRecord(rec);
      if (grant) grants.push(grant);
    }
  }

  return grants;
}

function parseGrantRecord(rec) {
  if (!rec) return null;

  // Extract grantee name — multiple possible element names
  let name =
    rec.RecipientBusinessName?.BusinessNameLine1Txt ||
    rec.RecipientBusinessName?.BusinessNameLine1 ||
    rec.RecipientPersonNm ||
    rec.RecipientNameBusiness?.BusinessNameLine1Txt ||
    rec.RecipientNameBusiness?.BusinessNameLine1 ||
    // Older schema
    rec.BusinessName?.BusinessNameLine1Txt ||
    rec.BusinessName?.BusinessNameLine1 ||
    rec.Name?.BusinessNameLine1Txt ||
    rec.Name?.BusinessNameLine1 ||
    null;

  // Some older schemas put the name directly as text
  if (!name && typeof rec.RecipientBusinessName === "string") {
    name = rec.RecipientBusinessName;
  }

  if (!name) return null;

  // Clean the name
  name = String(name).trim();
  if (name.length < 2) return null;

  // Extract EIN
  let ein =
    rec.RecipientEIN ||
    rec.EINOfRecipient ||
    rec.EIN ||
    null;
  if (ein) ein = String(ein).replace(/[^0-9]/g, "");

  // Extract amount — cash grants and non-cash assistance
  const cashAmount = Number(
    rec.CashGrantAmt ||
    rec.Amt ||
    rec.AmountOfCashGrant ||
    rec.CashAmount ||
    rec.Amount ||
    0
  );
  const nonCashAmount = Number(
    rec.NonCashAssistanceAmt ||
    rec.AmountOfNonCashAssistance ||
    rec.NonCashAmount ||
    0
  );
  const totalAmount = cashAmount + nonCashAmount;

  if (totalAmount <= 0) return null;

  // Extract purpose
  const purpose =
    rec.PurposeOfGrantTxt ||
    rec.PurposeOfGrant ||
    rec.DescriptionOfAmountTxt ||
    rec.Description ||
    null;

  // Extract IRC section
  const ircSection =
    rec.IRCSectionDesc ||
    rec.IRCSection ||
    rec.RecipientFoundationStatusTxt ||
    null;

  // Extract address (state)
  const state =
    rec.USAddress?.StateAbbreviationCd ||
    rec.RecipientUSAddress?.StateAbbreviationCd ||
    rec.AddressUS?.State ||
    null;

  return {
    name,
    ein,
    amount: totalAmount,
    cashAmount,
    nonCashAmount,
    purpose: purpose ? String(purpose).trim() : null,
    ircSection: ircSection ? String(ircSection).trim() : null,
    state: state ? String(state).trim() : null,
  };
}

// Extract the tax year from the XML return header
function extractTaxYear(xmlObj) {
  const header = xmlObj?.Return?.ReturnHeader;
  if (!header) return null;
  return (
    header.TaxYr ||
    header.TaxYear ||
    header.TaxPeriodEndDt?.slice(0, 4) ||
    null
  );
}

// Extract the filer name and EIN from the return header
function extractFilerInfo(xmlObj) {
  const header = xmlObj?.Return?.ReturnHeader;
  if (!header) return { name: null, ein: null };
  const filer = header.Filer || {};
  return {
    name: filer.BusinessName?.BusinessNameLine1Txt ||
          filer.BusinessName?.BusinessNameLine1 ||
          filer.Name?.BusinessNameLine1Txt ||
          null,
    ein: filer.EIN || null,
  };
}

// ── Main processing ─────────────────────────────────────────────────

async function processEntity(entity, hopDepth) {
  const meta = entity.metadata || {};
  const ein = meta.ein || (entity.external_ids || {}).ein;

  if (!ein) {
    console.log("  No EIN — skipping");
    return [];
  }

  const einClean = String(ein).replace(/[^0-9]/g, "");
  if (processedEINs.has(einClean)) {
    console.log("  Already processed this EIN — skipping (cycle prevention)");
    return [];
  }
  processedEINs.add(einClean);

  // Check if already ingested (unless --force)
  if (meta.schedule_i_ingested && !FORCE) {
    console.log("  Schedule I already ingested — skipping (use --force to re-process)");
    return [];
  }

  // 1. Get filing metadata from ProPublica
  console.log(`  Fetching ProPublica data for EIN ${einClean}...`);
  const orgData = await fetchOrgData(einClean);
  if (!orgData) {
    console.log("  Not found on ProPublica");
    return [];
  }

  const filings = orgData.filings_with_data;
  if (filings.length === 0) {
    console.log("  No filings with data");
    return [];
  }

  // 2. Try recent filings (most recent first) until we find one with Schedule I
  let allGrants = [];
  let successfulTaxYear = null;
  let successfulObjectId = null;

  // Check up to 3 most recent filings
  const filingsToCheck = filings.slice(0, 3);
  for (const filing of filingsToCheck) {
    const objectId = filing.object_id;
    if (!objectId) continue;

    console.log(`  Fetching IRS XML for object ${objectId} (tax year ${filing.tax_prd_yr || "?"})...`);
    const xmlText = await fetchIRS990XML(objectId);
    if (!xmlText) {
      console.log("    XML not available (not e-filed or S3 404)");
      continue;
    }

    // 3. Parse the XML
    let xmlObj;
    try {
      xmlObj = xmlParser.parse(xmlText);
    } catch (err) {
      console.warn(`    XML parse error: ${err.message}`);
      continue;
    }

    // 4. Extract Schedule I grants
    const grants = extractScheduleIGrants(xmlObj);
    const taxYear = extractTaxYear(xmlObj) || filing.tax_prd_yr;

    if (grants.length === 0) {
      console.log(`    No Schedule I grants found in tax year ${taxYear || "?"}`);
      continue;
    }

    // Filter by minimum amount
    const significantGrants = grants.filter(g => g.amount >= MIN_GRANT);
    console.log(`    Found ${grants.length} grants (${significantGrants.length} >= ${fmt(MIN_GRANT)})`);

    allGrants = significantGrants;
    successfulTaxYear = taxYear;
    successfulObjectId = objectId;
    break; // Use the first filing that has Schedule I data
  }

  if (allGrants.length === 0) {
    console.log("  No significant Schedule I grants found in recent filings");
    // Still mark as processed so we don't re-check
    if (!DRY_RUN) {
      await supabase.from("entities").update({
        metadata: { ...meta, schedule_i_ingested: true, schedule_i_date: new Date().toISOString().slice(0, 10), schedule_i_grants: 0 },
      }).eq("id", entity.id);
    }
    return [];
  }

  // 5. Process each grant
  const granteeEINs = []; // EINs to follow for chain tracing

  for (const grant of allGrants) {
    totalGrants++;
    console.log(`    Grant: ${fmt(grant.amount)} → ${grant.name}${grant.ein ? ` (EIN ${grant.ein})` : ""}`);

    if (DRY_RUN) continue;

    // Upsert the grantee entity
    const internalKey = grant.ein
      ? `irs990_ein_${grant.ein}`
      : `irs990_grantee_${grant.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;

    const granteeType = classifyGrantee(grant.name, grant.ircSection);
    const granteeId = await upsertEntity({
      name: grant.name,
      type: granteeType,
      description: grant.purpose
        ? `${grant.ircSection || "Nonprofit"} organization. Received ${fmt(grant.amount)} grant in ${successfulTaxYear || "recent year"}. Purpose: ${grant.purpose}`
        : `${grant.ircSection || "Nonprofit"} organization. Received ${fmt(grant.amount)} grant in ${successfulTaxYear || "recent year"}.`,
      internal_key: internalKey,
      metadata: {
        ...(grant.ein ? { ein: grant.ein } : {}),
        ...(grant.ircSection ? { irc_section: grant.ircSection } : {}),
        ...(grant.state ? { state: grant.state } : {}),
      },
      external_ids: {
        ...(grant.ein ? { ein: grant.ein } : {}),
      },
    });

    if (!granteeId) {
      console.warn(`    Could not create/find grantee entity for "${grant.name}"`);
      continue;
    }

    totalEntitiesCreated++;

    // Create the relationship: grantor gave_money_to grantee
    // Using gave_money_to because it's already in the CHECK constraint
    // and follows the natural direction of money flow.
    const sourceUrl = `https://projects.propublica.org/nonprofits/organizations/${einClean}`;
    const { data: existingRel } = await supabase
      .from("relationships")
      .select("id")
      .eq("source_entity_id", entity.id)
      .eq("target_entity_id", granteeId)
      .eq("relationship_type", "gave_money_to")
      .limit(1);

    if (!existingRel || existingRel.length === 0) {
      const relRow = {
        source_entity_id: entity.id,
        target_entity_id: granteeId,
        relationship_type: "gave_money_to",
        description: `IRS 990 Schedule I grant of ${fmt(grant.amount)} (tax year ${successfulTaxYear || "unknown"})${grant.purpose ? `. Purpose: ${grant.purpose}` : ""}`,
        source_url: sourceUrl,
        date: successfulTaxYear ? `${successfulTaxYear}-12-31` : null,
        metadata: {
          source_type: "irs_990_schedule_i",
          tax_year: successfulTaxYear,
          amount: grant.amount,
          cash_amount: grant.cashAmount,
          non_cash_amount: grant.nonCashAmount,
          grantee_ein: grant.ein,
          grantee_irc_section: grant.ircSection,
          purpose: grant.purpose,
          irs_object_id: successfulObjectId,
        },
      };
      const { error: relErr } = await supabase
        .from("relationships")
        .insert(relRow);
      if (relErr) {
        console.warn(`    Relationship insert error: ${relErr.message}`);
      } else {
        totalRelationships++;
      }
    } else {
      console.log("      Relationship already exists — skipping");
    }

    // Queue this grantee for chain tracing if it has an EIN
    if (grant.ein && hopDepth < MAX_HOPS) {
      granteeEINs.push({ ein: grant.ein, entityId: granteeId, name: grant.name });
    }
  }

  // Mark entity as Schedule I ingested
  if (!DRY_RUN) {
    await supabase.from("entities").update({
      metadata: {
        ...meta,
        schedule_i_ingested: true,
        schedule_i_date: new Date().toISOString().slice(0, 10),
        schedule_i_grants: allGrants.length,
        schedule_i_total: allGrants.reduce((s, g) => s + g.amount, 0),
        schedule_i_tax_year: successfulTaxYear,
      },
    }).eq("id", entity.id);

    // Source citation
    await upsertSource({
      title: `IRS Form 990 Schedule I: ${entity.name} (${successfulTaxYear || "recent"})`,
      url: `https://projects.propublica.org/nonprofits/organizations/${einClean}`,
      publication: "ProPublica Nonprofit Explorer / IRS Form 990 e-file",
      date: successfulTaxYear ? `${successfulTaxYear}-12-31` : null,
      type: "filing",
    });
  }

  return granteeEINs;
}

// Classify a grantee entity type based on name and IRC section
function classifyGrantee(name, ircSection) {
  const upper = (name || "").toUpperCase();
  // PAC patterns
  if (/\bPAC\b/.test(upper) && !/PAC(IFIC|HECO|KARD)/.test(upper)) return "pac";
  if (/POLITICAL ACTION/.test(upper)) return "pac";
  if (/VICTORY FUND/.test(upper)) return "pac";
  // Think tank patterns
  if (/INSTITUTE\b/.test(upper) || /\bPOLICY\b/.test(upper)) return "think_tank";
  if (/HERITAGE|CATO|BROOKINGS|HOOVER|MANHATTAN/.test(upper)) return "think_tank";
  // Default to organization for nonprofits
  return "organization";
}

// ── Chain tracing ───────────────────────────────────────────────────

async function traceChain(grantees, hopDepth) {
  if (grantees.length === 0 || hopDepth >= MAX_HOPS) return;

  console.log(`\n${"  ".repeat(hopDepth)}── Chain hop ${hopDepth + 1} (${grantees.length} grantees to trace) ──`);

  for (const grantee of grantees) {
    if (processedEINs.has(grantee.ein)) {
      console.log(`${"  ".repeat(hopDepth + 1)}[${grantee.name}] Already processed — skipping`);
      continue;
    }

    console.log(`${"  ".repeat(hopDepth + 1)}[${grantee.name}] Tracing downstream grants (hop ${hopDepth + 1})...`);

    // Fetch the grantee entity from DB (it was just upserted)
    const { data: entity } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .eq("id", grantee.entityId)
      .maybeSingle();

    if (!entity) continue;

    const nextGrantees = await processEntity(entity, hopDepth + 1);
    await traceChain(nextGrantees, hopDepth + 1);
  }
}

// ── Entry point ─────────────────────────────────────────────────────

async function main() {
  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  ProPublica 990 Schedule I — Grant Chain Ingestion      ║");
  console.log("║  Phase 10-T2                                           ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log(`  Started: ${new Date().toISOString()}`);
  console.log(`  Entity scope: ${TYPE_FLAG}`);
  console.log(`  Max chain depth: ${MAX_HOPS} hops`);
  console.log(`  Min grant amount: ${fmt(MIN_GRANT)}`);
  if (DRY_RUN) console.log("  Mode: --dry-run (preview only)");
  if (FORCE) console.log("  Mode: --force (re-processing all)");
  if (SINGLE_EIN) console.log(`  Single EIN: ${SINGLE_EIN}`);
  if (LIMIT) console.log(`  Limit: ${LIMIT}`);
  console.log();

  let entities;

  if (SINGLE_EIN) {
    // Process a single EIN
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .or(`metadata->>ein.eq.${SINGLE_EIN},external_ids->>ein.eq.${SINGLE_EIN}`)
      .limit(1);
    if (error) throw error;
    entities = data || [];
    if (entities.length === 0) {
      console.log(`No entity found with EIN ${SINGLE_EIN}`);
      return;
    }
  } else if (TYPE_FLAG === "dark_money") {
    // Default: only dark money filers
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .eq("metadata->>dark_money_filer", "true")
      .order("name");
    if (error) throw error;
    entities = (data || []).filter(e => {
      const m = e.metadata || {};
      return m.ein || (e.external_ids || {}).ein;
    });
  } else {
    // All entities with EINs
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .not("metadata->>ein", "is", null)
      .order("name");
    if (error) throw error;
    entities = data || [];
  }

  if (LIMIT) entities = entities.slice(0, LIMIT);

  console.log(`Found ${entities.length} entities to process\n`);

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    console.log(`\n[${i + 1}/${entities.length}] ${entity.name} (${entity.type})`);

    const grantees = await processEntity(entity, 0);

    // Trace the chain downstream
    if (grantees.length > 0) {
      await traceChain(grantees, 1);
    }

    // Polite pacing between entities
    await sleep(1000);
  }

  // Summary
  console.log("\n" + "─".repeat(60));
  console.log("SUMMARY");
  console.log("─".repeat(60));
  console.log(`  Entities processed: ${processedEINs.size}`);
  console.log(`  Schedule I grants found: ${totalGrants}`);
  console.log(`  Grantee entities created/updated: ${totalEntitiesCreated}`);
  console.log(`  Relationships created: ${totalRelationships}`);
  console.log(`  XML fetch errors: ${xmlFetchErrors}`);
  console.log(`  Chain depth limit: ${MAX_HOPS} hops`);
  console.log(`  Finished: ${new Date().toISOString()}`);
  console.log("─".repeat(60));
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
