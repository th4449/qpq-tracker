// scripts/ingest/lda-all-sectors.js
// Pulls Senate Lobbying Disclosure Act filings across ALL tracked sectors,
// using the public LDA REST API at lda.senate.gov (no API key needed).
//
// For each sector, searches for filings that mention key bills or regulatory
// issues. Creates entities for lobbying clients and registrants, and links
// them to policy outcomes with evidence_type = 'lobbying_disclosure'.
//
// Run from the qpq-tracker folder:
//   node scripts/ingest/lda-all-sectors.js
//
// Optional: pass a sector name to run just one sector:
//   node scripts/ingest/lda-all-sectors.js crypto

const {
  supabase, sleep,
  upsertEntity, findOutcomeIdBySlug, upsertSource, upsertRelationship,
} = require("./_lib");

const BASE = "https://lda.senate.gov/api/v1";

// ---------------------------------------------------------------------------
// Sector configurations: bills and general issue keywords to search for
// ---------------------------------------------------------------------------
const SECTORS = {
  crypto: {
    label: "Crypto / Digital Assets",
    bills: [
      { slug: "hr4763-118",   query: "H.R. 4763",    name: "FIT21" },
      { slug: "hr5403-118",   query: "H.R. 5403",    name: "CBDC Anti-Surveillance State Act" },
      { slug: "hjres109-118", query: "H.J.Res. 109", name: "SAB 121 disapproval" },
      { slug: "s4356-118",    query: "S. 4356",       name: "Lummis-Gillibrand RFIA" },
      { slug: "s1582-119",    query: "S. 1582",       name: "GENIUS Act" },
      { slug: "hr3633-119",   query: "H.R. 3633",     name: "CLARITY Act" },
      { slug: "hr1919-119",   query: "H.R. 1919",     name: "Anti-CBDC 119th" },
    ],
    issueKeywords: ["cryptocurrency", "digital assets", "blockchain", "stablecoin"],
    issueCodes: ["FIN", "BAN"],  // LDA issue area codes
    sectors: ["crypto"],
  },
  energy_fossil_fuels: {
    label: "Energy / Fossil Fuels",
    bills: [],
    issueKeywords: ["fossil fuel", "methane", "LNG export", "oil and gas leasing", "emissions rule"],
    issueCodes: ["ENG", "ENV", "FUE"],
    sectors: ["energy_fossil_fuels"],
  },
  pharmaceuticals: {
    label: "Pharmaceuticals",
    bills: [],
    issueKeywords: ["drug pricing", "Medicare Part D", "pharmaceutical", "FDA approval", "PBM reform"],
    issueCodes: ["HCR", "DRG", "PHA"],
    sectors: ["pharmaceuticals"],
  },
  defense: {
    label: "Defense / Military-Industrial",
    bills: [],
    issueKeywords: ["defense appropriations", "NDAA", "defense acquisition", "arms sales"],
    issueCodes: ["DEF"],
    sectors: ["defense"],
  },
  tech_ai: {
    label: "Tech / AI",
    bills: [],
    issueKeywords: ["artificial intelligence", "data privacy", "Section 230", "antitrust tech"],
    issueCodes: ["CPT", "TEC", "SCI"],
    sectors: ["tech_ai"],
  },
  finance_banking: {
    label: "Finance / Banking",
    bills: [],
    issueKeywords: ["Basel III", "capital requirements", "credit card fee", "overdraft"],
    issueCodes: ["FIN", "BAN"],
    sectors: ["finance_banking"],
  },
  insurance: {
    label: "Insurance / Health Plans",
    bills: [],
    issueKeywords: ["health insurance", "Medicare Advantage", "managed care", "ACA marketplace"],
    issueCodes: ["HCR", "INS"],
    sectors: ["insurance"],
  },
  sugar: {
    label: "Sugar",
    bills: [],
    issueKeywords: ["sugar program", "sugar import quota", "sugar tariff"],
    issueCodes: ["AGR", "TRD"],
    sectors: ["sugar"],
  },
  corn: {
    label: "Corn / Ethanol",
    bills: [],
    issueKeywords: ["ethanol", "renewable fuel standard", "E15", "corn subsidy"],
    issueCodes: ["AGR", "ENG", "FUE"],
    sectors: ["corn"],
  },
  utilities: {
    label: "Electric Utilities",
    bills: [],
    issueKeywords: ["electric utility", "grid reliability", "transmission planning", "FERC"],
    issueCodes: ["ENG", "UTI"],
    sectors: ["utilities"],
  },
};

// ---------------------------------------------------------------------------
// LDA API helper
// ---------------------------------------------------------------------------
async function lda(pathname, params = {}) {
  const url = new URL(`${BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (r.status === 429) {
    console.log("  Rate limited, waiting 30s...");
    await sleep(30000);
    return lda(pathname, params);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`LDA ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(500); // polite delay
  return r.json();
}

// Search filings by specific bill number in lobbying issues text
async function searchByBill(billNumber, years = [2023, 2024, 2025], maxPages = 3) {
  const all = [];
  for (const year of years) {
    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await lda("/filings/", {
          filing_specific_lobbying_issues: billNumber,
          filing_year: year,
          page_size: 25,
          page,
        });
        const results = data.results || [];
        all.push(...results);
        if (results.length < 25) break;
      } catch (e) {
        if (!e.message.includes("404")) {
          console.warn(`    Search error: ${e.message.slice(0, 100)}`);
        }
        break;
      }
    }
  }
  return all;
}

// Search filings by general issue keyword
async function searchByKeyword(keyword, years = [2023, 2024, 2025], maxPages = 2) {
  const all = [];
  for (const year of years) {
    for (let page = 1; page <= maxPages; page++) {
      try {
        const data = await lda("/filings/", {
          filing_specific_lobbying_issues: keyword,
          filing_year: year,
          page_size: 25,
          page,
        });
        const results = data.results || [];
        all.push(...results);
        if (results.length < 25) break;
      } catch (e) {
        if (!e.message.includes("404")) {
          console.warn(`    Search error: ${e.message.slice(0, 100)}`);
        }
        break;
      }
    }
  }
  return all;
}

// ---------------------------------------------------------------------------
// Process a single filing: create entities, relationships, sources
// ---------------------------------------------------------------------------
async function processFiling(filing, sectorConfig, outcomeId, billInfo) {
  const client = filing.client?.name;
  const registrant = filing.registrant?.name;
  if (!client) return null;

  // Create/update the client entity
  const clientId = await upsertEntity({
    name: client,
    type: "organization",
    description: filing.client?.general_description || null,
    internal_key: `lda_client:${client.toUpperCase().replace(/\s+/g, "_")}`,
    sectors: sectorConfig.sectors,
    metadata: {
      country: filing.client?.country,
      state: filing.client?.state,
      source: "lda_senate",
    },
  });

  // Create/update the registrant (lobbying firm) entity
  let registrantId = null;
  if (registrant && registrant !== client) {
    registrantId = await upsertEntity({
      name: registrant,
      type: "organization",
      description: "Lobbying firm or registrant",
      internal_key: `lda_registrant:${registrant.toUpperCase().replace(/\s+/g, "_")}`,
      sectors: sectorConfig.sectors,
      metadata: { lobbying_firm: true, source: "lda_senate" },
    });
  }

  // Source citation
  const sourceUrl = filing.filing_document_url || filing.url
    || `https://lda.senate.gov/filings/public/filing/${filing.filing_uuid}/`;

  const billLabel = billInfo ? billInfo.name : sectorConfig.label;
  const sourceId = await upsertSource({
    title: `LDA filing: ${client} lobbied on ${billLabel} (${filing.filing_period_display || ""} ${filing.filing_year || ""})`,
    url: sourceUrl,
    publication: "Senate Office of Public Records",
    date: filing.dt_posted?.slice(0, 10) || null,
    type: "filing",
  });

  // Amount info
  const amount = filing.income || filing.expenses || null;
  const amountStr = amount ? `, reported amount $${Number(amount).toLocaleString()}` : "";

  // Client lobbied for the bill/regulation
  if (outcomeId) {
    const lobbyRelId = await upsertRelationship({
      source_entity_id: clientId,
      target_outcome_id: outcomeId,
      relationship_type: "lobbied_for",
      description: `LDA filing: lobbied on ${billLabel}, period ${filing.filing_period_display || filing.filing_period || ""}${amountStr}`,
      date: filing.dt_posted?.slice(0, 10) || null,
      source_url: sourceUrl,
      evidence_type: "lobbying_disclosure",
    });

    // Link source to relationship
    if (lobbyRelId && sourceId) {
      await supabase.from("entity_source_links")
        .insert({ relationship_id: lobbyRelId, source_id: sourceId })
        .select("id")
        .maybeSingle();
    }
  }

  // Client hired registrant
  if (registrantId) {
    await upsertRelationship({
      source_entity_id: clientId,
      target_entity_id: registrantId,
      relationship_type: "employed_by",
      description: `Hired ${registrant} to lobby on ${billLabel}`,
      source_url: sourceUrl,
      evidence_type: "lobbying_disclosure",
    });
  }

  return { client, registrant, amount };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const targetSector = process.argv[2]; // optional: run just one sector
  const sectorsToRun = targetSector
    ? { [targetSector]: SECTORS[targetSector] }
    : SECTORS;

  if (targetSector && !SECTORS[targetSector]) {
    console.error(`Unknown sector: ${targetSector}`);
    console.log(`Available: ${Object.keys(SECTORS).join(", ")}`);
    process.exit(1);
  }

  console.log("=== LDA All-Sectors Ingestion ===\n");

  const report = {
    totalFilings: 0,
    totalClients: new Set(),
    totalRelationships: 0,
    sectors: [],
  };

  for (const [sectorKey, config] of Object.entries(sectorsToRun)) {
    console.log(`\n--- ${config.label} ---`);
    const sectorReport = { sector: sectorKey, filings: 0, clients: new Set() };

    // Deduplicate filings by UUID
    const seenUuids = new Set();
    const allFilings = [];

    // Search by specific bill numbers
    for (const bill of config.bills) {
      console.log(`  Searching for ${bill.query} (${bill.name})...`);
      const outcomeId = await findOutcomeIdBySlug(bill.slug);
      if (!outcomeId) {
        console.warn(`    Outcome not found for slug: ${bill.slug}`);
        continue;
      }

      try {
        const filings = await searchByBill(bill.query);
        console.log(`    ${filings.length} filings found`);

        for (const f of filings) {
          if (seenUuids.has(f.filing_uuid)) continue;
          seenUuids.add(f.filing_uuid);
          allFilings.push({ filing: f, outcomeId, billInfo: bill });
        }
      } catch (e) {
        console.warn(`    Error: ${e.message.slice(0, 100)}`);
      }
    }

    // Search by issue keywords (these won't have a specific outcome to link to,
    // but we'll try to match to regulations in the sector)
    for (const keyword of config.issueKeywords) {
      console.log(`  Searching for keyword "${keyword}"...`);
      try {
        const filings = await searchByKeyword(keyword);
        console.log(`    ${filings.length} filings found`);

        for (const f of filings) {
          if (seenUuids.has(f.filing_uuid)) continue;
          seenUuids.add(f.filing_uuid);
          // No specific outcome — link to sector generally
          allFilings.push({ filing: f, outcomeId: null, billInfo: null });
        }
      } catch (e) {
        console.warn(`    Error: ${e.message.slice(0, 100)}`);
      }
    }

    console.log(`  Total unique filings for ${config.label}: ${allFilings.length}`);

    // Process filings
    for (const { filing, outcomeId, billInfo } of allFilings) {
      try {
        const result = await processFiling(filing, config, outcomeId, billInfo);
        if (result) {
          sectorReport.filings++;
          sectorReport.clients.add(result.client);
          report.totalClients.add(result.client);
          if (outcomeId) report.totalRelationships++;
        }
      } catch (e) {
        console.warn(`    Error processing filing: ${e.message.slice(0, 100)}`);
      }
    }

    console.log(`  Processed: ${sectorReport.filings} filings, ${sectorReport.clients.size} unique clients`);
    report.totalFilings += sectorReport.filings;
    report.sectors.push({
      sector: sectorKey,
      label: config.label,
      filings: sectorReport.filings,
      uniqueClients: sectorReport.clients.size,
    });
  }

  // Summary
  console.log("\n\n=== SUMMARY ===");
  console.log(`Total filings processed: ${report.totalFilings}`);
  console.log(`Total unique clients: ${report.totalClients.size}`);
  console.log(`Relationships to outcomes: ${report.totalRelationships}`);
  for (const s of report.sectors) {
    console.log(`  ${s.label}: ${s.filings} filings, ${s.uniqueClients} clients`);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
