// scripts/ingest/dc-map/audit-votes.test.ts
//
// The vote audit reports a roll that is missing rather than skipping it, and
// every other way a row can be wrong.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { compareBill, memberKeys } = require("./audit-votes.js");

const entityOf = new Map([["H1", "a"], ["H2", "b"], ["H3", "c"]]);
const roll = (id: string, number: number, roster: [string, string][], chamber = "house") => ({ id, chamber, number, roster: roster.map(([no, position]) => ({ no, position })) });
const row = (member_entity_id: string, roll_number: number, position: string, chamber = "house") => ({ member_entity_id, chamber, roll_number, position });

describe("compareBill", () => {
  it("passes when every member's position is held", () => {
    const r = compareBill([roll("26111218", 26111218, [["H1", "yes"], ["H2", "no"]])], [row("a", 26111218, "yes"), row("b", 26111218, "no")], entityOf, "HB1");
    expect(r).toEqual({ matched: 2, problems: [] });
  });

  it("fails on a roll production does not hold", () => {
    const r = compareBill([roll("26111218", 26111218, [["H1", "yes"]])], [], entityOf, "HB153");
    expect(r.problems).toEqual([{ status: "roll_missing", bill: "HB153", roll: "26111218", members: 1 }]);
  });

  it("names a missing member, a wrong position, an unknown number and an extra row", () => {
    const r = compareBill([roll("SV1", 1, [["H1", "yes"], ["H2", "no"], ["H9", "yes"]])], [row("b", 1, "yes"), row("c", 1, "yes")], entityOf, "HB1");
    expect(r.problems.map((p: { status: string }) => p.status).sort()).toEqual(["extra_row", "member_missing", "no_record", "position_differs"]);
  });

  it("keeps a House roll and a Senate roll with the same number apart", () => {
    const r = compareBill([roll("HV1163", 1163, [["H1", "yes"]]), roll("SV1163", 1163, [["H2", "no"]], "senate")],
      [row("a", 1163, "yes"), row("b", 1163, "no", "senate")], entityOf, "SB313");
    expect(r).toEqual({ matched: 2, problems: [] });
  });

  it("names rows on a roll the files do not list", () => {
    const r = compareBill([], [row("a", 77, "yes")], entityOf, "HB1");
    expect(r.problems[0]).toMatchObject({ status: "row_on_unlisted_roll", roll: "house|77" });
  });
});

describe("memberKeys", () => {
  it("reads the number, the key and aliases, and ignores other keys", () => {
    expect(memberKeys({ internal_key: "va_lis:S0133", va_lis_member: "S0133", internal_key_aliases: ["vpap_candidate:255574", "va_lis:H0381"] }).sort()).toEqual(["H0381", "S0133"]);
  });
});
