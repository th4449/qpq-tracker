// src/lib/queries/votes.ts
// Roll-call data for the Vote Breakdown page, read from the votes table via
// the RPCs in migration 152. A bill can carry several roll calls (amendments,
// motions, passage); they are kept separate, each with its own tally and its
// own official source URL.

import type { SupabaseClient } from "@supabase/supabase-js";

export type VoteOutcome = {
  id: string;
  title: string;
  status: string | null;
  type: string | null;
  date: string | null;
  last_vote: string | null;
  roll_calls: number;
  vote_rows: number;
};

export type RollCall = {
  chamber: string;
  congress: number | null;
  session: number | null;
  roll_number: number;
  vote_date: string | null;
  source_url: string | null;
  yea: number;
  nay: number;
  present: number;
  not_voting: number;
};

export type MemberVote = {
  member_entity_id: string;
  member_name: string;
  party: string | null;
  state: string | null;
  vote_position: string;
  vote_date: string | null;
  source_url: string | null;
};

// The URL key for one roll call, e.g. "house:723".
export function rollCallKey(rc: Pick<RollCall, "chamber" | "roll_number">): string {
  return `${rc.chamber}:${rc.roll_number}`;
}

// Outcomes with recorded roll calls, most recently voted first.
export async function listVoteOutcomes(
  supabase: SupabaseClient,
  limit = 300,
): Promise<VoteOutcome[]> {
  const { data, error } = await supabase.rpc("get_vote_outcomes", { p_limit: limit });
  if (error) throw new Error(`Failed to list vote outcomes: ${error.message}`);
  return ((data ?? []) as VoteOutcome[]).map((o) => ({
    ...o,
    roll_calls: Number(o.roll_calls ?? 0),
    vote_rows: Number(o.vote_rows ?? 0),
  }));
}

// One outcome by id, for deep links to bills outside the recent list.
export async function getVoteOutcomeById(
  supabase: SupabaseClient,
  id: string,
): Promise<VoteOutcome | null> {
  const { data } = await supabase
    .from("policy_outcomes")
    .select("id, title, status, type, date")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return { ...data, last_vote: null, roll_calls: 0, vote_rows: 0 };
}

// Every roll call recorded for an outcome, with its tally.
export async function getOutcomeRollCalls(
  supabase: SupabaseClient,
  outcomeId: string,
): Promise<RollCall[]> {
  const { data, error } = await supabase.rpc("get_outcome_roll_calls", {
    p_outcome_id: outcomeId,
  });
  if (error) throw new Error(`Failed to load roll calls: ${error.message}`);
  return ((data ?? []) as RollCall[]).map((rc) => ({
    ...rc,
    yea: Number(rc.yea ?? 0),
    nay: Number(rc.nay ?? 0),
    present: Number(rc.present ?? 0),
    not_voting: Number(rc.not_voting ?? 0),
  }));
}

// Each member's position on one roll call.
export async function getRollCallVotes(
  supabase: SupabaseClient,
  outcomeId: string,
  chamber: string,
  rollNumber: number,
): Promise<MemberVote[]> {
  const { data, error } = await supabase.rpc("get_roll_call_votes", {
    p_outcome_id: outcomeId,
    p_chamber: chamber,
    p_roll_number: rollNumber,
  });
  if (error) throw new Error(`Failed to load roll-call votes: ${error.message}`);
  return (data ?? []) as MemberVote[];
}
