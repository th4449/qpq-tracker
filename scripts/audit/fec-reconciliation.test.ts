// scripts/audit/fec-reconciliation.test.ts
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { sidePct, compare, inflowCause, outflowCause, money } = require("./fec-reconciliation.js");

const tracked = (over: Record<string, number> = {}) => ({
  receipts: 0, receipt_rows: 0, receipts_by_date: 0, receipts_conduit: 0, receipts_memo: 0, receipts_not_countable: 0,
  giving: 0, giving_rows: 0, giving_by_date: 0, giving_not_countable: 0, independent_expenditures: 0,
  ...over,
});

describe("sidePct", () => {
  it("is not compared when both sides are empty", () => {
    expect(sidePct(0, 0)).toBeNull();
  });
  it("reads 100 when the FEC figure is zero and money is tracked", () => {
    expect(sidePct(5000, 0)).toBe(100);
  });
  it("is the gap as a share of the FEC figure", () => {
    expect(sidePct(90, 100)).toBe(10);
    expect(sidePct(150, 100)).toBe(50);
  });
});

describe("compare", () => {
  it("verifies a transfer-only committee whatever its operating costs", () => {
    // Trump 47 Committee, cycle 2024.
    const r = compare(tracked({ receipts: 348809972.8, giving: 230704072.44 }), {
      receipts: 368225256.08,
      individual_unitemized_contributions: 532184.31,
      disbursements: 352934700.4,
      fed_candidate_committee_contributions: 0,
      transfers_to_affiliated_committee: 243503360.87,
    });
    expect(r.inflow).toBe(5.1);
    expect(r.outflow).toBe(5.3);
    expect(r.verified).toBe(true);
    expect(r.basis).toContain("$348.8M");
    expect(r.basis).toContain("$243.5M");
  });

  it("takes unitemized gifts out of the FEC receipts figure", () => {
    const r = compare(tracked({ receipts: 1000000, giving: 500000 }), {
      receipts: 3000000,
      individual_unitemized_contributions: 2000000,
      fed_candidate_committee_contributions: 500000,
      transfers_to_affiliated_committee: 0,
    });
    expect(r.inflow).toBe(0);
    expect(r.verified).toBe(true);
  });

  it("fails a committee whose receipts are not loaded", () => {
    const t = tracked({ giving: 1901500 });
    const r = compare(t, {
      receipts: 2470057.25,
      individual_unitemized_contributions: 507051.07,
      fed_candidate_committee_contributions: 1828000,
      transfers_to_affiliated_committee: 0,
    });
    expect(r.outflow).toBe(4);
    expect(r.inflow).toBe(100);
    expect(r.verified).toBe(false);
    expect(inflowCause(t, r.fec, r.inflow)).toBe("receipts not loaded");
    expect(outflowCause(t, r.fec, r.outflow)).toBeNull();
  });

  it("does not compare the giving side of a candidate committee", () => {
    const r = compare(tracked({ receipts: 950000, giving: 40000 }), {
      receipts: 1500000,
      individual_unitemized_contributions: 500000,
      transfers_to_other_authorized_committee: 0,
    });
    expect(r.outflow).toBeNull();
    expect(r.inflow).toBe(5);
    expect(r.verified).toBe(true);
    expect(r.basis).toContain("giving not compared");
  });

  it("gives no reading when there is nothing on either side", () => {
    const r = compare(tracked(), null);
    expect(r.verified).toBeNull();
    expect(r.status).toBe("no_fec_totals");
    const r2 = compare(tracked(), { receipts: 0, individual_unitemized_contributions: 0, fed_candidate_committee_contributions: 0, transfers_to_affiliated_committee: 0 });
    expect(r2.verified).toBeNull();
    expect(r2.status).toBe("nothing_to_compare");
  });

  it("stores no reading when the FEC has no totals for the cycle, even with tracked rows", () => {
    // Until 2026-11-23 both sides were compared with $0 and the committee was
    // stored as "differed by 100%" (review L13).
    const r = compare(tracked({ giving: 25000 }), null);
    expect(r.outflow).toBeNull();
    expect(r.inflow).toBeNull();
    expect(r.verified).toBeNull();
    expect(r.status).toBe("no_fec_totals");
    expect(r.basis).toContain("no totals");
  });

  it("holds the verified badge while conduit lump lines are counted as receipts", () => {
    // DCCC, cycle 2024: within 10% only because $89.8M of ActBlue lump lines
    // that carry unitemized gifts were counted (review L13).
    const t = tracked({ receipts: 288200000, receipts_conduit: 89800000, giving: 1000000 });
    const r = compare(t, {
      receipts: 290000000,
      individual_unitemized_contributions: 19100000,
      fed_candidate_committee_contributions: 1000000,
      transfers_to_affiliated_committee: 0,
    });
    expect(r.inflow).toBeLessThan(10);
    expect(r.verified).toBeNull();
    expect(r.status).toBe("conduit_lines_counted");
    expect(r.basis).toContain("$89.8M");
  });

  it("floors a negative unitemized figure at zero", () => {
    // Greater Than, cycle 2024: receipts $162,581 and unitemized -$1,967 were
    // compared with $164,548 (review L13).
    const r = compare(tracked({ receipts: 162581 }), {
      receipts: 162581,
      individual_unitemized_contributions: -1967,
      fed_candidate_committee_contributions: 0,
      transfers_to_affiliated_committee: 0,
    });
    expect(r.fec.itemizable).toBe(162581);
    expect(r.inflow).toBe(0);
  });
});

describe("causes", () => {
  it("names a cycle mismatch when the dated sum matches the FEC", () => {
    const t = tracked({ receipts: 100000, receipts_by_date: 980000 });
    expect(inflowCause(t, { itemizable: 1000000 }, 90)).toContain("cycle mismatch");
  });
  it("names conduit lines when taking them out closes the gap", () => {
    const t = tracked({ receipts: 1500000, receipts_by_date: 1500000, receipts_conduit: 480000 });
    expect(inflowCause(t, { itemizable: 1000000 }, 50)).toContain("conduit lines ($480K)");
  });
});

describe("money", () => {
  it("is compact", () => {
    expect(money(1680000000)).toBe("$1.68B");
    expect(money(348809972)).toBe("$348.8M");
    expect(money(45400)).toBe("$45K");
    expect(money(800)).toBe("$800");
  });
});
