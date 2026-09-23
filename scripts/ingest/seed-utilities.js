// scripts/ingest/seed-utilities.js
// Seeds the utilities sector into the QPQ Tracker database.
// Covers major electric/gas utility PACs, trade associations, companies,
// key executives, and utility-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - Public reporting on utility lobbying
//
// Run:  node scripts/ingest/seed-utilities.js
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
// Seed data: Utilities PACs, companies, and trade groups
// =========================================================================

const UTILITIES_ENTITIES = [
  // PACs
  {
    name: "Duke Energy PAC",
    type: "pac",
    internal_key: "pac_duke_energy",
    description: "Duke Energy Corporation political action committee. One of the largest utility PACs, funding candidates on energy and commerce committees.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00365536" },
  },
  {
    name: "Southern Company PAC (SouthernPAC)",
    type: "pac",
    internal_key: "pac_southern",
    description: "Southern Company political action committee. Major utility PAC supporting candidates aligned with utility interests in the Southeast.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00109546" },
  },
  {
    name: "NextEra Energy PAC",
    type: "pac",
    internal_key: "pac_nextera",
    description: "NextEra Energy political action committee. Supports candidates favorable to utility-scale renewables and transmission investment.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00350793" },
  },
  {
    name: "Dominion Energy PAC",
    type: "pac",
    internal_key: "pac_dominion",
    description: "Dominion Energy political action committee. Active in supporting candidates in Virginia and key energy committee members.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00063875" },
  },
  {
    name: "Exelon Corporation PAC",
    type: "pac",
    internal_key: "pac_exelon",
    description: "Exelon Corporation political action committee. Supports candidates favorable to nuclear energy and utility regulation.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00224642" },
  },
  {
    name: "American Electric Power PAC (AEP PAC)",
    type: "pac",
    internal_key: "pac_aep",
    description: "American Electric Power employee political action committee. One of the largest electric utility PACs in the US.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00110056" },
  },
  {
    name: "Edison International PAC (SoCal Edison)",
    type: "pac",
    internal_key: "pac_edison_intl",
    description: "Edison International employee political action committee. Parent company of Southern California Edison.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00146464" },
  },
  {
    name: "Edison Electric Institute PAC (EEI PAC)",
    type: "pac",
    internal_key: "pac_eei",
    description: "Political action committee of the Edison Electric Institute, the trade association of investor-owned electric utilities.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00042283" },
  },
  {
    name: "National Rural Electric Cooperative Association PAC (NRECA-ACRE)",
    type: "pac",
    internal_key: "pac_nreca",
    description: "Political action committee of NRECA, representing over 900 rural electric cooperatives. One of the largest PACs in the US by total contributions.",
    sectors: ["utilities"],
    metadata: { fec_id: "C00040253" },
  },

  // Trade associations / lobbying organizations
  {
    name: "Edison Electric Institute (EEI)",
    type: "organization",
    internal_key: "org_eei",
    description: "Trade association of investor-owned electric utilities. Lobbies on grid regulation, rate-setting, and renewable mandates. Represents companies that generate and deliver electricity to 235 million Americans.",
    sectors: ["utilities"],
    metadata: { founded: 1933 },
  },
  {
    name: "American Gas Association (AGA)",
    type: "organization",
    internal_key: "org_aga_utility",
    description: "Trade association of natural gas utilities. Lobbies against gas stove bans and electrification mandates. Represents more than 200 natural gas utility companies serving 77 million customers.",
    sectors: ["utilities"],
    metadata: { founded: 1918 },
  },
  {
    name: "National Rural Electric Cooperative Association (NRECA)",
    type: "organization",
    internal_key: "org_nreca",
    description: "Represents over 900 rural electric cooperatives serving 42 million people across 56% of US landmass. Lobbies on rural energy policy, grid reliability, and cooperative regulatory treatment.",
    sectors: ["utilities"],
    metadata: { founded: 1942 },
  },

  // Major utility companies (parent corporations)
  {
    name: "Duke Energy",
    type: "organization",
    internal_key: "org_duke_energy",
    description: "Largest electric utility in the US by revenue ($29B, 2023). Serves 8.2 million customers across 6 states. Major coal-to-gas and renewables transition underway.",
    sectors: ["utilities"],
    metadata: { ticker: "DUK" },
  },
  {
    name: "Southern Company",
    type: "organization",
    internal_key: "org_southern",
    description: "$24B revenue (2023). Major utility holding company serving 9 million customers in the Southeast. Operates Alabama Power, Georgia Power, Mississippi Power, and Southern Company Gas.",
    sectors: ["utilities"],
    metadata: { ticker: "SO" },
  },
  {
    name: "NextEra Energy",
    type: "organization",
    internal_key: "org_nextera",
    description: "Largest electric utility in the world by market capitalization. Owns Florida Power & Light and the largest wind and solar portfolio of any company globally.",
    sectors: ["utilities"],
    metadata: { ticker: "NEE" },
  },
  {
    name: "Dominion Energy",
    type: "organization",
    internal_key: "org_dominion",
    description: "$14B revenue (2023). Serves 7 million customers in Virginia, the Carolinas, and Ohio. Major player in offshore wind and grid modernization.",
    sectors: ["utilities"],
    metadata: { ticker: "D" },
  },
  {
    name: "Exelon Corporation",
    type: "organization",
    internal_key: "org_exelon",
    description: "$21B revenue (2023). Operates 6 utilities serving 10 million customers. Largest nuclear fleet in the US after spinning off Constellation Energy in 2022.",
    sectors: ["utilities"],
    metadata: { ticker: "EXC" },
  },

  // Key individuals
  {
    name: "Lynn Good",
    type: "person",
    internal_key: "person_lynn_good",
    description: "Former CEO of Duke Energy (2013-2024). Chaired the Edison Electric Institute. Influential voice in utility regulation and the coal-to-clean energy transition.",
    sectors: ["utilities"],
  },
  {
    name: "Tom Fanning",
    type: "person",
    internal_key: "person_tom_fanning",
    description: "Former CEO of Southern Company (2010-2023). Prominent utility executive and Republican donor. Oversaw the Vogtle nuclear expansion, the only new US nuclear plant in a generation.",
    sectors: ["utilities"],
  },
  {
    name: "John Ketchum",
    type: "person",
    internal_key: "person_john_ketchum",
    description: "CEO of NextEra Energy. Leading voice for utility-scale renewables and transmission investment. Oversees the largest wind and solar portfolio of any company globally.",
    sectors: ["utilities"],
  },

  // Industry node for the sector
  {
    name: "Electric and gas utility industry",
    type: "industry",
    internal_key: "industry_utilities",
    description: "The network of electric and gas utility companies, trade associations, PACs, and individual executives that lobby on grid regulation, rate-setting, emissions rules, and energy infrastructure investment.",
    sectors: ["utilities"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_duke_energy", target: "org_duke_energy", type: "instrument_of", description: "Duke Energy PAC is the political arm of Duke Energy" },
  { source: "pac_southern", target: "org_southern", type: "instrument_of", description: "SouthernPAC is the political arm of Southern Company" },
  { source: "pac_nextera", target: "org_nextera", type: "instrument_of", description: "NextEra Energy PAC is the political arm of NextEra Energy" },
  { source: "pac_dominion", target: "org_dominion", type: "instrument_of", description: "Dominion Energy PAC is the political arm of Dominion Energy" },
  { source: "pac_exelon", target: "org_exelon", type: "instrument_of", description: "Exelon PAC is the political arm of Exelon Corporation" },
  { source: "pac_aep", target: "industry_utilities", type: "instrument_of", description: "AEP PAC supports candidates favorable to electric utility interests" },
  { source: "pac_edison_intl", target: "industry_utilities", type: "instrument_of", description: "Edison International PAC supports candidates favorable to utility interests" },
  { source: "pac_eei", target: "org_eei", type: "instrument_of", description: "EEI PAC is the political arm of the Edison Electric Institute" },
  { source: "pac_nreca", target: "org_nreca", type: "instrument_of", description: "NRECA-ACRE is the political arm of the National Rural Electric Cooperative Association" },

  // Executive-to-company links
  { source: "person_lynn_good", target: "org_duke_energy", type: "worked_for", description: "Former CEO of Duke Energy (2013-2024)" },
  { source: "person_tom_fanning", target: "org_southern", type: "worked_for", description: "Former CEO of Southern Company (2010-2023)" },
  { source: "person_john_ketchum", target: "org_nextera", type: "worked_for", description: "CEO of NextEra Energy" },

  // Trade association-to-industry links
  { source: "org_eei", target: "industry_utilities", type: "instrument_of", description: "EEI is the flagship trade association for investor-owned electric utilities" },
  { source: "org_aga_utility", target: "industry_utilities", type: "instrument_of", description: "AGA represents the natural gas utility sector" },
  { source: "org_nreca", target: "industry_utilities", type: "instrument_of", description: "NRECA represents over 900 rural electric cooperatives" },

  // Company-to-industry links
  { source: "org_duke_energy", target: "industry_utilities", type: "part_of_coalition_with", description: "Duke Energy is the largest US electric utility by revenue" },
  { source: "org_southern", target: "industry_utilities", type: "part_of_coalition_with", description: "Southern Company is a major utility holding company serving 9M customers in the Southeast" },
  { source: "org_nextera", target: "industry_utilities", type: "part_of_coalition_with", description: "NextEra Energy is the largest electric utility in the world by market cap" },
  { source: "org_dominion", target: "industry_utilities", type: "part_of_coalition_with", description: "Dominion Energy serves 7M customers across Virginia, Carolinas, and Ohio" },
  { source: "org_exelon", target: "industry_utilities", type: "part_of_coalition_with", description: "Exelon operates 6 utilities serving 10M customers and the largest US nuclear fleet" },
];

// Utility-related policy outcomes
const UTILITIES_POLICY_OUTCOMES = [
  {
    title: "IRA Clean Energy Tax Credits (Sections 45/48)",
    description: "Production and investment tax credits for wind, solar, battery storage, and nuclear extended through 2032 with bonus adders. Major benefit to utility capital investment in clean energy generation and storage.",
    type: "legislation",
    date: "2022-08-16",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/117th-congress/house-bill/5376",
    bill_slug: "IRA-CLEAN-ENERGY-CREDITS-2022",
  },
  {
    title: "FERC Transmission Planning Rule (Order 1920)",
    description: "Requires regional transmission planning on a 20-year horizon and cost allocation for new interstate transmission lines. Utilities split on cost allocation methodology.",
    type: "regulation",
    date: "2024-05-13",
    status: "enacted",
    official_url: "https://www.ferc.gov/media/order-no-1920",
    bill_slug: "FERC-ORDER-1920-2024",
  },
  {
    title: "EPA Power Plant Emissions Rule (Section 111)",
    description: "Requires existing coal and new gas plants to cut carbon 90% by 2032 using carbon capture or co-firing with hydrogen. Utilities challenged the rule in court.",
    type: "regulation",
    date: "2024-04-25",
    status: "challenged",
    official_url: "https://www.epa.gov/stationary-sources-air-pollution/greenhouse-gas-standards-and-guidelines-fossil-fuel-fired-power",
    bill_slug: "EPA-111-POWER-PLANTS-2024",
  },
  {
    title: "Grid Reliability and Resilience Act",
    description: "Utility-backed legislation to require EPA to consider grid reliability impacts before finalizing emissions rules. Introduced in the 118th Congress.",
    type: "legislation",
    date: "2024-03-07",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/118th-congress",
    bill_slug: "GRID-RELIABILITY-ACT-118",
  },
  {
    title: "CPSC Gas Stove Ban Proposal",
    description: "Consumer Product Safety Commission considered restricting gas stoves for health reasons. AGA and gas utilities lobbied heavily against the proposal. CPSC ultimately backed down from a ban.",
    type: "regulation",
    date: "2023-01-11",
    status: "failed",
    official_url: "https://www.cpsc.gov/",
    bill_slug: "CPSC-GAS-STOVE-2023",
  },
  {
    title: "Vogtle Nuclear Plant Units 3 & 4 (Georgia PSC Approval)",
    description: "Southern Company's Vogtle expansion, the only new US nuclear plant in a generation. Final cost $35 billion, more than double the original estimate, borne by ratepayers. Georgia Public Service Commission approved cost recovery.",
    type: "regulation",
    date: "2023-07-31",
    status: "enacted",
    official_url: "https://psc.ga.gov/",
    bill_slug: "VOGTLE-NUCLEAR-2023",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_utilities", outcome: "IRA-CLEAN-ENERGY-CREDITS-2022", type: "advocated_for", description: "Electric utilities advocated for clean energy tax credits that subsidize utility-scale wind, solar, and nuclear investment" },
  { entity: "org_eei", outcome: "FERC-ORDER-1920-2024", type: "advocated_for", description: "EEI advocated for transmission planning reform with reservations on cost allocation methodology" },
  { entity: "industry_utilities", outcome: "EPA-111-POWER-PLANTS-2024", type: "advocated_against", description: "Utilities challenged EPA power plant emissions rule in court, arguing it threatens grid reliability" },
  { entity: "industry_utilities", outcome: "GRID-RELIABILITY-ACT-118", type: "advocated_for", description: "Utilities backed legislation requiring EPA to consider grid reliability before finalizing emissions rules" },
  { entity: "org_aga_utility", outcome: "CPSC-GAS-STOVE-2023", type: "advocated_against", description: "AGA led aggressive lobbying campaign against proposed gas stove restrictions" },
  { entity: "org_southern", outcome: "VOGTLE-NUCLEAR-2023", type: "advocated_for", description: "Southern Company built and operated the Vogtle nuclear expansion and sought ratepayer cost recovery" },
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
  console.log("=== Utilities Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of UTILITIES_ENTITIES) {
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
  for (const po of UTILITIES_POLICY_OUTCOMES) {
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
      relationship_type: link.type,
      description: link.description,
    });
    console.log(`  ${link.entity} -> ${link.outcome}`);
  }

  // 5. Fetch FEC PAC contributions to candidates
  console.log("\n--- Fetching FEC PAC contributions ---");
  const cycles = [2022, 2024];
  const pacKeys = [
    "pac_duke_energy", "pac_southern", "pac_nextera", "pac_dominion",
    "pac_exelon", "pac_aep", "pac_edison_intl", "pac_eei", "pac_nreca",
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
        sectors: ["utilities"],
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
    title: "OpenSecrets: Electric Utilities Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=E08",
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
    title: "EEI Annual Lobbying Expenditures",
    url: "https://www.opensecrets.org/orgs/edison-electric-institute/lobbying?id=D000000200",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${UTILITIES_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${UTILITIES_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
