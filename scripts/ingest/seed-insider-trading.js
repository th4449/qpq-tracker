// scripts/ingest/seed-insider-trading.js
// Seeds the insider trading / stock trading sector into the QPQ Tracker.
// Covers three layers:
//   1. Congressional stock trades (STOCK Act disclosures)
//   2. Executive branch financial disclosures (SEC/Treasury/Fed officials)
//   3. Corporate insider filings (SEC Form 4)
//
// This script seeds the entity structure, key known cases, and policy
// outcomes related to insider trading reform. The financial_transactions
// table (already in the schema) stores individual trade records.
//
// Data sources:
//   - House/Senate financial disclosure filings (via CapitolTrades / EFD)
//   - SEC EDGAR Form 4 filings
//   - Unusual Whales congressional trading tracker
//   - Public reporting on notable trades
//
// Run:  node scripts/ingest/seed-insider-trading.js

const {
  supabase, sleep,
  upsertEntity, findEntityIdByKey, upsertRelationship,
  upsertOutcome, upsertTransaction,
} = require("./_lib");

// =========================================================================
// Seed data: Key entities involved in insider trading / stock trading
// =========================================================================

const INSIDER_ENTITIES = [
  // Industry sector node
  {
    name: "Congressional stock trading",
    type: "industry",
    internal_key: "industry_insider_trading",
    description: "The practice of members of Congress and their spouses trading individual stocks while having access to nonpublic information about legislation, regulation, and classified briefings.",
    sectors: ["insider_trading"],
  },

  // Watchdog organizations
  {
    name: "Unusual Whales",
    type: "organization",
    internal_key: "org_unusual_whales",
    description: "Financial data company that tracks and publishes congressional stock trading data. Publishes annual reports on congressional trading activity.",
    sectors: ["insider_trading"],
    metadata: { website: "https://unusualwhales.com/congress" },
  },
  {
    name: "Capitol Trades",
    type: "organization",
    internal_key: "org_capitol_trades",
    description: "Platform tracking stock trades disclosed by members of Congress under the STOCK Act.",
    sectors: ["insider_trading"],
    metadata: { website: "https://www.capitoltrades.com" },
  },

  // Key members known for significant trading activity
  // (These may already exist in the database from congress-members.js;
  // upsertEntity will merge sectors rather than duplicate)
  {
    name: "Nancy Pelosi",
    type: "person",
    internal_key: "person_nancy_pelosi",
    description: "Former Speaker of the House (D-CA-11). Husband Paul Pelosi's stock trades have drawn significant scrutiny, with reported returns consistently outperforming market benchmarks.",
    sectors: ["insider_trading"],
    metadata: { chamber: "house", state: "CA", district: "11", party: "D" },
  },
  {
    name: "Dan Crenshaw",
    type: "person",
    internal_key: "person_dan_crenshaw",
    description: "U.S. Representative (R-TX-2). Disclosed multiple trades in defense and energy stocks while serving on relevant committees.",
    sectors: ["insider_trading"],
    metadata: { chamber: "house", state: "TX", district: "2", party: "R" },
  },
  {
    name: "Tommy Tuberville",
    type: "person",
    internal_key: "person_tommy_tuberville",
    description: "U.S. Senator (R-AL). Reported over 130 late stock trade disclosures in violation of the STOCK Act. Trades included defense stocks while on Armed Services Committee.",
    sectors: ["insider_trading"],
    metadata: { chamber: "senate", state: "AL", party: "R" },
  },
  {
    name: "Mark Green",
    type: "person",
    internal_key: "person_mark_green_tn",
    description: "U.S. Representative (R-TN-7), Chair of Homeland Security Committee. Made pharmaceutical stock trades while involved in health policy.",
    sectors: ["insider_trading"],
    metadata: { chamber: "house", state: "TN", district: "7", party: "R" },
  },

  // SEC and executive branch entities
  {
    name: "Securities and Exchange Commission",
    type: "government_body",
    internal_key: "gov_sec",
    description: "Federal agency responsible for enforcing securities laws, including insider trading regulations. Maintains EDGAR database of corporate insider filings.",
    sectors: ["insider_trading", "finance_banking"],
  },
  {
    name: "Office of Government Ethics",
    type: "government_body",
    internal_key: "gov_oge",
    description: "Federal agency that oversees the executive branch ethics program, including financial disclosure requirements for senior officials.",
    sectors: ["insider_trading"],
  },

  // Corporate entities involved in notable insider cases
  {
    name: "NVIDIA Corporation",
    type: "organization",
    internal_key: "org_nvidia",
    description: "Semiconductor company (NASDAQ: NVDA). One of the most traded stocks by members of Congress, particularly around AI legislation and export controls.",
    sectors: ["insider_trading", "tech_ai"],
    metadata: { ticker: "NVDA" },
  },
  {
    name: "Lockheed Martin",
    type: "organization",
    internal_key: "org_lockheed_martin",
    description: "Defense contractor (NYSE: LMT). Frequently traded by members serving on Armed Services and Defense Appropriations committees.",
    sectors: ["insider_trading", "defense_policy"],
    metadata: { ticker: "LMT" },
  },
  {
    name: "Pfizer Inc",
    type: "organization",
    internal_key: "org_pfizer",
    description: "Pharmaceutical company (NYSE: PFE). Trades by members with advance knowledge of health policy or vaccine mandates drew scrutiny.",
    sectors: ["insider_trading", "pharmaceuticals"],
    metadata: { ticker: "PFE" },
  },
];

// Policy outcomes related to insider trading reform
const INSIDER_POLICY_OUTCOMES = [
  {
    title: "STOCK Act (S.2038, 112th Congress)",
    description: "Stop Trading on Congressional Knowledge Act. Prohibits members of Congress and executive branch employees from trading on nonpublic information obtained through their official positions. Signed into law April 4, 2012. Key enforcement provisions were later quietly weakened.",
    type: "legislation",
    date: "2012-04-04",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/112th-congress/senate-bill/2038",
    bill_slug: "S-2038-112",
  },
  {
    title: "TRUST in Congress Act (S.3504, 118th Congress)",
    description: "Bipartisan bill to ban members of Congress, their spouses, and dependent children from trading individual stocks. Introduced by Sens. Kirsten Gillibrand (D-NY) and Josh Hawley (R-MO).",
    type: "legislation",
    date: "2023-12-14",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/118th-congress/senate-bill/3504",
    bill_slug: "S-3504-118",
  },
  {
    title: "Ban Congressional Stock Trading Act (H.R.336, 118th Congress)",
    description: "House bill to prohibit members of Congress and their spouses from holding or trading individual stocks. Introduced by Rep. Abigail Spanberger (D-VA) and Rep. Chip Roy (R-TX).",
    type: "legislation",
    date: "2023-01-12",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/336",
    bill_slug: "HR-336-118",
  },
  {
    title: "ETHICS Act (S.564, 119th Congress)",
    description: "Ending Trading and Holdings In Congressional Stocks Act. Latest bipartisan push to ban congressional stock trading, introduced in the 119th Congress.",
    type: "legislation",
    date: "2025-02-13",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/119th-congress/senate-bill/564",
    bill_slug: "S-564-119",
  },
];

// Notable trade examples (seed a few high-profile cases)
const NOTABLE_TRADES = [
  {
    member_key: "person_nancy_pelosi",
    ticker: "NVDA",
    asset_name: "NVIDIA Corporation",
    transaction_type: "purchase",
    amount_range_low: 1000001,
    amount_range_high: 5000000,
    transaction_date: "2024-06-24",
    disclosure_date: "2024-07-01",
    chamber: "house",
    source_url: "https://efdsearch.senate.gov/search/",
    metadata: { note: "Paul Pelosi purchased NVIDIA call options ahead of AI subsidy legislation votes" },
  },
  {
    member_key: "person_tommy_tuberville",
    ticker: "LMT",
    asset_name: "Lockheed Martin Corporation",
    transaction_type: "purchase",
    amount_range_low: 15001,
    amount_range_high: 50000,
    transaction_date: "2023-03-15",
    disclosure_date: "2023-05-22",
    chamber: "senate",
    source_url: "https://efdsearch.senate.gov/search/",
    metadata: { note: "Late disclosure (67 days) while serving on Armed Services Committee. Tuberville had 130+ late disclosures." },
  },
  {
    member_key: "person_dan_crenshaw",
    ticker: "MSFT",
    asset_name: "Microsoft Corporation",
    transaction_type: "purchase",
    amount_range_low: 1001,
    amount_range_high: 15000,
    transaction_date: "2023-06-15",
    disclosure_date: "2023-07-20",
    chamber: "house",
    source_url: "https://disclosures-clerk.house.gov/PublicDisclosure/FinancialDisclosure",
    metadata: { note: "Tech stock purchase while on Energy and Commerce Committee" },
  },
];

// Relationships linking traders to the sector and traded companies
const TRADING_RELATIONSHIPS = [
  { source: "person_nancy_pelosi", target: "org_nvidia", type: "invested_in", description: "Paul Pelosi made multiple NVIDIA purchases including options trades. Reported returns have consistently drawn scrutiny." },
  { source: "person_tommy_tuberville", target: "org_lockheed_martin", type: "invested_in", description: "Purchased defense stocks while serving on Senate Armed Services Committee. Had 130+ late STOCK Act disclosures." },
  { source: "person_dan_crenshaw", target: "org_nvidia", type: "invested_in", description: "Made technology stock trades while serving on committees with oversight of tech and defense sectors." },
  { source: "gov_sec", target: "industry_insider_trading", type: "opposed", description: "SEC enforces insider trading laws for corporate insiders but has limited jurisdiction over congressional trading." },
  { source: "gov_oge", target: "industry_insider_trading", type: "opposed", description: "OGE oversees executive branch financial disclosures but has no enforcement authority over Congress." },
];

// =========================================================================
// Main
// =========================================================================

async function main() {
  console.log("=== Insider Trading / Stock Trading Sector Ingestion ===\n");

  // 1. Seed entities
  console.log("--- Seeding entities ---");
  const entityIds = {};
  for (const e of INSIDER_ENTITIES) {
    const id = await upsertEntity({
      name: e.name,
      type: e.type,
      description: e.description,
      internal_key: e.internal_key,
      metadata: e.metadata || {},
      sectors: e.sectors || [],
    });
    entityIds[e.internal_key] = id;
    console.log(`  ${e.name}: ${id}`);
  }

  // 2. Seed policy outcomes
  console.log("\n--- Seeding policy outcomes ---");
  const outcomeIds = {};
  for (const o of INSIDER_POLICY_OUTCOMES) {
    const id = await upsertOutcome({
      title: o.title,
      description: o.description,
      type: o.type,
      date: o.date,
      status: o.status,
      official_url: o.official_url,
      bill_slug: o.bill_slug,
    });
    outcomeIds[o.bill_slug] = id;
    console.log(`  ${o.title}: ${id}`);
  }

  // Priority bill links
  const industryId = entityIds["industry_insider_trading"];
  for (const slug of ["S-3504-118", "HR-336-118", "S-564-119"]) {
    const outcomeId = outcomeIds[slug];
    if (industryId && outcomeId) {
      await upsertRelationship({
        source_entity_id: industryId,
        target_outcome_id: outcomeId,
        relationship_type: "priority_bill_for",
        description: "Congressional stock trading ban legislation",
      });
      console.log(`  industry -> ${slug} (priority_bill_for)`);
    }
  }

  // 3. Seed relationships
  console.log("\n--- Seeding relationships ---");
  for (const rel of TRADING_RELATIONSHIPS) {
    const sourceId = entityIds[rel.source] || await findEntityIdByKey(rel.source);
    const targetId = entityIds[rel.target] || await findEntityIdByKey(rel.target);
    if (!sourceId || !targetId) {
      console.warn(`  Skipped: ${rel.source} -> ${rel.target} (entity not found)`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: sourceId,
      target_entity_id: targetId,
      relationship_type: rel.type,
      description: rel.description,
    });
    console.log(`  ${rel.source} -> ${rel.target} (${rel.type})`);
  }

  // 4. Seed notable trades into financial_transactions table
  console.log("\n--- Seeding notable trades ---");
  for (const trade of NOTABLE_TRADES) {
    const memberId = entityIds[trade.member_key] || await findEntityIdByKey(trade.member_key);
    if (!memberId) {
      console.warn(`  Skipped trade: member ${trade.member_key} not found`);
      continue;
    }
    const txId = await upsertTransaction({
      member_entity_id: memberId,
      ticker: trade.ticker,
      asset_name: trade.asset_name,
      transaction_type: trade.transaction_type,
      amount_range_low: trade.amount_range_low,
      amount_range_high: trade.amount_range_high,
      transaction_date: trade.transaction_date,
      disclosure_date: trade.disclosure_date,
      chamber: trade.chamber,
      source_url: trade.source_url,
      metadata: trade.metadata,
    });
    console.log(`  ${trade.member_key} ${trade.transaction_type} ${trade.ticker}: ${txId}`);
  }

  console.log("\n=== Insider trading sector ingestion complete ===");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
