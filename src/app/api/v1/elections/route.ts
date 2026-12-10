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
import { isExcludedDonationRow } from "@/lib/queries/donations";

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

type ElectionRow = {
  id: string;
  candidate_entity_id: string;
  election_year: number;
  office: string | null;
  state: string | null;
  party: string | null;
  won: boolean | null;
  total_raised: number | string | null;
  total_pac_money: number | string | null;
  metadata: unknown;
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

  // election_results has more rows (1,577) than one PostgREST response
  // returns (1,000), so the read pages by id; the newest-first order is applied
  // after the read. fetchAll throws on a failed page rather than returning a
  // short list.
  let elections: ElectionRow[];
  try {
    ({ data: elections } = await fetchAll<ElectionRow>(query, { idColumn: "id" }));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed to read election results" },
      { status: 500 },
    );
  }
  elections.sort((a, b) => (b.election_year ?? 0) - (a.election_year ?? 0));

  if (elections.length === 0) {
    // Return structure for Sankey with no data (will show empty state)
    return NextResponse.json({
      nodes: [],
      links: [],
      stats: {
        totalCandidates: 0,
        totalWon: 0,
        totalLost: 0,
        totalUnsourced: 0,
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
  // Candidate ids are read in batches: one .in() over every 2024 candidate
  // (about 700 ids) overflows the request URL and PostgREST answers 400.
  const ID_BATCH = 40;
  const donationsAll: { id: string; donor_id: string; recipient_id: string; amount: number; metadata: unknown }[] = [];
  try {
    for (let i = 0; i < candidateIds.length; i += ID_BATCH) {
      const { data } = await fetchAll(
        supabase
          .from("donations")
          .select("id, donor_id, recipient_id, amount, metadata")
          .in("recipient_id", candidateIds.slice(i, i + ID_BATCH)),
        { idColumn: "id" },
      );
      donationsAll.push(...data);
    }
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "failed to read donations" },
      { status: 500 },
    );
  }
  // The counting rule of the rest of the site: a conduit's memo line, a row
  // set aside as a repeat, a self-transfer, a superseded filing and a
  // recipient matched by bare name are not money the candidate received.
  // Until 2026-12-04 this route applied none of these.
  const donations = (donationsAll ?? []).filter(
    (d) => !EXCLUDED_TYPES.has(((d as { metadata?: { type?: string } | null })?.metadata?.type) ?? "")
      && !isExcludedDonationRow(d.metadata as Record<string, unknown> | null, "received"),
  );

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
  const unsourcedNodeId = "outcome_unsourced";
  nodes.push({ id: wonNodeId, label: "Won (sourced result)", kind: "outcome_won", column: 3 });
  nodes.push({ id: lostNodeId, label: "Lost (sourced result)", kind: "outcome_lost", column: 3 });
  nodes.push({ id: unsourcedNodeId, label: "Result not sourced", kind: "outcome_unsourced", column: 3 });
  nodeSet.add(wonNodeId);
  nodeSet.add(lostNodeId);
  nodeSet.add(unsourcedNodeId);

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
        won: sourcedResult(election),
        amount: Number(election.total_raised || 0),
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
    const donationTotal = incomingDonationSum.get(candId) || 0;
    const hasSectorFilter = sector && sector !== "all";
    const linkValue = hasSectorFilter
      ? (donationTotal || 50000)
      : (Number(election.total_raised || election.total_pac_money || 0) || donationTotal || 100000);
    links.push({
      source: candId,
      target: outcomeId,
      value: Math.max(linkValue, 50000), // Minimum visible width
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
  const sectorFiltered = sector && sector !== "all";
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
  // With a sector filter the figures are the sector's tracked money to these
  // candidates: support and oppose are reported separately and never summed
  // (money spent against a candidate is not money they raised).
  const sectorSupported = links.filter((l) => l.type === "supported").reduce((s, l) => s + l.value, 0);
  const sectorOpposed = links.filter((l) => l.type === "opposed").reduce((s, l) => s + l.value, 0);
  const totalRaised = sectorFiltered ? sectorSupported : sumOf("raised");
  const totalPacMoney = sectorFiltered ? sectorSupported : sumOf("pac");
  const totalOpposed = sectorFiltered ? sectorOpposed : null;
  const years = Array.from(new Set(elections.map((e) => e.election_year))).sort((a, b) => b - a);
  const states = Array.from(new Set(elections.map((e) => e.state))).sort();

  return NextResponse.json({
    nodes,
    links,
    stats: {
      totalCandidates: filteredCandidateIds.length,
      totalWon,
      totalLost,
      totalUnsourced,
      totalRaised,
      totalPacMoney,
      totalOpposed,
      years,
      states,
    },
  });
}
