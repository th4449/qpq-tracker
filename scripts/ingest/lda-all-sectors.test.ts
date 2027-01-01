// scripts/ingest/lda-all-sectors.test.ts
//
// Pins the per-bill filing tests that migration 398 added. The loader used
// to link every filing the LDA search returned for a term: "1071" pulled in
// NEA's S. 1071, "star rating" pulled in Bosch's car-safety ratings, "late
// fee" pulled in AMA and AHIP. A filing now links to a bill or rule only when
// its issue text names it in context. Fixtures paraphrase real filings.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { SECTORS, BILL_TESTS, filingIssueText, filingMatchesBill, billTestSql } = require("./lda-all-sectors.js");

type Bill = { slug: string; query: string; name: string };
type SectorConfig = { bills: Bill[] };

const allBills = (): Bill[] =>
  Object.values(SECTORS as Record<string, SectorConfig>).flatMap((s) => s.bills);

describe("BILL_TESTS coverage", () => {
  it("has a test for every bill the loader searches", () => {
    const missing = allBills().map((b) => b.slug).filter((slug) => !BILL_TESTS[slug]);
    expect(missing).toEqual([]);
  });

  it("has no test for a bill the loader no longer searches", () => {
    const slugs = new Set(allBills().map((b) => b.slug));
    expect(Object.keys(BILL_TESTS).filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it("gives Postgres word boundaries for the SQL copy", () => {
    for (const slug of Object.keys(BILL_TESTS)) {
      for (const t of billTestSql(slug)) expect(t.match).not.toMatch(/\\b/);
    }
  });
});

describe("filingMatchesBill", () => {
  const cases: [string, string, number, boolean][] = [
    // Section 1071 of Dodd-Frank, not a bill numbered 1071.
    ["CFPB-1071-LENDING-2023", "S. 1071 - RISE Act; educator pay and school funding", 2023, false],
    ["CFPB-1071-LENDING-2023", "CFPB Section 1071 rule on small business lending data", 2023, true],
    ["CFPB-1071-LENDING-2023", "P.L. 111-203, Dodd-Frank Act, provisions related to Section 1071 implementation.", 2024, true],
    // Medicare Advantage star ratings, not vehicle safety ratings.
    ["CMS-MA-STAR-RATINGS-2024", "NHTSA New Car Assessment Program (NCAP) 5 Star Rating updates", 2024, false],
    ["CMS-MA-STAR-RATINGS-2024", "Medicare Advantage and Part D Star Ratings methodology", 2024, true],
    // Credit card late fees, not other late fees.
    ["CFPB-LATE-FEE-2024", "Medicare Part B late enrollment penalty; physician payment", 2024, false],
    ["CFPB-LATE-FEE-2024", "CFPB Credit Card Late Fee Rule", 2024, true],
    ["BASEL-III-ENDGAME-2023", "TSCA implementation; chemical plant security; PFAS regulation", 2023, false],
    ["BASEL-III-ENDGAME-2023", "Basel III endgame capital proposal", 2023, true],
    // H.R. 3633 in the 119th is CLARITY; the Prevent HPV Cancers Act shares the number.
    ["hr3633-119", "H.R. 3633, Prevent HPV Cancers Act", 2025, false],
    ["hr3633-119", "Digital Asset Market Clarity Act", 2025, true],
    // H.R. 1 in 2025 is the One Big Beautiful Bill Act, not the Lower Energy Costs Act.
    ["HR-1-118", "H.R. 1, One Big Beautiful Bill Act, energy tax provisions", 2025, false],
    ["HR-1-118", "H.R. 1319, energy permitting provisions", 2023, false],
    ["HR-1-118", "H.R. 1, Lower Energy Costs Act", 2023, true],
    ["SUGAR-REFORM-ACT-118", "S. 832, EPIC Act, employee ownership", 2025, false],
    ["SUGAR-REFORM-ACT-118", "S. 832, EPIC Act, employee ownership", 2024, false],
    ["GRID-RELIABILITY-ACT-118", "Issues related to grid reliability and transmission", 2024, false],
    ["GRID-RELIABILITY-ACT-118", "Grid Reliability and Resilience Act", 2024, true],
    // The Inflation Reduction Act has a drug outcome and an energy outcome.
    ["HR-5376-117-DRUGS", "Inflation Reduction Act, Medicare drug price negotiation", 2023, true],
    ["HR-5376-117", "Inflation Reduction Act, Medicare drug price negotiation", 2023, false],
    ["HR-5376-117", "Inflation Reduction Act clean energy tax credits", 2023, true],
    ["HR-5376-117-DRUGS", "Inflation Reduction Act clean energy tax credits", 2023, false],
    // A bare "NDAA" is the FY2025 bill in 2024, the FY2026 bill in 2025.
    ["118-ndaa-fy2025", "NDAA provisions on depot maintenance", 2024, true],
    ["118-ndaa-fy2025", "FY26 NDAA provisions on depot maintenance", 2025, false],
    ["118-ndaa-fy2025", "NDAA provisions; FY2024 appropriations", 2024, false],
    // FIT21 kept its name after the 118th Congress.
    ["hr4763-118", "FIT21 market structure framework", 2025, true],
    ["118-prior-auth-reform", "H.R. 8702, prior authorization in Medicare Advantage", 2024, true],
    ["118-prior-auth-reform", "Prior authorization requirements in state Medicaid programs", 2024, false],
    ["115-s-2155-dodd-frank-rollback", "S. 2155, Protecting Our Kids from Gun Violence Act", 2023, false],
    ["115-s-2155-dodd-frank-rollback", "S. 2155 implementation; Basel III capital standards", 2023, true],
    ["IRA-CLEAN-ENERGY-CREDITS-2022", "Tax Credits for clean energy production", 2024, true],
    ["IRA-CLEAN-ENERGY-CREDITS-2022", "Earned income tax credit; child tax credit", 2024, false],
  ];

  it.each(cases)("%s: %s (%i) -> %s", (slug, text, year, expected) => {
    expect(filingMatchesBill(slug, text, year)).toBe(expected);
  });

  it("rejects an unknown slug or empty text", () => {
    expect(filingMatchesBill("NO-SUCH-BILL", "Basel III", 2024)).toBe(false);
    expect(filingMatchesBill("BASEL-III-ENDGAME-2023", "", 2024)).toBe(false);
  });
});

describe("filingIssueText", () => {
  it("joins the activity descriptions the loader stores", () => {
    const filing = { lobbying_activities: [{ description: "Basel III" }, { description: null }, { description: "Section 1071" }] };
    expect(filingIssueText(filing)).toBe("Basel III; Section 1071");
  });
});
