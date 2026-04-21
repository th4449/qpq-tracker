// scripts/ingest/opencorporates.js
// Enriches existing entities in the QPQ Tracker database with corporate
// registration data from the OpenCorporates API.
//
// For each entity of type "organization" (and optionally "pac"), this script:
//   1. Searches OpenCorporates for a matching company by name
//   2. Fetches full company details (jurisdiction, status, incorporation date)
//   3. Fetches officers/directors and creates person entities + relationships
//   4. Stores corporate registration metadata on the entity
//
// OpenCorporates API docs: https://api.opencorporates.com/documentation/API-Reference
// Plan: Open_data (10,000 calls/day, 50,000 calls/month)
//
// Run:  node scripts/ingest/opencorporates.js
//
// Requires: OPENCORPORATES_API_TOKEN in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship,
} = require("./_lib");

const OC_BASE = "https://api.opencorporates.com/v0.4";
const OC_TOKEN = requireEnv("OPENCORPORATES_API_TOKEN");

// Track API usage to stay within rate limits
let apiCalls = 0;

async function oc(path, params = {}) {
  const url = new URL(`${OC_BASE}${path}`);
  url.searchParams.set("api_token", OC_TOKEN);
  for (const [k, v] of Object.entries(params)) {
    if (v != null) url.searchParams.set(k, String(v));
  }
  apiCalls++;
  if (apiCalls % 100 === 0) {
    console.log(`  [API calls so far: ${apiCalls}]`);
  }
  const r = await fetch(url);
  if (r.status === 429) {
    console.warn("  Rate limited — waiting 60 seconds...");
    await sleep(60000);
    return oc(path, params); // Retry once
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`OpenCorporates ${r.status} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(200); // Polite pacing (~5 req/sec)
  return r.json();
}

// Search for a company by name. Returns the best match or null.
async function searchCompany(name, jurisdictionCode) {
  const params = { q: name, per_page: 5 };
  if (jurisdictionCode) params.jurisdiction_code = jurisdictionCode;
  try {
    const data = await oc("/companies/search", params);
    const companies = data?.results?.companies ?? [];
    if (companies.length === 0) return null;

    // Try exact match first, then best fuzzy
    const exact = companies.find(
      (c) => c.company?.name?.toUpperCase() === name.toUpperCase()
    );
    return exact?.company ?? companies[0]?.company ?? null;
  } catch (err) {
    console.warn(`  Search failed for "${name}": ${err.message}`);
    return null;
  }
}

// Fetch full company details by jurisdiction and company number
async function getCompany(jurisdictionCode, companyNumber) {
  try {
    const data = await oc(`/companies/${jurisdictionCode}/${companyNumber}`);
    return data?.results?.company ?? null;
  } catch (err) {
    console.warn(`  Get company failed for ${jurisdictionCode}/${companyNumber}: ${err.message}`);
    return null;
  }
}

// Track whether officers endpoint works on this plan.
// The Open_data plan may not include it — if we get 3 consecutive 404s
// we disable all further officer fetches to save API quota.
let officersAvailable = true;
let officerFailCount = 0;

// Fetch officers for a company
async function getOfficers(jurisdictionCode, companyNumber) {
  if (!officersAvailable) return [];
  try {
    const data = await oc(`/companies/${jurisdictionCode}/${companyNumber}/officers`, { per_page: 30 });
    officerFailCount = 0; // Reset on success
    return data?.results?.officers ?? [];
  } catch (err) {
    officerFailCount++;
    if (officerFailCount >= 3) {
      console.warn(`  Officers endpoint returned errors 3 times in a row — disabling officer fetches.`);
      console.warn(`  (Your OpenCorporates plan may not include officer data.)`);
      officersAvailable = false;
    }
    return [];
  }
}

// Cache search results by name so duplicate entities (e.g. 100+ "ACTBLUE"
// rows) don't each burn API calls searching for the same company.
const searchCache = new Map(); // name -> { company, fullCompany } | null

// Process a single entity: search, enrich, optionally fetch officers
async function processEntity(entity) {
  const name = entity.name;
  const existingMeta = (entity.metadata ?? {});

  // Skip if already enriched with OpenCorporates data
  if (existingMeta.opencorporates_url) {
    return { enriched: false, officers: 0, skippedReason: "already enriched" };
  }

  // Normalize the name for cache lookup (uppercase, trimmed)
  const cacheKey = name.toUpperCase().trim();

  let company, fullCompany;

  if (searchCache.has(cacheKey)) {
    const cached = searchCache.get(cacheKey);
    if (!cached) {
      // We already searched and found nothing for this name
      return { enriched: false, officers: 0, skippedReason: "no match (cached)" };
    }
    company = cached.company;
    fullCompany = cached.fullCompany;
  } else {
    // Search OpenCorporates — prefer US jurisdictions for US-focused entities
    company = await searchCompany(name, "us");
    if (!company) {
      company = await searchCompany(name); // Global search fallback
    }
    if (!company) {
      searchCache.set(cacheKey, null);
      console.log(`  No OpenCorporates match for "${name}"`);
      return { enriched: false, officers: 0 };
    }

    // Fetch full details
    fullCompany = await getCompany(company.jurisdiction_code, company.company_number);
    if (!fullCompany) {
      searchCache.set(cacheKey, null);
      return { enriched: false, officers: 0 };
    }

    // Cache the result so duplicates reuse it
    searchCache.set(cacheKey, { company, fullCompany });
    console.log(`  Matched: ${company.name} (${company.jurisdiction_code}/${company.company_number})`);
  }

  // Build enrichment metadata
  const enrichment = {
    ...existingMeta,
    opencorporates_url: fullCompany.opencorporates_url,
    oc_company_number: fullCompany.company_number,
    oc_jurisdiction: fullCompany.jurisdiction_code,
    oc_incorporation_date: fullCompany.incorporation_date,
    oc_dissolution_date: fullCompany.dissolution_date,
    oc_company_type: fullCompany.company_type,
    oc_registry_url: fullCompany.registry_url,
    oc_status: fullCompany.current_status,
    oc_agent_name: fullCompany.agent_name,
    oc_agent_address: fullCompany.agent_address,
    oc_registered_address: fullCompany.registered_address_in_full,
    oc_previous_names: (fullCompany.previous_names ?? []).map((p) => p.company_name).filter(Boolean),
  };

  // Update entity metadata in Supabase
  const { error: updateErr } = await supabase
    .from("entities")
    .update({ metadata: enrichment })
    .eq("id", entity.id);
  if (updateErr) {
    console.warn(`  Metadata update failed for ${name}: ${updateErr.message}`);
    return { enriched: false, officers: 0 };
  }

  // Fetch and ingest officers (skip if the endpoint isn't available on this plan)
  let officerCount = 0;
  if (officersAvailable) {
    const officers = await getOfficers(fullCompany.jurisdiction_code, fullCompany.company_number);
    if (officers.length === 0 && officersAvailable) {
      // The getOfficers function catches errors and returns [].
      // After a few 404s, assume officers aren't on this plan.
    }

    for (const o of officers) {
      const officer = o.officer;
      if (!officer?.name) continue;

      const officerKey = `oc_officer_${officer.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
      const officerType = (officer.position ?? "").toLowerCase().includes("agent") ? "organization" : "person";

      const officerId = await upsertEntity({
        name: officer.name,
        type: officerType,
        description: officer.position ? `${officer.position} at ${name}` : `Officer at ${name}`,
        internal_key: officerKey,
        metadata: {
          oc_position: officer.position,
          oc_start_date: officer.start_date,
          oc_end_date: officer.end_date,
          oc_officer_uid: officer.uid,
        },
      });

      await upsertRelationship({
        source_entity_id: officerId,
        target_entity_id: entity.id,
        relationship_type: "worked_for",
        description: officer.position
          ? `${officer.position}${officer.start_date ? ` (from ${officer.start_date})` : ""}${officer.end_date ? ` to ${officer.end_date}` : ""}`
          : `Officer`,
        date: officer.start_date ?? null,
        source_url: fullCompany.opencorporates_url,
      });

      officerCount++;
    }
  }

  return { enriched: true, officers: officerCount };
}

async function main() {
  console.log("=== OpenCorporates Enrichment ===\n");

  // Fetch all organization entities (and optionally pac entities)
  const { data: entities, error } = await supabase
    .from("entities")
    .select("id, name, type, metadata")
    .in("type", ["organization"])
    .order("name");

  if (error) {
    console.error("Failed to fetch entities:", error.message);
    process.exit(1);
  }

  console.log(`Found ${entities.length} organization entities to process\n`);

  let totalEnriched = 0;
  let totalOfficers = 0;
  let totalSkipped = 0;

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    console.log(`[${i + 1}/${entities.length}] ${entity.name}`);

    const result = await processEntity(entity);
    if (result.enriched) {
      totalEnriched++;
      totalOfficers += result.officers;
    } else {
      totalSkipped++;
    }

    // Check rate limit budget (leave 20% buffer)
    if (apiCalls > 8000) {
      console.warn("\nApproaching daily API limit (8000/10000). Stopping.");
      break;
    }
  }

  console.log("\n--- Summary ---");
  console.log(`Entities enriched: ${totalEnriched}`);
  console.log(`Officers imported: ${totalOfficers}`);
  console.log(`Entities skipped (no match or already enriched): ${totalSkipped}`);
  console.log(`Total API calls: ${apiCalls}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
