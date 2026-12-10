// src/app/api/v1/data-centers/feed/route.ts
// A read-only feed of the data center study for the Data Center Early Warning
// Radar (github.com/th4449/radar), a project of the same organization. Added
// 2026-12-01 on the owner's word. robots.ts opens this one path to the
// radar's crawler (product token "DataCenterRadar"); /api/ stays closed to
// every other agent.
//
// It reads the one cached study row (data_center_study_cache, rebuilt nightly),
// so a request costs one primary-key read. It gives:
//   - without ?state: the payers, each with its giving by state;
//   - with ?state=TX (any study state): that state's totals, its largest
//     payer-set recipients with their data center votes, and its data center
//     bills and rules.
// Money is the study's: corporate and PAC direct giving in state filing
// systems. The tracker does not assert that any donation caused any outcome.

import { NextRequest, NextResponse } from "next/server";
import { getDataCenterStudy, payerClass, stateSlug, statePoliticians } from "@/lib/data-centers";
import { STATE_PAGES } from "@/lib/data-center-states";

const BASE = "https://www.purchasingpolicy.org";

export const revalidate = 3600;

export async function GET(request: NextRequest) {
  const loaded = await getDataCenterStudy();
  if (!loaded) return NextResponse.json({ error: "The study is not available." }, { status: 503 });
  const { study, refreshedAt } = loaded;
  const st = (request.nextUrl.searchParams.get("state") ?? "").toUpperCase();

  const meta = {
    source: "QPQ Tracker study: who paid for the data centers",
    study_url: `${BASE}/data-centers`,
    generated_at: study.generated_at,
    refreshed_at: refreshedAt,
    money:
      "Corporate and PAC direct giving reported in state filing systems, without transfers between a politician's own committees, conduit memo lines or counterweight gifts.",
    caution: "The tracker does not assert that any donation caused any outcome.",
    states: study.states.map((s) => s.st).sort(),
  };
  const headers = { "Cache-Control": "public, max-age=3600, s-maxage=3600" };

  if (!st) {
    return NextResponse.json(
      {
        ...meta,
        payers: study.families.map((f) => ({
          name: f.family,
          class: payerClass(f.family),
          amount: f.amt,
          contributions: f.n,
          by_state: f.by_state,
          entities: f.entities.map((e) => ({ name: e.name, type: e.type, url: `${BASE}/entity/${e.id}` })),
        })),
      },
      { headers },
    );
  }

  const state = study.states.find((s) => s.st === st);
  if (!state) return NextResponse.json({ error: `No study state ${st}.`, ...meta }, { status: 404, headers });

  return NextResponse.json(
    {
      ...meta,
      state: {
        code: state.st,
        name: state.state_name,
        // Null until the state's page is written; the figures can be live first.
        page: STATE_PAGES[state.st] ? `${BASE}/data-centers/${stateSlug(state.st)}` : null,
        amount: state.amount,
        contributions: state.rows,
        donors: state.donors,
        recipients: state.recipients,
        first_date: state.first_date,
        last_date: state.last_date,
        top_payers: state.top_payers,
        outcomes: state.outcomes,
        outcomes_enacted: state.outcomes_enacted,
        outcomes_blocked: state.outcomes_blocked,
      },
      recipients: statePoliticians(study, st).map((p) => ({
        name: p.name,
        office: p.office,
        party: p.party,
        amount: p.amount,
        contributions: p.rows,
        url: `${BASE}/entity/${p.id}`,
        payers: p.payers ?? [],
        votes: p.votes.map((v) => ({
          title: v.title,
          position: v.position,
          date: v.date,
          status: v.status,
        })),
      })),
      measures: study.outcomes
        .filter((o) => o.st === st)
        .map((o) => ({
          title: o.title,
          type: o.type,
          status: o.status,
          date: o.date,
          official_url: o.official_url,
          yeas: o.yeas,
          nays: o.nays,
        })),
    },
    { headers },
  );
}
