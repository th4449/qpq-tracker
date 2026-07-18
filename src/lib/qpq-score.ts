// src/lib/qpq-score.ts
// QPQ (Quid Pro Quo) Score — a metric measuring how often a legislator's
// votes align with the advocacy positions of their donors.
//
// Methodology:
//   1. Find all entities that donated to the legislator (donors).
//   2. Find all policy outcomes those donors advocated_for or advocated_against.
//   3. Check the legislator's votes on those outcomes.
//   4. Score = aligned votes / total trackable votes.
//
// A vote is "aligned" when:
//   - Donor advocated_for the bill AND legislator voted yea
//   - Donor advocated_against the bill AND legislator voted nay
//
// Score ranges 0.0 to 1.0. Higher = more alignment with donor interests.
// Score is null if there are no trackable votes (no overlap between
// donor advocacy and legislator voting record).
//
// IMPORTANT: This metric measures correlation, not causation. A high QPQ
// Score does not prove corruption — legislators may genuinely agree with
// their donors' policy positions. The value of this metric is transparency.

import { createServiceClient } from "@/lib/supabase/server";

export type QPQResult = {
  score: number | null;
  alignedVotes: number;
  totalTrackable: number;
  donorCount: number;
  // Breakdown of each trackable vote
  details: {
    outcomeId: string;
    outcomeTitle: string;
    votePosition: string;
    donorAdvocacy: "for" | "against";
    donorName: string;
    aligned: boolean;
  }[];
};

export async function computeQPQScore(entityId: string): Promise<QPQResult> {
  const supabase = createServiceClient();

  // Step 1: Find donors (entities that donated to this legislator)
  const { data: donations } = await supabase
    .from("donations")
    .select("donor_id")
    .eq("recipient_id", entityId);

  const donorIds = Array.from(new Set((donations ?? []).map((d) => d.donor_id)));
  if (donorIds.length === 0) {
    return { score: null, alignedVotes: 0, totalTrackable: 0, donorCount: 0, details: [] };
  }

  // Step 2: Find outcomes those donors advocated for/against
  // Chunk donor IDs to avoid URL length limits
  const advocacyMap = new Map<string, { type: "for" | "against"; donorId: string }[]>();
  for (let i = 0; i < donorIds.length; i += 50) {
    const chunk = donorIds.slice(i, i + 50);
    const { data: rels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_outcome_id, relationship_type")
      .in("source_entity_id", chunk)
      .in("relationship_type", ["advocated_for", "advocated_against"])
      .not("target_outcome_id", "is", null);

    for (const r of rels ?? []) {
      if (!r.target_outcome_id) continue;
      const existing = advocacyMap.get(r.target_outcome_id) || [];
      existing.push({
        type: r.relationship_type === "advocated_for" ? "for" : "against",
        donorId: r.source_entity_id,
      });
      advocacyMap.set(r.target_outcome_id, existing);
    }
  }

  if (advocacyMap.size === 0) {
    return { score: null, alignedVotes: 0, totalTrackable: 0, donorCount: donorIds.length, details: [] };
  }

  // Step 3: Get legislator's votes on those outcomes
  const outcomeIds = Array.from(advocacyMap.keys());
  const { data: votes } = await supabase
    .from("votes")
    .select("outcome_id, vote_position")
    .eq("member_entity_id", entityId)
    .in("outcome_id", outcomeIds.slice(0, 100));

  if (!votes || votes.length === 0) {
    return { score: null, alignedVotes: 0, totalTrackable: 0, donorCount: donorIds.length, details: [] };
  }

  // Step 4: Look up donor names and outcome titles for details
  const relevantDonorIds = new Set<string>();
  Array.from(advocacyMap.values()).forEach((entries) => {
    for (const e of entries) relevantDonorIds.add(e.donorId);
  });

  const [{ data: donorEntities }, { data: outcomes }] = await Promise.all([
    supabase.from("entities").select("id, name").in("id", Array.from(relevantDonorIds).slice(0, 100)),
    supabase.from("policy_outcomes").select("id, title").in("id", outcomeIds.slice(0, 100)),
  ]);

  const donorNameMap = new Map((donorEntities ?? []).map((e) => [e.id, e.name]));
  const outcomeTitleMap = new Map((outcomes ?? []).map((o) => [o.id, o.title]));

  // Step 5: Compute alignment
  let aligned = 0;
  let total = 0;
  const details: QPQResult["details"] = [];

  for (const vote of votes) {
    if (!vote.outcome_id) continue;
    // Skip abstentions
    if (vote.vote_position !== "yea" && vote.vote_position !== "nay") continue;

    const advocacy = advocacyMap.get(vote.outcome_id);
    if (!advocacy) continue;

    // Use the most common advocacy position from donors
    // (if multiple donors advocated both for and against, take the majority)
    const forCount = advocacy.filter((a) => a.type === "for").length;
    const againstCount = advocacy.filter((a) => a.type === "against").length;
    const dominantPosition = forCount >= againstCount ? "for" : "against";
    const representativeDonor = advocacy.find((a) => a.type === dominantPosition);

    const isAligned =
      (dominantPosition === "for" && vote.vote_position === "yea") ||
      (dominantPosition === "against" && vote.vote_position === "nay");

    if (isAligned) aligned++;
    total++;

    details.push({
      outcomeId: vote.outcome_id,
      outcomeTitle: outcomeTitleMap.get(vote.outcome_id) || vote.outcome_id,
      votePosition: vote.vote_position,
      donorAdvocacy: dominantPosition,
      donorName: donorNameMap.get(representativeDonor?.donorId || "") || "Unknown donor",
      aligned: isAligned,
    });
  }

  return {
    score: total > 0 ? aligned / total : null,
    alignedVotes: aligned,
    totalTrackable: total,
    donorCount: donorIds.length,
    details,
  };
}
