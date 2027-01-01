// src/lib/queries/committees.ts
// Query functions for committee influence scoring.
//
// All aggregation happens in get_committee_influence_data() (migration 293).
// The previous version read member_of rows and donations through supabase-js,
// which PostgREST caps at 1,000 rows per request: the page showed "82
// committees, 18 members with donations, $395.6M" against 3,749 memberships
// and 528 members in the table. It also summed a member once per committee
// AND per subcommittee, counted IE support as receipts, and divided by
// members-with-donations while labelling the result "Avg / Member".
//
// What the SQL returns per committee:
//   member_count            members whose own chamber (latest vote, else
//                           metadata.chamber, else latest federal election
//                           office) matches the committee's chamber, taken
//                           from metadata.chamber or the congress.gov system
//                           code in committee_url (hs*/hl* House, ss*/sl*/sp*
//                           Senate; joint committees are not filtered)
//   members_dropped         memberships set aside because the chambers
//                           disagree (the data defect behind "Appropriations
//                           Committee" hsap00 carrying 14 senators)
//   direct_total            countable direct contributions to those members,
//                           all cycles, each member counted once
//   ie_support / ie_oppose  independent expenditures for / against those
//                           members, kept apart from receipts
// member_of has no dates (2 of 3,749 rows), so every figure is the member's
// all-cycle tracked receipts, not receipts during committee tenure, and
// there is no non-member baseline to compare against.
//
// The score is a composite rank, not a dollar figure, so it avoids
// the credibility pitfalls of presenting partial totals as absolutes.

import { createServiceClient } from "@/lib/supabase/server";

export interface CommitteeInfluenceRow {
  id: string;
  name: string;
  chamber: string | null;
  systemCode: string | null;
  memberCount: number;
  membersDropped: number;
  membersWithDonations: number;
  // Countable direct contributions, all cycles, each member once.
  totalDonationsToMembers: number;
  donationCount: number;
  // Independent expenditures for / against the members — never receipts.
  ieSupport: number;
  ieOppose: number;
  // totalDonationsToMembers / memberCount (all members, not only those with data).
  avgPerMember: number;
  topDonorSectors: string[];
  sectorCount: number;
  influenceScore: number;
  topMembers: { id: string; name: string; total: number }[];
}

export interface CommitteeInfluenceData {
  available: boolean;
  unavailableReason: string | null;
  rows: CommitteeInfluenceRow[];
  summary: {
    membershipRows: number;
    membersDropped: number;
    distinctMembers: number;
    membersWithDonations: number;
    // Countable direct receipts summed over distinct members (each once).
    directTotal: number;
    membershipsWithDates: number;
  };
}

type RpcRow = {
  id: string;
  name: string;
  chamber: string | null;
  system_code: string | null;
  member_count: number;
  members_dropped: number;
  members_with_donations: number;
  direct_total: number | string;
  direct_count: number;
  ie_support: number | string;
  ie_oppose: number | string;
  top_members: { id: string; name: string; total: number | string }[];
  top_donor_sectors: string[];
  sector_count: number;
};

type RpcPayload = {
  committees: RpcRow[];
  summary: {
    membership_rows: number;
    members_dropped: number;
    distinct_members: number;
    members_with_donations: number;
    direct_total: number | string;
    memberships_with_dates: number;
  };
};

const num = (v: unknown) => Number(v) || 0;

// Composite influence score:
//   - 50% weight on direct receipts (log-scaled to compress range)
//   - 25% weight on donation count (engagement breadth)
//   - 15% weight on sector diversity (how many industries' donors reach the committee)
//   - 10% weight on member count (committee size / jurisdiction breadth)
function influenceScore(directTotal: number, donationCount: number, sectorCount: number, memberCount: number): number {
  const logTotal = directTotal > 0 ? Math.log10(directTotal) : 0;
  const logCount = donationCount > 0 ? Math.log10(donationCount) : 0;
  const score = logTotal * 50 + logCount * 25 + sectorCount * 15 + memberCount * 0.1;
  return Math.round(score * 100) / 100;
}

// Fetch influence data for all committees (legislative_body entities).
// Rows are sorted by composite influence score descending.
export async function getCommitteeInfluenceData(): Promise<CommitteeInfluenceData> {
  const supabase = createServiceClient();
  const empty: CommitteeInfluenceData = {
    available: false,
    unavailableReason: null,
    rows: [],
    summary: { membershipRows: 0, membersDropped: 0, distinctMembers: 0, membersWithDonations: 0, directTotal: 0, membershipsWithDates: 0 },
  };

  const { data, error } = await supabase.rpc("get_committee_influence_data");
  // Migration 293 is applied (checked 2026-12-08), so an error here is an
  // outage, not a missing function. Throw: /committees is ISR, and the
  // "unavailable" render (which told readers to wait for migration 293) was
  // cached for an hour. A thrown error renders uncached, and ISR keeps
  // serving the last good page. Never fall back to the capped JS
  // aggregation: it produced wrong numbers.
  if (error) throw new Error(`get_committee_influence_data failed: ${error.message}`);
  if (!data) {
    return { ...empty, unavailableReason: "no committee figures were returned" };
  }

  const payload = data as RpcPayload;
  const rows: CommitteeInfluenceRow[] = (payload.committees || []).map((c) => {
    const directTotal = num(c.direct_total);
    const memberCount = num(c.member_count);
    return {
      id: c.id,
      name: c.name,
      chamber: c.chamber,
      systemCode: c.system_code,
      memberCount,
      membersDropped: num(c.members_dropped),
      membersWithDonations: num(c.members_with_donations),
      totalDonationsToMembers: directTotal,
      donationCount: num(c.direct_count),
      ieSupport: num(c.ie_support),
      ieOppose: num(c.ie_oppose),
      avgPerMember: memberCount > 0 ? directTotal / memberCount : 0,
      topDonorSectors: c.top_donor_sectors || [],
      sectorCount: num(c.sector_count),
      influenceScore: influenceScore(directTotal, num(c.direct_count), num(c.sector_count), memberCount),
      topMembers: (c.top_members || []).map((m) => ({ id: m.id, name: m.name, total: num(m.total) })),
    };
  });

  rows.sort((a, b) => b.influenceScore - a.influenceScore);

  return {
    available: true,
    unavailableReason: null,
    rows,
    summary: {
      membershipRows: num(payload.summary?.membership_rows),
      membersDropped: num(payload.summary?.members_dropped),
      distinctMembers: num(payload.summary?.distinct_members),
      membersWithDonations: num(payload.summary?.members_with_donations),
      directTotal: num(payload.summary?.direct_total),
      membershipsWithDates: num(payload.summary?.memberships_with_dates),
    },
  };
}

// Backward-compatible wrapper: rows only.
export async function getCommitteeInfluenceScores(): Promise<CommitteeInfluenceRow[]> {
  return (await getCommitteeInfluenceData()).rows;
}

// Fetch detailed data for a single committee
export async function getCommitteeDetail(committeeId: string) {
  const supabase = createServiceClient();

  const { data: committee } = await supabase
    .from("entities")
    .select("*")
    .eq("id", committeeId)
    .single();

  if (!committee) return null;

  // Get members. A committee has at most ~80 members, well under the
  // PostgREST row cap.
  const { data: memberships } = await supabase
    .from("relationships")
    .select(
      "source_entity_id, description, source:entities!source_entity_id(id, name, type)"
    )
    .eq("target_entity_id", committeeId)
    .eq("relationship_type", "member_of")
    .limit(1000);

  return {
    committee,
    members: (memberships || []).map((m) => ({
      ...(m.source as unknown as { id: string; name: string; type: string }),
      role: m.description || "Member",
    })),
  };
}
