// scripts/ingest/seed-israel-lobby.js
// Seeds the Israel lobby sector into the QPQ Tracker database.
// Covers AIPAC, United Democracy Project (UDP), Democratic Majority for Israel
// (DMFI PAC), J Street PAC, NORPAC, and other major Israel-focused PACs.
//
// Creates entities, known funding relationships, candidate spending
// relationships, and Israel-related policy outcomes.
//
// Data sources:
//   - FEC independent expenditure filings (via openFEC API)
//   - OpenSecrets PAC profiles
//   - Public reporting on AIPAC donor bundling
//
// Run:  node scripts/ingest/seed-israel-lobby.js
//
// Requires: OPENFEC_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship, upsertOutcome,
  classifyEntityByName,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

// =========================================================================
// Seed data: Israel lobby PACs and organizations
// =========================================================================

const ISRAEL_LOBBY_ENTITIES = [
  // PACs
  {
    name: "AIPAC",
    type: "pac",
    internal_key: "pac_aipac",
    description: "American Israel Public Affairs Committee. Largest pro-Israel lobbying organization in the US, operates the AIPAC PAC which bundles individual contributions to candidates.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00104638", founded: 1963 },
  },
  {
    name: "United Democracy Project",
    type: "pac",
    internal_key: "pac_udp",
    description: "AIPAC-affiliated super PAC. Spent over $100M in the 2024 cycle on independent expenditures supporting and opposing congressional candidates based on Israel policy positions.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00798231", affiliated_with: "AIPAC" },
  },
  {
    name: "Democratic Majority for Israel PAC",
    type: "pac",
    internal_key: "pac_dmfi",
    description: "Pro-Israel PAC focused on Democratic primaries. Founded by Mark Mellman. Spent heavily in 2024 primaries against progressive candidates critical of Israel.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00744946", alias: "DMFI PAC" },
  },
  {
    name: "J Street PAC",
    type: "pac",
    internal_key: "pac_jstreet",
    description: "Liberal pro-Israel PAC advocating for a two-state solution. Generally supports Democratic candidates who back diplomacy-first Israel policy.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00441949", founded: 2008 },
  },
  {
    name: "NORPAC",
    type: "pac",
    internal_key: "pac_norpac",
    description: "Bipartisan pro-Israel PAC based in New Jersey. One of the largest pro-Israel PACs by number of bundled contributions.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00288522" },
  },
  {
    name: "Pro-Israel America PAC",
    type: "pac",
    internal_key: "pac_pro_israel_america",
    description: "Bipartisan pro-Israel PAC that supports candidates committed to the US-Israel relationship.",
    sectors: ["israel_lobby"],
    metadata: { fec_id: "C00694455" },
  },

  // Organizations
  {
    name: "American Israel Public Affairs Committee (Org)",
    type: "organization",
    internal_key: "org_aipac",
    description: "The AIPAC lobbying organization (501(c)(4)), distinct from the AIPAC PAC. Conducts lobbying, grassroots organizing, and policy conferences.",
    sectors: ["israel_lobby"],
    metadata: { ein: "530219698" },
  },
  {
    name: "J Street",
    type: "organization",
    internal_key: "org_jstreet",
    description: "Liberal pro-Israel advocacy organization (501(c)(4)). Parent organization of J Street PAC.",
    sectors: ["israel_lobby"],
    metadata: { ein: "261385469" },
  },
  {
    name: "Christians United for Israel",
    type: "organization",
    internal_key: "org_cufi",
    description: "Largest pro-Israel organization in the US with over 10 million members. Christian Zionist group founded by Pastor John Hagee.",
    sectors: ["israel_lobby"],
    metadata: { ein: "202535574", founded: 2006 },
  },
  {
    name: "Foundation for Defense of Democracies",
    type: "organization",
    internal_key: "org_fdd",
    description: "Hawkish think tank focused on national security with strong pro-Israel positions. Influential in US sanctions policy toward Iran.",
    sectors: ["israel_lobby", "foreign_policy", "defense_policy"],
    metadata: { ein: "510400340" },
  },
  {
    name: "Washington Institute for Near East Policy",
    type: "organization",
    internal_key: "org_winep",
    description: "Think tank focused on US policy toward the Near East. Founded in 1985, originally affiliated with AIPAC.",
    sectors: ["israel_lobby", "foreign_policy"],
    metadata: { ein: "521376034" },
  },

  // Industry node for the sector
  {
    name: "Israel lobby",
    type: "industry",
    internal_key: "industry_israel_lobby",
    description: "The network of PACs, lobbying organizations, think tanks, and individual donors that advocate for strong US-Israel relations and influence US Middle East policy.",
    sectors: ["israel_lobby"],
  },
];

// Known donor relationships (from public reporting)
const KNOWN_DONOR_RELATIONSHIPS = [
  // AIPAC organizational links
  { source: "org_aipac", target: "pac_aipac", type: "instrument_of", description: "AIPAC PAC is the political arm of the AIPAC lobbying organization" },
  { source: "pac_udp", target: "org_aipac", type: "instrument_of", description: "United Democracy Project is AIPAC's affiliated super PAC" },
  { source: "org_jstreet", target: "pac_jstreet", type: "instrument_of", description: "J Street PAC is the political arm of J Street" },

  // Coalition links
  { source: "pac_aipac", target: "pac_udp", type: "part_of_coalition_with", description: "UDP is AIPAC's super PAC arm for independent expenditures" },
  { source: "pac_aipac", target: "pac_dmfi", type: "part_of_coalition_with", description: "DMFI and AIPAC often back the same candidates in Democratic primaries" },

  // Industry links
  { source: "pac_aipac", target: "industry_israel_lobby", type: "instrument_of", description: "AIPAC is the flagship political organization of the pro-Israel lobby" },
  { source: "pac_udp", target: "industry_israel_lobby", type: "instrument_of", description: "UDP is the largest super PAC in the pro-Israel lobby" },
  { source: "pac_jstreet", target: "industry_israel_lobby", type: "instrument_of", description: "J Street represents the liberal wing of the pro-Israel lobby" },
  { source: "org_fdd", target: "industry_israel_lobby", type: "instrument_of", description: "FDD is a leading hawkish think tank aligned with the pro-Israel lobby" },
  { source: "org_winep", target: "industry_israel_lobby", type: "instrument_of", description: "WINEP was originally founded as AIPAC's think tank arm" },
  { source: "org_cufi", target: "industry_israel_lobby", type: "instrument_of", description: "CUFI is the largest pro-Israel grassroots organization in the US" },
];

// Israel-related policy outcomes
const ISRAEL_POLICY_OUTCOMES = [
  {
    title: "Israel Security Supplemental Appropriations Act (H.R.8034)",
    description: "Emergency supplemental providing $26.4 billion in aid to Israel, including $4 billion for Iron Dome and David's Sling missile defense systems. Passed as part of the broader supplemental package.",
    type: "legislation",
    date: "2024-04-24",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/8034",
    bill_slug: "HR-8034-118",
  },
  {
    title: "Antisemitism Awareness Act (H.R.6090)",
    description: "Directs the Department of Education to use the IHRA definition of antisemitism when enforcing federal antidiscrimination laws. Passed House 320-91.",
    type: "legislation",
    date: "2024-05-01",
    status: "passed",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/6090",
    bill_slug: "HR-6090-118",
  },
  {
    title: "Israel-Hamas Ceasefire Resolution (H.Res.786)",
    description: "Non-binding resolution calling for an immediate ceasefire in Gaza. Introduced by Rep. Cori Bush. Did not advance out of committee.",
    type: "legislation",
    date: "2023-10-17",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/118th-congress/house-resolution/786",
    bill_slug: "HRES-786-118",
  },
  {
    title: "US-Israel Bilateral Agreement (MOU 2016-2028)",
    description: "10-year memorandum of understanding providing $38 billion in military aid to Israel (2019-2028), the largest bilateral aid package in US history.",
    type: "executive_action",
    date: "2016-09-14",
    status: "enacted",
    official_url: "https://obamawhitehouse.archives.gov/the-press-office/2016/09/14/fact-sheet-memorandum-understanding-reached-israel",
    bill_slug: "MOU-ISRAEL-2016",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_israel_lobby", outcome: "HR-8034-118", description: "Israel security supplemental was the top legislative priority for the pro-Israel lobby in 2024" },
  { entity: "industry_israel_lobby", outcome: "HR-6090-118", description: "Antisemitism Awareness Act was a key legislative priority backed by AIPAC and allied organizations" },
];

// =========================================================================
// FEC API helpers (same as fec-crypto-pacs.js)
// =========================================================================

async function fec(path, params = {}) {
  const url = new URL(`${FEC_BASE}${path}`);
  url.searchParams.set("api_key", FEC_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url);
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(500);
  return r.json();
}

async function fetchIndependentExpenditures(committeeId, cycles, maxPages = 5) {
  const all = [];
  for (const cycle of cycles) {
    for (let page = 1; page <= maxPages; page++) {
      const data = await fec("/schedules/schedule_e/", {
        committee_id: committeeId,
        cycle,
        per_page: 100,
        page,
        sort: "-expenditure_amount",
      });
      const results = data.results || [];
      all.push(...results);
      if (results.length < 100) break;
    }
  }
  return all;
}

// =========================================================================
// Main
// =========================================================================

async function main() {
  console.log("=== Israel Lobby Sector Ingestion ===\n");

  // 1. Seed entities
  console.log("--- Seeding entities ---");
  const entityIds = {};
  for (const e of ISRAEL_LOBBY_ENTITIES) {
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

  // 2. Seed known relationships
  console.log("\n--- Seeding relationships ---");
  for (const rel of KNOWN_DONOR_RELATIONSHIPS) {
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

  // 3. Seed policy outcomes
  console.log("\n--- Seeding policy outcomes ---");
  const outcomeIds = {};
  for (const o of ISRAEL_POLICY_OUTCOMES) {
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

  // 4. Priority bill links
  console.log("\n--- Seeding priority bill links ---");
  for (const link of PRIORITY_BILL_LINKS) {
    const entityId = entityIds[link.entity] || await findEntityIdByKey(link.entity);
    const outcomeId = outcomeIds[link.outcome];
    if (!entityId || !outcomeId) {
      console.warn(`  Skipped: ${link.entity} -> ${link.outcome}`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: entityId,
      target_outcome_id: outcomeId,
      relationship_type: "priority_bill_for",
      description: link.description,
    });
    console.log(`  ${link.entity} -> ${link.outcome} (priority_bill_for)`);
  }

  // 5. Fetch FEC independent expenditures for the super PACs
  console.log("\n--- Fetching FEC independent expenditures ---");
  const superPacs = [
    { key: "pac_udp", committee_id: "C00798231", name: "United Democracy Project" },
    { key: "pac_dmfi", committee_id: "C00744946", name: "DMFI PAC" },
  ];

  for (const pac of superPacs) {
    const pacId = entityIds[pac.key];
    if (!pacId) continue;

    console.log(`\n  Fetching expenditures for ${pac.name}...`);
    let expenditures;
    try {
      expenditures = await fetchIndependentExpenditures(pac.committee_id, [2024, 2026]);
    } catch (err) {
      console.warn(`  FEC fetch failed for ${pac.name}: ${err.message}`);
      console.warn(`  (You may need to run this with a valid OPENFEC_API_KEY)`);
      continue;
    }
    console.log(`  Found ${expenditures.length} raw expenditure records`);

    // Aggregate by candidate
    const byCandidate = new Map();
    for (const ie of expenditures) {
      if (!ie.candidate_name) continue;
      const k = `${ie.candidate_id || ie.candidate_name}|${ie.support_oppose_indicator}`;
      const cur = byCandidate.get(k) || {
        candidate_id: ie.candidate_id,
        candidate_name: ie.candidate_name,
        candidate_office: ie.candidate_office,
        candidate_state: ie.candidate_office_state,
        candidate_district: ie.candidate_office_district,
        support_oppose: ie.support_oppose_indicator,
        total: 0,
        count: 0,
      };
      cur.total += Number(ie.expenditure_amount || 0);
      cur.count += 1;
      byCandidate.set(k, cur);
    }

    let created = 0;
    for (const agg of byCandidate.values()) {
      const candidateKey = agg.candidate_id
        ? `fec_candidate:${agg.candidate_id}`
        : `fec_candidate:${agg.candidate_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity({
        name: agg.candidate_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_candidate_id: agg.candidate_id, office: agg.candidate_office },
      });

      const relType = agg.support_oppose === "S" ? "advocated_for" : "opposed";
      const amt = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });

      await upsertRelationship({
        source_entity_id: pacId,
        target_entity_id: candidateId,
        relationship_type: relType,
        description: `${amt} in independent expenditures across ${agg.count} filings`,
        source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${pac.committee_id}`,
      });
      created++;
    }
    console.log(`  Created ${created} candidate links for ${pac.name}`);
  }

  console.log("\n=== Israel lobby sector ingestion complete ===");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
