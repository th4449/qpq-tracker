#!/usr/bin/env node

// scripts/ingest/usa-spending.js
// Ingests federal contract and grant data from the USASpending.gov API.
//
// SUPERSEDED for tracked contractors by scripts/ingest/usa-spending-actions.js,
// which keys on USASpending's recipient id and stores per-fiscal-year totals
// and individual contract actions. This script stores one row per base award
// with its lifetime obligation total. Keep it for one-off lookups only.
//
// The USASpending API is completely open and keyless — no authentication
// required. This script fetches awards (contracts, grants, loans, direct
// payments) and links them to existing entities in the QPQ Tracker database
// when recipient names match.
//
// Usage:
//   node scripts/ingest/usa-spending.js                    # Default: top awards to tracked entities
//   node scripts/ingest/usa-spending.js --type contracts    # Only contracts
//   node scripts/ingest/usa-spending.js --type grants       # Only grants
//   node scripts/ingest/usa-spending.js --agency DOD        # Filter by agency (DOD, NASA, etc.)
//   node scripts/ingest/usa-spending.js --year 2024         # Filter by fiscal year
//   node scripts/ingest/usa-spending.js --recipient "Palantir"  # Search specific recipient
//   node scripts/ingest/usa-spending.js --seed              # Seed with known federal contractors
//   node scripts/ingest/usa-spending.js --dry-run           # Preview without writing to DB
//
// Data source: https://api.usaspending.gov
// No API key required.

const {
  supabase, sleep, upsertEntity, upsertRelationship,
} = require("./_lib");

const API_BASE = "https://api.usaspending.gov/api/v2";

// Award type codes for the USASpending API
// IMPORTANT: The API requires award_type_codes from only ONE group per request.
// You cannot mix contracts with grants, loans, etc. in a single call.
const AWARD_TYPE_GROUPS = {
  contracts: ["A", "B", "C", "D"],
  grants: ["02", "03", "04", "05"],
  loans: ["07", "08"],
  direct_payments: ["06", "10"],
};

// Map CLI --type flag to which groups to query
const TYPE_TO_GROUPS = {
  contracts: ["contracts"],
  grants: ["grants"],
  loans: ["loans"],
  direct_payments: ["direct_payments"],
  all: ["contracts", "grants"],  // Most relevant: contracts and grants
};

// Known major federal contractors and grant recipients to seed
const SEED_RECIPIENTS = [
  // Defense / Tech
  { name: "Palantir Technologies", sectors: ["defense", "tech_ai"] },
  { name: "Anduril Industries", sectors: ["defense", "tech_ai"] },
  { name: "Lockheed Martin", sectors: ["defense"] },
  { name: "Raytheon", sectors: ["defense"] },
  { name: "RTX Corporation", sectors: ["defense"] },
  { name: "Northrop Grumman", sectors: ["defense"] },
  { name: "General Dynamics", sectors: ["defense"] },
  { name: "Boeing", sectors: ["defense"] },
  { name: "L3Harris Technologies", sectors: ["defense"] },
  { name: "BAE Systems", sectors: ["defense"] },
  { name: "Leidos", sectors: ["defense", "tech_ai"] },
  { name: "Booz Allen Hamilton", sectors: ["defense", "tech_ai"] },
  // Tech
  { name: "SpaceX", sectors: ["defense", "tech_ai"] },
  { name: "Amazon Web Services Inc", sectors: ["tech_ai"] },
  { name: "Microsoft", sectors: ["tech_ai"] },
  { name: "Google", sectors: ["tech_ai"] },
  { name: "Oracle", sectors: ["tech_ai"] },
  { name: "IBM", sectors: ["tech_ai"] },
  // Pharma
  { name: "Pfizer", sectors: ["pharma"] },
  { name: "Johnson & Johnson", sectors: ["pharma"] },
  { name: "Moderna", sectors: ["pharma"] },
  { name: "Merck", sectors: ["pharma"] },
  // Energy
  { name: "Halliburton", sectors: ["energy"] },
  { name: "ExxonMobil", sectors: ["energy"] },
  { name: "Chevron", sectors: ["energy"] },
];

// Agency abbreviation to toptier agency name mapping
const AGENCY_MAP = {
  DOD: "Department of Defense",
  NASA: "National Aeronautics and Space Administration",
  HHS: "Department of Health and Human Services",
  DOE: "Department of Energy",
  DHS: "Department of Homeland Security",
  VA: "Department of Veterans Affairs",
  DOJ: "Department of Justice",
  DOT: "Department of Transportation",
  USAID: "U.S. Agency for International Development",
  EPA: "Environmental Protection Agency",
  DOC: "Department of Commerce",
  DOI: "Department of the Interior",
  USDA: "Department of Agriculture",
  ED: "Department of Education",
  HUD: "Department of Housing and Urban Development",
  STATE: "Department of State",
  TREAS: "Department of the Treasury",
  SSA: "Social Security Administration",
  SBA: "Small Business Administration",
  GSA: "General Services Administration",
};

const fmtDollar = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(n);

// Fetch awards for a single award type group
async function fetchAwardGroup(recipientName, awardTypeCodes, options = {}) {
  const { fiscalYear, limit = 15 } = options;

  // Use the full name as a single search term for precise matching.
  // The API searches across recipient name, UEI, and DUNS.
  const searchTerms = [recipientName];

  const body = {
    subawards: false,
    limit,
    page: 1,
    sort: "Award Amount",
    order: "desc",
    filters: {
      award_type_codes: awardTypeCodes,
      recipient_search_text: searchTerms,
      ...(fiscalYear
        ? { time_period: [{ start_date: `${fiscalYear - 1}-10-01`, end_date: `${fiscalYear}-09-30` }] }
        : {}),
    },
    // Only use field names confirmed in the API contract
    fields: [
      "Award ID",
      "Recipient Name",
      "Award Amount",
      "Description",
      "Start Date",
      "End Date",
      "Awarding Agency",
      "Awarding Sub Agency",
      "Award Type",
      "Funding Agency",
    ],
  };

  try {
    const res = await fetch(`${API_BASE}/search/spending_by_award/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(`  USASpending API error (${res.status}) for [${searchTerms.join(", ")}] (${awardTypeCodes.join(",")}):`);
      console.error(`    ${text.slice(0, 300)}`);
      return [];
    }

    const data = await res.json();
    return data.results || [];
  } catch (err) {
    console.error(`  Fetch error for ${recipientName}: ${err.message}`);
    return [];
  }
}

// Search for awards by recipient name across multiple award type groups
// The API requires each group (contracts, grants, etc.) to be queried separately.
async function searchAwards(recipientName, options = {}) {
  const { groups = ["contracts", "grants"], fiscalYear, limit = 15 } = options;

  let allResults = [];
  for (const group of groups) {
    const codes = AWARD_TYPE_GROUPS[group];
    if (!codes) continue;
    const results = await fetchAwardGroup(recipientName, codes, { fiscalYear, limit });
    allResults = allResults.concat(results);
    if (results.length > 0) await sleep(200); // Brief pause between group requests
  }

  // Filter results to only include awards where the recipient name actually
  // contains the search term. The API does fuzzy matching so "Anduril Industries"
  // can return Huntington Ingalls shipbuilding contracts, etc.
  const nameLower = recipientName.toLowerCase();
  // Extract the most distinctive word (longest, excluding common words)
  const skipWords = new Set(["the", "inc", "llc", "corp", "corporation", "company", "companies", "group", "technologies", "services", "systems", "industries"]);
  const distinctWords = recipientName.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !skipWords.has(w));

  allResults = allResults.filter((r) => {
    const rName = (r["Recipient Name"] || "").toLowerCase();
    // Accept if the recipient name contains any distinctive word from our search
    return distinctWords.some((w) => rName.includes(w));
  });

  // Sort combined results by award amount descending
  allResults.sort((a, b) => Math.abs(Number(b["Award Amount"] || 0)) - Math.abs(Number(a["Award Amount"] || 0)));

  return allResults;
}

// Find or create an entity in the database
async function findOrCreateRecipient(name, sectors) {
  // Only ever attach awards to an organization. An unfiltered ilike here is
  // how "Lockheed Martin" matched "Lockheed Martin Employees PAC" and left
  // $286B of federal awards on a political committee (fixed in migration
  // 149). Prefer an exact name match, then a contains match, orgs only.
  const { data: exact } = await supabase
    .from("entities")
    .select("id, name, sectors")
    .eq("type", "organization")
    .ilike("name", name)
    .limit(1);
  const { data: existing } = exact && exact.length > 0
    ? { data: exact }
    : await supabase
        .from("entities")
        .select("id, name, sectors")
        .eq("type", "organization")
        .ilike("name", `%${name}%`)
        .limit(1);

  if (existing && existing.length > 0) {
    // Update sectors if needed
    const entity = existing[0];
    const currentSectors = entity.sectors || [];
    const newSectors = Array.from(new Set([...currentSectors, ...sectors]));
    if (newSectors.length > currentSectors.length) {
      await supabase.from("entities").update({ sectors: newSectors }).eq("id", entity.id);
    }
    return entity.id;
  }

  // Create new entity via upsertEntity
  const entityId = await upsertEntity({
    name,
    type: "organization",
    description: `Federal government contractor/grantee. Data from USASpending.gov.`,
    internal_key: `usaspending_${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
    sectors,
  });

  return entityId;
}

// Find or create a government agency entity
async function findOrCreateAgency(agencyName) {
  const { data: existing } = await supabase
    .from("entities")
    .select("id")
    .ilike("name", `%${agencyName}%`)
    .eq("type", "government_body")
    .limit(1);

  if (existing && existing.length > 0) return existing[0].id;

  const entityId = await upsertEntity({
    name: agencyName,
    type: "government_body",
    description: `Federal agency. Data from USASpending.gov.`,
    internal_key: `agency_${agencyName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
    sectors: [],
  });

  return entityId;
}

// Store an award in the government_contracts table.
// Federal contracts are NOT donations and live in their own table since
// migration 013_government_contracts. Writing them to the donations table
// will fail because donations.type CHECK no longer allows 'government_contract'.
async function upsertAward(recipientEntityId, agencyEntityId, award) {
  const amount = Math.abs(Number(award["Award Amount"] || 0));
  if (amount <= 0) return;

  const description = (award["Description"] || "").slice(0, 500);
  const sourceUrl = award["Award ID"]
    ? `https://www.usaspending.gov/award/${encodeURIComponent(award["Award ID"])}`
    : "https://www.usaspending.gov";

  // Build the row. The unique index on award_id (where award_id is not null)
  // dedupes naturally on re-runs.
  const row = {
    agency_id: agencyEntityId,
    recipient_id: recipientEntityId,
    amount,
    award_date: award["Start Date"] || null,
    end_date: award["End Date"] || null,
    award_id: award["Award ID"] || null,
    award_type: award["Award Type"] || null,
    description,
    funding_agency: award["Funding Agency"] || null,
    source_url: sourceUrl,
    metadata: {
      source: "usaspending",
    },
  };

  const { error } = await supabase.from("government_contracts").insert(row);

  if (error && !error.message.includes("duplicate")) {
    console.error(`  Contract insert error: ${error.message}`);
  }
}

// Main ingestion function
async function main() {
  const args = process.argv.slice(2);
  const typeArg = args.includes("--type") ? args[args.indexOf("--type") + 1] : "all";
  const agencyArg = args.includes("--agency") ? args[args.indexOf("--agency") + 1] : null;
  const yearArg = args.includes("--year") ? parseInt(args[args.indexOf("--year") + 1], 10) : null;
  const recipientArg = args.includes("--recipient") ? args[args.indexOf("--recipient") + 1] : null;
  const seedMode = args.includes("--seed");
  const dryRun = args.includes("--dry-run");

  const groups = TYPE_TO_GROUPS[typeArg] || TYPE_TO_GROUPS.all;

  console.log("=== USASpending.gov Federal Awards Ingestion ===");
  console.log(`  Type filter: ${typeArg}`);
  console.log(`  Agency filter: ${agencyArg || "all"}`);
  console.log(`  Fiscal year: ${yearArg || "all"}`);
  console.log(`  Seed mode: ${seedMode}`);
  console.log(`  Dry run: ${dryRun}`);
  console.log();

  // Build recipient list
  let recipients;
  if (seedMode) {
    recipients = SEED_RECIPIENTS;
  } else if (recipientArg) {
    recipients = [{ name: recipientArg, sectors: [] }];
  } else {
    // Default: search for all tracked entities that are organizations
    const { data: trackedOrgs } = await supabase
      .from("entities")
      .select("name, sectors")
      .eq("type", "organization")
      .limit(100);

    recipients = (trackedOrgs || []).map((o) => ({
      name: o.name,
      sectors: o.sectors || [],
    }));

    if (recipients.length === 0) {
      console.log("No tracked organizations found. Use --seed to seed with known contractors.");
      return;
    }
  }

  console.log(`Searching ${recipients.length} recipients for federal awards...\n`);

  let totalAwards = 0;
  let totalAmount = 0;

  for (const recipient of recipients) {
    console.log(`Searching: ${recipient.name}`);

    const awards = await searchAwards(recipient.name, {
      groups,
      fiscalYear: yearArg,
      limit: 15,
    });

    if (awards.length === 0) {
      console.log(`  No awards found\n`);
      await sleep(300);
      continue;
    }

    console.log(`  Found ${awards.length} awards`);

    if (dryRun) {
      for (const a of awards.slice(0, 5)) {
        const amt = Number(a["Award Amount"] || 0);
        console.log(`    ${a["Award Type"]} | ${fmtDollar(amt)} | ${a["Awarding Agency"]} | ${(a["Description"] || "").slice(0, 60)}`);
      }
      console.log();
      await sleep(300);
      continue;
    }

    // Find or create the recipient entity
    const entityId = await findOrCreateRecipient(recipient.name, recipient.sectors);

    if (!entityId) {
      console.log(`  Skipping — could not create entity\n`);
      continue;
    }

    let recipientTotal = 0;

    for (const award of awards) {
      const agencyName = award["Awarding Agency"] || award["Funding Agency"];
      if (!agencyName) continue;

      const agencyId = await findOrCreateAgency(agencyName);
      if (!agencyId) continue;

      await upsertAward(entityId, agencyId, award);

      // Create a relationship between recipient and agency
      try {
        await upsertRelationship({
          source_entity_id: entityId,
          target_entity_id: agencyId,
          relationship_type: "contracted_with",
          description: `${recipient.name} received ${award["Award Type"] || "award"} from ${agencyName}`,
          source_url: "https://www.usaspending.gov",
        });
      } catch {
        // Silently ignore — relationship may already exist
      }

      const amt = Math.abs(Number(award["Award Amount"] || 0));
      recipientTotal += amt;
      totalAwards++;
      totalAmount += amt;
    }

    console.log(`  Ingested ${awards.length} awards totaling ${fmtDollar(recipientTotal)}\n`);

    await sleep(500);
  }

  console.log("=== Summary ===");
  console.log(`  Total awards ingested: ${totalAwards}`);
  console.log(`  Total dollar value: ${fmtDollar(totalAmount)}`);
  console.log("  Done!");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
