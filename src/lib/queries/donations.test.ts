// src/lib/queries/donations.test.ts
// Regression tests for the entity-profile giving / receipts split (audit
// 2026-10-22, entity items 10, 11, 12, 22). The live split must match
// migration 296's SQL: direct, IE support, IE oppose and IE unknown are
// separate buckets, flagged rows are dropped per side, and a
// superseded_filing of '' is NOT a supersession.

import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import {
  classifyDonation,
  combineReceivedRows,
  isExcludedDonationRow,
  isSupersededFiling,
  isUnverifiedDonorName,
  parseMemberCommitteeMoney,
  splitFromRows,
  splitFromStats,
} from "./donations";

describe("classifyDonation", () => {
  it("separates IE support, oppose and unknown from direct giving", () => {
    expect(classifyDonation("direct_contribution", null)).toBe("direct");
    expect(classifyDonation(null, null)).toBe("direct");
    expect(classifyDonation("independent_expenditure", { support_oppose: "S" })).toBe("ie_support");
    expect(classifyDonation("independent_expenditure", { support_oppose: "O" })).toBe("ie_oppose");
    expect(classifyDonation("independent_expenditure", {})).toBe("ie_unknown");
    expect(classifyDonation("electioneering_communication", null)).toBe("ec");
  });
});

describe("exclusions", () => {
  it("treats an empty superseded_filing as not superseded", () => {
    expect(isSupersededFiling({ superseded_filing: "" })).toBe(false);
    expect(isSupersededFiling({ superseded_filing: "2024-10-15" })).toBe(true);
    expect(isSupersededFiling({})).toBe(false);
  });
  it("applies the name-match flags to their own side only", () => {
    expect(isExcludedDonationRow({ unverified_name_match: "true" }, "given")).toBe(true);
    expect(isExcludedDonationRow({ unverified_name_match: "true" }, "received")).toBe(false);
    expect(isExcludedDonationRow({ unverified_recipient_match: true }, "received")).toBe(true);
    expect(isExcludedDonationRow({ is_conduit_memo: "true" }, "given")).toBe(true);
    expect(isExcludedDonationRow({ quarantined: "true" }, "received")).toBe(true);
  });
});

describe("splitFromRows", () => {
  it("never adds IE oppose to giving or receipts", () => {
    const s = splitFromRows(
      [
        { amount: "100", type: "direct_contribution", metadata: null },
        { amount: 40, type: "independent_expenditure", metadata: { support_oppose: "S" } },
        { amount: 30, type: "independent_expenditure", metadata: { support_oppose: "O" } },
        { amount: 20, type: "independent_expenditure", metadata: null },
        { amount: 999, type: "direct_contribution", metadata: { superseded_filing: "2024-01-01" } },
        { amount: 7, type: "direct_contribution", metadata: { superseded_filing: "" } },
      ],
      [
        { amount: 61, type: "direct_contribution", metadata: null },
        { amount: 500, type: "independent_expenditure", metadata: { support_oppose: "S" } },
        { amount: 300, type: "independent_expenditure", metadata: { support_oppose: "O" } },
      ],
      null,
    );
    expect(s.given_direct).toBe(107);
    expect(s.given_direct_count).toBe(2);
    expect(s.given_ie_support).toBe(40);
    expect(s.given_ie_oppose).toBe(30);
    expect(s.given_ie_unknown).toBe(20);
    expect(s.received_direct).toBe(61);
    expect(s.received_ie_support).toBe(500);
    expect(s.received_ie_oppose).toBe(300);
    expect(s.inflows_ingested).toBe(true);
  });
  it("reports inflows not ingested when only IEs name the entity", () => {
    const s = splitFromRows([{ amount: 5, type: "direct_contribution", metadata: null }], [
      { amount: 9, type: "independent_expenditure", metadata: { support_oppose: "S" } },
    ], null);
    expect(s.received_direct).toBe(0);
    expect(s.inflows_ingested).toBe(false);
  });
});

describe("splitFromStats", () => {
  it("returns null for a pre-296 cache row", () => {
    expect(splitFromStats({ total_given: 152275901.34 })).toBeNull();
  });
  it("reads a 296 cache row", () => {
    const s = splitFromStats({
      stats_version: 296, given_direct: 86250000, given_ie_support: 25982034.52,
      given_ie_oppose: 14679781.51, given_ie_unknown: 25364085.31, inflows_ingested: true,
    });
    expect(s?.given_direct).toBe(86250000);
    expect(s?.given_ie_oppose).toBe(14679781.51);
    expect(s?.inflows_ingested).toBe(true);
    expect(s?.source).toBe("cache");
  });
});

// A member's page adds the campaign committee's money to the member's own
// (migration 359). The combined figure is the member's record plus each
// committee's own page figure; a gift appears once in the combined list.
describe("member campaign committee money", () => {
  const payload = {
    committees: [
      { id: "c1", name: "SMITH FOR CONGRESS", fec_committee_id: "C00000001", received_direct: "1250000.50", received_direct_count: 410 },
      { id: "c2", name: "SMITH FOR SENATE", fec_committee_id: null, received_direct: 300000, received_direct_count: 12 },
    ],
    // Deliberately wrong: the parts are what the page adds up.
    received_direct: 1,
    received_direct_count: 1,
    rows: [
      { id: "r1", amount: "5000.00", date: "2024-03-01", cycle: 2024, type: null, donor_id: "d1", recipient_id: "c1" },
      { id: "r2", amount: 3300, date: null, cycle: null, type: "direct_contribution", donor_id: "d2", recipient_id: "c2", name_unverified: true },
      { id: "bad", amount: 10 },
    ],
  };

  it("reads the committees and sums the total from its parts", () => {
    const m = parseMemberCommitteeMoney(payload);
    expect(m).not.toBeNull();
    expect(m!.committees.map((c) => c.name)).toEqual(["SMITH FOR CONGRESS", "SMITH FOR SENATE"]);
    expect(m!.received_direct).toBeCloseTo(1550000.5, 2);
    expect(m!.received_direct_count).toBe(422);
    expect(m!.committees[1].fec_committee_id).toBeNull();
  });

  it("keeps only well-formed gift rows", () => {
    const m = parseMemberCommitteeMoney(payload)!;
    expect(m.rows.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(m.rows[0].amount).toBe(5000);
    expect(m.rows[1].cycle).toBeNull();
  });

  it("carries the unverified name match flag to the list", () => {
    const m = parseMemberCommitteeMoney(payload)!;
    expect(isUnverifiedDonorName(m.rows[0].metadata)).toBe(false);
    expect(isUnverifiedDonorName(m.rows[1].metadata)).toBe(true);
    expect(isUnverifiedDonorName({ unverified_name_match: true })).toBe(true);
    expect(isUnverifiedDonorName(null)).toBe(false);
  });

  it("returns null when there is no campaign committee on record", () => {
    expect(parseMemberCommitteeMoney(null)).toBeNull();
    expect(parseMemberCommitteeMoney({ committees: [], received_direct: 0, rows: [] })).toBeNull();
    expect(parseMemberCommitteeMoney("nope")).toBeNull();
  });

  it("combines the two lists largest first with no row twice", () => {
    const own = [{ id: "a", amount: 900 }, { id: "b", amount: "2500" }];
    const cmte = [{ id: "c", amount: 5000 }, { id: "b", amount: 2500 }, { id: "d", amount: 100 }];
    expect(combineReceivedRows(own, cmte).map((r) => r.id)).toEqual(["c", "b", "a", "d"]);
    expect(combineReceivedRows(own, cmte, 2).map((r) => r.id)).toEqual(["c", "b"]);
    expect(combineReceivedRows(own, [])).toHaveLength(2);
  });
});
