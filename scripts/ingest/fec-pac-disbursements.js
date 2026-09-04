#!/usr/bin/env node

// scripts/ingest/fec-pac-disbursements.js
// Fetches FEC disbursement data for tracked PACs — who did each PAC give money to?
// This fills the gap where sector PACs exist but their donations to candidates
// aren't in the database, causing empty Sankey diagrams.
//
// For each PAC entity tagged with a sector, queries the FEC API for:
//   1. The PAC's committee ID (via committee search)
//   2. The PAC's disbursements to candidates (schedule_e independent expenditures)
//   3. The PAC's direct contributions to candidates (schedule_b)
//
// Usage:
//   node scripts/ingest/fec-pac-disbursements.js                    # All sector PACs
//   node scripts/ingest/fec-pac-disbursements.js --sector defense   # Only defense PACs
//   node scripts/ingest/fec-pac-disbursements.js --sector crypto    # Only crypto PACs
//   node scripts/ingest/fec-pac-disbursements.js --dry-run          # Preview without writing
//
// Requires FEC_API_KEY in .env.local

const {
  supabase, sleep, requireEnv, upsertEntity,
  classifyEntityByName, insertDonationDeduped,
  personDisplayName, canResolveRecipientByName } = require("./_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";

const fmtDollar = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(n);

// Search FEC for a committee by name
async function findCommittee(name) {
  const url = `${FEC_BASE}/committees/?api_key=${FEC_API_KEY}&q=${encodeURIComponent(name)}&per_page=5`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const results = data.results || [];
    // Try exact match first, then fuzzy
    const exact = results.find((c) => c.name.toLowerCase() === name.toLowerCase());
    return exact || results[0] || null;
  } catch {
    return null;
  }
}

// Get independent expenditures (Schedule E) for a committee
async function getIndependentExpenditures(committeeId, cycle = 2024) {
  const url = `${FEC_BASE}/schedules/schedule_e/?api_key=${FEC_API_KEY}&committee_id=${committeeId}&cycle=${cycle}&per_page=50&sort=-expenditure_amount`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return data.results || [];
  } catch {
    return [];
  }
}

// Get direct contributions (Schedule B disbursements) to candidates
async function getDisbursements(committeeId, cycle = 2024) {
  const url = `${FEC_BASE}/schedules/schedule_b/?api_key=${FEC_API_KEY}&committee_id=${committeeId}&two_year_transaction_period=${cycle}&per_page=50&sort=-disbursement_amount&disbursement_purpose_category=CONTRIBUTIONS`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      // Try without the category filter
      const url2 = `${FEC_BASE}/schedules/schedule_b/?api_key=${FEC_API_KEY}&committee_id=${committeeId}&two_year_transaction_period=${cycle}&per_page=50&sort=-disbursement_amount`;
      const res2 = await fetch(url2);
      if (!res2.ok) return [];
      const data2 = await res2.json();
      return data2.results || [];
    }
    const data = await res.json();
    return data.results || [];
  } catch {
    return [];
  }
}

// Find or create a candidate entity from FEC data
async function findOrCreateCandidate(name, candidateId, party) {
  // First try to find by FEC candidate ID
  if (candidateId) {
    const { data: existing } = await supabase
      .from("entities")
      .select("id")
      .filter("external_ids->>fec_candidate_id", "eq", candidateId)
      .maybeSingle();
    if (existing) return existing.id;
  }

  // Exact name match only, and never to a private contributor row. This
  // used to be `ilike '%<surname>%'` with the first hit winning, which
  // attached candidate money to whichever person shared the surname
  // (migration 150). See canResolveRecipientByName in _lib.js.
  const display = personDisplayName(name);
  for (const candidate of Array.from(new Set([name, display]))) {
    const { data: byName } = await supabase
      .from("entities")
      .select("id, name, type, external_ids, metadata")
      .eq("type", "person")
      .ilike("name", candidate)
      .limit(5);
    const safe = (byName || []).find(canResolveRecipientByName);
    if (safe) return safe.id;
  }

  // Create new entity. If the display name is already taken by a row the
  // guard refused, the candidate id makes the stub distinguishable; without
  // one nothing ties an identity to the name, so the expenditure is skipped.
  let stubName = display;
  const { data: taken } = await supabase
    .from("entities").select("id").eq("type", "person").ilike("name", stubName).limit(1);
  if (taken && taken.length > 0) {
    if (!candidateId) {
      console.warn(`  skipping "${name}": name taken by a private contributor row and no candidate id`);
      return null;
    }
    stubName = `${display} (FEC candidate ${candidateId})`;
  }
  const entityId = await upsertEntity({
    name: stubName,
    type: classifyEntityByName(name, "person"),
    description: `Political candidate. FEC ID: ${candidateId || "unknown"}`,
    internal_key: candidateId ? `fec_candidate_${candidateId}` : `fec_candidate_${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
    metadata: {
      party: party || null,
      fec_candidate_id: candidateId || null,
    },
    external_ids: candidateId ? { fec_candidate_id: candidateId } : {},
  });

  return entityId;
}

// Insert a donation from PAC to candidate.
// Always set the donations.type column from metadata.type so that
// queries like WHERE type = 'independent_expenditure' don't undercount.
// Mapping:
//   metadata.type = 'independent_expenditure' -> donations.type = 'independent_expenditure'
//   metadata.type = 'direct_contribution'     -> donations.type = 'pac'
//   anything else                             -> donations.type = 'pac' (safest default for PAC disbursements)
function donationsTypeFromMetadata(metadata) {
  const mt = (metadata && metadata.type) || "";
  if (mt === "independent_expenditure") return "independent_expenditure";
  return "pac";
}

async function insertDonation(donorId, recipientId, amount, date, sourceUrl, metadata) {
  if (amount <= 0) return;

  // Migration 019's partial unique index on
  // (donor_id, recipient_id, amount, date) WHERE source='fec_pac_disbursements'
  // only stops this script duplicating its own rows. These aggregates carry no
  // sub_id and describe the same expenditures that fec-pac-outflows.js itemises
  // from Schedule E, which is how Defend American Jobs' $12M Moreno media buy
  // came to be counted three times. insertDonationDeduped matches across
  // sources and across filings (see _lib.js).
  await insertDonationDeduped({
    donor_id: donorId,
    recipient_id: recipientId,
    amount,
    date: date || null,
    source_url: sourceUrl || "https://www.fec.gov",
    type: donationsTypeFromMetadata(metadata),
    metadata: { ...metadata, source: "fec_pac_disbursements" },
  });
}

// Main
async function main() {
  const args = process.argv.slice(2);
  const sectorFilter = args.includes("--sector") ? args[args.indexOf("--sector") + 1] : null;
  const dryRun = args.includes("--dry-run");
  const cycle = args.includes("--cycle") ? parseInt(args[args.indexOf("--cycle") + 1], 10) : 2024;

  console.log("=== FEC PAC Disbursements Ingestion ===");
  console.log(`  Sector: ${sectorFilter || "all"}`);
  console.log(`  Cycle: ${cycle}`);
  console.log(`  Dry run: ${dryRun}`);
  console.log();

  // Get all PAC entities with sectors
  let query = supabase
    .from("entities")
    .select("id, name, type, sectors, external_ids")
    .eq("type", "pac")
    .not("sectors", "eq", "{}");

  if (sectorFilter) {
    query = query.contains("sectors", [sectorFilter]);
  }

  const { data: pacs, error } = await query.limit(200);

  if (error) {
    console.error("Failed to fetch PACs:", error.message);
    return;
  }

  console.log(`Found ${pacs.length} sector-tagged PACs\n`);

  let totalDonations = 0;
  let totalAmount = 0;

  for (const pac of pacs) {
    console.log(`${pac.name} [${(pac.sectors || []).join(", ")}]`);

    // Check if we already have a committee ID
    let committeeId = (pac.external_ids || {}).fec_committee_id;

    if (!committeeId) {
      // Search FEC for this committee
      const committee = await findCommittee(pac.name);
      if (!committee) {
        console.log("  Could not find FEC committee, skipping\n");
        await sleep(500);
        continue;
      }
      committeeId = committee.committee_id;
      console.log(`  Found FEC committee: ${committee.name} (${committeeId})`);

      // Save the committee ID for future runs
      await supabase.from("entities").update({
        external_ids: { ...(pac.external_ids || {}), fec_committee_id: committeeId },
      }).eq("id", pac.id);

      await sleep(300);
    } else {
      console.log(`  Using cached FEC committee ID: ${committeeId}`);
    }

    // Get independent expenditures (larger PAC spending)
    const ieExpenditures = await getIndependentExpenditures(committeeId, cycle);
    await sleep(300);

    // Get direct contributions
    const disbursements = await getDisbursements(committeeId, cycle);
    await sleep(300);

    let pacDonations = 0;
    let pacAmount = 0;

    // Process independent expenditures
    for (const ie of ieExpenditures) {
      const candidateName = ie.candidate_name || ie.payee_name;
      const amount = Math.abs(Number(ie.expenditure_amount || 0));
      if (!candidateName || amount <= 0) continue;

      // Only include support expenditures (not opposition)
      if (ie.support_oppose_indicator === "O") continue;

      if (dryRun) {
        console.log(`  IE: ${fmtDollar(amount)} → ${candidateName} (${ie.candidate_id || "?"}) [${ie.support_oppose_indicator || "?"}]`);
        pacDonations++;
        pacAmount += amount;
        continue;
      }

      const candidateId = await findOrCreateCandidate(
        candidateName,
        ie.candidate_id,
        ie.candidate_party || null
      );

      if (candidateId) {
        await insertDonation(pac.id, candidateId, amount, ie.expenditure_date,
          `https://www.fec.gov/data/independent-expenditures/?committee_id=${committeeId}`,
          {
            type: "independent_expenditure",
            candidate_fec_id: ie.candidate_id,
            fec_transaction_type: ie.support_oppose_indicator === "O" ? "24A" : "24E",
            support_oppose: ie.support_oppose_indicator || null,
          }
        );
        pacDonations++;
        pacAmount += amount;
      }
    }

    // Process direct contributions
    for (const disb of disbursements) {
      const recipientName = disb.recipient_name || disb.payee_name;
      const amount = Math.abs(Number(disb.disbursement_amount || 0));
      if (!recipientName || amount <= 0) continue;
      if (amount < 1000) continue; // Skip small amounts

      if (dryRun) {
        console.log(`  CONTRIB: ${fmtDollar(amount)} → ${recipientName}`);
        pacDonations++;
        pacAmount += amount;
        continue;
      }

      // Match an existing entity by its whole name, never to a private
      // contributor row. This used to be `ilike '%<first word>%'` with the
      // first hit winning — "MARC ..." resolved to Marc Andreessen, which is
      // how three PAC gifts came to show as money he received (migration 150).
      let match = null;
      for (const candidate of Array.from(new Set([recipientName, personDisplayName(recipientName)]))) {
        const { data: rows } = await supabase
          .from("entities")
          .select("id, name, type, external_ids, metadata")
          .ilike("name", candidate)
          .limit(5);
        match = (rows || []).filter(canResolveRecipientByName);
        if (match.length > 0) break;
      }

      if (match && match.length > 0) {
        await insertDonation(pac.id, match[0].id, amount, disb.disbursement_date,
          `https://www.fec.gov/data/disbursements/?committee_id=${committeeId}`,
          {
            type: "direct_contribution",
            fec_transaction_type: disb.disbursement_type || "24K",
          }
        );
        pacDonations++;
        pacAmount += amount;
      }
    }

    if (pacDonations > 0) {
      console.log(`  Processed ${pacDonations} disbursements totaling ${fmtDollar(pacAmount)}`);
    } else {
      console.log(`  No qualifying disbursements found`);
    }
    console.log();

    totalDonations += pacDonations;
    totalAmount += pacAmount;

    await sleep(500); // Rate limit courtesy
  }

  console.log("=== Summary ===");
  console.log(`  PACs processed: ${pacs.length}`);
  console.log(`  Total disbursements: ${totalDonations}`);
  console.log(`  Total amount: ${fmtDollar(totalAmount)}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
