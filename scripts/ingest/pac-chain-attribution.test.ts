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
