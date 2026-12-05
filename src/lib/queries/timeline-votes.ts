// Recent roll calls for the chronology. The limited row query discovers rolls;
// its sample is never counted. The existing DB RPC totals each whole roll.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOutcomeRollCalls, type RollCall } from "./votes";

type VoteCandidate = Pick<RollCall, "chamber" | "congress" | "session" | "roll_number"> & {
  outcome_id: string;
  roll_question: string | null;
};

type VoteEvent = {
  id: string;
  date: string;
  type: "vote";
  title: string;
  subtitle: string;
  sourceUrl?: string;
};

function timelineRollKey(roll: Pick<VoteCandidate, "chamber" | "congress" | "session" | "roll_number">) {
  return `${roll.chamber}:${roll.congress ?? "unknown"}:${roll.session ?? "unknown"}:${roll.roll_number}`;
}

// The discovery window bounds runtime work; it does not define any vote tally.
export async function getTimelineVoteEvents(supabase: SupabaseClient): Promise<VoteEvent[]> {
  const { data, error } = await supabase.from("votes")
    .select("outcome_id, chamber, congress, session, roll_number, roll_question:metadata->>roll_question")
    .not("vote_date", "is", null)
    .order("vote_date", { ascending: false })
    .limit(200);

  if (error) throw new Error(`Failed to discover recent roll calls: ${error.message}`);

  const candidates = new Map<string, Map<string, string | null>>();
  for (const vote of (data ?? []) as VoteCandidate[]) {
    const rolls = candidates.get(vote.outcome_id) ?? new Map<string, string | null>();
    const key = timelineRollKey(vote);
    if (!rolls.get(key)) rolls.set(key, vote.roll_question);
    candidates.set(vote.outcome_id, rolls);
  }
  const outcomeIds = [...candidates.keys()];
  if (outcomeIds.length === 0) return [];

  const { data: outcomes, error: titleError } = await supabase
    .from("policy_outcomes").select("id, title").in("id", outcomeIds);
  if (titleError) throw new Error(`Failed to load roll-call titles: ${titleError.message}`);
  const titles = new Map((outcomes ?? []).map(({ id, title }) => [id, title]));

  const events: VoteEvent[] = [];
  // Limit concurrent DB requests rather than opening a connection for every bill.
  for (let start = 0; start < outcomeIds.length; start += 8) {
    const chunk = outcomeIds.slice(start, start + 8);
    const batches = await Promise.all(chunk.map(async (outcomeId) => {
      const selected = candidates.get(outcomeId)!;
      const rollCalls = await getOutcomeRollCalls(supabase, outcomeId);
      return rollCalls.flatMap((roll): VoteEvent[] => {
        const key = timelineRollKey(roll);
        if (!selected.has(key) || !roll.vote_date) return [];
        const chamber = roll.chamber === "house" ? "House" : roll.chamber === "senate" ? "Senate" : roll.chamber;
        const question = selected.get(key)?.trim();
        const counts = [`${roll.yea} yea`, `${roll.nay} nay`];
        if (roll.present) counts.push(`${roll.present} present`);
        if (roll.not_voting) counts.push(`${roll.not_voting} not voting`);
        return [{
          id: `vote-${outcomeId}-${key}`,
          type: "vote",
          title: titles.get(outcomeId) ?? "Untitled measure",
          date: roll.vote_date,
          subtitle: [
            `${chamber} roll call ${roll.roll_number}`,
            question,
            counts.join(", "),
          ].filter(Boolean).join(" · "),
          sourceUrl: roll.source_url ?? undefined,
        }];
      });
    }));
    events.push(...batches.flat());
  }
  return events;
}

