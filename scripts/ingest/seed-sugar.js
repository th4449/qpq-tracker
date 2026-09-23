// scripts/ingest/seed-sugar.js
// Seeds the sugar sector into the QPQ Tracker database.
// Covers major sugar PACs, trade associations, companies,
// key individuals, and sugar-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - USDA Economic Research Service sugar data
//
// Run:  node scripts/ingest/seed-sugar.js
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
// Seed data: Sugar PACs, companies, and trade groups
// =========================================================================

const SUGAR_ENTITIES = [
  // PACs
  {
    name: "American Sugar Alliance PAC",
    type: "pac",
    internal_key: "pac_american_sugar_alliance",
    description: "Political action committee of the American Sugar Alliance, the umbrella lobbying coalition for US sugar producers. Funds candidates who support the federal sugar program.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00352245" },
  },
  {
    name: "American Crystal Sugar PAC",
    type: "pac",
    internal_key: "pac_american_crystal_sugar",
    description: "Political action committee of American Crystal Sugar, the largest sugarbeet cooperative in the US. One of the top agricultural PAC contributors in every cycle.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00035006" },
  },
  {
    name: "Florida Crystals PAC (Flo-Sun/Fanjul family)",
    type: "pac",
    internal_key: "pac_florida_crystals",
    description: "Political action committee associated with Florida Crystals and the Fanjul family. Funds candidates in both parties to protect the sugar price support program.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00306332" },
  },
  {
    name: "U.S. Sugar Corporation PAC",
    type: "pac",
    internal_key: "pac_us_sugar",
    description: "Political action committee of U.S. Sugar Corporation, the second-largest sugar producer in Florida. Active in supporting candidates who defend sugar subsidies and oppose Everglades land acquisition.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00080473" },
  },
  {
    name: "American Sugar Cane League PAC",
    type: "pac",
    internal_key: "pac_sugar_cane_league",
    description: "Political action committee of the American Sugar Cane League, representing Louisiana sugarcane growers. Funds candidates supportive of domestic sugar price supports.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00003178" },
  },
  {
    name: "Rio Grande Valley Sugar Growers PAC",
    type: "pac",
    internal_key: "pac_rio_grande_sugar",
    description: "Political action committee of Rio Grande Valley Sugar Growers, representing Texas sugarcane producers. Supports candidates who defend the sugar program and oppose free trade in sugar.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00106740" },
  },
  {
    name: "Western Sugar Cooperative PAC",
    type: "pac",
    internal_key: "pac_western_sugar",
    description: "Political action committee of Western Sugar Cooperative, a sugarbeet processor operating across several western states. Funds candidates supportive of sugar price supports.",
    sectors: ["sugar"],
    metadata: { fec_id: "C00296335" },
  },

  // Trade associations / lobbying organizations
  {
    name: "American Sugar Alliance",
    type: "organization",
    internal_key: "org_american_sugar_alliance",
    description: "Umbrella coalition of sugarcane and sugarbeet growers, processors, and refiners lobbying for protectionist sugar policy. The primary lobbying voice for the US sugar program, which keeps domestic prices roughly double world market levels.",
    sectors: ["sugar"],
    metadata: {},
  },
  {
    name: "Sweetener Users Association",
    type: "organization",
    internal_key: "org_sweetener_users",
    description: "Trade association of food and beverage manufacturers opposing sugar subsidies. Acts as a counterweight to the sugar lobby, arguing that the sugar program raises costs for consumers and food companies.",
    sectors: ["sugar"],
    metadata: {},
  },
  {
    name: "American Sugar Cane League",
    type: "organization",
    internal_key: "org_sugar_cane_league",
    description: "Trade association representing Louisiana sugarcane growers. One of the oldest agricultural lobbying organizations in the US, focused on protecting the federal sugar program and securing disaster relief for sugarcane farmers.",
    sectors: ["sugar"],
    metadata: {},
  },

  // Major companies
  {
    name: "Florida Crystals (Fanjul Corporation)",
    type: "organization",
    internal_key: "org_florida_crystals",
    description: "Largest sugar cane refiner in the US, privately held by the Fanjul family. Massive political donor that hedges both parties. Controls vast sugarcane acreage in the Florida Everglades Agricultural Area.",
    sectors: ["sugar"],
    metadata: {},
  },
  {
    name: "U.S. Sugar Corporation",
    type: "organization",
    internal_key: "org_us_sugar",
    description: "Second-largest sugar producer in Florida and a major landowner in the Everglades region. Has opposed proposals to purchase its land for Everglades restoration while heavily lobbying to maintain the federal sugar program.",
    sectors: ["sugar"],
    metadata: {},
  },
  {
    name: "American Crystal Sugar",
    type: "organization",
    internal_key: "org_american_crystal_sugar",
    description: "Largest sugarbeet cooperative in the US, based in Minnesota. Its PAC is consistently one of the top agricultural PAC contributors nationwide. Represents thousands of sugarbeet growers in the Red River Valley.",
    sectors: ["sugar"],
    metadata: {},
  },
  {
    name: "ASR Group (formerly Domino Sugar parent)",
    type: "organization",
    internal_key: "org_asr_group",
    description: "Largest sugar refiner in the world, controlled by the Fanjul family. Operates under brands including Domino Sugar, C&H Sugar, and Florida Crystals. Refines both domestic and imported raw sugar.",
    sectors: ["sugar"],
    metadata: {},
  },

  // Key individuals
  {
    name: "Alfonso \"Alfy\" Fanjul Jr.",
    type: "person",
    internal_key: "person_alfy_fanjul",
    description: "Co-owner of Fanjul Corporation/Florida Crystals. Historically a Democratic donor and one of the most politically connected sugar barons in the US. The Fanjul family hedges both parties to maintain bipartisan support for the sugar program.",
    sectors: ["sugar"],
  },
  {
    name: "Jose \"Pepe\" Fanjul",
    type: "person",
    internal_key: "person_pepe_fanjul",
    description: "Co-owner of Fanjul Corporation. Historically a Republican donor. Together with his brother Alfy, the Fanjul family hedges both parties, ensuring the sugar program has bipartisan protection regardless of which party controls Congress or the White House.",
    sectors: ["sugar"],
  },
  {
    name: "Ryan Weston",
    type: "person",
    internal_key: "person_ryan_weston",
    description: "Chairman of the American Sugar Alliance and the primary lobbyist for the US sugar program. Leads the industry's efforts to maintain price supports and import quotas in every Farm Bill reauthorization.",
    sectors: ["sugar"],
  },

  // Industry node for the sector
  {
    name: "Sugar industry",
    type: "industry",
    internal_key: "industry_sugar",
    description: "The network of sugarcane and sugarbeet growers, processors, refiners, trade associations, PACs, and individual donors that lobby to protect the US sugar program — a federal price support and import quota system that keeps domestic sugar prices roughly double world market levels.",
    sectors: ["sugar"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_american_sugar_alliance", target: "org_american_sugar_alliance", type: "instrument_of", description: "American Sugar Alliance PAC is the political arm of the American Sugar Alliance" },
  { source: "pac_american_crystal_sugar", target: "org_american_crystal_sugar", type: "instrument_of", description: "American Crystal Sugar PAC is the political arm of American Crystal Sugar cooperative" },
  { source: "pac_florida_crystals", target: "org_florida_crystals", type: "instrument_of", description: "Florida Crystals PAC is the political arm of Florida Crystals / Fanjul Corporation" },
  { source: "pac_us_sugar", target: "org_us_sugar", type: "instrument_of", description: "U.S. Sugar PAC is the political arm of U.S. Sugar Corporation" },
  { source: "pac_sugar_cane_league", target: "org_sugar_cane_league", type: "instrument_of", description: "American Sugar Cane League PAC is the political arm of the American Sugar Cane League" },
  { source: "pac_rio_grande_sugar", target: "industry_sugar", type: "instrument_of", description: "Rio Grande Valley Sugar Growers PAC supports candidates favorable to the sugar program" },
  { source: "pac_western_sugar", target: "industry_sugar", type: "instrument_of", description: "Western Sugar Cooperative PAC supports candidates favorable to sugarbeet interests" },

  // Executive-to-company links
  { source: "person_alfy_fanjul", target: "org_florida_crystals", type: "worked_for", description: "Co-owner of Fanjul Corporation / Florida Crystals" },
  { source: "person_pepe_fanjul", target: "org_florida_crystals", type: "worked_for", description: "Co-owner of Fanjul Corporation / Florida Crystals" },
  { source: "person_alfy_fanjul", target: "industry_sugar", type: "donated_to", description: "Major Democratic-leaning individual donor supporting the sugar program" },
  { source: "person_pepe_fanjul", target: "industry_sugar", type: "donated_to", description: "Major Republican-leaning individual donor supporting the sugar program" },
  { source: "person_ryan_weston", target: "org_american_sugar_alliance", type: "worked_for", description: "Chairman of the American Sugar Alliance" },

  // Trade association-to-industry links
  { source: "org_american_sugar_alliance", target: "industry_sugar", type: "instrument_of", description: "American Sugar Alliance is the umbrella lobbying coalition for the US sugar industry" },
  { source: "org_sweetener_users", target: "industry_sugar", type: "instrument_of", description: "Sweetener Users Association opposes sugar subsidies as a counterweight within the sugar policy debate" },
  { source: "org_sugar_cane_league", target: "industry_sugar", type: "instrument_of", description: "American Sugar Cane League represents Louisiana sugarcane growers" },

  // Company-to-industry links
  { source: "org_florida_crystals", target: "industry_sugar", type: "part_of_coalition_with", description: "Florida Crystals / Fanjul Corporation is the largest US sugarcane refiner and the most politically connected sugar company" },
  { source: "org_us_sugar", target: "industry_sugar", type: "part_of_coalition_with", description: "U.S. Sugar Corporation is the second-largest Florida sugar producer and a major Everglades landowner" },
  { source: "org_american_crystal_sugar", target: "industry_sugar", type: "part_of_coalition_with", description: "American Crystal Sugar is the largest US sugarbeet cooperative" },
  { source: "org_asr_group", target: "industry_sugar", type: "part_of_coalition_with", description: "ASR Group is the largest sugar refiner in the world, controlled by the Fanjul family" },
];

// Sugar-related policy outcomes
const SUGAR_POLICY_OUTCOMES = [
  {
    title: "US Sugar Program (Farm Bill Title I)",
    description: "Federal price support and import quota system that keeps domestic sugar prices roughly double world market levels. Renewed in every Farm Bill since 1934. Provides price guarantees, marketing allotments, and tariff-rate quotas on imports.",
    type: "legislation",
    date: "2018-12-20",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/115th-congress/house-bill/2",
    bill_slug: "SUGAR-PROGRAM-FARM-BILL-2018",
  },
  {
    title: "2023 Farm Bill Reauthorization - Sugar Provisions",
    description: "Sugar lobby fighting to maintain and strengthen sugar program provisions in the new farm bill. Reauthorization stalled in Congress as competing interests debate subsidy levels and import quota adjustments.",
    type: "legislation",
    date: "2024-05-01",
    status: "pending",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/8467",
    bill_slug: "FARM-BILL-2023-SUGAR",
  },
  {
    title: "Sugar Reform Act (S.832, 118th Congress)",
    description: "Periodic bills to eliminate or reform the sugar price support program. Consistently defeated by the sugar lobby. Most recent attempt was S.832 in the 118th Congress, which would have phased out price supports and import quotas.",
    type: "legislation",
    date: "2023-03-16",
    status: "failed",
    official_url: "https://www.congress.gov/bill/118th-congress/senate-bill/832",
    bill_slug: "SUGAR-REFORM-ACT-118",
  },
  {
    title: "Everglades Reservoir Project (EAA Reservoir)",
    description: "Congressionally authorized reservoir south of Lake Okeechobee to reduce toxic algae discharges into Florida estuaries. U.S. Sugar opposed initial land purchase proposals that would have acquired sugar farmland in the Everglades Agricultural Area.",
    type: "legislation",
    date: "2020-12-27",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/116th-congress/house-bill/133",
    bill_slug: "EAA-RESERVOIR-2020",
  },
  {
    title: "Mexico Sugar Suspension Agreement",
    description: "Trade agreement limiting Mexican sugar imports to protect US producers. Renegotiated in 2017 to further restrict imports by setting minimum prices and limiting the share of refined sugar Mexico can export to the US.",
    type: "regulation",
    date: "2017-06-06",
    status: "enacted",
    official_url: "https://www.commerce.gov/news/press-releases/2017/06/us-department-commerce-reaches-agreements-suspend-countervailing-duty",
    bill_slug: "MEXICO-SUGAR-AGREEMENT-2017",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_sugar", outcome: "SUGAR-PROGRAM-FARM-BILL-2018", type: "advocated_for", description: "The sugar industry is the primary beneficiary and defender of the US Sugar Program in every Farm Bill" },
  { entity: "industry_sugar", outcome: "FARM-BILL-2023-SUGAR", type: "advocated_for", description: "The sugar lobby is fighting to maintain and strengthen sugar provisions in the 2023 Farm Bill reauthorization" },
  { entity: "industry_sugar", outcome: "SUGAR-REFORM-ACT-118", type: "advocated_against", description: "The sugar industry successfully lobbied to defeat the Sugar Reform Act, which would have eliminated price supports" },
  { entity: "org_us_sugar", outcome: "EAA-RESERVOIR-2020", type: "advocated_against", description: "U.S. Sugar Corporation opposed initial Everglades reservoir land purchase proposals that threatened its farmland holdings" },
  { entity: "industry_sugar", outcome: "MEXICO-SUGAR-AGREEMENT-2017", type: "advocated_for", description: "The sugar industry pushed for renegotiation of the Mexico suspension agreement to further restrict sugar imports" },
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
  console.log("=== Sugar Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of SUGAR_ENTITIES) {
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
  for (const po of SUGAR_POLICY_OUTCOMES) {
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
    "pac_american_sugar_alliance", "pac_american_crystal_sugar", "pac_florida_crystals",
    "pac_us_sugar", "pac_sugar_cane_league", "pac_rio_grande_sugar", "pac_western_sugar",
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
        sectors: ["sugar"],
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
    title: "OpenSecrets: Sugar Cane & Sugar Beets Industry Profile",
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
    title: "USDA Economic Research Service: Sugar & Sweeteners",
    url: "https://www.ers.usda.gov/topics/crops/sugar-and-sweeteners/",
    publication: "USDA Economic Research Service",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${SUGAR_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${SUGAR_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
