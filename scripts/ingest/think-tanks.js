// scripts/ingest/think-tanks.js
// Ingests think tank entities from a curated seed list plus ProPublica
// Nonprofit Explorer API data (IRS Form 990 financials).
//
// Usage: node scripts/ingest/think-tanks.js
//
// This script:
// 1. Upserts a curated list of major US think tanks as entities with type "think_tank"
// 2. Fetches their IRS 990 filing data from ProPublica Nonprofit Explorer API
// 3. Stores revenue, assets, and top officer compensation in entity metadata
// 4. Creates "funded_research_at" relationships between known donors and think tanks
//
// ProPublica Nonprofit Explorer API docs:
// https://projects.propublica.org/nonprofits/api/

const { supabase, sleep, upsertEntity, upsertRelationship, findEntityIdByKey } = require("./_lib");

// Curated seed list of major US policy think tanks with their EIN numbers
// for ProPublica lookup. EINs sourced from IRS Exempt Organizations data.
const THINK_TANKS = [
  { name: "The Heritage Foundation", ein: "237327730", sectors: ["conservative_policy"], description: "Conservative policy research and advocacy organization founded in 1973." },
  { name: "The Brookings Institution", ein: "530196577", sectors: ["centrist_policy"], description: "Centrist public policy research organization founded in 1916." },
  { name: "Cato Institute", ein: "520834693", sectors: ["libertarian_policy"], description: "Libertarian policy research organization founded in 1977." },
  { name: "Center for American Progress", ein: "412113062", sectors: ["progressive_policy"], description: "Progressive policy institute founded in 2003." },
  { name: "American Enterprise Institute", ein: "530218495", sectors: ["conservative_policy"], description: "Conservative policy research organization founded in 1938." },
  { name: "Manhattan Institute for Policy Research", ein: "132912529", sectors: ["conservative_policy"], description: "Conservative think tank focused on urban policy, education, and economic growth." },
  { name: "Hoover Institution", ein: "941156365", sectors: ["conservative_policy"], description: "Public policy research center at Stanford University founded in 1919." },
  { name: "RAND Corporation", ein: "956055064", sectors: ["defense_policy", "technology"], description: "Nonpartisan research organization focused on defense, health, and technology policy." },
  { name: "Council on Foreign Relations", ein: "131628168", sectors: ["foreign_policy"], description: "Nonpartisan foreign policy think tank founded in 1921." },
  { name: "Center for Strategic and International Studies", ein: "530213689", sectors: ["foreign_policy", "defense_policy"], description: "Bipartisan foreign policy and national security think tank." },
  { name: "Urban Institute", ein: "520880000", sectors: ["progressive_policy"], description: "Nonpartisan economic and social policy research organization." },
  { name: "Economic Policy Institute", ein: "521667728", sectors: ["progressive_policy", "labor"], description: "Progressive think tank focused on economic policy and workers' issues." },
  { name: "Federalist Society", ein: "363235550", sectors: ["conservative_policy", "judicial"], description: "Conservative legal organization focused on judicial appointments and constitutional originalism." },
  { name: "Hudson Institute", ein: "237336960", sectors: ["conservative_policy", "foreign_policy"], description: "Conservative think tank focused on defense, international relations, and economic policy." },
  { name: "Heartland Institute", ein: "363309812", sectors: ["conservative_policy", "energy"], description: "Free-market think tank known for climate skepticism and deregulation advocacy." },
  { name: "Competitive Enterprise Institute", ein: "521351785", sectors: ["conservative_policy", "deregulation"], description: "Libertarian think tank focused on regulatory policy and free markets." },
  { name: "Center on Budget and Policy Priorities", ein: "520923831", sectors: ["progressive_policy", "fiscal"], description: "Progressive policy organization focused on fiscal policy and programs for low-income Americans." },
  { name: "New America", ein: "311750342", sectors: ["centrist_policy", "technology"], description: "Centrist think tank focused on technology, education, and national security." },
  { name: "Carnegie Endowment for International Peace", ein: "540503502", sectors: ["foreign_policy"], description: "Nonpartisan foreign policy think tank with global presence, founded in 1910." },
  { name: "Coin Center", ein: "474712115", sectors: ["crypto", "technology"], description: "Nonprofit research and advocacy center focused on cryptocurrency and blockchain policy." },
  { name: "Blockchain Association", ein: "832358641", sectors: ["crypto", "technology"], description: "Trade association representing the blockchain industry in Washington DC." },
  { name: "Chamber of Digital Commerce", ein: "812096367", sectors: ["crypto", "technology"], description: "Trade association promoting the acceptance and use of digital assets and blockchain." },
  { name: "Americans for Prosperity Foundation", ein: "521527294", sectors: ["conservative_policy", "deregulation"], description: "Koch-affiliated foundation promoting free-market economics and limited government." },
  { name: "Club for Growth Foundation", ein: "522154037", sectors: ["conservative_policy", "fiscal"], description: "Conservative organization focused on lower taxes, limited government, and free-market policies." },
];

// Known donor-to-think-tank relationships (manually curated from public reporting)
// These connect existing donors in the database to the think tanks they fund.
const KNOWN_FUNDING_RELATIONSHIPS = [
  { donor_key: "fec_person_koch_charles", think_tank_key: "think_tank_cato_institute", description: "Co-founder and longtime funder" },
  { donor_key: "fec_person_koch_charles", think_tank_key: "think_tank_americans_for_prosperity_foundation", description: "Primary funder through Koch network" },
  { donor_key: "fec_person_thiel_peter", think_tank_key: "think_tank_cato_institute", description: "Board member and donor" },
  { donor_key: "fec_person_mercer_robert", think_tank_key: "think_tank_heritage_foundation", description: "Major donor" },
  { donor_key: "fec_person_mercer_robert", think_tank_key: "think_tank_manhattan_institute_for_policy_research", description: "Major donor" },
];

// Generate a stable internal_key for think tank entities
function thinkTankKey(name) {
  return "think_tank_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_+$/, "");
}

// Fetch organization data from ProPublica Nonprofit Explorer API
async function fetchProPublicaOrg(ein) {
  const url = `https://projects.propublica.org/nonprofits/api/v2/organizations/${ein}.json`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`  ProPublica API returned ${res.status} for EIN ${ein}`);
      return null;
    }
    const data = await res.json();
    return data.organization || null;
  } catch (err) {
    console.warn(`  ProPublica fetch failed for EIN ${ein}: ${err.message}`);
    return null;
  }
}

async function main() {
  console.log("=== Think Tank Ingestion ===\n");
  console.log(`Seeding ${THINK_TANKS.length} think tank entities...\n`);

  let created = 0;
  let updated = 0;
  let propublicaHits = 0;

  for (const tt of THINK_TANKS) {
    const key = thinkTankKey(tt.name);
    console.log(`Processing: ${tt.name} (EIN: ${tt.ein})`);

    // Check if entity already exists
    const existingId = await findEntityIdByKey(key);

    // Fetch ProPublica data for financial metadata
    let metadata = { ein: tt.ein };
    const orgData = await fetchProPublicaOrg(tt.ein);
    if (orgData) {
      propublicaHits++;
      metadata = {
        ...metadata,
        propublica_id: orgData.id,
        total_revenue: orgData.income_amount,
        total_assets: orgData.asset_amount,
        tax_period: orgData.tax_period,
        ntee_code: orgData.ntee_code,
        ruling_date: orgData.ruling_date,
        subsection_code: orgData.subsection_code,
        classification_codes: orgData.classification_codes,
        state: orgData.state,
        city: orgData.city,
      };
      // Get most recent filing data if available
      if (orgData.filings_with_data && orgData.filings_with_data.length > 0) {
        const latest = orgData.filings_with_data[0];
        metadata.latest_filing_year = latest.tax_prd_yr;
        metadata.latest_total_revenue = latest.totrevenue;
        metadata.latest_total_expenses = latest.totfuncexpns;
        metadata.latest_total_assets_eoy = latest.totassetsend;
        metadata.latest_total_liabilities_eoy = latest.totliabend;
        metadata.latest_officer_comp = latest.compnsatncurrofcr;
      }
    }
    await sleep(300); // Polite rate limit for ProPublica API

    // Upsert the entity
    const entityId = await upsertEntity({
      name: tt.name,
      type: "think_tank",
      description: tt.description,
      internal_key: key,
      metadata,
      sectors: tt.sectors,
    });

    if (existingId) {
      updated++;
      console.log(`  Updated (id: ${entityId})`);
    } else {
      created++;
      console.log(`  Created (id: ${entityId})`);
    }
  }

  console.log(`\n--- Summary ---`);
  console.log(`Created: ${created}`);
  console.log(`Updated: ${updated}`);
  console.log(`ProPublica data found: ${propublicaHits}/${THINK_TANKS.length}`);

  // Now attempt to link known donors to think tanks
  console.log(`\n=== Creating Known Funding Relationships ===\n`);
  let relCreated = 0;
  let relSkipped = 0;

  for (const rel of KNOWN_FUNDING_RELATIONSHIPS) {
    const donorId = await findEntityIdByKey(rel.donor_key);
    const ttKey = rel.think_tank_key;
    const ttId = await findEntityIdByKey(ttKey);

    if (!donorId) {
      console.log(`  Skipped: donor "${rel.donor_key}" not found in database`);
      relSkipped++;
      continue;
    }
    if (!ttId) {
      console.log(`  Skipped: think tank "${ttKey}" not found`);
      relSkipped++;
      continue;
    }

    try {
      await upsertRelationship({
        source_entity_id: donorId,
        target_entity_id: ttId,
        relationship_type: "funded_research_at",
        description: rel.description,
      });
      relCreated++;
      console.log(`  Linked: ${rel.donor_key} -> ${ttKey}`);
    } catch (err) {
      console.warn(`  Error linking ${rel.donor_key} -> ${ttKey}: ${err.message}`);
      relSkipped++;
    }
  }

  console.log(`\nRelationships created: ${relCreated}`);
  console.log(`Relationships skipped: ${relSkipped}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
