// The weekly loaders judge a filed line with receipt-rules.ts; the main loader
// judges it with scripts/ingest/_lib.js. These tests hold the two to the same
// answer, and pin the partner rule on lines copied from FEC filings.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  donationTypeFor,
  isPartnershipParent,
  loaderCycles,
  nonGiftReason,
  partnerLinesFor,
  verdictFor,
} from "./receipt-rules";
import { nameParts, pickCandidate } from "./fec-all-candidates";

const require = createRequire(import.meta.url);
const { nonContributionReason } = require("../../../scripts/ingest/_lib.js");

// Fairshake (C00835959), report filed 2026-08-20, file 2008746.
const FAIRSHAKE_2026 = [
  { committee_id: "C00835959", contributor_name: "AH CAPITAL MANAGEMENT", entity_type: "ORG", contribution_receipt_amount: 23800000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: null, memo_text: "SEE ATTRIBUTION BELOW", receipt_type: null, receipt_type_full: null, line_number: "11AI", filing_form: "F3X", sub_id: "4090820261595851227", transaction_id: "5B8F6100ECC24490A002", back_reference_transaction_id: null, file_number: 2008746 },
  { committee_id: "C00835959", contributor_name: "ANDREESSEN, MARC", entity_type: "IND", contribution_receipt_amount: 11900000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: "X", memo_text: null, receipt_type: "10", receipt_type_full: null, line_number: "11AI", filing_form: "F3X", sub_id: "4090820261595851228", transaction_id: "1747E0BBA1176678CCD", back_reference_transaction_id: null, file_number: 2008746 },
  { committee_id: "C00835959", contributor_name: "HOROWITZ, BEN", entity_type: "IND", contribution_receipt_amount: 11900000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: "X", memo_text: null, receipt_type: "10", receipt_type_full: null, line_number: "11AI", filing_form: "F3X", sub_id: "4090820261595851229", transaction_id: "2E396AEFACB2DD81906", back_reference_transaction_id: null, file_number: 2008746 },
  { committee_id: "C00835959", contributor_name: "COINBASE", entity_type: "ORG", contribution_receipt_amount: 5000000, contribution_receipt_date: "2025-06-25T00:00:00", memo_code: null, memo_text: null, receipt_type: null, receipt_type_full: null, line_number: "11AI", filing_form: "F3X", sub_id: "4090820261595851201", transaction_id: "A1", back_reference_transaction_id: null, file_number: 2008746 },
];

// Defend American Jobs (C00836221), file 1941270: the firm's line says so in
// the description, and the partner lines point back at it.
const DAJ_2026 = [
  { committee_id: "C00836221", contributor_name: "AH CAPITAL MANAGEMENT LLC", entity_type: "ORG", contribution_receipt_amount: 100000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: null, memo_text: null, receipt_type: null, receipt_type_full: "SEE PARTNER MEMOS", line_number: "11AI", filing_form: "F3X", sub_id: "4030420261386107194", transaction_id: "SA11AI.4566", back_reference_transaction_id: null, file_number: 1941270 },
  { committee_id: "C00836221", contributor_name: "HOROWITZ, BEN", entity_type: "IND", contribution_receipt_amount: 50000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: "X", memo_text: null, receipt_type: "10", receipt_type_full: "AH CAPITAL MANAGEMEN LLC-PARTNER MEMO", line_number: "11AI", filing_form: "F3X", sub_id: "4030420261386107195", transaction_id: "SA11AI.4566.0", back_reference_transaction_id: "SA11AI.4566", file_number: 1941270 },
  { committee_id: "C00836221", contributor_name: "ANDREESSEN, MARC", entity_type: "IND", contribution_receipt_amount: 50000, contribution_receipt_date: "2025-12-10T00:00:00", memo_code: "X", memo_text: null, receipt_type: "10", receipt_type_full: "AH CAPITAL MANAGEMEN LLC-PARTNER MEMO", line_number: "11AI", filing_form: "F3X", sub_id: "4030420261386107196", transaction_id: "SA11AI.4566.1", back_reference_transaction_id: "SA11AI.4566", file_number: 1941270 },
];

// Republican National Committee: a trust's line and the person's memo line,
// which the filer coded 30J.
const RNC_TRUST = [
  { committee_id: "C00003418", contributor_name: "PETRUS SHORT TERM FUND", entity_type: "ORG", contribution_receipt_amount: 123900, contribution_receipt_date: "2023-11-15T00:00:00", memo_code: null, memo_text: "SEE ATTRIBUTION BELOW", receipt_type: "30", receipt_type_full: "CONVENTION ACCOUNT CONTRIBUTION", line_number: "17", filing_form: "F3X", sub_id: "4011920241815844568", transaction_id: "SA17.116372696", back_reference_transaction_id: null, file_number: 1 },
  { committee_id: "C00003418", contributor_name: "PEROT, HENRY ROSS JR.", entity_type: "IND", contribution_receipt_amount: 123900, contribution_receipt_date: "2023-11-15T00:00:00", memo_code: "X", memo_text: "PARTNERSHIP ATTRIBUTION", receipt_type: "30J", receipt_type_full: null, line_number: "17", filing_form: "F3X", sub_id: "4011920241815844569", transaction_id: "SA17.116372697", back_reference_transaction_id: "SA17.116372696", file_number: 1 },
];

const OTHER_LINES = [
  { memo_code: null, line_number: "15", filing_form: "F3X", receipt_type_full: "REFUND OF MEDIA BUY", contribution_receipt_amount: 218398.39 },
  { memo_code: null, line_number: "17", filing_form: "F3X", receipt_type_full: "INTEREST INCOME", contribution_receipt_amount: 1200000 },
  { memo_code: null, line_number: "17", filing_form: "F3X", receipt_type_full: "15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN", contribution_receipt_amount: 15500000 },
  { memo_code: "X", line_number: "17", filing_form: "F3X", receipt_type_full: "24,999,995 USDC CONTRIBUTION PREVIOUSLY DISCLOSED", contribution_receipt_amount: 24999995 },
  { memo_code: "X", line_number: "11AI", receipt_type: "15J", memo_text: null, contribution_receipt_amount: 3300 },
  { memo_code: "X", memo_text: "NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION", contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD", contribution_receipt_amount: 500 },
  { memo_code: null, line_number: "12", filing_form: "F3X", receipt_type_full: null, contribution_receipt_amount: 5000000, entity_type: "PAC" },
  { memo_code: null, line_number: "11C", filing_form: "F3X", receipt_type_full: null, contribution_receipt_amount: 25000, entity_type: "PAC" },
  { memo_code: null, line_number: "17", filing_form: "F3X", receipt_type_full: "CONTRIBUTION TO NON-CONTRIBUTION ACCOUNT", contribution_receipt_amount: 500000 },
];

describe("the weekly loaders judge a line as the main loader does", () => {
  it("gives the same reason as scripts/ingest/_lib.js on every sample line", () => {
    for (const line of [...FAIRSHAKE_2026, ...DAJ_2026, ...RNC_TRUST, ...OTHER_LINES]) {
      expect(nonGiftReason(line), JSON.stringify(line)).toBe(nonContributionReason(line));
    }
  });

  it("does not store refunds, interest, proceeds of assets sold or restated lines", () => {
    expect(OTHER_LINES.slice(0, 6).map((l) => nonGiftReason(l))).toEqual([
      "non_contribution_line",
      "other_receipt_not_gift",
      "liquidation",
      "restatement",
      "jfc_memo_attribution",
      "conduit_earmark_memo",
    ]);
    expect(OTHER_LINES.slice(6).map((l) => nonGiftReason(l))).toEqual([null, null, null]);
  });

  it("reads the firm's wording from the memo text or the description", () => {
    expect(isPartnershipParent(FAIRSHAKE_2026[0])).toBe(true);
    expect(isPartnershipParent(DAJ_2026[0])).toBe(true);
    // The partner's own line carries the words PARTNER MEMO and is a memo line.
    expect(isPartnershipParent(DAJ_2026[1])).toBe(false);
    expect(isPartnershipParent(FAIRSHAKE_2026[3])).toBe(false);
  });
});

describe("partner lines stand for the firm's line", () => {
  it("ties partner lines with no back reference to the firm line they follow", () => {
    const batch = partnerLinesFor(FAIRSHAKE_2026);
    expect(Array.from(batch.partnerLineIds).sort()).toEqual(["4090820261595851228", "4090820261595851229"]);
    expect(Array.from(batch.replacedParentIds)).toEqual(["4090820261595851227"]);
    expect(FAIRSHAKE_2026.map((l) => verdictFor(l, batch))).toEqual([
      { keep: false, reason: "partnership_parent" },
      { keep: true, as: "partner_line" },
      { keep: true, as: "partner_line" },
      { keep: true, as: "gift" },
    ]);
    // The money is counted once: the two partner lines equal the firm line.
    const kept = FAIRSHAKE_2026.filter((l) => verdictFor(l, batch).keep);
    expect(kept.reduce((s, l) => s + l.contribution_receipt_amount, 0)).toBe(23800000 + 5000000);
  });

  it("ties partner lines by back reference", () => {
    const batch = partnerLinesFor(DAJ_2026);
    expect(batch.partnerLineIds.size).toBe(2);
    expect(DAJ_2026.map((l) => verdictFor(l, batch).keep)).toEqual([false, true, true]);
  });

  it("keeps a partner line that points back at a trust's line even when it carries a joint fundraising code", () => {
    const batch = partnerLinesFor(RNC_TRUST);
    expect(RNC_TRUST.map((l) => verdictFor(l, batch))).toEqual([
      { keep: false, reason: "partnership_parent" },
      { keep: true, as: "partner_line" },
    ]);
    // The main loader reaches the same answer once it has seen the trust's line.
    expect(nonContributionReason(RNC_TRUST[1], new Set(["SA17.116372696"]))).toBeNull();
    expect(nonContributionReason(RNC_TRUST[1])).toBe("jfc_memo_attribution");
  });

  it("stores the firm line when its partner lines are not in the batch", () => {
    const alone = [FAIRSHAKE_2026[0], FAIRSHAKE_2026[3]];
    const batch = partnerLinesFor(alone);
    expect(batch.unmatchedParentIds.has("4090820261595851227")).toBe(true);
    expect(verdictFor(alone[0], batch)).toEqual({ keep: true, as: "firm_line_without_partner_lines" });
  });

  it("does not tie following memo lines that fall short of the firm line", () => {
    const short = [FAIRSHAKE_2026[0], FAIRSHAKE_2026[1]];
    const batch = partnerLinesFor(short);
    expect(batch.partnerLineIds.size).toBe(0);
    expect(verdictFor(short[1], batch)).toEqual({ keep: false, reason: "memo_line" });
    expect(verdictFor(short[0], batch)).toEqual({ keep: true, as: "firm_line_without_partner_lines" });
  });

  it("skips any other memo line, as before", () => {
    const batch = partnerLinesFor([]);
    expect(verdictFor({ memo_code: "X", sub_id: "9", contribution_receipt_amount: 10 }, batch)).toEqual({
      keep: false,
      reason: "memo_line",
    });
  });
});

describe("the period a weekly loader reads", () => {
  it("is the current two-year period", () => {
    expect(loaderCycles(new Date("2026-12-05T12:00:00Z"))).toEqual([2026]);
    expect(loaderCycles(new Date("2027-06-01T12:00:00Z"))).toEqual([2028]);
    expect(loaderCycles(new Date("2028-01-15T12:00:00Z"))).toEqual([2028]);
  });

  it("also reads the period just closed through 31 March of an odd year", () => {
    expect(loaderCycles(new Date("2027-01-10T12:00:00Z"))).toEqual([2028, 2026]);
    expect(loaderCycles(new Date("2027-03-31T23:00:00Z"))).toEqual([2028, 2026]);
    expect(loaderCycles(new Date("2027-04-01T00:30:00Z"))).toEqual([2028]);
  });
});

describe("row type and candidate matching", () => {
  it("types a row as the main loader does", () => {
    expect(["IND", "ORG", "PTY", "PAC", "COM", "CCM", "CAN", ""].map((entity_type) => donationTypeFor({ entity_type }))).toEqual([
      "individual", "corporate", "party", "pac", "pac", "pac", "pac", "individual",
    ]);
  });

  it("accepts an FEC candidate only when two parts of the name agree", () => {
    const results = [
      { name: "SMITH, JOHN Q", candidate_id: "H0XX00001" },
      { name: "GARCIA, JESUS G. \"CHUY\"", candidate_id: "H8IL04134" },
    ];
    expect(nameParts("Jesús García")).toEqual(["JESUS", "GARCIA"]);
    expect(pickCandidate(results, "Jesús García")?.candidate_id).toBe("H8IL04134");
    // No fall back to the first result.
    expect(pickCandidate(results, "Alexandria Ocasio-Cortez")).toBeNull();
  });
});
