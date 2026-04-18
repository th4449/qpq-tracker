// scripts/ingest/lda-crypto.js
// Pulls Senate Lobbying Disclosure Act filings that mention any of the tracked
// crypto bills, using the public LDA REST API at lda.senate.gov.
//
// Run from the qpq-tracker folder.
//
//   node scripts/ingest/lda-crypto.js
//
// LDA does not require an API key for read access. Polite delay between calls.

const {
  supabase, sleep,
  upsertEntity, findOutcomeIdBySlug, upsertSource, upsertRelationship,
} = require("./_lib");

const BASE = "https://lda.senate.gov/api/v1";

const BILLS = [
  // 118th Congress
  { slug: "hr4763-118",  query: "H.R. 4763",    name: "FIT21" },
  { slug: "hr5403-118",  query: "H.R. 5403",    name: "CBDC Anti-Surveillance State Act" },
  { slug: "hjres109-118",query: "H.J.Res. 109", name: "SAB 121 disapproval" },
  { slug: "s4356-118",   query: "S. 4356",      name: "Lummis-Gillibrand RFIA" },
  // 119th Congress
  { slug: "s1582-119",   query: "S. 1582",      name: "GENIUS Act" },
  { slug: "hr3633-119",  query: "H.R. 3633",    name: "CLARITY Act" },
  { slug: "hr1919-119",  query: "H.R. 1919",    name: "Anti-CBDC 119th" },
];

async function lda(pathname, params = {}) {
  const url = new URL(`${BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`LDA ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(400);
  return r.json();
}

async function searchFilings(billNumber, maxPages = 3) {
  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await lda("/filings/", {
      filing_specific_lobbying_issues: billNumber,
      filing_year: 2024,
      page_size: 25,
      page,
    });
    const results = data.results || [];
    all.push(...results);
    if (results.length < 25) break;
  }
  return all;
}

(async () => {
  console.log("LDA ingest starting ...");
  for (const bill of BILLS) {
    console.log(`\nSearching LDA for filings mentioning ${bill.query} ...`);
    const outcomeId = await findOutcomeIdBySlug(bill.slug);
    if (!outcomeId) { console.warn("  outcome not seeded, skipping"); continue; }

    let filings = [];
    try {
      filings = await searchFilings(bill.query);
    } catch (e) {
      console.warn(`  search failed, ${e.message}`);
      continue;
    }
    console.log(`  ${filings.length} filings`);

    for (const f of filings) {
      const client = f.client?.name;
      const registrant = f.registrant?.name;
      if (!client) continue;

      const clientId = await upsertEntity({
        name: client,
        type: "organization",
        description: f.client?.general_description || null,
        internal_key: `lda_client:${(client || "").toUpperCase().replace(/\s+/g, "_")}`,
        metadata: { country: f.client?.country, state: f.client?.state },
      });

      let registrantId = null;
      if (registrant) {
        registrantId = await upsertEntity({
          name: registrant,
          type: "organization",
          description: "Lobbying firm or registrant",
          internal_key: `lda_registrant:${registrant.toUpperCase().replace(/\s+/g, "_")}`,
          metadata: { lobbying_firm: true },
        });
      }

      const sourceUrl = f.filing_document_url || f.url
        || `https://lda.senate.gov/filings/public/filing/${f.filing_uuid}/`;
      const sourceId = await upsertSource({
        title: `LDA filing ${f.filing_type_display || f.filing_type}, ${client} on ${bill.query}`,
        url: sourceUrl,
        publication: "Senate Office of Public Records",
        date: f.dt_posted?.slice(0, 10) || null,
        type: "filing",
      });

      // Client lobbied for (or against) the bill.
      const lobbyRelId = await upsertRelationship({
        source_entity_id: clientId,
        target_outcome_id: outcomeId,
        relationship_type: "lobbied_for",
        description: `Lobbying disclosure for ${bill.query}, period ${f.filing_period_display || f.filing_period}, amount ${f.income || f.expenses || "n/r"}`,
        date: f.dt_posted?.slice(0, 10) || null,
        source_url: sourceUrl,
      });
      if (lobbyRelId) {
        await supabase.from("entity_source_links")
          .insert({ relationship_id: lobbyRelId, source_id: sourceId }).select("id");
      }

      // Client → registrant employment relationship.
      if (registrantId) {
        await upsertRelationship({
          source_entity_id: clientId,
          target_entity_id: registrantId,
          relationship_type: "employed_by",
          description: `Hired this firm to lobby on ${bill.query}`,
          source_url: sourceUrl,
        });
      }
    }
  }
  console.log("\nLDA ingest complete.");
})().catch((err) => { console.error(err); process.exit(1); });
