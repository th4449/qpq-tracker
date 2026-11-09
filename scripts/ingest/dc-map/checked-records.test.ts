// scripts/ingest/dc-map/checked-records.test.ts
//
// The hand-read vote records must name every member of the 2020–2023 Prince
// William Board exactly once, so that positionsOf() attaches each vote to the
// right official (verification-log.md, sections 4 and 5).
import { describe, expect, it } from "vitest";
import { VOTES } from "./checked-records.js";

type Vote = {
  record_key: string; date: string; document: string; county: string; scope: string;
  application_numbers: string[]; covers_applications: string[];
  moved_by: string | null; seconded_by: string | null;
  tally: Record<"yes" | "no" | "abstain" | "absent" | "recused", string[]>;
  names: Record<string, string>; outcome: unknown; source_note: string;
};
const votes = VOTES as Vote[];
const BOARD_2021 = ["Angry", "Bailey", "Boddye", "Candland", "Franklin", "Lawson", "Vega", "Wheeler"];
const BOARD_2023 = ["Angry", "Bailey", "Boddye", "Weir", "Franklin", "Lawson", "Vega", "Wheeler"];
const members = (v: Vote) => Object.values(v.tally).flat();

describe("checked-records vote rows", () => {
  it("have unique keys and a county", () => {
    expect(new Set(votes.map((v) => v.record_key)).size).toBe(votes.length);
    for (const v of votes) expect(v.county).toBe("Prince William");
  });

  it("name each sitting member once, by surname, with the mover and seconder among the ayes", () => {
    for (const v of votes) {
      const board = v.date < "2023-01-01" ? BOARD_2021 : BOARD_2023;
      expect(members(v).sort(), v.record_key).toEqual([...board].sort());
      if (v.moved_by) expect(v.tally.yes, v.record_key).toContain(v.moved_by);
      if (v.seconded_by) expect(v.tally.yes, v.record_key).toContain(v.seconded_by);
    }
  });

  it("give a full name for every surname that has one on the seat record", () => {
    for (const v of votes) for (const n of members(v)) if (n !== "Weir") expect(v.names[n], `${v.record_key} ${n}`).toMatch(/\s/);
  });

  it("carry the six FOIA2026-0249 ordinances with the roll calls read from them", () => {
    const foia = votes.filter((v) => v.document.startsWith("Ord. 21-"));
    expect(foia.map((v) => v.document)).toEqual(["Ord. 21-29", "Ord. 21-30", "Ord. 21-48", "Ord. 21-58", "Ord. 21-65", "Ord. 21-66"]);
    const tally = (k: string) => { const v = foia.find((x) => x.record_key === k)!; return `${v.tally.yes.length}-${v.tally.no.length}`; };
    expect([tally("pwc:ord-21-29"), tally("pwc:ord-21-30"), tally("pwc:ord-21-48"), tally("pwc:ord-21-58"), tally("pwc:ord-21-65"), tally("pwc:ord-21-66")])
      .toEqual(["5-3", "5-3", "7-1", "8-0", "6-2", "6-2"]);
    for (const v of foia) {
      expect(v.outcome).toBeNull();
      expect(v.source_note).toMatch(/FOIA2026-0249/);
      // A site vote covers its own case; the overlay amendment covers none yet.
      expect(v.covers_applications).toEqual(v.scope === "area" ? [] : v.application_numbers);
    }
  });
});
