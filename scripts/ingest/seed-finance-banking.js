// scripts/ingest/seed-finance-banking.js
// Seeds the finance/banking sector into the QPQ Tracker database.
// Covers major bank PACs, trade associations, companies,
// key executives, and finance-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - Public reporting on banking industry lobbying
//
// Run:  node scripts/ingest/seed-finance-banking.js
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
// Seed data: Finance/Banking PACs, companies, and trade groups
// =========================================================================

const FINANCE_ENTITIES = [
  // PACs
  {
    name: "JPMorgan Chase PAC",
    type: "pac",
    internal_key: "pac_jpmorgan",
    description: "JPMorgan Chase political action committee. PAC of the largest US bank, major donor to candidates on financial services committees.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00154377" },
  },
  {
    name: "Goldman Sachs PAC",
    type: "pac",
    internal_key: "pac_goldman",
    description: "Goldman Sachs Group political action committee. PAC of Wall Street's most politically connected investment bank.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00390351" },
  },
  {
    name: "Citigroup PAC",
    type: "pac",
    internal_key: "pac_citigroup",
    description: "Citigroup Inc. political action committee. Major donor to candidates involved in derivatives and global banking regulation.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00283549" },
  },
  {
    name: "Bank of America PAC",
    type: "pac",
    internal_key: "pac_bofa",
    description: "Bank of America Corporation political action committee. PAC of the second-largest US bank by assets.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00093963" },
  },
  {
    name: "Wells Fargo PAC",
    type: "pac",
    internal_key: "pac_wellsfargo",
    description: "Wells Fargo & Company political action committee. Major consumer bank PAC, active despite ongoing regulatory consent orders.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00142786" },
  },
  {
    name: "Morgan Stanley PAC",
    type: "pac",
    internal_key: "pac_morganstanley",
    description: "Morgan Stanley political action committee. PAC of the major investment bank and wealth management firm.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00197418" },
  },
  {
    name: "American Bankers Association PAC (BANKPAC)",
    type: "pac",
    internal_key: "pac_aba",
    description: "BANKPAC, the political action committee of the American Bankers Association. One of the largest financial services PACs, representing the banking industry broadly.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00004275" },
  },
  {
    name: "Securities Industry and Financial Markets Association PAC (SIFMA PAC)",
    type: "pac",
    internal_key: "pac_sifma",
    description: "SIFMA PAC, the political action committee of the Securities Industry and Financial Markets Association. Represents broker-dealers and investment banks.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00307900" },
  },
  {
    name: "Credit Union National Association PAC (CUNA)",
    type: "pac",
    internal_key: "pac_cuna",
    description: "Credit Union National Association political action committee. Represents the credit union industry in federal elections.",
    sectors: ["finance_banking"],
    metadata: { fec_id: "C00004952" },
  },

  // Trade associations / lobbying organizations
  {
    name: "American Bankers Association (ABA)",
    type: "organization",
    internal_key: "org_aba",
    description: "The largest banking trade group in the United States, representing banks of all sizes. Lobbies extensively on capital requirements, fintech regulation, and consumer lending rules.",
    sectors: ["finance_banking"],
    metadata: { opensecrets_id: "D000000088" },
  },
  {
    name: "Securities Industry and Financial Markets Association (SIFMA)",
    type: "organization",
    internal_key: "org_sifma",
    description: "Trade association representing broker-dealers, investment banks, and asset managers. Lobbies on securities regulation, market structure, and capital markets policy.",
    sectors: ["finance_banking"],
    metadata: {},
  },
  {
    name: "Consumer Bankers Association (CBA)",
    type: "organization",
    internal_key: "org_cba",
    description: "Trade association representing the retail banking industry. Lobbies on consumer lending policy, credit card regulation, and overdraft fee rules.",
    sectors: ["finance_banking"],
    metadata: {},
  },
  {
    name: "Financial Services Forum",
    type: "organization",
    internal_key: "org_fsf",
    description: "Lobbying group composed of the CEOs of the eight largest US financial institutions. Focuses on systemic regulation, capital requirements, and bank supervision policy.",
    sectors: ["finance_banking"],
    metadata: {},
  },

  // Major financial companies (parent corporations)
  {
    name: "JPMorgan Chase",
    type: "organization",
    internal_key: "org_jpmorgan",
    description: "Largest US bank by assets with $162 billion in revenue (2023). Dominant in investment banking and consumer lending. Major lobbying presence in Washington on capital requirements and derivatives regulation.",
    sectors: ["finance_banking"],
    metadata: { ticker: "JPM" },
  },
  {
    name: "Goldman Sachs",
    type: "organization",
    internal_key: "org_goldman",
    description: "Major investment bank and financial services company with $46 billion in revenue (2023). Wall Street's most politically connected firm, with a long history of executives rotating into government.",
    sectors: ["finance_banking"],
    metadata: { ticker: "GS" },
  },
  {
    name: "Bank of America",
    type: "organization",
    internal_key: "org_bofa",
    description: "Second-largest US bank by assets with $98 billion in revenue (2023). Major consumer and commercial bank with significant lobbying on capital requirements and consumer protection rules.",
    sectors: ["finance_banking"],
    metadata: { ticker: "BAC" },
  },
  {
    name: "Citigroup",
    type: "organization",
    internal_key: "org_citigroup",
    description: "Major global bank with $78 billion in revenue (2023). Significant lobbying on derivatives regulation, cross-border banking rules, and capital requirements.",
    sectors: ["finance_banking"],
    metadata: { ticker: "C" },
  },
  {
    name: "Wells Fargo",
    type: "organization",
    internal_key: "org_wellsfargo",
    description: "Major consumer bank with $82 billion in revenue (2023). Still under consent orders from the fake accounts scandal. Active in lobbying on consumer banking regulation and overdraft fee rules.",
    sectors: ["finance_banking"],
    metadata: { ticker: "WFC" },
  },

  // Key individuals
  {
    name: "Jamie Dimon",
    type: "person",
    internal_key: "person_jamie_dimon",
    description: "CEO of JPMorgan Chase, the most influential bank CEO in Washington. Member of the Financial Services Forum. Known for direct engagement with regulators and lawmakers on capital requirements and banking policy.",
    sectors: ["finance_banking"],
  },
  {
    name: "David Solomon",
    type: "person",
    internal_key: "person_david_solomon",
    description: "CEO of Goldman Sachs. Major Republican donor with significant personal political contributions. Leads Goldman's government affairs strategy.",
    sectors: ["finance_banking"],
  },
  {
    name: "Brian Moynihan",
    type: "person",
    internal_key: "person_brian_moynihan",
    description: "CEO of Bank of America and chair of the Financial Services Forum. Key voice in lobbying on systemic regulation and capital requirements for the largest US banks.",
    sectors: ["finance_banking"],
  },

  // Industry node for the sector
  {
    name: "Finance and banking industry",
    type: "industry",
    internal_key: "industry_finance",
    description: "The network of major banks, investment firms, trade associations, PACs, and individual donors that lobby on financial regulation, capital requirements, consumer protection, and derivatives policy.",
    sectors: ["finance_banking"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_jpmorgan", target: "org_jpmorgan", type: "instrument_of", description: "JPMorgan Chase PAC is the political arm of JPMorgan Chase" },
  { source: "pac_goldman", target: "org_goldman", type: "instrument_of", description: "Goldman Sachs PAC is the political arm of Goldman Sachs" },
  { source: "pac_citigroup", target: "org_citigroup", type: "instrument_of", description: "Citigroup PAC is the political arm of Citigroup" },
  { source: "pac_bofa", target: "org_bofa", type: "instrument_of", description: "Bank of America PAC is the political arm of Bank of America" },
  { source: "pac_wellsfargo", target: "org_wellsfargo", type: "instrument_of", description: "Wells Fargo PAC is the political arm of Wells Fargo" },
  { source: "pac_morganstanley", target: "industry_finance", type: "instrument_of", description: "Morgan Stanley PAC supports candidates favorable to investment banking and wealth management interests" },
  { source: "pac_aba", target: "org_aba", type: "instrument_of", description: "BANKPAC is the political arm of the American Bankers Association" },
  { source: "pac_sifma", target: "org_sifma", type: "instrument_of", description: "SIFMA PAC is the political arm of the Securities Industry and Financial Markets Association" },
  { source: "pac_cuna", target: "industry_finance", type: "instrument_of", description: "CUNA PAC supports candidates favorable to credit union industry interests" },

  // Executive-to-company links
  { source: "person_jamie_dimon", target: "org_jpmorgan", type: "worked_for", description: "CEO of JPMorgan Chase" },
  { source: "person_jamie_dimon", target: "org_fsf", type: "worked_for", description: "Member of the Financial Services Forum" },
  { source: "person_david_solomon", target: "org_goldman", type: "worked_for", description: "CEO of Goldman Sachs" },
  { source: "person_brian_moynihan", target: "org_bofa", type: "worked_for", description: "CEO of Bank of America" },
  { source: "person_brian_moynihan", target: "org_fsf", type: "worked_for", description: "Chair of the Financial Services Forum" },

  // Trade association-to-industry links
  { source: "org_aba", target: "industry_finance", type: "instrument_of", description: "ABA is the largest banking trade association in the US" },
  { source: "org_sifma", target: "industry_finance", type: "instrument_of", description: "SIFMA represents broker-dealers and investment banks" },
  { source: "org_cba", target: "industry_finance", type: "instrument_of", description: "CBA represents retail banks on consumer lending policy" },
  { source: "org_fsf", target: "industry_finance", type: "instrument_of", description: "Financial Services Forum represents the CEOs of the 8 largest US banks" },

  // Company-to-industry links
  { source: "org_jpmorgan", target: "industry_finance", type: "part_of_coalition_with", description: "JPMorgan Chase is the largest US bank and a leading member of ABA and Financial Services Forum" },
  { source: "org_goldman", target: "industry_finance", type: "part_of_coalition_with", description: "Goldman Sachs is Wall Street's most politically connected investment bank" },
  { source: "org_bofa", target: "industry_finance", type: "part_of_coalition_with", description: "Bank of America is the second-largest US bank" },
  { source: "org_citigroup", target: "industry_finance", type: "part_of_coalition_with", description: "Citigroup is a major global bank with significant lobbying on derivatives regulation" },
  { source: "org_wellsfargo", target: "industry_finance", type: "part_of_coalition_with", description: "Wells Fargo is a major consumer bank still under consent orders from fake accounts scandal" },
];

// Finance-related policy outcomes
const FINANCE_POLICY_OUTCOMES = [
  {
    title: "Basel III Endgame Capital Rules (Fed/OCC/FDIC proposal)",
    description: "Federal Reserve, OCC, and FDIC joint proposal to increase capital requirements for the largest US banks by approximately 19%. Intense industry lobbying campaign succeeded in reducing the proposed increase to approximately 9%.",
    type: "regulation",
    date: "2023-07-27",
    status: "proposed",
    bill_slug: "BASEL-III-ENDGAME-2023",
  },
  {
    title: "Dodd-Frank Section 1071 Small Business Lending Data Rule (CFPB)",
    description: "CFPB rule requiring financial institutions to collect and report demographic data on small business lending applications. The banking industry sued to block the rule, arguing it imposes excessive compliance burdens.",
    type: "regulation",
    date: "2023-03-30",
    status: "challenged",
    bill_slug: "CFPB-1071-LENDING-2023",
  },
  {
    title: "CFPB Credit Card Late Fee Rule",
    description: "CFPB rule capping credit card late fees at $8, down from the typical $32 charged by major issuers. Blocked by court injunction after the banking industry and US Chamber of Commerce filed lawsuit.",
    type: "regulation",
    date: "2024-03-05",
    status: "challenged",
    bill_slug: "CFPB-LATE-FEE-2024",
  },
  {
    title: "Financial Innovation and Technology for the 21st Century Act (FIT21, H.R.4763)",
    description: "Bipartisan crypto regulatory framework bill giving the CFTC primary authority over digital commodity markets. Supported by the financial industry as providing regulatory clarity. Passed the House with significant bipartisan support.",
    type: "legislation",
    date: "2024-05-22",
    status: "passed",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/4763",
    bill_slug: "FIT21-HR4763-118",
  },
  {
    title: "Overdraft/NSF Fee Reforms (CFPB)",
    description: "CFPB proposed rule limiting overdraft fees at large banks (assets over $10 billion) to $5, down from an average of $35. Estimated to save consumers $3.5 billion annually.",
    type: "regulation",
    date: "2024-01-17",
    status: "proposed",
    bill_slug: "CFPB-OVERDRAFT-2024",
  },
  {
    title: "SEC Climate Disclosure Rule",
    description: "SEC rule requiring public companies to disclose climate-related financial risks and greenhouse gas emissions. Challenged in court by industry groups including financial services firms arguing the rule exceeds SEC authority.",
    type: "regulation",
    date: "2024-03-06",
    status: "challenged",
    bill_slug: "SEC-CLIMATE-DISCLOSURE-2024",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_finance", outcome: "BASEL-III-ENDGAME-2023", type: "advocated_against", description: "Banking industry mounted massive lobbying campaign against Basel III Endgame capital requirements, reducing proposed increase from ~19% to ~9%" },
  { entity: "industry_finance", outcome: "CFPB-1071-LENDING-2023", type: "advocated_against", description: "Banking industry sued to block CFPB small business lending data collection rule" },
  { entity: "industry_finance", outcome: "CFPB-LATE-FEE-2024", type: "advocated_against", description: "Banking industry and US Chamber of Commerce obtained court injunction blocking CFPB credit card late fee cap" },
  { entity: "industry_finance", outcome: "FIT21-HR4763-118", type: "advocated_for", description: "Financial industry supported FIT21 as providing needed regulatory clarity for digital assets" },
  { entity: "industry_finance", outcome: "CFPB-OVERDRAFT-2024", type: "advocated_against", description: "Banking industry opposed CFPB proposed $5 cap on overdraft fees at large banks" },
  { entity: "industry_finance", outcome: "SEC-CLIMATE-DISCLOSURE-2024", type: "advocated_against", description: "Financial industry challenged SEC climate disclosure rule in court" },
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
  console.log("=== Finance/Banking Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of FINANCE_ENTITIES) {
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
  for (const po of FINANCE_POLICY_OUTCOMES) {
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
    "pac_jpmorgan", "pac_goldman", "pac_citigroup", "pac_bofa",
    "pac_wellsfargo", "pac_morganstanley", "pac_aba", "pac_sifma", "pac_cuna",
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
        sectors: ["finance_banking"],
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
    title: "OpenSecrets: Commercial Banks Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=F03",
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
    title: "ABA Annual Lobbying Expenditures",
    url: "https://www.opensecrets.org/orgs/american-bankers-assn/lobbying?id=D000000088",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${FINANCE_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${FINANCE_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
