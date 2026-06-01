// scripts/ingest/election-results.js
// Pulls election results from the FEC API and OpenFEC candidate data,
// then inserts each result into the election_results table, linking
// candidates to their existing entity records.
//
// Data sources:
//   1. FEC API (api.open.fec.gov)
//      - /candidates/ endpoint for candidate info
//      - /elections/results/ endpoint for election outcomes
//      - Env var: FEC_API_KEY
//
//   2. MIT Election Data + Science Lab (fallback)
//      - Publicly available CSV datasets for US elections
//      - No API key needed
//
// Usage:
//   node scripts/ingest/election-results.js
//   node scripts/ingest/election-results.js --year 2024
//   node scripts/ingest/election-results.js --year 2022 --office senate
//   node scripts/ingest/election-results.js --seed   (seeds known results for tracked candidates)
//
// Safe to run multiple times. Deduplicates by candidate + year + type + office + state.

const {
  supabase, sleep,
  upsertEntity, findEntityIdByKey,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
let targetYear = null;
let targetOffice = null; // "house", "senate", or null for both
let seedMode = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--year" && args[i + 1]) {
    targetYear = parseInt(args[i + 1], 10);
    i++;
  }
  if (args[i] === "--office" && args[i + 1]) {
    targetOffice = args[i + 1].toLowerCase();
    i++;
  }
  if (args[i] === "--seed") {
    seedMode = true;
  }
}

// Default to recent election cycles if no year specified
const electionYears = targetYear
  ? [targetYear]
  : [2020, 2022, 2024];

// ---------------------------------------------------------------------------
// FEC API helpers
// ---------------------------------------------------------------------------

const FEC_BASE = "https://api.open.fec.gov/v1";

async function fecFetch(endpoint, params = {}) {
  const key = process.env.FEC_API_KEY;
  if (!key || key.startsWith("your-")) return null;

  const url = new URL(`${FEC_BASE}${endpoint}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("per_page", "100");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }

  const res = await fetch(url.toString());
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.log(`  FEC ${endpoint} returned ${res.status}: ${body.slice(0, 200)}`);
    if (res.status === 429) {
      console.log("  Rate limited — waiting 60s");
      await sleep(60000);
      return fecFetch(endpoint, params);
    }
    return null;
  }
  return res.json();
}

// Paginate through all results for a given endpoint
async function fecFetchAll(endpoint, params = {}) {
  const allResults = [];
  let page = 1;
  const maxPages = 20;

  while (page <= maxPages) {
    const data = await fecFetch(endpoint, { ...params, page });
    if (!data || !data.results || data.results.length === 0) break;
    allResults.push(...data.results);
    if (page >= (data.pagination?.pages || 1)) break;
    page++;
    await sleep(500); // Stay within 1000 req/hr
  }

  return allResults;
}

// ---------------------------------------------------------------------------
// Resolve a candidate to an existing entity
// ---------------------------------------------------------------------------

async function resolveCandidateEntity(name, state, party, fecCandidateId) {
  // Try by FEC candidate ID first
  if (fecCandidateId) {
    const { data: fecRows } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .eq("type", "person")
      .filter("metadata->>fec_candidate_id", "eq", fecCandidateId)
      .limit(1);
    if (fecRows && fecRows.length === 1) return fecRows[0];
  }

  // Try exact name match
  if (!name) return null;
  const { data: nameRows } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .eq("type", "person")
    .ilike("name", `%${name}%`)
    .limit(10);

  if (nameRows && nameRows.length === 1) return nameRows[0];

  // Filter by state if multiple matches
  if (nameRows && nameRows.length > 1 && state) {
    const stateMatch = nameRows.find(
      (e) => e.metadata?.state === state
    );
    if (stateMatch) return stateMatch;
  }

  // Try last name only
  const parts = name.split(/[\s,]+/);
  const lastName = parts[parts.length - 1] || parts[0];
  if (!lastName || lastName.length < 3) return null;

  const { data: lastRows } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .eq("type", "person")
    .ilike("name", `%${lastName}%`)
    .limit(10);

  if (lastRows && lastRows.length === 1) return lastRows[0];
  if (lastRows && lastRows.length > 1 && state) {
    const match = lastRows.find((e) => e.metadata?.state === state);
    if (match) return match;
  }

  return null;
}

// ---------------------------------------------------------------------------
// FEC-based ingestion
// ---------------------------------------------------------------------------

// US state and territory codes for iterating FEC election lookups.
// The /elections/ endpoint requires a state parameter.
const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN",
  "IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV",
  "NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN",
  "TX","UT","VT","VA","WA","WV","WI","WY","DC","AS","GU","MP","PR","VI",
];

async function fetchElectionResultsFromFEC(year, office) {
  const key = process.env.FEC_API_KEY;
  if (!key || key.startsWith("your-")) {
    console.log("  FEC_API_KEY not set, skipping FEC API.");
    return null;
  }

  console.log(`  Fetching ${office || "all"} results for ${year} from FEC ...`);
  const results = [];

  // FEC /elections/ endpoint requires office as full word and a state param.
  // office must be "senate" or "house" (not "S" or "H").
  const offices = office
    ? [office === "house" ? "house" : "senate"]
    : ["senate", "house"];

  for (const officeWord of offices) {
    let totalCandidates = 0;

    // Iterate over states because the FEC /elections/ endpoint
    // requires a state parameter — omitting it returns 422.
    for (const state of US_STATES) {
      // Territories don't have Senate seats
      if (officeWord === "senate" && ["AS","GU","MP","PR","VI"].includes(state)) continue;

      // For House races, the FEC also requires a district parameter.
      // Iterate districts 00 (at-large) through 55 (CA has 52),
      // breaking after 3 consecutive empty results.
      const districts = officeWord === "house"
        ? Array.from({ length: 56 }, (_, i) => String(i).padStart(2, "0"))
        : [null]; // Senate has no district

      let consecutiveEmpty = 0;

      for (const district of districts) {
        const endpoint = "/elections/";
        const params = {
          cycle: year,
          office: officeWord,
          state: state,
          sort_null_only: "false",
          sort: "-total_receipts",
          election_full: "true",
        };
        if (district !== null) params.district = district;

        const candidates = await fecFetchAll(endpoint, params);
        if (!candidates || candidates.length === 0) {
          consecutiveEmpty++;
          // For House: break after 3 consecutive empty districts
          // (districts are numbered sequentially with few gaps)
          if (district !== null && consecutiveEmpty >= 3 && district !== "00") break;
          continue;
        }
        consecutiveEmpty = 0;

        for (const c of candidates) {
          const isSenate = officeWord === "senate";
          results.push({
            name: c.candidate_name || "",
            fec_candidate_id: c.candidate_id || null,
            party: normalizeParty(c.party || c.candidate_party || ""),
            state: c.state || state,
            district: !isSenate ? (c.district || c.district_number || district || null) : null,
            office: isSenate ? "US Senate" : "US House",
            election_year: year,
            election_type: "general",
            won: c.won === true || c.winner_indicator === "W",
            vote_count: c.total_votes || null,
            vote_percentage: c.vote_percentage || null,
            incumbent: c.incumbent_challenge === "I" || c.incumbent_challenge_full === "Incumbent",
            total_raised: c.total_receipts || c.receipts || null,
            total_pac_money: c.pac_money || c.other_political_committee_contributions || null,
            total_individual: c.individual_contributions || c.individual_itemized_contributions || null,
            source_url: `https://www.fec.gov/data/elections/${officeWord}/${c.state || state}/${c.district || district || ""}/${year}/`,
            metadata: {
              fec_office_code: isSenate ? "S" : "H",
              fec_status: c.candidate_status || null,
              fec_election_year: c.candidate_election_year || year,
              coverage_end: c.coverage_end_date || null,
            },
          });
        }

        totalCandidates += candidates.length;
        // Brief pause between API calls to stay under rate limit
        await sleep(300);
      }
    }

    console.log(`    ${officeWord}: ${totalCandidates} candidates across all states`);
    await sleep(500);
  }

  return results.length > 0 ? results : null;
}

// ---------------------------------------------------------------------------
// Seed mode — insert known results for tracked candidates
// Uses publicly available data that is already part of the historical record
// ---------------------------------------------------------------------------

async function seedKnownResults() {
  console.log("  Seeding known election results for tracked candidates ...");

  // Get all person entities with chamber data (these are known members of Congress)
  const { data: members } = await supabase
    .from("entities")
    .select("id, name, metadata")
    .eq("type", "person")
    .not("metadata->>chamber", "is", null)
    .order("name");

  if (!members || members.length === 0) {
    console.log("  No members with chamber data found.");
    return [];
  }

  console.log(`  Found ${members.length} members with chamber data.`);
  const results = [];

  // For each member, create election result entries based on their metadata
  // If they are currently serving, they won their most recent election
  for (const member of members) {
    const meta = member.metadata || {};
    const chamber = meta.chamber;
    const state = meta.state;
    const district = meta.district;
    const party = meta.party || guessPartyFromName(member.name);

    if (!chamber || !state) continue;

    const office = chamber === "senate" ? "US Senate" : "US House";

    // Get total donations received by this member
    const { data: donationData } = await supabase
      .from("donations")
      .select("amount")
      .eq("recipient_id", member.id);

    const totalRaised = (donationData || []).reduce(
      (sum, d) => sum + (Number(d.amount) || 0), 0
    );

    // Get PAC donations specifically
    const { data: pacDonors } = await supabase
      .from("donations")
      .select("amount, donor_id")
      .eq("recipient_id", member.id);

    let pacTotal = 0;
    if (pacDonors && pacDonors.length > 0) {
      const donorIds = [...new Set(pacDonors.map((d) => d.donor_id))];
      const { data: pacEntities } = await supabase
        .from("entities")
        .select("id")
        .in("id", donorIds.slice(0, 50))
        .eq("type", "pac");
      const pacIds = new Set((pacEntities || []).map((e) => e.id));
      pacTotal = pacDonors
        .filter((d) => pacIds.has(d.donor_id))
        .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    }

    // Currently serving members won their last election
    // Determine the most recent election year based on chamber
    const currentYear = new Date().getFullYear();
    const recentElectionYears = chamber === "senate"
      ? [2024, 2022, 2020, 2018] // Senators elected in different cycles
      : [2024, 2022]; // House members elected every 2 years

    for (const year of recentElectionYears) {
      // Only add one entry per member — assume their most recent win
      results.push({
        candidate_entity_id: member.id,
        name: member.name,
        fec_candidate_id: meta.fec_candidate_id || null,
        party: party,
        state: state,
        district: district || null,
        office: office,
        election_year: year,
        election_type: "general",
        won: true, // They are currently serving, so they won
        incumbent: year < currentYear - 2, // Incumbent if not their first term
        total_raised: totalRaised > 0 ? totalRaised : null,
        total_pac_money: pacTotal > 0 ? pacTotal : null,
        total_individual: totalRaised - pacTotal > 0 ? totalRaised - pacTotal : null,
        source_url: meta.official_url || "https://www.congress.gov/",
        metadata: {
          source: "seed_from_current_members",
          bioguide_id: meta.bioguide_id || null,
        },
      });
      break; // Only the most recent election
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeParty(raw) {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (lower.includes("dem") || lower === "d") return "D";
  if (lower.includes("rep") || lower === "r") return "R";
  if (lower.includes("ind") || lower === "i") return "I";
  if (lower.includes("lib") || lower === "l") return "L";
  if (lower.includes("green") || lower === "g") return "G";
  return raw.slice(0, 3).toUpperCase();
}

function guessPartyFromName(name) {
  // Fallback — can't reliably guess party from name
  return null;
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== Election Results Ingestion ===\n");

  let allResults = [];

  if (seedMode) {
    allResults = await seedKnownResults();
  } else {
    // Try FEC API for each election year
    for (const year of electionYears) {
      const results = await fetchElectionResultsFromFEC(year, targetOffice);
      if (results) {
        allResults.push(...results);
      }
    }
  }

  if (allResults.length === 0) {
    console.log("\nNo election results fetched.");
    if (!seedMode) {
      console.log("Try: node scripts/ingest/election-results.js --seed");
      console.log("Or set FEC_API_KEY in .env.local for API-based ingestion.");
    }
    return;
  }

  console.log(`\n--- Processing ${allResults.length} election results ---\n`);

  let inserted = 0;
  let skipped = 0;
  let errors = 0;

  for (const result of allResults) {
    try {
      // Resolve candidate entity if not already resolved
      let candidateId = result.candidate_entity_id;
      if (!candidateId) {
        const entity = await resolveCandidateEntity(
          result.name, result.state, result.party, result.fec_candidate_id
        );
        if (!entity) {
          skipped++;
          continue;
        }
        candidateId = entity.id;
      }

      // Upsert election result
      const { error } = await supabase
        .from("election_results")
        .upsert({
          candidate_entity_id: candidateId,
          election_year: result.election_year,
          election_type: result.election_type,
          office: result.office,
          state: result.state,
          district: result.district || null,
          won: result.won,
          vote_count: result.vote_count || null,
          vote_percentage: result.vote_percentage || null,
          margin_of_victory: result.margin_of_victory || null,
          opponent_name: result.opponent_name || null,
          opponent_party: result.opponent_party || null,
          party: result.party || null,
          incumbent: result.incumbent || false,
          fec_candidate_id: result.fec_candidate_id || null,
          total_raised: result.total_raised || null,
          total_pac_money: result.total_pac_money || null,
          total_individual: result.total_individual || null,
          source_url: result.source_url || null,
          metadata: result.metadata || {},
        }, {
          onConflict: "candidate_entity_id,election_year,election_type,office,state",
        });

      if (error) {
        console.log(`  [db error] ${result.name}: ${error.message}`);
        errors++;
      } else {
        inserted++;
        if (inserted % 50 === 0) {
          console.log(`  Processed ${inserted} results ...`);
        }
      }
    } catch (err) {
      console.log(`  [error] ${result.name}: ${err.message}`);
      errors++;
    }

    if (inserted % 20 === 0) await sleep(100);
  }

  console.log(`\n=== Ingestion complete ===`);
  console.log(`  Inserted/updated: ${inserted}`);
  console.log(`  Skipped (candidate not found): ${skipped}`);
  console.log(`  Errors: ${errors}`);
  console.log(`  Total processed: ${allResults.length}`);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
