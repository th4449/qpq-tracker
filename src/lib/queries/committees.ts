// src/lib/queries/committees.ts
// Query functions for committee influence scoring.
// Calculates an influence score for each congressional committee based on:
//   1. Total tracked donations received by committee members
//   2. Number of members with donation records
//   3. Average donation per member (concentration)
//   4. Number of distinct donor sectors targeting the committee
//
// The score is a composite rank, not a dollar figure, so it avoids
// the credibility pitfalls of presenting partial totals as absolutes.

import { createServiceClient } from "@/lib/supabase/server";

export interface CommitteeInfluenceRow {
  id: string;
  name: string;
  memberCount: number;
  membersWithDonations: number;
  totalDonationsToMembers: number;
  donationCount: number;
  avgPerMember: number;
  topDonorSectors: string[];
  influenceScore: number;
  topMembers: { id: string; name: string; total: number }[];
}

// Fetch influence data for all committees (legislative_body entities).
// Returns them sorted by composite influence score descending.
export async function getCommitteeInfluenceScores(): Promise<
  CommitteeInfluenceRow[]
> {
  const supabase = createServiceClient();

  // Step 1: Get all committees and their members
  const { data: committees } = await supabase
    .from("entities")
    .select("id, name")
    .eq("type", "legislative_body")
    .order("name");

  if (!committees || committees.length === 0) return [];

  // Step 2: Get all member_of relationships pointing to legislative_body
  const { data: memberships } = await supabase
    .from("relationships")
    .select(
      "source_entity_id, target_entity_id"
    )
    .eq("relationship_type", "member_of")
    .in(
      "target_entity_id",
      committees.map((c) => c.id)
    );

  if (!memberships) return [];

  // Build committee → member IDs map
  const committeeMemberMap = new Map<string, Set<string>>();
  for (const m of memberships) {
    const set =
      committeeMemberMap.get(m.target_entity_id) || new Set<string>();
    set.add(m.source_entity_id);
    committeeMemberMap.set(m.target_entity_id, set);
  }

  // Collect all unique member IDs
  const allMemberIds = new Set<string>();
  for (const set of Array.from(committeeMemberMap.values())) {
    for (const mid of Array.from(set)) {
      allMemberIds.add(mid);
    }
  }
  const memberIdArr = Array.from(allMemberIds);

  if (memberIdArr.length === 0) return [];

  // Step 3: Fetch donations where recipient is a committee member
  // Use batching to avoid URL-length limits on large IN clauses
  const BATCH = 200;
  const allDonations: {
    recipient_id: string;
    amount: number;
    donor_id: string;
  }[] = [];

  for (let i = 0; i < memberIdArr.length; i += BATCH) {
    const batch = memberIdArr.slice(i, i + BATCH);
    const { data } = await supabase
      .from("donations")
      .select("recipient_id, amount, donor_id, type, metadata")
      .in("recipient_id", batch);
    if (data) allDonations.push(...data);
  }

  // Build member → total received map.
  // Exclude IE-opposing spending — that money was spent AGAINST the
  // member, not received by them. Counting it inflates the committee
  // influence score and total.
  const memberTotalMap = new Map<
    string,
    { total: number; count: number; donorIds: Set<string> }
  >();
  for (const d of allDonations) {
    const meta = (d as Record<string, unknown>).metadata as Record<string, string> | null;
    if ((d as Record<string, unknown>).type === "independent_expenditure" && meta?.support_oppose === "O") continue;
    const existing = memberTotalMap.get(d.recipient_id);
    if (existing) {
      existing.total += d.amount || 0;
      existing.count += 1;
      existing.donorIds.add(d.donor_id);
    } else {
      memberTotalMap.set(d.recipient_id, {
        total: d.amount || 0,
        count: 1,
        donorIds: new Set([d.donor_id]),
      });
    }
  }

  // Step 4: Fetch member names for top-member display
  const membersWithData = Array.from(memberTotalMap.keys());
  const memberNameMap = new Map<string, string>();

  for (let i = 0; i < membersWithData.length; i += BATCH) {
    const batch = membersWithData.slice(i, i + BATCH);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    if (data) {
      for (const e of data) {
        memberNameMap.set(e.id, e.name);
      }
    }
  }

  // Step 5: Fetch donor sectors for sector concentration analysis
  const allDonorIds = new Set<string>();
  for (const d of allDonations) {
    allDonorIds.add(d.donor_id);
  }
  const donorIdArr = Array.from(allDonorIds);
  const donorSectorMap = new Map<string, string[]>();

  for (let i = 0; i < donorIdArr.length; i += BATCH) {
    const batch = donorIdArr.slice(i, i + BATCH);
    const { data } = await supabase
      .from("entities")
      .select("id, sectors")
      .in("id", batch);
    if (data) {
      for (const e of data) {
        if (e.sectors && e.sectors.length > 0) {
          donorSectorMap.set(e.id, e.sectors);
        }
      }
    }
  }

  // Step 6: Compute influence score for each committee
  const results: CommitteeInfluenceRow[] = [];

  for (const committee of committees) {
    const members = committeeMemberMap.get(committee.id);
    if (!members || members.size === 0) continue;

    const memberArr = Array.from(members);
    let totalDonations = 0;
    let donationCount = 0;
    let membersWithDonations = 0;
    const sectorCounts = new Map<string, number>();
    const memberTotals: { id: string; name: string; total: number }[] = [];

    for (const mid of memberArr) {
      const mdata = memberTotalMap.get(mid);
      if (!mdata) continue;
      membersWithDonations += 1;
      totalDonations += mdata.total;
      donationCount += mdata.count;

      memberTotals.push({
        id: mid,
        name: memberNameMap.get(mid) || "Unknown",
        total: mdata.total,
      });

      // Count sectors of donors to this member
      for (const did of Array.from(mdata.donorIds)) {
        const sectors = donorSectorMap.get(did);
        if (sectors) {
          for (const s of sectors) {
            sectorCounts.set(s, (sectorCounts.get(s) || 0) + 1);
          }
        }
      }
    }

    // Sort member totals descending, take top 5
    memberTotals.sort((a, b) => b.total - a.total);
    const topMembers = memberTotals.slice(0, 5);

    // Top donor sectors by count
    const topDonorSectors = Array.from(sectorCounts.entries())
      .filter(([s]) => s !== "government_operations")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([s]) => s);

    const avgPerMember =
      membersWithDonations > 0
        ? totalDonations / membersWithDonations
        : 0;

    // Composite influence score:
    //   - 50% weight on total donations (log-scaled to compress range)
    //   - 25% weight on donation count (engagement breadth)
    //   - 15% weight on sector diversity (how many industries target this committee)
    //   - 10% weight on member count (committee size / jurisdiction breadth)
    const logTotal =
      totalDonations > 0 ? Math.log10(totalDonations) : 0;
    const logCount = donationCount > 0 ? Math.log10(donationCount) : 0;
    const sectorDiversity = sectorCounts.size;

    const influenceScore =
      logTotal * 50 +
      logCount * 25 +
      sectorDiversity * 15 +
      members.size * 0.1;

    results.push({
      id: committee.id,
      name: committee.name,
      memberCount: members.size,
      membersWithDonations,
      totalDonationsToMembers: totalDonations,
      donationCount,
      avgPerMember,
      topDonorSectors,
      influenceScore: Math.round(influenceScore * 100) / 100,
      topMembers,
    });
  }

  // Sort by influence score descending
  results.sort((a, b) => b.influenceScore - a.influenceScore);

  return results;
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

  // Get members
  const { data: memberships } = await supabase
    .from("relationships")
    .select(
      "source_entity_id, description, source:entities!source_entity_id(id, name, type)"
    )
    .eq("target_entity_id", committeeId)
    .eq("relationship_type", "member_of");

  return {
    committee,
    members: (memberships || []).map((m) => ({
      ...(m.source as unknown as { id: string; name: string; type: string }),
      role: m.description || "Member",
    })),
  };
}
