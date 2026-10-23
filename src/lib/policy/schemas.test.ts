// src/lib/policy/schemas.test.ts
// Tests for the zod validation of the spending RPC payload.

import { describe, it, expect } from "vitest";
import { parseSpending, spendingBreakdown } from "./schemas";

describe("parseSpending", () => {
  it("passes through a well-formed payload", () => {
    const s = parseSpending({
      sector_slugs: ["finance_banking"],
      issue_codes: ["BAN", "FIN"],
      total_giving: 27827852.1,
      support_giving: 0,
      oppose_spending: 0,
      donation_count: 2506,
      lobbying_total: 260785172,
      lobbying_count: 435,
    });
    expect(s.total_giving).toBeCloseTo(27827852.1);
    expect(s.sector_slugs).toEqual(["finance_banking"]);
    expect(s.lobbying_count).toBe(435);
  });

  it("coerces numeric strings from Postgres", () => {
    const s = parseSpending({ total_giving: "1000.50", donation_count: "5" });
    expect(s.total_giving).toBeCloseTo(1000.5);
    expect(s.donation_count).toBe(5);
  });

  it("falls back to safe zeros for null / garbage", () => {
    expect(parseSpending(null).total_giving).toBe(0);
    expect(parseSpending(undefined).lobbying_total).toBe(0);
    const s = parseSpending({ total_giving: "not-a-number" });
    expect(s.total_giving).toBe(0);
    expect(s.sector_slugs).toEqual([]);
  });
});

describe("spendingBreakdown (migration 295 keys)", () => {
  it("returns null for a cache computed before migration 295", () => {
    const s = parseSpending({ total_giving: 34366763.82, donation_count: 3177 });
    expect(spendingBreakdown(s)).toBeNull();
  });

  it("reads the candidate / PAC-transfer split when present", () => {
    const s = parseSpending({
      recipient_scope: "person",
      total_giving: "891278.38",
      donation_count: 109,
      support_giving: 388353.75,
      support_count: 2,
      oppose_spending: 0,
      oppose_count: 0,
      pac_transfer_giving: "33083631.69",
      pac_transfer_count: 3064,
    });
    const b = spendingBreakdown(s);
    expect(b).not.toBeNull();
    expect(b!.pacTransferGiving).toBeCloseTo(33083631.69);
    expect(b!.pacTransferCount).toBe(3064);
    expect(b!.supportCount).toBe(2);
  });
});
