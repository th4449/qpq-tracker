// scripts/ingest/seed-tech-ai.js
// Seeds the tech/AI sector into the QPQ Tracker database.
// Covers major tech PACs, trade associations, companies,
// key executives, and tech-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - Public reporting on tech industry lobbying
//
// Run:  node scripts/ingest/seed-tech-ai.js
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
// Seed data: Tech/AI PACs, companies, and trade groups
// =========================================================================

const TECH_AI_ENTITIES = [
  // PACs
  {
    name: "Google/Alphabet NetPAC",
    type: "pac",
    internal_key: "pac_google",
    description: "Alphabet/Google employee political action committee. One of the largest tech PACs, funding candidates on both sides of the aisle who sit on technology and commerce committees.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00428623" },
  },
  {
    name: "Meta Platforms PAC",
    type: "pac",
    internal_key: "pac_meta",
    description: "Meta Platforms (formerly Facebook) employee political action committee. Major donor to candidates involved in content moderation, privacy, and antitrust policy.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00502906" },
  },
  {
    name: "Microsoft PAC (MSPAC)",
    type: "pac",
    internal_key: "pac_microsoft",
    description: "Microsoft Corporation employee political action committee. Consistently one of the top tech industry PAC contributors, supporting candidates focused on AI, cybersecurity, and cloud policy.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00227546" },
  },
  {
    name: "Amazon PAC",
    type: "pac",
    internal_key: "pac_amazon",
    description: "Amazon.com employee political action committee. Active in supporting candidates involved in e-commerce regulation, labor policy, and cloud computing.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00360354" },
  },
  {
    name: "Apple PAC",
    type: "pac",
    internal_key: "pac_apple",
    description: "Apple Inc. employee political action committee. Contributes to candidates involved in antitrust, App Store regulation, and privacy legislation.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00486738" },
  },
  {
    name: "Intel PAC",
    type: "pac",
    internal_key: "pac_intel",
    description: "Intel Corporation employee political action committee. One of the longest-running tech PACs, supporting candidates focused on semiconductor policy, CHIPS Act funding, and export controls.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00095562" },
  },
  {
    name: "Nvidia PAC",
    type: "pac",
    internal_key: "pac_nvidia",
    description: "Nvidia Corporation employee political action committee. Growing in influence alongside Nvidia's dominance in AI chips and GPU computing.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00601534" },
  },
  {
    name: "Internet Association PAC (CCIA)",
    type: "pac",
    internal_key: "pac_ccia",
    description: "Political action committee formerly of the Internet Association, now operating under the Computer & Communications Industry Association (CCIA). Supports candidates favorable to internet platform interests.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00566851" },
  },
  {
    name: "TechNet PAC",
    type: "pac",
    internal_key: "pac_technet",
    description: "TechNet bipartisan network political action committee. Supports candidates from both parties who advocate for innovation-friendly policies.",
    sectors: ["tech_ai"],
    metadata: { fec_id: "C00390682" },
  },

  // Trade associations / lobbying organizations
  {
    name: "Computer & Communications Industry Association (CCIA)",
    type: "organization",
    internal_key: "org_ccia",
    description: "Trade association representing major tech companies including Google, Amazon, and Meta. Lobbies on antitrust, AI regulation, and content moderation policy. Absorbed the Internet Association in 2022.",
    sectors: ["tech_ai"],
    metadata: { ein: "520846896" },
  },
  {
    name: "Information Technology Industry Council (ITI)",
    type: "organization",
    internal_key: "org_iti",
    description: "Trade association representing over 80 global tech companies. Lobbies on AI policy, data privacy, export controls, and international technology standards.",
    sectors: ["tech_ai"],
    metadata: { ein: "530241202" },
  },
  {
    name: "TechNet",
    type: "organization",
    internal_key: "org_technet",
    description: "Bipartisan network of technology CEOs and senior executives that lobbies on innovation policy, workforce development, and regulatory frameworks for emerging technologies.",
    sectors: ["tech_ai"],
    metadata: { ein: "522178656" },
  },
  {
    name: "BSA | The Software Alliance",
    type: "organization",
    internal_key: "org_bsa",
    description: "Trade association representing major software companies including Microsoft, Adobe, and Oracle. Lobbies on intellectual property, cybersecurity, and AI governance policy.",
    sectors: ["tech_ai"],
    metadata: { ein: "521953082" },
  },

  // Major tech companies (parent corporations)
  {
    name: "Alphabet/Google",
    type: "organization",
    internal_key: "org_google",
    description: "Largest internet company by market capitalization. Revenue of $307 billion (2023). Dominant in search, digital advertising, AI (Gemini), and cloud computing. Facing multiple antitrust actions.",
    sectors: ["tech_ai"],
    metadata: { ticker: "GOOGL", ein: "611767919" },
  },
  {
    name: "Meta Platforms",
    type: "organization",
    internal_key: "org_meta",
    description: "Social media conglomerate operating Facebook, Instagram, and WhatsApp. Revenue of $135 billion (2023). Major investments in VR/AR (Reality Labs) and AI. Central to debates over content moderation and children's online safety.",
    sectors: ["tech_ai"],
    metadata: { ticker: "META", ein: "201665019" },
  },
  {
    name: "Microsoft",
    type: "organization",
    internal_key: "org_microsoft",
    description: "Enterprise software and cloud computing giant. Revenue of $212 billion (2023). Operates Azure cloud platform and has a major partnership with OpenAI, driving enterprise AI adoption.",
    sectors: ["tech_ai"],
    metadata: { ticker: "MSFT", ein: "911144442" },
  },
  {
    name: "Amazon",
    type: "organization",
    internal_key: "org_amazon",
    description: "E-commerce and cloud computing leader. Revenue of $575 billion (2023). Operates AWS, the world's largest cloud platform, with growing AI services. Subject to antitrust scrutiny and labor policy debates.",
    sectors: ["tech_ai"],
    metadata: { ticker: "AMZN", ein: "911646860" },
  },
  {
    name: "Apple",
    type: "organization",
    internal_key: "org_apple",
    description: "Consumer electronics and services giant. Revenue of $383 billion (2023). Facing antitrust battles over App Store policies and payment systems. Major advocate for user privacy as a competitive differentiator.",
    sectors: ["tech_ai"],
    metadata: { ticker: "AAPL", ein: "942404110" },
  },

  // Key individuals
  {
    name: "Sundar Pichai",
    type: "person",
    internal_key: "person_sundar_pichai",
    description: "CEO of Alphabet and Google since 2015/2019. Advocates for AI self-regulation and voluntary industry commitments. Has testified before Congress on antitrust and data privacy concerns.",
    sectors: ["tech_ai"],
  },
  {
    name: "Mark Zuckerberg",
    type: "person",
    internal_key: "person_mark_zuckerberg",
    description: "CEO and controlling shareholder of Meta Platforms. Major lobbyist against content moderation laws and online safety regulations. Has pivoted company toward AI and the metaverse.",
    sectors: ["tech_ai"],
  },
  {
    name: "Satya Nadella",
    type: "person",
    internal_key: "person_satya_nadella",
    description: "CEO of Microsoft since 2014. Leading the enterprise AI push through a multi-billion dollar partnership with OpenAI and integration of AI across Microsoft products.",
    sectors: ["tech_ai"],
  },
  {
    name: "Tim Cook",
    type: "person",
    internal_key: "person_tim_cook",
    description: "CEO of Apple since 2011. Fights antitrust regulation and App Store legislation while positioning Apple as a champion of user privacy. Has expanded Apple's services revenue.",
    sectors: ["tech_ai"],
  },

  // Industry node for the sector
  {
    name: "Tech and AI industry",
    type: "industry",
    internal_key: "industry_tech_ai",
    description: "The network of technology companies, trade associations, PACs, and individual donors that lobby to shape AI regulation, data privacy laws, antitrust enforcement, and content moderation policy.",
    sectors: ["tech_ai"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_google", target: "org_google", type: "instrument_of", description: "Google/Alphabet NetPAC is the political arm of Alphabet/Google" },
  { source: "pac_meta", target: "org_meta", type: "instrument_of", description: "Meta Platforms PAC is the political arm of Meta Platforms" },
  { source: "pac_microsoft", target: "org_microsoft", type: "instrument_of", description: "Microsoft PAC is the political arm of Microsoft" },
  { source: "pac_amazon", target: "org_amazon", type: "instrument_of", description: "Amazon PAC is the political arm of Amazon" },
  { source: "pac_apple", target: "org_apple", type: "instrument_of", description: "Apple PAC is the political arm of Apple" },
  { source: "pac_intel", target: "industry_tech_ai", type: "instrument_of", description: "Intel PAC supports candidates favorable to semiconductor and AI chip interests" },
  { source: "pac_nvidia", target: "industry_tech_ai", type: "instrument_of", description: "Nvidia PAC supports candidates favorable to AI computing and GPU policy" },
  { source: "pac_ccia", target: "org_ccia", type: "instrument_of", description: "CCIA PAC is the political arm of the Computer & Communications Industry Association" },
  { source: "pac_technet", target: "org_technet", type: "instrument_of", description: "TechNet PAC is the political arm of the TechNet executive network" },

  // Executive-to-company links
  { source: "person_sundar_pichai", target: "org_google", type: "worked_for", description: "CEO of Alphabet and Google" },
  { source: "person_mark_zuckerberg", target: "org_meta", type: "worked_for", description: "CEO and controlling shareholder of Meta Platforms" },
  { source: "person_satya_nadella", target: "org_microsoft", type: "worked_for", description: "CEO of Microsoft" },
  { source: "person_tim_cook", target: "org_apple", type: "worked_for", description: "CEO of Apple" },

  // Trade association-to-industry links
  { source: "org_ccia", target: "industry_tech_ai", type: "instrument_of", description: "CCIA is a leading trade association for the internet and tech industry" },
  { source: "org_iti", target: "industry_tech_ai", type: "instrument_of", description: "ITI represents global tech companies on AI, privacy, and export control policy" },
  { source: "org_technet", target: "industry_tech_ai", type: "instrument_of", description: "TechNet is a bipartisan CEO network lobbying for innovation-friendly policy" },
  { source: "org_bsa", target: "industry_tech_ai", type: "instrument_of", description: "BSA represents software companies on IP, cybersecurity, and AI governance" },

  // Company-to-industry links
  { source: "org_google", target: "industry_tech_ai", type: "part_of_coalition_with", description: "Alphabet/Google is the largest internet company and a leading member of CCIA and ITI" },
  { source: "org_meta", target: "industry_tech_ai", type: "part_of_coalition_with", description: "Meta Platforms is a leading social media and AI company" },
  { source: "org_microsoft", target: "industry_tech_ai", type: "part_of_coalition_with", description: "Microsoft is the largest enterprise software and cloud company, leading AI investment through OpenAI" },
  { source: "org_amazon", target: "industry_tech_ai", type: "part_of_coalition_with", description: "Amazon operates the largest cloud platform (AWS) and is a major AI services provider" },
  { source: "org_apple", target: "industry_tech_ai", type: "part_of_coalition_with", description: "Apple is the largest consumer electronics company, central to antitrust and privacy debates" },
];

// Tech/AI-related policy outcomes
const TECH_AI_POLICY_OUTCOMES = [
  {
    title: "American Innovation and Choice Online Act (S.2992, 117th Congress)",
    description: "Bipartisan antitrust bill targeting dominant technology platforms, prohibiting self-preferencing on platforms with over 50 million US users. Passed the Senate Judiciary Committee but never received a floor vote despite bipartisan support, after intense tech industry lobbying.",
    type: "legislation",
    date: "2022-01-20",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/117th-congress/senate-bill/2992",
    bill_slug: "AICOA-S2992-117",
  },
  {
    title: "Kids Online Safety Act (S.1409, 118th Congress)",
    description: "Bipartisan bill establishing a duty of care for online platforms to protect minors from harmful content. Requires platforms to provide safeguards and parental controls. Passed the Senate with overwhelming bipartisan support in July 2024.",
    type: "legislation",
    date: "2024-07-30",
    status: "passed",
    official_url: "https://www.congress.gov/bill/118th-congress/senate-bill/1409",
    bill_slug: "KOSA-S1409-118",
  },
  {
    title: "Executive Order on Safe, Secure, and Trustworthy AI (EO 14110)",
    description: "Biden administration executive order establishing safety standards for AI development, requiring companies to share safety test results with the government, directing agencies to develop AI guidelines, and promoting responsible AI innovation. Tech industry largely supported voluntary commitments over binding regulation.",
    type: "executive_order",
    date: "2023-10-30",
    status: "enacted",
    official_url: "https://www.whitehouse.gov/briefing-room/presidential-actions/2023/10/30/executive-order-on-the-safe-secure-and-trustworthy-development-and-use-of-artificial-intelligence/",
    bill_slug: "EO-AI-SAFETY-2023",
  },
  {
    title: "Protecting Americans from Foreign Adversary Controlled Applications Act (TikTok Divest-or-Ban)",
    description: "Bipartisan legislation forcing ByteDance to divest TikTok's US operations within 270 days or face a nationwide ban. Signed into law as part of the Ukraine/Israel aid package in April 2024. Supported by major US tech competitors.",
    type: "legislation",
    date: "2024-04-24",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/7521",
    bill_slug: "TIKTOK-BAN-2024",
  },
  {
    title: "American Privacy Rights Act (H.R.8818, 118th Congress)",
    description: "Comprehensive federal data privacy bill establishing nationwide data privacy standards, giving consumers the right to access, correct, and delete personal data, and creating a private right of action. Advanced through the House Energy and Commerce Committee but stalled amid industry opposition.",
    type: "legislation",
    date: "2024-04-07",
    status: "introduced",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/8818",
    bill_slug: "APRA-HR8818-118",
  },
  {
    title: "FTC Antitrust Cases Against Tech Monopolies (Google Search, Meta/Within)",
    description: "Federal Trade Commission antitrust enforcement actions targeting tech monopolies, including the DOJ/FTC case against Google's search monopoly and the FTC's challenge to Meta's acquisition of Within. Represents a new era of aggressive tech antitrust enforcement.",
    type: "enforcement",
    date: "2023-09-12",
    status: "pending",
    official_url: "https://www.ftc.gov/legal-library/browse/cases-proceedings",
    bill_slug: "FTC-TECH-ANTITRUST-2023",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_tech_ai", outcome: "AICOA-S2992-117", type: "advocated_against", description: "Tech industry mounted a massive lobbying campaign against the American Innovation and Choice Online Act, which targeted dominant platform self-preferencing" },
  { entity: "industry_tech_ai", outcome: "KOSA-S1409-118", type: "advocated_against", description: "Tech industry opposed the Kids Online Safety Act, arguing it would lead to censorship and age verification mandates" },
  { entity: "industry_tech_ai", outcome: "EO-AI-SAFETY-2023", type: "advocated_for", description: "Tech industry supported voluntary AI commitments and the executive order framework over binding legislation" },
  { entity: "org_google", outcome: "TIKTOK-BAN-2024", type: "advocated_for", description: "Google, as a major TikTok competitor in digital advertising and short-form video, supported the divest-or-ban legislation" },
  { entity: "industry_tech_ai", outcome: "APRA-HR8818-118", type: "advocated_against", description: "Tech industry opposed the American Privacy Rights Act, lobbying against private right of action and preemption provisions" },
  { entity: "org_google", outcome: "FTC-TECH-ANTITRUST-2023", type: "is_target_of", description: "Google is the primary target of the DOJ antitrust case over search monopoly practices" },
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

// Fetch PAC contributions to candidates (Schedule B disbursements to candidates)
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
  console.log("=== Tech/AI Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of TECH_AI_ENTITIES) {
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
  for (const po of TECH_AI_POLICY_OUTCOMES) {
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
      relationship_type: link.type,
      description: link.description,
    });
    console.log(`  ${link.entity} -> ${link.outcome}`);
  }

  // 5. Fetch FEC PAC contributions to candidates
  console.log("\n--- Fetching FEC PAC contributions ---");
  const cycles = [2022, 2024];
  const pacKeys = [
    "pac_google", "pac_meta", "pac_microsoft", "pac_amazon",
    "pac_apple", "pac_intel", "pac_nvidia", "pac_ccia", "pac_technet",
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

    // Create candidate entities and donation relationships (top 20)
    const sorted = Array.from(byRecipient.values()).sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 20);

    for (const agg of top) {
      if (agg.total < 1000) continue; // skip tiny amounts

      const candidateKey = agg.recipient_committee_id
        ? `fec_candidate_cmte:${agg.recipient_committee_id}`
        : `fec_candidate:${agg.recipient_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity({
        name: agg.recipient_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_committee_id: agg.recipient_committee_id },
        sectors: ["tech_ai"],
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
    title: "OpenSecrets: Internet Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=B13",
    publication: "OpenSecrets",
    type: "database",
  });
  await upsertSource({
    title: "FEC PAC Disbursement Data",
    url: "https://www.fec.gov/data/disbursements/",
    publication: "Federal Election Commission",
    type: "database",
  });
  await upsertSource({
    title: "TechNet Annual Lobbying Report",
    url: "https://www.opensecrets.org/orgs/technet/lobbying?id=D000069414",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${TECH_AI_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${TECH_AI_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
