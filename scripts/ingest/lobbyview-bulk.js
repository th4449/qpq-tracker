// scripts/ingest/lobbyview-bulk.js
// Bulk ingestion of LobbyView CSV datasets into QPQ Tracker.
//
// LobbyView (lobbyview.org) is an MIT/NSF-funded project that provides
// the most comprehensive publicly available dataset of US federal lobbying
// activity, covering 1999 to present.
//
// This script:
//   1. Downloads all 6 CSV datasets from LobbyView
//   2. Parses and validates each file
//   3. Loads data into the lobbyview_* tables
//   4. Cross-references clients with existing QPQ entities
//
// Prerequisites:
//   - npm install papaparse
//   - .env.local with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
//   - Migration 077_lobbyview_tables.sql applied
//
// Run:
//   node scripts/ingest/lobbyview-bulk.js
//
// Optional — run a single dataset:
//   node scripts/ingest/lobbyview-bulk.js reports
//   node scripts/ingest/lobbyview-bulk.js bills
//   node scripts/ingest/lobbyview-bulk.js lobbyists
//   node scripts/ingest/lobbyview-bulk.js issues

const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { supabase, sleep } = require("./_lib");

// We'll use a simple CSV parser since papaparse may not be installed
// Falls back to line-by-line parsing if papaparse unavailable
let Papa;
try {
  Papa = require("papaparse");
} catch {
  Papa = null;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const DATA_DIR = path.resolve(__dirname, "..", "..", "data", "lobbyview");
const BATCH_SIZE = 500;
const MAX_RETRIES = 3;

// LobbyView dataset URLs — these are the bulk CSV download links.
// NOTE: LobbyView requires manual download from their data download page
// at https://www.lobbyview.org/data-download/datasets because they use
// authenticated/session-based download links. The script expects CSV files
// to be placed in data/lobbyview/ manually or via a browser automation step.
//
// Expected filenames:
const DATASETS = {
  reports:   "dataset____report_level.csv",
  clients:   "dataset____client_level.csv",
  bills:     "dataset____bill_level.csv",
  issues:    "dataset____issue_level.csv",
  network:   "dataset____network_data.csv",
  text:      "dataset____text_data.csv",
};

// ---------------------------------------------------------------------------
// CSV Parsing
// ---------------------------------------------------------------------------

function parseCSV(filePath) {
  const content = fs.readFileSync(filePath, "utf-8");

  if (Papa) {
    const result = Papa.parse(content, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
    });
    if (result.errors.length > 0) {
      console.warn(`  CSV parse warnings for ${path.basename(filePath)}:`);
      result.errors.slice(0, 5).forEach(e =>
        console.warn(`    Row ${e.row}: ${e.message}`)
      );
    }
    return result.data;
  }

  // Fallback: simple line-by-line CSV parser
  const lines = content.split("\n").filter(l => l.trim());
  if (lines.length === 0) return [];
  const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(",").map(v => v.trim().replace(/^"|"$/g, ""));
    const row = {};
    headers.forEach((h, idx) => { row[h] = values[idx] || null; });
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Data Loading Functions
// ---------------------------------------------------------------------------

async function loadReports(rows) {
  console.log(`  Loading ${rows.length} reports...`);
  let loaded = 0, skipped = 0, errors = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map(r => ({
      report_uuid:     r.report_uuid || r.report_id || r.uuid,
      registrant_name: r.registrant_name || r.registrant || "",
      registrant_id:   r.registrant_id || null,
      client_name:     r.client_name || r.client || "",
      client_id:       r.client_id || null,
      income:          parseFloat(r.income) || null,
      expenses:        parseFloat(r.expenses) || null,
      filing_year:     parseInt(r.filing_year || r.year) || 0,
      filing_period:   r.filing_period || r.period || null,
      is_amendment:    r.is_amendment === "true" || r.is_amendment === true || r.is_amendment === "1",
      filing_type:     r.filing_type || null,
    })).filter(r => r.report_uuid && r.filing_year > 0);

    if (batch.length === 0) continue;

    const { error } = await supabase
      .from("lobbyview_reports")
      .upsert(batch, { onConflict: "report_uuid", ignoreDuplicates: true });

    if (error) {
      console.error(`    Batch error at row ${i}: ${error.message}`);
      errors += batch.length;
    } else {
      loaded += batch.length;
    }

    if (i % 5000 === 0 && i > 0) {
      console.log(`    ... ${loaded} loaded, ${errors} errors`);
    }
    await sleep(100);
  }

  console.log(`  Reports: ${loaded} loaded, ${skipped} skipped, ${errors} errors`);
  return { loaded, skipped, errors };
}

async function loadBills(rows) {
  console.log(`  Loading ${rows.length} bill records...`);
  let loaded = 0, errors = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map(r => ({
      report_uuid:     r.report_uuid || r.report_id,
      bill_number:     r.bill_number || r.bill_id || "",
      congress_number: parseInt(r.congress_number || r.congress) || 0,
      client_name:     r.client_name || null,
      registrant_name: r.registrant_name || null,
    })).filter(r => r.report_uuid && r.bill_number && r.congress_number > 0);

    if (batch.length === 0) continue;

    const { error } = await supabase
      .from("lobbyview_bills")
      .insert(batch);

    if (error) {
      if (error.message.includes("duplicate") || error.code === "23505") {
        // Expected on re-runs — skip duplicates
      } else {
        console.error(`    Batch error at row ${i}: ${error.message}`);
        errors += batch.length;
      }
    } else {
      loaded += batch.length;
    }

    if (i % 5000 === 0 && i > 0) {
      console.log(`    ... ${loaded} loaded`);
    }
    await sleep(100);
  }

  console.log(`  Bills: ${loaded} loaded, ${errors} errors`);
  return { loaded, errors };
}

async function loadLobbyists(rows) {
  console.log(`  Loading ${rows.length} lobbyist records...`);
  let loaded = 0, errors = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map(r => ({
      lobbyist_id:       r.lobbyist_id || null,
      lobbyist_name:     r.lobbyist_name || r.lobbyist || "",
      report_uuid:       r.report_uuid || r.report_id || null,
      registrant_id:     r.registrant_id || null,
      registrant_name:   r.registrant_name || null,
      government_entity: r.government_entity || r.gov_entity || null,
      covered_position:  r.covered_position || r.position || null,
      is_former_official: r.is_former_official === "true" || r.is_former_official === true || r.is_former_official === "1" || r.former_gov_employee === "1",
    })).filter(r => r.lobbyist_name);

    if (batch.length === 0) continue;

    const { error } = await supabase
      .from("lobbyview_lobbyists")
      .insert(batch);

    if (error) {
      if (error.code === "23505") {
        // skip duplicates
      } else {
        console.error(`    Batch error at row ${i}: ${error.message}`);
        errors += batch.length;
      }
    } else {
      loaded += batch.length;
    }

    if (i % 5000 === 0 && i > 0) {
      console.log(`    ... ${loaded} loaded`);
    }
    await sleep(100);
  }

  console.log(`  Lobbyists: ${loaded} loaded, ${errors} errors`);
  return { loaded, errors };
}

async function loadIssues(rows) {
  console.log(`  Loading ${rows.length} issue records...`);
  let loaded = 0, errors = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map(r => ({
      report_uuid:        r.report_uuid || r.report_id,
      general_issue_code: r.general_issue_code || r.issue_code || "",
      specific_issue:     r.specific_issue || r.issue_text || null,
    })).filter(r => r.report_uuid && r.general_issue_code);

    if (batch.length === 0) continue;

    const { error } = await supabase
      .from("lobbyview_issues")
      .insert(batch);

    if (error) {
      if (error.code === "23505") {
        // skip duplicates
      } else {
        console.error(`    Batch error at row ${i}: ${error.message}`);
        errors += batch.length;
      }
    } else {
      loaded += batch.length;
    }

    if (i % 5000 === 0 && i > 0) {
      console.log(`    ... ${loaded} loaded`);
    }
    await sleep(100);
  }

  console.log(`  Issues: ${loaded} loaded, ${errors} errors`);
  return { loaded, errors };
}

// ---------------------------------------------------------------------------
// Entity Cross-Reference
// ---------------------------------------------------------------------------

async function crossReferenceEntities() {
  console.log("\nCross-referencing LobbyView clients with QPQ entities...");

  // Get unique client names from lobbyview_reports
  const { data: clients, error: clientErr } = await supabase
    .from("lobbyview_reports")
    .select("client_name, client_id")
    .order("client_name")
    .limit(10000);

  if (clientErr) {
    console.error("  Error fetching clients:", clientErr.message);
    return;
  }

  // Deduplicate by client_id
  const uniqueClients = new Map();
  for (const c of clients || []) {
    if (c.client_id && !uniqueClients.has(c.client_id)) {
      uniqueClients.set(c.client_id, c.client_name);
    }
  }

  console.log(`  Found ${uniqueClients.size} unique LobbyView clients`);

  let matched = 0;
  for (const [clientId, clientName] of uniqueClients) {
    // Use pg_trgm fuzzy matching to find QPQ entities
    const { data: matches } = await supabase
      .rpc("match_entity_name", { search_name: clientName, threshold: 0.7 });

    // If rpc doesn't exist, fall back to exact match
    if (!matches) {
      const { data: exact } = await supabase
        .from("entities")
        .select("id, name, external_ids")
        .ilike("name", clientName)
        .limit(1);

      if (exact && exact.length > 0) {
        const entity = exact[0];
        const extIds = entity.external_ids || {};
        extIds.lobbyview_client_id = clientId;

        await supabase
          .from("entities")
          .update({ external_ids: extIds })
          .eq("id", entity.id);

        matched++;
      }
    } else if (matches.length > 0) {
      const entity = matches[0];
      const extIds = entity.external_ids || {};
      extIds.lobbyview_client_id = clientId;

      await supabase
        .from("entities")
        .update({ external_ids: extIds })
        .eq("id", entity.id);

      matched++;
    }

    // Rate limit
    if (matched % 50 === 0 && matched > 0) {
      console.log(`  ... ${matched} entities matched`);
      await sleep(200);
    }
  }

  console.log(`  Cross-referencing complete: ${matched} entities matched to LobbyView clients`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== LobbyView Bulk Ingestion ===");
  console.log(`Data directory: ${DATA_DIR}`);
  console.log();

  // Ensure data directory exists
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    console.log(`Created ${DATA_DIR}`);
    console.log();
    console.log("NEXT STEPS:");
    console.log("  1. Go to https://www.lobbyview.org/data-download/datasets");
    console.log("  2. Download all 6 CSV datasets");
    console.log("  3. Place them in data/lobbyview/ with these filenames:");
    Object.entries(DATASETS).forEach(([key, filename]) => {
      console.log(`     - ${filename}`);
    });
    console.log("  4. Re-run this script");
    console.log();
    console.log("Alternatively, run a single dataset:");
    console.log("  node scripts/ingest/lobbyview-bulk.js reports");
    return;
  }

  const target = process.argv[2]; // optional: "reports", "bills", "lobbyists", "issues"
  const summary = {};

  // Process reports (required first — other tables reference report_uuid)
  if (!target || target === "reports") {
    const reportFile = path.join(DATA_DIR, DATASETS.reports);
    if (fs.existsSync(reportFile)) {
      console.log(`\nParsing ${DATASETS.reports}...`);
      const rows = parseCSV(reportFile);
      console.log(`  Parsed ${rows.length} rows`);
      summary.reports = await loadReports(rows);
    } else {
      console.log(`  Skipping reports — file not found: ${DATASETS.reports}`);
    }
  }

  // Process bills
  if (!target || target === "bills") {
    const billFile = path.join(DATA_DIR, DATASETS.bills);
    if (fs.existsSync(billFile)) {
      console.log(`\nParsing ${DATASETS.bills}...`);
      const rows = parseCSV(billFile);
      console.log(`  Parsed ${rows.length} rows`);
      summary.bills = await loadBills(rows);
    } else {
      console.log(`  Skipping bills — file not found: ${DATASETS.bills}`);
    }
  }

  // Process lobbyists (from network_data)
  if (!target || target === "lobbyists") {
    const networkFile = path.join(DATA_DIR, DATASETS.network);
    if (fs.existsSync(networkFile)) {
      console.log(`\nParsing ${DATASETS.network}...`);
      const rows = parseCSV(networkFile);
      console.log(`  Parsed ${rows.length} rows`);
      summary.lobbyists = await loadLobbyists(rows);
    } else {
      console.log(`  Skipping lobbyists — file not found: ${DATASETS.network}`);
    }
  }

  // Process issues
  if (!target || target === "issues") {
    const issueFile = path.join(DATA_DIR, DATASETS.issues);
    if (fs.existsSync(issueFile)) {
      console.log(`\nParsing ${DATASETS.issues}...`);
      const rows = parseCSV(issueFile);
      console.log(`  Parsed ${rows.length} rows`);
      summary.issues = await loadIssues(rows);
    } else {
      console.log(`  Skipping issues — file not found: ${DATASETS.issues}`);
    }
  }

  // Cross-reference entities
  if (!target) {
    await crossReferenceEntities();
  }

  // Summary
  console.log("\n=== Summary ===");
  Object.entries(summary).forEach(([key, stats]) => {
    console.log(`  ${key}: ${stats.loaded} loaded, ${stats.errors || 0} errors`);
  });
  console.log("\nDone.");
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
