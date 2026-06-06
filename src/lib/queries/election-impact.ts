// src/lib/queries/election-impact.ts
//
// Query module for the Elections page. Returns race-level data showing
// the full influence chain: who donated → which candidate → did they
// win → how did they vote on key legislation.
//
// This replaces the Sankey view with a more investigative layout that
// tells the QPQ story race-by-race.

import { createClient } from "@/lib/supabase/server";

export type DonorSummary = {
  entityId: string;
  name: string;
  type: string;
  totalGiven: number;
  sectors: string[];
};

export type VoteSummary = {
  outcomeId: string;
  title: string;
  votePosition: string;
  status: string | null;
};

export type RaceCard = {
  candidateId: string;
  candidateName: string;
  party: string | null;
  office: string;
  state: string;
  district: string | null;
  electionYear: number;
  won: boolean;
  totalRaised: number;
  totalPacMoney: number;
  ieOpposingMoney: number;
  topDonors: DonorSummary[];
  topOpposers: DonorSummary[];
  keyVotes: VoteSummary[];
  donorSectors: string[];
};

export type ElectionImpactData = {
  races: RaceCard[];
  stats: {
    totalRaces: number;
    pacFundedWinners: number;
    pacTargetedDefeats: number;
    fullChainCandidates: number;
    totalPacMoney: number;
    cycles: number[];
  };
};

export async function getElectionImpact(opts: {
  year?: number;
  state?: string;
  party?: string;
  limit?: number;
} = {}): Promise<ElectionImpactData> {
  const supabase = await createClient();
  const limit = opts.limit ?? 30;

  // Step 1: Get election results with the most PAC money (both winners and losers)
  let query = supabase
    .from("election_results")
    .select("candidate_entity_id, election_year, office, state, district, party, total_raised, total_pac_money, won")
    .not("total_pac_money", "is", null)
    .gt("total_pac_money", 0)
    .order("total_pac_money", { ascending: false })
    .limit(limit);

  if (opts.year) query = query.eq("election_year", opts.year);
  if (opts.state) query = query.eq("state", opts.state);
  if (opts.party) query = query.eq("party", opts.party);

  const { data: races } = await query;
  if (!races || races.length === 0) {
    return {
      races: [],
      stats: { totalRaces: 0, pacFundedWinners: 0, pacTargetedDefeats: 0, fullChainCandidates: 0, totalPacMoney: 0, cycles: [] },
    };
  }

  // Step 2: Get candidate names
  const candidateIds = Array.from(new Set(races.map((r) => r.candidate_entity_id)));
  const { data: candidates } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("id", candidateIds);

  const candidateMap = new Map(
    (candidates ?? []).map((c) => [c.id, c])
  );

  // Step 3: Get top donors for each candidate (top 5 by amount)
  // Include metadata so we can separate supportive donations from
  // IE-opposing spending (money spent AGAINST a candidate).
  const { data: donations } = await supabase
    .from("donations")
    .select("donor_id, recipient_id, amount, type, metadata")
    .in("recipient_id", candidateIds)
    .order("amount", { ascending: false })
    .limit(2000);

  // Aggregate supportive donations and opposing spending separately
  const donorAgg = new Map<string, Map<string, number>>();
  const opposingAgg = new Map<string, Map<string, number>>();
  for (const d of donations ?? []) {
    const meta = d.metadata as Record<string, string> | null;
    const isOpposing = d.type === "independent_expenditure" && meta?.support_oppose === "O";
    const targetMap = isOpposing ? opposingAgg : donorAgg;
    if (!targetMap.has(d.recipient_id)) targetMap.set(d.recipient_id, new Map());
    const recipMap = targetMap.get(d.recipient_id)!;
    recipMap.set(d.donor_id, (recipMap.get(d.donor_id) || 0) + Number(d.amount));
  }

  // Get donor entity details (both supportive and opposing)
  const allDonorIds = new Set<string>();
  donorAgg.forEach((recipMap) => {
    recipMap.forEach((_, donorId) => allDonorIds.add(donorId));
  });
  opposingAgg.forEach((recipMap) => {
    recipMap.forEach((_, donorId) => allDonorIds.add(donorId));
  });

  const { data: donorEntities } = await supabase
    .from("entities")
    .select("id, name, type, sectors")
    .in("id", Array.from(allDonorIds));

  const donorEntityMap = new Map(
    (donorEntities ?? []).map((e) => [e.id, e])
  );

  // Step 4: Get key votes for each candidate
  const { data: votes } = await supabase
    .from("votes")
    .select("member_entity_id, outcome_id, vote_position")
    .in("member_entity_id", candidateIds)
    .limit(5000);

  const outcomeIds = Array.from(new Set((votes ?? []).map((v) => v.outcome_id)));
  const { data: outcomes } = outcomeIds.length > 0
    ? await supabase.from("policy_outcomes").select("id, title, status").in("id", outcomeIds)
    : { data: [] };

  const outcomeMap = new Map(
    (outcomes ?? []).map((o) => [o.id, o])
  );

  // Build vote map: candidateId → [{ outcomeId, title, position, status }]
  const voteMap = new Map<string, VoteSummary[]>();
  for (const v of votes ?? []) {
    const outcome = outcomeMap.get(v.outcome_id);
    if (!outcome) continue;
    if (!voteMap.has(v.member_entity_id)) voteMap.set(v.member_entity_id, []);
    voteMap.get(v.member_entity_id)!.push({
      outcomeId: v.outcome_id,
      title: outcome.title,
      votePosition: v.vote_position,
      status: outcome.status,
    });
  }

  // Step 5: Assemble race cards
  const raceCards: RaceCard[] = races.map((r) => {
    const candidate = candidateMap.get(r.candidate_entity_id);
    const recipDonors = donorAgg.get(r.candidate_entity_id);
    const recipOpposers = opposingAgg.get(r.candidate_entity_id);

    // Build top 5 supportive donors sorted by amount
    const topDonors: DonorSummary[] = [];
    if (recipDonors) {
      const sorted = Array.from(recipDonors.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      for (const [donorId, totalGiven] of sorted) {
        const entity = donorEntityMap.get(donorId);
        topDonors.push({
          entityId: donorId,
          name: entity?.name ?? "Unknown",
          type: entity?.type ?? "organization",
          totalGiven,
          sectors: entity?.sectors ?? [],
        });
      }
    }

    // Build top 5 opposing spenders sorted by amount
    const topOpposers: DonorSummary[] = [];
    let ieOpposingMoney = 0;
    if (recipOpposers) {
      const sorted = Array.from(recipOpposers.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      for (const [donorId, totalGiven] of sorted) {
        const entity = donorEntityMap.get(donorId);
        topOpposers.push({
          entityId: donorId,
          name: entity?.name ?? "Unknown",
          type: entity?.type ?? "organization",
          totalGiven,
          sectors: entity?.sectors ?? [],
        });
      }
      // Total opposing spend across ALL opposers (not just top 5)
      ieOpposingMoney = Array.from(recipOpposers.values()).reduce((sum, v) => sum + v, 0);
    }

    // Collect all sectors from supportive donors
    const donorSectors = Array.from(new Set(topDonors.flatMap((d) => d.sectors)));

    return {
      candidateId: r.candidate_entity_id,
      candidateName: candidate?.name ?? "Unknown",
      party: r.party,
      office: r.office,
      state: r.state,
      district: r.district,
      electionYear: r.election_year,
      won: r.won,
      totalRaised: Number(r.total_raised || 0),
      totalPacMoney: Number(r.total_pac_money || 0),
      ieOpposingMoney,
      topDonors,
      topOpposers,
      keyVotes: voteMap.get(r.candidate_entity_id) ?? [],
      donorSectors,
    };
  });

  // Step 6: Compute summary stats
  const { count: totalRaces } = await supabase
    .from("election_results")
    .select("id", { count: "exact", head: true });

  const { data: cycleRows } = await supabase
    .from("election_results")
    .select("election_year")
    .order("election_year");

  const cycles = Array.from(new Set((cycleRows ?? []).map((r) => r.election_year)));

  return {
    races: raceCards,
    stats: {
      totalRaces: totalRaces ?? 0,
      pacFundedWinners: raceCards.filter((r) => r.won).length,
      pacTargetedDefeats: raceCards.filter((r) => !r.won && r.ieOpposingMoney > 0).length,
      fullChainCandidates: raceCards.filter((r) => r.keyVotes.length > 0).length,
      totalPacMoney: raceCards.reduce((sum, r) => sum + r.totalPacMoney + r.ieOpposingMoney, 0),
      cycles,
    },
  };
}
