import { describe, expect, it } from "vitest";
import type { StudyVote } from "@/lib/data-centers";
import { groupVotes, plainQuestion } from "./study-votes";

const base = { outcome_id: "hb1601", title: "HB1601", slug: null, status: "vetoed", chamber: "house" };
const rollA: StudyVote = { ...base, position: "nay", date: "2025-04-02", roll: 2519270, question: "House rejected Governor's recommendation (11-Y 85-N)" };
const rollB: StudyVote = { ...base, position: "yea", date: "2025-04-02", roll: 2519271, question: "Motion to pass in enrolled form rejected (51-Y 44-N)" };
const rollC: StudyVote = { ...base, position: "yea", date: "2025-01-23", roll: 2518207, question: "Read third time and passed House (57-Y 40-N)" };

describe("groupVotes", () => {
  it("runs a measure's rolls by date, then roll number, whatever order they arrive in", () => {
    const one = groupVotes([rollA, rollB, rollC]);
    const two = groupVotes([rollB, rollC, rollA]);
    expect(one).toEqual(two);
    expect(one[0].rolls.map((r) => r.question)).toEqual([rollC.question, rollA.question, rollB.question]);
    expect(one[0].rolls.map((r) => r.position)).toEqual(["yea", "nay", "yea"]);
  });

  it("puts the measure with the latest roll first", () => {
    const later: StudyVote = { ...base, outcome_id: "hb153", title: "HB153", position: "yea", date: "2026-03-14", roll: 26111218, question: "Conference report" };
    expect(groupVotes([rollC, later]).map((g) => g.outcome_id)).toEqual(["hb153", "hb1601"]);
  });

  it("reads a cache built before the question was added", () => {
    const old: StudyVote = { ...base, position: "yea", date: "2025-01-23" };
    expect(groupVotes([old])[0].rolls).toEqual([{ position: "yea", date: "2025-01-23", question: null }]);
  });
});

describe("plainQuestion", () => {
  it("keeps the record's wording and lowers only a question in capitals", () => {
    expect(plainQuestion("PASSAGE")).toBe("Passage");
    expect(plainQuestion("W/O REF. TO FILE SB886 Padilla (28-10)")).toBe("W/O REF. TO FILE SB886 Padilla (28-10)");
    expect(plainQuestion("Third reading")).toBe("Third reading");
    expect(plainQuestion(null)).toBeNull();
  });
});
