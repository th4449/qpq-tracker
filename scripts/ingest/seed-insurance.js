// scripts/ingest/seed-insurance.js
// Seeds the insurance sector into the QPQ Tracker database.
// Covers major health/property/life insurance PACs, trade associations,
// companies, key executives, and insurance-related policy outcomes.
//
// Data sources:
//   - FEC PAC contribution and independent expenditure filings (via openFEC API)
//   - OpenSecrets industry profiles
//   - Public reporting on insurance industry lobbying
//
// Run:  node scripts/ingest/seed-insurance.js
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
// Seed data: Insurance PACs, companies, and trade groups
// =========================================================================

const INSURANCE_ENTITIES = [
  // PACs
  {
    name: "UnitedHealth Group PAC",
    type: "pac",
    internal_key: "pac_unitedhealth",
    description: "UnitedHealth Group political action committee. PAC of the largest US health insurer, funding candidates on health policy and finance committees.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00433557" },
  },
  {
    name: "Cigna PAC (now The Cigna Group)",
    type: "pac",
    internal_key: "pac_cigna",
    description: "The Cigna Group political action committee. Major health insurer and pharmacy benefit manager PAC supporting candidates involved in healthcare policy.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00214155" },
  },
  {
    name: "Blue Cross Blue Shield Association PAC (BCBSA PAC)",
    type: "pac",
    internal_key: "pac_bcbsa",
    description: "Blue Cross Blue Shield Association political action committee. Represents the federation of 34 independent BCBS companies covering over 115 million Americans.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00073544" },
  },
  {
    name: "Aetna PAC (now CVS Health)",
    type: "pac",
    internal_key: "pac_aetna",
    description: "Aetna political action committee, now part of CVS Health. Supports candidates involved in health insurance regulation and Medicare policy.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00105080" },
  },
  {
    name: "Humana PAC",
    type: "pac",
    internal_key: "pac_humana",
    description: "Humana political action committee. PAC of a dominant Medicare Advantage insurer, active in supporting candidates on Medicare and senior health policy.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00144766" },
  },
  {
    name: "AHIP PAC (America's Health Insurance Plans)",
    type: "pac",
    internal_key: "pac_ahip",
    description: "America's Health Insurance Plans political action committee. PAC of the primary trade association for health insurers.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00381079" },
  },
  {
    name: "National Association of Insurance Commissioners PAC (NAIC)",
    type: "pac",
    internal_key: "pac_naic",
    description: "National Association of Insurance Commissioners political action committee. Represents state-level insurance regulators.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00255836" },
  },
  {
    name: "MetLife PAC",
    type: "pac",
    internal_key: "pac_metlife",
    description: "MetLife political action committee. PAC of one of the largest life insurance and employee benefits companies in the US.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00095422" },
  },
  {
    name: "Property Casualty Insurers Association PAC (PCI)",
    type: "pac",
    internal_key: "pac_pci",
    description: "Property Casualty Insurers Association political action committee. Supports candidates involved in property/casualty insurance regulation and disaster policy.",
    sectors: ["insurance"],
    metadata: { fec_id: "C00367573" },
  },

  // Trade associations / lobbying organizations
  {
    name: "America's Health Insurance Plans (AHIP)",
    type: "organization",
    internal_key: "org_ahip",
    description: "Primary trade group for health insurers. Lobbies on ACA marketplace rules, Medicaid managed care, and PBM regulation. Represents the majority of US health insurance companies.",
    sectors: ["insurance"],
    metadata: {},
  },
  {
    name: "National Association of Mutual Insurance Companies (NAMIC)",
    type: "organization",
    internal_key: "org_namic",
    description: "Trade association lobbying on property/casualty regulation, climate risk, and federal backstop programs. Represents mutual insurance companies across the US.",
    sectors: ["insurance"],
    metadata: {},
  },
  {
    name: "American Council of Life Insurers (ACLI)",
    type: "organization",
    internal_key: "org_acli",
    description: "Trade association lobbying on retirement policy, annuity regulation, and the DOL fiduciary rule. Represents life insurance companies and financial services firms.",
    sectors: ["insurance"],
    metadata: {},
  },

  // Major insurance companies (parent corporations)
  {
    name: "UnitedHealth Group",
    type: "organization",
    internal_key: "org_unitedhealth",
    description: "Largest health insurer in the US. $372B revenue (2023). Operates UnitedHealthcare (insurance) and Optum (health services, PBM, data analytics). Under DOJ antitrust scrutiny for vertical integration.",
    sectors: ["insurance"],
    metadata: { ticker: "UNH" },
  },
  {
    name: "Cigna Group (now includes Express Scripts PBM)",
    type: "organization",
    internal_key: "org_cigna",
    description: "Major health insurer and pharmacy benefit manager. $195B revenue (2023). Merged with Express Scripts in 2018, creating vertically integrated insurance-PBM conglomerate.",
    sectors: ["insurance"],
    metadata: { ticker: "CI" },
  },
  {
    name: "CVS Health (Aetna parent)",
    type: "organization",
    internal_key: "org_cvs_health",
    description: "Vertically integrated healthcare company. $357B revenue (2023). Owns Aetna (insurance), CVS Pharmacy (retail), and Caremark (PBM). One of the largest companies in the US by revenue.",
    sectors: ["insurance"],
    metadata: { ticker: "CVS" },
  },
  {
    name: "Humana",
    type: "organization",
    internal_key: "org_humana",
    description: "Dominant Medicare Advantage insurer. $106B revenue (2023). Largest share of Medicare Advantage enrollment in the US. Also operates CenterWell primary care clinics.",
    sectors: ["insurance"],
    metadata: { ticker: "HUM" },
  },
  {
    name: "Elevance Health (formerly Anthem/Blue Cross)",
    type: "organization",
    internal_key: "org_elevance",
    description: "Largest Blue Cross Blue Shield licensee. $171B revenue (2023). Operates Blue Cross Blue Shield plans in 14 states and Carelon health services subsidiary.",
    sectors: ["insurance"],
    metadata: { ticker: "ELV" },
  },

  // Key individuals
  {
    name: "Andrew Witty",
    type: "person",
    internal_key: "person_andrew_witty",
    description: "CEO of UnitedHealth Group. Oversees the largest health insurer and the growing Optum health services empire. Previously CEO of GlaxoSmithKline.",
    sectors: ["insurance"],
  },
  {
    name: "Matt Eyles",
    type: "person",
    internal_key: "person_matt_eyles",
    description: "CEO of AHIP (America's Health Insurance Plans). Primary lobbyist for the health insurance industry in Washington. Leads industry advocacy on ACA, Medicare, and Medicaid policy.",
    sectors: ["insurance"],
  },
  {
    name: "Karen Lynch",
    type: "person",
    internal_key: "person_karen_lynch",
    description: "CEO of CVS Health (includes Aetna). Oversees vertically integrated insurance-pharmacy-PBM conglomerate. One of the highest-ranking women in corporate America.",
    sectors: ["insurance"],
  },

  // Industry node for the sector
  {
    name: "Insurance industry",
    type: "industry",
    internal_key: "industry_insurance",
    description: "The network of health, life, and property/casualty insurance companies, trade associations, PACs, and individual executives that lobby to shape healthcare regulation, Medicare policy, and insurance market rules.",
    sectors: ["insurance"],
  },
];

// Known structural relationships
const STRUCTURAL_RELATIONSHIPS = [
  // PAC-to-parent links
  { source: "pac_unitedhealth", target: "org_unitedhealth", type: "instrument_of", description: "UnitedHealth Group PAC is the political arm of UnitedHealth Group" },
  { source: "pac_cigna", target: "org_cigna", type: "instrument_of", description: "Cigna PAC is the political arm of The Cigna Group" },
  { source: "pac_bcbsa", target: "industry_insurance", type: "instrument_of", description: "BCBSA PAC is the political arm of the Blue Cross Blue Shield Association" },
  { source: "pac_aetna", target: "org_cvs_health", type: "instrument_of", description: "Aetna PAC is the political arm of CVS Health (Aetna parent)" },
  { source: "pac_humana", target: "org_humana", type: "instrument_of", description: "Humana PAC is the political arm of Humana" },
  { source: "pac_ahip", target: "org_ahip", type: "instrument_of", description: "AHIP PAC is the political arm of America's Health Insurance Plans" },
  { source: "pac_naic", target: "industry_insurance", type: "instrument_of", description: "NAIC PAC supports candidates favorable to insurance regulatory interests" },
  { source: "pac_metlife", target: "industry_insurance", type: "instrument_of", description: "MetLife PAC supports candidates favorable to life insurance and benefits interests" },
  { source: "pac_pci", target: "industry_insurance", type: "instrument_of", description: "PCI PAC supports candidates favorable to property/casualty insurance interests" },

  // Executive-to-company links
  { source: "person_andrew_witty", target: "org_unitedhealth", type: "worked_for", description: "CEO of UnitedHealth Group" },
  { source: "person_matt_eyles", target: "org_ahip", type: "worked_for", description: "CEO of AHIP, the primary health insurance trade group" },
  { source: "person_karen_lynch", target: "org_cvs_health", type: "worked_for", description: "CEO of CVS Health (includes Aetna)" },

  // Trade association-to-industry links
  { source: "org_ahip", target: "industry_insurance", type: "instrument_of", description: "AHIP is the flagship trade association for health insurers" },
  { source: "org_namic", target: "industry_insurance", type: "instrument_of", description: "NAMIC represents mutual insurance companies in property/casualty regulation" },
  { source: "org_acli", target: "industry_insurance", type: "instrument_of", description: "ACLI represents life insurance companies in retirement and annuity policy" },

  // Company-to-industry links
  { source: "org_unitedhealth", target: "industry_insurance", type: "part_of_coalition_with", description: "UnitedHealth Group is the largest US health insurer and a leading AHIP member" },
  { source: "org_cigna", target: "industry_insurance", type: "part_of_coalition_with", description: "Cigna Group is a major health insurer and PBM operator" },
  { source: "org_cvs_health", target: "industry_insurance", type: "part_of_coalition_with", description: "CVS Health (Aetna) is a vertically integrated insurance-pharmacy-PBM conglomerate" },
  { source: "org_humana", target: "industry_insurance", type: "part_of_coalition_with", description: "Humana is the dominant Medicare Advantage insurer" },
  { source: "org_elevance", target: "industry_insurance", type: "part_of_coalition_with", description: "Elevance Health is the largest Blue Cross Blue Shield licensee" },
];

// Insurance-related policy outcomes
const INSURANCE_POLICY_OUTCOMES = [
  {
    title: "ACA Enhanced Premium Subsidies Extension (IRA)",
    description: "Extended enhanced ACA marketplace subsidies through 2025 (originally from American Rescue Plan). Insurers supported because subsidies increase enrollment and reduce uncompensated care.",
    type: "legislation",
    date: "2022-08-16",
    status: "enacted",
    official_url: null,
    bill_slug: "ACA-SUBSIDIES-IRA-2022",
  },
  {
    title: "Medicare Advantage Star Ratings Reform (CMS)",
    description: "CMS proposed changes to Medicare Advantage quality star ratings that would reduce bonus payments. Industry lobbied to soften changes that threatened billions in quality bonus revenue.",
    type: "regulation",
    date: "2024-04-01",
    status: "proposed",
    official_url: null,
    bill_slug: "CMS-MA-STAR-RATINGS-2024",
  },
  {
    title: "Medicaid Unwinding / Redeterminations",
    description: "Post-COVID continuous enrollment ended, states resumed Medicaid eligibility checks. Over 20 million people disenrolled, many shifted to marketplace plans (benefiting insurers).",
    type: "regulation",
    date: "2023-04-01",
    status: "enacted",
    official_url: null,
    bill_slug: "MEDICAID-UNWINDING-2023",
  },
  {
    title: "PBM Reform / Transparency Bills (various)",
    description: "Bipartisan bills to increase transparency of pharmacy benefit managers (Express Scripts, Caremark, OptumRx). Industry split: insurers own PBMs and oppose transparency mandates that could erode rebate revenue.",
    type: "legislation",
    date: "2024-03-14",
    status: "introduced",
    official_url: null,
    bill_slug: "PBM-REFORM-118",
  },
  {
    title: "FTC PBM Investigation and Enforcement",
    description: "FTC report finding PBMs inflated drug costs and squeezed independent pharmacies. Potential enforcement action against the three dominant PBMs (Express Scripts, Caremark, OptumRx).",
    type: "enforcement",
    date: "2024-07-09",
    status: "pending",
    official_url: null,
    bill_slug: "FTC-PBM-INVESTIGATION-2024",
  },
  {
    title: "DOJ Antitrust Investigation of UnitedHealth/Optum",
    description: "DOJ investigating UnitedHealth Group for potential antitrust violations in its vertical integration of insurance, PBM, and provider services. Could reshape the health insurance industry structure.",
    type: "enforcement",
    date: "2024-02-27",
    status: "pending",
    official_url: null,
    bill_slug: "DOJ-UNITEDHEALTH-ANTITRUST-2024",
  },
];

// Priority bill links
const PRIORITY_BILL_LINKS = [
  { entity: "industry_insurance", outcome: "ACA-SUBSIDIES-IRA-2022", type: "advocated_for", description: "Insurance industry supported ACA subsidy extension because it increases marketplace enrollment" },
  { entity: "industry_insurance", outcome: "CMS-MA-STAR-RATINGS-2024", type: "advocated_against", description: "Insurance industry lobbied against Medicare Advantage star ratings reform that would reduce bonus payments" },
  { entity: "industry_insurance", outcome: "MEDICAID-UNWINDING-2023", type: "advocated_for", description: "Insurance industry pushed for smooth transitions from Medicaid to marketplace plans" },
  { entity: "industry_insurance", outcome: "PBM-REFORM-118", type: "advocated_against", description: "Insurance industry opposed PBM transparency bills that threaten vertically integrated insurer-PBM business models" },
  { entity: "org_unitedhealth", outcome: "DOJ-UNITEDHEALTH-ANTITRUST-2024", type: "advocated_against", description: "UnitedHealth Group is the target of DOJ antitrust investigation into vertical integration" },
  { entity: "industry_insurance", outcome: "FTC-PBM-INVESTIGATION-2024", type: "advocated_against", description: "Insurance industry opposed FTC enforcement action against PBMs owned by major insurers" },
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
  console.log("=== Insurance Sector Seed ===\n");

  // 1. Create all entities
  console.log("--- Creating entities ---");
  for (const e of INSURANCE_ENTITIES) {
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
  for (const po of INSURANCE_POLICY_OUTCOMES) {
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
    "pac_unitedhealth", "pac_cigna", "pac_bcbsa", "pac_aetna",
    "pac_humana", "pac_ahip", "pac_naic", "pac_metlife", "pac_pci",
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
        sectors: ["insurance"],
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
    title: "OpenSecrets: Health Insurance Industry Profile",
    url: "https://www.opensecrets.org/industries/indus?ind=F09",
    publication: "OpenSecrets (Center for Responsive Politics)",
    type: "database",
  });
  await upsertSource({
    title: "FEC PAC Disbursement Data",
    url: "https://www.fec.gov/data/disbursements/",
    publication: "Federal Election Commission",
    type: "database",
  });
  await upsertSource({
    title: "AHIP Annual Lobbying",
    url: "https://www.opensecrets.org/orgs/americas-health-insurance-plans/lobbying?id=D000056484",
    publication: "OpenSecrets",
    type: "database",
  });

  console.log(`\n--- Summary ---`);
  console.log(`Entities created: ${INSURANCE_ENTITIES.length}`);
  console.log(`Structural relationships: ${STRUCTURAL_RELATIONSHIPS.length}`);
  console.log(`Policy outcomes: ${INSURANCE_POLICY_OUTCOMES.length}`);
  console.log(`PAC-to-candidate links: ${totalContribs}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
