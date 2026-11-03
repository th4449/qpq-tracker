// scripts/ingest/dc-map/state-chains.test.ts
//
// The state chain reader: roll calls come from the relationship rows'
// descriptions, fragments are dropped, governors' committees count as the
// governor's, and a bill's title is read for what it is about.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { rollsFrom, decisionsFrom, linesFrom, lisRolls, parseVotes, subjectOf } = require("./state-chains.js");

const rel = (id: string, pos: string, roll: string, question: string, date: string, outcome = "o1") => ({
  source_entity_id: id, target_outcome_id: outcome, date, source_url: "https://lis.virginia.gov/bill-details/20251/HB1601",
  description: `Vote ${pos} on VA GA roll ${roll} (${question})`,
});

describe("rollsFrom", () => {
  it("reads each roll's chamber and question, and drops fragments", () => {
    const rels = [
      ...Array.from({ length: 25 }, (_, i) => rel(`m${i}`, i < 15 ? "yea" : "nay", "2518207", "H Read third time and passed House (57-Y 40-N)", "2025-01-23")),
      rel("x", "yea", "SV472", "S Senator McDougle             Amendment rejected (19-Y 20-N 0-A)", "2026-02-16"),
    ];
    const rolls = rollsFrom(rels, new Map([["m0", "Del. Zero"]]));
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ roll: "2518207", chamber: "House", question: "Read third time and passed House (57-Y 40-N)" });
    expect(rolls[0].members[0]).toEqual({ id: "m0", name: "Del. Zero", position: "yes" });
    expect(rolls[0].members[20].position).toBe("no");
  });
});

describe("decisionsFrom", () => {
  it("adds the governor's veto and keys members by entity", () => {
    const rolls = rollsFrom(Array.from({ length: 20 }, (_, i) => rel(`m${i}`, "yea", "2518207", "H Passage (20-Y 0-N)", "2025-01-23")), new Map());
    const [d] = decisionsFrom([{ id: "o1", title: "HB1601 (Virginia): Siting of data centers; site assessment; high energy use facility.", status: "vetoed", date: "2025-05-02", official_url: "https://lis.virginia.gov/bill-details/20251/HB1601" }], rolls);
    expect(d).toMatchObject({ bill: "HB1601", title: "HB 1601 (2025): Siting of data centers; site assessment; high energy use facility", status: "Vetoed", date: "2025-05-02" });
    expect(d.actions.find((a: { body: string }) => a.body === "Governor")).toMatchObject({ official_key: "Virginia:governor:youngkin", position: "vetoed" });
    expect(d.actions[0].official_key).toBe("Virginia:m0");
  });

  it("gives each member the LIS number that places them in a seat", () => {
    const rolls = rollsFrom(Array.from({ length: 20 }, (_, i) => rel(`m${i}`, "yea", "2518207", "H Passage (20-Y 0-N)", "2025-01-23")), new Map());
    const [d] = decisionsFrom([{ id: "o1", title: "HB1601 (Virginia): Siting.", status: "failed", date: "2025-01-23", official_url: "" }], rolls, new Map([["m0", "H0301"]]));
    expect(d.actions[0].member).toBe("H0301");
    expect(d.actions[1].member).toBeNull();
  });
});

describe("lisRolls", () => {
  it("reads a subcommittee roll from the LIS files, with each member's entity where one is known", () => {
    // HB 2578, Jan 30, 2025, as the 20251 files give it.
    const lis = {
      history: [{ Bill_id: "HB2578", History_date: "1/30/2025", History_description: "H Subcommittee recommends laying on the table (4-Y 1-N)", History_refid: "H14004V2512007" }],
      votes: new Map([["H14004V2512007", ["H0212", "X", "H0217", "Y", "H0249", "Y", "H0269", "N", ""]]]),
      members: new Map([["H0212", "Jeion A. Ward"], ["H0217", "C. Todd Gilbert"], ["H0249", "Charniele L. Herring"], ["H0269", "Richard C. \"Rip\" Sullivan, Jr."]]),
      bills: new Map(),
    };
    const [r] = lisRolls({ bill: "HB2578", session: "20251", rolls: ["H14004V2512007"] }, lis, "lis:20251:HB2578", new Map([["H0249", { id: "e-herring", name: "Charniele L. Herring" }]]));
    expect(r).toMatchObject({ date: "2025-01-30", chamber: "House", body: "House subcommittee", question: "Subcommittee recommends laying on the table (4-Y 1-N)" });
    expect(r.members.map((m: { id: string; position: string }) => [m.id, m.position])).toEqual([["lis:H0212", "not_voting"], ["lis:H0217", "yes"], ["e-herring", "yes"], ["lis:H0269", "no"]]);
  });
});

describe("parseVotes", () => {
  it("trims the roll ids the 2024 file pads", () => {
    const votes = parseVotes('"HV0660    ","H0056","N","H0073","A"\n"2518207","H0056","Y"\n');
    expect(votes.get("HV0660")).toEqual(["H0056", "N", "H0073", "A"]);
    expect(votes.get("2518207")).toEqual(["H0056", "Y"]);
  });
});

describe("linesFrom", () => {
  it("files a gift to a governor's committee under the governor, and skips self-transfers and other payers", () => {
    const lines = linesFrom([
      { id: "d1", donor_id: "amz", recipient_id: "a1a17105-faa7-4f86-9f3b-91fa140125fa", amount: "25000.00", date: "2025-01-04", type: "corporate", source_url: "https://www.vpap.org/x", metadata: { vpap_recipient_name: "Spirit of Virginia", vpap_row_key: "k1", reported_by: "recipient" } },
      { id: "d2", donor_id: "amz", recipient_id: "m1", amount: "1000", date: "2025-01-04", type: "corporate", source_url: "", metadata: { self_transfer: true } },
      { id: "d3", donor_id: "other", recipient_id: "m1", amount: "1000", date: "2025-01-04", type: "corporate", source_url: "", metadata: {} },
    ], new Map([["amz", "Amazon.com Inc"], ["other", "Someone Else"]]), new Map([["m1", "Del. One"]]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ payer_group: "Amazon", official_key: "Virginia:governor:youngkin", official_name: "Glenn Youngkin", committee: "Spirit of Virginia", amount: 25000, form: "cash", committee_basis: "Spirit of Virginia, Youngkin's PAC" });
    expect(lines[0].source).toBe("VPAP, reported by the recipient; VPAP republishes the ELECT filings; row k1");
  });
});

describe("subjectOf", () => {
  it("names the cost-allocation bills by what they do", () => {
    expect(subjectOf("SB253 (Virginia): Electric utilities; pilot programs for energy assistance and weatherization for certain individuals. Enacted as Acts of Assembly Chapter 1124 (2026), the data center cost-allocation bill.")).toBe("data center cost allocation (Acts of Assembly, Chapter 1124)");
  });
});
