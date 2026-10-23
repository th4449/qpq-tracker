// scripts/ingest/pac-chain-attribution.test.ts
//
// Guards the edge classifier that decides which donation rows start, extend
// or end a PAC money chain. Before 2026-10-23 it treated 22Y/22Z (contribution
// REFUNDS) as committee transfers, listed 11A/11C (Schedule A line numbers,
// which no row carries) as origin codes, called every 24T row terminal even
// though the ingest records those as individual -> conduit (WinRed/ActBlue)
// pass-throughs, and classified every coded-less PAC -> candidate committee
// contribution as a transfer, so direct PAC giving to campaigns never started
// a chain. Code list:
// https://www.fec.gov/campaign-finance-data/transaction-type-code-descriptions/

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { classifyEdge, classifyEdgeLegacy } = require("./pac-chain-attribution.js");

const person = { type: "person", external_ids: {} };
const candidate = { type: "person", external_ids: { fec_candidate_id: "H2CA25121" } };
const org = { type: "organization", external_ids: {} };
const pac = { type: "pac", external_ids: { fec_committee_id: "C00000001" } };
const superPac = { type: "pac", external_ids: { fec_committee_id: "C00000002" } };
const candCommittee = {
  type: "pac",
  external_ids: { fec_committee_id: "C00000003", fec_candidate_id: "S4OH00192" },
};
const conduit = { type: "pac", external_ids: { fec_committee_id: "C00694323" } }; // WinRed
const orgWithCommitteeId = { type: "organization", external_ids: { fec_committee_id: "C00000004" } };

const edge = (fecTxnType: string | null, donationType: string | null, donor: object, recipient: object, metadata = {}) =>
  classifyEdge({ fecTxnType, donationType, donor, recipient, metadata });

describe("classifyEdge with an FEC transaction type", () => {
  it("excludes contribution refunds (22Y, 22Z and the other refund codes)", () => {
    expect(edge("22Y", "individual", person, pac)).toBe("excluded");
    expect(edge("22Z", "pac", pac, candCommittee)).toBe("excluded");
    expect(edge("20Y", "individual", person, pac)).toBe("excluded");
    expect(edge("17Y", "individual", org, pac)).toBe("excluded");
    // the legacy rules called 22Y/22Z transfers
    expect(classifyEdgeLegacy("22Y", "individual", "person", "pac")).toBe("transfer");
  });

  it("treats individual and super PAC receipts as origins", () => {
    expect(edge("15", "individual", person, pac)).toBe("origin");
    expect(edge("15E", "individual", person, candCommittee)).toBe("origin");
    expect(edge("10", "individual", person, superPac)).toBe("origin");
    expect(edge("10", "corporate", org, superPac)).toBe("origin");
    expect(edge("15C", "individual", candidate, candCommittee)).toBe("origin");
    expect(edge("31", "individual", person, pac)).toBe("origin");
  });

  it("does not recognise Schedule A line numbers as codes", () => {
    // 11A/11C are line numbers; with a person donor the inference still says origin
    expect(edge("11A", "individual", person, pac)).toBe("origin");
    // but a committee donor is not turned into an origin by a line number
    expect(edge("11C", "pac", pac, superPac)).toBe("transfer");
    expect(classifyEdgeLegacy("11C", "pac", "pac", "pac")).toBe("origin");
  });

  it("excludes joint fundraising memo shares", () => {
    expect(edge("15J", "individual", person, pac)).toBe("excluded");
    expect(edge("31J", "individual", person, pac)).toBe("excluded");
    expect(edge("18J", "pac", pac, pac)).toBe("excluded");
  });

  it("classifies 24K by recipient: terminal to a candidate committee, transfer to another PAC", () => {
    expect(edge("24K", "pac", pac, candCommittee)).toBe("terminal");
    expect(edge("24K", "pac", pac, candidate)).toBe("terminal");
    expect(edge("24K", "pac", pac, superPac)).toBe("transfer");
    expect(edge("18K", "pac", pac, candCommittee)).toBe("terminal");
    expect(edge("15K", "pac", pac, candCommittee)).toBe("terminal");
    expect(edge("24Z", "pac", pac, superPac)).toBe("transfer");
  });

  it("keeps affiliated transfers as transfers", () => {
    expect(edge("18G", "party", pac, pac)).toBe("transfer");
    expect(edge("24G", "pac", pac, candCommittee)).toBe("transfer");
  });

  it("treats independent expenditures and coordinated spending as terminal", () => {
    expect(edge("24E", "independent_expenditure", superPac, candidate)).toBe("terminal");
    expect(edge("24A", "independent_expenditure", org, candidate)).toBe("terminal");
    expect(edge("24C", "party", pac, candidate)).toBe("terminal");
  });

  it("excludes conduit pass-through rows recorded as individual -> conduit", () => {
    expect(edge("24T", "individual", person, conduit)).toBe("excluded");
    expect(edge("24I", "individual", person, conduit)).toBe("excluded");
    expect(edge("15T", "individual", person, conduit)).toBe("excluded");
    expect(classifyEdgeLegacy("24T", "individual", "person", "pac")).toBe("terminal");
  });

  it("keeps a committee's 24T to a candidate committee terminal", () => {
    expect(edge("24T", "pac", conduit, candCommittee)).toBe("terminal");
    expect(edge("24T", "pac", conduit, superPac)).toBe("transfer");
  });

  it("is case-insensitive and tolerant of whitespace", () => {
    expect(edge("24k", "pac", pac, candCommittee)).toBe("terminal");
    expect(edge(" 22z ", "pac", pac, pac)).toBe("excluded");
  });
});

describe("classifyEdge fallback for rows with no transaction type", () => {
  it("makes PAC -> candidate committee a terminal edge (the legacy rules called it a transfer)", () => {
    expect(edge(null, "pac", pac, candCommittee)).toBe("terminal");
    expect(edge(null, "corporate", pac, candCommittee)).toBe("terminal");
    expect(classifyEdgeLegacy(null, "pac", "pac", "pac")).toBe("transfer");
  });

  it("keeps PAC -> PAC a transfer and PAC -> candidate a terminal edge", () => {
    expect(edge(null, "pac", pac, superPac)).toBe("transfer");
    expect(edge(null, "party", pac, pac)).toBe("transfer");
    expect(edge(null, "pac", pac, candidate)).toBe("terminal");
    expect(edge(null, "pac", pac, person)).toBe("terminal");
  });

  it("treats IE rows as terminal", () => {
    expect(edge(null, "independent_expenditure", superPac, candidate)).toBe("terminal");
  });

  it("treats people and companies giving to committees as origins", () => {
    expect(edge(null, "individual", person, pac)).toBe("origin");
    expect(edge(null, "individual", person, candCommittee)).toBe("origin");
    expect(edge(null, "corporate", org, superPac)).toBe("origin");
    expect(edge(null, "individual", person, candidate)).toBe("origin");
    expect(edge(null, "party", candidate, pac)).toBe("origin");
  });

  it("treats an organization row that carries an FEC committee id as a committee", () => {
    expect(edge(null, "pac", orgWithCommitteeId, candCommittee)).toBe("terminal");
    expect(edge(null, "pac", orgWithCommitteeId, superPac)).toBe("transfer");
  });

  it("leaves unrecognised shapes unknown", () => {
    expect(edge(null, "corporate", org, candidate)).toBe("unknown");
    expect(edge(null, "pac", pac, org)).toBe("unknown");
  });
});

describe("classifyEdge standard exclusions", () => {
  it("excludes rows every public aggregate already excludes", () => {
    expect(edge(null, "pac", org, candCommittee, { is_conduit_memo: "true" })).toBe("excluded");
    expect(edge("15", "individual", person, pac, { is_conduit_memo: true })).toBe("excluded");
    expect(edge(null, "pac", pac, pac, { self_transfer: "true" })).toBe("excluded");
    expect(edge(null, "individual", person, pac, { unverified_name_match: "true" })).toBe("excluded");
    expect(edge(null, "individual", person, pac, { quarantined: "true" })).toBe("excluded");
    expect(edge("24E", "independent_expenditure", superPac, candidate, { superseded_filing: "FEC-123" })).toBe("excluded");
  });

  it("does not exclude on a false flag", () => {
    expect(edge(null, "individual", person, pac, { is_conduit_memo: "false" })).toBe("origin");
  });
});

// ---------------------------------------------------------------------------
// Bounded tracing (2026-10-23). The first rebuild with the corrected
// classifier split every outflow across every inflow and hit a 2M-row cap at
// 1.4% of terminal edges (migration 303). The walk now pools inflows whose
// share is below --min-share, keeps at most --edge-budget rows per terminal
// edge, aggregates across edges, and must account for every terminal dollar.
// ---------------------------------------------------------------------------
const {
  buildGraph, indexNodes, datedInflowsThrough, traceAllChains,
} = require("./pac-chain-attribution.js");

function toyGraph() {
  const ent = (id: string, type: string, ext: Record<string, string> = {}) => ({ id, name: id, type, external_ids: ext });
  const entities = [
    ent("big", "person"),
    ent("feeder-donor", "person"),
    ent("super", "pac", { fec_committee_id: "C00000010" }),
    ent("feeder", "pac", { fec_committee_id: "C00000011" }),
    ent("cand", "person", { fec_candidate_id: "H4CA00001" }),
  ];
  const donations: Record<string, unknown>[] = [
    { id: "d1", donor_id: "big", recipient_id: "super", amount: 100000, date: "2024-01-01", type: "individual", metadata: { fec_transaction_type: "15" } },
    { id: "d2", donor_id: "feeder-donor", recipient_id: "feeder", amount: 5000, date: "2024-01-01", type: "individual", metadata: { fec_transaction_type: "15" } },
    { id: "d3", donor_id: "feeder", recipient_id: "super", amount: 5000, date: "2024-01-05", type: "pac", metadata: { fec_transaction_type: "18G" } },
    { id: "ie1", donor_id: "super", recipient_id: "cand", amount: 50000, date: "2024-03-01", type: "independent_expenditure", metadata: { fec_transaction_type: "24E", support_oppose: "S" } },
    { id: "ie2", donor_id: "super", recipient_id: "cand", amount: 20000, date: "2024-04-01", type: "independent_expenditure", metadata: { fec_transaction_type: "24E", support_oppose: "S" } },
  ];
  for (let i = 0; i < 100; i++) {
    entities.push(ent(`small${i}`, "person"));
    donations.push({ id: `s${i}`, donor_id: `small${i}`, recipient_id: "super", amount: 10, date: "2024-01-02", type: "individual", metadata: { fec_transaction_type: "15" } });
  }
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const nodes = buildGraph(donations, entityMap);
  indexNodes(nodes);
  return { nodes, entityMap };
}

const baseOpts = { cycle: 2024, maxHops: 5, minAmount: 100, minShare: 25, edgeBudget: 500, maxRows: 1000 };

describe("bounded chain tracing", () => {
  it("finds the dated inflow total with a binary search", () => {
    const { nodes } = toyGraph();
    const sup = nodes.get("super");
    expect(datedInflowsThrough(sup, "2024-01-01")).toEqual({ total: 100000, count: 1 });
    expect(datedInflowsThrough(sup, "2024-01-03").total).toBeCloseTo(101000);
    expect(datedInflowsThrough(sup, "2023-12-31")).toEqual({ total: 0, count: 0 });
  });

  it("pools small donors, aggregates across edges and conserves every dollar", () => {
    const { nodes, entityMap } = toyGraph();
    const { attributions, coverageRows, terminalTotal, remainderTotals } = traceAllChains(nodes, entityMap, baseOpts);
    expect(terminalTotal).toBe(70000);
    // One aggregated row per (origin, terminal, path): big donor and the feeder chain
    const big = attributions.find((a: { origin_entity_id: string }) => a.origin_entity_id === "big");
    const viaFeeder = attributions.find((a: { origin_entity_id: string }) => a.origin_entity_id === "feeder-donor");
    expect(attributions).toHaveLength(2);
    expect(big.path).toEqual(["big", "super", "cand"]);
    expect(viaFeeder.path).toEqual(["feeder-donor", "feeder", "super", "cand"]);
    expect(viaFeeder.hop_count).toBe(2);
    // $10 donors get ~$4.7 of each outflow: below the $25 share, pooled at the super PAC
    expect(remainderTotals.small_origin_amount).toBeGreaterThan(0);
    expect(remainderTotals.small_origin_lines).toBe(200); // 100 donors x 2 edges
    const stored = attributions.reduce((s: number, a: { attributed_amount: number }) => s + a.attributed_amount, 0);
    expect(stored + remainderTotals.small_origin_amount + remainderTotals.below_min_amount).toBeCloseTo(70000, 0);
    expect(coverageRows.find((c: { at_entity_id: string }) => c.at_entity_id === "super")).toBeTruthy();
    expect(big.support_oppose).toBe("S");
  });

  it("trims beyond the edge budget and still conserves", () => {
    const { nodes, entityMap } = toyGraph();
    const r = traceAllChains(nodes, entityMap, { ...baseOpts, edgeBudget: 1 });
    expect(r.attributions).toHaveLength(1);
    expect(r.attributions[0].origin_entity_id).toBe("big");
    expect(r.remainderTotals.budget_trimmed_amount).toBeGreaterThan(0);
  });

  it("aborts instead of truncating when the row ceiling is exceeded", () => {
    const { nodes, entityMap } = toyGraph();
    expect(() => traceAllChains(nodes, entityMap, { ...baseOpts, maxRows: 1 })).toThrow(/max-rows/);
  });
});
