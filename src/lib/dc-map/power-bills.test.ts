// src/lib/dc-map/power-bills.test.ts
import { describe, expect, it } from "vitest";
import { BILL_RECORDS, billRecordsFor } from "./power-bills";

// Words that would make a line the map's own claim of cause. They may
// appear only inside a quotation of the record.
const CAUSAL = /\b(because|caused|causing|due to|led to|leads to|enabled|thanks to|as a result)\b/i;
const unquoted = (s: string) => s.replace(/"[^"]*"/g, "");

describe("household bill records", () => {
  it("each carries a date, a source with a URL and an access date, and a verification status", () => {
    for (const r of BILL_RECORDS) {
      expect(r.date, r.text).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.source.url, r.text).toMatch(/^https:\/\//);
      expect(r.source.accessed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(["primary", "copy", "unverified"]).toContain(r.verified);
      expect(r.text.length).toBeGreaterThan(40);
    }
  });

  it("assigns no cause outside a quotation", () => {
    for (const r of BILL_RECORDS) expect(unquoted(r.text), r.text).not.toMatch(CAUSAL);
  });

  it("gives a service area its own lines and the region's, oldest first", () => {
    const dominion = billRecordsFor("dominion");
    expect(dominion.every((r) => r.utility !== "novec")).toBe(true);
    expect(dominion.some((r) => r.utility === "dominion")).toBe(true);
    expect(dominion.some((r) => r.utility === "region")).toBe(true);
    for (let i = 1; i < dominion.length; i++) expect(dominion[i - 1].date <= dominion[i].date).toBe(true);
    expect(billRecordsFor(null).every((r) => r.utility === "region")).toBe(true);
  });

  it("keeps copies and unverified lines off the public page", () => {
    const all = billRecordsFor("novec");
    const pub = billRecordsFor("novec", true);
    expect(pub.every((r) => r.verified === "primary")).toBe(true);
    expect(pub.length).toBeLessThan(all.length);
    expect(all.find((r) => r.verified === "unverified")?.date).toBe("2026-01-01");
  });

  it("pins the figures read from the record on 2026-11-09", () => {
    const by = (date: string, utility: string) => BILL_RECORDS.find((r) => r.date === date && r.utility === utility)!;
    expect(by("2025-11-25", "dominion").figure).toBe("+$11.24 a month (7.5%) in 2026; +$2.36 (1.5%) in 2027");
    expect(by("2025-07-01", "dominion").figure).toBe("$149.92 a month; up $8.75 in a year");
    expect(by("2024-12-09", "region").figure).toBe("+$14 to $37 a month by 2040, in 2024 dollars");
    expect(by("2024-07-30", "region").text).toContain("$269.92");
    expect(by("2026-11-01", "novec").figure).toBe("about $13.35 more a month");
  });
});
