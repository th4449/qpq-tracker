// scripts/ingest/congress-members.js
// Pulls the complete member list from the Congress.gov API for one or more
// congresses and upserts each member as an entity in the database.
//
// Usage:
//   node scripts/ingest/congress-members.js            # defaults to 119th
//   node scripts/ingest/congress-members.js 118        # 118th Congress
//   node scripts/ingest/congress-members.js 118 119    # both
//
// Congress.gov rate limit: 5,000 requests per hour with an API key.
// This script paces at ~300ms per call (12,000/hr theoretical, well under).

const {
  supabase, sleep, requireEnv,
  upsertEntity, upsertSource,
} = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");

// Which congresses to ingest. Default to 119th if none specified.
const congresses = process.argv.slice(2).map(Number).filter(Boolean);
if (congresses.length === 0) congresses.push(119);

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

async function getAllMembers(congress) {
  const all = [];
  let offset = 0;
  while (true) {
    const data = await cg(`/member/congress/${congress}`, { limit: 250, offset });
    const items = data.members || [];
    all.push(...items);
    console.log(`  fetched ${all.length} members (offset ${offset}) ...`);
    if (items.length < 250) break;
    offset += 250;
  }
  return all;
}

function chamberFromTerms(terms) {
  // The API returns terms as an array. Pick the most recent.
  if (!Array.isArray(terms) || terms.length === 0) return null;
  const last = terms[terms.length - 1];
  if (last.chamber === "Senate") return "senate";
  if (last.chamber === "House of Representatives") return "house";
  return (last.chamber || "").toLowerCase() || null;
}

function districtFromTerms(terms) {
  if (!Array.isArray(terms) || terms.length === 0) return null;
  const last = terms[terms.length - 1];
  return last.district || null;
}

(async () => {
  console.log("Congress members ingest starting ...");

  // Source citation for this data
  const sourceId = await upsertSource({
    title: "Congress.gov member list",
    url: "https://api.congress.gov/v3/member",
    publication: "Congress.gov",
    date: null,
    type: "government_record",
  });

  let totalUpserted = 0;

  for (const congress of congresses) {
    console.log(`\nFetching members for ${congress}th Congress ...`);
    const members = await getAllMembers(congress);
    console.log(`  ${members.length} members found`);

    for (const m of members) {
      const bioguide = m.bioguideId;
      if (!bioguide) continue;

      const name = m.name
        || [m.firstName, m.lastName].filter(Boolean).join(" ")
        || bioguide;

      const party = m.partyName || m.party || null;
      const state = m.state || null;
      const chamber = chamberFromTerms(m.terms?.item || m.terms);
      const district = districtFromTerms(m.terms?.item || m.terms);

      const description = [
        "Member of Congress",
        party ? party : null,
        state ? state : null,
        district ? `District ${district}` : null,
        chamber ? chamber.charAt(0).toUpperCase() + chamber.slice(1) : null,
      ].filter(Boolean).join(", ");

      await upsertEntity({
        name,
        type: "person",
        description,
        internal_key: `bioguide:${bioguide}`,
        external_ids: { bioguide },
        metadata: {
          party,
          state,
          district,
          chamber,
          congress,
          official_url: m.url || null,
          depiction: m.depiction?.imageUrl || null,
        },
      });

      totalUpserted++;
    }
  }

  console.log(`\nCongress members ingest complete. ${totalUpserted} members upserted.`);
})().catch((err) => { console.error(err); process.exit(1); });
