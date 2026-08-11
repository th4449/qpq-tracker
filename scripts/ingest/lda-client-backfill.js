// scripts/ingest/lda-client-backfill.js
// Backfills the quarterly LD-2 reports for lobbying clients the sector
// ingest only ever saw through a registration or a keyword-matched filing.
//
// Why this exists: lda-all-sectors.js discovers filings by bill/keyword
// search with small page caps, so a client can enter the database with
// only its LD-1 Registration — which carries no dollar amount by design.
// The dossier then renders "$0" for a client that reports real lobbying
// spend every quarter (found via DATA CENTER COALITION, 2026-08-11:
// 373 of 2,116 clients were in this state).
//
// This script goes client-by-client instead: for each client entity it
// pulls every filing the Senate LDA API holds under that client name and
// stores the ones we are missing. upsertLobbyingFiling dedups on
// filing_uuid, so re-running is safe.
//
// Usage:
//   node scripts/ingest/lda-client-backfill.js                 # clients whose filings sum to $0
//   node scripts/ingest/lda-client-backfill.js --all           # every lda_client entity
//   node scripts/ingest/lda-client-backfill.js --client "DATA CENTER COALITION"
//
// Rate limits: anonymous LDA API access is throttled (429 handled with a
// 60s wait). The default zero-client scope is ~1,500 requests; expect the
// full run to take on the order of an hour or two.

const {
  supabase, sleep,
  upsertEntity, upsertSource, upsertRelationship, upsertLobbyingFiling,
  fetchAllByKeyset,
} = require("./_lib");

const BASE = "https://lda.senate.gov/api/v1";

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = [];
for (let y = 2023; y <= CURRENT_YEAR; y++) YEARS.push(y);

async function lda(pathname, params = {}, retries = 3) {
  const url = new URL(`${BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  let r;
  try {
    r = await fetch(url);
  } catch (e) {
    if (retries > 0) {
      await sleep(5000);
      return lda(pathname, params, retries - 1);
    }
    throw e;
  }
  if (r.status === 429) {
    console.log("  Rate limited, waiting 60s...");
    await sleep(60000);
    return lda(pathname, params, retries);
  }
  if (!r.ok) {
    throw new Error(`LDA ${r.status} for ${url.pathname}`);
  }
  await sleep(800);
  return r.json();
}

// LDA client_name search is a fuzzy match; require the filing to actually
// be for this client so "BOEING" doesn't pull "BOEING SUPPLIERS COUNCIL".
function normName(s) {
  return (s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

async function fetchClientFilings(clientName) {
  const filings = [];
  for (const year of YEARS) {
    for (let page = 1; page <= 8; page++) {
      let data;
      try {
        data = await lda("/filings/", {
          client_name: clientName,
          filing_year: year,
          page_size: 25,
          page,
        });
      } catch (e) {
        if (!e.message.includes("404")) {
          console.warn(`    ${year} p${page}: ${e.message.slice(0, 80)}`);
        }
        break;
      }
      const results = data.results || [];
      filings.push(...results.filter((f) => normName(f.client?.name) === normName(clientName)));
      if (results.length < 25) break;
    }
  }
  return filings;
}

async function storeFiling(filing, clientId) {
  const client = filing.client?.name;
  const registrant = filing.registrant?.name;

  let registrantId = null;
  if (registrant && normName(registrant) !== normName(client)) {
    registrantId = await upsertEntity({
      name: registrant,
      type: "organization",
      description: "Lobbying firm or registrant",
      internal_key: `lda_registrant:${registrant.toUpperCase().replace(/\s+/g, "_")}`,
      sectors: [],
      metadata: { lobbying_firm: true, source: "lda_senate" },
    });
  }

  const sourceUrl = filing.filing_document_url || filing.url
    || `https://lda.senate.gov/filings/public/filing/${filing.filing_uuid}/`;
  const amount = filing.income || filing.expenses || null;

  await upsertSource({
    title: `LDA filing: ${client} (${filing.filing_period_display || ""} ${filing.filing_year || ""})`,
    url: sourceUrl,
    publication: "Senate Office of Public Records",
    date: filing.dt_posted?.slice(0, 10) || null,
    type: "filing",
  });

  if (registrantId) {
    await upsertRelationship({
      source_entity_id: clientId,
      target_entity_id: registrantId,
      relationship_type: "employed_by",
      description: `Hired ${registrant} to lobby (${filing.filing_period_display || ""} ${filing.filing_year || ""})`,
      source_url: sourceUrl,
      evidence_type: "lobbying_disclosure",
    });
  }

  const lobbyistNames = (filing.lobbying_activities || [])
    .flatMap((a) => (a.lobbyists || []).map((l) => l.lobbyist?.name || l.name).filter(Boolean));
  const issueCodes = (filing.lobbying_activities || [])
    .map((a) => a.general_issue_code).filter(Boolean);
  const specificIssues = (filing.lobbying_activities || [])
    .map((a) => a.description).filter(Boolean).join("; ");

  await upsertLobbyingFiling({
    registrant_entity_id: registrantId || clientId,
    client_entity_id: clientId,
    filing_type: filing.filing_type_display || filing.filing_type || "lobbying",
    filing_year: filing.filing_year || null,
    filing_period: filing.filing_period_display || filing.filing_period || null,
    amount: amount ? Number(amount) : null,
    issue_area_codes: [...new Set(issueCodes)],
    specific_issues: specificIssues || null,
    bills_referenced: [],
    lobbyists: [...new Set(lobbyistNames)],
    source_url: sourceUrl,
    filing_uuid: filing.filing_uuid || null,
    metadata: {
      source: "lda_client_backfill",
      dt_posted: filing.dt_posted,
      client_country: filing.client?.country,
    },
  });

  return amount;
}

async function main() {
  const args = process.argv.slice(2);
  const all = args.includes("--all");
  const clientIdx = args.indexOf("--client");
  const singleClient = clientIdx >= 0 ? args[clientIdx + 1] : null;

  // Every lobbying client entity.
  const clients = await fetchAllByKeyset(
    (sb) => sb.from("entities")
      .select("id, name, external_ids")
      .like("external_ids->>internal_key", "lda_client:%"),
    { label: "lda clients" }
  );

  let targets = clients;
  if (singleClient) {
    targets = clients.filter((c) => normName(c.name) === normName(singleClient));
    if (targets.length === 0) {
      console.error(`No lda_client entity named "${singleClient}"`);
      process.exit(1);
    }
  } else if (!all) {
    // Default scope: clients whose stored filings carry no money at all.
    const zeroTargets = [];
    for (const c of clients) {
      const { data: rows, error: e } = await supabase
        .from("lobbying_filings")
        .select("amount")
        .eq("client_entity_id", c.id)
        .not("amount", "is", null)
        .gt("amount", 0)
        .limit(1);
      if (e) throw e;
      if (!rows || rows.length === 0) zeroTargets.push(c);
    }
    targets = zeroTargets;
  }

  console.log(`=== LDA client backfill: ${targets.length} clients, years ${YEARS[0]}-${YEARS[YEARS.length - 1]} ===\n`);

  let totalNew = 0;
  let clientNum = 0;
  for (const c of targets) {
    clientNum++;
    process.stdout.write(`[${clientNum}/${targets.length}] ${c.name} ... `);
    try {
      const filings = await fetchClientFilings(c.name);
      let stored = 0;
      let dollars = 0;
      for (const f of filings) {
        try {
          const amount = await storeFiling(f, c.id);
          stored++;
          if (amount) dollars += Number(amount);
        } catch (e) {
          console.warn(`\n    store error: ${e.message.slice(0, 100)}`);
        }
      }
      totalNew += stored;
      console.log(`${filings.length} filings, $${dollars.toLocaleString()} reported`);
    } catch (e) {
      console.log(`ERROR: ${e.message.slice(0, 100)}`);
    }
  }

  console.log(`\n=== Done. ${totalNew} filings stored/confirmed across ${targets.length} clients ===`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
