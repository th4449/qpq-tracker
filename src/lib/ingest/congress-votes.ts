// src/lib/ingest/congress-votes.ts
// Fetches roll-call votes from Congress.gov for tracked bills and ingests
// member vote records. Ported from scripts/ingest/congress-votes.js for
// use in Vercel cron routes.

import { XMLParser } from "fast-xml-parser";
import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  upsertOutcome,
  findOutcomeIdBySlug,
  upsertSource,
  upsertRelationship,
  upsertVote,
} from "./db";

const BASE = "https://api.congress.gov/v3";

const TRACKED_BILLS = [
  // Crypto
  { slug: "hr4763-118", congress: 118, type: "hr", number: "4763", name: "FIT21" },
  { slug: "hr5403-118", congress: 118, type: "hr", number: "5403", name: "CBDC Anti-Surveillance State Act" },
  { slug: "hjres109-118", congress: 118, type: "hjres", number: "109", name: "SAB 121 disapproval" },
  { slug: "s4356-118", congress: 118, type: "s", number: "4356", name: "Lummis-Gillibrand RFIA" },
  { slug: "s1582-119", congress: 119, type: "s", number: "1582", name: "GENIUS Act" },
  { slug: "hr3633-119", congress: 119, type: "hr", number: "3633", name: "CLARITY Act" },
  { slug: "hr1919-119", congress: 119, type: "hr", number: "1919", name: "Anti-CBDC 119th" },
  // Israel lobby
  { slug: "HR-6090-118", congress: 118, type: "hr", number: "6090", name: "Antisemitism Awareness Act" },
  { slug: "HR-8034-118", congress: 118, type: "hr", number: "8034", name: "Israel Security Supplemental" },
  { slug: "HR-8035-118", congress: 118, type: "hr", number: "8035", name: "Ukraine Security Supplemental" },
  // Defense
  { slug: "HR-2670-118", congress: 118, type: "hr", number: "2670", name: "NDAA FY2024" },
  { slug: "S-4638-118", congress: 118, type: "s", number: "4638", name: "NDAA FY2025" },
  // Pharma / Healthcare
  { slug: "117-hr-5376-ira", congress: 117, type: "hr", number: "5376", name: "Inflation Reduction Act" },
  // Tech
  { slug: "117-chips-science-act", congress: 117, type: "hr", number: "4346", name: "CHIPS and Science Act" },
  { slug: "KOSA-S1409-118", congress: 118, type: "s", number: "1409", name: "Kids Online Safety Act" },
  // Energy
  { slug: "HR-1-118", congress: 118, type: "hr", number: "1", name: "Lower Energy Costs Act" },
  // Finance
  { slug: "111-hr-4173-dodd-frank", congress: 111, type: "hr", number: "4173", name: "Dodd-Frank Wall Street Reform Act" },
  { slug: "115-s-2155-dodd-frank-rollback", congress: 115, type: "s", number: "2155", name: "Economic Growth Act (Dodd-Frank Rollback)" },
  // Insider trading
  { slug: "S-2038-112", congress: 112, type: "s", number: "2038", name: "STOCK Act" },
];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  isArray: (name: string) => ["recorded-vote", "member", "vote_cast"].includes(name),
});

async function cg(
  apiKey: string,
  pathname: string,
  params: Record<string, string | number> = {},
) {
  const url = new URL(`${BASE}${pathname}`);
  url.searchParams.set("api_key", apiKey);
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

function billUrlType(type: string) {
  const map: Record<string, string> = {
    hr: "house-bill",
    s: "senate-bill",
    hjres: "house-joint-resolution",
    sjres: "senate-joint-resolution",
  };
  return map[type] || type;
}

function normalizePosition(raw: string) {
  const s = (raw || "").toLowerCase().trim();
  if (s === "yea" || s === "aye" || s === "yes") return "yea";
  if (s === "nay" || s === "no") return "nay";
  if (s.includes("not voting") || s === "not_voting") return "not_voting";
  if (s === "present") return "present";
  return "not_voting";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractMembersFromXml(parsed: any, chamber: string) {
  const members: { bioguide: string; name: string; party: string; state: string; vote: string }[] = [];

  if (chamber === "house") {
    const rcv = parsed["rollcall-vote"] || parsed["rollcall_vote"] || {};
    const voteData = rcv["vote-data"] || rcv["vote_data"] || {};
    const records = voteData["recorded-vote"] || voteData["recorded_vote"] || [];
    const arr = Array.isArray(records) ? records : [records];
    for (const rv of arr) {
      if (!rv) continue;
      const leg = rv.legislator || rv.member || {};
      const bioguide = leg["@_name-id"] || leg["@_nameId"] || leg["@_bioguide-id"] || "";
      const name = [leg["@_unaccented-name"] || leg["#text"] || ""].join("").trim() ||
        [leg.first_name, leg.last_name].filter(Boolean).join(" ");
      const party = leg["@_party"] || "";
      const state = leg["@_state"] || "";
      const vote = rv.vote || rv["vote-cast"] || "";
      if (bioguide) members.push({ bioguide, name, party, state, vote: String(vote) });
    }
  } else {
    const rcv = parsed["roll_call_vote"] || parsed["rollcall_vote"] || {};
    const membersSection = rcv.members || {};
    const memberList = membersSection.member || [];
    const arr = Array.isArray(memberList) ? memberList : [memberList];
    for (const m of arr) {
      if (!m) continue;
      const bioguide = m.bioguide_id || m.lis_member_id || "";
      const name = `${m.first_name || ""} ${m.last_name || ""}`.trim();
      const party = m.party || "";
      const state = m.state || "";
      const vote = m.vote_cast || "";
      if (bioguide) members.push({ bioguide, name, party, state, vote: String(vote) });
    }
  }

  return members;
}

async function ingestVotesForBill(
  sb: SupabaseClient,
  apiKey: string,
  bill: (typeof TRACKED_BILLS)[number],
) {
  const slug = bill.slug;
  const log: string[] = [];
  let totalVotes = 0;

  let outcomeId = await findOutcomeIdBySlug(sb, slug);
  if (!outcomeId) {
    outcomeId = await upsertOutcome(sb, {
      title: bill.name,
      type: "legislation",
      status: "introduced",
      official_url: `https://www.congress.gov/bill/${bill.congress}th-congress/${billUrlType(bill.type)}/${bill.number}`,
      bill_slug: slug,
    });
  }

  const data = await cg(apiKey, `/bill/${bill.congress}/${bill.type}/${bill.number}/actions`, { limit: 250 });
  const actions = data.actions || [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const voteActions = actions.filter((a: any) => Array.isArray(a.recordedVotes) && a.recordedVotes.length > 0);

  if (voteActions.length === 0) {
    log.push(`${bill.name}: no recorded votes`);
    return { votes: 0, log };
  }

  for (const action of voteActions) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const rv of action.recordedVotes as any[]) {
      const chamber = (rv.chamber || "").toLowerCase() === "senate" ? "senate" : "house";
      const rollNumber = rv.rollNumber || rv.roll_number;

      await upsertSource(sb, {
        title: `Roll call ${chamber} ${rollNumber}, ${bill.name}`,
        url: rv.url || `https://www.congress.gov/bill/${bill.congress}th-congress/${billUrlType(bill.type)}/${bill.number}`,
        publication: chamber === "senate" ? "Senate Roll Call" : "House Clerk",
        date: rv.date?.slice(0, 10) || null,
        type: "government_record",
      });

      try {
        const voteUrl = rv.url;
        if (!voteUrl) continue;

        const vr = await fetch(voteUrl, {
          headers: {
            "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: info@anticorruptionaction.org)",
            Accept: "application/xml, text/xml, */*",
          },
          redirect: "follow",
        });
        if (!vr.ok) continue;
        await sleep(500);
        const rawText = await vr.text();
        const parsed = xmlParser.parse(rawText);
        const members = extractMembersFromXml(parsed, chamber);

        for (const m of members) {
          if (!m.bioguide) continue;
          const position = normalizePosition(m.vote);

          const personId = await upsertEntity(sb, {
            name: m.name || m.bioguide,
            type: "person",
            description: "Member of Congress",
            internal_key: `bioguide:${m.bioguide}`,
            external_ids: { bioguide: m.bioguide },
            metadata: { party: m.party, state: m.state },
          });

          await upsertVote(sb, {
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

          await upsertRelationship(sb, {
            source_entity_id: personId,
            target_outcome_id: outcomeId,
            relationship_type: "voted_on",
            description: `Vote ${position} on roll call ${rollNumber}`,
            date: rv.date?.slice(0, 10) || null,
            source_url: voteUrl,
            evidence_type: "vote_record",
          });

          totalVotes++;
        }
        log.push(`${bill.name} ${chamber} roll ${rollNumber}: ${members.length} votes`);
      } catch (e) {
        log.push(`${bill.name} ${chamber} roll ${rollNumber}: error - ${(e as Error).message}`);
      }
    }
  }

  return { votes: totalVotes, log };
}

export async function runCongressVotes(sb: SupabaseClient, apiKey: string) {
  const log: string[] = [];
  let totalVotes = 0;

  for (const bill of TRACKED_BILLS) {
    try {
      const result = await ingestVotesForBill(sb, apiKey, bill);
      totalVotes += result.votes;
      log.push(...result.log);
    } catch (e) {
      log.push(`${bill.name}: error - ${(e as Error).message}`);
    }
  }

  log.push(`Total votes ingested: ${totalVotes}`);
  return { success: true, votes: totalVotes, log };
}
