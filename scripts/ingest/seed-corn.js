// scripts/ingest/seed-corn.js
// Seeds the corn sector into the QPQ Tracker database.
// Covers major corn/ethanol PACs, trade associations, companies,
// key individuals, and corn-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - USDA ERS corn and feed grains data
//
// Run:  node scripts/ingest/seed-corn.js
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
// Seed data: Corn PACs, companies, and trade groups
// =========================================================================

const CORN_ENTITIES = [
  // PACs
  {
    name: "National Corn Growers Association PAC (Corn PAC)",
    type: "pac",
    internal_key: "pac_ncga",
    description: "National Corn Growers Association political action committee. Primary PAC for corn producers, funding candidates who support ethanol mandates and crop subsidies.",
    sectors: ["corn"],
    metadata: { fec_id: "C00141218" },
  },
  {
    name: "American Farm Bureau Federation PAC (AFBF AGRI-PAC)",
    type: "pac",
    internal_key: "pac_afbf",
    description: "American Farm Bureau Federation political action committee. Largest farm organization PAC, supporting candidates on crop insurance, trade, and farm bill issues.",
    sectors: ["corn"],
    metadata: { fec_id: "C00235655" },
  },
  {
    name: "Archer-Daniels-Midland PAC (ADM PAC)",
    type: "pac",
    internal_key: "pac_adm",
    description: "Archer-Daniels-Midland employee political action committee. Major corn processor and ethanol producer PAC funding candidates who support agricultural commodity and biofuel policy.",
    sectors: ["corn"],
    metadata: { fec_id: "C00040998" },
  },
  {
    name: "Deere & Company PAC (John Deere PAC)",
    type: "pac",
    internal_key: "pac_deere",
    description: "Deere & Company employee political action committee. Major farm equipment manufacturer PAC supporting candidates favorable to agricultural interests.",
    sectors: ["corn"],
    metadata: { fec_id: "C00042952" },
  },
  {
    name: "Renewable Fuels Association PAC",
    type: "pac",
    internal_key: "pac_rfa",
    description: "Renewable Fuels Association political action committee. Ethanol industry PAC funding candidates who support the Renewable Fuel Standard and biofuel mandates.",
    sectors: ["corn"],
    metadata: { fec_id: "C00430371" },
  },
  {
    name: "Growth Energy PAC",
    type: "pac",
    internal_key: "pac_growth_energy",
    description: "Growth Energy political action committee. Largest ethanol trade association PAC, supporting candidates who advocate for E15 year-round sales and biofuel mandates.",
    sectors: ["corn"],
    metadata: { fec_id: "C00462564" },
  },
  {
    name: "Land O'Lakes PAC (AMPI/LOL)",
    type: "pac",
    internal_key: "pac_landolakes",
    description: "Land O'Lakes political action committee (now merged, AMPI/LOL). Agricultural cooperative PAC supporting candidates favorable to dairy and crop policy.",
    sectors: ["corn"],
    metadata: { fec_id: "C00125401" },
  },

  // Trade associations / lobbying organizations
  {
    name: "National Corn Growers Association (NCGA)",
    type: "organization",
    internal_key: "org_ncga",
    description: "Primary trade group for corn producers. Lobbies for ethanol mandates and crop subsidies. Represents over 300,000 corn growers across the United States.",
    sectors: ["corn"],
    metadata: {},
  },
  {
    name: "Renewable Fuels Association (RFA)",
    type: "organization",
    internal_key: "org_rfa",
    description: "Ethanol industry trade group lobbying for the Renewable Fuel Standard. Represents the majority of US ethanol production capacity.",
    sectors: ["corn"],
    metadata: {},
  },
  {
    name: "Growth Energy",
    type: "organization",
    internal_key: "org_growth_energy",
    description: "Largest ethanol trade association. Lobbies for E15 year-round sales and biofuel mandates. Represents ethanol producers and supporters of expanded renewable fuel use.",
    sectors: ["corn"],
    metadata: {},
  },
  {
    name: "American Farm Bureau Federation (AFBF)",
    type: "organization",
    internal_key: "org_afbf",
    description: "Largest US farm organization. Lobbies on crop insurance, trade, and farm bill policy. Represents more than 6 million member families across all 50 states.",
    sectors: ["corn"],
    metadata: {},
  },

  // Major companies
  {
    name: "Archer-Daniels-Midland (ADM)",
    type: "organization",
    internal_key: "org_adm",
    description: "$93B revenue (2023). Largest corn processor and ethanol producer in the US. Major player in global agricultural commodity trading and processing.",
    sectors: ["corn"],
    metadata: { ticker: "ADM" },
  },
  {
    name: "Cargill",
    type: "organization",
    internal_key: "org_cargill",
    description: "Largest private company in the US, $177B revenue (2023). Major corn trader and processor with extensive global agricultural supply chain operations.",
    sectors: ["corn"],
    metadata: {},
  },
  {
    name: "POET LLC",
    type: "organization",
    internal_key: "org_poet",
    description: "Largest ethanol producer in the world with 33 production facilities. Privately held company headquartered in Sioux Falls, South Dakota.",
    sectors: ["corn"],
    metadata: {},
  },
  {
    name: "Corteva Agriscience",
    type: "organization",
    internal_key: "org_corteva",
    description: "Major seed and crop protection company spun off from DowDuPont. Leading supplier of corn seed genetics and crop protection products.",
    sectors: ["corn"],
    metadata: { ticker: "CTVA" },
  },

  // Key individuals
  {
    name: "Zippy Duvall",
    type: "person",
    internal_key: "person_zippy_duvall",
    description: "President of American Farm Bureau Federation. Primary voice for farm subsidies in Washington. Leads the largest US farm organization in advocating for crop insurance, trade, and farm bill priorities.",
    sectors: ["corn"],
  },
  {
    name: "John Bode",
    type: "person",
    internal_key: "person_john_bode",
    description: "CEO of Corn Refiners Association. Lobbies on high-fructose corn syrup and corn-based sweetener policy. Longtime advocate for corn processing industry interests in Washington.",
    sectors: ["corn"],
  },
  {
    name: "Jeff Broin",
    type: "person",
    internal_key: "person_jeff_broin",
    description: "CEO and founder of POET LLC. Major advocate for renewable fuel mandates. Built POET into the world's largest ethanol producer with 33 facilities across the Midwest.",
    sectors: ["corn"],
  },

  // Industry node for the sector
  {
    name: "Corn industry",
    type: "industry",
    internal_key: "industry_corn",
    description: "The network of corn producers, ethanol manufacturers, agricultural processors, trade associations, PACs, and individual leaders that lobby to protect and expand corn subsidies, ethanol mandates, and biofuel policy.",
    sectors: ["corn"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_ncga", target: "org_ncga", type: "instrument_of", description: "Corn PAC is the political arm of the National Corn Growers Association" },
  { source: "pac_afbf", target: "org_afbf", type: "instrument_of", description: "AFBF AGRI-PAC is the political arm of the American Farm Bureau Federation" },
  { source: "pac_adm", target: "org_adm", type: "instrument_of", description: "ADM PAC is the political arm of Archer-Daniels-Midland" },
  { source: "pac_rfa", target: "org_rfa", type: "instrument_of", description: "RFA PAC is the political arm of the Renewable Fuels Association" },
  { source: "pac_growth_energy", target: "org_growth_energy", type: "instrument_of", description: "Growth Energy PAC is the political arm of Growth Energy" },
  { source: "pac_deere", target: "industry_corn", type: "instrument_of", description: "John Deere PAC supports candidates favorable to agricultural and corn industry interests" },
  { source: "pac_landolakes", target: "industry_corn", type: "instrument_of", description: "Land O'Lakes PAC supports candidates favorable to agricultural cooperative interests" },

  // Executive-to-company links
  { source: "person_zippy_duvall", target: "org_afbf", type: "worked_for", description: "President of American Farm Bureau Federation" },
  { source: "person_john_bode", target: "industry_corn", type: "worked_for", description: "CEO of Corn Refiners Association, a key corn processing industry trade group" },
  { source: "person_jeff_broin", target: "org_poet", type: "worked_for", description: "CEO and founder of POET LLC" },

  // Trade association-to-industry links
  { source: "org_ncga", target: "industry_corn", type: "instrument_of", description: "NCGA is the primary trade association for corn producers" },
  { source: "org_rfa", target: "industry_corn", type: "instrument_of", description: "RFA is the ethanol industry trade group lobbying for renewable fuel mandates" },
  { source: "org_growth_energy", target: "industry_corn", type: "instrument_of", description: "Growth Energy is the largest ethanol trade association" },
  { source: "org_afbf", target: "industry_corn", type: "instrument_of", description: "AFBF is the largest US farm organization lobbying on crop insurance, trade, and farm bill" },

  // Company-to-industry links
  { source: "org_adm", target: "industry_corn", type: "part_of_coalition_with", description: "ADM is the largest corn processor and ethanol producer in the US" },
  { source: "org_cargill", target: "industry_corn", type: "part_of_coalition_with", description: "Cargill is the largest private company in the US and a major corn trader and processor" },
  { source: "org_poet", target: "industry_corn", type: "part_of_coalition_with", description: "POET is the largest ethanol producer in the world" },
  { source: "org_corteva", target: "industry_corn", type: "part_of_coalition_with", description: "Corteva is a major corn seed and crop protection company" },
];

// Corn-related policy outcomes
const CORN_POLICY_OUTCOMES = [
  {
    title: "Renewable Fuel Standard (RFS)",
    description: "EPA mandate requiring blending of biofuels (primarily corn ethanol) into gasoline. The corn lobby's single most important policy, driving demand for roughly 40% of the US corn crop.",
    type: "regulation",
    date: "2007-12-19",
    status: "enacted",
    official_url: null,
    bill_slug: "RFS-MANDATE-2007",
  },
  {
    title: "Farm Bill 2018 - Corn Provisions",
    description: "Title I crop subsidies, crop insurance subsidies, and commodity price supports that benefit corn growers. Provides the financial safety net that underpins US corn production.",
    type: "legislation",
    date: "2018-12-20",
    status: "enacted",
    official_url: null,
    bill_slug: "FARM-BILL-2018-CORN",
  },
  {
    title: "E15 Year-Round Sales (EPA Emergency Waiver Made Permanent)",
    description: "Allow year-round sale of E15 (15% ethanol) gasoline blend, previously restricted in summer due to volatility concerns. Expands ethanol demand by opening summer fuel market.",
    type: "regulation",
    date: "2024-04-28",
    status: "enacted",
    official_url: null,
    bill_slug: "E15-YEAR-ROUND-2024",
  },
  {
    title: "Sustainable Aviation Fuel Tax Credit (IRA Section 40B)",
    description: "$1.25-$1.75/gallon tax credit for sustainable aviation fuel, with corn ethanol as an eligible production pathway. Creates new high-value market for corn-based biofuels.",
    type: "legislation",
    date: "2022-08-16",
    status: "enacted",
    official_url: null,
    bill_slug: "SAF-CREDIT-IRA-2022",
  },
  {
    title: "2023 Farm Bill Reauthorization (Corn Provisions)",
    description: "Corn growers lobbying for increased reference prices, expanded crop insurance, and maintained ethanol mandates in the next farm bill reauthorization.",
    type: "legislation",
    date: "2024-05-01",
    status: "pending",
    official_url: null,
    bill_slug: "FARM-BILL-2023-CORN",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_corn", outcome: "RFS-MANDATE-2007", description: "The Renewable Fuel Standard is the corn lobby's single most important policy, driving demand for corn ethanol" },
  { entity: "industry_corn", outcome: "FARM-BILL-2018-CORN", description: "Farm Bill crop subsidies and price supports are the financial backbone of US corn production" },
  { entity: "industry_corn", outcome: "E15-YEAR-ROUND-2024", description: "Year-round E15 sales expand the ethanol market, a top priority for corn and ethanol interests" },
  { entity: "industry_corn", outcome: "SAF-CREDIT-IRA-2022", description: "Sustainable aviation fuel tax credit creates a new high-value market for corn-based ethanol" },
  { entity: "industry_corn", outcome: "FARM-BILL-2023-CORN", description: "Corn growers are lobbying for increased reference prices and expanded crop insurance in the next farm bill" },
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
  console.log("=== Corn Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of CORN_ENTITIES) {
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
  for (const po of CORN_POLICY_OUTCOMES) {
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
    "pac_ncga", "pac_afbf", "pac_adm", "pac_deere",
    "pac_rfa", "pac_growth_energy", "pac_landolakes",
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
        sectors: ["corn"],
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
    title: "OpenSecrets: Crop Production & Basic Processing Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=A01",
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
    title: "USDA ERS: Corn & Feed",
    url: "https://www.ers.usda.gov/topics/crops/corn-and-other-feed-grains/",
    publication: "USDA Economic Research Service",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${CORN_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${CORN_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
