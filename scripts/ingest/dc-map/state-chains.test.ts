// scripts/ingest/dc-map/state-chains.test.ts
//
// The state chain reader: every substantive roll comes from the General
// Assembly's files with its question, procedural rolls stay out, governors'
// actions come from the bill's history, governors' committees count as the
// governor's, and a bill's title is read for what it is about.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { billRolls, governorAction, statusFrom, decisionFrom, linesFrom, parseHistory, parseVotes, questionOf, bodyOf, subjectOf } = require("./state-chains.js");

const lis = {
  history: [
    { Bill_id: "HB1", History_date: "2/11/2025", History_description: "S Constitutional reading dispensed (on 2nd reading) (40-Y 0-N)", History_refid: "SV382" },
    { Bill_id: "HB1", History_date: "1/23/2025", History_description: "H Read third time and passed House (57-Y 40-N)", History_refid: "2518207" },
    { Bill_id: "HB1", History_date: "1/17/2025", History_description: "H Reported from Counties, Cities and Towns with amendment(s) (13-Y 9-N)", History_refid: "H07V2510260" },
    { Bill_id: "HB1", History_date: "1/10/2025", History_description: "H Subcommittee recommends laying on the table (4-Y 1-N)", History_refid: "H14004V2512007" },
    { Bill_id: "HB1", History_date: "2/22/2025", History_description: "H Conference report agreed to by House (55-Y 44-N)", History_refid: "2519170" },
    { Bill_id: "HB1", History_date: "5/2/2025", History_description: "Vetoed by Governor", History_refid: "" },
    { Bill_id: "HB2", History_date: "4/13/2026", History_description: "Approved by Governor-Chapter 567 (effective 7/1/2026)", History_refid: "" },
    { Bill_id: "HB9", History_date: "1/23/2025", History_description: "H Passed House (99-Y 0-N)", History_refid: "2518207" },
  ],
  votes: new Map([
    ["SV382", ["S0001", "Y"]],
    ["2518207", ["H0212", "Y", "H0217", "N", ""]],
    ["H07V2510260", ["H0212", "N"]],
    ["H14004V2512007", ["H0212", "X", "H0249", "Y"]],
    ["2519170", ["H0212", "A"]],
  ]),
  members: new Map([["H0212", "Jeion A. Ward"], ["H0217", "C. Todd Gilbert"], ["H0249", "Charniele L. Herring"]]),
  bills: new Map(),
};
const spec = { bill: "HB1", session: "20251", status: "vetoed", title: "HB1 (Virginia): Siting of data centers; site assessment; high energy use facility." };
const entities = new Map([["H0249", { id: "e-herring", name: "Charniele L. Herring" }], ["H0212", { id: "e-ward", name: "Jeion A. Ward" }]]);

describe("billRolls", () => {
  it("reads every roll on the bill from the files, oldest first, with who cast it", () => {
    const rolls = billRolls(spec, lis, entities);
    expect(rolls.map((r: { roll: string; chamber: string; procedural: boolean }) => [r.roll, r.chamber, r.procedural])).toEqual([
      ["H14004V2512007", "House subcommittee", false],
      ["H07V2510260", "House committee", false],
      ["2518207", "House", false],
      ["SV382", "Senate", true],
      ["2519170", "House", false],
    ]);
    const third = rolls[2];
    expect(third.question).toBe("Read third time and passed House (57-Y 40-N)");
    expect(third.members).toEqual([
      { id: "e-ward", no: "H0212", name: "Jeion A. Ward", position: "yes" },
      { id: "lis:H0217", no: "H0217", name: "C. Todd Gilbert", position: "no" },
    ]);
  });
});

describe("not on the roll", () => {
  it("drops a committee chair the vote page does not list, and keeps a real non-voter and any vote the chair cast", () => {
    const file = {
      ...lis,
      history: [{ Bill_id: "HB2578", History_date: "1/30/2025", History_description: "H Subcommittee recommends laying on the table (4-Y 1-N)", History_refid: "H14004V2512007" }],
      votes: new Map([["H14004V2512007", ["H0173", "X", "H0249", "Y", "H0212", "X"]]]),
    };
    const [roll] = billRolls({ bill: "HB2578", session: "20251" }, file, new Map());
    expect(roll.members.map((m: { no: string; position: string }) => [m.no, m.position])).toEqual([["H0249", "yes"], ["H0212", "not_voting"]]);

    const voted = { ...file, votes: new Map([["H14004V2512007", ["H0173", "Y"]]]) };
    const [same] = billRolls({ bill: "HB2578", session: "20251" }, voted, new Map());
    expect(same.members.map((m: { no: string; position: string }) => [m.no, m.position])).toEqual([["H0173", "yes"]]);
  });
});

describe("governorAction", () => {
  it("reads a veto and a signature from the history, and the governor by date", () => {
    expect(governorAction(spec, lis)).toMatchObject({ key: "Virginia:governor:youngkin", position: "vetoed", date: "2025-05-02" });
    expect(governorAction({ ...spec, bill: "HB2" }, lis)).toMatchObject({ key: "Virginia:governor:spanberger", position: "signed", date: "2026-04-13", question: "Approved by Governor-Chapter 567 (effective 7/1/2026)" });
    expect(governorAction({ ...spec, bill: "HB9" }, lis)).toBeNull();
  });
});

describe("statusFrom", () => {
  const carried = { history: [
    { Bill_id: "SB336", History_date: "2/13/2026", History_description: "S Read third time and passed Senate (38-Y 0-N 1-A)", History_refid: "SV1" },
    { Bill_id: "SB336", History_date: "3/6/2026", History_description: "H Continued to next session in Rules (Voice Vote)", History_refid: "" },
  ] };

  it("reads a bill the House continued as continued, whatever the database says", () => {
    const d = decisionFrom({ bill: "SB336", session: "20261", status: statusFrom({ bill: "SB336", status: "passed" }, carried), title: "SB336 (Virginia): Tier 2 emergency generators." }, [], null);
    expect(d).toMatchObject({ status: "Continued", reach: "Not law. Held in a committee for the next session." });
  });

  it("keeps the database status otherwise", () => {
    expect(statusFrom(spec, lis)).toBe("vetoed");
  });
});

describe("decisionFrom", () => {
  it("lists a member once per substantive roll, leaves procedural rolls out, and adds the governor", () => {
    const rolls = billRolls(spec, lis, entities);
    const d = decisionFrom(spec, rolls, governorAction(spec, lis));
    expect(d).toMatchObject({ bill: "HB1", title: "HB 1 (2025): Siting of data centers; site assessment; high energy use facility", status: "Vetoed", date: "2025-05-02" });
    expect(d.rolls.map((r: { roll: string }) => r.roll)).toEqual(["H14004V2512007", "H07V2510260", "2518207", "2519170"]);
    const ward = d.actions.filter((a: { official_key: string }) => a.official_key === "Virginia:e-ward");
    expect(ward.map((a: { roll: string; position: string; member: string }) => [a.roll, a.position, a.member])).toEqual([
      ["H14004V2512007", "not_voting", "H0212"], ["H07V2510260", "no", "H0212"], ["2518207", "yes", "H0212"], ["2519170", "abstain", "H0212"],
    ]);
    expect(d.actions.find((a: { body: string }) => a.body === "Governor")).toMatchObject({ position: "vetoed", question: "Vetoed by Governor" });
    expect(d.actions.some((a: { roll: string }) => a.roll === "SV382")).toBe(false);
  });
});

describe("question and body", () => {
  it("reads LIS's wording", () => {
    expect(questionOf("H VOTE: Passage (55-Y 42-N 1-A)")).toBe("Passage (55-Y 42-N 1-A)");
    expect(questionOf("S Senator McDougle             Amendment rejected (19-Y 20-N 0-A)")).toBe("Senator McDougle Amendment rejected (19-Y 20-N 0-A)");
    expect(bodyOf("S12V0221", "S Continued to 2025 in General Laws and Technology (9-Y 3-N 3-A)")).toBe("Senate committee");
    expect(bodyOf("2510002", "H Reported from Privileges and Elections (12-Y 9-N)")).toBe("House committee");
    expect(bodyOf("SV1527", "S Senate concurred in Governor's recommendation (37-Y 2-N)")).toBe("Senate");
  });
});

describe("parsers", () => {
  it("trims the roll ids the 2024 file pads", () => {
    const votes = parseVotes('"HV0660    ","H0056","N","H0073","A"\n"2518207","H0056","Y"\n');
    expect(votes.get("HV0660")).toEqual(["H0056", "N", "H0073", "A"]);
    expect(votes.get("2518207")).toEqual(["H0056", "Y"]);
  });

  it("reads the 2024 history file's stray header spaces and padded refids", () => {
    const rows = parseHistory('"Bill_id","History_date", "History_description", "History_refid"\n"HB338","2024-02-13T00:00:00","H VOTE: Passage (55-Y 42-N 1-A)","HV0660              "\n');
    expect(rows).toEqual([{ Bill_id: "HB338", History_date: "2024-02-13T00:00:00", History_description: "H VOTE: Passage (55-Y 42-N 1-A)", History_refid: "HV0660" }]);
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
