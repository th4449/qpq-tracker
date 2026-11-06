// scripts/ingest/congress-bills.js
// Pulls full cosponsor lists and roll-call votes for the four tracked crypto
// bills from the Congress.gov API.
//
// Run from the qpq-tracker folder.
//
//   node scripts/ingest/congress-bills.js

const {
  supabase, sleep, requireEnv,
  upsertEntity, findOutcomeIdBySlug, upsertSource, upsertRelationship,
} = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");

const BILLS = [
  // 118th Congress
  { slug: "hr4763-118",  congress: 118, type: "hr",    number: "4763", name: "FIT21" },
  { slug: "hr5403-118",  congress: 118, type: "hr",    number: "5403", name: "CBDC Anti-Surveillance State Act" },
  { slug: "hjres109-118",congress: 118, type: "hjres", number: "109",  name: "SAB 121 disapproval" },
  { slug: "s4356-118",   congress: 118, type: "s",     number: "4356", name: "Lummis-Gillibrand RFIA" },
  // 119th Congress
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

async function getAllCosponsors(bill) {
  const all = [];
  let offset = 0;
  while (true) {
    const data = await cg(
      `/bill/${bill.congress}/${bill.type}/${bill.number}/cosponsors`,
      { limit: 250, offset }
    );
    const items = data.cosponsors || [];
    all.push(...items);
    if (items.length < 250) break;
    offset += 250;
  }
  return all;
}

async function getBillActions(bill) {
  const data = await cg(
    `/bill/${bill.congress}/${bill.type}/${bill.number}/actions`,
    { limit: 250 }
  );
  return data.actions || [];
}

(async () => {
  console.log("Congress.gov ingest starting ...");
  for (const bill of BILLS) {
    console.log(`\n${bill.name} (${bill.type.toUpperCase()} ${bill.number})`);
    const outcomeId = await findOutcomeIdBySlug(bill.slug);
    if (!outcomeId) { console.warn("  outcome not seeded, skipping"); continue; }

    // ---- cosponsors
    const cosponsors = await getAllCosponsors(bill);
    console.log(`  ${cosponsors.length} cosponsors`);
    const billUrl = `https://www.congress.gov/bill/${bill.congress}th-congress/${bill.type === "hjres" ? "house-joint-resolution" : bill.type === "hr" ? "house-bill" : "senate-bill"}/${bill.number}`;
    const sourceId = await upsertSource({
      title: `Congress.gov, cosponsors of ${bill.name}`,
      url: `${billUrl}/cosponsors`,
      publication: "Congress.gov",
      date: null,
      type: "government_record",
    });

    for (const cs of cosponsors) {
      if (!cs.bioguideId) continue;
      const personId = await upsertEntity({
        name: cs.fullName || `${cs.firstName || ""} ${cs.lastName || ""}`.trim(),
        type: "person",
        description: `Member of Congress, ${cs.party || "?"}-${cs.state || "?"}${cs.district ? "-" + cs.district : ""}`,
        internal_key: `bioguide:${cs.bioguideId}`,
        external_ids: { bioguide: cs.bioguideId },
        metadata: { party: cs.party, state: cs.state, district: cs.district, chamber: cs.chamber },
      });
      const relId = await upsertRelationship({
        source_entity_id: personId,
        target_outcome_id: outcomeId,
        relationship_type: "advocated_for",
        description: `Cosponsor, sponsorship date ${cs.sponsorshipDate || "unknown"}`,
        date: cs.sponsorshipDate || null,
        source_url: `${billUrl}/cosponsors`,
      });
      if (relId) {
        await supabase.from("entity_source_links")
          .insert({ relationship_id: relId, source_id: sourceId }).select("id");
      }
    }

    // ---- recorded vote, if any
    const actions = await getBillActions(bill);
    const voteAction = actions.find(
      (a) => Array.isArray(a.recordedVotes) && a.recordedVotes.length > 0
    );
    if (!voteAction) {
      console.log("  no recorded vote found in actions");
      continue;
    }
    for (const rv of voteAction.recordedVotes) {
      console.log(`  recorded vote ${rv.chamber} roll ${rv.rollNumber} ${rv.date}`);
      const voteUrl = rv.url;
      const voteSourceId = await upsertSource({
        title: `Roll call ${rv.chamber} ${rv.rollNumber}, ${bill.name}`,
        url: voteUrl,
        publication: rv.chamber === "Senate" ? "Senate Roll Call" : "House Clerk",
        date: rv.date?.slice(0, 10) || null,
        type: "government_record",
      });
      // Fetch the JSON vote roster.
      try {
        const vr = await fetch(voteUrl + "&format=json");
        if (vr.ok) {
          const vd = await vr.json();
          const members = vd.house_roll_call_vote?.results
            || vd.senate_roll_call_vote?.members
            || [];
          let count = 0;
          for (const m of members) {
            const bioguide = m.bioguideID || m.member_id || m.bioguide_id;
            const position = (m.vote_cast || m.vote_position || m.vote || "").toUpperCase();
            const fullName = m.last_name && m.first_name
              ? `${m.first_name} ${m.last_name}` : (m.fullName || m.name);
            if (!bioguide || !position) continue;
            const personId = await upsertEntity({
              name: fullName || bioguide,
              type: "person",
              description: `Member of Congress, voted on ${bill.name}`,
              internal_key: `bioguide:${bioguide}`,
              external_ids: { bioguide },
              metadata: { party: m.party, state: m.state },
            });
            await upsertRelationship({
              source_entity_id: personId,
              target_outcome_id: outcomeId,
              relationship_type: "voted_on",
              description: `Vote ${position} on roll call ${rv.rollNumber}`,
              date: rv.date?.slice(0, 10) || null,
              source_url: voteUrl,
              evidence_type: "vote_record",
            });
            count++;
          }
          console.log(`    ingested ${count} member votes`);
        }
      } catch (e) {
        console.warn("    failed to fetch vote roster:", e.message);
      }
      await sleep(500);
    }
  }
  console.log("\nCongress.gov ingest complete.");
})().catch((err) => { console.error(err); process.exit(1); });
