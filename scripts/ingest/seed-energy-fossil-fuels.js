// scripts/ingest/seed-energy-fossil-fuels.js
// Seeds the energy/fossil fuels sector into the QPQ Tracker database.
// Covers major oil/gas/coal PACs, trade associations, companies,
// key executives, and energy-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - Public reporting on fossil fuel lobbying
//
// Run:  node scripts/ingest/seed-energy-fossil-fuels.js
//
// Requires: OPENFEC_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship, upsertOutcome,
  upsertSource,
  classifyEntityByName,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

// =========================================================================
// Seed data: Energy/Fossil Fuels PACs, companies, and trade groups
// =========================================================================

const ENERGY_ENTITIES = [
  // PACs
  {
    name: "Koch Industries PAC (KOCHPAC)",
    type: "pac",
    internal_key: "pac_koch",
    description: "Koch Industries political action committee. Among the largest corporate PACs in the energy sector, funding candidates who support deregulation and fossil fuel interests.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00236489" },
  },
  {
    name: "Chevron Corporation PAC (Chevron Employees PAC)",
    type: "pac",
    internal_key: "pac_chevron",
    description: "Chevron Corporation employee political action committee. Major donor to candidates on energy and natural resources committees.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00093054" },
  },
  {
    name: "ExxonMobil PAC",
    type: "pac",
    internal_key: "pac_exxonmobil",
    description: "ExxonMobil Corporation political action committee. Consistently one of the top oil and gas industry PAC contributors.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00121368" },
  },
  {
    name: "ConocoPhillips Company PAC",
    type: "pac",
    internal_key: "pac_conocophillips",
    description: "ConocoPhillips employee political action committee. Major contributor to candidates supportive of domestic energy production.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00199067" },
  },
  {
    name: "Marathon Petroleum Corporation Employees PAC",
    type: "pac",
    internal_key: "pac_marathon",
    description: "Marathon Petroleum employee PAC. One of the largest refining company PACs, active in supporting energy-friendly candidates.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00401224" },
  },
  {
    name: "Valero Energy Corporation PAC",
    type: "pac",
    internal_key: "pac_valero",
    description: "Valero Energy employee PAC. Major refiner that contributes to candidates supportive of refining and fossil fuel interests.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00369751" },
  },
  {
    name: "Devon Energy Corporation PAC",
    type: "pac",
    internal_key: "pac_devon",
    description: "Devon Energy employee PAC. Oklahoma-based oil and gas exploration company PAC.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00347260" },
  },
  {
    name: "Energy Transfer Partners PAC",
    type: "pac",
    internal_key: "pac_energy_transfer",
    description: "Energy Transfer Partners employee PAC. Pipeline company behind the Dakota Access Pipeline. Headed by Kelcy Warren, a major political donor.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00467431" },
  },
  {
    name: "American Petroleum Institute PAC",
    type: "pac",
    internal_key: "pac_api",
    description: "Political action committee of the American Petroleum Institute, the largest US trade association for oil and natural gas.",
    sectors: ["energy_fossil_fuels"],
    metadata: { fec_id: "C00533307" },
  },

  // Trade associations / lobbying organizations
  {
    name: "American Petroleum Institute",
    type: "organization",
    internal_key: "org_api",
    description: "The largest US trade association for the oil and natural gas industry, representing over 600 companies. Spends tens of millions annually on lobbying and has been central to opposing climate regulations.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "130433430", founded: 1919 },
  },
  {
    name: "American Chemistry Council",
    type: "organization",
    internal_key: "org_acc",
    description: "Trade association representing major chemical and petrochemical companies. Lobbies on plastics, emissions, and chemical regulation policy.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "530196556" },
  },
  {
    name: "National Mining Association",
    type: "organization",
    internal_key: "org_nma",
    description: "Trade association representing the mining industry including coal producers. Active in opposing EPA emissions regulations.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "521072710" },
  },
  {
    name: "American Gas Association",
    type: "organization",
    internal_key: "org_aga",
    description: "Trade association representing more than 200 natural gas utility companies. Lobbies against gas stove bans and electrification mandates.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "530214009" },
  },
  {
    name: "Western Energy Alliance",
    type: "organization",
    internal_key: "org_wea",
    description: "Trade association representing oil and natural gas companies operating on federal lands in the western US. Litigates against BLM leasing restrictions.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "840644147" },
  },

  // Major energy companies (parent corporations)
  {
    name: "ExxonMobil Corporation",
    type: "organization",
    internal_key: "org_exxonmobil",
    description: "Largest publicly traded oil and gas company in the US by market capitalization. Revenue of $344 billion (2023). Major lobbying presence in Washington.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ticker: "XOM", ein: "135409005" },
  },
  {
    name: "Chevron Corporation",
    type: "organization",
    internal_key: "org_chevron",
    description: "Second-largest US oil company. Revenue of $200 billion (2023). Active in opposing climate liability lawsuits and supporting LNG exports.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ticker: "CVX", ein: "940890210" },
  },
  {
    name: "Koch Industries",
    type: "organization",
    internal_key: "org_koch",
    description: "Second-largest privately held company in the US. Major fossil fuel conglomerate with extensive political and policy influence through the Koch network of donor organizations.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ein: "480445590" },
  },
  {
    name: "ConocoPhillips",
    type: "organization",
    internal_key: "org_conocophillips",
    description: "One of the largest independent exploration and production companies. Major holder of Alaskan and Permian Basin drilling rights.",
    sectors: ["energy_fossil_fuels"],
    metadata: { ticker: "COP", ein: "010562944" },
  },
  {
    name: "Marathon Petroleum Corporation",
    type: "organization",
    internal_key: "org_marathon",
    description: "Largest petroleum refiner in the US with 13 refineries. Revenue of $150 billion (2023).",
    sectors: ["energy_fossil_fuels"],
    metadata: { ticker: "MPC", ein: "271284632" },
  },

  // Key individuals
  {
    name: "Charles Koch",
    type: "person",
    internal_key: "person_charles_koch",
    description: "Chairman and CEO of Koch Industries. Co-founder of the Koch donor network, one of the most influential political spending operations in the US. Has spent hundreds of millions supporting candidates and organizations that oppose climate regulation.",
    sectors: ["energy_fossil_fuels"],
  },
  {
    name: "Kelcy Warren",
    type: "person",
    internal_key: "person_kelcy_warren",
    description: "Executive Chairman of Energy Transfer. Major Republican donor who has given tens of millions to PACs and candidates. Energy Transfer operates the Dakota Access Pipeline.",
    sectors: ["energy_fossil_fuels"],
  },
  {
    name: "Harold Hamm",
    type: "person",
    internal_key: "person_harold_hamm",
    description: "Founder and Executive Chairman of Continental Resources. Major Republican donor and informal energy advisor to multiple presidential campaigns. Pioneer of horizontal drilling in the Bakken Shale.",
    sectors: ["energy_fossil_fuels"],
  },
  {
    name: "Darren Woods",
    type: "person",
    internal_key: "person_darren_woods",
    description: "Chairman and CEO of ExxonMobil since 2017. Has led the company through climate litigation and shareholder activism while expanding LNG investments.",
    sectors: ["energy_fossil_fuels"],
  },

  // Industry node for the sector
  {
    name: "Fossil fuel industry",
    type: "industry",
    internal_key: "industry_fossil_fuels",
    description: "The network of oil, gas, coal, and petrochemical companies, trade associations, PACs, and individual donors that lobby to protect and expand fossil fuel production and oppose climate regulations.",
    sectors: ["energy_fossil_fuels"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_koch", target: "org_koch", type: "instrument_of", description: "Koch Industries PAC is the political arm of Koch Industries" },
  { source: "pac_chevron", target: "org_chevron", type: "instrument_of", description: "Chevron PAC is the political arm of Chevron Corporation" },
  { source: "pac_exxonmobil", target: "org_exxonmobil", type: "instrument_of", description: "ExxonMobil PAC is the political arm of ExxonMobil Corporation" },
  { source: "pac_conocophillips", target: "org_conocophillips", type: "instrument_of", description: "ConocoPhillips PAC is the political arm of ConocoPhillips" },
  { source: "pac_marathon", target: "org_marathon", type: "instrument_of", description: "Marathon Petroleum PAC is the political arm of Marathon Petroleum Corporation" },
  { source: "pac_api", target: "org_api", type: "instrument_of", description: "API PAC is the political arm of the American Petroleum Institute" },
  { source: "pac_energy_transfer", target: "industry_fossil_fuels", type: "instrument_of", description: "Energy Transfer PAC supports candidates favorable to pipeline and midstream interests" },

  // Executive-to-company links
  { source: "person_charles_koch", target: "org_koch", type: "worked_for", description: "Chairman and CEO of Koch Industries" },
  { source: "person_kelcy_warren", target: "pac_energy_transfer", type: "donated_to", description: "Major personal donor to Energy Transfer PAC and related political entities" },
  { source: "person_harold_hamm", target: "industry_fossil_fuels", type: "donated_to", description: "Major individual donor to fossil fuel-aligned political candidates and PACs" },
  { source: "person_darren_woods", target: "org_exxonmobil", type: "worked_for", description: "Chairman and CEO of ExxonMobil since 2017" },

  // Trade association-to-industry links
  { source: "org_api", target: "industry_fossil_fuels", type: "instrument_of", description: "API is the flagship trade association for the oil and gas industry" },
  { source: "org_acc", target: "industry_fossil_fuels", type: "instrument_of", description: "ACC represents petrochemical companies in the fossil fuel supply chain" },
  { source: "org_nma", target: "industry_fossil_fuels", type: "instrument_of", description: "NMA represents the coal mining industry" },
  { source: "org_aga", target: "industry_fossil_fuels", type: "instrument_of", description: "AGA represents the natural gas utility sector" },
  { source: "org_wea", target: "industry_fossil_fuels", type: "instrument_of", description: "Western Energy Alliance represents oil/gas companies operating on federal lands" },

  // Company-to-industry links
  { source: "org_exxonmobil", target: "industry_fossil_fuels", type: "part_of_coalition_with", description: "ExxonMobil is the largest US oil and gas company and a leading member of API" },
  { source: "org_chevron", target: "industry_fossil_fuels", type: "part_of_coalition_with", description: "Chevron is the second-largest US oil company and a leading API member" },
  { source: "org_koch", target: "industry_fossil_fuels", type: "part_of_coalition_with", description: "Koch Industries is one of the largest fossil fuel conglomerates and a leading funder of anti-climate-regulation efforts" },
  { source: "org_conocophillips", target: "industry_fossil_fuels", type: "part_of_coalition_with", description: "ConocoPhillips is a major independent oil and gas producer" },
  { source: "org_marathon", target: "industry_fossil_fuels", type: "part_of_coalition_with", description: "Marathon is the largest US petroleum refiner" },
];

// Energy-related policy outcomes
const ENERGY_POLICY_OUTCOMES = [
  {
    title: "Inflation Reduction Act - Energy Provisions (H.R.5376)",
    description: "Historic $369 billion in energy and climate investments including clean energy tax credits, EV incentives, and methane fee. Also included provisions favorable to fossil fuels including mandatory federal oil and gas lease sales.",
    type: "legislation",
    date: "2022-08-16",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/117th-congress/house-bill/5376",
    bill_slug: "HR-5376-117",
  },
  {
    title: "Willow Project Approval (ConocoPhillips Alaska)",
    description: "Biden administration approved the Willow oil drilling project on Alaska's North Slope, allowing 3 of 5 proposed drill pads. Expected to produce up to 180,000 barrels of oil per day and generate $17 billion in revenue over 30 years.",
    type: "executive_action",
    date: "2023-03-13",
    status: "enacted",
    official_url: "https://www.blm.gov/programs/energy-and-minerals/oil-and-gas/about/alaska/willow",
    bill_slug: "EXEC-WILLOW-2023",
  },
  {
    title: "EPA Power Plant Emissions Rule (Clean Air Act Section 111)",
    description: "EPA rule requiring existing coal and new natural gas power plants to reduce carbon emissions by 90% by 2032, or use carbon capture technology. Challenged in court by industry.",
    type: "regulation",
    date: "2024-04-25",
    status: "challenged",
    official_url: "https://www.epa.gov/stationary-sources-air-pollution/greenhouse-gas-standards-and-guidelines-fossil-fuel-fired-power",
    bill_slug: "EPA-111-POWER-PLANTS-2024",
  },
  {
    title: "LNG Export Pause (DOE Review)",
    description: "Biden administration paused approval of new liquefied natural gas export permits pending environmental review. Industry groups including API sued to overturn the pause.",
    type: "executive_action",
    date: "2024-01-26",
    status: "challenged",
    official_url: "https://www.energy.gov/articles/doe-pauses-pending-decisions-new-lng-exports",
    bill_slug: "DOE-LNG-PAUSE-2024",
  },
  {
    title: "West Virginia v. EPA (Supreme Court)",
    description: "Supreme Court ruled 6-3 that the EPA cannot use the Clean Air Act to mandate a sweeping shift from coal to renewable energy. Major victory for the fossil fuel industry, limiting EPA's regulatory authority under the major questions doctrine.",
    type: "court_ruling",
    date: "2022-06-30",
    status: "enacted",
    official_url: "https://www.supremecourt.gov/opinions/21pdf/20-1530_n758.pdf",
    bill_slug: "SCOTUS-WV-V-EPA-2022",
  },
  {
    title: "H.R.1 - Lower Energy Costs Act",
    description: "Republican-backed bill to expand oil and gas drilling on federal lands and waters, streamline pipeline permitting, restrict the president's ability to halt LNG exports, and repeal parts of the Inflation Reduction Act. Passed House, did not advance in Senate.",
    type: "legislation",
    date: "2023-03-30",
    status: "passed",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/1",
    bill_slug: "HR-1-118",
  },
  {
    title: "Keystone XL Pipeline Permit Revocation",
    description: "Executive order revoking the presidential permit for the Keystone XL pipeline on the first day of the Biden administration. The pipeline would have carried 830,000 barrels per day of Canadian tar sands oil to the US Gulf Coast.",
    type: "executive_action",
    date: "2021-01-20",
    status: "enacted",
    official_url: "https://www.whitehouse.gov/briefing-room/presidential-actions/2021/01/20/executive-order-protecting-public-health-and-environment-and-restoring-science-to-tackle-climate-crisis/",
    bill_slug: "EO-KEYSTONE-2021",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_fossil_fuels", outcome: "HR-1-118", description: "Lower Energy Costs Act was the top legislative priority for the fossil fuel industry in the 118th Congress" },
  { entity: "industry_fossil_fuels", outcome: "SCOTUS-WV-V-EPA-2022", description: "West Virginia v. EPA was a landmark victory for the fossil fuel industry, limiting EPA authority" },
  { entity: "org_api", outcome: "DOE-LNG-PAUSE-2024", description: "API sued to overturn the Biden LNG export pause" },
  { entity: "org_conocophillips", outcome: "EXEC-WILLOW-2023", description: "ConocoPhillips is the operator of the Willow Project" },
  { entity: "industry_fossil_fuels", outcome: "EO-KEYSTONE-2021", description: "Keystone XL cancellation was opposed by virtually the entire fossil fuel industry" },
  { entity: "industry_fossil_fuels", outcome: "EPA-111-POWER-PLANTS-2024", description: "EPA power plant rule is the primary regulatory threat opposed by the fossil fuel industry" },
];

// =========================================================================
// FEC API helpers
// =========================================================================

async function fec(path, params = {}) {
  const url = new URL(`${FEC_BASE}${path}`);
  url.searchParams.set("api_key", FEC_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url);
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  FEC rate limited — waiting 60 seconds...");
      await sleep(60000);
      return fec(path, params);
    }
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(500);
  return r.json();
}

// Fetch PAC contributions to candidates (Schedule B disbursements to candidates)
async function fetchPacContributions(committeeId, cycles, maxPages = 3) {
  const all = [];
  for (const cycle of cycles) {
    for (let page = 1; page <= maxPages; page++) {
      const data = await fec("/schedules/schedule_b/", {
        committee_id: committeeId,
        two_year_transaction_period: cycle,
        // Only political giving. Without this filter every vendor payment on
        // Schedule B (merch, subscriptions, bank fees) became a donated_to edge.
        disbursement_purpose_category: "CONTRIBUTIONS",
        per_page: 100,
        page,
        sort: "-disbursement_amount",
      });
      const results = data.results || [];
      all.push(...results);
      if (results.length < 100) break;
    }
  }
  return all;
}

// =========================================================================
// Main
// =========================================================================

async function main() {
  console.log("=== Energy/Fossil Fuels Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of ENERGY_ENTITIES) {
    const id = await upsertEntity(e);
    console.log(`  ${e.type}: ${e.name} -> ${id}`);
  }

  // 2. Create structural relationships
  console.log("\n--- Creating structural relationships ---");
  for (const rel of STRUCTURAL_RELATIONSHIPS) {
    const sourceId = await findEntityIdByKey(rel.source);
    const targetId = await findEntityIdByKey(rel.target);
    if (!sourceId || !targetId) {
      console.warn(`  Missing entity for relationship: ${rel.source} -> ${rel.target}`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: sourceId,
      target_entity_id: targetId,
      relationship_type: rel.type,
      description: rel.description,
    });
    console.log(`  ${rel.source} -[${rel.type}]-> ${rel.target}`);
  }

  // 3. Create policy outcomes
  console.log("\n--- Creating policy outcomes ---");
  for (const po of ENERGY_POLICY_OUTCOMES) {
    await upsertOutcome(po);
    console.log(`  ${po.bill_slug}: ${po.title}`);
  }

  // 4. Create priority bill links
  console.log("\n--- Creating priority bill links ---");
  for (const link of PRIORITY_BILL_LINKS) {
    const entityId = await findEntityIdByKey(link.entity);
    const { data: outcome } = await supabase
      .from("policy_outcomes")
      .select("id")
      .filter("metadata->>bill_slug", "eq", link.outcome)
      .maybeSingle();
    if (!entityId || !outcome) {
      console.warn(`  Missing entity/outcome for ${link.entity} -> ${link.outcome}`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: entityId,
      target_outcome_id: outcome.id,
      relationship_type: "advocated_for",
      description: link.description,
    });
    console.log(`  ${link.entity} -> ${link.outcome}`);
  }

  // 5. Fetch FEC PAC contributions to candidates
  console.log("\n--- Fetching FEC PAC contributions ---");
  const cycles = [2022, 2024];
  const pacKeys = [
    "pac_koch", "pac_chevron", "pac_exxonmobil", "pac_conocophillips",
    "pac_marathon", "pac_valero", "pac_devon", "pac_energy_transfer", "pac_api",
  ];

  let totalContribs = 0;
  for (const pacKey of pacKeys) {
    const { data: pacEntity } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .filter("external_ids->>internal_key", "eq", pacKey)
      .maybeSingle();
    if (!pacEntity) continue;

    const fecId = pacEntity.metadata?.fec_id;
    if (!fecId) continue;

    console.log(`\n  ${pacEntity.name} (${fecId}):`);
    const contributions = await fetchPacContributions(fecId, cycles);
    console.log(`    Raw contributions fetched: ${contributions.length}`);

    // Aggregate by recipient
    const byRecipient = new Map();
    for (const c of contributions) {
      if (!c.recipient_name) continue;
      const k = c.recipient_committee_id || c.recipient_name;
      const cur = byRecipient.get(k) || {
        recipient_name: c.recipient_name,
        recipient_committee_id: c.recipient_committee_id,
        total: 0,
        count: 0,
      };
      cur.total += Number(c.disbursement_amount || 0);
      cur.count += 1;
      byRecipient.set(k, cur);
    }

    // Create candidate entities and donation relationships (top 20)
    const sorted = Array.from(byRecipient.values()).sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 20);

    for (const agg of top) {
      if (agg.total < 1000) continue; // skip tiny amounts

      const candidateKey = agg.recipient_committee_id
        ? `fec_candidate_cmte:${agg.recipient_committee_id}`
        : `fec_candidate:${agg.recipient_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity({
        name: agg.recipient_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_committee_id: agg.recipient_committee_id },
        sectors: ["energy_fossil_fuels"],
      });

      const amt = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });
      await upsertRelationship({
        source_entity_id: pacEntity.id,
        target_entity_id: candidateId,
        relationship_type: "donated_to",
        description: `${amt} across ${agg.count} contributions (${cycles.join(", ")} cycles)`,
        source_url: `https://www.fec.gov/data/disbursements/?committee_id=${fecId}`,
      });
      totalContribs++;
    }
    console.log(`    Top recipients linked: ${top.length}`);
  }

  // 6. Source citations
  console.log("\n--- Creating source citations ---");
  await upsertSource({
    title: "OpenSecrets: Oil & Gas Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=E01",
    publication: "OpenSecrets (Center for Responsive Politics)",
    type: "database",
  });
  await upsertSource({
    title: "FEC PAC Disbursement Data",
    url: "https://www.fec.gov/data/disbursements/",
    publication: "Federal Election Commission",
    type: "database",
  });
  await upsertSource({
    title: "API Annual Lobbying Expenditures",
    url: "https://www.opensecrets.org/orgs/american-petroleum-institute/lobbying?id=D000031493",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${ENERGY_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${ENERGY_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
