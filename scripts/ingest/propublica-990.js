// scripts/ingest/propublica-990.js
// Enriches nonprofit entities with detailed IRS Form 990 data from
// ProPublica Nonprofit Explorer API.
//
// For each entity with an EIN (or a nonprofit-like name), this script:
//   1. Fetches the organization summary + filings_with_data from ProPublica
//   2. Extracts detailed financials from the most recent filing with data
//   3. Stores revenue, expenses, assets, contributions, investment income,
//      and aggregate officer compensation in entity metadata
//   4. Creates a source citation linking to the ProPublica profile
//
// NOTE: Individual officer names and compensation breakdowns are NOT available
// from the ProPublica API v2 (the v1 filing endpoint was removed July 2023).
// Only aggregate officer compensation (compnsatncurrofcr) is captured.
// For individual officer data, a separate IRS 990 XML parser is needed.
//
// ProPublica Nonprofit Explorer API:
//   https://projects.propublica.org/nonprofits/api/
//   Free, no API key required. Attribution to ProPublica required.
//
// Usage:
//   node scripts/ingest/propublica-990.js                          # think_tanks only (default)
//   node scripts/ingest/propublica-990.js --type organization      # organizations only
//   node scripts/ingest/propublica-990.js --type all               # think_tanks + organizations
//   node scripts/ingest/propublica-990.js --search                 # search ProPublica for EINs
//   node scripts/ingest/propublica-990.js --type all --search      # search + enrich all
//   node scripts/ingest/propublica-990.js --limit 50               # process only first 50
//   node scripts/ingest/propublica-990.js --force                  # re-enrich already-enriched
//   node scripts/ingest/propublica-990.js --dry-run                # preview without writing
//
// The --search flag uses the ProPublica search endpoint to discover EINs
// for entities that have nonprofit-like names but no EIN stored yet.
// Without --search, entities without an EIN are skipped.
//
// Run after think-tanks.js to ensure think_tank entities exist.

const {
  supabase, sleep, upsertSource,
} = require("./_lib");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const SEARCH_MODE = args.includes("--search");
const DRY_RUN = args.includes("--dry-run");
const TYPE_FLAG = args.includes("--type") ? args[args.indexOf("--type") + 1] : "think_tank";
const LIMIT = args.includes("--limit") ? parseInt(args[args.indexOf("--limit") + 1], 10) : null;

// Patterns that indicate an organization is likely a nonprofit (501(c)(3)/(4)/(6))
const NONPROFIT_NAME_PATTERNS = [
  /foundation/i, /institute/i, /association/i, /council/i,
  /center for/i, /centre for/i, /society/i, /alliance/i,
  /endowment/i, /charity/i, /charitable/i,
];

// Patterns that indicate a name is probably NOT a nonprofit (PACs, personal trusts, victory funds)
const EXCLUDE_PATTERNS = [
  /victory fund/i, /political action/i, /political fund/i,
  /pac$/i, /\bpac\b/i, /super pac/i,
  /family trust/i, /living trust/i, /revocable trust/i,
  /general fund$/i, /campaign/i, /committee/i,
];

function looksLikeNonprofit(name) {
  if (EXCLUDE_PATTERNS.some((p) => p.test(name))) return false;
  return NONPROFIT_NAME_PATTERNS.some((p) => p.test(name));
}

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

// Search ProPublica by name to discover an EIN
async function searchProPublica(name) {
  try {
    const data = await ppFetch(`/search.json?q=${encodeURIComponent(name)}`);
    const results = data.organizations || [];
    if (results.length === 0) return null;

    // Try to find a close name match among results
    const nameLower = name.toLowerCase().replace(/[^a-z0-9 ]/g, "");
    const best = results.find((r) => {
      const rName = (r.name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "");
      return rName.includes(nameLower) || nameLower.includes(rName);
    });

    const match = best || results[0];
    return {
      ein: String(match.ein),
      name: match.name,
      city: match.city,
      state: match.state,
      ntee_code: match.ntee_code,
    };
  } catch (err) {
    console.warn(`  Search failed for "${name}": ${err.message}`);
    return null;
  }
}

// Fetch organization summary AND filings_with_data from the top-level response.
// ProPublica returns { organization: {...}, filings_with_data: [...], filings_without_data: [...] }
// so we must return the full response, not just data.organization.
async function fetchOrgData(ein) {
  try {
    const data = await ppFetch(`/organizations/${ein}.json`);
    if (!data || !data.organization) return null;
    return {
      org: data.organization,
      filings_with_data: data.filings_with_data || [],
      filings_without_data: data.filings_without_data || [],
    };
  } catch (err) {
    console.warn(`  Org fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

// NOTE: The ProPublica API v2 does NOT have an individual filing endpoint.
// The v1 API (which had /organizations/:ein/:object_id.json for parsed 990 XML
// with officer names and compensation) was removed in July 2023.
//
// To get individual officer names and compensation breakdowns, you would need
// to parse the IRS Form 990 XML e-files directly from:
//   https://www.irs.gov/charities-non-profits/form-990-series-downloads
//   or via AWS: https://registry.opendata.aws/irs990/
//
// For now, we extract aggregate officer compensation from filings_with_data
// (the compnsatncurrofcr field), but cannot get individual officer names.

// Extract top officers from 990 Part VII / Schedule J data.
// NOTE: This function is NOT currently used because the ProPublica v2 API
// does not return individual officer data. It is retained for future use
// when IRS 990 XML e-file parsing is implemented.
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
  console.log(`  Entity types: ${TYPE_FLAG}`);
  if (FORCE) console.log("  Mode: --force (re-enriching all)");
  if (SEARCH_MODE) console.log("  Mode: --search (discovering EINs by name)");
  if (DRY_RUN) console.log("  Mode: --dry-run (preview only)");
  if (LIMIT) console.log(`  Limit: ${LIMIT}`);
  console.log();

  // Build the entity query based on --type flag
  const typesToFetch = TYPE_FLAG === "all"
    ? ["think_tank", "organization"]
    : [TYPE_FLAG];

  let allEntities = [];

  for (const entityType of typesToFetch) {
    let query = supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .eq("type", entityType)
      .order("name");

    // For organization type, push the nonprofit name filter into the SQL query
    // so that --limit applies to eligible entities, not all organizations.
    if (entityType === "organization") {
      // Use an OR filter: has an EIN already, OR name matches nonprofit patterns.
      // Supabase .or() with ilike covers the name patterns.
      query = query.or([
        "metadata->>ein.neq.",                          // has an EIN stored
        "name.ilike.%foundation%",
        "name.ilike.%institute%",
        "name.ilike.%association%",
        "name.ilike.%council%",
        "name.ilike.%center for%",
        "name.ilike.%centre for%",
        "name.ilike.%society%",
        "name.ilike.%alliance%",
        "name.ilike.%endowment%",
        "name.ilike.%charity%",
        "name.ilike.%charitable%",
      ].join(","));
    }

    if (LIMIT) {
      query = query.limit(LIMIT);
    }

    const { data, error } = await query;
    if (error) {
      console.error(`Failed to fetch ${entityType} entities:`, error.message);
      continue;
    }

    // Apply JS-side exclusion filter (remove false positives like "victory fund", "political action")
    let filtered = data || [];
    if (entityType === "organization") {
      filtered = filtered.filter((e) => {
        const hasEin = (e.metadata || {}).ein;
        if (hasEin) return true; // always include if already has EIN
        // Exclude false positives that the SQL filter couldn't catch
        return !EXCLUDE_PATTERNS.some((p) => p.test(e.name));
      });
    }

    console.log(`  ${entityType}: ${(data || []).length} from DB, ${filtered.length} eligible`);
    allEntities = allEntities.concat(filtered);
  }

  console.log(`\nProcessing ${allEntities.length} entities\n`);

  let enriched = 0;
  let einsDiscovered = 0;
  let skipped = 0;

  for (let i = 0; i < allEntities.length; i++) {
    const entity = allEntities[i];
    const meta = entity.metadata || {};
    let ein = meta.ein;

    console.log(`[${i + 1}/${allEntities.length}] ${entity.name} (${entity.type})`);

    // If no EIN and search mode is on, try to discover it
    if (!ein && SEARCH_MODE) {
      console.log("  Searching ProPublica for EIN...");
      const result = await searchProPublica(entity.name);
      if (result) {
        ein = result.ein;
        console.log(`  Found EIN: ${ein} (${result.name}, ${result.city}, ${result.state})`);
        einsDiscovered++;

        if (!DRY_RUN) {
          // Store the discovered EIN
          const updatedMeta = { ...meta, ein, propublica_ein: ein };
          await supabase.from("entities")
            .update({
              metadata: updatedMeta,
              external_ids: { ...(entity.external_ids || {}), ein },
            })
            .eq("id", entity.id);
          // Update local reference so enrichment uses new EIN
          entity.metadata = updatedMeta;
        }
      } else {
        console.log("  Not found on ProPublica");
        skipped++;
        continue;
      }
    } else if (!ein) {
      console.log("  No EIN — skipping (use --search to discover)");
      skipped++;
      continue;
    }

    // Skip if already enriched (unless --force)
    if (meta.pp_filing_enriched && !FORCE) {
      console.log("  Already enriched — skipping");
      skipped++;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  Would enrich with EIN ${ein}`);
      enriched++;
      continue;
    }

    // 1. Fetch org summary + filings (filings_with_data is a sibling of organization)
    const orgData = await fetchOrgData(ein);
    if (!orgData) {
      console.log("  No ProPublica data found");
      skipped++;
      continue;
    }

    const org = orgData.org;
    const filings = orgData.filings_with_data;

    // 2. Get the most recent filing with data
    if (filings.length === 0) {
      console.log("  No 990 filings with data");
      // Still store basic org info from the organization summary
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

    const latestFiling = filings[0];
    console.log(`  Latest filing: tax year ${latestFiling.tax_prd_yr}`);

    // 3. Extract financials directly from filings_with_data (already has detailed fields)
    const financials = extractFinancials(latestFiling);

    console.log(`  Revenue: $${(financials.total_revenue || 0).toLocaleString()}`);
    console.log(`  Expenses: $${(financials.total_expenses || 0).toLocaleString()}`);
    console.log(`  Assets: $${(financials.total_assets || 0).toLocaleString()}`);
    if (financials.officer_compensation) {
      console.log(`  Officer compensation (aggregate): $${financials.officer_compensation.toLocaleString()}`);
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
      pp_filing_enriched: true,
      pp_enriched_date: new Date().toISOString().slice(0, 10),
    };

    await supabase.from("entities").update({ metadata: enrichedMeta }).eq("id", entity.id);

    // NOTE: Individual officer names and compensation breakdowns are NOT available
    // from the ProPublica API v2. The v1 endpoint that provided parsed 990 XML
    // with officer data was removed in July 2023. To get individual officer data,
    // a separate IRS 990 XML e-file parser would need to be built.
    // See: https://www.irs.gov/charities-non-profits/form-990-series-downloads

    // 5. Source citation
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
  console.log(`Entities enriched: ${enriched}`);
  if (einsDiscovered > 0) console.log(`EINs discovered via search: ${einsDiscovered}`);
  console.log(`Skipped: ${skipped}`);
  console.log(`\nNote: Individual officer names are not available from ProPublica API v2.`);
  console.log(`Aggregate officer compensation totals are stored in pp_officer_compensation.`);
  console.log(`For individual officer data, parse IRS 990 XML e-files directly.`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
