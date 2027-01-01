import { describe, expect, it } from "vitest";
import {
  compareMembers,
  dates,
  entryKey,
  matchTracker,
  period,
  study,
  votes,
  type LedgerRow,
} from "./comparison";

describe("FIT21 comparison", () => {
  it("matches the House vote and holds vote-day payments in their own period", () => {
    expect(votes(study.members)).toMatchObject({ n: 430, yea: 279, nay: 136, other: 15 });
    expect(dates(90)).toEqual({
      Before: "2024-02-22 to 2024-05-21",
      "Vote day": "2024-05-22",
      After: "2024-05-23 to 2024-08-20",
    });
    expect(study.spending.filter((r) => period(r.days) === "Vote day").reduce((t, r) => t + r.cents, 0)).toBe(
      153042120,
    );
  });
  it("keeps election target office and roll-call votes separate", () => {
    const porter = study.members.find((m) => m.id === "P000618")!;
    const m = compareMembers([porter], study.spending);
    expect(porter.vote).toBe("Nay");
    expect(m.exposure.get(porter.id)).toBe("Opposition only");
    expect(study.spending.filter((r) => r.member === porter.id).every((r) => r.office === "S")).toBe(true);
    expect(
      compareMembers(
        [porter],
        study.spending.filter((r) => r.office === "H"),
      ).exposure.get(porter.id),
    ).toBe("No linked pre-vote line");
  });
  it("matches one eligible filing record and excludes aggregates and duplicates", () => {
    const r = study.spending[0];
    const row: LedgerRow = {
      id: "a",
      date: r.date,
      cents: r.cents,
      schedule: "E",
      cycle: 2024,
      eligible: true,
      transaction: r.transaction,
      aggregate: false,
    };
    expect(matchTracker({ [r.committee]: [row] })).toEqual([entryKey(r.committee, r)]);
    expect(matchTracker({ [r.committee]: [row, { ...row, id: "b" }] })).toEqual([]);
    expect(matchTracker({ [r.committee]: [{ ...row, aggregate: true }] })).toEqual([]);
  });
});
