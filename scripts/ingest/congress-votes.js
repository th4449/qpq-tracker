// scripts/ingest/congress-votes.js
// Pulls roll call votes from the Congress.gov API for tracked bills AND
// discovers new bills with recorded votes in a given congress/chamber.
//
// Usage:
//   node scripts/ingest/congress-votes.js                    # tracked bills only
//   node scripts/ingest/congress-votes.js --discover 119     # discover all voted-on bills in 119th
//   node scripts/ingest/congress-votes.js --discover 119 hr  # House bills only
//
// For each bill that has a recorded vote, this script:
//   1. Upserts the bill as a policy_outcome (if not already present)
//   2. Fetches the vote roster
//   3. Inserts a row in the votes table for each member
//   4. Creates a voted_on relationship edge for each member
//
// Congress.gov rate limit: 5,000 requests per hour.

const { XMLParser } = require("fast-xml-parser");

const {
  supabase, sleep, requireEnv,
  upsertEntity, upsertOutcome, findOutcomeIdBySlug,
  upsertSource, upsertRelationship, upsertVote,
} = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");

// XML parser for House and Senate vote rosters
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // Ensure arrays where we expect them
  isArray: (name) => ["recorded-vote", "member", "vote_cast"].includes(name),
});

// Pre-tracked bills (from existing congress-bills.js + any new ones)
const TRACKED_BILLS = [
  { slug: "hr4763-118",  congress: 118, type: "hr",    number: "4763", name: "FIT21" },
  { slug: "hr5403-118",  congress: 118, type: "hr",    number: "5403", name: "CBDC Anti-Surveillance State Act" },
  { slug: "hjres109-118",congress: 118, type: "hjres", number: "109",  name: "SAB 121 disapproval" },
  { slug: "s4356-118",   congress: 118, type: "s",     number: "4356", name: "Lummis-Gillibrand RFIA" },
  { slug: "s1582-119",   congress: 119, type: "s",     number: "1582", name: "GENIUS Act" },
  { slug: "hr3633-119",  congress: 119, type: "hr",    number: "3633", name: "CLARITY Act" },
  { slug: "hr1919-119",  congress: 119, type: "hr",    number: "1919", name: "Anti-CBDC 119th" },
];

async function cg(pathname, params = {}) {
  const url = new URL(`${BASE}${pathname}`);
  url.searchParams.set("api_key", KEY);
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const r = await fetch(url);
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Congress ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(300);
  return r.json();
}

// Map Congress.gov bill types to URL-friendly slugs
function billSlug(congress, type, number) {
  return `${type}${number}-${congress}`;
}

function billUrlType(type) {
  const map = {
    hr: "house-bill", s: "senate-bill",
    hjres: "house-joint-resolution", sjres: "senate-joint-resolution",
    hconres: "house-concurrent-resolution", sconres: "senate-concurrent-resolution",
    hres: "house-resolution", sres: "senate-resolution",
  };
  return map[type] || type;
}

// Normalize vote position strings
function normalizePosition(raw) {
  const s = (raw || "").toLowerCase().trim();
  if (s === "yea" || s === "aye" || s === "yes") return "yea";
  if (s === "nay" || s === "no") return "nay";
  if (s.includes("not voting") || s === "not_voting") return "not_voting";
  if (s === "present") return "present";
  return "not_voting";
}

// Extract member vote records from parsed XML.
// House XML shape: <rollcall-vote><vote-data><recorded-vote>...</recorded-vote></vote-data></rollcall-vote>
// Senate XML shape: <roll_call_vote><members><member>...</member></members></roll_call_vote>
function extractMembersFromXml(parsed, chamber) {
  const members = [];

  if (chamber === "house") {
    // House clerk XML: rollcall-vote > vote-data > recorded-vote[]
    const rcv = parsed["rollcall-vote"] || parsed["rollcall_vote"] || {};
    const voteData = rcv["vote-data"] || rcv["vote_data"] || {};
    const records = voteData["recorded-vote"] || voteData["recorded_vote"] || [];
    const arr = Array.isArray(records) ? records : [records];
    for (const rv of arr) {
      if (!rv) continue;
      const leg = rv.legislator || rv.member || {};
      const bioguide = leg["@_name-id"] || leg["@_nameId"] || leg["@_bioguide-id"] || "";
      const name = [leg["@_unaccented-name"] || leg["#text"] || ""].join("").trim()
        || [leg.first_name, leg.last_name].filter(Boolean).join(" ");
      const party = leg["@_party"] || "";
      const state = leg["@_state"] || "";
      const vote = rv.vote || rv["vote-cast"] || "";
      if (bioguide) {
        members.push({ bioguide, name, party, state, vote: String(vote) });
      }
    }
  } else {
    // Senate XML: roll_call_vote > members > member[]
    const rcv = parsed["roll_call_vote"] || parsed["rollcall_vote"] || {};
    const membersSection = rcv.members || {};
    const memberList = membersSection.member || [];
    const arr = Array.isArray(memberList) ? memberList : [memberList];
    for (const m of arr) {
      if (!m) continue;
      const bioguide = m.bioguide_id || m.lis_member_id || "";
      const firstName = m.first_name || "";
      const lastName = m.last_name || "";
      const name = `${firstName} ${lastName}`.trim();
      const party = m.party || "";
      const state = m.state || "";
      const vote = m.vote_cast || "";
      if (bioguide) {
        members.push({ bioguide, name, party, state, vote: String(vote) });
      }
    }
  }

  return members;
}

async function getBillActions(congress, type, number) {
  const data = await cg(
    `/bill/${congress}/${type}/${number}/actions`,
    { limit: 250 }
  );
  return data.actions || [];
}

async function ingestVotesForBill(bill) {
  const slug = bill.slug || billSlug(bill.congress, bill.type, bill.number);
  console.log(`\n  Processing ${bill.name || slug} ...`);

  // Ensure bill exists as a policy_outcome
  let outcomeId = await findOutcomeIdBySlug(slug);
  if (!outcomeId) {
    outcomeId = await upsertOutcome({
      title: bill.name || `${bill.type.toUpperCase()} ${bill.number}`,
      description: bill.title || null,
      type: "legislation",
      date: null,
      status: "introduced",
      official_url: `https://www.congress.gov/bill/${bill.congress}th-congress/${billUrlType(bill.type)}/${bill.number}`,
      bill_slug: slug,
    });
    console.log(`    created policy_outcome for ${slug}`);
  }

  // Find recorded votes in actions
  const actions = await getBillActions(bill.congress, bill.type, bill.number);
  const voteActions = actions.filter(
    (a) => Array.isArray(a.recordedVotes) && a.recordedVotes.length > 0
  );
  if (voteActions.length === 0) {
    console.log("    no recorded votes found");
    return 0;
  }

  let totalVotes = 0;

  for (const action of voteActions) {
    for (const rv of action.recordedVotes) {
      const chamber = (rv.chamber || "").toLowerCase() === "senate" ? "senate" : "house";
      const rollNumber = rv.rollNumber || rv.roll_number;
      console.log(`    ${chamber} roll ${rollNumber} (${rv.date || "no date"})`);

      const voteSourceId = await upsertSource({
        title: `Roll call ${chamber} ${rollNumber}, ${bill.name || slug}`,
        url: rv.url || `https://www.congress.gov/bill/${bill.congress}th-congress/${billUrlType(bill.type)}/${bill.number}`,
        publication: chamber === "senate" ? "Senate Roll Call" : "House Clerk",
        date: rv.date?.slice(0, 10) || null,
        type: "government_record",
      });

      // Fetch the vote roster (these URLs return XML from clerk.house.gov / senate.gov)
      try {
        const voteUrl = rv.url;
        if (!voteUrl) continue;

        // These government sites may block requests without proper headers
        const vr = await fetch(voteUrl, {
          headers: {
            "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)",
            "Accept": "application/xml, text/xml, */*",
          },
          redirect: "follow",
        });
        if (!vr.ok) {
          console.warn(`      vote roster fetch failed (${vr.status})`);
          continue;
        }
        await sleep(500);
        const rawText = await vr.text();

        // Parse XML response
        const parsed = xmlParser.parse(rawText);

        // Extract member votes from House or Senate XML format
        const members = extractMembersFromXml(parsed, chamber);

        for (const m of members) {
          const bioguide = m.bioguide;
          const position = normalizePosition(m.vote);
          const fullName = m.name;
          if (!bioguide) continue;

          const personId = await upsertEntity({
            name: fullName || bioguide,
            type: "person",
            description: `Member of Congress`,
            internal_key: `bioguide:${bioguide}`,
            external_ids: { bioguide },
            metadata: { party: m.party, state: m.state },
          });

          // Insert into votes table
          await upsertVote({
            member_entity_id: personId,
            outcome_id: outcomeId,
            chamber,
            congress: bill.congress,
            session: rv.sessionNumber || null,
            roll_number: rollNumber,
            vote_position: position,
            vote_date: rv.date?.slice(0, 10) || null,
            source_url: voteUrl,
          });

          // Create relationship edge
          await upsertRelationship({
            source_entity_id: personId,
            target_outcome_id: outcomeId,
            relationship_type: "voted_on",
            description: `Vote ${position} on roll call ${rollNumber}`,
            date: rv.date?.slice(0, 10) || null,
            source_url: voteUrl,
          });

          totalVotes++;
        }
        console.log(`      ${members.length} member votes ingested`);
      } catch (e) {
        console.warn(`      vote roster error: ${e.message}`);
      }
    }
  }
  return totalVotes;
}

// Discover bills with recorded votes in a given congress
async function discoverBills(congress, typeFilter) {
  const discovered = [];
  const types = typeFilter ? [typeFilter] : ["hr", "s", "hjres", "sjres"];

  for (const type of types) {
    console.log(`\nDiscovering ${type} bills in ${congress}th Congress ...`);
    let offset = 0;
    let pageCount = 0;
    const maxPages = 20; // Safety limit

    while (pageCount < maxPages) {
      const data = await cg(`/bill/${congress}/${type}`, { limit: 250, offset });
      const bills = data.bills || [];
      if (bills.length === 0) break;

      for (const b of bills) {
        // Check if this bill had actions with recorded votes
        if (b.latestAction?.text?.includes("Roll") || b.latestAction?.text?.includes("Passed") || b.latestAction?.text?.includes("Agreed")) {
          discovered.push({
            congress,
            type,
            number: String(b.number),
            name: b.title || `${type.toUpperCase()} ${b.number}`,
            title: b.title,
            slug: billSlug(congress, type, String(b.number)),
          });
        }
      }

      console.log(`  scanned ${offset + bills.length} bills, ${discovered.length} candidates so far`);
      if (bills.length < 250) break;
      offset += 250;
      pageCount++;
    }
  }

  return discovered;
}

(async () => {
  const args = process.argv.slice(2);
  const discoverMode = args.includes("--discover");
  let billsToProcess = [...TRACKED_BILLS];
  let totalVotes = 0;

  if (discoverMode) {
    const idx = args.indexOf("--discover");
    const congress = Number(args[idx + 1]) || 119;
    const typeFilter = args[idx + 2] || null;
    console.log(`Congress votes ingest (discover mode) for ${congress}th Congress ...`);

    const discovered = await discoverBills(congress, typeFilter);
    console.log(`\nDiscovered ${discovered.length} bills with potential recorded votes`);

    // Merge with tracked bills, avoiding duplicates
    const existingSlugs = new Set(billsToProcess.map(b => b.slug));
    for (const d of discovered) {
      if (!existingSlugs.has(d.slug)) {
        billsToProcess.push(d);
        existingSlugs.add(d.slug);
      }
    }
  } else {
    console.log("Congress votes ingest (tracked bills only) ...");
  }

  console.log(`Processing ${billsToProcess.length} bills total`);

  for (const bill of billsToProcess) {
    try {
      const count = await ingestVotesForBill(bill);
      totalVotes += count;
    } catch (e) {
      console.warn(`  error processing ${bill.slug || bill.name}: ${e.message}`);
    }
  }

  console.log(`\nCongress votes ingest complete. ${totalVotes} individual votes ingested.`);
})().catch((err) => { console.error(err); process.exit(1); });
