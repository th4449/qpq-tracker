// src/lib/queries/donations.test.ts
// Regression tests for the entity-profile giving / receipts split (audit
// 2026-10-22, entity items 10, 11, 12, 22). The live split must match
// migration 296's SQL: direct, IE support, IE oppose and IE unknown are
// separate buckets, flagged rows are dropped per side, and a
// superseded_filing of '' is NOT a supersession.

import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import {
  applyDirectContributionFilter,
  applyDonationEligibility,
  classifyDonation,
  isExcludedDonationRow,
  isSupersededFiling,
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
    expect(isSupersededFiling({ superseded_filing: " " })).toBe(true);
  });
  it("excludes regulatory fines, subsidies and postal investments on either side", () => {
    for (const type of ["enforcement_fine", "federal_subsidy", "post_office_investment"]) {
      expect(isExcludedDonationRow({ type }, "given")).toBe(true);
      expect(isExcludedDonationRow({ type }, "received")).toBe(true);
    }
  });
  it("applies the name-match flags to their own side only", () => {
    expect(isExcludedDonationRow({ unverified_name_match: "true" }, "given")).toBe(true);
    expect(isExcludedDonationRow({ unverified_name_match: "true" }, "received")).toBe(false);
    expect(isExcludedDonationRow({ unverified_recipient_match: true }, "received")).toBe(true);
    expect(isExcludedDonationRow({ is_conduit_memo: "true" }, "given")).toBe(true);
    expect(isExcludedDonationRow({ quarantined: "true" }, "received")).toBe(true);
  });
});

describe("named money links", () => {
  it("requires both matches for a named pair and keeps the verified side in entity totals", () => {
    const donorUnverified = { unverified_name_match: true };
    const recipientUnverified = { unverified_recipient_match: "true" };

    expect(isExcludedDonationRow(donorUnverified, "both")).toBe(true);
    expect(isExcludedDonationRow(recipientUnverified, "both")).toBe(true);
    expect(isExcludedDonationRow(donorUnverified, "received")).toBe(false);
    expect(isExcludedDonationRow(recipientUnverified, "given")).toBe(false);
  });

  it("requests null-safe filters before loading and limiting rows", () => {
    const query = { or: vi.fn().mockReturnThis() };
    applyDirectContributionFilter(applyDonationEligibility(query, "both"));
    expect(query.or).toHaveBeenCalledWith('metadata->>superseded_filing.is.null,metadata->>superseded_filing.eq.""');
    expect(query.or).toHaveBeenCalledWith("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true");
    expect(query.or).toHaveBeenCalledWith("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true");
    expect(query.or).toHaveBeenCalledWith("type.is.null,type.not.in.(independent_expenditure,electioneering_communication)");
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
