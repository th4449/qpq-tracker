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
const { buildIndex } = require("./legislator-ids");

const BASE = "https://api.congress.gov/v3";
// Only the Congress.gov API needs a key. The vote rosters themselves come
// from clerk.house.gov / senate.gov, which are public — so --direct mode
// (explicit roll numbers) must work without one. As of 2026-08-11 the
// CONGRESS_API_KEY stored in Vercel production is an empty string.
const KEY = process.env.CONGRESS_API_KEY || null;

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
  if (!KEY) throw new Error("CONGRESS_API_KEY is required for Congress.gov API lookups (use --direct for keyless roster ingestion)");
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

// ---------------------------------------------------------------------------
// Batched roster writes (2026-08-11). The original path wrote each member
// vote as three REST round-trips (entity upsert, vote upsert, relationship
// upsert) — ~2,600 calls per roll call, which priced a full-congress sweep
// at days of wall clock. This writes a whole roster in ~15 calls: batched
// existence lookups, then bulk inserts of only the missing rows. Same
// dedup semantics as upsertEntity/upsertVote/upsertRelationship, so the two
// paths can be mixed freely and re-runs stay idempotent.
// ---------------------------------------------------------------------------
function inList(values) {
  return `(${values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(",")})`;
}

// bioguide -> entity id, batched. Existing member rows are left untouched;
// missing ones are bulk-inserted, falling back to per-row upsertEntity if the
// bulk insert trips entities_name_type_unique (name collision under a
// different key).
async function resolveMembers(members) {
  // senate.gov roll-call XML identifies senators by LIS id ("S362"), not by
  // bioguide id. Until DC-1 (2026-10-14) that id was stored under the bioguide
  // key, which minted a second person row per senator beside the Congress.gov
  // row and hung every Senate vote off the twin. Translate through the
  // unitedstates/congress-legislators crosswalk; a senator the crosswalk does
  // not know keeps the LIS key (logged) rather than being guessed by name.
  const idx = await buildIndex();
  for (const m of members) {
    if (!/^S[0-9]{3}$/.test(m.bioguide)) continue;
    const entry = idx.byLis.get(m.bioguide);
    if (entry) { m.lis = m.bioguide; m.bioguide = entry.bioguide; }
    else console.warn(`      LIS id ${m.bioguide} (${m.name}) not in the legislators crosswalk; keeping LIS key`);
  }
  const wanted = new Map(); // internal_key -> member (first occurrence wins)
  for (const m of members) {
    const k = `bioguide:${m.bioguide}`;
    if (!wanted.has(k)) wanted.set(k, m);
  }
  const keys = [...wanted.keys()];
  const keyToId = new Map();

  for (let i = 0; i < keys.length; i += 80) {
    const chunk = keys.slice(i, i + 80);
    const { data, error } = await supabase
      .from("entities")
      .select("id, external_ids")
      .filter("external_ids->>internal_key", "in", inList(chunk));
    if (error) throw error;
    for (const row of data || []) keyToId.set(row.external_ids.internal_key, row.id);
  }

  const missing = keys.filter((k) => !keyToId.has(k));
  if (missing.length > 0) {
    const rows = missing.map((k) => {
      const m = wanted.get(k);
      return {
        name: m.name || m.bioguide,
        type: "person",
        description: "Member of Congress",
        external_ids: { internal_key: k, bioguide: m.bioguide, ...(m.lis ? { lis: m.lis } : {}) },
        metadata: { party: m.party, state: m.state },
      };
    });
    const { data: inserted, error: insErr } = await supabase
      .from("entities").insert(rows).select("id, external_ids");
    if (insErr) {
      console.log(`      bulk member insert fell back (${String(insErr.message).slice(0, 80)})`);
      for (const k of missing) {
        const m = wanted.get(k);
        const id = await upsertEntity({
          name: m.name || m.bioguide,
          type: "person",
          description: "Member of Congress",
          internal_key: k,
          external_ids: { bioguide: m.bioguide, ...(m.lis ? { lis: m.lis } : {}) },
          metadata: { party: m.party, state: m.state },
        });
        keyToId.set(k, id);
      }
    } else {
      for (const row of inserted || []) keyToId.set(row.external_ids.internal_key, row.id);
    }
  }
  return keyToId;
}

// Write one roll call's roster: entities, votes, voted_on edges. Returns the
// number of vote rows written (excluding pre-existing ones).
async function writeRosterBatched({ outcomeId, congress, session, chamber, rollNumber, voteDate, voteUrl, question, members }) {
  const keyToId = await resolveMembers(members);

  const perMember = [];
  for (const m of members) {
    const id = keyToId.get(`bioguide:${m.bioguide}`);
    if (id) perMember.push({ id, position: normalizePosition(m.vote) });
  }
  const memberIds = perMember.map((p) => p.id);

  // Votes: one existence query for the whole (outcome, roll), insert the rest.
  const { data: existingVotes, error: evErr } = await supabase
    .from("votes")
    .select("member_entity_id")
    .eq("outcome_id", outcomeId)
    .eq("roll_number", rollNumber)
    .limit(2000);
  if (evErr) throw evErr;
  const haveVote = new Set((existingVotes || []).map((v) => v.member_entity_id));
  const voteRows = perMember
    .filter((p) => !haveVote.has(p.id))
    .map((p) => ({
      member_entity_id: p.id,
      outcome_id: outcomeId,
      chamber,
      congress,
      session: session || null,
      roll_number: rollNumber,
      vote_position: p.position,
      vote_date: voteDate,
      source_url: voteUrl,
    }));
  for (let i = 0; i < voteRows.length; i += 500) {
    const { error } = await supabase.from("votes").insert(voteRows.slice(i, i + 500));
    if (error) throw error;
  }

  // voted_on edges: dedup key is (source, outcome, type) — one edge per
  // member per outcome regardless of how many rolls the outcome carries.
  const haveEdge = new Set();
  for (let i = 0; i < memberIds.length; i += 100) {
    const chunk = memberIds.slice(i, i + 100);
    const { data, error } = await supabase
      .from("relationships")
      .select("source_entity_id")
      .eq("target_outcome_id", outcomeId)
      .eq("relationship_type", "voted_on")
      .in("source_entity_id", chunk);
    if (error) throw error;
    for (const r of data || []) haveEdge.add(r.source_entity_id);
  }
  const edgeRows = perMember
    .filter((p) => !haveEdge.has(p.id))
    .map((p) => ({
      source_entity_id: p.id,
      target_outcome_id: outcomeId,
      relationship_type: "voted_on",
      description: `Vote ${p.position} on roll call ${rollNumber}${question ? ` (${question})` : ""}`,
      date: voteDate,
      source_url: voteUrl,
      evidence_type: "vote_record",
    }));
  for (let i = 0; i < edgeRows.length; i += 500) {
    const { error } = await supabase.from("relationships").insert(edgeRows.slice(i, i + 500));
    if (error) throw error;
  }

  return voteRows.length;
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

  // The same roll call appears in more than one action ("On passage" and
  // "Motion to reconsider laid on the table" both carry it), so dedup by
  // (chamber, roll) or every roster gets fetched and written twice.
  const seenRolls = new Set();

  for (const action of voteActions) {
    for (const rv of action.recordedVotes) {
      const rollKey = `${(rv.chamber || "").toLowerCase()}:${rv.rollNumber || rv.roll_number}`;
      if (seenRolls.has(rollKey)) continue;
      seenRolls.add(rollKey);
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

        const written = await writeRosterBatched({
          outcomeId,
          congress: bill.congress,
          session: rv.sessionNumber || null,
          chamber,
          rollNumber,
          voteDate: rv.date?.slice(0, 10) || null,
          voteUrl,
          question: null,
          members,
        });
        totalVotes += written;
        console.log(`      ${members.length} member votes (${written} new)`);
      } catch (e) {
        console.warn(`      vote roster error: ${e.message}`);
      }
    }
  }
  return totalVotes;
}

// ---------------------------------------------------------------------------
// Direct roster ingestion — no Congress.gov API key needed.
//
// Roll numbers here were read from the chambers' own indexes
// (clerk.house.gov/evs/<year>/ROLL_*.asp and the senate.gov vote menus) on
// 2026-08-11, not from memory. At most ONE roll per chamber per outcome:
// the bill page merges every roll into a single yea/nay roster, so a second
// same-chamber roll would list each member twice.
// ---------------------------------------------------------------------------
const DIRECT_VOTES = [
  {
    slug: "hr1-119",
    congress: 119,
    name: "One Big Beautiful Bill Act (H.R. 1, 119th)",
    description:
      "Budget reconciliation act of July 2025. Carries the energy and permitting provisions the data center build-out depends on, and originally carried a 10-year federal preemption of state AI regulation before the Senate struck it (see the Blackburn amendment vote).",
    official_url: "https://www.congress.gov/bill/119th-congress/house-bill/1",
    status: "enacted",
    date: "2025-07-04",
    votes: [
      { chamber: "house", year: 2025, roll: 190, session: 1, date: "2025-07-03", question: "On Motion to Concur in the Senate Amendment" },
      { chamber: "senate", session: 1, roll: 372, date: "2025-07-01", question: "On Passage" },
    ],
  },
  {
    slug: "hr1-119-blackburn-2814",
    congress: 119,
    name: "Striking the AI-preemption from H.R. 1 (Blackburn Amdt. 2814)",
    description:
      "Senate vote of July 1, 2025 on the language most directly about enabling data centers: Blackburn Amdt. 2814 struck H.R. 1's section supporting artificial intelligence and preempting state AI laws for 10 years. Agreed to 99-1 — a 'yea' here is a vote AGAINST the federal AI/data-center preemption.",
    official_url: "https://www.senate.gov/legislative/LIS/roll_call_votes/vote1191/vote_119_1_00363.htm",
    status: "enacted",
    date: "2025-07-01",
    votes: [
      { chamber: "senate", session: 1, roll: 363, date: "2025-07-01", question: "On the Amendment" },
    ],
  },
  {
    slug: "hr9340-119",
    congress: 119,
    name: "Ratepayer Protection Act (H.R. 9340)",
    description:
      "The only data-center bill to pass a chamber in the 119th Congress. Amends PURPA so that states and utilities must 'consider' making large-load customers such as data centers pay the full incremental cost of the grid upgrades that serve them, codifying the voluntary White House Ratepayer Protection Pledge signed by Amazon, Google, Meta, Microsoft, OpenAI, Oracle and xAI on March 4, 2026. Passed the House 417-3 on September 16, 2026 (Roll 312). Cloture on the motion to proceed failed in the Senate 57-43 on September 30, 2026 (Vote 254); Democrats objected that it carried no requirement that data centers actually pay. A 'yea' on the Senate roll is a vote to take up the bill.",
    official_url: "https://www.congress.gov/bill/119th-congress/house-bill/9340",
    status: "passed",
    date: "2026-09-16",
    votes: [
      { chamber: "house", year: 2026, roll: 312, session: 2, date: "2026-09-16", question: "On Motion to Suspend the Rules and Pass, as Amended" },
      { chamber: "senate", session: 2, roll: 254, date: "2026-09-30", question: "On Cloture on the Motion to Proceed" },
    ],
  },
  {
    slug: "s870-118",
    congress: 118,
    name: "ADVANCE Act / Fire Grants and Safety Act (S. 870)",
    description:
      "Enacted July 2024. Title II (the ADVANCE Act) rewrote NRC licensing to speed deployment of new nuclear reactors — the always-on generation capacity the data center industry lobbies for.",
    official_url: "https://www.congress.gov/bill/118th-congress/senate-bill/870",
    status: "enacted",
    date: "2024-07-09",
    votes: [
      { chamber: "house", year: 2024, roll: 194, session: 2, date: "2024-05-08", question: "On Motion to Suspend the Rules and Pass" },
      { chamber: "senate", session: 2, roll: 200, date: "2024-06-18", question: "Motion to Concur in the House Amendments" },
    ],
  },
  {
    slug: "hr6544-118",
    congress: 118,
    name: "Atomic Energy Advancement Act (H.R. 6544)",
    description:
      "House-passed February 2024, 365-36; its licensing-reform provisions were folded into S. 870. Part of the push to expand nuclear generation for large new loads, data centers foremost.",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/6544",
    status: "passed",
    date: "2024-02-28",
    votes: [
      { chamber: "house", year: 2024, roll: 55, session: 2, date: "2024-02-28", question: "On Motion to Suspend the Rules and Pass" },
    ],
  },
  {
    slug: "HR-1-118",
    congress: 118,
    name: "Lower Energy Costs Act (H.R. 1, 118th)",
    description:
      "House-passed March 2023. Permitting and transmission provisions of the kind data center and energy clients lobby for; died in the Senate.",
    official_url: "https://www.congress.gov/bill/118th-congress/house-bill/1",
    status: "passed",
    date: "2023-03-30",
    votes: [
      { chamber: "house", year: 2023, roll: 182, session: 1, date: "2023-03-30", question: "On Passage" },
    ],
  },
  {
    slug: "117-chips-science-act",
    congress: 117,
    name: "CHIPS and Science Act (H.R. 4346)",
    description:
      "Enacted August 2022. Semiconductor manufacturing subsidies underpinning the AI and data center build-out.",
    official_url: "https://www.congress.gov/bill/117th-congress/house-bill/4346",
    status: "enacted",
    date: "2022-08-09",
    votes: [
      { chamber: "house", year: 2022, roll: 404, session: 2, date: "2022-07-28", question: "On Motion to Concur" },
      { chamber: "senate", session: 2, roll: 271, date: "2022-07-27", question: "Motion to Concur" },
    ],
  },
];

function directRollUrl(bill, v) {
  if (v.chamber === "house") {
    return `https://clerk.house.gov/evs/${v.year}/roll${String(v.roll).padStart(3, "0")}.xml`;
  }
  const c = bill.congress;
  const s = v.session;
  return `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${c}${s}/vote_${c}_${s}_${String(v.roll).padStart(5, "0")}.xml`;
}

async function ingestDirectVotes() {
  let total = 0;
  for (const bill of DIRECT_VOTES) {
    console.log(`\n  ${bill.name}`);

    let outcomeId = await findOutcomeIdBySlug(bill.slug);
    if (!outcomeId) {
      outcomeId = await upsertOutcome({
        title: bill.name,
        description: bill.description,
        type: "legislation",
        date: bill.date,
        status: bill.status,
        official_url: bill.official_url,
        bill_slug: bill.slug,
      });
      console.log(`    created policy_outcome ${bill.slug}`);
    }

    for (const v of bill.votes) {
      const voteUrl = directRollUrl(bill, v);
      console.log(`    ${v.chamber} roll ${v.roll} (${v.date}) — ${voteUrl}`);

      await upsertSource({
        title: `Roll call ${v.chamber} ${v.roll}, ${bill.name}`,
        url: voteUrl,
        publication: v.chamber === "senate" ? "Senate Roll Call" : "House Clerk",
        date: v.date,
        type: "government_record",
      });

      const vr = await fetch(voteUrl, {
        headers: {
          "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)",
          "Accept": "application/xml, text/xml, */*",
        },
        redirect: "follow",
      });
      if (!vr.ok) {
        console.warn(`      roster fetch failed (${vr.status})`);
        continue;
      }
      await sleep(500);
      const parsed = xmlParser.parse(await vr.text());
      const members = extractMembersFromXml(parsed, v.chamber);
      if (members.length === 0) {
        console.warn("      0 members parsed — roster format unexpected, skipping");
        continue;
      }

      const written = await writeRosterBatched({
        outcomeId,
        congress: bill.congress,
        session: v.session || null,
        chamber: v.chamber,
        rollNumber: v.roll,
        voteDate: v.date,
        voteUrl,
        question: v.question,
        members,
      });
      total += written;
      console.log(`      ${members.length} member votes (${written} new)`);
    }
  }
  return total;
}

// Discover bills with recorded votes in a given congress
async function discoverBills(congress, typeFilter) {
  const discovered = [];
  const types = typeFilter ? [typeFilter] : ["hr", "s", "hjres", "sjres"];

  for (const type of types) {
    console.log(`\nDiscovering ${type} bills in ${congress}th Congress ...`);
    let offset = 0;
    let pageCount = 0;
    // Runaway backstop, not a working limit: the 119th Congress has ~11k
    // House bills, and the old cap of 20 pages (5,000 bills) silently
    // truncated the scan. 60 pages covers 15,000 bills per type.
    const maxPages = 60;

    while (pageCount < maxPages) {
      const data = await cg(`/bill/${congress}/${type}`, { limit: 250, offset });
      const bills = data.bills || [];
      if (bills.length === 0) break;

      for (const b of bills) {
        // Candidate filter on the latest action. The old form matched only
        // "Roll|Passed|Agreed" (case-sensitive) — which misses every bill
        // whose latest action moved past the floor vote: "Became Public
        // Law", "Vetoed by President", "Presented to President", etc.
        // Measured on 119th sjres: 0 of 212 matched despite multiple
        // roll-call CRA resolutions. Cast wide; the per-bill actions fetch
        // is the real filter (bills without recordedVotes are skipped).
        if (/roll|passed|agreed|public law|president|vetoed|enacted|resolving differences/i.test(b.latestAction?.text || "")) {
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

  if (args.includes("--direct")) {
    console.log("Congress votes ingest (direct rosters, no API key) ...");
    const count = await ingestDirectVotes();
    console.log(`\nDirect ingest complete. ${count} individual votes ingested.`);
    return;
  }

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
