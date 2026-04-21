// scripts/ingest/propublica-990.js
// Enriches think tank entities with detailed IRS Form 990 data from
// ProPublica Nonprofit Explorer API.
//
// For each think_tank entity with an EIN in metadata, this script:
//   1. Fetches the organization summary from ProPublica
//   2. Fetches the most recent Form 990 filing details
//   3. Extracts top officer compensation (Schedule J / Part VII)
//   4. Creates person entities for top-compensated officers
//   5. Creates "worked_for" relationships (officer -> think tank)
//   6. Stores revenue, expenses, assets, and compensation data in metadata
//
// ProPublica Nonprofit Explorer API:
//   https://projects.propublica.org/nonprofits/api/
//   Free, no API key required. Attribution to ProPublica required.
//
// Usage:
//   node scripts/ingest/propublica-990.js
//   node scripts/ingest/propublica-990.js --force   # re-enrich already-enriched entities
//
// Run after think-tanks.js to ensure entities exist.

const {
  supabase, sleep,
  upsertEntity, findEntityIdByKey, upsertRelationship, upsertSource,
} = require("./_lib");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";

async function ppFetch(path) {
  const url = `${PP_BASE}${path}`;
  const r = await fetch(url, {
    headers: { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" },
  });
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  Rate limited — waiting 30 seconds...");
      await sleep(30000);
      return ppFetch(path);
    }
    throw new Error(`ProPublica ${r.status} for ${path}`);
  }
  await sleep(500); // polite pacing
  return r.json();
}

// Fetch organization summary
async function fetchOrg(ein) {
  try {
    const data = await ppFetch(`/organizations/${ein}.json`);
    return data.organization || null;
  } catch (err) {
    console.warn(`  Org fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

// Fetch a specific 990 filing's XML-derived data
async function fetchFiling(ein, objectId) {
  try {
    // ProPublica provides parsed 990 data at this endpoint
    const data = await ppFetch(`/organizations/${ein}/${objectId}.json`);
    return data.filing || null;
  } catch (err) {
    console.warn(`  Filing fetch failed: ${err.message}`);
    return null;
  }
}

// Extract top officers from 990 Part VII / Schedule J data
function extractOfficers(filing) {
  const officers = [];

  // Part VII compensation data
  if (filing.compensation && Array.isArray(filing.compensation)) {
    for (const comp of filing.compensation) {
      if (!comp.personNm && !comp.name) continue;
      officers.push({
        name: comp.personNm || comp.name || "",
        title: comp.titleTxt || comp.title || "",
        compensation: comp.totalCompensation || comp.reportableCompFromOrg || comp.compensationAmount || 0,
        hours_per_week: comp.avgHoursPerWkRt || comp.avgHoursPerWeek || null,
      });
    }
  }

  // Sort by compensation descending, take top 10
  officers.sort((a, b) => (b.compensation || 0) - (a.compensation || 0));
  return officers.slice(0, 10);
}

// Extract key financials from a 990 filing
function extractFinancials(filing) {
  return {
    tax_year: filing.tax_prd_yr || filing.taxPeriod,
    total_revenue: filing.totrevenue || filing.totalRevenue,
    total_expenses: filing.totfuncexpns || filing.totalFunctionalExpenses,
    total_assets: filing.totassetsend || filing.totalAssetsEOY,
    total_liabilities: filing.totliabend || filing.totalLiabilitiesEOY,
    net_assets: filing.netassetsend || filing.netAssetsEOY,
    contributions_and_grants: filing.totcntrbgfts || filing.totalContributions,
    program_service_revenue: filing.srvcsval509 || filing.programServiceRevenue,
    investment_income: filing.invstmntinc || filing.investmentIncome,
    officer_compensation: filing.compnsatncurrofcr || filing.officerCompensation,
  };
}

async function main() {
  console.log("=== ProPublica Form 990 Enrichment ===\n");
  if (FORCE) console.log("  Mode: --force (re-enriching all think tanks)\n");

  // Fetch all think_tank entities with EINs
  const { data: entities, error } = await supabase
    .from("entities")
    .select("id, name, type, metadata, external_ids")
    .eq("type", "think_tank")
    .order("name");

  if (error) {
    console.error("Failed to fetch entities:", error.message);
    process.exit(1);
  }

  console.log(`Found ${entities.length} think tank entities\n`);

  let enriched = 0;
  let officersCreated = 0;
  let skipped = 0;

  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    const meta = entity.metadata || {};
    const ein = meta.ein;

    console.log(`[${i + 1}/${entities.length}] ${entity.name}`);

    if (!ein) {
      console.log("  No EIN — skipping");
      skipped++;
      continue;
    }

    // Skip if already enriched (unless --force)
    if (meta.pp_filing_enriched && !FORCE) {
      console.log("  Already enriched — skipping");
      skipped++;
      continue;
    }

    // 1. Fetch org summary
    const org = await fetchOrg(ein);
    if (!org) {
      console.log("  No ProPublica data found");
      skipped++;
      continue;
    }

    // 2. Get the most recent filing with data
    const filings = org.filings_with_data || [];
    if (filings.length === 0) {
      console.log("  No 990 filings with data");
      // Still store basic org info
      const basicMeta = {
        ...meta,
        pp_org_name: org.name,
        pp_state: org.state,
        pp_city: org.city,
        pp_ntee_code: org.ntee_code,
        pp_total_revenue: org.income_amount,
        pp_total_assets: org.asset_amount,
        pp_filing_enriched: true,
        pp_enriched_date: new Date().toISOString().slice(0, 10),
      };
      await supabase.from("entities").update({ metadata: basicMeta }).eq("id", entity.id);
      enriched++;
      continue;
    }

    const latestRef = filings[0];
    console.log(`  Latest filing: ${latestRef.tax_prd_yr} (object_id: ${latestRef.object_id})`);

    // 3. Fetch full filing details
    const filing = await fetchFiling(ein, latestRef.object_id);

    let financials = {};
    let officers = [];

    if (filing) {
      financials = extractFinancials(filing);
      officers = extractOfficers(filing);
      console.log(`  Revenue: $${(financials.total_revenue || 0).toLocaleString()}`);
      console.log(`  Officers found: ${officers.length}`);
    } else {
      // Fallback to summary-level data
      financials = {
        tax_year: latestRef.tax_prd_yr,
        total_revenue: latestRef.totrevenue,
        total_expenses: latestRef.totfuncexpns,
        total_assets: latestRef.totassetsend,
        officer_compensation: latestRef.compnsatncurrofcr,
      };
    }

    // 4. Store enrichment metadata
    const enrichedMeta = {
      ...meta,
      pp_org_name: org.name,
      pp_state: org.state,
      pp_city: org.city,
      pp_ntee_code: org.ntee_code,
      pp_subsection: org.subsection_code,
      pp_ruling_date: org.ruling_date,
      ...Object.fromEntries(
        Object.entries(financials).filter(([, v]) => v != null).map(([k, v]) => [`pp_${k}`, v])
      ),
      pp_top_officers: officers.slice(0, 5).map(o => ({
        name: o.name,
        title: o.title,
        compensation: o.compensation,
      })),
      pp_filing_enriched: true,
      pp_enriched_date: new Date().toISOString().slice(0, 10),
    };

    await supabase.from("entities").update({ metadata: enrichedMeta }).eq("id", entity.id);

    // 5. Create person entities and relationships for top officers
    for (const officer of officers) {
      if (!officer.name || officer.name.length < 3) continue;

      const officerKey = `pp_officer_${ein}_${officer.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
      const comp = officer.compensation
        ? ` ($${Number(officer.compensation).toLocaleString()} total compensation)`
        : "";

      const officerId = await upsertEntity({
        name: officer.name,
        type: "person",
        description: `${officer.title || "Officer"} at ${entity.name}${comp}`,
        internal_key: officerKey,
        metadata: {
          pp_title: officer.title,
          pp_compensation: officer.compensation,
          pp_hours_per_week: officer.hours_per_week,
          pp_organization_ein: ein,
        },
      });

      await upsertRelationship({
        source_entity_id: officerId,
        target_entity_id: entity.id,
        relationship_type: "worked_for",
        description: officer.title
          ? `${officer.title}${comp}`
          : `Officer${comp}`,
        source_url: `https://projects.propublica.org/nonprofits/organizations/${ein}`,
      });

      officersCreated++;
    }

    // 6. Source citation
    await upsertSource({
      title: `IRS Form 990: ${entity.name} (${financials.tax_year || "recent"})`,
      url: `https://projects.propublica.org/nonprofits/organizations/${ein}`,
      publication: "ProPublica Nonprofit Explorer",
      date: financials.tax_year ? `${financials.tax_year}-12-31` : null,
      type: "filing",
    });

    enriched++;
  }

  console.log(`\n--- Summary ---`);
  console.log(`Think tanks enriched: ${enriched}`);
  console.log(`Officers created: ${officersCreated}`);
  console.log(`Skipped: ${skipped}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
