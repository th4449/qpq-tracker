// src/app/votes/page.tsx
// Bill-centric voting view backed by the votes table. Congressional roll
// calls come from House Clerk and Senate records and list every member. State
// roll calls come from state legislature records, and some loads hold only the
// legislators a study tracks, so each state roll call carries its own chamber
// label and, when partial, a note giving the official tally. The bill and roll
// call are chosen through URL search params so every view is linkable; the
// client component only handles the selection controls and the dot grid.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getOutcomeRollCalls,
  getRollCallVotes,
  getVoteOutcomeById,
  listVoteOutcomes,
  rollCallKey,
  type MemberVote,
  type RollCall,
} from "@/lib/queries/votes";
import { BillVoteView, type RollCallInfo } from "@/components/graph/BillVoteView";

// Reads searchParams, so the page renders per request; its Supabase reads
// are cached for an hour (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Vote Breakdown",
  description:
    "How legislators voted on each tracked bill, roll call by roll call, from official congressional and state legislature records.",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho",
  IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina",
  ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas",
  UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia",
};

// Seats in each state's [lower, upper] chamber. Used only to tell a full
// roll call from a partial load when the motion text carries no tally: a
// roll call holding fewer than half the chamber's seats is partial.
const CHAMBER_SEATS: Record<string, [number, number]> = {
  AL: [105, 35], AK: [40, 20], AZ: [60, 30], AR: [100, 35], CA: [80, 40], CO: [65, 35],
  CT: [151, 36], DE: [41, 21], FL: [120, 40], GA: [180, 56], HI: [51, 25], ID: [70, 35],
  IL: [118, 59], IN: [100, 50], IA: [100, 50], KS: [125, 40], KY: [100, 38], LA: [105, 39],
  ME: [151, 35], MD: [141, 47], MA: [160, 40], MI: [110, 38], MN: [134, 67], MS: [122, 52],
  MO: [163, 34], MT: [100, 50], NE: [49, 49], NV: [42, 21], NH: [400, 24], NJ: [80, 40],
  NM: [70, 42], NY: [150, 63], NC: [120, 50], ND: [94, 47], OH: [99, 33], OK: [101, 48],
  OR: [60, 30], PA: [203, 50], RI: [75, 38], SC: [124, 46], SD: [70, 35], TN: [99, 33],
  TX: [150, 31], UT: [75, 29], VT: [150, 30], VA: [100, 40], WA: [98, 49], WV: [100, 34],
  WI: [99, 33], WY: [62, 31],
};

function lowerChamberName(state: string): string {
  if (state === "NE") return "Legislature";
  if (["CA", "NV", "NY", "WI"].includes(state)) return "Assembly";
  if (state === "NJ") return "General Assembly";
  if (["VA", "WV", "MD"].includes(state)) return "House of Delegates";
  return "House";
}

function stateChamberLabel(state: string, chamber: string, chamberName: string | null): string {
  const name =
    chamberName ||
    (chamber === "senate" ? (state === "NE" ? "Legislature" : "Senate") : lowerChamberName(state));
  return `${STATE_NAMES[state] ?? state} ${name}`;
}

// "AB 2383 Zbur Assembly Third Reading (69-3)" -> [69, 3]
function tallyFromMotion(motion: string | null): [number, number] | null {
  const m = motion?.match(/\((\d+)\s*-\s*(\d+)\)\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// The outcome's jurisdiction: a two-letter state code for a state bill, null
// for a bill before Congress.
async function getOutcomeState(
  supabase: ReturnType<typeof createServiceClient>,
  outcomeId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("state:metadata->>state")
    .eq("id", outcomeId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load outcome jurisdiction: ${error.message}`);
  const state = (data as { state: string | null } | null)?.state?.trim().toUpperCase() || null;
  return state && state !== "US" ? state : null;
}

// Chamber label and coverage note for each state roll call. The roll-call RPC
// returns no metadata, so the motion text and chamber name are read from one
// vote row per roll call.
async function getStateRollCallInfo(
  supabase: ReturnType<typeof createServiceClient>,
  outcomeId: string,
  state: string,
  rollCalls: RollCall[],
): Promise<Record<string, RollCallInfo>> {
  const entries = await Promise.all(
    rollCalls.map(async (rc) => {
      const { data, error } = await supabase
        .from("votes")
        .select("motion:metadata->>motion, chamber_name:metadata->>chamber_name")
        .eq("outcome_id", outcomeId)
        .eq("chamber", rc.chamber)
        .eq("roll_number", rc.roll_number)
        .limit(1);
      if (error) throw new Error(`Failed to load roll-call details: ${error.message}`);
      const row = (data?.[0] ?? null) as { motion: string | null; chamber_name: string | null } | null;
      const tally = tallyFromMotion(row?.motion ?? null);
      const stored = rc.yea + rc.nay + rc.present + rc.not_voting;
      const seats = CHAMBER_SEATS[state]?.[rc.chamber === "senate" ? 1 : 0] ?? null;
      const partial = tally
        ? rc.yea + rc.nay < tally[0] + tally[1]
        : seats != null && stored < seats / 2;
      const info: RollCallInfo = {
        chamberLabel: stateChamberLabel(state, rc.chamber, row?.chamber_name ?? null),
        partial,
        officialTally: tally ? `${tally[0]}-${tally[1]}` : null,
      };
      return [rollCallKey(rc), info] as const;
    }),
  );
  return Object.fromEntries(entries);
}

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

  const [rollCalls, outcomeState]: [RollCall[], string | null] = selected
    ? await Promise.all([
        getOutcomeRollCalls(supabase, selected.id),
        getOutcomeState(supabase, selected.id),
      ])
    : [[], null];
  const selectedRoll =
    rollCalls.find((rc) => rollCallKey(rc) === rollParam) ?? rollCalls[0] ?? null;
  const [members, rollCallInfo] = await Promise.all([
    selected && selectedRoll
      ? getRollCallVotes(supabase, selected.id, selectedRoll.chamber, selectedRoll.roll_number)
      : Promise.resolve([] as MemberVote[]),
    selected && outcomeState
      ? getStateRollCallInfo(supabase, selected.id, outcomeState, rollCalls)
      : Promise.resolve({} as Record<string, RollCallInfo>),
  ]);

  return (
    <div>
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Vote Breakdown</h1>
      <p className="text-[14px] text-[#64748B] mb-6 max-w-3xl">
        How legislators voted on each tracked bill. Congressional roll calls come
        from House Clerk and Senate records and list every member. State roll
        calls come from state legislature records. Some of those list only the
        legislators in our records, and each one says so. Each dot is one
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
        jurisdiction={outcomeState ? (STATE_NAMES[outcomeState] ?? outcomeState) : null}
        rollCallInfo={rollCallInfo}
      />
    </div>
  );
}
