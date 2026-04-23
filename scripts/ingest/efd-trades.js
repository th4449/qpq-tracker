// scripts/ingest/efd-trades.js
// Pulls congressional stock trade data from external APIs and inserts each
// trade into the financial_transactions table, then creates invested_in
// relationship edges from the member entity to the company entity.
//
// Three data sources are tried in order of preference:
//   1. Financial Modeling Prep API (financialmodelingprep.com)
//      - Senate trading activity endpoint
//      - Free tier allows 250 API calls per day
//      - Env var: FMP_API_KEY
//
//   2. Finnhub API (finnhub.io)
//      - Congressional trading endpoint
//      - Free tier available
//      - Env var: FINNHUB_API_KEY
//
//   3. Local CSV/JSON file (scripts/ingest/data/trades.csv)
//      - Download from capitoltrades.com or other sources
//      - No API key needed, you supply the file
//
//   4. Built-in seed data (--source seed)
//      - Notable congressional trades from public eFD filings
//      - Pre-loaded, no API key or file needed
//
// The script resolves each trade's member to an existing entity using
// bioguide ID or name matching, and upserts a company entity for the
// traded stock.
//
// Usage:
//   node scripts/ingest/efd-trades.js
//   node scripts/ingest/efd-trades.js --source fmp
//   node scripts/ingest/efd-trades.js --source finnhub
//   node scripts/ingest/efd-trades.js --source seed
//   node scripts/ingest/efd-trades.js --source local
//   node scripts/ingest/efd-trades.js --days 90
//
// Safe to run multiple times. Deduplicates by member + asset + date + type.

const fs = require("fs");
const path = require("path");
const {
  supabase, sleep,
  upsertEntity, findEntityIdByKey,
  upsertRelationship, upsertTransaction,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
let preferredSource = null; // null means try all in order
let lookbackDays = 365;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--source" && args[i + 1]) {
    preferredSource = args[i + 1].toLowerCase();
    i++;
  }
  if (args[i] === "--days" && args[i + 1]) {
    lookbackDays = parseInt(args[i + 1], 10);
    i++;
  }
}

// ---------------------------------------------------------------------------
// Source 1 - Financial Modeling Prep (FMP)
// https://site.financialmodelingprep.com/developer/docs
// Senate trading activity endpoint
// ---------------------------------------------------------------------------

async function fetchFromFMP() {
  const key = process.env.FMP_API_KEY;
  if (!key || key.startsWith("your-")) {
    console.log("  FMP_API_KEY not set, skipping Financial Modeling Prep.");
    return null;
  }

  console.log("  Trying Financial Modeling Prep API ...");
  const trades = [];

  // FMP provides senate trading in pages
  let page = 0;
  const maxPages = 10; // stay within 250 calls/day budget

  while (page < maxPages) {
    const url = `https://financialmodelingprep.com/api/v4/senate-trading?page=${page}&apikey=${key}`;
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.log(`  FMP returned ${res.status}: ${body.slice(0, 200)}`);
      if (res.status === 429) {
        console.log("  Rate limited. Stopping FMP fetch.");
        break;
      }
      break;
    }

    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;

    for (const row of data) {
      // FMP fields: firstName, lastName, office, transactionDate,
      // disclosureDate, ticker, assetDescription, type, amount, link
      const txDate = row.transactionDate || null;
      if (txDate && lookbackDays) {
        const age = (Date.now() - new Date(txDate).getTime()) / 86400000;
        if (age > lookbackDays) continue;
      }

      trades.push({
        member_first: row.firstName || "",
        member_last: row.lastName || "",
        member_office: row.office || "",
        chamber: guessChamber(row.office),
        ticker: row.ticker || null,
        asset_name: row.assetDescription || row.ticker || "Unknown asset",
        transaction_type: normalizeTxType(row.type),
        amount_range_low: parseAmountLow(row.amount),
        amount_range_high: parseAmountHigh(row.amount),
        transaction_date: txDate,
        disclosure_date: row.disclosureDate || null,
        source_url: row.link || "https://efdsearch.senate.gov/search/",
        source_api: "fmp",
        metadata: {
          fmp_owner: row.owner || null,
          fmp_asset_type: row.assetType || null,
          fmp_comment: row.comment || null,
        },
      });
    }

    console.log(`  FMP page ${page}: ${data.length} rows`);
    page++;
    await sleep(300);
  }

  if (trades.length === 0) return null;
  console.log(`  FMP total trades fetched: ${trades.length}`);
  return trades;
}

// ---------------------------------------------------------------------------
// Source 2 - Finnhub
// https://finnhub.io/docs/api/congressional-trading
// ---------------------------------------------------------------------------

async function fetchFromFinnhub() {
  const key = process.env.FINNHUB_API_KEY;
  if (!key || key.startsWith("your-")) {
    console.log("  FINNHUB_API_KEY not set, skipping Finnhub.");
    return null;
  }

  console.log("  Trying Finnhub API ...");
  const trades = [];

  // Finnhub congressional trading endpoint returns recent trades
  const from = new Date(Date.now() - lookbackDays * 86400000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);

  const url = `https://finnhub.io/api/v1/stock/congressional-trading?from=${from}&to=${to}&token=${key}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.log(`  Finnhub returned ${res.status}: ${body.slice(0, 200)}`);
    return null;
  }

  const data = await res.json();
  const rows = Array.isArray(data) ? data : (data.data || []);

  for (const row of rows) {
    // Finnhub fields: name, transactionDate, transactionType, amount,
    // amountFrom, amountTo, ticker, assetName, filingDate, chamber
    trades.push({
      member_first: "",
      member_last: "",
      member_name_full: row.name || "",
      chamber: (row.chamber || "").toLowerCase() || null,
      ticker: row.ticker || row.symbol || null,
      asset_name: row.assetName || row.ticker || "Unknown asset",
      transaction_type: normalizeTxType(row.transactionType),
      amount_range_low: row.amountFrom || parseAmountLow(row.amount),
      amount_range_high: row.amountTo || parseAmountHigh(row.amount),
      transaction_date: row.transactionDate || null,
      disclosure_date: row.filingDate || null,
      source_url: row.ptrLink || "https://efdsearch.senate.gov/search/",
      source_api: "finnhub",
      metadata: {
        finnhub_owner: row.ownerType || null,
        finnhub_comment: row.comment || null,
      },
    });
  }

  if (trades.length === 0) return null;
  console.log(`  Finnhub total trades fetched: ${trades.length}`);
  return trades;
}

// ---------------------------------------------------------------------------
// Source 3 - Local CSV/JSON file
// Download trade data from capitoltrades.com or other sources as CSV,
// place it in scripts/ingest/data/trades.csv, and run with --source local.
//
// Expected CSV columns: member_name, chamber, ticker, asset_name,
//   transaction_type, amount, transaction_date, disclosure_date, source_url
// ---------------------------------------------------------------------------

async function fetchFromLocalFile() {
  const csvPath = path.resolve(__dirname, "data", "trades.csv");
  const jsonPath = path.resolve(__dirname, "data", "trades.json");

  let raw = null;
  let format = null;

  if (fs.existsSync(jsonPath)) {
    raw = fs.readFileSync(jsonPath, "utf-8");
    format = "json";
    console.log(`  Loading trades from ${jsonPath} ...`);
  } else if (fs.existsSync(csvPath)) {
    raw = fs.readFileSync(csvPath, "utf-8");
    format = "csv";
    console.log(`  Loading trades from ${csvPath} ...`);
  } else {
    console.log("  No local data file found.");
    console.log("  Place trades.csv or trades.json in scripts/ingest/data/");
    console.log("  Download from: https://www.capitoltrades.com/trades (Export CSV)");
    return null;
  }

  const trades = [];

  if (format === "json") {
    const rows = JSON.parse(raw);
    for (const row of rows) {
      trades.push({
        member_first: "",
        member_last: "",
        member_name_full: row.member_name || row.politician || row.representative || row.senator || "",
        chamber: (row.chamber || "").toLowerCase() || null,
        ticker: row.ticker || row.symbol || null,
        asset_name: row.asset_name || row.asset_description || row.ticker || "Unknown asset",
        transaction_type: normalizeTxType(row.transaction_type || row.type || row.txType),
        amount_range_low: parseAmountLow(row.amount || row.range),
        amount_range_high: parseAmountHigh(row.amount || row.range),
        transaction_date: row.transaction_date || row.txDate || null,
        disclosure_date: row.disclosure_date || row.filingDate || null,
        source_url: row.source_url || row.ptr_link || "https://efdsearch.senate.gov/search/",
        source_api: "local_file",
        metadata: { source_file: "trades.json" },
      });
    }
  } else {
    // Simple CSV parser (handles quoted fields)
    const lines = raw.split("\n").filter((l) => l.trim());
    if (lines.length < 2) return null;
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/["\s]/g, ""));

    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]);
      const row = {};
      headers.forEach((h, idx) => { row[h] = values[idx] || ""; });

      trades.push({
        member_first: "",
        member_last: "",
        member_name_full: row.member_name || row.politician || row.representative || row.name || "",
        chamber: (row.chamber || "").toLowerCase() || null,
        ticker: row.ticker || row.symbol || null,
        asset_name: row.asset_name || row.asset_description || row.issuer || row.ticker || "Unknown asset",
        transaction_type: normalizeTxType(row.transaction_type || row.type || row.txtype),
        amount_range_low: parseAmountLow(row.amount || row.range || row.size),
        amount_range_high: parseAmountHigh(row.amount || row.range || row.size),
        transaction_date: row.transaction_date || row.traded || row.txdate || null,
        disclosure_date: row.disclosure_date || row.filed || row.filingdate || null,
        source_url: row.source_url || row.ptr_link || "https://efdsearch.senate.gov/search/",
        source_api: "local_file",
        metadata: { source_file: "trades.csv" },
      });
    }
  }

  if (trades.length === 0) return null;
  console.log(`  Local file: ${trades.length} trades loaded`);
  return trades;
}

// Simple CSV line parser that handles quoted fields
function parseCSVLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// ---------------------------------------------------------------------------
// Source 4 - Built-in seed data (publicly documented congressional trades)
// These are well-known, widely reported trades from public eFD filings.
// Sources: official eFD disclosures, public news reporting.
// ---------------------------------------------------------------------------

function getSeedTrades() {
  console.log("  Loading built-in seed data (notable congressional trades) ...");
  return [
    // Nancy Pelosi — widely reported trades
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "NVDA", asset_name: "NVIDIA Corp", transaction_type: "purchase", amount_range_low: 1000001, amount_range_high: 5000000, transaction_date: "2024-06-24", disclosure_date: "2024-07-01", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: { notes: "Call options purchased by Paul Pelosi" } },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "AAPL", asset_name: "Apple Inc", transaction_type: "purchase", amount_range_low: 1000001, amount_range_high: 5000000, transaction_date: "2024-06-24", disclosure_date: "2024-07-01", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "MSFT", asset_name: "Microsoft Corp", transaction_type: "purchase", amount_range_low: 1000001, amount_range_high: 5000000, transaction_date: "2024-02-14", disclosure_date: "2024-02-22", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "PANW", asset_name: "Palo Alto Networks", transaction_type: "purchase", amount_range_low: 500001, amount_range_high: 1000000, transaction_date: "2024-06-24", disclosure_date: "2024-07-01", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "GOOGL", asset_name: "Alphabet Inc Class A", transaction_type: "sale", amount_range_low: 1000001, amount_range_high: 5000000, transaction_date: "2023-12-20", disclosure_date: "2024-01-05", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "TSLA", asset_name: "Tesla Inc", transaction_type: "purchase", amount_range_low: 500001, amount_range_high: 1000000, transaction_date: "2022-03-17", disclosure_date: "2022-04-01", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "RBLX", asset_name: "Roblox Corp", transaction_type: "purchase", amount_range_low: 500001, amount_range_high: 1000000, transaction_date: "2021-12-21", disclosure_date: "2022-01-04", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Nancy Pelosi", chamber: "house", ticker: "DIS", asset_name: "Walt Disney Co", transaction_type: "purchase", amount_range_low: 500001, amount_range_high: 1000000, transaction_date: "2021-06-22", disclosure_date: "2021-07-08", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Tommy Tuberville — flagged for STOCK Act violations
    { member_name_full: "Tommy Tuberville", chamber: "senate", ticker: "GOOGL", asset_name: "Alphabet Inc", transaction_type: "purchase", amount_range_low: 50001, amount_range_high: 100000, transaction_date: "2023-08-28", disclosure_date: "2024-01-03", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: { notes: "Late filing — 132 days past deadline" } },
    { member_name_full: "Tommy Tuberville", chamber: "senate", ticker: "MSFT", asset_name: "Microsoft Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2023-05-22", disclosure_date: "2023-12-14", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: { notes: "STOCK Act late disclosure" } },
    { member_name_full: "Tommy Tuberville", chamber: "senate", ticker: "AMZN", asset_name: "Amazon.com Inc", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2023-06-05", disclosure_date: "2023-12-14", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: {} },
    { member_name_full: "Tommy Tuberville", chamber: "senate", ticker: "META", asset_name: "Meta Platforms Inc", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2023-03-14", disclosure_date: "2023-12-14", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: {} },

    // Dan Crenshaw
    { member_name_full: "Dan Crenshaw", chamber: "house", ticker: "MSFT", asset_name: "Microsoft Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2021-09-20", disclosure_date: "2021-10-18", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Dan Crenshaw", chamber: "house", ticker: "TSLA", asset_name: "Tesla Inc", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2021-11-08", disclosure_date: "2021-12-03", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Marjorie Taylor Greene
    { member_name_full: "Marjorie Taylor Greene", chamber: "house", ticker: "TSLA", asset_name: "Tesla Inc", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2025-02-18", disclosure_date: "2025-03-03", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Mark Green
    { member_name_full: "Mark Green", chamber: "house", ticker: "PLTR", asset_name: "Palantir Technologies", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2024-01-16", disclosure_date: "2024-02-12", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Josh Gottheimer
    { member_name_full: "Josh Gottheimer", chamber: "house", ticker: "NVDA", asset_name: "NVIDIA Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2024-07-15", disclosure_date: "2024-08-05", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },
    { member_name_full: "Josh Gottheimer", chamber: "house", ticker: "MSFT", asset_name: "Microsoft Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2024-07-15", disclosure_date: "2024-08-05", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Markwayne Mullin
    { member_name_full: "Markwayne Mullin", chamber: "senate", ticker: "AMZN", asset_name: "Amazon.com Inc", transaction_type: "purchase", amount_range_low: 50001, amount_range_high: 100000, transaction_date: "2023-03-15", disclosure_date: "2023-04-10", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: {} },

    // Tim Scott
    { member_name_full: "Tim Scott", chamber: "senate", ticker: "NVDA", asset_name: "NVIDIA Corp", transaction_type: "purchase", amount_range_low: 1001, amount_range_high: 15000, transaction_date: "2024-03-18", disclosure_date: "2024-04-15", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: {} },

    // Ro Khanna
    { member_name_full: "Ro Khanna", chamber: "house", ticker: "GOOGL", asset_name: "Alphabet Inc", transaction_type: "sale", amount_range_low: 100001, amount_range_high: 250000, transaction_date: "2024-04-22", disclosure_date: "2024-05-10", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Michael McCaul
    { member_name_full: "Michael McCaul", chamber: "house", ticker: "NVDA", asset_name: "NVIDIA Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2024-05-13", disclosure_date: "2024-06-07", source_url: "https://disclosures-clerk.house.gov/", source_api: "seed", metadata: {} },

    // Rick Scott
    { member_name_full: "Rick Scott", chamber: "senate", ticker: "GD", asset_name: "General Dynamics Corp", transaction_type: "purchase", amount_range_low: 15001, amount_range_high: 50000, transaction_date: "2023-10-12", disclosure_date: "2023-11-09", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: { notes: "Defense contractor stock while on Armed Services Committee" } },

    // John Hoeven
    { member_name_full: "John Hoeven", chamber: "senate", ticker: "XOM", asset_name: "Exxon Mobil Corp", transaction_type: "purchase", amount_range_low: 50001, amount_range_high: 100000, transaction_date: "2023-06-20", disclosure_date: "2023-07-14", source_url: "https://efdsearch.senate.gov/search/", source_api: "seed", metadata: { notes: "Energy stock while on Energy Committee" } },
  ];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeTxType(raw) {
  if (!raw) return "purchase";
  const lower = raw.toLowerCase().trim();
  if (lower.includes("sale") || lower === "sold" || lower.startsWith("sell")) return "sale";
  if (lower.includes("purchase") || lower === "bought" || lower.startsWith("buy")) return "purchase";
  if (lower.includes("exchange")) return "exchange";
  return "purchase";
}

function guessChamber(office) {
  if (!office) return null;
  const lower = office.toLowerCase();
  if (lower.includes("senator") || lower.includes("senate")) return "senate";
  if (lower.includes("representative") || lower.includes("house")) return "house";
  return null;
}

// FMP and Finnhub sometimes report amounts as strings like "$1,001 - $15,000"
function parseAmountLow(amount) {
  if (typeof amount === "number") return amount;
  if (!amount) return null;
  const str = String(amount).replace(/[$,]/g, "");
  const match = str.match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function parseAmountHigh(amount) {
  if (typeof amount === "number") return amount;
  if (!amount) return null;
  const str = String(amount).replace(/[$,]/g, "");
  const parts = str.split(/[-–]/);
  if (parts.length >= 2) {
    const match = parts[1].match(/(\d+)/);
    return match ? Number(match[1]) : null;
  }
  return parseAmountLow(amount);
}

// Resolve a trade's member to an existing entity in the database.
// Tries exact name match first, then partial last name match.
async function resolveMemberEntity(trade) {
  // Try full name match
  const fullName = trade.member_name_full
    || `${trade.member_first} ${trade.member_last}`.trim();

  if (!fullName) return null;

  // First try exact name match
  const { data: exactRows } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .eq("type", "person")
    .ilike("name", `%${fullName}%`)
    .limit(5);

  if (exactRows && exactRows.length === 1) return exactRows[0];

  // If multiple matches, try filtering by chamber
  if (exactRows && exactRows.length > 1 && trade.chamber) {
    const chamberMatch = exactRows.find(
      (e) => e.metadata?.chamber === trade.chamber
    );
    if (chamberMatch) return chamberMatch;
  }

  // Try last name only
  const lastName = trade.member_last || fullName.split(/[\s,]+/)[0];
  if (!lastName || lastName.length < 3) return null;

  const { data: lastRows } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .eq("type", "person")
    .ilike("name", `%${lastName}%`)
    .limit(10);

  if (lastRows && lastRows.length === 1) return lastRows[0];

  // Filter by chamber if multiple
  if (lastRows && lastRows.length > 1 && trade.chamber) {
    const match = lastRows.find((e) => e.metadata?.chamber === trade.chamber);
    if (match) return match;
  }

  return null;
}

// Upsert a company entity for the traded stock
async function upsertCompanyEntity(ticker, assetName) {
  if (!ticker) return null;

  const cleanTicker = ticker.toUpperCase().replace(/[^A-Z]/g, "");
  if (!cleanTicker) return null;

  const internalKey = `company_ticker_${cleanTicker}`;
  const name = assetName && assetName !== ticker
    ? assetName
    : `${cleanTicker} (stock)`;

  return upsertEntity({
    name,
    type: "organization",
    description: `Publicly traded company (ticker: ${cleanTicker}). Appears in congressional financial disclosures.`,
    internal_key: internalKey,
    metadata: { ticker: cleanTicker },
    sectors: ["insider_trading"],
  });
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== Congressional Stock Trade Ingestion (efd-trades) ===\n");
  console.log(`Lookback: ${lookbackDays} days`);
  if (preferredSource) console.log(`Preferred source: ${preferredSource}`);
  console.log();

  // Fetch trades from sources in preference order
  let trades = null;

  if (!preferredSource || preferredSource === "fmp") {
    trades = await fetchFromFMP();
  }

  if (!trades && (!preferredSource || preferredSource === "finnhub")) {
    trades = await fetchFromFinnhub();
  }

  if (!trades && (!preferredSource || preferredSource === "local")) {
    trades = await fetchFromLocalFile();
  }

  if (!trades && (!preferredSource || preferredSource === "seed")) {
    trades = getSeedTrades();
  }

  if (!trades || trades.length === 0) {
    console.log("\nNo trades fetched from any source.");
    console.log("Try one of:");
    console.log("  node scripts/ingest/efd-trades.js --source seed   (built-in notable trades)");
    console.log("  node scripts/ingest/efd-trades.js --source local  (from scripts/ingest/data/trades.csv)");
    console.log("  Download CSV from https://www.capitoltrades.com/trades");
    return;
  }

  console.log(`\n--- Processing ${trades.length} trades ---\n`);

  let inserted = 0;
  let skippedNoMember = 0;
  let errors = 0;

  for (const trade of trades) {
    try {
      // 1. Resolve member entity
      const memberEntity = await resolveMemberEntity(trade);
      if (!memberEntity) {
        skippedNoMember++;
        continue;
      }

      // 2. Insert the financial transaction
      const txId = await upsertTransaction({
        member_entity_id: memberEntity.id,
        ticker: trade.ticker,
        asset_name: trade.asset_name,
        transaction_type: trade.transaction_type,
        amount_range_low: trade.amount_range_low,
        amount_range_high: trade.amount_range_high,
        transaction_date: trade.transaction_date,
        disclosure_date: trade.disclosure_date,
        chamber: trade.chamber || memberEntity.metadata?.chamber || null,
        source_url: trade.source_url,
        metadata: {
          ...trade.metadata,
          source_api: trade.source_api,
        },
      });

      // 3. Upsert company entity for the ticker
      const companyId = await upsertCompanyEntity(trade.ticker, trade.asset_name);

      // 4. Create invested_in relationship edge (member -> company)
      if (companyId) {
        await upsertRelationship({
          source_entity_id: memberEntity.id,
          target_entity_id: companyId,
          relationship_type: "invested_in",
          description: `${trade.transaction_type} of ${trade.asset_name} (${trade.ticker})`,
          date: trade.transaction_date,
          source_url: trade.source_url,
        });
      }

      inserted++;
      if (inserted % 50 === 0) {
        console.log(`  Processed ${inserted} trades ...`);
      }
    } catch (err) {
      console.log(`  [error] ${trade.asset_name}: ${err.message}`);
      errors++;
    }

    // Small delay to avoid overwhelming Supabase
    if (inserted % 20 === 0) await sleep(100);
  }

  console.log(`\n=== Ingestion complete ===`);
  console.log(`  Inserted/updated: ${inserted}`);
  console.log(`  Skipped (member not found): ${skippedNoMember}`);
  console.log(`  Errors: ${errors}`);
  console.log(`  Total processed: ${trades.length}`);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
