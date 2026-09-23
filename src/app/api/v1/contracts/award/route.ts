// src/app/api/v1/contracts/award/route.ts
//
// On-demand detail for one federal award, proxied from the USASpending API.
// The tracker stores only the largest contract actions per fiscal year
// (government_contract_actions); when a reader wants the whole record —
// period of performance, competition, NAICS/PSC, every modification — this
// route pulls it live from USASpending and trims it for the panel in
// src/components/entity/ContractActionsBrowser.tsx.
//
// Query params (one of):
//   gid       USASpending generated_unique_award_id, e.g.
//             CONT_AWD_FA868224CB001_9700_-NONE-_-NONE-
//   award_id  PIID / FAIN; resolved to a gid via the award search first
//
// The USASpending API is keyless; responses are cached for a day. Fetches
// happen server-side (CLAUDE.md: external API calls never from the browser).

import { NextRequest, NextResponse } from "next/server";

const API_BASE = "https://api.usaspending.gov/api/v2";
const GID_RE = /^[A-Z0-9_.\-]{6,120}$/i;
const AWARD_ID_RE = /^[A-Z0-9_.\-]{3,60}$/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function usaGet(path: string): Promise<Json | null> {
  const res = await fetch(`${API_BASE}${path}`, { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  return res.json();
}

async function usaPost(path: string, body: unknown): Promise<Json | null> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    next: { revalidate: 86400 },
  });
  if (!res.ok) return null;
  return res.json();
}

// Resolve a PIID/FAIN to USASpending's generated award id.
async function resolveGid(awardId: string): Promise<string | null> {
  const groups = [["A", "B", "C", "D"], ["02", "03", "04", "05"], ["IDV_A", "IDV_B", "IDV_B_A", "IDV_B_B", "IDV_B_C", "IDV_C", "IDV_D", "IDV_E"]];
  for (const codes of groups) {
    const data = await usaPost("/search/spending_by_award/", {
      filters: { award_ids: [awardId], award_type_codes: codes },
      fields: ["Award ID", "generated_internal_id", "Award Amount"],
      limit: 5,
      page: 1,
      sort: "Award Amount",
      order: "desc",
    });
    const hit = data?.results?.find((r: Json) => r.generated_internal_id);
    if (hit) return String(hit.generated_internal_id);
  }
  return null;
}

function trimAward(a: Json) {
  const contract = a.latest_transaction_contract_data || {};
  const pop = a.place_of_performance || {};
  const period = a.period_of_performance || {};
  return {
    generated_unique_award_id: a.generated_unique_award_id ?? null,
    award_id: a.piid ?? a.fain ?? a.uri ?? null,
    category: a.category ?? null,
    type_description: a.type_description ?? null,
    description: a.description ?? null,
    total_obligation: a.total_obligation ?? null,
    base_exercised_options: a.base_exercised_options ?? null,
    base_and_all_options: a.base_and_all_options ?? null,
    total_outlay: a.total_outlay ?? a.total_account_outlay ?? null,
    date_signed: a.date_signed ?? null,
    period_of_performance: {
      start_date: period.start_date ?? null,
      end_date: period.end_date ?? null,
      last_modified_date: period.last_modified_date ?? null,
      potential_end_date: period.potential_end_date ?? null,
    },
    awarding_agency: {
      toptier: a.awarding_agency?.toptier_agency?.name ?? null,
      subtier: a.awarding_agency?.subtier_agency?.name ?? null,
      office: a.awarding_agency?.office_agency_name ?? null,
    },
    funding_agency: {
      toptier: a.funding_agency?.toptier_agency?.name ?? null,
      subtier: a.funding_agency?.subtier_agency?.name ?? null,
    },
    recipient: {
      name: a.recipient?.recipient_name ?? null,
      uei: a.recipient?.recipient_uei ?? null,
      parent_name: a.recipient?.parent_recipient_name ?? null,
      business_categories: Array.isArray(a.recipient?.business_categories) ? a.recipient.business_categories.slice(0, 8) : [],
    },
    place_of_performance: {
      city: pop.city_name ?? null,
      state: pop.state_code ?? null,
      country: pop.country_name ?? null,
      congressional_district: pop.congressional_code ?? null,
    },
    competition: {
      extent_competed: contract.extent_competed_description ?? contract.extent_competed ?? null,
      solicitation_procedures: contract.solicitation_procedures_description ?? contract.solicitation_procedures ?? null,
      number_of_offers_received: contract.number_of_offers_received ?? null,
      type_set_aside: contract.type_set_aside_description ?? null,
      major_program: contract.major_program ?? null,
      multi_year_contract: contract.multi_year_contract ?? null,
    },
    classification: {
      naics: contract.naics ?? null,
      naics_description: contract.naics_description ?? null,
      psc: contract.product_or_service_code ?? null,
      psc_description: contract.product_or_service_description ?? null,
    },
    subaward_count: a.subaward_count ?? null,
    total_subaward_amount: a.total_subaward_amount ?? null,
    parent_award: a.parent_award
      ? { award_id: a.parent_award.piid ?? null, generated_unique_award_id: a.parent_award.generated_unique_award_id ?? null, type_description: a.parent_award.type_description ?? null }
      : null,
    executive_details: Array.isArray(a.executive_details?.officers)
      ? a.executive_details.officers.filter((o: Json) => o?.name).slice(0, 5).map((o: Json) => ({ name: o.name, amount: o.amount ?? null }))
      : [],
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  let gid = params.get("gid");
  const awardId = params.get("award_id");

  if (gid && !GID_RE.test(gid)) return NextResponse.json({ error: "invalid gid" }, { status: 400 });
  if (!gid && awardId && !AWARD_ID_RE.test(awardId)) return NextResponse.json({ error: "invalid award_id" }, { status: 400 });
  if (!gid && !awardId) return NextResponse.json({ error: "gid or award_id required" }, { status: 400 });

  try {
    if (!gid && awardId) gid = await resolveGid(awardId);
    if (!gid) return NextResponse.json({ error: "award not found on USASpending" }, { status: 404 });

    const [award, transactions] = await Promise.all([
      usaGet(`/awards/${encodeURIComponent(gid)}/`),
      usaPost("/transactions/", { award_id: gid, limit: 25, page: 1, sort: "action_date", order: "desc" }),
    ]);
    if (!award || award.detail) return NextResponse.json({ error: "award not found on USASpending" }, { status: 404 });

    return NextResponse.json(
      {
        award: trimAward(award),
        transactions: (transactions?.results || []).map((t: Json) => ({
          id: t.id ?? null,
          action_date: t.action_date ?? null,
          action_type_description: t.action_type_description ?? null,
          modification_number: t.modification_number ?? null,
          description: t.description ?? null,
          federal_action_obligation: t.federal_action_obligation ?? null,
          type_description: t.type_description ?? null,
        })),
        has_more_transactions: Boolean(transactions?.page_metadata?.hasNext),
        usaspending_url: `https://www.usaspending.gov/award/${encodeURIComponent(gid)}`,
        source: "USASpending.gov API v2",
      },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

export const dynamic = "force-dynamic";
