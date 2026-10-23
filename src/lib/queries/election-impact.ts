// src/lib/queries/election-impact.ts
//
// Query module for the Elections page. All aggregation runs in the
// get_election_impact() SQL function (migration 292): PostgREST caps every
// request at 1,000 rows, so the previous .limit(2000)/.limit(5000) slices
// silently truncated donations and votes.
//
// What the function returns, per candidate-cycle row:
//   totalPacMoney    tracked direct PAC contributions (type=pac, donor is a
//                    PAC that is not a candidate committee, items <= $5,000)
//   ieSupportMoney   independent expenditures supporting the candidate
//   ieOpposingMoney  independent expenditures opposing the candidate
// These are separate measures and are never summed.
//
// `won` is null unless the row carries a result source
// (metadata.result_source_url / result_source). FEC financial-summary rows
// default to won=false and the roster-seeded rows defaulted to won=true;
// neither is an election result, so the page never shows Won/Lost for them.

import { createServiceClient } from "@/lib/supabase/server";

export type MoneyKind = "direct" | "ie_support" | "ie_oppose";

export type DonorSummary = {
  entityId: string;
  name: string;
  type: string;
  totalGiven: number;
  kind: MoneyKind;
  sectors: string[];
};

export type VoteSummary = {
  outcomeId: string;
  title: string;
  votePosition: string;
  status: string | null;
  voteDate: string | null;
};

export type RaceCard = {
  rowId: string;
  candidateId: string;
  candidateName: string;
  party: string | null;
  office: string;
  state: string;
  district: string | null;
  electionYear: number;
  electionDate: string;
  // null = no sourced result for this row
  won: boolean | null;
  resultSourced: boolean;
  resultSourceUrl: string | null;
  incumbent: boolean | null;
  totalRaised: number | null;
  // true only for rows whose total_raised came from an FEC candidate summary
  totalRaisedSourced: boolean;
  sourceUrl: string | null;
  totalPacMoney: number;
  ieSupportMoney: number;
  ieOpposingMoney: number;
  topDonors: DonorSummary[];
  topOpposers: DonorSummary[];
  // votes dated after the election, one per outcome, newest first (max 10)
  keyVotes: VoteSummary[];
  votesAfterCount: number;
  votesBeforeCount: number;
  donorSectors: string[];
};

export type Year2024Stats = {
  candidates: number;
  backedDirect: number;
  backedIe: number;
  sourcedResults: number;
  backedDirectSourced: number;
  backedDirectWinners: number;
  opposedSourced: number;
  opposedDefeats: number;
  pacDirectTotal: number;
  ieSupportTotal: number;
  ieOpposeTotal: number;
};

export type ElectionImpactData = {
  races: RaceCard[];
  stats: {
    totalRows: number;
    candidateCycles: number;
    quarantinedRows: number;
    sourcedResultRows: number;
    cycles: number[];
    shown: number;
    shownWithDonorsAndPostElectionVotes: number;
    year2024: Year2024Stats;
  };
};

type RpcDonor = {
  entityId: string;
  name: string;
  type: string;
  totalGiven: number | string;
  kind: MoneyKind;
  sectors: string[] | null;
};

type RpcVote = {
  outcomeId: string;
  title: string;
  votePosition: string;
  status: string | null;
  voteDate: string | null;
};

type RpcRace = {
  rowId: string;
  candidateId: string;
  candidateName: string;
  party: string | null;
  office: string;
  state: string;
  district: string | null;
  electionYear: number;
  electionDate: string;
  won: boolean | null;
  resultSourced: boolean;
  resultSourceUrl: string | null;
  incumbent: boolean | null;
  totalRaised: number | string | null;
  totalRaisedSourced: boolean;
  sourceUrl: string | null;
  totalPacMoney: number | string;
  ieSupportMoney: number | string;
  ieOpposingMoney: number | string;
  topDonors: RpcDonor[] | null;
  topOpposers: RpcDonor[] | null;
  keyVotes: RpcVote[] | null;
  votesAfterCount: number;
  votesBeforeCount: number;
};

type RpcStats2024 = {
  candidates: number;
  backed_direct: number;
  backed_ie: number;
  sourced_results: number;
  backed_direct_sourced: number;
  backed_direct_winners: number;
  opposed_sourced: number;
  opposed_defeats: number;
  pac_direct_total: number | string;
  ie_support_total: number | string;
  ie_oppose_total: number | string;
};

type RpcPayload = {
  races: RpcRace[] | null;
  stats: {
    totalRows: number;
    candidateCycles: number;
    quarantinedRows: number;
    sourcedResultRows: number;
    cycles: number[] | null;
    shown: number;
    shownWithDonorsAndPostElectionVotes: number;
    year2024: RpcStats2024 | null;
  };
};

const EMPTY_2024: Year2024Stats = {
  candidates: 0,
  backedDirect: 0,
  backedIe: 0,
  sourcedResults: 0,
  backedDirectSourced: 0,
  backedDirectWinners: 0,
  opposedSourced: 0,
  opposedDefeats: 0,
  pacDirectTotal: 0,
  ieSupportTotal: 0,
  ieOpposeTotal: 0,
};

const EMPTY: ElectionImpactData = {
  races: [],
  stats: {
    totalRows: 0,
    candidateCycles: 0,
    quarantinedRows: 0,
    sourcedResultRows: 0,
    cycles: [],
    shown: 0,
    shownWithDonorsAndPostElectionVotes: 0,
    year2024: EMPTY_2024,
  },
};

const num = (v: number | string | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

function mapDonor(d: RpcDonor): DonorSummary {
  return {
    entityId: d.entityId,
    name: d.name ?? "Unknown",
    type: d.type ?? "organization",
    totalGiven: num(d.totalGiven),
    kind: d.kind,
    sectors: d.sectors ?? [],
  };
}

// Exported so the mapping can be unit-tested without a database.
export function mapRace(r: RpcRace): RaceCard {
  const topDonors = (r.topDonors ?? []).map(mapDonor);
  const topOpposers = (r.topOpposers ?? []).map(mapDonor);
  return {
    rowId: r.rowId,
    candidateId: r.candidateId,
    candidateName: r.candidateName ?? "Unknown",
    party: r.party,
    office: r.office,
    state: r.state,
    district: r.district,
    electionYear: r.electionYear,
    electionDate: r.electionDate,
    won: r.resultSourced ? r.won : null,
    resultSourced: !!r.resultSourced,
    resultSourceUrl: r.resultSourceUrl ?? null,
    incumbent: r.incumbent ?? null,
    totalRaised: r.totalRaised == null ? null : num(r.totalRaised),
    totalRaisedSourced: !!r.totalRaisedSourced,
    sourceUrl: r.sourceUrl ?? null,
    totalPacMoney: num(r.totalPacMoney),
    ieSupportMoney: num(r.ieSupportMoney),
    ieOpposingMoney: num(r.ieOpposingMoney),
    topDonors,
    topOpposers,
    keyVotes: (r.keyVotes ?? []).map((v) => ({
      outcomeId: v.outcomeId,
      title: v.title,
      votePosition: v.votePosition,
      status: v.status,
      voteDate: v.voteDate,
    })),
    votesAfterCount: num(r.votesAfterCount),
    votesBeforeCount: num(r.votesBeforeCount),
    donorSectors: Array.from(new Set(topDonors.flatMap((d) => d.sectors))),
  };
}

export function mapStats2024(s: RpcStats2024 | null | undefined): Year2024Stats {
  if (!s) return EMPTY_2024;
  return {
    candidates: num(s.candidates),
    backedDirect: num(s.backed_direct),
    backedIe: num(s.backed_ie),
    sourcedResults: num(s.sourced_results),
    backedDirectSourced: num(s.backed_direct_sourced),
    backedDirectWinners: num(s.backed_direct_winners),
    opposedSourced: num(s.opposed_sourced),
    opposedDefeats: num(s.opposed_defeats),
    pacDirectTotal: num(s.pac_direct_total),
    ieSupportTotal: num(s.ie_support_total),
    ieOpposeTotal: num(s.ie_oppose_total),
  };
}

export async function getElectionImpact(opts: {
  year?: number;
  state?: string;
  party?: string;
  limit?: number;
} = {}): Promise<ElectionImpactData> {
  // Service role: the function walks ~17k donation rows and ~10k votes and
  // takes 2-8 s on the shared database; the anon role's 3 s statement
  // timeout would cut it off. Read-only.
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_election_impact", {
    p_year: opts.year ?? null,
    p_state: opts.state ?? null,
    p_party: opts.party ?? null,
    p_limit: opts.limit ?? 100,
  });

  if (error) {
    console.error("get_election_impact RPC error:", error);
    return EMPTY;
  }
  const payload = data as RpcPayload | null;
  if (!payload) return EMPTY;

  const races = (payload.races ?? []).map(mapRace);
  const s = payload.stats;
  return {
    races,
    stats: {
      totalRows: num(s.totalRows),
      candidateCycles: num(s.candidateCycles),
      quarantinedRows: num(s.quarantinedRows),
      sourcedResultRows: num(s.sourcedResultRows),
      cycles: (s.cycles ?? []).map((y) => Number(y)).sort((a, b) => b - a),
      shown: num(s.shown),
      shownWithDonorsAndPostElectionVotes: num(s.shownWithDonorsAndPostElectionVotes),
      year2024: mapStats2024(s.year2024),
    },
  };
}
