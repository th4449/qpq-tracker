// scripts/ingest/fara-filings.js
// Downloads FARA (Foreign Agents Registration Act) bulk CSV data from the
// DOJ FARA Unit and creates entities and relationships in the QPQ Tracker.
//
// Data sources (tried in order):
//   1. https://efile.fara.gov/bulk/zip/FARA_All_ForeignPrincipals.csv.zip
//   2. Local file if --file flag is provided
//
// For each registration, it creates:
//   - A foreign principal entity (type: organization, sector: fara)
//   - A registrant/agent entity (type: organization, sector: fara)
//   - An employed_by relationship (agent employed by foreign principal)
//
// Usage:
//   node scripts/ingest/fara-filings.js
//   node scripts/ingest/fara-filings.js --country "CHINA"
//   node scripts/ingest/fara-filings.js --active-only
//   node scripts/ingest/fara-filings.js --file ./FARA_All_ForeignPrincipals.csv

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const {
  supabase, sleep,
  upsertEntity, upsertSource, upsertRelationship,
} = require("./_lib");

// URLs to try in order (GitHub raw has the same data, mirrored daily)
const DOWNLOAD_URLS = [
  { url: "https://raw.githubusercontent.com/simonw/fara-history/master/FARA_All_ForeignPrincipals.csv", zip: false },
  { url: "https://efile.fara.gov/bulk/zip/FARA_All_ForeignPrincipals.csv.zip", zip: true },
];

const args = process.argv.slice(2);
const countryIdx = args.indexOf("--country");
const COUNTRY_FILTER = countryIdx >= 0 ? args[countryIdx + 1] : null;
const ACTIVE_ONLY = args.includes("--active-only");
const fileIdx = args.indexOf("--file");
const LOCAL_FILE = fileIdx >= 0 ? args[fileIdx + 1] : null;

// Robust CSV parser using a proper state machine approach.
// Handles: quoted fields, embedded commas, embedded newlines, escaped quotes ("").
function parseCSV(text) {
  const rows = [];
  let headers = null;

  // Normalize line endings
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  let i = 0;
  while (i < normalized.length) {
    const row = [];
    // Parse one row (which may span multiple lines if fields contain newlines)
    while (i < normalized.length) {
      let field = "";
      if (normalized[i] === '"') {
        // Quoted field
        i++; // skip opening quote
        while (i < normalized.length) {
          if (normalized[i] === '"') {
            if (normalized[i + 1] === '"') {
              field += '"';
              i += 2; // skip escaped quote
            } else {
              i++; // skip closing quote
              break;
            }
          } else {
            field += normalized[i];
            i++;
          }
        }
        // Skip to comma or end of line
        if (normalized[i] === ',') {
          i++;
        } else if (normalized[i] === '\n') {
          i++;
          row.push(field.trim());
          break; // end of row
        } else {
          // end of file
          row.push(field.trim());
          break;
        }
        row.push(field.trim());
      } else {
        // Unquoted field — read until comma or newline
        while (i < normalized.length && normalized[i] !== ',' && normalized[i] !== '\n') {
          field += normalized[i];
          i++;
        }
        row.push(field.trim());
        if (normalized[i] === ',') {
          i++;
        } else {
          if (normalized[i] === '\n') i++;
          break; // end of row
        }
      }
    }

    // Skip empty rows
    if (row.length === 0 || (row.length === 1 && row[0] === "")) continue;

    if (!headers) {
      headers = row;
    } else {
      const obj = {};
      for (let j = 0; j < headers.length; j++) {
        obj[headers[j]] = row[j] || "";
      }
      rows.push(obj);
    }
  }

  return { headers, rows };
}

async function downloadZip(url, zipPath) {
  console.log(`  Trying: ${url}`);

  // Try Node fetch first
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)",
        "Accept": "*/*",
      },
      redirect: "follow",
    });
    if (!response.ok) {
      console.log(`    HTTP ${response.status} — skipping`);
      return false;
    }
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length < 500) {
      console.log(`    Response too small (${buf.length} bytes) — skipping`);
      return false;
    }
    // Verify it's actually a ZIP (starts with PK)
    if (buf[0] !== 0x50 || buf[1] !== 0x4B) {
      console.log(`    Response is not a ZIP file — skipping`);
      console.log(`    First 100 chars: ${buf.toString("utf-8").slice(0, 100)}`);
      return false;
    }
    fs.writeFileSync(zipPath, buf);
    console.log(`    Downloaded ${buf.length} bytes via fetch`);
    return true;
  } catch (e) {
    console.log(`    fetch failed: ${e.message}`);
  }

  // Fallback to curl
  try {
    execSync(
      `curl -sL -A "QPQ-Tracker/1.0" --connect-timeout 15 --max-time 120 -o "${zipPath}" "${url}"`,
      { timeout: 130000 }
    );
    if (fs.existsSync(zipPath) && fs.statSync(zipPath).size > 500) {
      const buf = fs.readFileSync(zipPath);
      if (buf[0] === 0x50 && buf[1] === 0x4B) {
        console.log(`    Downloaded ${buf.length} bytes via curl`);
        return true;
      }
      console.log(`    curl downloaded non-ZIP content — skipping`);
      return false;
    }
    console.log(`    curl produced empty/small file — skipping`);
    return false;
  } catch (e) {
    console.log(`    curl failed: ${e.message}`);
    return false;
  }
}

function unzipAndFindCSV(tmpDir, zipPath) {
  try {
    execSync(`unzip -o "${zipPath}" -d "${tmpDir}"`, { timeout: 30000 });
  } catch (e) {
    console.error(`  Unzip failed: ${e.message}`);
    return null;
  }

  const allFiles = fs.readdirSync(tmpDir);
  console.log(`  Unzipped files: ${allFiles.join(", ")}`);

  const csvFile = allFiles.find(f => f.endsWith(".csv") && f.toUpperCase().includes("FOREIGNPRINCIPAL"))
    || allFiles.find(f => f.endsWith(".csv"))
    || null;

  return csvFile ? path.join(tmpDir, csvFile) : null;
}

function cleanupTmp() {
  const tmpDir = path.join(__dirname, "..", "..", ".fara-tmp");
  try { if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch(e) {}
}

(async () => {
  console.log("FARA ingest starting ...");
  if (COUNTRY_FILTER) console.log(`  Filtering by country: ${COUNTRY_FILTER}`);
  if (ACTIVE_ONLY) console.log(`  Active registrations only`);

  let csvText = null;

  // Option 1: Local file provided via --file
  if (LOCAL_FILE) {
    const filePath = path.resolve(LOCAL_FILE);
    if (!fs.existsSync(filePath)) {
      console.error(`  File not found: ${filePath}`);
      process.exit(1);
    }
    console.log(`  Reading local file: ${filePath}`);
    csvText = fs.readFileSync(filePath, "latin1");
  }

  // Option 2: Download from URLs (tries GitHub mirror first, then DOJ)
  if (!csvText) {
    const tmpDir = path.join(__dirname, "..", "..", ".fara-tmp");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    for (const source of DOWNLOAD_URLS) {
      console.log(`  Trying: ${source.url}`);
      try {
        if (source.zip) {
          // ZIP download
          const zipPath = path.join(tmpDir, "fara.zip");
          const ok = await downloadZip(source.url, zipPath);
          if (!ok) continue;
          const csvPath = unzipAndFindCSV(tmpDir, zipPath);
          if (!csvPath) continue;
          csvText = fs.readFileSync(csvPath, "latin1");
        } else {
          // Raw CSV download (e.g. from GitHub)
          const response = await fetch(source.url, {
            headers: {
              "User-Agent": "QPQ-Tracker/1.0 (investigative-database)",
              "Accept": "text/csv, text/plain, */*",
            },
            redirect: "follow",
          });
          if (!response.ok) {
            console.log(`    HTTP ${response.status} — skipping`);
            continue;
          }
          const buf = Buffer.from(await response.arrayBuffer());
          if (buf.length < 500) {
            console.log(`    Response too small (${buf.length} bytes) — skipping`);
            continue;
          }
          console.log(`    Downloaded ${buf.length} bytes`);
          csvText = buf.toString("latin1");
        }
        if (csvText) {
          console.log(`    Success from ${source.url}`);
          break;
        }
      } catch (e) {
        console.log(`    Failed: ${e.message}`);
      }
    }

    if (!csvText) {
      cleanupTmp();
      console.error("\n  Could not download FARA data from any source.");
      console.error("  You can download the CSV manually and use --file:");
      console.error("    1. Open https://www.justice.gov/nsd-fara/fara-efile in your browser");
      console.error("    2. Navigate to Bulk Data and download FARA_All_ForeignPrincipals.csv.zip");
      console.error("    3. Unzip it");
      console.error("    4. Run: node scripts/ingest/fara-filings.js --file ./FARA_All_ForeignPrincipals.csv\n");
      process.exit(1);
    }
  }

  // Parse CSV
  console.log("  Parsing CSV ...");
  const { headers, rows } = parseCSV(csvText);
  console.log(`  ${rows.length} total records`);
  console.log(`  Columns: ${(headers || []).join(", ")}`);

  let records = rows;

  // Filter by active only (no termination date)
  if (ACTIVE_ONLY) {
    records = records.filter(r => {
      const termDate = r["Foreign_Principal_Termination_Date"] || r["FP_Termination_Date"] || "";
      return !termDate || termDate.trim() === "";
    });
    console.log(`  ${records.length} active (non-terminated) records`);
  }

  // Filter by country
  if (COUNTRY_FILTER) {
    records = records.filter(r => {
      const country = (r["Country/Location_Represented"] || r["Country/Location Represented"] || "").toUpperCase();
      return country.includes(COUNTRY_FILTER.toUpperCase());
    });
    console.log(`  ${records.length} records matching country "${COUNTRY_FILTER}"`);
  }

  console.log(`\n  Processing ${records.length} records ...\n`);

  let entitiesCreated = 0;
  let relationshipsCreated = 0;
  let skipped = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const principalName = rec["Foreign_Principal"] || rec["Foreign Principal"] || "";
    // Try multiple column name variations — the DOJ CSV format has changed
    // over time and different downloads use different column names
    const country = rec["Country/Location_Represented"]
      || rec["Country/Location Represented"]
      || rec["FP_Country/Location_Represented"]
      || rec["FP Country/Location Represented"]
      || rec["Country_Location_Represented"]
      || rec["Country"]
      || "";
    const registrantName = rec["Registrant_Name"] || rec["Registrant Name"] || "";
    const regNumber = rec["Registration_Number"] || rec["Registration Number"] || "";
    const regDate = rec["Foreign_Principal_Registration_Date"] || rec["FP_Registration_Date"] || "";

    // Skip records with obviously corrupted data
    if (!principalName || !registrantName || principalName.length > 200 || registrantName.length > 200) {
      skipped++;
      continue;
    }

    // Upsert foreign principal — wrapped in try/catch to handle
    // duplicate key errors (23505) when the entity already exists
    // under a slightly different internal_key but the same name+type.
    let principalId;
    try {
      principalId = await upsertEntity({
        name: principalName,
        type: "organization",
        description: `Foreign principal${country ? `, ${country}` : ""}`,
        internal_key: `fara_principal:${principalName.toUpperCase().replace(/\s+/g, "_")}`,
        metadata: {
          country,
          fara_registration_number: regNumber,
          is_foreign_principal: true,
        },
        sectors: ["fara"],
      });
    } catch (e) {
      if (e?.code === "23505" || /duplicate|unique/i.test(e?.message || "")) {
        const { data } = await supabase
          .from("entities")
          .select("id")
          .ilike("name", principalName)
          .eq("type", "organization")
          .limit(1)
          .single();
        principalId = data?.id;
        if (!principalId) { skipped++; continue; }
      } else { throw e; }
    }

    // Upsert registrant/agent
    let agentId;
    try {
      agentId = await upsertEntity({
        name: registrantName,
        type: "organization",
        description: "FARA-registered agent",
        internal_key: `fara_registrant:${registrantName.toUpperCase().replace(/\s+/g, "_")}`,
        metadata: {
          fara_registration_number: regNumber,
          is_fara_registrant: true,
        },
        sectors: ["fara"],
      });
    } catch (e) {
      if (e?.code === "23505" || /duplicate|unique/i.test(e?.message || "")) {
        const { data } = await supabase
          .from("entities")
          .select("id")
          .ilike("name", registrantName)
          .eq("type", "organization")
          .limit(1)
          .single();
        agentId = data?.id;
        if (!agentId) { skipped++; continue; }
      } else { throw e; }
    }

    entitiesCreated += 2;

    // Create employed_by relationship (agent works for principal)
    const sourceUrl = regNumber
      ? `https://efile.fara.gov/docs/${regNumber}`
      : "https://efile.fara.gov/";

    await upsertRelationship({
      source_entity_id: agentId,
      target_entity_id: principalId,
      relationship_type: "employed_by",
      description: `FARA registration ${regNumber || "unknown"}`,
      source_url: sourceUrl,
    });

    // Source citation
    await upsertSource({
      title: `FARA registration: ${registrantName} for ${principalName}`,
      url: sourceUrl,
      publication: "Department of Justice, FARA Unit",
      date: regDate && /^\d{4}[-/]\d{2}[-/]\d{2}/.test(regDate) ? regDate.slice(0, 10) : null,
      type: "filing",
    });

    relationshipsCreated++;

    // Progress every 200 records
    if ((i + 1) % 200 === 0) {
      console.log(`  ... processed ${i + 1}/${records.length} records`);
    }
  }

  // Clean up temp files
  cleanupTmp();

  console.log(`\nFARA ingest complete.`);
  console.log(`  ${entitiesCreated} entities created/updated`);
  console.log(`  ${relationshipsCreated} relationships created`);
  console.log(`  ${skipped} records skipped (missing or corrupted data)`);
  console.log(`\nNote: For a complete FARA view, also run the FEC pipeline to`);
  console.log(`connect FARA agents to their political donations.`);
})().catch((err) => { console.error(err); process.exit(1); });
