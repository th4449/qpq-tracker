// scripts/ingest/seed-defense.js
// Seeds the defense/military-industrial sector into the QPQ Tracker database.
// Covers major defense contractor PACs, trade associations, companies,
// key executives, and defense-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution filings (via openFEC API)
//   - OpenSecrets defense industry profiles
//   - Public contract award data
//
// Run:  node scripts/ingest/seed-defense.js
//
// Requires: OPENFEC_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship, upsertOutcome,
  upsertSource,
  classifyEntityByName,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

// =========================================================================
// Seed data: Defense PACs, companies, and trade groups
// =========================================================================

const DEFENSE_ENTITIES = [
  // PACs
  {
    name: "Lockheed Martin Employees PAC",
    type: "pac",
    internal_key: "pac_lockheed",
    description: "Political action committee of Lockheed Martin employees. Consistently the largest defense contractor PAC, contributing millions per cycle to members of the Armed Services and Appropriations committees.",
    sectors: ["defense"],
    metadata: { fec_id: "C00303024" },
  },
  {
    name: "Raytheon Company PAC (RTX)",
    type: "pac",
    internal_key: "pac_raytheon",
    description: "Political action committee of RTX (formerly Raytheon Technologies) employees. Major contributor to defense-related committee members.",
    sectors: ["defense"],
    metadata: { fec_id: "C00109017" },
  },
  {
    name: "Northrop Grumman Corporation PAC (ENGPAC)",
    type: "pac",
    internal_key: "pac_northrop",
    description: "Northrop Grumman employee PAC. Maker of the B-21 Raider bomber and major defense electronics systems.",
    sectors: ["defense"],
    metadata: { fec_id: "C00078451" },
  },
  {
    name: "Boeing Company PAC",
    type: "pac",
    internal_key: "pac_boeing",
    description: "Boeing employee political action committee. Major defense and aerospace contractor PAC contributing to congressional defense hawks.",
    sectors: ["defense"],
    metadata: { fec_id: "C00142711" },
  },
  {
    name: "General Dynamics Corporation PAC",
    type: "pac",
    internal_key: "pac_general_dynamics",
    description: "General Dynamics employee PAC. Maker of submarines, combat vehicles, and communications systems.",
    sectors: ["defense"],
    metadata: { fec_id: "C00148080" },
  },
  {
    name: "L3Harris Technologies PAC",
    type: "pac",
    internal_key: "pac_l3harris",
    description: "L3Harris Technologies employee PAC. Major defense electronics and communications systems contractor.",
    sectors: ["defense"],
    metadata: { fec_id: "C00347757" },
  },
  {
    name: "BAE Systems PAC",
    type: "pac",
    internal_key: "pac_bae",
    description: "BAE Systems US subsidiary employee PAC. UK-based defense contractor with major US operations in combat vehicles and electronics.",
    sectors: ["defense"],
    metadata: { fec_id: "C00388587" },
  },
  {
    name: "Huntington Ingalls Industries PAC",
    type: "pac",
    internal_key: "pac_hii",
    description: "Huntington Ingalls Industries employee PAC. Largest military shipbuilder in the US, sole builder of nuclear aircraft carriers.",
    sectors: ["defense"],
    metadata: { fec_id: "C00497289" },
  },
  {
    name: "Leidos PAC",
    type: "pac",
    internal_key: "pac_leidos",
    description: "Leidos employee PAC. Major defense IT services and solutions contractor.",
    sectors: ["defense"],
    metadata: { fec_id: "C00375501" },
  },

  // Trade associations
  {
    name: "Aerospace Industries Association",
    type: "organization",
    internal_key: "org_aia",
    description: "Trade association representing major aerospace and defense manufacturers. Lobbies for defense spending increases and export controls reform.",
    sectors: ["defense"],
    metadata: { ein: "530237137" },
  },
  {
    name: "National Defense Industrial Association",
    type: "organization",
    internal_key: "org_ndia",
    description: "Trade association representing defense and national security companies. Hosts major industry conferences and advocates for defense acquisition reform.",
    sectors: ["defense"],
    metadata: { ein: "530245685" },
  },

  // Major defense companies (parent corporations)
  {
    name: "Lockheed Martin Corporation",
    type: "organization",
    internal_key: "org_lockheed",
    description: "Largest defense contractor in the world by revenue ($67.6 billion in 2023). Maker of the F-35 Joint Strike Fighter, C-130 Hercules, and missile defense systems. Received $46 billion in DoD contracts in FY2023.",
    sectors: ["defense"],
    metadata: { ticker: "LMT", ein: "521893632" },
  },
  {
    name: "RTX Corporation (Raytheon)",
    type: "organization",
    internal_key: "org_raytheon",
    description: "Second-largest defense contractor ($68.9 billion revenue in 2023). Formed from the 2020 merger of Raytheon and United Technologies. Maker of Patriot and THAAD missile systems, Pratt & Whitney engines.",
    sectors: ["defense"],
    metadata: { ticker: "RTX", ein: "061397655" },
  },
  {
    name: "Northrop Grumman Corporation",
    type: "organization",
    internal_key: "org_northrop",
    description: "Third-largest defense contractor ($39.3 billion revenue in 2023). Builder of the B-21 Raider stealth bomber, Global Hawk drone, and James Webb Space Telescope.",
    sectors: ["defense"],
    metadata: { ticker: "NOC", ein: "800075693" },
  },
  {
    name: "Boeing Defense, Space & Security",
    type: "organization",
    internal_key: "org_boeing",
    description: "Defense division of the Boeing Company ($55.8 billion total revenue in 2023). Builds the F/A-18, KC-46 tanker, Apache helicopter, and satellite systems.",
    sectors: ["defense"],
    metadata: { ticker: "BA", ein: "910425694" },
  },
  {
    name: "General Dynamics Corporation",
    type: "organization",
    internal_key: "org_general_dynamics",
    description: "Fourth-largest defense contractor ($42.3 billion revenue in 2023). Builds Virginia-class submarines, Abrams tanks, and Gulfstream business jets.",
    sectors: ["defense"],
    metadata: { ticker: "GD", ein: "130601250" },
  },

  // Key individuals
  {
    name: "James Taiclet",
    type: "person",
    internal_key: "person_taiclet",
    description: "Chairman and CEO of Lockheed Martin since 2020. Has led the F-35 program through its full-rate production decision and expanded 5G.MIL and hypersonics initiatives.",
    sectors: ["defense"],
  },
  {
    name: "Gregory Hayes",
    type: "person",
    internal_key: "person_hayes",
    description: "Chairman and CEO of RTX Corporation (Raytheon). Oversaw the Raytheon-United Technologies merger and RTX's expansion of missile defense production for Ukraine.",
    sectors: ["defense"],
  },
  {
    name: "Lloyd Austin",
    type: "person",
    internal_key: "person_austin",
    description: "US Secretary of Defense (2021-2025). Former four-star Army general who served on the board of RTX (Raytheon) before his appointment. First Black Secretary of Defense.",
    sectors: ["defense"],
  },

  // Industry node for the sector
  {
    name: "Defense industry",
    type: "industry",
    internal_key: "industry_defense",
    description: "The network of defense contractors, weapons manufacturers, trade associations, PACs, and former officials that lobby for increased military spending and influence defense procurement decisions.",
    sectors: ["defense"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_lockheed", target: "org_lockheed", type: "instrument_of", description: "Lockheed Martin PAC is the political arm of Lockheed Martin Corporation" },
  { source: "pac_raytheon", target: "org_raytheon", type: "instrument_of", description: "RTX PAC is the political arm of RTX Corporation (Raytheon)" },
  { source: "pac_northrop", target: "org_northrop", type: "instrument_of", description: "Northrop Grumman PAC is the political arm of Northrop Grumman Corporation" },
  { source: "pac_boeing", target: "org_boeing", type: "instrument_of", description: "Boeing PAC is the political arm of Boeing" },
  { source: "pac_general_dynamics", target: "org_general_dynamics", type: "instrument_of", description: "General Dynamics PAC is the political arm of General Dynamics Corporation" },

  // Executive-to-company links
  { source: "person_taiclet", target: "org_lockheed", type: "worked_for", description: "Chairman and CEO of Lockheed Martin since 2020" },
  { source: "person_hayes", target: "org_raytheon", type: "worked_for", description: "Chairman and CEO of RTX Corporation" },
  { source: "person_austin", target: "org_raytheon", type: "worked_for", description: "Board member of Raytheon (now RTX) before appointment as Secretary of Defense (revolving door)" },

  // Trade association-to-industry links
  { source: "org_aia", target: "industry_defense", type: "instrument_of", description: "AIA is the flagship trade association for aerospace and defense manufacturers" },
  { source: "org_ndia", target: "industry_defense", type: "instrument_of", description: "NDIA represents defense companies in acquisition and policy advocacy" },

  // Company-to-industry links
  { source: "org_lockheed", target: "industry_defense", type: "part_of_coalition_with", description: "Lockheed Martin is the world's largest defense contractor" },
  { source: "org_raytheon", target: "industry_defense", type: "part_of_coalition_with", description: "RTX (Raytheon) is the second-largest US defense contractor" },
  { source: "org_northrop", target: "industry_defense", type: "part_of_coalition_with", description: "Northrop Grumman is the third-largest US defense contractor" },
  { source: "org_boeing", target: "industry_defense", type: "part_of_coalition_with", description: "Boeing is a top-five defense contractor" },
  { source: "org_general_dynamics", target: "industry_defense", type: "part_of_coalition_with", description: "General Dynamics is the fourth-largest US defense contractor" },
];

// Defense-related policy outcomes
const DEFENSE_POLICY_OUTCOMES = [
  {
    title: "National Defense Authorization Act FY2024 (H.R.2670)",
    description: "Authorized $886.3 billion in defense spending for fiscal year 2024, a 3% increase over FY2023. Included pay raises, F-35 procurement, submarine construction, and Ukraine aid provisions.",
    type: "legislation",
    date: "2023-12-22",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/2670",
    bill_slug: "HR-2670-118",
  },
  {
    title: "National Defense Authorization Act FY2025 (S.4638)",
    description: "Authorized $895.2 billion in defense spending for fiscal year 2025. Included provisions for B-21 bomber production, Virginia-class submarine acceleration, and Pacific deterrence funding.",
    type: "legislation",
    date: "2024-12-23",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/118th-congress/senate-bill/4638",
    bill_slug: "S-4638-118",
  },
  {
    title: "Ukraine Security Supplemental (H.R.8035)",
    description: "Emergency supplemental providing $60.8 billion for Ukraine, including $13.8 billion for procurement of new US weapons systems to replace equipment sent to Ukraine. Major boost for defense contractors.",
    type: "legislation",
    date: "2024-04-24",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/8035",
    bill_slug: "HR-8035-118",
  },
  {
    title: "F-35 Full-Rate Production Decision",
    description: "DoD approved full-rate production of the F-35 Joint Strike Fighter in March 2024, ending a 6-year testing delay. Lockheed Martin's largest program at $1.7 trillion lifecycle cost, the most expensive weapons system in history.",
    type: "executive_action",
    date: "2024-03-07",
    status: "enacted",
    official_url: "https://www.defense.gov/News/Releases/",
    bill_slug: "DOD-F35-FRP-2024",
  },
  {
    title: "AUKUS Submarine Agreement Implementation",
    description: "Trilateral security pact between the US, UK, and Australia to provide nuclear-powered submarine technology to Australia. Involves General Dynamics and Huntington Ingalls shipyards with an estimated $368 billion program cost.",
    type: "executive_action",
    date: "2023-03-13",
    status: "enacted",
    official_url: "https://www.whitehouse.gov/briefing-room/statements-releases/2023/03/13/joint-leaders-statement-on-aukus/",
    bill_slug: "EXEC-AUKUS-2023",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_defense", outcome: "HR-2670-118", description: "NDAA is the annual must-pass authorization bill that sets defense spending levels and procurement priorities" },
  { entity: "industry_defense", outcome: "S-4638-118", description: "FY2025 NDAA continued record defense spending growth" },
  { entity: "industry_defense", outcome: "HR-8035-118", description: "Ukraine supplemental was a major revenue source for defense contractors replacing donated equipment" },
  { entity: "org_lockheed", outcome: "DOD-F35-FRP-2024", description: "Lockheed Martin is the prime contractor for the F-35 program" },
  { entity: "org_general_dynamics", outcome: "EXEC-AUKUS-2023", description: "General Dynamics Electric Boat is the primary submarine builder for AUKUS" },
];

// =========================================================================
// FEC API helpers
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
    if (r.status === 429) {
      console.warn("  FEC rate limited — waiting 60 seconds...");
      await sleep(60000);
      return fec(path, params);
    }
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(500);
  return r.json();
}

async function fetchPacContributions(committeeId, cycles, maxPages = 3) {
  const all = [];
  for (const cycle of cycles) {
    for (let page = 1; page <= maxPages; page++) {
      const data = await fec("/schedules/schedule_b/", {
        committee_id: committeeId,
        two_year_transaction_period: cycle,
        // Only political giving. Without this filter every vendor payment on
        // Schedule B (merch, subscriptions, bank fees) became a donated_to edge.
        disbursement_purpose_category: "CONTRIBUTIONS",
        per_page: 100,
        page,
        sort: "-disbursement_amount",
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
  console.log("=== Defense Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of DEFENSE_ENTITIES) {
    const id = await upsertEntity(e);
    console.log(`  ${e.type}: ${e.name} -> ${id}`);
  }

  // 2. Create structural relationships
  console.log("\n--- Creating structural relationships ---");
  for (const rel of STRUCTURAL_RELATIONSHIPS) {
    const sourceId = await findEntityIdByKey(rel.source);
    const targetId = await findEntityIdByKey(rel.target);
    if (!sourceId || !targetId) {
      console.warn(`  Missing entity for relationship: ${rel.source} -> ${rel.target}`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: sourceId,
      target_entity_id: targetId,
      relationship_type: rel.type,
      description: rel.description,
    });
    console.log(`  ${rel.source} -[${rel.type}]-> ${rel.target}`);
  }

  // 3. Create policy outcomes
  console.log("\n--- Creating policy outcomes ---");
  for (const po of DEFENSE_POLICY_OUTCOMES) {
    await upsertOutcome(po);
    console.log(`  ${po.bill_slug}: ${po.title}`);
  }

  // 4. Create priority bill links
  console.log("\n--- Creating priority bill links ---");
  for (const link of PRIORITY_BILL_LINKS) {
    const entityId = await findEntityIdByKey(link.entity);
    const { data: outcome } = await supabase
      .from("policy_outcomes")
      .select("id")
      .filter("metadata->>bill_slug", "eq", link.outcome)
      .maybeSingle();
    if (!entityId || !outcome) {
      console.warn(`  Missing entity/outcome for ${link.entity} -> ${link.outcome}`);
      continue;
    }
    await upsertRelationship({
      source_entity_id: entityId,
      target_outcome_id: outcome.id,
      relationship_type: "advocated_for",
      description: link.description,
    });
    console.log(`  ${link.entity} -> ${link.outcome}`);
  }

  // 5. Fetch FEC PAC contributions
  console.log("\n--- Fetching FEC PAC contributions ---");
  const cycles = [2022, 2024];
  const pacKeys = [
    "pac_lockheed", "pac_raytheon", "pac_northrop", "pac_boeing",
    "pac_general_dynamics", "pac_l3harris", "pac_bae", "pac_hii", "pac_leidos",
  ];

  let totalContribs = 0;
  for (const pacKey of pacKeys) {
    const { data: pacEntity } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .filter("external_ids->>internal_key", "eq", pacKey)
      .maybeSingle();
    if (!pacEntity) continue;

    const fecId = pacEntity.metadata?.fec_id;
    if (!fecId) continue;

    console.log(`\n  ${pacEntity.name} (${fecId}):`);
    const contributions = await fetchPacContributions(fecId, cycles);
    console.log(`    Raw contributions fetched: ${contributions.length}`);

    // Aggregate by recipient
    const byRecipient = new Map();
    for (const c of contributions) {
      if (!c.recipient_name) continue;
      const k = c.recipient_committee_id || c.recipient_name;
      const cur = byRecipient.get(k) || {
        recipient_name: c.recipient_name,
        recipient_committee_id: c.recipient_committee_id,
        total: 0,
        count: 0,
      };
      cur.total += Number(c.disbursement_amount || 0);
      cur.count += 1;
      byRecipient.set(k, cur);
    }

    const sorted = Array.from(byRecipient.values()).sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 20);

    for (const agg of top) {
      if (agg.total < 1000) continue;

      const candidateKey = agg.recipient_committee_id
        ? `fec_candidate_cmte:${agg.recipient_committee_id}`
        : `fec_candidate:${agg.recipient_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity({
        name: agg.recipient_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_committee_id: agg.recipient_committee_id },
        sectors: ["defense"],
      });

      const amt = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });
      await upsertRelationship({
        source_entity_id: pacEntity.id,
        target_entity_id: candidateId,
        relationship_type: "donated_to",
        description: `${amt} across ${agg.count} contributions (${cycles.join(", ")} cycles)`,
        source_url: `https://www.fec.gov/data/disbursements/?committee_id=${fecId}`,
      });
      totalContribs++;
    }
    console.log(`    Top recipients linked: ${top.length}`);
  }

  // 6. Source citations
  console.log("\n--- Creating source citations ---");
  await upsertSource({
    title: "OpenSecrets: Defense Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=D",
    publication: "OpenSecrets (Center for Responsive Politics)",
    type: "database",
  });
  await upsertSource({
    title: "FEC PAC Disbursement Data - Defense Contractors",
    url: "https://www.fec.gov/data/disbursements/",
    publication: "Federal Election Commission",
    type: "database",
  });
  await upsertSource({
    title: "USASpending.gov - Top Defense Contractors",
    url: "https://www.usaspending.gov/",
    publication: "US Treasury / Bureau of the Fiscal Service",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${DEFENSE_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${DEFENSE_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
