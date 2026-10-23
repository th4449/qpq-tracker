// scripts/ingest/lobbyview-bulk.js
// Bulk ingestion of LobbyView CSV datasets into QPQ Tracker.
//
// LobbyView (lobbyview.org) is an MIT/NSF-funded project that provides
// the most comprehensive publicly available dataset of US federal lobbying
// activity, covering 1999 to present.
//
// Actual LobbyView CSV structure (as of 2025):
//   reports.csv          — report_uuid, lob_id, registrant_id, registrant_name,
//                          filing_year, filing_period_code, amount, ...
//   clients.csv          — lob_id, gvkey, bvdid, naics, client_name
//   bills.csv            — bill_id, bill_chamber, bill_type, bill_number,
//                          congress_number, ...
//   issues.csv           — report_uuid, general_issue_code, issue_ordinal_position,
//                          government_entity_ids
//   issue_text.csv       — report_uuid, general_issue_code, issue_ordinal_position,
//                          bill_id_agg, issue_text
//   government_entity_mapping.csv — government_entity_id, government_entity_name
//
// Prerequisites:
//   - .env.local with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
//   - Migration 077_lobbyview_tables.sql applied
//
// Run (needs extra memory for large CSVs):
//   node --max-old-space-size=4096 scripts/ingest/lobbyview-bulk.js
//
// Optional — run a single dataset:
//   node --max-old-space-size=4096 scripts/ingest/lobbyview-bulk.js reports
//   node --max-old-space-size=4096 scripts/ingest/lobbyview-bulk.js bills
//   node --max-old-space-size=4096 scripts/ingest/lobbyview-bulk.js issues

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { supabase, sleep } = require("./_lib");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const DATA_DIR = path.resolve(__dirname, "..", "..", "data", "lobbyview");
const BATCH_SIZE = 500; // rows per progress-reporting chunk (actual DB writes use 50-row sub-chunks)

const DATASETS = {
  reports:      "reports.csv",
  clients:      "clients.csv",
  bills:        "bills.csv",
  issues:       "issues.csv",
  issue_text:   "issue_text.csv",
  gov_entities: "government_entity_mapping.csv",
};

// ---------------------------------------------------------------------------
// CSV Helpers
// ---------------------------------------------------------------------------

function parseCSVLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Stream a CSV file, collecting rows into batches and calling
 * processBatch(rows) when each batch is full. processBatch is awaited
 * so we get proper backpressure.
 */
async function streamCSVBatched(filePath, batchSize, transformRow, processBatch) {
  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(filePath, { encoding: "utf-8" });
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    let headers = null;
    let batch = [];
    let totalRows = 0;
    let paused = false;

    rl.on("line", (line) => {
      if (!line.trim()) return;
      if (!headers) {
        headers = parseCSVLine(line);
        return;
      }

      const values = parseCSVLine(line);
      const row = {};
      headers.forEach((h, idx) => { row[h] = values[idx] || null; });

      const transformed = transformRow(row);
      if (transformed) {
        if (Array.isArray(transformed)) {
          batch.push(...transformed);
        } else {
          batch.push(transformed);
        }
      }
      totalRows++;

      if (batch.length >= batchSize && !paused) {
        paused = true;
        rl.pause();
        const toFlush = batch.splice(0, batch.length);
        processBatch(toFlush, totalRows).then(() => {
          paused = false;
          rl.resume();
        }).catch(reject);
      }
    });

    rl.on("close", () => {
      // Flush remaining
      if (batch.length > 0) {
        processBatch(batch, totalRows).then(() => resolve(totalRows)).catch(reject);
      } else {
        resolve(totalRows);
      }
    });

    rl.on("error", reject);
  });
}

/**
 * Load a small CSV entirely into memory.
 */
function loadSmallCSV(filePath) {
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n").filter(l => l.trim());
  if (lines.length === 0) return [];
  const headers = parseCSVLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => { row[h] = values[idx] || null; });
    rows.push(row);
  }
  return rows;
}

/**
 * Build a Map from streaming a CSV. Reads entire file into a Map.
 */
async function buildLookupFromCSV(filePath, keyFn, valueFn) {
  const map = new Map();
  await streamCSVBatched(filePath, 5000, (row) => {
    const key = keyFn(row);
    if (key) map.set(key, valueFn(row));
    return null; // don't accumulate rows
  }, async () => {}); // no-op batch processor
  return map;
}

// ---------------------------------------------------------------------------
// Batch upserter
// ---------------------------------------------------------------------------

async function upsertBatch(table, rows, options = {}) {
  if (rows.length === 0) return 0;

  // Strategy: batch upsert with ignoreDuplicates (ON CONFLICT DO NOTHING).
  // This is ~100x faster than single-row inserts because it sends one HTTP
  // request per chunk instead of one per row. The DO NOTHING clause is
  // cheap — no update resolution, just skip existing rows.
  //
  // Split into sub-chunks of CHUNK_SIZE to stay under Supabase's payload
  // and statement-timeout limits.
  const CHUNK_SIZE = 50;
  let inserted = 0;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const MAX_RETRIES = 3;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const result = await supabase
        .from(table)
        .upsert(chunk, { onConflict: options.onConflict || "id", ignoreDuplicates: true });

      if (!result.error) {
        // upsert with ignoreDuplicates returns no count, so estimate
        inserted += chunk.length;
        break;
      }

      const msg = result.error.message || "";
      const code = result.error.code || "";

      // FK violations — some rows reference missing parents. Fall back
      // to single-row inserts for this chunk so we can skip just those.
      if (code === "23503") {
        for (const row of chunk) {
          const single = await supabase
            .from(table)
            .upsert(row, { onConflict: options.onConflict || "id", ignoreDuplicates: true });
          if (!single.error) inserted++;
          // silently skip FK or dupe errors on individual rows
        }
        break;
      }

      const retryable = msg.includes("fetch failed")
        || msg.includes("statement timeout")
        || msg.includes("too many connections")
        || msg.includes("ECONNRESET")
        || msg.includes("upstream request timeout");

      if (retryable && attempt < MAX_RETRIES) {
        const backoff = Math.pow(2, attempt) * 1000 + Math.random() * 500;
        console.log(`  [retry ${attempt + 1}/${MAX_RETRIES}] ${table}: ${msg.slice(0, 60)}... waiting ${(backoff / 1000).toFixed(1)}s`);
        await sleep(backoff);
        continue;
      }

      // Non-retryable or exhausted retries — fall back to single-row
      for (const row of chunk) {
        const single = await supabase
          .from(table)
          .upsert(row, { onConflict: options.onConflict || "id", ignoreDuplicates: true });
        if (!single.error) inserted++;
      }
      break;
    }
  }
  return inserted;
}

// ---------------------------------------------------------------------------
// Step 1: Load Reports (joined with clients via lob_id)
// ---------------------------------------------------------------------------

async function loadReports() {
  const reportFile = path.join(DATA_DIR, DATASETS.reports);
  const clientFile = path.join(DATA_DIR, DATASETS.clients);

  if (!fs.existsSync(reportFile)) {
    console.log("  Skipping reports — file not found");
    return null;
  }

  // Load clients into memory (3.2MB — tiny)
  const clientMap = new Map();
  if (fs.existsSync(clientFile)) {
    console.log(`  Loading ${DATASETS.clients} into memory...`);
    const clientRows = loadSmallCSV(clientFile);
    for (const c of clientRows) {
      const lobId = String(c.lob_id || "").trim();
      if (lobId) clientMap.set(lobId, String(c.client_name || "").trim());
    }
    console.log(`  Client lookup: ${clientMap.size} entries`);
  }

  console.log(`  Streaming ${DATASETS.reports}...`);
  let loaded = 0, errors = 0;

  const totalRows = await streamCSVBatched(
    reportFile,
    BATCH_SIZE,
    // Transform each CSV row into a DB row
    (r) => {
      const reportUuid = String(r.report_uuid || "").trim();
      const filingYear = parseInt(r.filing_year) || 0;
      if (!reportUuid || filingYear <= 0) return null;

      const lobId = String(r.lob_id || "").trim();
      return {
        report_uuid:     reportUuid,
        registrant_name: String(r.registrant_name || "").trim(),
        registrant_id:   r.registrant_id ? String(r.registrant_id).trim() : null,
        client_name:     clientMap.get(lobId) || "",
        client_id:       lobId || null,
        income:          parseFloat(r.amount) || null,
        expenses:        null,
        filing_year:     filingYear,
        filing_period:   r.filing_period_code ? String(r.filing_period_code).trim() : null,
        is_amendment:    r.is_amendment === "true" || r.is_amendment === true,
        filing_type:     null,
      };
    },
    // Process each batch
    async (batch, processed) => {
      let n = 0;
      try {
        n = await upsertBatch("lobbyview_reports", batch, { onConflict: "report_uuid" });
        loaded += n;
      } catch (e) {
        console.error(`    ${e.message}`);
        errors += batch.length;
      }
      errors += (batch.length - n);
      if (processed % 5000 < BATCH_SIZE) {
        console.log(`    ... ${loaded} new, ${errors} skipped/existing (${processed} rows read)`);
      }
      await sleep(50);
    }
  );

  console.log(`  Reports complete: ${loaded} new, ${errors} skipped (${totalRows} rows read)`);
  return { loaded, errors, total: totalRows };
}

// ---------------------------------------------------------------------------
// Step 2: Load Issues (joined with issue_text for specific_issue)
// ---------------------------------------------------------------------------

async function loadIssues() {
  const issueFile = path.join(DATA_DIR, DATASETS.issues);
  if (!fs.existsSync(issueFile)) {
    console.log("  Skipping issues — file not found");
    return null;
  }

  // Build issue_text lookup (752MB — stream into a Map)
  const issueTextFile = path.join(DATA_DIR, DATASETS.issue_text);
  const textMap = new Map();
  if (fs.existsSync(issueTextFile)) {
    console.log(`  Building issue text lookup from ${DATASETS.issue_text} (752MB, may take a minute)...`);
    let textCount = 0;
    await streamCSVBatched(issueTextFile, 5000, (t) => {
      const key = `${t.report_uuid}|${t.general_issue_code}|${t.issue_ordinal_position}`;
      // Cap text length to avoid exceeding Supabase row size limits
      textMap.set(key, String(t.issue_text || "").substring(0, 5000));
      textCount++;
      if (textCount % 500000 === 0) console.log(`    ... ${textCount} text entries loaded`);
      return null;
    }, async () => {});
    console.log(`  Issue text lookup: ${textMap.size} entries`);
  }

  console.log(`  Streaming ${DATASETS.issues}...`);
  let loaded = 0, errors = 0;

  const totalRows = await streamCSVBatched(
    issueFile,
    BATCH_SIZE,
    (r) => {
      const reportUuid = String(r.report_uuid || "").trim();
      const issueCode = String(r.general_issue_code || "").trim();
      if (!reportUuid || !issueCode) return null;

      const ordinal = String(r.issue_ordinal_position || "").trim();
      const key = `${reportUuid}|${issueCode}|${ordinal}`;

      return {
        report_uuid:        reportUuid,
        general_issue_code: issueCode,
        specific_issue:     textMap.get(key) || null,
      };
    },
    async (batch, processed) => {
      const n = await upsertBatch("lobbyview_issues", batch);
      loaded += n;
      errors += (batch.length - n);
      if (processed % 5000 < BATCH_SIZE) {
        console.log(`    ... ${loaded} new, ${errors} skipped/existing (${processed} rows read)`);
      }
      await sleep(50);
    }
  );

  textMap.clear(); // free memory
  console.log(`  Issues complete: ${loaded} new, ${errors} skipped (${totalRows} rows read)`);
  return { loaded, errors, total: totalRows };
}

// ---------------------------------------------------------------------------
// Step 3: Load Bills (from issue_text.csv bill_id_agg)
// ---------------------------------------------------------------------------

async function loadBills() {
  const issueTextFile = path.join(DATA_DIR, DATASETS.issue_text);
  if (!fs.existsSync(issueTextFile)) {
    console.log("  Skipping bills — issue_text.csv not found");
    return null;
  }

  // Build bill_id -> congress_number lookup from bills.csv (404MB)
  const billsFile = path.join(DATA_DIR, DATASETS.bills);
  const billCongressMap = new Map();
  if (fs.existsSync(billsFile)) {
    console.log(`  Building bill congress lookup from ${DATASETS.bills} (404MB)...`);
    await streamCSVBatched(billsFile, 5000, (b) => {
      const billId = String(b.bill_id || "").trim();
      const congress = parseInt(b.congress_number) || 0;
      if (billId && congress > 0) billCongressMap.set(billId, congress);
      return null;
    }, async () => {});
    console.log(`  Bill congress lookup: ${billCongressMap.size} entries`);
  }

  console.log(`  Extracting bill-report links from ${DATASETS.issue_text}...`);
  let loaded = 0, errors = 0, linkCount = 0;

  const totalRows = await streamCSVBatched(
    issueTextFile,
    BATCH_SIZE,
    (row) => {
      const reportUuid = String(row.report_uuid || "").trim();
      if (!reportUuid) return null;

      let billAgg = String(row.bill_id_agg || "").trim();
      if (!billAgg || billAgg === "{}" || billAgg === "null") return null;

      billAgg = billAgg.replace(/^\{|\}$/g, "");
      const billIds = billAgg.split(",").map(s => s.trim()).filter(Boolean);
      const results = [];

      for (const billId of billIds) {
        const parts = billId.split("-");
        let congress = 0;
        if (parts.length >= 2) {
          congress = parseInt(parts[parts.length - 1]) || 0;
        }
        if (congress === 0) congress = billCongressMap.get(billId) || 0;

        const billNumber = parts.length >= 2
          ? parts.slice(0, -1).join("-")
          : billId;

        if (billNumber && congress > 0) {
          results.push({
            report_uuid:     reportUuid,
            bill_number:     billNumber,
            congress_number: congress,
            client_name:     null,
            registrant_name: null,
          });
          linkCount++;
        }
      }

      return results.length > 0 ? results : null;
    },
    async (batch, processed) => {
      const n = await upsertBatch("lobbyview_bills", batch);
      loaded += n;
      errors += (batch.length - n);
      if (processed % 10000 < BATCH_SIZE) {
        console.log(`    ... ${loaded} new, ${errors} skipped/existing (${linkCount} links found)`);
      }
      await sleep(50);
    }
  );

  billCongressMap.clear();
  console.log(`  Bills complete: ${loaded} new, ${errors} skipped (${linkCount} links from ${totalRows} rows)`);
  return { loaded, errors, total: linkCount };
}

// ---------------------------------------------------------------------------
// Entity Cross-Reference
// ---------------------------------------------------------------------------

async function crossReferenceEntities() {
  console.log("\nCross-referencing LobbyView clients with QPQ entities...");

  const { data: clients, error: clientErr } = await supabase
    .from("lobbyview_reports")
    .select("client_name, client_id")
    .not("client_name", "is", null)
    .not("client_name", "eq", "")
    .order("client_name")
    .limit(10000);

  if (clientErr) {
    console.error("  Error fetching clients:", clientErr.message);
    return;
  }

  const uniqueClients = new Map();
  for (const c of clients || []) {
    if (c.client_id && !uniqueClients.has(c.client_id)) {
      uniqueClients.set(c.client_id, c.client_name);
    }
  }

  console.log(`  ${uniqueClients.size} unique clients to match`);
  let matched = 0;

  for (const [clientId, clientName] of Array.from(uniqueClients)) {
    // Try fuzzy match RPC first
    const { data: matches } = await supabase
      .rpc("match_entity_name", { search_name: clientName, threshold: 0.7 });

    if (!matches) {
      // RPC doesn't exist — fall back to exact match
      const { data: exact } = await supabase
        .from("entities")
        .select("id, name, external_ids")
        .ilike("name", clientName)
        .limit(1);

      if (exact && exact.length > 0) {
        const entity = exact[0];
        const extIds = entity.external_ids || {};
        extIds.lobbyview_client_id = clientId;
        await supabase.from("entities").update({ external_ids: extIds }).eq("id", entity.id);
        matched++;
      }
    } else if (matches.length > 0) {
      const entity = matches[0];
      const extIds = entity.external_ids || {};
      extIds.lobbyview_client_id = clientId;
      await supabase.from("entities").update({ external_ids: extIds }).eq("id", entity.id);
      matched++;
    }

    if (matched % 50 === 0 && matched > 0) {
      console.log(`  ... ${matched} matched`);
      await sleep(200);
    }
  }

  console.log(`  Cross-reference done: ${matched} entities matched`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== LobbyView Bulk Ingestion ===");
  console.log(`Data directory: ${DATA_DIR}`);
  console.log(`Memory: ${Math.round(process.memoryUsage().heapTotal / 1024 / 1024)}MB heap`);
  console.log();

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    console.log(`Created ${DATA_DIR}`);
    console.log();
    console.log("Place these CSV files in data/lobbyview/ then re-run:");
    Object.entries(DATASETS).forEach(([, filename]) => {
      console.log(`  - ${filename}`);
    });
    console.log("\nRun: node --max-old-space-size=4096 scripts/ingest/lobbyview-bulk.js");
    return;
  }

  // List available files
  for (const [key, filename] of Object.entries(DATASETS)) {
    const fp = path.join(DATA_DIR, filename);
    if (fs.existsSync(fp)) {
      const stat = fs.statSync(fp);
      console.log(`  Found: ${filename} (${(stat.size / 1024 / 1024).toFixed(1)}MB)`);
    } else {
      console.log(`  Missing: ${filename}`);
    }
  }

  const target = process.argv[2];
  const summary = {};

  if (!target || target === "reports") {
    console.log("\n=== Step 1: Reports ===");
    const result = await loadReports();
    if (result) summary.reports = result;
  }

  if (!target || target === "issues") {
    console.log("\n=== Step 2: Issues ===");
    const result = await loadIssues();
    if (result) summary.issues = result;
  }

  if (!target || target === "bills") {
    console.log("\n=== Step 3: Bills ===");
    const result = await loadBills();
    if (result) summary.bills = result;
  }

  if (summary.bills) {
    // The lobbying page ranks bills from lobbyview_bill_activity, a summary
    // of this table (migrations 272, 273). Rebuilding it reads all 12M rows
    // and takes minutes, past PostgREST's time limit, so run it by hand.
    console.log("\n  Bills changed: rebuild the lobbying page's bill summary from the SQL");
    console.log("  editor (or a one-off pg_cron job): SELECT refresh_lobbyview_bill_activity();");
  }

  if (!target) {
    console.log("\n=== Note: Lobbyists ===");
    console.log("  LobbyView bulk CSVs do not include lobbyist-level data.");
    console.log("  The lobbyview_lobbyists table will remain empty.");
  }

  if (!target) {
    console.log("\n=== Step 4: Entity Cross-Reference ===");
    await crossReferenceEntities();
  }

  console.log("\n=== Final Summary ===");
  for (const [key, stats] of Object.entries(summary)) {
    console.log(`  ${key}: ${stats.loaded} loaded, ${stats.errors} errors`);
  }
  console.log(`  Memory: ${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB used`);
  console.log("\nDone.");
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
