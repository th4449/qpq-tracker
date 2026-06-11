#!/usr/bin/env node

// scripts/ingest/debug-990-xml.js
//
// Diagnostic — finds the IRS 990 XML object_id for a given EIN using
// the IRS TEOS index at apps.irs.gov, then downloads and inspects
// the XML to verify Schedule I grant data is parseable.
//
// The ProPublica v2 API no longer provides object_ids (deprecated
// Dec 2021 on AWS S3). The IRS now publishes e-file indexes at:
//   https://apps.irs.gov/pub/epostcard/990/xml/{YEAR}/index_{YEAR}.csv
//
// Usage:
//   node scripts/ingest/debug-990-xml.js 522166327   # DonorsTrust
//   node scripts/ingest/debug-990-xml.js 205806345   # Donors Capital Fund

const { XMLParser } = require("fast-xml-parser");

const EIN = process.argv[2];
if (!EIN) {
  console.error("Usage: node scripts/ingest/debug-990-xml.js <EIN>");
  process.exit(1);
}

const IRS_S3_BASE = "https://s3.amazonaws.com/irs-form-990";
const IRS_TEOS_INDEX_BASE = "https://apps.irs.gov/pub/epostcard/990/xml";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  isArray: (name) => {
    return [
      "RecipientTable", "GrantsOtherAsstToOrgsInUSGrp",
      "GrantOrContributionPdDurYrGrp", "GrantsToOrganizationsTable",
      "GrntAsstBnftIntrstdPrsnGrp",
    ].includes(name);
  },
});

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── IRS TEOS index lookup ──────────────────────────────────────────
// Downloads the index CSV for a given year and finds all filings
// for the target EIN.

async function findObjectIdsFromTEOSIndex(ein, year) {
  const indexUrl = `${IRS_TEOS_INDEX_BASE}/${year}/index_${year}.csv`;
  console.log(`  Trying IRS TEOS index: ${indexUrl}`);

  try {
    const res = await fetch(indexUrl, {
      headers: { "User-Agent": "QPQ-Tracker/1.0 (debug)" },
    });
    if (!res.ok) {
      console.log(`    HTTP ${res.status}`);
      return [];
    }

    const text = await res.text();
    const lines = text.split("\n");
    console.log(`    Index has ${lines.length.toLocaleString()} rows`);

    // Parse header dynamically
    const header = lines[0].split(",").map(h => h.trim().replace(/"/g, "").toUpperCase());
    console.log(`    Headers: ${header.join(", ")}`);

    const einIdx = header.findIndex(h => h === "EIN");
    const objIdx = header.findIndex(h => h === "OBJECT_ID" || h === "OBJECTID");
    const retIdx = header.findIndex(h => h === "RETURN_ID");
    const nameIdx = header.findIndex(h => h === "TAXPAYER_NAME" || h === "ORG_NAME");
    const typeIdx = header.findIndex(h => h === "RETURN_TYPE" || h === "FORM_TYPE");
    const periodIdx = header.findIndex(h => h === "TAX_PERIOD" || h === "TAXPERIOD");
    const urlIdx = header.findIndex(h => h === "URL" || h === "XML_URL");

    if (einIdx < 0) {
      console.log(`    Cannot find EIN column`);
      return [];
    }
    if (objIdx < 0 && retIdx < 0) {
      console.log(`    Cannot find OBJECT_ID or RETURN_ID column`);
      return [];
    }

    const matches = [];
    let skippedBlank = 0;
    const einClean = String(ein).replace(/[^0-9]/g, "");

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.includes(einClean)) continue;

      const cols = line.split(",").map(c => c.trim().replace(/"/g, ""));
      if (cols[einIdx] === einClean) {
        const objectId = objIdx >= 0 ? cols[objIdx] : "";
        const returnId = retIdx >= 0 ? cols[retIdx] : "";
        // Use OBJECT_ID if present, otherwise fall back to RETURN_ID
        const bestId = objectId || returnId;
        if (!bestId) {
          skippedBlank++;
          continue;
        }
        matches.push({
          object_id: bestId,
          return_id: returnId,
          name: nameIdx >= 0 ? cols[nameIdx] : "?",
          return_type: typeIdx >= 0 ? cols[typeIdx] : "?",
          tax_period: periodIdx >= 0 ? cols[periodIdx] : "?",
          url: urlIdx >= 0 ? cols[urlIdx] : null,
          id_source: objectId ? "OBJECT_ID" : "RETURN_ID",
        });
      }
    }
    if (skippedBlank > 0) {
      console.log(`    (skipped ${skippedBlank} filings with blank OBJECT_ID and no RETURN_ID)`);
    }
    return matches;
  } catch (err) {
    console.log(`    Error: ${err.message}`);
    return [];
  }
}

// ── Main ────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n>>> 9-PATTERN URL TESTER (v2 — Jun 10 2026) <<<`);
  console.log(`Diagnosing IRS 990 XML access for EIN ${EIN}\n`);

  // Search IRS TEOS indexes for recent years
  console.log("=== IRS TEOS Index (apps.irs.gov) ===");
  let allMatches = [];
  for (const year of [2025, 2024, 2023, 2022, 2021, 2020]) {
    const matches = await findObjectIdsFromTEOSIndex(EIN, year);
    if (matches.length > 0) {
      console.log(`    FOUND ${matches.length} filings for ${year}:`);
      for (const m of matches) {
        console.log(`      id: ${m.object_id} (${m.id_source}), type: ${m.return_type}, period: ${m.tax_period}, name: ${m.name}`);
      }
      allMatches.push(...matches);
    }
    await sleep(500);
  }

  if (allMatches.length === 0) {
    console.error("\nNo filings found in any IRS TEOS index. Cannot proceed.");
    process.exit(1);
  }

  console.log(`\nTotal filings found: ${allMatches.length}`);

  // Try each filing until we can download XML
  let xmlText = null;
  let best = null;

  // Try multiple download sources for each filing.
  // S3 is deprecated (all 404). Try TEOS XML directory, ProPublica
  // download endpoint, and direct EIN-based IRS download patterns.
  console.log("\n=== Trying XML download sources ===");

  // First, test all URL patterns with the most recent filing that has a RETURN_ID
  const testFiling = allMatches.find(f => f.return_id) || allMatches[0];
  const objId = testFiling.object_id;
  const retId = testFiling.return_id || "";
  const indexYear = testFiling.tax_period ? testFiling.tax_period.slice(0, 4) : "2023";
  const einClean = String(EIN).replace(/[^0-9]/g, "");

  // Build list of URLs to try (in order of likelihood)
  const urlsToTry = [
    // TEOS XML directory patterns
    { label: "TEOS XML dir (OBJECT_ID)", url: `${IRS_TEOS_INDEX_BASE}/${indexYear}/${objId}_public.xml` },
    { label: "TEOS XML dir (RETURN_ID)", url: retId ? `${IRS_TEOS_INDEX_BASE}/${indexYear}/${retId}_public.xml` : null },
    // S3 patterns (deprecated but some files may persist)
    { label: "S3 (OBJECT_ID)", url: `${IRS_S3_BASE}/${objId}_public.xml` },
    { label: "S3 (RETURN_ID)", url: retId ? `${IRS_S3_BASE}/${retId}_public.xml` : null },
    // ProPublica download endpoint
    { label: "ProPublica download (OBJECT_ID)", url: `https://projects.propublica.org/nonprofits/download-xml?object_id=${objId}` },
    { label: "ProPublica download (RETURN_ID)", url: retId ? `https://projects.propublica.org/nonprofits/download-xml?object_id=${retId}` : null },
    // ProPublica filing page (might redirect to XML)
    { label: "ProPublica filing page", url: `https://projects.propublica.org/nonprofits/organizations/${einClean}/xml` },
    // IRS e-postcard patterns
    { label: "IRS epostcard (OBJECT_ID)", url: `https://apps.irs.gov/pub/epostcard/cor/${objId}.xml` },
    { label: "IRS epostcard (RETURN_ID)", url: retId ? `https://apps.irs.gov/pub/epostcard/cor/${retId}.xml` : null },
  ].filter(u => u.url);

  console.log(`\nTesting ${urlsToTry.length} URL patterns for filing period ${testFiling.tax_period}...`);
  console.log(`  OBJECT_ID: ${objId}`);
  console.log(`  RETURN_ID: ${retId || "n/a"}`);
  console.log(`  EIN: ${einClean}\n`);

  for (const { label, url } of urlsToTry) {
    console.log(`  [${label}]`);
    console.log(`    ${url}`);
    try {
      const xmlRes = await fetch(url, {
        headers: { "User-Agent": "QPQ-Tracker/1.0 (debug)" },
        redirect: "follow",
      });
      const status = xmlRes.status;
      const contentType = xmlRes.headers.get("content-type") || "";
      console.log(`    Status: ${status}, Content-Type: ${contentType}`);

      if (xmlRes.ok) {
        const body = await xmlRes.text();
        const isXml = body.trim().startsWith("<?xml") || body.trim().startsWith("<Return");
        console.log(`    Body size: ${(body.length / 1024).toFixed(0)} KB, Looks like XML: ${isXml}`);
        if (isXml && body.length > 500) {
          xmlText = body;
          best = testFiling;
          console.log(`\n  SUCCESS: ${label}`);
          break;
        } else {
          console.log(`    Not usable XML (too small or wrong format)`);
          if (body.length < 500) console.log(`    Preview: ${body.slice(0, 200)}`);
        }
      }
    } catch (err) {
      console.log(`    Error: ${err.message}`);
    }
    await sleep(300);
  }

  if (!xmlText || !best) {
    console.error("\nCould not download XML from any filing.");
    process.exit(1);
  }

  console.log(`\nUsing filing: ${best.id_source} ${best.object_id}, period ${best.tax_period}`);

  // Parse and inspect
  const xmlObj = xmlParser.parse(xmlText);
  const retData = xmlObj?.Return?.ReturnData;
  if (!retData) {
    console.error("  No ReturnData found in XML");
    process.exit(1);
  }

  console.log(`\n  ReturnData keys: ${Object.keys(retData).join(", ")}`);

  // Check tax year
  const header = xmlObj?.Return?.ReturnHeader;
  if (header) {
    const taxYr = header.TaxYr || header.TaxYear || header.TaxPeriodEndDt?.slice(0, 4);
    console.log(`  Tax year: ${taxYr || "unknown"}`);
    const filer = header.Filer || {};
    const filerName = filer.BusinessName?.BusinessNameLine1Txt || filer.BusinessName?.BusinessNameLine1;
    console.log(`  Filer: ${filerName || "unknown"} (EIN ${filer.EIN || "?"})`);
  }

  // Check Schedule I
  const schedI = retData.IRS990ScheduleI;
  if (schedI) {
    console.log(`\n  IRS990ScheduleI keys: ${Object.keys(schedI).join(", ")}`);
    const grantArrays = ["RecipientTable", "GrantsOtherAsstToOrgsInUSGrp", "GrantOrContributionPdDurYrGrp", "GrantsToOrganizationsTable"];
    let totalScheduleIGrants = 0;
    for (const key of grantArrays) {
      if (schedI[key]) {
        const arr = Array.isArray(schedI[key]) ? schedI[key] : [schedI[key]];
        console.log(`  ${key}: ${arr.length} entries`);
        totalScheduleIGrants += arr.length;
        if (arr.length > 0) {
          console.log(`    First entry keys: ${Object.keys(arr[0]).join(", ")}`);
          // Show first grant details
          const first = arr[0];
          const name = first.RecipientBusinessName?.BusinessNameLine1Txt || first.RecipientBusinessName?.BusinessNameLine1 || "?";
          const amt = first.CashGrantAmt || first.Amt || first.AmountOfCashGrant || "?";
          console.log(`    Sample: ${name} — $${Number(amt).toLocaleString()}`);
        }
      }
    }
    console.log(`\n  TOTAL Schedule I grants: ${totalScheduleIGrants}`);
  } else {
    console.log("\n  IRS990ScheduleI: NOT FOUND in this filing");
  }

  // Check 990-PF
  const pf = retData.IRS990PF;
  if (pf) {
    console.log(`\n  IRS990PF found.`);
    const supp = pf.SupplementaryInformationGrp;
    if (supp) {
      console.log(`  SupplementaryInformationGrp keys: ${Object.keys(supp).join(", ")}`);
      if (supp.GrantOrContributionPdDurYrGrp) {
        const arr = Array.isArray(supp.GrantOrContributionPdDurYrGrp) ? supp.GrantOrContributionPdDurYrGrp : [supp.GrantOrContributionPdDurYrGrp];
        console.log(`  GrantOrContributionPdDurYrGrp (via SupplementaryInformationGrp): ${arr.length} entries`);
        if (arr.length > 0) {
          const first = arr[0];
          console.log(`    First entry keys: ${Object.keys(first).join(", ")}`);
        }
      }
    } else {
      console.log(`  SupplementaryInformationGrp: NOT FOUND`);
    }
    // Check direct path too
    if (pf.GrantOrContributionPdDurYrGrp) {
      console.log(`  IRS990PF.GrantOrContributionPdDurYrGrp: FOUND directly (legacy path)`);
    }
  }

  // Check IRS990 (not PF) — this is what 501(c)(3) public charities and (c)(4)s file
  const irs990 = retData.IRS990;
  if (irs990) {
    console.log(`\n  IRS990 (non-PF) found. Keys: ${Object.keys(irs990).slice(0, 20).join(", ")}...`);
  }

  console.log("\nDone.\n");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
