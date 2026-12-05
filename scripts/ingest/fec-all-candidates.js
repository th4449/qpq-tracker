// scripts/ingest/fec-all-candidates.js
// Expands FEC coverage beyond the three crypto PACs to ALL members of Congress.
// For each member entity with a bioguide ID, it looks up their FEC candidate ID,
// then pulls their top contributions (Schedule A) above a configurable threshold.
//
// Usage:
//   node scripts/ingest/fec-all-candidates.js                  # all members, default $10,000 threshold
//   node scripts/ingest/fec-all-candidates.js --min 5000       # lower threshold
//   node scripts/ingest/fec-all-candidates.js --state TX       # only Texas members
//   node scripts/ingest/fec-all-candidates.js --resume 50      # resume from offset 50
//   node scripts/ingest/fec-all-candidates.js --limit 50       # process only 50 members per run
//   node scripts/ingest/fec-all-candidates.js --max-pages 30   # pages of 100 receipts per committee
//
// FEC rate limit: 1,000 requests per hour. This script processes ~50 members
// per run by default and saves progress to a cursor file.
//
// Page cap. Until 2026-11-23 topContributions() read at most 3 pages, so a
// committee got its 300 largest receipts above the floor and no more. For a
// Senate campaign that is a sliver: Friends of Sherrod Brown has 27,150
// receipts of $1,000 or more in the 2024 cycle. That cap, with the 50-page
// cap in fec-pac-inflows.js, is why tracked receipts sit at 44% of the FEC
// figure for the 54 largest candidate committees (review of 2026-11-23).
// The default is now 30 pages (3,000 receipts) and --max-pages raises it.
// scripts/ingest/fec-pac-inflows.js --committee <id> is the loader to use
// for one committee's full Schedule A.

const fs = require("fs");
const path = require("path");
const {
  supabase, sleep, requireEnv,
  upsertEntity, findEntityIdByKey, upsertSource, upsertRelationship,
  refreshHomepageStatsCache, nonContributionReason,
  classifyContributor, contributorKey, contributorDisplayName, isConduitAggregateLine,
  conduitCommitteeId, conduitFallsBackToCommittee,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("OPENFEC_API_KEY");

// Parse CLI arguments
const args = process.argv.slice(2);
function argVal(flag, defaultVal) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : defaultVal;
}
const MIN_AMOUNT = Number(argVal("--min", "1000"));
const STATE_FILTER = argVal("--state", null);
const RESUME_OFFSET = Number(argVal("--resume", "0"));
const MEMBER_LIMIT = Number(argVal("--limit", "50"));
const CYCLE = Number(argVal("--cycle", "2024"));
const MAX_PAGES = Number(argVal("--max-pages", "30"));
const CURSOR_FILE = path.join(__dirname, ".fec-all-progress.json");

async function fec(apiPath, params = {}) {
  const url = new URL(`${FEC_BASE}${apiPath}`);
  url.searchParams.set("api_key", FEC_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url);
  if (!r.ok) {
    if (r.status === 429) {
      console.warn("  rate limited, waiting 60 seconds ...");
      await sleep(60000);
      return fec(apiPath, params); // retry once
    }
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} for ${apiPath}: ${body.slice(0, 200)}`);
  }
  await sleep(800); // Conservative pacing for 1,000/hr limit
  return r.json();
}

// Look up a member's FEC candidate ID by name
async function findCandidateId(name, state) {
  const params = { q: name, sort: "-receipts" };
  if (state) params.state = state;
  const data = await fec("/candidates/search/", params);
  const results = data.results || [];
  // Try to match on name similarity
  const nameParts = name.toUpperCase().split(/[\s,]+/).filter(Boolean);
  const match = results.find((c) => {
    const cParts = (c.name || "").toUpperCase().split(/[\s,]+/).filter(Boolean);
    // At least 2 name parts must match
    const overlap = nameParts.filter(p => cParts.includes(p));
    return overlap.length >= 2;
  });
  return match?.candidate_id ?? (results[0]?.candidate_id ?? null);
}

// Get the principal campaign committee for a candidate
async function findPrincipalCommittee(candidateId) {
  const data = await fec(`/candidate/${candidateId}/committees/`, {
    designation: "P", // principal campaign committee
  });
  const results = data.results || [];
  return results[0]?.committee_id ?? null;
}

// Pull top contributions to a committee
async function topContributions(committeeId, minAmount, maxPages = 3) {
  const all = [];
  let last_index, last_amount;
  for (let page = 0; page < maxPages; page++) {
    const params = {
      committee_id: committeeId,
      sort: "-contribution_receipt_amount",
      per_page: 100,
      min_amount: minAmount,
      two_year_transaction_period: CYCLE,
    };
    if (last_index) {
      params.last_index = last_index;
      params.last_contribution_receipt_amount = last_amount;
    }
    const data = await fec("/schedules/schedule_a/", params);
    const results = data.results || [];
    all.push(...results);
    if (results.length < 100) break;
    const lastRow = results[results.length - 1];
    last_index = lastRow.transaction_id;
    last_amount = lastRow.contribution_receipt_amount;
  }
  return all;
}


// Load/save progress cursor
function loadCursor() {
  try {
    return JSON.parse(fs.readFileSync(CURSOR_FILE, "utf-8"));
  } catch { return { processed: {} }; }
}
function saveCursor(cursor) {
  fs.writeFileSync(CURSOR_FILE, JSON.stringify(cursor, null, 2));
}

(async () => {
  console.log(`FEC all-candidates ingest starting ...`);
  console.log(`  cycle=${CYCLE}, min_amount=${MIN_AMOUNT}, limit=${MEMBER_LIMIT}, max_pages=${MAX_PAGES}`);

  // Fetch all member entities with bioguide IDs
  let q = supabase.from("entities").select("id, name, external_ids, metadata")
    .eq("type", "person")
    .not("external_ids->>bioguide", "is", null);
  if (STATE_FILTER) {
    q = q.eq("metadata->>state", STATE_FILTER);
  }
  const { data: members, error: fetchErr } = await q
    .order("name")
    .range(RESUME_OFFSET, RESUME_OFFSET + MEMBER_LIMIT - 1);
  if (fetchErr) throw fetchErr;

  console.log(`  ${members.length} members to process (offset ${RESUME_OFFSET})\n`);

  const cursor = loadCursor();
  let totalDonations = 0;
  let membersProcessed = 0;

  for (const member of members) {
    const bioguide = member.external_ids?.bioguide;
    if (!bioguide) continue;
    if (cursor.processed[bioguide]) {
      console.log(`  ${member.name} — already processed, skipping`);
      continue;
    }

    console.log(`  ${member.name} (${bioguide}) ...`);

    try {
      // Find FEC candidate ID
      const state = member.metadata?.state || null;
      const candidateId = await findCandidateId(member.name, state);
      if (!candidateId) {
        console.log("    no FEC candidate match found");
        cursor.processed[bioguide] = { status: "no_match" };
        saveCursor(cursor);
        continue;
      }

      // Update entity with FEC candidate ID
      const extIds = { ...member.external_ids, fec_candidate_id: candidateId };
      await supabase.from("entities").update({ external_ids: extIds }).eq("id", member.id);

      // Find principal campaign committee
      const committeeId = await findPrincipalCommittee(candidateId);
      if (!committeeId) {
        console.log(`    candidate ${candidateId} has no principal committee`);
        cursor.processed[bioguide] = { status: "no_committee", candidateId };
        saveCursor(cursor);
        continue;
      }

      // Pull top contributions
      const contribs = await topContributions(committeeId, MIN_AMOUNT, MAX_PAGES);
      console.log(`    ${contribs.length} contributions over $${MIN_AMOUNT.toLocaleString()}`);

      for (const c of contribs) {
        // Memo duplicates and asset-liquidation rows are not gifts (see _lib.js).
        // Checked before upsertEntity so no exchange gets minted as a donor.
        if (nonContributionReason(c)) continue;

        // On a conduit aggregate line the FEC names the ORIGINAL INDIVIDUAL and
        // contributor_id is the conduit, and this row's amount is that
        // individual's gift — the conduit's own total sits in the aggregate
        // field, which is what the occupation marker announces. So the gift is
        // attributed to the person and the conduit goes on the donation row.
        const conduit = isConduitAggregateLine(c);
        const donorName = contributorDisplayName(c);
        if (!donorName) continue;

        const donorId = await upsertEntity({
          name: donorName,
          // Only an UNATTRIBUTABLE conduit line falls back to the committee
          // placeholder; everything else, conduit or not, is named by the FEC's
          // own contributor name. On a conduit line that name is the individual
          // who earmarked the gift, and the gift is theirs.
          preserveName: conduitFallsBackToCommittee(c),
          type: classifyContributor(c),
          description: c.contributor_employer
            ? `Employer at time of contribution: ${c.contributor_employer}`
            : null,
          internal_key: contributorKey(c),
          metadata: {
            city: c.contributor_city,
            state: c.contributor_state,
            zip: c.contributor_zip,
            employer: c.contributor_employer,
            // On a conduit line this field holds the FEC's conduit marker, not
            // the contributor's occupation.
            occupation: conduit ? null : c.contributor_occupation,
          },
        });

        const sourceUrl = c.pdf_url
          || `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${CYCLE}`;

        // Insert donation row
        const { data: existingDonation } = await supabase
          .from("donations").select("id")
          .eq("donor_id", donorId)
          .eq("recipient_id", member.id)
          .eq("date", c.contribution_receipt_date?.slice(0, 10) ?? null)
          .eq("amount", c.contribution_receipt_amount)
          .maybeSingle();

        if (!existingDonation) {
          const { error: insErr } = await supabase.from("donations").insert({
            donor_id: donorId,
            recipient_id: member.id,
            amount: c.contribution_receipt_amount,
            date: c.contribution_receipt_date?.slice(0, 10),
            cycle: CYCLE,
            type: c.entity_type === "IND" ? "individual" : "pac",
            source_url: sourceUrl,
            metadata: {
              fec_transaction_id: c.transaction_id,
              fec_committee_id: committeeId,
              // The conduit belongs on the transaction, not on the donor's identity.
              conduit_committee_id: conduitCommitteeId(c),
            },
          }).select("id");
          if (insErr) {
            console.warn(`    donation insert failed: ${insErr.message}`);
            continue;
          }
          totalDonations++;
        }
      }

      cursor.processed[bioguide] = {
        status: "done",
        candidateId,
        committeeId,
        contributions: contribs.length,
      };
      saveCursor(cursor);
      membersProcessed++;
    } catch (e) {
      console.warn(`    error: ${e.message}`);
      cursor.processed[bioguide] = { status: "error", error: e.message };
      saveCursor(cursor);
    }
  }

  console.log(`\nFEC all-candidates ingest complete.`);
  console.log(`  ${membersProcessed} members processed, ${totalDonations} new donations inserted`);
  console.log(`  Next run: node scripts/ingest/fec-all-candidates.js --resume ${RESUME_OFFSET + MEMBER_LIMIT}`);

  await refreshHomepageStatsCache();
})().catch((err) => { console.error(err); process.exit(1); });
