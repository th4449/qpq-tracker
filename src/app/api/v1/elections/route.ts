// src/app/api/v1/elections/route.ts
// Returns election results data shaped for Sankey visualization.
//
// The Sankey flows: Donors → PACs → Candidates → Election Outcome (Won/Lost)
// Optionally filtered by ?year=2024, ?state=CA, ?office=senate, ?sector=crypto
//
// Also returns summary statistics for the overview cards.
//
// Won/Lost is reported only for rows with a sourced result
// (metadata.result_source_url). Migration 292 (2026-10-23) set won = null on
// 212 rows that had been seeded or hand-entered without a source, and the
// FEC-summary rows' won=false is a default, not a result, so every row
// without a result source flows to an "unsourced" outcome node instead of
// being counted as a loss.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { applyDonationEligibility, classifyDonation, type DonationBucket } from "@/lib/queries/donations";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

type SankeyNode = {
  id: string;
  label: string;
  kind: string;
  column: number;
  party?: string | null;
  won?: boolean | null;
  amount?: number;
};

// A result counts only when the row says where it came from.
function sourcedResult(e: { won: boolean | null; metadata: unknown }): boolean | null {
  const meta = (e.metadata ?? {}) as { result_source_url?: string; result_source?: string };
  if (typeof e.won !== "boolean") return null;
  if (!meta.result_source_url && !meta.result_source) return null;
  return e.won;
}

const MONEY_SCOPE = {
  contributions: "Tracked direct contributions with both parties matched",
  spending: "Independent expenditures and electioneering communications are listed separately",
  cycle: "A year filter uses the recorded donation cycle",
  campaignTotals: "Without a sector filter, totalRaised and totalPacMoney come from loaded election-result summaries",
};

type SankeyLink = {
  source: string;
  target: string;
  value: number;
  type: string;
  moneyType?: DonationBucket;
};

export async function GET(req: NextRequest) {
  const supabase = createServiceClient();
  const params = req.nextUrl.searchParams;
  const year = params.get("year") ? parseInt(params.get("year")!, 10) : null;
  const state = params.get("state");
  const office = params.get("office"); // "senate" or "house"
  const sector = params.get("sector");

  // 1. Fetch election results with filters
  let query = supabase
    .from("election_results")
    .select("*");

  if (year) query = query.eq("election_year", year);
  if (state) query = query.eq("state", state);
  if (office) {
    const officeMap: Record<string, string> = {
      senate: "US Senate",
      house: "US House",
      president: "President",
    };
    const officeStr = officeMap[office] || office;
    query = query.eq("office", officeStr);
  }

  const { data: elections, error: electionError } = await query.order("election_year", { ascending: false });
  if (electionError) {
    return NextResponse.json({ error: "Election results could not be loaded." }, { status: 500 });
  }

  if (!elections || elections.length === 0) {
    // Return structure for Sankey with no data (will show empty state)
    return NextResponse.json({
      nodes: [],
      links: [],
      moneyScope: MONEY_SCOPE,
      stats: {
        totalCandidates: 0,
        totalWon: 0,
        totalLost: 0,
        totalUnsourced: 0,
        totalRaised: 0,
        totalPacMoney: 0,
        totalOpposed: sector && sector !== "all" ? 0 : null,
        independentExpenditures: { support: 0, oppose: 0, unknown: 0 },
        electioneeringCommunications: 0,
        years: [],
        states: [],
      },
    });
  }

  // Get unique candidate entity IDs
  const candidateIds = Array.from(new Set(elections.map((e) => e.candidate_entity_id)));

  // A named donor-to-candidate edge requires both identities. Use the
  // recorded cycle when a year is selected, including for spending.
  const ID_BATCH = 40;
  type DonationRow = {
    id: string;
    donor_id: string;
    recipient_id: string;
    amount: number;
    cycle: string | number | null;
    type: string | null;
    metadata: Record<string, unknown> | null;
  };
  const donations: DonationRow[] = [];
  try {
    for (let i = 0; i < candidateIds.length; i += ID_BATCH) {
      let donationQuery = applyDonationEligibility(
        supabase
          .from("donations")
          .select("id, donor_id, recipient_id, amount, cycle, type, metadata")
          .in("recipient_id", candidateIds.slice(i, i + ID_BATCH)),
        "both",
      );
      if (year) donationQuery = donationQuery.eq("cycle", String(year));
      const { data } = await fetchAll<DonationRow>(donationQuery, { idColumn: "id" });
      donations.push(...data);
    }
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed to read donations" },
      { status: 500 },
    );
  }

  // 3. Fetch donor entities
  const donorIds = Array.from(new Set((donations || []).map((d) => d.donor_id)));
  const allEntityIds = Array.from(new Set([...candidateIds, ...donorIds]));

  // Every donor and candidate, in batches (this read used to keep only the
  // first 500 ids and dropped the rest of the donors from the chart).
  const entities: { id: string; name: string; type: string; sectors: string[] | null; metadata: unknown }[] = [];
  for (let i = 0; i < allEntityIds.length; i += ID_BATCH) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, sectors, metadata")
      .in("id", allEntityIds.slice(i, i + ID_BATCH));
    if (error) {
      return NextResponse.json({ error: `failed to read entities: ${error.message}` }, { status: 500 });
    }
    entities.push(...(data ?? []));
  }

  const entityMap = new Map((entities || []).map((e) => [e.id, e]));

  const sectorFiltered = Boolean(sector && sector !== "all");
  const scopedDonations = sectorFiltered
    ? donations.filter((d) => entityMap.get(d.donor_id)?.sectors?.includes(sector ?? ""))
    : donations;
  const candidatesWithRows = new Set(scopedDonations.map((d) => d.recipient_id));
  const filteredCandidateIds = sectorFiltered ? candidateIds.filter((id) => candidatesWithRows.has(id)) : candidateIds;
  const filteredSet = new Set(filteredCandidateIds);

  // 4. Build Sankey nodes and links
  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];
  const nodeSet = new Set<string>();

  // Outcome nodes (Won / Lost)
  const wonNodeId = "outcome_won";
  const lostNodeId = "outcome_lost";
  const unsourcedNodeId = "outcome_unsourced";
  nodes.push({ id: wonNodeId, label: "Won (sourced result)", kind: "outcome_won", column: 3 });
  nodes.push({ id: lostNodeId, label: "Lost (sourced result)", kind: "outcome_lost", column: 3 });
  nodes.push({ id: unsourcedNodeId, label: "Result not sourced", kind: "outcome_unsourced", column: 3 });
  nodeSet.add(wonNodeId);
  nodeSet.add(lostNodeId);
  nodeSet.add(unsourcedNodeId);

  const incomingDonationSum = new Map<string, number>();
  const incomingByCycle = new Map<string, number>();
  const amounts = new Map<string, SankeyLink>();
  const spending = { ie_support: 0, ie_oppose: 0, ie_unknown: 0, ec: 0 };
  let trackedDirect = 0;
  let trackedPacDirect = 0;
  for (const d of scopedDonations) {
    const donor = entityMap.get(d.donor_id);
    if (!donor || !filteredSet.has(d.recipient_id)) continue;

    if (!nodeSet.has(donor.id)) {
      nodes.push({ id: donor.id, label: donor.name, kind: donor.type, column: donor.type === "pac" ? 1 : 0 });
      nodeSet.add(donor.id);
    }

    const bucket = classifyDonation(d.type, d.metadata);
    const amount = Number(d.amount) || 0;
    const key = `${d.donor_id}:${d.recipient_id}:${bucket}`;
    const type = bucket === "direct" ? "supported" : bucket === "ie_oppose" ? "opposed" : bucket;
    const edge = amounts.get(key) ?? { source: d.donor_id, target: d.recipient_id, value: 0, type, moneyType: bucket };
    edge.value += amount;
    amounts.set(key, edge);
    if (bucket === "direct") {
      incomingDonationSum.set(d.recipient_id, (incomingDonationSum.get(d.recipient_id) ?? 0) + amount);
      const cycleKey = `${d.recipient_id}:${d.cycle}`;
      incomingByCycle.set(cycleKey, (incomingByCycle.get(cycleKey) ?? 0) + amount);
      trackedDirect += amount;
      if (donor.type === "pac") trackedPacDirect += amount;
    } else {
      spending[bucket] += amount;
    }
  }
  links.push(...Array.from(amounts.values()).filter((edge) => edge.value > 0));

  // Add candidate nodes and candidate→outcome links
  const filteredElections = elections.filter((e) =>
    filteredSet.has(e.candidate_entity_id)
  );

  for (const election of filteredElections) {
    const candId = election.candidate_entity_id;
    const entity = entityMap.get(candId);

    if (!nodeSet.has(candId)) {
      nodes.push({
        id: candId,
        label: entity?.name || "Unknown",
        kind: "person",
        column: 2,
        party: election.party,
        won: sourcedResult(election),
        amount: sectorFiltered ? incomingDonationSum.get(candId) ?? 0 : Number(election.total_raised || 0),
      });
      nodeSet.add(candId);
    }

    // Link candidate to outcome.
    // When a sector filter is active, use only the sum of sector-specific
    // donations that actually flowed into this candidate — NOT total_raised,
    // which is the candidate's entire campaign war chest across all sectors.
    // Without a sector filter, use total_raised for an accurate picture.
    const result = sourcedResult(election);
    const outcomeId = result === null ? unsourcedNodeId : result ? wonNodeId : lostNodeId;
    const donationTotal = incomingByCycle.get(`${candId}:${election.election_year}`) ?? 0;
    const linkValue = sectorFiltered
      ? donationTotal
      : Number(election.total_raised ?? election.total_pac_money ?? donationTotal);
    links.push({
      source: candId,
      target: outcomeId,
      value: linkValue,
      type: result === null ? "unsourced" : result ? "elected" : "defeated",
    });
  }

  // 5. Compute stats
  const totalWon = filteredElections.filter((e) => sourcedResult(e) === true).length;
  const totalLost = filteredElections.filter((e) => sourcedResult(e) === false).length;
  const totalUnsourced = filteredElections.filter((e) => sourcedResult(e) === null).length;

  // When a sector filter is active, show only the sector-specific
  // donation totals — not total_raised / total_pac_money which reflect
  // the candidate's entire campaign across ALL sectors.
  // One value per candidate, year and office: election_results carries
  // duplicate rows for some candidate-cycles that share the same figures,
  // and summing every row double counted them ($13.5M vs $11.0M for 2024).
  const perCandidate = new Map<string, { raised: number; pac: number }>();
  for (const e of filteredElections) {
    const key = `${e.candidate_entity_id}|${e.election_year}|${e.office}`;
    const prev = perCandidate.get(key) ?? { raised: 0, pac: 0 };
    perCandidate.set(key, {
      raised: Math.max(prev.raised, Number(e.total_raised || 0)),
      pac: Math.max(prev.pac, Number(e.total_pac_money || 0)),
    });
  }
  const sumOf = (k: "raised" | "pac") =>
    Array.from(perCandidate.values()).reduce((s, v) => s + v[k], 0);
  const totalRaised = sectorFiltered ? trackedDirect : sumOf("raised");
  const totalPacMoney = sectorFiltered ? trackedPacDirect : sumOf("pac");
  const totalOpposed = sectorFiltered ? spending.ie_oppose : null;
  const years = Array.from(new Set(elections.map((e) => e.election_year))).sort((a, b) => b - a);
  const states = Array.from(new Set(elections.map((e) => e.state))).sort();

  return NextResponse.json({
    nodes,
    links,
    moneyScope: MONEY_SCOPE,
    stats: {
      totalCandidates: filteredCandidateIds.length,
      totalWon,
      totalLost,
      totalUnsourced,
      totalRaised,
      totalPacMoney,
      totalOpposed,
      independentExpenditures: { support: spending.ie_support, oppose: spending.ie_oppose, unknown: spending.ie_unknown },
      electioneeringCommunications: spending.ec,
      years,
      states,
    },
  });
}
