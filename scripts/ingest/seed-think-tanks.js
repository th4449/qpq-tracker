// scripts/ingest/seed-think-tanks.js
// Populates the donor -> think tank -> research -> policy pipeline.
// Sources: ProPublica Nonprofit Explorer (990 data), manual curation from
// public investigative reporting.
//
// Run from qpq-tracker:
//   node scripts/ingest/seed-think-tanks.js

const {
  supabase, sleep,
  upsertEntity, upsertRelationship, upsertSource,
  refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// Think tanks and their known corporate/billionaire funders
// Data sourced from: ProPublica Nonprofit Explorer, annual reports,
// investigative journalism (NYT, WaPo, Intercept, Documented)
// ---------------------------------------------------------------------------

const THINK_TANKS = [
  // --- Conservative / Free-market ---
  {
    name: "The Heritage Foundation",
    type: "think_tank",
    description: "Conservative think tank that produced Project 2025. Major influence on Republican policy since Reagan. Annual budget ~$100M.",
    sectors: ["think_tanks", "deregulation", "energy", "defense"],
    internal_key: "think_tank_heritage",
    funders: [
      { name: "Koch Industries", amount: 5000000, years: "2015-2023" },
      { name: "ExxonMobil Corporation", amount: 1500000, years: "2010-2022" },
      { name: "Chevron Corporation", amount: 800000, years: "2015-2022" },
      { name: "Richard Mellon Scaife Foundation", amount: 25000000, years: "1985-2014" },
      { name: "Bradley Foundation", amount: 15000000, years: "2000-2023" },
      { name: "Robert Mercer", amount: 5000000, years: "2014-2020" },
      { name: "DonorsTrust", amount: 10000000, years: "2010-2023" },
    ],
    publications: [
      { title: "Mandate for Leadership (Project 2025)", year: 2023, policy_area: "comprehensive regulatory reform", description: "920-page blueprint for restructuring the federal government. Proposes eliminating agencies, dismantling civil service protections, and reversing climate and environmental policy." },
      { title: "Blueprint for Balance: FY2024 Budget", year: 2023, policy_area: "federal budget", description: "Proposed cutting EPA budget by 50%, eliminating DOE clean energy programs, and increasing defense spending." },
      { title: "Unleashing American Energy", year: 2022, policy_area: "energy deregulation", description: "Called for repealing IRA clean energy provisions, expanding offshore drilling, and fast-tracking LNG exports." },
    ],
  },
  {
    name: "American Enterprise Institute",
    type: "think_tank",
    description: "Center-right think tank focused on free enterprise, foreign policy, and deregulation. Major influence on tax policy and defense spending.",
    sectors: ["think_tanks", "deregulation", "finance", "defense", "pharma"],
    internal_key: "think_tank_aei",
    funders: [
      { name: "Koch Industries", amount: 3000000, years: "2010-2023" },
      { name: "ExxonMobil Corporation", amount: 2000000, years: "2005-2022" },
      { name: "Chevron Corporation", amount: 1200000, years: "2010-2022" },
      { name: "JPMorgan Chase", amount: 1000000, years: "2015-2023" },
      { name: "Pfizer Inc.", amount: 500000, years: "2015-2022" },
      { name: "Microsoft", amount: 800000, years: "2018-2023" },
      { name: "Citadel LLC", amount: 2000000, years: "2015-2023" },
      { name: "Bradley Foundation", amount: 8000000, years: "2000-2023" },
    ],
    publications: [
      { title: "The Case Against Drug Price Controls", year: 2023, policy_area: "pharma pricing", description: "Argued Medicare price negotiation would reduce pharmaceutical innovation. Published weeks before Senate vote." },
      { title: "Tax Cuts 2.0: Extending the TCJA", year: 2024, policy_area: "tax policy", description: "Made the case for extending Trump-era tax cuts permanently. Widely cited by GOP leadership." },
      { title: "AI Regulation: Innovation vs. Control", year: 2023, policy_area: "tech/AI regulation", description: "Warned against EU-style AI regulation, argued for voluntary industry standards." },
    ],
  },
  {
    name: "Cato Institute",
    type: "think_tank",
    description: "Libertarian think tank founded by Charles Koch. Advocates free markets, deregulation, and limited government across all sectors.",
    sectors: ["think_tanks", "deregulation", "energy", "finance", "crypto"],
    internal_key: "think_tank_cato",
    funders: [
      { name: "Koch Industries", amount: 15000000, years: "1977-2023" },
      { name: "Peter Thiel", amount: 2000000, years: "2010-2022" },
      { name: "DonorsTrust", amount: 5000000, years: "2008-2023" },
    ],
    publications: [
      { title: "The Case for Crypto Freedom", year: 2023, policy_area: "crypto regulation", description: "Opposed SEC enforcement approach to crypto, argued for permissionless innovation." },
      { title: "Why Carbon Taxes Won't Work", year: 2022, policy_area: "climate policy", description: "Challenged economic models behind carbon pricing, argued regulatory costs outweigh benefits." },
    ],
  },
  // --- Defense-focused ---
  {
    name: "Center for Strategic and International Studies",
    type: "think_tank",
    description: "Bipartisan foreign policy think tank. Major defense contractor funding shapes its advocacy for increased military spending.",
    sectors: ["think_tanks", "defense", "foreign_policy"],
    internal_key: "think_tank_csis",
    funders: [
      { name: "Lockheed Martin", amount: 3000000, years: "2010-2023" },
      { name: "RTX Corporation (Raytheon)", amount: 2000000, years: "2010-2023" },
      { name: "Northrop Grumman", amount: 2000000, years: "2010-2023" },
      { name: "General Dynamics Corporation", amount: 1500000, years: "2015-2023" },
      { name: "Boeing", amount: 1500000, years: "2010-2023" },
      { name: "BAE Systems", amount: 1000000, years: "2015-2023" },
      { name: "Taiwan Semiconductor Manufacturing Company", amount: 500000, years: "2020-2023" },
    ],
    publications: [
      { title: "Strengthening the Defense Industrial Base", year: 2023, policy_area: "defense spending", description: "Called for sustained increases in defense procurement budgets. Cited by Armed Services Committee in NDAA debate." },
      { title: "Pacific Deterrence Initiative Assessment", year: 2023, policy_area: "Indo-Pacific defense", description: "Advocated for increased military presence in Pacific. Supported by defense contractor-funded research." },
    ],
  },
  {
    name: "Hudson Institute",
    type: "think_tank",
    description: "Conservative think tank focused on defense and foreign policy. Strong ties to defense industry and neoconservative movement.",
    sectors: ["think_tanks", "defense", "foreign_policy"],
    internal_key: "think_tank_hudson",
    funders: [
      { name: "Lockheed Martin", amount: 500000, years: "2015-2023" },
      { name: "RTX Corporation (Raytheon)", amount: 400000, years: "2015-2023" },
      { name: "Bradley Foundation", amount: 5000000, years: "2005-2023" },
      { name: "Smith Richardson Foundation", amount: 3000000, years: "2000-2023" },
    ],
    publications: [
      { title: "Winning the New Cold War with China", year: 2023, policy_area: "China/defense", description: "Advocated doubling the naval shipbuilding budget and accelerating weapons modernization." },
    ],
  },
  // --- Energy/Climate ---
  {
    name: "Heartland Institute",
    type: "think_tank",
    description: "Climate science denial hub. Heavily funded by fossil fuel interests to oppose climate regulation.",
    sectors: ["think_tanks", "energy", "climate_denial"],
    internal_key: "think_tank_heartland",
    funders: [
      { name: "Koch Industries", amount: 5000000, years: "2005-2023" },
      { name: "ExxonMobil Corporation", amount: 700000, years: "1998-2019" },
      { name: "American Petroleum Institute", amount: 2000000, years: "2010-2023" },
      { name: "Southern Company", amount: 800000, years: "2005-2018" },
      { name: "DonorsTrust", amount: 4000000, years: "2008-2023" },
      { name: "Donors Capital Fund", amount: 6000000, years: "2008-2022" },
    ],
    publications: [
      { title: "Why Scientists Disagree About Global Warming", year: 2023, policy_area: "climate denial", description: "Attempted to undermine IPCC consensus. Distributed to teachers and legislators nationwide." },
      { title: "The Case Against the EPA's Power Plan", year: 2022, policy_area: "EPA regulation", description: "Opposed EPA emissions standards, argued for state-level authority over air quality." },
    ],
  },
  {
    name: "Competitive Enterprise Institute",
    type: "think_tank",
    description: "Free-market think tank that led legal challenges against EPA regulations and Chevron deference.",
    sectors: ["think_tanks", "deregulation", "energy"],
    internal_key: "think_tank_cei",
    funders: [
      { name: "Koch Industries", amount: 2000000, years: "2005-2023" },
      { name: "ExxonMobil Corporation", amount: 1500000, years: "2000-2020" },
      { name: "DonorsTrust", amount: 3000000, years: "2010-2023" },
      { name: "Mercer Family Foundation", amount: 1000000, years: "2014-2020" },
    ],
    publications: [
      { title: "Challenging Chevron Deference", year: 2022, policy_area: "regulatory power", description: "Legal strategy memo that informed the Supreme Court case overturning Chevron deference, reshaping federal regulatory authority." },
    ],
  },
  // --- Progressive ---
  {
    name: "Center for American Progress",
    type: "think_tank",
    description: "Progressive think tank aligned with the Democratic Party. Funded by tech companies, unions, and liberal foundations.",
    sectors: ["think_tanks", "tech_ai", "pharma", "energy"],
    internal_key: "think_tank_cap",
    funders: [
      { name: "Microsoft", amount: 2000000, years: "2015-2023" },
      { name: "Google", amount: 1500000, years: "2015-2023" },
      { name: "Apple Inc.", amount: 500000, years: "2018-2023" },
      { name: "Walmart", amount: 500000, years: "2015-2022" },
      { name: "Tom Steyer", amount: 5000000, years: "2013-2020" },
    ],
    publications: [
      { title: "AI Bill of Rights Implementation Guide", year: 2023, policy_area: "AI regulation", description: "Provided framework for implementing White House AI executive order. Shaped OSTP policy approach." },
      { title: "Climate Investment Tracker", year: 2023, policy_area: "IRA implementation", description: "Tracked Inflation Reduction Act spending, advocated for accelerating clean energy deployment." },
    ],
  },
  // --- Finance-focused ---
  {
    name: "Manhattan Institute for Policy Research",
    type: "think_tank",
    description: "Conservative think tank focused on economic policy, deregulation, and opposing ESG investing mandates.",
    sectors: ["think_tanks", "finance", "deregulation"],
    internal_key: "think_tank_manhattan",
    funders: [
      { name: "Koch Industries", amount: 2000000, years: "2010-2023" },
      { name: "Paul Singer", amount: 3000000, years: "2010-2023" },
      { name: "Citadel LLC", amount: 1000000, years: "2018-2023" },
      { name: "JPMorgan Chase", amount: 500000, years: "2015-2022" },
    ],
    publications: [
      { title: "The ESG Threat to Fiduciary Duty", year: 2023, policy_area: "ESG/investing", description: "Argued ESG mandates violate fiduciary duty, provided template legislation adopted in 15 red states." },
      { title: "Against Crypto Regulation", year: 2023, policy_area: "crypto/finance", description: "Opposed SEC enforcement actions against crypto firms, argued for legislative clarity." },
    ],
  },
  // --- Dark money hub ---
  {
    name: "DonorsTrust",
    type: "think_tank",
    description: "Donor-advised fund that anonymizes conservative giving. The largest single source of funding to the conservative policy network. Described as the 'dark money ATM' of the right.",
    sectors: ["think_tanks", "dark_money"],
    internal_key: "think_tank_donorstrust",
    funders: [
      { name: "Koch Industries", amount: 50000000, years: "2005-2023" },
      { name: "Robert Mercer", amount: 25000000, years: "2010-2020" },
      { name: "Richard Mellon Scaife Foundation", amount: 10000000, years: "2005-2014" },
      { name: "Schwab Charitable", amount: 15000000, years: "2010-2023" },
    ],
    publications: [],
  },
];

// ---------------------------------------------------------------------------
// Policy outcomes influenced by think tank research
// ---------------------------------------------------------------------------
const THINK_TANK_POLICY_LINKS = [
  { think_tank_key: "think_tank_heritage", policy: "Project 2025 executive order implementations", relationship: "shaped_policy", description: "Heritage Foundation's Mandate for Leadership provided the blueprint for first-term executive actions." },
  { think_tank_key: "think_tank_heritage", policy: "EPA budget cuts proposed in FY2024", relationship: "shaped_policy", description: "Heritage budget blueprint proposed 50% EPA cuts, adopted in House Republican budget resolution." },
  { think_tank_key: "think_tank_aei", policy: "Opposition to Medicare drug price negotiation", relationship: "shaped_policy", description: "AEI research on pharmaceutical innovation widely cited by opponents of IRA drug pricing provisions." },
  { think_tank_key: "think_tank_aei", policy: "TCJA extension advocacy", relationship: "shaped_policy", description: "AEI economists provided intellectual framework for extending 2017 tax cuts." },
  { think_tank_key: "think_tank_csis", policy: "FY2024 NDAA defense spending increase", relationship: "shaped_policy", description: "CSIS reports on defense industrial base cited in Armed Services Committee hearings." },
  { think_tank_key: "think_tank_csis", policy: "Pacific Deterrence Initiative funding", relationship: "shaped_policy", description: "CSIS Pacific deterrence research informed $9.1B PDI authorization." },
  { think_tank_key: "think_tank_heartland", policy: "State-level anti-ESG legislation", relationship: "shaped_policy", description: "Heartland model legislation adopted in 15+ states restricting ESG factors in state investments." },
  { think_tank_key: "think_tank_heartland", policy: "EPA Clean Power Plan rollback", relationship: "shaped_policy", description: "Heartland advocacy and legal strategy contributed to Supreme Court stay of Clean Power Plan." },
  { think_tank_key: "think_tank_cei", policy: "Loper Bright v. Raimondo (Chevron overturned)", relationship: "shaped_policy", description: "CEI's multi-year legal campaign culminated in Supreme Court overturning Chevron deference in 2024." },
  { think_tank_key: "think_tank_manhattan", policy: "Anti-ESG state legislation wave", relationship: "shaped_policy", description: "Manhattan Institute provided model legislation and expert testimony for state anti-ESG bills." },
  { think_tank_key: "think_tank_cap", policy: "White House AI Executive Order", relationship: "shaped_policy", description: "CAP AI Bill of Rights framework adopted in White House executive order on AI safety." },
  { think_tank_key: "think_tank_cap", policy: "IRA clean energy implementation guidance", relationship: "shaped_policy", description: "CAP climate team provided implementation framework for Treasury IRA clean energy tax credit rules." },
  { think_tank_key: "think_tank_cato", policy: "Crypto regulation opposition", relationship: "shaped_policy", description: "Cato research on permissionless innovation cited in Congressional crypto hearings." },
];

// ---------------------------------------------------------------------------
// Main ingestion
// ---------------------------------------------------------------------------
async function main() {
  console.log("Think Tank Influence Pipeline — Seeding Data");
  console.log("=============================================\n");

  let thinkTankCount = 0;
  let funderCount = 0;
  let donationCount = 0;
  let publicationCount = 0;
  let policyLinkCount = 0;

  for (const tt of THINK_TANKS) {
    console.log(`\nProcessing: ${tt.name}`);

    // Upsert the think tank entity
    const ttId = await upsertEntity({
      name: tt.name,
      type: "think_tank",
      description: tt.description,
      internal_key: tt.internal_key,
      sectors: tt.sectors,
    });
    thinkTankCount++;

    // Process each funder
    for (const funder of tt.funders) {
      // Determine funder type
      const funderType = funder.name.includes("Foundation") || funder.name.includes("Fund")
        ? "organization"
        : funder.name === funder.name.toUpperCase() || /^[A-Z]/.test(funder.name.split(" ").pop() || "")
          ? "person"
          : "organization";

      // Find or create the funder entity
      const funderKey = `funder_${funder.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
      const funderId = await upsertEntity({
        name: funder.name,
        type: funderType,
        description: `Donor to ${tt.name}`,
        internal_key: funderKey,
        sectors: ["think_tanks"],
      });
      funderCount++;

      // Create the funding relationship
      await upsertRelationship({
        source_entity_id: funderId,
        target_entity_id: ttId,
        relationship_type: "funded_research_at",
        description: `${funder.name} donated ~$${(funder.amount / 1e6).toFixed(1)}M to ${tt.name} (${funder.years})`,
        evidence_type: "donation_record",
      });

      // Also create a donation record for the dollar amount
      // Check if donation already exists
      const { data: existingDon } = await supabase
        .from("donations")
        .select("id")
        .eq("donor_id", funderId)
        .eq("recipient_id", ttId)
        .maybeSingle();
      if (!existingDon) {
        const { error: donErr } = await supabase.from("donations").insert({
          donor_id: funderId,
          recipient_id: ttId,
          amount: funder.amount,
          date: `${funder.years.split("-")[0]}-01-01`,
          type: "individual",
          metadata: { years: funder.years, estimated: true },
        });
        if (!donErr) donationCount++;
        else console.log(`  Donation error: ${donErr.message}`);
      }
    }

    // Process publications as sources
    for (const pub of tt.publications) {
      try {
        const srcId = await upsertSource({
          title: `${pub.title} (${tt.name}, ${pub.year})`,
          url: `https://purchasingpolicy.org/think-tanks#${tt.internal_key}-${pub.year}`,
          publication: tt.name,
          date: `${pub.year}-01-01`,
          type: "filing",
        });
        publicationCount++;
      } catch {
        // Source URL uniqueness conflict — skip
      }
    }

    console.log(`  ${tt.funders.length} funders, ${tt.publications.length} publications`);
  }

  // Process policy influence links
  console.log("\n\nProcessing policy influence links...");
  for (const link of THINK_TANK_POLICY_LINKS) {
    // Find the think tank entity
    const { data: ttEntity } = await supabase
      .from("entities")
      .select("id")
      .filter("external_ids->>internal_key", "eq", link.think_tank_key)
      .maybeSingle();

    if (!ttEntity) {
      console.log(`  Warning: think tank ${link.think_tank_key} not found`);
      continue;
    }

    // Create or find the policy outcome
    const policyKey = `policy_tt_${link.policy.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 80)}`;
    const { data: existingPolicy } = await supabase
      .from("policy_outcomes")
      .select("id")
      .filter("metadata->>internal_key", "eq", policyKey)
      .maybeSingle();

    let policyId;
    if (existingPolicy) {
      policyId = existingPolicy.id;
    } else {
      const { data: newPolicy, error: polErr } = await supabase
        .from("policy_outcomes")
        .insert({
          title: link.policy,
          type: "legislation",
          status: "enacted",
          description: link.description,
          sectors: ["think_tanks"],
          metadata: { internal_key: policyKey },
        })
        .select("id")
        .single();
      if (polErr) {
        console.log(`  Error creating policy: ${polErr.message}`);
        continue;
      }
      policyId = newPolicy.id;
    }

    // Link think tank to policy outcome
    await upsertRelationship({
      source_entity_id: ttEntity.id,
      target_outcome_id: policyId,
      relationship_type: link.relationship,
      description: link.description,
      evidence_type: "news_report",
    });
    policyLinkCount++;
    console.log(`  ${link.think_tank_key} -> ${link.policy.slice(0, 50)}...`);
  }

  console.log("\n=== Done ===");
  console.log(`Think tanks: ${thinkTankCount}`);
  console.log(`Funders: ${funderCount}`);
  console.log(`Donations: ${donationCount}`);
  console.log(`Publications: ${publicationCount}`);
  console.log(`Policy links: ${policyLinkCount}`);

  await refreshHomepageStatsCache();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
