// src/app/votes/page.tsx
// Bill-centric voting view backed by the votes table (House Clerk and Senate
// roll-call records). The bill and roll call are chosen through URL search
// params so every view is linkable; the client component only handles the
// selection controls and the dot-grid rendering.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getOutcomeRollCalls,
  getRollCallVotes,
  getVoteOutcomeById,
  listVoteOutcomes,
  rollCallKey,
} from "@/lib/queries/votes";
import { BillVoteView } from "@/components/graph/BillVoteView";

// Reads searchParams, so the page renders per request; its Supabase reads
// are cached for an hour (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Vote Breakdown",
  description:
    "How every member of Congress voted on each tracked bill, roll call by roll call, from official House and Senate records.",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function VotesPage({
  searchParams,
}: {
  searchParams: Promise<{ outcome?: string; roll?: string }>;
}) {
  const { outcome: outcomeParam, roll: rollParam } = await searchParams;
  const supabase = createServiceClient();

  let outcomes = await listVoteOutcomes(supabase, 300);
  let selected = outcomes.find((o) => o.id === outcomeParam) ?? null;
  if (!selected && outcomeParam && UUID_RE.test(outcomeParam)) {
    const extra = await getVoteOutcomeById(supabase, outcomeParam);
    if (extra) {
      selected = extra;
      outcomes = [extra, ...outcomes];
    }
  }
  if (!selected) selected = outcomes[0] ?? null;

  const rollCalls = selected ? await getOutcomeRollCalls(supabase, selected.id) : [];
  const selectedRoll =
    rollCalls.find((rc) => rollCallKey(rc) === rollParam) ?? rollCalls[0] ?? null;
  const members =
    selected && selectedRoll
      ? await getRollCallVotes(supabase, selected.id, selectedRoll.chamber, selectedRoll.roll_number)
      : [];

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Vote Breakdown</h1>
      <p className="text-[14px] text-[#64748B] mb-6 max-w-3xl">
        How every member of Congress voted on each tracked bill. Each dot is one
        legislator, colored by party: yea voters on the left, nay voters on the
        right. A bill can carry several roll calls (amendments, motions, final
        passage). Each is shown separately with a link to the official record.
      </p>
      <BillVoteView
        outcomes={outcomes}
        selected={selected}
        rollCalls={rollCalls}
        selectedRoll={selectedRoll}
        members={members}
      />
    </div>
  );
}
