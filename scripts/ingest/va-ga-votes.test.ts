// scripts/ingest/va-ga-votes.test.ts
//
// The Virginia vote loader's reading of LIS history lines: eight-digit roll
// ids, block votes on every bill they cover, and both date forms.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { FLOOR_ROLL, rollsFromHistory, isoDay, voteMetadata } = require("./va-ga-votes.js");

describe("FLOOR_ROLL", () => {
  it("takes floor ids of seven and eight digits, not committees or print numbers", () => {
    for (const id of ["HV0660", "SV1527", "2619999", "26110000"]) expect(FLOOR_ROLL.test(id)).toBe(true);
    for (const id of ["H14V2511556", "H14004V2512007", "25100023D", "HB338", "VSV1094", ""]) expect(FLOOR_ROLL.test(id)).toBe(false);
  });
});

describe("voteMetadata", () => {
  it("records the question in the General Assembly's words, and where it came from", () => {
    const meta = { description: "H Senate substitute rejected by House  (0-Y 98-N 0-A)", date: "2026-03-12" };
    expect(voteMetadata(meta, "HB153", "20261", null)).toEqual({
      roll_question: "Senate substitute rejected by House (0-Y 98-N 0-A)",
      roll_question_source: "LIS HB153 2026 history, Mar 12, 2026",
    });
    expect(voteMetadata({ description: "H VOTE: Passage (55-Y 42-N 1-A)", date: "2024-02-13" }, "HB338", "20241", "t").load_tag).toBe("t");
    expect(voteMetadata({ description: "H VOTE: Passage (55-Y 42-N 1-A)", date: "2024-02-13" }, "HB338", "20241", null).roll_question).toBe("Passage (55-Y 42-N 1-A)");
  });
});

describe("rollsFromHistory", () => {
  it("keeps a block vote on every bill it covers", () => {
    const rolls = rollsFromHistory([
      ["HB1", "2/20/2026", "S Passed Senate Block Vote (40-Y 0-N 0-A)", "SV866"],
      ["HB3", "2/20/2026", "S Passed Senate Block Vote (40-Y 0-N 0-A)", "SV866"],
      ["HB5", "3/14/2026", "H Conference report agreed to by House (93-Y 2-N 0-A)", "26111218"],
      ["HB5", "1/10/2026", "H Referred to Committee", ""],
    ]);
    expect([...rolls.get("SV866").keys()]).toEqual(["HB1", "HB3"]);
    expect(rolls.get("SV866").get("HB3")).toMatchObject({ date: "2026-02-20", chamber: "senate" });
    expect(rolls.get("26111218").get("HB5")).toMatchObject({ date: "2026-03-14", chamber: "house" });
    expect(rolls.size).toBe(2);
  });

  it("reads the 2024 files' padded ids", () => {
    const rolls = rollsFromHistory([["HB338", "2024-02-13T00:00:00", "H VOTE: Passage (55-Y 42-N 1-A)", "HV0660              "]]);
    expect(rolls.get("HV0660").get("HB338")).toMatchObject({ date: "2024-02-13", chamber: "house" });
  });
});

describe("isoDay", () => {
  it("reads both date forms", () => {
    expect(isoDay("1/30/2025")).toBe("2025-01-30");
    expect(isoDay("2024-02-13T00:00:00")).toBe("2024-02-13");
    expect(isoDay("")).toBeNull();
  });
});
