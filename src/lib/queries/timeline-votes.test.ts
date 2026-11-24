import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { getTimelineVoteEvents } from "./timeline-votes";

describe("timeline roll-call events", () => {
  it("uses complete tallies and preserves procedural questions and exact roll identities", async () => {
    const outcomeId = "bill";
    const house = { chamber: "house", congress: 119, session: 2, roll_number: 312 };
    const senate = { chamber: "senate", congress: 119, session: 2, roll_number: 254 };
    const otherSession = { ...house, session: 1 };
    const otherCongress = { ...house, congress: 118 };
    const sameRollOtherChamber = { ...house, chamber: "senate" };
    const file = (roll: typeof house, roll_question: string | null) =>
      ({ ...roll, outcome_id: outcomeId, roll_question });
    const discovery = [
      ...Array.from({ length: 100 }, () =>
        file(senate, "Cloture on the motion to proceed, not invoked (60 votes needed)")),
      ...Array.from({ length: 100 }, () =>
        file(house, "On Motion to Suspend the Rules and Pass, as Amended")),
    ];
    const aggregate = (roll: typeof house, yea: number, nay: number, not_voting = 0) =>
      ({ ...roll, vote_date: "2026-09-16", source_url: "https://example.gov/vote",
        yea, nay, not_voting, present: 0 });
    const from = vi.fn((table: string) => {
      if (table === "votes") return {
        select: () => ({ not: () => ({ order: () => ({ limit: () =>
          Promise.resolve({ data: discovery, error: null }) }) }) }),
      };
      return { select: () => ({ in: () =>
        Promise.resolve({ data: [{ id: outcomeId, title: "Ratepayer Protection Act" }], error: null }) }) };
    });
    const rpc = vi.fn().mockResolvedValue({ data: [
      aggregate(house, 417, 3, 12),
      { ...aggregate(senate, 57, 43), vote_date: "2026-09-30" },
      aggregate(otherSession, 25, 45),
      aggregate(otherCongress, 22, 52),
      aggregate(sameRollOtherChamber, 18, 71),
    ], error: null });
    const events = await getTimelineVoteEvents({ from, rpc } as unknown as SupabaseClient);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_outcome_roll_calls", { p_outcome_id: outcomeId });
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      id: "vote-bill-house:119:2:312",
      subtitle: "House roll call 312 · On Motion to Suspend the Rules and Pass, as Amended · 417 yea, 3 nay, 12 not voting",
    });
    expect(events[1]).toMatchObject({
      id: "vote-bill-senate:119:2:254",
      subtitle: "Senate roll call 254 · Cloture on the motion to proceed, not invoked (60 votes needed) · 57 yea, 43 nay",
    });
  });
});

