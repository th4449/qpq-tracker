// scripts/ingest/seed-fairshake-expenditures.js
// Seeds Fairshake's independent expenditures to candidates using the FEC API.
// This creates "advocated_for" and "opposed" relationships from Fairshake
// (and its affiliates Protect Progress, Defend American Jobs) to candidates.
//
// Also backfills the donations table so that spending appears in the entity
// profile's "Donations Given" section, not just as a relationship.
//
// Run:  node scripts/ingest/seed-fairshake-expenditures.js
//
// Requires: OPENFEC_API_KEY in .env.local

const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertRelationship,
  classifyEntityByName, refreshHomepageStatsCache,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

// The three Fairshake-family PACs and their FEC committee IDs
const FAIRSHAKE_PACS = [
  { name: "Fairshake", internal_key: "pac_fairshake", committee_id: "C00835959" },
  { name: "Protect Progress", internal_key: "pac_protect_progress", committee_id: "C00836205" },
  { name: "Defend American Jobs", internal_key: "pac_defend_american_jobs", committee_id: "C00836197" },
];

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
  await sleep(500); // Polite rate limit
  return r.json();
}

// Fetch all independent expenditures for a committee across given cycles
async function fetchIndependentExpenditures(committeeId, cycles, maxPages = 10) {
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

// Aggregate independent expenditures by candidate + support/oppose
function aggregateByCandidate(expenditures) {
  const byCandidate = new Map();
  for (const ie of expenditures) {
    if (!ie.candidate_name) continue;
    const key = `${ie.candidate_id || ie.candidate_name}|${ie.support_oppose_indicator}`;
    const cur = byCandidate.get(key) || {
      candidate_id: ie.candidate_id,
      candidate_name: ie.candidate_name,
      candidate_office: ie.candidate_office,
      candidate_state: ie.candidate_office_state,
      candidate_district: ie.candidate_office_district,
      candidate_party: ie.candidate_party_affiliation,
      support_oppose: ie.support_oppose_indicator,
      total: 0,
      count: 0,
      earliest_date: ie.expenditure_date,
      latest_date: ie.expenditure_date,
    };
    cur.total += Number(ie.expenditure_amount || 0);
    cur.count += 1;
    if (ie.expenditure_date < cur.earliest_date) cur.earliest_date = ie.expenditure_date;
    if (ie.expenditure_date > cur.latest_date) cur.latest_date = ie.expenditure_date;
    byCandidate.set(key, cur);
  }
  return Array.from(byCandidate.values());
}

async function main() {
  console.log("=== Fairshake Expenditure Ingestion ===\n");
  const cycles = [2024, 2026];

  for (const pac of FAIRSHAKE_PACS) {
    console.log(`\nProcessing ${pac.name} (${pac.committee_id})...`);

    // Ensure the PAC entity exists
    const pacEntityId = await findEntityIdByKey(pac.internal_key);
    if (!pacEntityId) {
      console.warn(`  PAC entity "${pac.internal_key}" not found. Run seed-genius-act.js first.`);
      continue;
    }

    // Fetch independent expenditures from FEC
    console.log(`  Fetching independent expenditures for cycles ${cycles.join(", ")}...`);
    const expenditures = await fetchIndependentExpenditures(pac.committee_id, cycles);
    console.log(`  Found ${expenditures.length} raw expenditure records`);

    // Aggregate by candidate
    const aggregated = aggregateByCandidate(expenditures);
    console.log(`  Aggregated to ${aggregated.length} candidate-level records`);

    let created = 0;
    let skipped = 0;

    for (const agg of aggregated) {
      // This legacy seed combines cycles. Once the filing-level loader covers
      // a candidate and direction, it owns that pair's amounts and provenance.
      if (agg.candidate_id) {
        const { data: filed, error } = await supabase.from("donations")
          .select("id").eq("donor_id", pacEntityId).in("cycle", cycles)
          .eq("type", "independent_expenditure")
          .eq("metadata->>fec_candidate_id", agg.candidate_id)
          .eq("metadata->>support_oppose", agg.support_oppose)
          .not("metadata->>fec_sub_id", "is", null).limit(1);
        if (error) throw error;
        if (filed.length) {
          skipped++;
          continue;
        }
      }

      // Build a stable key for the candidate
      const candidateKey = agg.candidate_id
        ? `fec_candidate:${agg.candidate_id}`
        : `fec_candidate:${agg.candidate_name.toUpperCase().replace(/\s+/g, "_")}`;

      // Determine candidate office description
      const officeLabel = agg.candidate_office === "H" ? "House"
        : agg.candidate_office === "S" ? "Senate"
        : agg.candidate_office === "P" ? "President"
        : agg.candidate_office || "Unknown";
      const stateDistrict = agg.candidate_state
        ? (agg.candidate_district ? `${agg.candidate_state}-${agg.candidate_district}` : agg.candidate_state)
        : "";

      // Upsert the candidate entity
      const candidateId = await upsertEntity({
        name: agg.candidate_name,
        type: classifyEntityByName(agg.candidate_name, "person"),
        description: `Federal candidate for ${officeLabel}${stateDistrict ? `, ${stateDistrict}` : ""}`,
        internal_key: candidateKey,
        metadata: {
          fec_candidate_id: agg.candidate_id,
          office: agg.candidate_office,
          state: agg.candidate_state,
          district: agg.candidate_district,
          party: agg.candidate_party,
        },
      });

      // Create the relationship (advocated_for or opposed)
      const relType = agg.support_oppose === "S" ? "advocated_for" : "opposed";
      const amountFormatted = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });
      const sourceUrl = `https://www.fec.gov/data/independent-expenditures/?committee_id=${pac.committee_id}&candidate_id=${agg.candidate_id || ""}`;

      await upsertRelationship({
        source_entity_id: pacEntityId,
        target_entity_id: candidateId,
        relationship_type: relType,
        description: `${amountFormatted} in independent expenditures across ${agg.count} filings (${agg.earliest_date?.slice(0,10) || "?"} to ${agg.latest_date?.slice(0,10) || "?"})`,
        date: agg.latest_date?.slice(0, 10) || null,
        source_url: sourceUrl,
      });

      // Also insert into donations table so it appears in "Donations Given"
      const donationDate = agg.latest_date?.slice(0, 10) || null;
      const { data: existingDonation } = await supabase
        .from("donations").select("id")
        .eq("donor_id", pacEntityId)
        .eq("recipient_id", candidateId)
        .eq("amount", agg.total)
        .maybeSingle();

      if (!existingDonation) {
        const { error: insErr } = await supabase
          .from("donations").insert({
            donor_id: pacEntityId,
            recipient_id: candidateId,
            amount: agg.total,
            date: donationDate,
            cycle: cycles[0],
            type: "independent_expenditure",
            source_url: sourceUrl,
            metadata: {
              support_oppose: agg.support_oppose,
              filing_count: agg.count,
              fec_committee_id: pac.committee_id,
            },
          });
        if (insErr) {
          console.warn(`  Error inserting donation: ${insErr.message}`);
          skipped++;
          continue;
        }
      }

      created++;
      console.log(`  ${relType}: ${pac.name} -> ${agg.candidate_name} (${amountFormatted})`);
    }

    console.log(`  Done: ${created} candidate links created, ${skipped} skipped`);
  }

  console.log("\n=== Fairshake expenditure ingestion complete ===");

  await refreshHomepageStatsCache();
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
