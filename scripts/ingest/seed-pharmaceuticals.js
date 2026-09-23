// scripts/ingest/seed-pharmaceuticals.js
// Seeds the pharmaceutical/health sector into the QPQ Tracker database.
// Covers major pharma PACs, trade associations (PhRMA, BIO), companies,
// key executives, and drug pricing / health policy outcomes.
//
// Data sources:
//   - FEC PAC contribution filings (via openFEC API)
//   - OpenSecrets pharma industry profiles
//   - Public reporting on pharma lobbying
//
// Run:  node scripts/ingest/seed-pharmaceuticals.js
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
// Seed data: Pharma PACs, companies, and trade groups
// =========================================================================

const PHARMA_ENTITIES = [
  // PACs
  {
    name: "Pfizer Inc. PAC",
    type: "pac",
    internal_key: "pac_pfizer",
    description: "Pfizer employee political action committee. One of the largest pharma PACs, contributing to members of health and commerce committees.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00016683" },
  },
  {
    name: "Johnson & Johnson Employees' Good Government Fund",
    type: "pac",
    internal_key: "pac_jnj",
    description: "Johnson & Johnson employee PAC. Major contributor to health policy legislators.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00110338" },
  },
  {
    name: "Merck & Co. Inc. PAC",
    type: "pac",
    internal_key: "pac_merck",
    description: "Merck employee PAC. Active contributor to bipartisan health committee members.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00092718" },
  },
  {
    name: "AbbVie PAC",
    type: "pac",
    internal_key: "pac_abbvie",
    description: "AbbVie employee PAC. Maker of Humira, the world's best-selling drug until biosimilar competition began in 2023.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00554253" },
  },
  {
    name: "Eli Lilly and Company PAC",
    type: "pac",
    internal_key: "pac_lilly",
    description: "Eli Lilly employee PAC. Maker of insulin and GLP-1 obesity drugs (Mounjaro/Zepbound). Active in drug pricing policy debates.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00082867" },
  },
  {
    name: "Amgen Inc. PAC",
    type: "pac",
    internal_key: "pac_amgen",
    description: "Amgen employee PAC. Major biotech company PAC focused on preserving biologics exclusivity periods.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00317040" },
  },
  {
    name: "PhRMA PAC",
    type: "pac",
    internal_key: "pac_phrma",
    description: "Political action committee of the Pharmaceutical Research and Manufacturers of America. The industry's flagship PAC.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00300376" },
  },
  {
    name: "Bristol-Myers Squibb Company PAC",
    type: "pac",
    internal_key: "pac_bms",
    description: "Bristol-Myers Squibb employee PAC. Major oncology and cardiovascular drug maker.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00103697" },
  },
  {
    name: "AstraZeneca US Government Affairs PAC",
    type: "pac",
    internal_key: "pac_astrazeneca",
    description: "AstraZeneca employee PAC for US political contributions.",
    sectors: ["pharmaceuticals"],
    metadata: { fec_id: "C00367789" },
  },

  // Trade associations / lobbying organizations
  {
    name: "Pharmaceutical Research and Manufacturers of America (PhRMA)",
    type: "organization",
    internal_key: "org_phrma",
    description: "The largest and most influential pharmaceutical trade association in the US. Spends over $30 million per year on lobbying, making it one of the top lobbying organizations in Washington. Led opposition to Medicare drug price negotiation.",
    sectors: ["pharmaceuticals"],
    metadata: { ein: "521860842", founded: 1958 },
  },
  {
    name: "Biotechnology Innovation Organization (BIO)",
    type: "organization",
    internal_key: "org_bio",
    description: "Trade association representing biotech companies. Lobbies to protect biologics data exclusivity and patent protections for biologic drugs.",
    sectors: ["pharmaceuticals"],
    metadata: { ein: "521889434" },
  },
  {
    name: "Healthcare Distribution Alliance",
    type: "organization",
    internal_key: "org_hda",
    description: "Trade association representing pharmaceutical distributors including McKesson, AmerisourceBergen, and Cardinal Health. Active in opioid litigation and supply chain regulation.",
    sectors: ["pharmaceuticals"],
    metadata: { ein: "521613000" },
  },

  // Major pharmaceutical companies
  {
    name: "Pfizer Inc.",
    type: "organization",
    internal_key: "org_pfizer",
    description: "One of the world's largest pharmaceutical companies ($58.5 billion revenue in 2023). Maker of the COVID-19 vaccine (Comirnaty), Paxlovid, and extensive oncology portfolio.",
    sectors: ["pharmaceuticals"],
    metadata: { ticker: "PFE", ein: "135315170" },
  },
  {
    name: "Johnson & Johnson",
    type: "organization",
    internal_key: "org_jnj",
    description: "Diversified healthcare conglomerate ($85 billion revenue in 2023). Pharmaceutical division (Janssen) makes Stelara, Darzalex, and Tremfya. Facing ongoing talc litigation.",
    sectors: ["pharmaceuticals"],
    metadata: { ticker: "JNJ", ein: "220890182" },
  },
  {
    name: "Merck & Co.",
    type: "organization",
    internal_key: "org_merck",
    description: "Major pharmaceutical company ($60.1 billion revenue in 2023). Maker of Keytruda (cancer immunotherapy), Gardasil (HPV vaccine), and Januvia (diabetes). Keytruda is the world's best-selling drug.",
    sectors: ["pharmaceuticals"],
    metadata: { ticker: "MRK", ein: "220109110" },
  },
  {
    name: "AbbVie Inc.",
    type: "organization",
    internal_key: "org_abbvie",
    description: "Pharmaceutical company spun off from Abbott Laboratories in 2013 ($54.3 billion revenue in 2023). Humira was the world's best-selling drug for 20 years. Aggressive patent thicketing strategy delayed biosimilar competition.",
    sectors: ["pharmaceuticals"],
    metadata: { ticker: "ABBV", ein: "321067100" },
  },
  {
    name: "Eli Lilly and Company",
    type: "organization",
    internal_key: "org_lilly",
    description: "Pharmaceutical company ($34.1 billion revenue in 2023) that surpassed $1 trillion market cap on GLP-1 obesity drug momentum. Maker of Mounjaro/Zepbound, insulin products, and Alzheimer's drug donanemab.",
    sectors: ["pharmaceuticals"],
    metadata: { ticker: "LLY", ein: "350470950" },
  },

  // Key individuals
  {
    name: "Albert Bourla",
    type: "person",
    internal_key: "person_bourla",
    description: "Chairman and CEO of Pfizer since 2019. Led Pfizer's COVID-19 vaccine development and mRNA pivot. Has publicly opposed government drug price negotiations.",
    sectors: ["pharmaceuticals"],
  },
  {
    name: "Stephen Ubl",
    type: "person",
    internal_key: "person_ubl",
    description: "President and CEO of PhRMA since 2015. Led the trade group's opposition to the Inflation Reduction Act drug pricing provisions and Medicare negotiation authority.",
    sectors: ["pharmaceuticals"],
  },
  {
    name: "David Ricks",
    type: "person",
    internal_key: "person_ricks",
    description: "Chairman and CEO of Eli Lilly since 2017. Has led the company through the GLP-1/obesity drug revolution while facing scrutiny over insulin pricing.",
    sectors: ["pharmaceuticals"],
  },

  // Industry node
  {
    name: "Pharmaceutical industry",
    type: "industry",
    internal_key: "industry_pharma",
    description: "The network of drug manufacturers, biotech companies, trade associations, pharmacy benefit managers, distributors, PACs, and individual donors that lobby to protect drug pricing power, patent exclusivity, and regulatory advantages.",
    sectors: ["pharmaceuticals"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_pfizer", target: "org_pfizer", type: "instrument_of", description: "Pfizer PAC is the political arm of Pfizer Inc." },
  { source: "pac_jnj", target: "org_jnj", type: "instrument_of", description: "J&J PAC is the political arm of Johnson & Johnson" },
  { source: "pac_merck", target: "org_merck", type: "instrument_of", description: "Merck PAC is the political arm of Merck & Co." },
  { source: "pac_abbvie", target: "org_abbvie", type: "instrument_of", description: "AbbVie PAC is the political arm of AbbVie Inc." },
  { source: "pac_lilly", target: "org_lilly", type: "instrument_of", description: "Eli Lilly PAC is the political arm of Eli Lilly and Company" },
  { source: "pac_phrma", target: "org_phrma", type: "instrument_of", description: "PhRMA PAC is the political arm of the PhRMA trade association" },

  // Executive-to-company links
  { source: "person_bourla", target: "org_pfizer", type: "worked_for", description: "Chairman and CEO of Pfizer since 2019" },
  { source: "person_ubl", target: "org_phrma", type: "worked_for", description: "President and CEO of PhRMA since 2015" },
  { source: "person_ricks", target: "org_lilly", type: "worked_for", description: "Chairman and CEO of Eli Lilly since 2017" },

  // Trade association-to-industry links
  { source: "org_phrma", target: "industry_pharma", type: "instrument_of", description: "PhRMA is the flagship lobbying organization for brand-name drug manufacturers" },
  { source: "org_bio", target: "industry_pharma", type: "instrument_of", description: "BIO represents biotech companies in patent and regulatory policy" },
  { source: "org_hda", target: "industry_pharma", type: "instrument_of", description: "HDA represents the pharmaceutical distribution chain" },

  // Company-to-industry links
  { source: "org_pfizer", target: "industry_pharma", type: "part_of_coalition_with", description: "Pfizer is one of the world's largest pharmaceutical companies and a key PhRMA member" },
  { source: "org_jnj", target: "industry_pharma", type: "part_of_coalition_with", description: "Johnson & Johnson is the largest healthcare company by revenue" },
  { source: "org_merck", target: "industry_pharma", type: "part_of_coalition_with", description: "Merck is a top-five global pharmaceutical company" },
  { source: "org_abbvie", target: "industry_pharma", type: "part_of_coalition_with", description: "AbbVie is a major pharmaceutical company with aggressive IP strategy" },
  { source: "org_lilly", target: "industry_pharma", type: "part_of_coalition_with", description: "Eli Lilly is the most valuable pharmaceutical company by market cap" },
];

// Pharmaceutical policy outcomes
const PHARMA_POLICY_OUTCOMES = [
  {
    title: "Inflation Reduction Act - Drug Pricing Provisions (H.R.5376)",
    description: "First-ever Medicare drug price negotiation authority. Starting in 2026, Medicare can negotiate prices for 10 high-cost drugs, expanding to 20 by 2029. Also caps insulin at $35/month for Medicare beneficiaries and requires manufacturers to pay rebates if prices rise faster than inflation.",
    type: "legislation",
    date: "2022-08-16",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/117th-congress/house-bill/5376",
    bill_slug: "HR-5376-117-DRUGS",
  },
  {
    title: "BIOSECURE Act (H.R.8333/S.3558)",
    description: "Prohibits US government agencies from contracting with certain Chinese biotech companies (WuXi AppTec, BGI, others). Supported by US pharma as a way to reduce Chinese supply chain dependency.",
    type: "legislation",
    date: "2024-09-09",
    status: "passed",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/8333",
    bill_slug: "HR-8333-118",
  },
  {
    title: "FTC v. Amgen - PBM Rebate Lawsuit",
    description: "FTC sued the three largest pharmacy benefit managers (Express Scripts, CVS Caremark, OptumRx) alleging they inflated insulin prices through rebate practices. First major antitrust action against PBMs.",
    type: "enforcement",
    date: "2024-09-20",
    status: "pending",
    official_url: "https://www.ftc.gov/legal-library/browse/cases-proceedings/insulin",
    bill_slug: "FTC-PBM-INSULIN-2024",
  },
  {
    title: "Medicare Drug Price Negotiation - First 10 Drugs Selected",
    description: "CMS selected the first 10 drugs for Medicare price negotiation under the IRA. Includes Eliquis, Jardiance, Xarelto, Januvia, Farxiga, Entresto, Enbrel, Imbruvica, Stelara, and Fiasp/NovoLog. Manufacturers challenged in court but lost.",
    type: "executive_action",
    date: "2023-08-29",
    status: "enacted",
    official_url: "https://www.cms.gov/inflation-reduction-act-and-medicare/medicare-drug-price-negotiation",
    bill_slug: "CMS-DRUG-NEGOTIATION-2023",
  },
  {
    title: "MARCH-IN Rights Proposal (NIH Framework)",
    description: "Biden administration proposed a framework for using march-in rights to address excessive pricing of drugs developed with taxpayer-funded research. PhRMA opposed, calling it government price controls.",
    type: "regulation",
    date: "2023-12-07",
    status: "proposed",
    official_url: "https://www.whitehouse.gov/briefing-room/statements-releases/2023/12/07/fact-sheet-biden-harris-administration-takes-new-actions-to-lower-prescription-drug-costs/",
    bill_slug: "NIH-MARCH-IN-2023",
  },
  {
    title: "Insulin Price Caps - State-Level Legislation",
    description: "Over 25 states passed laws capping out-of-pocket insulin costs, typically at $25-35 per month. Major manufacturers (Lilly, Novo Nordisk, Sanofi) voluntarily capped prices after public pressure.",
    type: "legislation",
    date: "2023-03-01",
    status: "enacted",
    official_url: "https://www.ncsl.org/health/state-insulin-action",
    bill_slug: "STATE-INSULIN-CAPS-2023",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_pharma", outcome: "HR-5376-117-DRUGS", description: "PhRMA spent over $100M opposing the IRA's Medicare drug negotiation provisions" },
  { entity: "org_phrma", outcome: "CMS-DRUG-NEGOTIATION-2023", description: "PhRMA and member companies filed lawsuits challenging Medicare drug price negotiation" },
  { entity: "org_phrma", outcome: "NIH-MARCH-IN-2023", description: "PhRMA led industry opposition to the march-in rights framework" },
  { entity: "org_lilly", outcome: "STATE-INSULIN-CAPS-2023", description: "Eli Lilly was the first major manufacturer to voluntarily cap insulin prices at $35" },
  { entity: "industry_pharma", outcome: "HR-8333-118", description: "BIOSECURE Act was supported by US pharmaceutical companies to reduce Chinese supply chain dependency" },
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
  console.log("=== Pharmaceuticals Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of PHARMA_ENTITIES) {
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
  for (const po of PHARMA_POLICY_OUTCOMES) {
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

  // 5. Fetch FEC PAC contributions
  console.log("\n--- Fetching FEC PAC contributions ---");
  const cycles = [2022, 2024];
  const pacKeys = [
    "pac_pfizer", "pac_jnj", "pac_merck", "pac_abbvie",
    "pac_lilly", "pac_amgen", "pac_phrma", "pac_bms", "pac_astrazeneca",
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

    const sorted = Array.from(byRecipient.values()).sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 20);

    for (const agg of top) {
      if (agg.total < 1000) continue;

      const candidateKey = agg.recipient_committee_id
        ? `fec_candidate_cmte:${agg.recipient_committee_id}`
        : `fec_candidate:${agg.recipient_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity({
        name: agg.recipient_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_committee_id: agg.recipient_committee_id },
        sectors: ["pharmaceuticals"],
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
    title: "OpenSecrets: Pharmaceuticals/Health Products Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=H04",
    publication: "OpenSecrets (Center for Responsive Politics)",
    type: "database",
  });
  await upsertSource({
    title: "PhRMA Annual Lobbying Reports",
    url: "https://www.opensecrets.org/orgs/pharmaceutical-research-manufacturers-of-america/lobbying?id=D000000504",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${PHARMA_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${PHARMA_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
