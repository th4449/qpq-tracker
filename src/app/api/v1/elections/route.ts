// src/app/api/v1/elections/route.ts
// Returns election results data shaped for Sankey visualization.
//
// The Sankey flows: Donors → PACs → Candidates → Election Outcome (Won/Lost)
// Optionally filtered by ?year=2024, ?state=CA, ?office=senate, ?sector=crypto
//
// Also returns summary statistics for the overview cards.

import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

type SankeyNode = {
  id: string;
  label: string;
  kind: string;
  column: number;
  party?: string | null;
  won?: boolean;
  amount?: number;
};

type SankeyLink = {
  source: string;
  target: string;
  value: number;
  type: string;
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

  const { data: elections } = await query.order("election_year", { ascending: false });

  if (!elections || elections.length === 0) {
    // Return structure for Sankey with no data (will show empty state)
    return NextResponse.json({
      nodes: [],
      links: [],
      stats: {
        totalCandidates: 0,
        totalWon: 0,
        totalLost: 0,
        totalRaised: 0,
        totalPacMoney: 0,
        years: [],
        states: [],
      },
    });
  }

  // Get unique candidate entity IDs
  const candidateIds = Array.from(new Set(elections.map((e) => e.candidate_entity_id)));

  // 2. Fetch donations TO these candidates (include metadata for support/oppose).
  // Excluded types (enforcement_fine etc) filtered in JS — PostgREST .or()
  // with JSON paths is fragile, .not() drops null rows.
  const EXCLUDED_TYPES = new Set([
    "enforcement_fine",
    "federal_subsidy",
    "post_office_investment",
  ]);
  // This read used to discard fetchAll's error, so a timeout part-way through
  // pagination served understated totals with a 200. fetchAll now throws; a
  // 500 is the honest answer when the underlying read did not complete.
  let donationsAll;
  try {
    ({ data: donationsAll } = await fetchAll(
      supabase
        .from("donations")
        .select("id, donor_id, recipient_id, amount, metadata")
        .in("recipient_id", candidateIds),
      { idColumn: "id" },
    ));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed to read donations" },
      { status: 500 },
    );
  }
  const donations = (donationsAll ?? []).filter(
    (d) => !EXCLUDED_TYPES.has(((d as { metadata?: { type?: string } | null })?.metadata?.type) ?? ""),
  );

  // 3. Fetch donor entities
  const donorIds = Array.from(new Set((donations || []).map((d) => d.donor_id)));
  const allEntityIds = Array.from(new Set([...candidateIds, ...donorIds]));

  const { data: entities } = await supabase
    .from("entities")
    .select("id, name, type, sectors, metadata")
    .in("id", allEntityIds.slice(0, 500));

  const entityMap = new Map((entities || []).map((e) => [e.id, e]));

  // If sector filter, only include candidates whose donors are in that sector
  let filteredCandidateIds = candidateIds;
  if (sector && sector !== "all") {
    const sectorDonorIds = new Set(
      (entities || [])
        .filter((e) => e.sectors?.includes(sector))
        .map((e) => e.id)
    );
    const candidatesWithSectorDonors = new Set(
      (donations || [])
        .filter((d) => sectorDonorIds.has(d.donor_id))
        .map((d) => d.recipient_id)
    );
    filteredCandidateIds = candidateIds.filter((id) => candidatesWithSectorDonors.has(id));
  }

  // 4. Build Sankey nodes and links
  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];
  const nodeSet = new Set<string>();

  // Outcome nodes (Won / Lost)
  const wonNodeId = "outcome_won";
  const lostNodeId = "outcome_lost";
  nodes.push({ id: wonNodeId, label: "Won", kind: "outcome_won", column: 3 });
  nodes.push({ id: lostNodeId, label: "Lost", kind: "outcome_lost", column: 3 });
  nodeSet.add(wonNodeId);
  nodeSet.add(lostNodeId);

  // Aggregate donations by donor → candidate, tracking support vs oppose
  // FEC independent expenditures have metadata.support_oppose: "S" (support) or "O" (oppose)
  const donorToCandidateAmounts = new Map<string, Map<string, { support: number; oppose: number }>>();
  for (const d of donations || []) {
    if (!filteredCandidateIds.includes(d.recipient_id)) continue;
    const key = d.donor_id;
    if (!donorToCandidateAmounts.has(key)) {
      donorToCandidateAmounts.set(key, new Map());
    }
    const inner = donorToCandidateAmounts.get(key)!;
    const existing = inner.get(d.recipient_id) || { support: 0, oppose: 0 };
    const amount = Number(d.amount || 0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stance = (d as any).metadata?.support_oppose;
    if (stance === "O") {
      existing.oppose += amount;
    } else {
      existing.support += amount;
    }
    inner.set(d.recipient_id, existing);
  }

  // Add donor nodes and donor→candidate links
  for (const [donorId, candidateAmounts] of Array.from(donorToCandidateAmounts.entries())) {
    const donorEntity = entityMap.get(donorId);
    if (!donorEntity) continue;

    const isPac = donorEntity.type === "pac";
    const column = isPac ? 1 : 0;

    if (!nodeSet.has(donorId)) {
      nodes.push({
        id: donorId,
        label: donorEntity.name,
        kind: donorEntity.type,
        column,
      });
      nodeSet.add(donorId);
    }

    for (const [candId, amounts] of Array.from(candidateAmounts.entries())) {
      if (amounts.support > 0) {
        links.push({
          source: donorId,
          target: candId,
          value: amounts.support,
          type: "supported",
        });
      }
      if (amounts.oppose > 0) {
        links.push({
          source: donorId,
          target: candId,
          value: amounts.oppose,
          type: "opposed",
        });
      }
    }
  }

  // Sum incoming donations per candidate so we can use that as link
  // value when total_raised is null (common for winning candidates).
  const incomingDonationSum = new Map<string, number>();
  for (const link of links) {
    const prev = incomingDonationSum.get(link.target) || 0;
    incomingDonationSum.set(link.target, prev + link.value);
  }

  // Add candidate nodes and candidate→outcome links
  const filteredElections = elections.filter((e) =>
    filteredCandidateIds.includes(e.candidate_entity_id)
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
        won: election.won,
        amount: Number(election.total_raised || 0),
      });
      nodeSet.add(candId);
    }

    // Link candidate to outcome.
    // When a sector filter is active, use only the sum of sector-specific
    // donations that actually flowed into this candidate — NOT total_raised,
    // which is the candidate's entire campaign war chest across all sectors.
    // Without a sector filter, use total_raised for an accurate picture.
    const outcomeId = election.won ? wonNodeId : lostNodeId;
    const donationTotal = incomingDonationSum.get(candId) || 0;
    const hasSectorFilter = sector && sector !== "all";
    const linkValue = hasSectorFilter
      ? (donationTotal || 50000)
      : (Number(election.total_raised || election.total_pac_money || 0) || donationTotal || 100000);
    links.push({
      source: candId,
      target: outcomeId,
      value: Math.max(linkValue, 50000), // Minimum visible width
      type: election.won ? "elected" : "defeated",
    });
  }

  // 5. Compute stats
  const totalWon = filteredElections.filter((e) => e.won).length;
  const totalLost = filteredElections.filter((e) => !e.won).length;

  // When a sector filter is active, show only the sector-specific
  // donation totals — not total_raised / total_pac_money which reflect
  // the candidate's entire campaign across ALL sectors.
  const sectorFiltered = sector && sector !== "all";
  const totalRaised = sectorFiltered
    ? links.filter((l) => l.type === "supported" || l.type === "opposed").reduce((s, l) => s + l.value, 0)
    : filteredElections.reduce((sum, e) => sum + Number(e.total_raised || 0), 0);
  const totalPacMoney = sectorFiltered
    ? totalRaised  // when sector-filtered, all tracked money IS the PAC/donor money
    : filteredElections.reduce((sum, e) => sum + Number(e.total_pac_money || 0), 0);
  const years = Array.from(new Set(elections.map((e) => e.election_year))).sort((a, b) => b - a);
  const states = Array.from(new Set(elections.map((e) => e.state))).sort();

  return NextResponse.json({
    nodes,
    links,
    stats: {
      totalCandidates: filteredCandidateIds.length,
      totalWon,
      totalLost,
      totalRaised,
      totalPacMoney,
      years,
      states,
    },
  });
}
