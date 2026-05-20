#!/usr/bin/env node

// scripts/ingest/stock-holdings-linker.js
//
// Scans the financial_transactions table and links politician stock
// trades to company entities in the database. For each politician who
// has traded a stock, this script:
//
//   1. Groups transactions by (member_entity_id, ticker/asset_name)
//   2. Matches the ticker or asset name to an existing company entity
//      in the entities table (by ticker in external_ids, or fuzzy name match)
//   3. Creates or updates a stock_holdings row linking the politician
//      to the company
//   4. Creates an owns_stock_in relationship between the politician
//      and the company
//
// This makes stock ownership visible in entity profiles and the network
// graph, and enables the government contract hover visualization that
// connects politician stock holdings to USG contracts.
//
// Usage:
//   node scripts/ingest/stock-holdings-linker.js
//   node scripts/ingest/stock-holdings-linker.js --dry-run
//   node scripts/ingest/stock-holdings-linker.js --create-companies
//
// Options:
//   --dry-run          Preview matches without writing to DB
//   --create-companies Create entity rows for unmatched companies
//                      (only for tickers with 3+ transactions)

const {
  supabase, sleep, upsertEntity, upsertRelationship,
} = require("./_lib");

// Well-known ticker -> company name mapping for the most common stocks
// traded by members of Congress (based on Capitol Trades data).
const TICKER_MAP = {
  AAPL: "Apple Inc",
  MSFT: "Microsoft Corporation",
  GOOGL: "Alphabet Inc",
  GOOG: "Alphabet Inc",
  AMZN: "Amazon.com Inc",
  META: "Meta Platforms Inc",
  NVDA: "NVIDIA Corporation",
  TSLA: "Tesla Inc",
  JPM: "JPMorgan Chase & Co",
  V: "Visa Inc",
  JNJ: "Johnson & Johnson",
  WMT: "Walmart Inc",
  PG: "Procter & Gamble Co",
  UNH: "UnitedHealth Group Inc",
  HD: "Home Depot Inc",
  MA: "Mastercard Inc",
  DIS: "Walt Disney Co",
  PYPL: "PayPal Holdings Inc",
  BAC: "Bank of America Corp",
  INTC: "Intel Corporation",
  CSCO: "Cisco Systems Inc",
  VZ: "Verizon Communications Inc",
  ADBE: "Adobe Inc",
  CRM: "Salesforce Inc",
  NFLX: "Netflix Inc",
  PFE: "Pfizer Inc",
  MRK: "Merck & Co Inc",
  ABBV: "AbbVie Inc",
  TMO: "Thermo Fisher Scientific Inc",
  ABT: "Abbott Laboratories",
  COST: "Costco Wholesale Corp",
  PEP: "PepsiCo Inc",
  KO: "Coca-Cola Co",
  AVGO: "Broadcom Inc",
  LLY: "Eli Lilly & Co",
  MCD: "McDonald's Corp",
  DHR: "Danaher Corp",
  TXN: "Texas Instruments Inc",
  NEE: "NextEra Energy Inc",
  BMY: "Bristol-Myers Squibb Co",
  LIN: "Linde plc",
  AMGN: "Amgen Inc",
  HON: "Honeywell International Inc",
  UNP: "Union Pacific Corp",
  LOW: "Lowe's Companies Inc",
  MS: "Morgan Stanley",
  GS: "Goldman Sachs Group Inc",
  BLK: "BlackRock Inc",
  AXP: "American Express Co",
  CVX: "Chevron Corp",
  XOM: "Exxon Mobil Corp",
  RTX: "RTX Corporation",
  LMT: "Lockheed Martin Corp",
  BA: "Boeing Co",
  GD: "General Dynamics Corp",
  NOC: "Northrop Grumman Corp",
  GE: "General Electric Co",
  CAT: "Caterpillar Inc",
  DE: "Deere & Co",
  MMM: "3M Co",
  IBM: "IBM Corp",
  ORCL: "Oracle Corp",
  QCOM: "Qualcomm Inc",
  AMD: "Advanced Micro Devices Inc",
  NOW: "ServiceNow Inc",
  SNOW: "Snowflake Inc",
  PLTR: "Palantir Technologies Inc",
  PANW: "Palo Alto Networks Inc",
  CRWD: "CrowdStrike Holdings Inc",
  ZS: "Zscaler Inc",
  DDOG: "Datadog Inc",
  NET: "Cloudflare Inc",
  SQ: "Block Inc",
  COIN: "Coinbase Global Inc",
  ABNB: "Airbnb Inc",
  UBER: "Uber Technologies Inc",
  LYFT: "Lyft Inc",
  RIVN: "Rivian Automotive Inc",
  LCID: "Lucid Group Inc",
  F: "Ford Motor Co",
  GM: "General Motors Co",
  HAL: "Halliburton Co",
  SLB: "Schlumberger NV",
  OXY: "Occidental Petroleum Corp",
  COP: "ConocoPhillips",
  DVN: "Devon Energy Corp",
  MPC: "Marathon Petroleum Corp",
  PSX: "Phillips 66",
  VLO: "Valero Energy Corp",
  WFC: "Wells Fargo & Co",
  C: "Citigroup Inc",
  USB: "US Bancorp",
  SCHW: "Charles Schwab Corp",
  SPGI: "S&P Global Inc",
  ICE: "Intercontinental Exchange Inc",
  CME: "CME Group Inc",
  CB: "Chubb Ltd",
  AIG: "American International Group Inc",
  MET: "MetLife Inc",
  PRU: "Prudential Financial Inc",
  ALL: "Allstate Corp",
  TRV: "Travelers Companies Inc",
  MRNA: "Moderna Inc",
  REGN: "Regeneron Pharmaceuticals Inc",
  GILD: "Gilead Sciences Inc",
  VRTX: "Vertex Pharmaceuticals Inc",
  BIIB: "Biogen Inc",
  ISRG: "Intuitive Surgical Inc",
  MDT: "Medtronic plc",
  SYK: "Stryker Corp",
  BSX: "Boston Scientific Corp",
  EW: "Edwards Lifesciences Corp",
  ZBH: "Zimmer Biomet Holdings Inc",
  CI: "Cigna Group",
  ELV: "Elevance Health Inc",
  HCA: "HCA Healthcare Inc",
  HUM: "Humana Inc",
  CNC: "Centene Corp",
  CVS: "CVS Health Corp",
  WBA: "Walgreens Boots Alliance Inc",
  T: "AT&T Inc",
  TMUS: "T-Mobile US Inc",
  CHTR: "Charter Communications Inc",
  CMCSA: "Comcast Corp",
  PARA: "Paramount Global",
};

// Sectors to assign based on ticker industry
const TICKER_SECTORS = {
  defense: ["RTX", "LMT", "BA", "GD", "NOC", "LHX", "HII", "PLTR", "LDOS", "BAH"],
  energy: ["XOM", "CVX", "COP", "OXY", "HAL", "SLB", "DVN", "MPC", "PSX", "VLO"],
  pharma: ["PFE", "MRK", "ABBV", "LLY", "JNJ", "BMY", "AMGN", "GILD", "REGN", "VRTX", "BIIB", "MRNA"],
  tech_ai: ["AAPL", "MSFT", "GOOGL", "GOOG", "AMZN", "META", "NVDA", "INTC", "AMD", "ORCL", "IBM", "CRM", "NOW", "PLTR", "PANW", "CRWD", "NET"],
  finance: ["JPM", "BAC", "WFC", "C", "GS", "MS", "BLK", "SCHW", "AXP", "USB", "SPGI", "ICE", "CME"],
  insurance: ["CB", "AIG", "MET", "PRU", "ALL", "TRV", "CI", "ELV", "HUM", "CNC", "UNH"],
};

function getSectorsForTicker(ticker) {
  const sectors = [];
  for (const [sector, tickers] of Object.entries(TICKER_SECTORS)) {
    if (tickers.includes(ticker)) sectors.push(sector);
  }
  return sectors;
}

// Try to match a ticker/asset_name to an existing entity in the database
async function findCompanyEntity(ticker, assetName) {
  // Strategy 1: Look up by ticker in external_ids
  if (ticker) {
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .or(`external_ids->>ticker.eq.${ticker},external_ids->>stock_ticker.eq.${ticker}`)
      .eq("type", "organization")
      .limit(1);
    if (data && data.length > 0) return data[0];
  }

  // Strategy 2: Use the TICKER_MAP for a known company name, then search
  const knownName = ticker ? TICKER_MAP[ticker.toUpperCase()] : null;
  const searchName = knownName || assetName;

  if (searchName) {
    // Extract the most distinctive words for matching
    const cleanName = searchName
      .replace(/\b(Inc|Corp|Corporation|Co|Ltd|plc|LLC|LP|NV|SA|AG|SE)\b\.?/gi, "")
      .trim();

    if (cleanName.length >= 3) {
      const { data } = await supabase
        .from("entities")
        .select("id, name")
        .eq("type", "organization")
        .ilike("name", `%${cleanName}%`)
        .limit(5);

      if (data && data.length > 0) {
        // Prefer exact match
        const exact = data.find(
          (e) => e.name.toLowerCase() === searchName.toLowerCase()
        );
        if (exact) return exact;
        // Take the first fuzzy match
        return data[0];
      }
    }
  }

  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const createCompanies = args.includes("--create-companies");

  console.log("=== Stock Holdings Linker ===");
  console.log(`  Dry run: ${dryRun}`);
  console.log(`  Create missing companies: ${createCompanies}`);
  console.log();

  // Fetch all financial transactions grouped by member + ticker
  const { data: transactions, error } = await supabase
    .from("financial_transactions")
    .select("id, member_entity_id, ticker, asset_name, transaction_type, amount_range_low, amount_range_high, transaction_date, disclosure_date, source_url")
    .order("member_entity_id")
    .order("ticker")
    .order("transaction_date", { ascending: false });

  if (error) {
    console.error("Failed to fetch transactions:", error.message);
    process.exit(1);
  }

  console.log(`Found ${transactions.length} financial transactions\n`);

  // Group by (member_entity_id, ticker OR asset_name)
  const groups = new Map();
  for (const tx of transactions) {
    const key = `${tx.member_entity_id}::${tx.ticker || tx.asset_name}`;
    if (!groups.has(key)) {
      groups.set(key, {
        member_entity_id: tx.member_entity_id,
        ticker: tx.ticker,
        asset_name: tx.asset_name,
        transactions: [],
      });
    }
    groups.get(key).transactions.push(tx);
  }

  console.log(`Grouped into ${groups.size} distinct holdings\n`);

  // Fetch member names for logging
  const memberIds = [...new Set(transactions.map((t) => t.member_entity_id))];
  const memberNames = new Map();
  for (let i = 0; i < memberIds.length; i += 50) {
    const chunk = memberIds.slice(i, i + 50);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", chunk);
    for (const e of data || []) memberNames.set(e.id, e.name);
  }

  let linked = 0;
  let created = 0;
  let unmatched = 0;

  for (const [, group] of groups) {
    const { member_entity_id, ticker, asset_name, transactions: txs } = group;
    const memberName = memberNames.get(member_entity_id) || "Unknown";

    // Try to find the company entity
    let company = await findCompanyEntity(ticker, asset_name);

    if (!company && createCompanies && ticker && txs.length >= 3) {
      // Create a new entity for this company
      const companyName = TICKER_MAP[ticker.toUpperCase()] || asset_name || ticker;
      const sectors = getSectorsForTicker(ticker.toUpperCase());

      if (!dryRun) {
        const entityId = await upsertEntity({
          name: companyName,
          type: "organization",
          description: `Publicly traded company (${ticker}). Created from Congressional stock disclosure data.`,
          internal_key: `stock_company_${ticker.toLowerCase()}`,
          external_ids: { ticker, stock_ticker: ticker },
          sectors,
        });
        company = { id: entityId, name: companyName };
        created++;
        console.log(`  Created company: ${companyName} (${ticker})`);
      } else {
        console.log(`  Would create: ${companyName} (${ticker}) — ${txs.length} transactions`);
      }
    }

    if (!company) {
      if (txs.length >= 3) {
        // Only log significant unmatched holdings
        console.log(`  No match: ${ticker || asset_name} (${memberName}, ${txs.length} txs)`);
      }
      unmatched++;
      continue;
    }

    // Compute holding summary
    const latestTx = txs[0]; // Already sorted desc by date
    const purchases = txs.filter((t) => t.transaction_type === "purchase");
    const sales = txs.filter((t) => t.transaction_type === "sale");
    const holdings = txs.filter((t) => t.transaction_type === "holding");

    // Estimate current position
    let netPosition = "long";
    if (sales.length > 0 && purchases.length === 0 && holdings.length === 0) {
      netPosition = "closed";
    }

    // Use the latest transaction's value range as the estimate
    const valueLow = latestTx.amount_range_low || null;
    const valueHigh = latestTx.amount_range_high || null;

    if (dryRun) {
      const valStr = valueLow && valueHigh
        ? `$${Number(valueLow).toLocaleString()} - $${Number(valueHigh).toLocaleString()}`
        : "unknown value";
      console.log(`  ${memberName} -> ${company.name} (${ticker || ""}) ${netPosition} ${valStr} (${txs.length} txs)`);
      linked++;
      continue;
    }

    // Upsert stock_holdings row
    const { error: holdingErr } = await supabase
      .from("stock_holdings")
      .upsert({
        member_entity_id,
        company_entity_id: company.id,
        ticker: ticker || null,
        asset_name: asset_name || company.name,
        holding_type: "stock",
        estimated_value_low: valueLow,
        estimated_value_high: valueHigh,
        last_transaction_date: latestTx.transaction_date || null,
        last_disclosure_date: latestTx.disclosure_date || null,
        transaction_count: txs.length,
        net_position: netPosition,
        source_url: latestTx.source_url || "https://efdsearch.senate.gov/search/",
        metadata: {
          purchases: purchases.length,
          sales: sales.length,
          holdings: holdings.length,
        },
      }, { onConflict: "member_entity_id,company_entity_id" });

    if (holdingErr) {
      console.error(`  Holding upsert error: ${holdingErr.message}`);
      continue;
    }

    // Create owns_stock_in relationship
    try {
      await upsertRelationship({
        source_entity_id: member_entity_id,
        target_entity_id: company.id,
        relationship_type: "owns_stock_in",
        description: `${memberName} holds ${ticker || asset_name} stock (${txs.length} disclosed transactions)`,
        source_url: latestTx.source_url || "https://efdsearch.senate.gov/search/",
        evidence_type: "government_record",
      });
    } catch {
      // Relationship may already exist
    }

    linked++;
  }

  console.log("\n=== Summary ===");
  console.log(`  Holdings linked: ${linked}`);
  console.log(`  Companies created: ${created}`);
  console.log(`  Unmatched: ${unmatched}`);
  console.log("  Done!");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
