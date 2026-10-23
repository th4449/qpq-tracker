// src/app/api/v1/geo/route.ts
// API endpoint that aggregates tracked direct contributions by US state.
//
// Two measures per state, computed in SQL by get_geo_state_totals()
// (migration 293):
//   by contributor state — the donor's FEC contributor address state
//     (entities.metadata.fec_state): total_given, contributor_count,
//     top_contributors
//   by candidate state — the recipient's latest election_results.state,
//     else the committee's FEC candidate state, else a person recipient's
//     profile state: total_received, candidate_count, top_candidates
// The two populations differ (a Texas donor's money to an Ohio candidate
// is Texas on one side and Ohio on the other), so there is no "net flow".
//
// The previous version read entities with metadata.fec_state through
// supabase-js — 1,000 of 386,266 — then donations in 300-id batches with an
// OR filter that returned a row twice when donor and recipient both fell
// in the batch. fec_state is the CONTRIBUTOR's state, so totalReceived was
// zero almost everywhere and "net flow" was simply minus the giving.
//
// Until migration 293 is applied the RPC does not exist; the response then
// carries `unavailable` with the reason and an empty `states` array.

import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

// The aggregate walks every countable donation. Rendered per request (not
// prerendered at build, where a long statement could stall the build) and
// cached at the CDN for an hour through the Cache-Control header below.
export const dynamic = "force-dynamic";

export interface GeoStateSummary {
  state: string;
  contributor_count: number;
  total_given: number;
  top_contributors: { id: string; name: string; total: number }[];
  candidate_count: number;
  total_received: number;
  top_candidates: { id: string; name: string; total: number }[];
}

export interface GeoResponse {
  definition: string | null;
  measures: {
    total_given: string;
    total_received: string;
  };
  states: GeoStateSummary[];
  unavailable?: string;
}

const MEASURES = {
  total_given:
    "Tracked direct contributions by contributor state (FEC contributor address). Countable rows only; no independent expenditures.",
  total_received:
    "Tracked direct contributions by candidate state (election results, FEC candidate linkage, or the candidate's profile state). Countable rows only; no independent expenditures; presidential candidates excluded.",
};

const num = (v: unknown) => Number(v) || 0;

export async function GET() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_geo_state_totals");

  if (error || !data) {
    if (error) console.error("get_geo_state_totals RPC error:", error);
    const body: GeoResponse = {
      definition: null,
      measures: MEASURES,
      states: [],
      unavailable: error
        ? `aggregate function unavailable (${error.message}); state totals are not shown until migration 293 is applied`
        : "aggregate function returned no data",
    };
    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300" },
    });
  }

  const payload = data as { definition?: string; states?: GeoStateSummary[] };
  const states: GeoStateSummary[] = (payload.states || []).map((s) => ({
    state: s.state,
    contributor_count: num(s.contributor_count),
    total_given: num(s.total_given),
    top_contributors: (s.top_contributors || []).map((t) => ({ ...t, total: num(t.total) })),
    candidate_count: num(s.candidate_count),
    total_received: num(s.total_received),
    top_candidates: (s.top_candidates || []).map((t) => ({ ...t, total: num(t.total) })),
  }));

  const body: GeoResponse = {
    definition: payload.definition ?? null,
    measures: MEASURES,
    states,
  };

  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
