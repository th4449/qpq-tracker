import { describe, expect, it } from "vitest";
import { parseRegulatoryTotals } from "./totals";

describe("parseRegulatoryTotals", () => {
  const good = { agencies: 258, officials: 1714, industry_ties: 45, dismissed: 2, commenters: 3736 };

  it("returns the counts as numbers", () => {
    expect(parseRegulatoryTotals(good)).toEqual(good);
  });

  it("accepts counts sent as numeric strings", () => {
    expect(parseRegulatoryTotals({ ...good, commenters: "3736" }).commenters).toBe(3736);
  });

  it("throws on a missing field instead of showing zero", () => {
    const { commenters: _omit, ...rest } = good;
    void _omit;
    expect(() => parseRegulatoryTotals(rest)).toThrow(/commenters/);
  });

  it("throws on null, negative and fractional values", () => {
    expect(() => parseRegulatoryTotals(null)).toThrow();
    expect(() => parseRegulatoryTotals({ ...good, officials: -1 })).toThrow(/officials/);
    expect(() => parseRegulatoryTotals({ ...good, dismissed: 1.5 })).toThrow(/dismissed/);
    expect(() => parseRegulatoryTotals({ ...good, agencies: "" })).toThrow(/agencies/);
  });
});
