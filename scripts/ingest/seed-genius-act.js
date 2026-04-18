// scripts/ingest/seed-genius-act.js
// Seeds the GENIUS Act subgraph into Supabase, using the "follow the money"
// convention where every money edge points from giver to receiver.
//
// Entities seeded:
//   - Coinbase (organization)
//   - Ripple (organization)
//   - Andreessen Horowitz / a16z (organization)
//   - Fairshake (pac)
//   - Protect Progress (pac)
//   - Defend American Jobs (pac)
//   - Al Green (person — U.S. Rep, TX-9)
//   - Crypto industry (industry sector node)
//
// Policy outcome seeded:
//   - GENIUS Act (S.394, 119th Congress — stablecoin regulation)
//
// Relationships follow the money and the advocacy chain:
//   Coinbase  --gave_money_to-->  Fairshake
//   Ripple    --gave_money_to-->  Fairshake
//   a16z      --gave_money_to-->  Fairshake
//   Fairshake --part_of_coalition_with-->  Protect Progress
//   Fairshake --part_of_coalition_with-->  Defend American Jobs
//   Fairshake --instrument_of-->  Crypto industry
//   Protect Progress --opposed_candidate_due_to_position_on-->  Al Green
//   GENIUS Act --priority_bill_for-->  Crypto industry
//
// Run:  node scripts/ingest/seed-genius-act.js

const {
  supabase,
  upsertEntity,
  findEntityIdByKey,
  findOutcomeIdBySlug,
  upsertRelationship,
} = require("./_lib");

// Upsert a policy outcome by bill_slug stored in metadata.
async function upsertOutcome({ title, description, type, date, status, official_url, bill_slug }) {
  const { data: existing, error: lookupErr } = await supabase
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>bill_slug", "eq", bill_slug)
    .maybeSingle();
  if (lookupErr) throw lookupErr;
  if (existing) {
    await supabase
      .from("policy_outcomes")
      .update({ title, description, type, date, status, official_url, metadata: { bill_slug } })
      .eq("id", existing.id);
    return existing.id;
  }
  const { data: inserted, error: insErr } = await supabase
    .from("policy_outcomes")
    .insert({ title, description, type, date, status, official_url, metadata: { bill_slug } })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return inserted.id;
}

async function main() {
  console.log("Seeding GENIUS Act subgraph...\n");

  // -----------------------------------------------------------------------
  // 1. Entities
  // -----------------------------------------------------------------------

  const coinbaseId = await upsertEntity({
    name: "Coinbase",
    type: "organization",
    description: "Publicly traded cryptocurrency exchange (NASDAQ: COIN). Major donor to Fairshake super PAC.",
    internal_key: "org_coinbase",
    metadata: { ticker: "COIN", sector: "crypto" },
  });
  console.log("  Coinbase:", coinbaseId);

  const rippleId = await upsertEntity({
    name: "Ripple",
    type: "organization",
    description: "Blockchain payments company behind XRP. Major donor to Fairshake super PAC.",
    internal_key: "org_ripple",
    metadata: { sector: "crypto" },
  });
  console.log("  Ripple:", rippleId);

  const a16zId = await upsertEntity({
    name: "Andreessen Horowitz",
    type: "organization",
    description: "Venture capital firm (a16z). Operates a dedicated crypto fund and is a top Fairshake donor.",
    internal_key: "org_a16z",
    metadata: { alias: "a16z", sector: "venture_capital" },
  });
  console.log("  Andreessen Horowitz:", a16zId);

  const fairshakeId = await upsertEntity({
    name: "Fairshake",
    type: "pac",
    description: "Crypto-industry super PAC with a $193M+ war chest. Backs candidates who support crypto-friendly legislation and opposes those who do not.",
    internal_key: "pac_fairshake",
    metadata: { fec_id: "C00835959" },
  });
  console.log("  Fairshake:", fairshakeId);

  const protectProgressId = await upsertEntity({
    name: "Protect Progress",
    type: "pac",
    description: "Affiliate super PAC in the Fairshake family, focused on Democratic primaries.",
    internal_key: "pac_protect_progress",
    metadata: { fec_id: "C00836205" },
  });
  console.log("  Protect Progress:", protectProgressId);

  const defendJobsId = await upsertEntity({
    name: "Defend American Jobs",
    type: "pac",
    description: "Affiliate super PAC in the Fairshake family, focused on Republican primaries.",
    internal_key: "pac_defend_american_jobs",
    metadata: { fec_id: "C00836197" },
  });
  console.log("  Defend American Jobs:", defendJobsId);

  const alGreenId = await upsertEntity({
    name: "Al Green",
    type: "person",
    description: "U.S. Representative for Texas's 9th district. Voted against the GENIUS Act and was subsequently targeted by Protect Progress with $1.5M in opposition spending.",
    internal_key: "person_al_green_tx09",
    metadata: { chamber: "house", state: "TX", district: "09", party: "D" },
  });
  console.log("  Al Green:", alGreenId);

  const cryptoIndustryId = await upsertEntity({
    name: "Crypto industry",
    type: "industry",
    description: "The cryptocurrency and blockchain sector, whose trade groups and companies fund Fairshake and its affiliate PACs.",
    internal_key: "industry_crypto",
  });
  console.log("  Crypto industry:", cryptoIndustryId);

  // -----------------------------------------------------------------------
  // 2. Policy outcome
  // -----------------------------------------------------------------------

  const geniusActId = await upsertOutcome({
    title: "GENIUS Act (S.394)",
    description: "Guiding and Establishing National Innovation for U.S. Stablecoins Act. Establishes a federal regulatory framework for payment stablecoins. Passed Senate 68-30 on June 17, 2025; passed House 308-122 on July 17, 2025; signed into law July 18, 2025.",
    type: "legislation",
    date: "2025-07-18",
    status: "enacted",
    official_url: "https://www.congress.gov/bill/119th-congress/senate-bill/394",
    bill_slug: "S-394-119",
  });
  console.log("  GENIUS Act:", geniusActId);

  // -----------------------------------------------------------------------
  // 3. Relationships (follow the money, then advocacy chain)
  // -----------------------------------------------------------------------

  // Money flow: donors -> Fairshake
  await upsertRelationship({
    source_entity_id: coinbaseId,
    target_entity_id: fairshakeId,
    relationship_type: "gave_money_to",
    description: "Coinbase gave approximately $25M to Fairshake super PAC for the 2024 and 2026 cycles",
    date: "2024-01-01",
    source_url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024",
  });
  console.log("  Coinbase -> Fairshake (gave_money_to)");

  await upsertRelationship({
    source_entity_id: rippleId,
    target_entity_id: fairshakeId,
    relationship_type: "gave_money_to",
    description: "Ripple gave approximately $25M to Fairshake super PAC",
    date: "2024-01-01",
    source_url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024",
  });
  console.log("  Ripple -> Fairshake (gave_money_to)");

  await upsertRelationship({
    source_entity_id: a16zId,
    target_entity_id: fairshakeId,
    relationship_type: "gave_money_to",
    description: "Andreessen Horowitz gave approximately $24M to Fairshake super PAC",
    date: "2024-01-01",
    source_url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024",
  });
  console.log("  a16z -> Fairshake (gave_money_to)");

  // PAC coalition: Fairshake family
  await upsertRelationship({
    source_entity_id: fairshakeId,
    target_entity_id: protectProgressId,
    relationship_type: "part_of_coalition_with",
    description: "Protect Progress is an affiliate super PAC in the Fairshake family",
  });
  console.log("  Fairshake <-> Protect Progress (coalition)");

  await upsertRelationship({
    source_entity_id: fairshakeId,
    target_entity_id: defendJobsId,
    relationship_type: "part_of_coalition_with",
    description: "Defend American Jobs is an affiliate super PAC in the Fairshake family",
  });
  console.log("  Fairshake <-> Defend American Jobs (coalition)");

  // Industry link
  await upsertRelationship({
    source_entity_id: fairshakeId,
    target_entity_id: cryptoIndustryId,
    relationship_type: "instrument_of",
    description: "Fairshake is the primary political instrument of the crypto industry",
  });
  console.log("  Fairshake -> Crypto industry (instrument_of)");

  // Protect Progress opposed Al Green because of his GENIUS Act vote
  await upsertRelationship({
    source_entity_id: protectProgressId,
    target_entity_id: alGreenId,
    relationship_type: "opposed_candidate_due_to_position_on",
    description: "Protect Progress spent ~$1.5M opposing Al Green after he voted against the GENIUS Act",
    date: "2025-07-01",
    source_url: "https://readsludge.com/2025/04/09/crypto-lobby-spent-big-to-back-genius-act-supporters/",
  });
  console.log("  Protect Progress -> Al Green (opposed due to GENIUS Act)");

  // GENIUS Act is a priority bill for the crypto industry
  await upsertRelationship({
    source_entity_id: cryptoIndustryId,
    target_outcome_id: geniusActId,
    relationship_type: "priority_bill_for",
    description: "The GENIUS Act is the crypto industry's top legislative priority for stablecoin regulation",
  });
  console.log("  Crypto industry -> GENIUS Act (priority_bill_for)");

  console.log("\nDone. GENIUS Act subgraph seeded successfully.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
