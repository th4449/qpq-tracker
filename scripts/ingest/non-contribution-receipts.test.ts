// Guards the filter that keeps FEC Schedule A rows which are NOT gifts out of
// `donations`. Regression test for the bug fixed by migration 115: crypto
// contributions are filed twice — once as the gift, once as the committee
// liquidating the coin with the EXCHANGE in the contributor field — and the
// ingester used to book that second row as a donation. That is how
// "Coinbase Commerce (Exchange)" came to look like a $40.5M political donor.
//
// The strings below are copied verbatim from OpenFEC `receipt_type_full`
// values on real filings (Fairshake C00835959 and Trump 47 C00867937).

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { nonContributionReason, receiptAuditMetadata } = require("./_lib.js");

describe("nonContributionReason", () => {
  it("rejects memo rows that say they restate money itemised elsewhere", () => {
    expect(nonContributionReason({
      memo_code: "X",
      line_number: "17",
      receipt_type_full: "24,999,995 USDC CONTRIBUTION PREVIOUSLY DISCLOSED",
    })).toBe("restatement");

    // Run-together spelling as FEC actually files it.
    expect(nonContributionReason({
      memo_code: "X",
      receipt_type_full: "15,500,000 USDC. CONTRIBUTION DISCLOSEDON ON LINE 11(A)",
    })).toBe("restatement");
  });

  // The other half of memo_code='X', and the more dangerous one. A memo with
  // no receipt text is an ATTRIBUTION: the only line naming the human behind
  // a partnership's contribution. Marc Andreessen's Fairshake giving is filed
  // this way and is $35.25M of his $40.88M here; rejecting on memo_code alone
  // would leave him at $5.6M against OpenSecrets' $42.4M for the cycle.
  it("keeps attribution memos, which name the person behind partnership money", () => {
    const andreessen = [
      { memo_code: "X", line_number: "11AI", receipt_type_full: null, memo_text: null },
      { memo_code: "X", line_number: "11AI" },
    ];
    for (const receipt of andreessen) {
      expect(nonContributionReason(receipt)).toBeNull();
    }
  });

  it("rejects asset-liquidation rows that name the exchange as contributor", () => {
    const liquidations = [
      "15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN",
      "25,000,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN",
      "20.918505 ETHER SOLD VIA COINBASE EXCHANGE, PURCHASER UNKNOWN",
      "PROCEEDS FROM SALE OF 5,000 USDC VIA COINBASE - PURCHASER UNKNOWN",
    ];
    for (const receipt_type_full of liquidations) {
      expect(nonContributionReason({ line_number: "17", receipt_type_full }))
        .toBe("liquidation");
    }
  });

  it("also reads the memo_text field, not just receipt_type_full", () => {
    expect(nonContributionReason({
      memo_text: "BTC SOLD VIA KRAKEN, PURCHASER UNKNOWN",
    })).toBe("liquidation");
  });

  // The important half: line 17 is NOT by itself a disqualifier. Coinbase's
  // real $500K to House Majority PAC is a line-17 receipt, and the in-kind
  // USDC gift itself mentions USDC without being a sale.
  it("keeps genuine contributions, including line-17 and in-kind crypto", () => {
    expect(nonContributionReason({
      line_number: "17",
      receipt_type_desc: "NON-FEDERAL RECEIPT FROM PERSONS",
      receipt_type_full: null,
    })).toBeNull();

    expect(nonContributionReason({
      line_number: "11AI",
      receipt_type_full: "IN-KIND - 15,500,000 US DOLLAR COIN (USDC)",
    })).toBeNull();

    expect(nonContributionReason({ line_number: "11AI" })).toBeNull();
    expect(nonContributionReason({})).toBeNull();
  });

  it("treats a lowercase or absent memo_code correctly", () => {
    expect(nonContributionReason({
      memo_code: "x",
      receipt_type_full: "CONTRIBUTION PREVIOUSLY DISCLOSED",
    })).toBe("restatement");
    expect(nonContributionReason({ memo_code: "" })).toBeNull();
    expect(nonContributionReason({ memo_code: null })).toBeNull();
    // restatement text without the memo flag is not enough on its own
    expect(nonContributionReason({
      receipt_type_full: "CONTRIBUTION PREVIOUSLY DISCLOSED",
    })).toBeNull();
  });
});

describe("receiptAuditMetadata", () => {
  it("persists the fields needed to re-audit this class in SQL", () => {
    expect(receiptAuditMetadata({
      line_number: "17",
      memo_code: "X",
      receipt_type_full: "1 BTC SOLD VIA COINBASE",
    })).toEqual({
      fec_line_number: "17",
      fec_filing_form: null,
      fec_memo_code: "X",
      fec_memo_text: null,
      fec_receipt_type: "1 BTC SOLD VIA COINBASE",
      fec_receipt_type_code: null,
      fec_back_reference_transaction_id: null,
    });
  });

  it("falls back to receipt_type_desc and nulls missing fields", () => {
    expect(receiptAuditMetadata({ receipt_type_desc: "CONTRIBUTION" })).toEqual({
      fec_line_number: null,
      fec_filing_form: null,
      fec_memo_code: null,
      fec_memo_text: null,
      fec_receipt_type: "CONTRIBUTION",
      fec_receipt_type_code: null,
      fec_back_reference_transaction_id: null,
    });
  });
});

// ---------------------------------------------------------------------------
// Conduit earmark memos
//
// Verified against FEC by image number on three conduits across two cycles
// (Democracy Engine 2024, ActBlue PAC 2024 and 2018). Ingesting these as
// donations put 119,009 rows and $189.3M onto conduit entities. See
// migration 134.
// ---------------------------------------------------------------------------
describe("conduit earmark memos", () => {
  it("rejects the earmark annotation by its memo text", () => {
    expect(nonContributionReason({
      memo_code: "X",
      contributor_name: "ACTBLUE PAC",
      memo_text: "NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION.",
    })).toBe("conduit_earmark_memo");

    // 2018 filings omit the trailing period.
    expect(nonContributionReason({
      memo_code: "X",
      memo_text: "NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION",
    })).toBe("conduit_earmark_memo");
  });

  it("rejects it by the occupation marker when the memo text is absent", () => {
    expect(nonContributionReason({
      contributor_name: "DEMOCRACY ENGINE, INC., PAC",
      contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD",
    })).toBe("conduit_earmark_memo");
  });

  it("does NOT reject a partner attribution memo", () => {
    // memo_code 'X' with no restatement or earmark wording is an attribution
    // naming the human behind a partnership's money — $35.25M each for
    // Andreessen and Horowitz against a16z's Fairshake giving. Rejecting these
    // would delete evidence, not a double count.
    expect(nonContributionReason({
      memo_code: "X",
      contributor_name: "ANDREESSEN, MARC",
      memo_text: null,
    })).toBeNull();
  });

  it("does NOT reject a real contributor who merely works for a conduit", () => {
    // The occupation rule is anchored to the start of the field, so an
    // ordinary occupation mentioning a conduit is unaffected.
    expect(nonContributionReason({
      contributor_name: "SMITH, JANE",
      contributor_occupation: "ENGINEER AT ACTBLUE",
    })).toBeNull();
  });

  // 2026-10-15: amended-report restatements and memo redesignation pairs.
  it("drops a memo line restating a contribution 'as previously reported'", () => {
    expect(nonContributionReason({ memo_code: "X", memo_text: "ORIGINAL CONTRIBUTION AS PREVIOUSLY REPORTED" })).toBe("restatement");
  });
  it("drops memo redesignation and reattribution lines", () => {
    expect(nonContributionReason({ memo_code: "X", memo_text: "REDESIGNATION TO" })).toBe("restatement");
    expect(nonContributionReason({ memo_code: "X", memo_text: "REATTRIBUTION FROM SPOUSE" })).toBe("restatement");
  });
  it("keeps the same wording on a line that is not memo-coded", () => {
    expect(nonContributionReason({ memo_code: null, memo_text: "EARMARK VIA WINRED ON 2025-06-09" })).toBe(null);
    expect(nonContributionReason({ memo_code: null, memo_text: "REDESIGNATION TO" })).toBe(null);
  });
});

describe("non-contribution lines (migration 255)", () => {
  it("rejects loans, loan repayments, offsets and refunds by form and line", () => {
    // NRCC, Oct 16, 2024: a $15M draw on a line of credit, filed on F3X line 13.
    expect(nonContributionReason({ filing_form: "F3X", line_number: "13", receipt_type_full: "DRAW ON LINE OF CREDIT" }))
      .toBe("non_contribution_line");
    for (const [filing_form, line_number] of [["F3X", "14"], ["F3X", "15"], ["F3X", "16"], ["F3", "13A"], ["F3", "14"], ["F3P", "19B"], ["F3P", "20A"]]) {
      expect(nonContributionReason({ filing_form, line_number })).toBe("non_contribution_line");
    }
    // Amended forms carry an N/A suffix on filing_form.
    expect(nonContributionReason({ filing_form: "F3XN", line_number: "15" })).toBe("non_contribution_line");
  });

  it("reads other-receipt lines by text: interest out, gifts to the non-contribution account kept", () => {
    expect(nonContributionReason({ filing_form: "F3X", line_number: "17", receipt_type_full: "INTEREST" }))
      .toBe("other_receipt_not_gift");
    expect(nonContributionReason({ filing_form: "F3", line_number: "15", receipt_type_desc: "DIVIDEND EARNED" }))
      .toBe("other_receipt_not_gift");
    expect(nonContributionReason({ filing_form: "F3X", line_number: "17", receipt_type_desc: "NON-FEDERAL RECEIPT FROM PERSONS" }))
      .toBeNull();
    // RNC, 2024: Trump 47 Committee's transfers to the party's special accounts
    // are filed on line 17 and say PROCEEDS; they are money between committees.
    expect(nonContributionReason({ filing_form: "F3X", line_number: "17",
      receipt_type_full: "TRANSFER IN  - RECOUNT ACCOUNT LEGAL PROCEEDINGS ACCOUNT; TRANSFER OF JOINT FUNDRAISING PROCEEDS" }))
      .toBeNull();
  });

  // Migration 362: texts found counted as gifts on other-receipt lines.
  it("reads list sales and rentals, investment gains and insurance claims as not gifts", () => {
    for (const memo_text of ["LIST SALE INCOME", "LIST SALE", "LIST RENTAL", "GAIN ON INVESTMENT", "INVESTMENT ACCOUNT GAIN",
      "UNREALIZED INVESTMENT GAIN", "INSURANCE CLAIM"]) {
      expect(nonContributionReason({ filing_form: "F3", line_number: "15", memo_text })).toBe("other_receipt_not_gift");
    }
    expect(nonContributionReason({ filing_form: "F3", line_number: "15", receipt_type_full: "CHANGE IN MARKET VALUE" }))
      .toBe("other_receipt_not_gift");
    expect(nonContributionReason({ filing_form: "F3X", line_number: "17", receipt_type_full: "LIST RENTAL" }))
      .toBe("other_receipt_not_gift");
    // The text does not settle these, so they stay.
    for (const memo_text of ["", "PAYROLL TRANSFER", "VOTER FILE AT FAIR MARKET VALUE", "CONTRIBUTION NON-CONTRIBUTION ACCOUNT"]) {
      expect(nonContributionReason({ filing_form: "F3X", line_number: "17", memo_text })).toBeNull();
    }
    expect(nonContributionReason({ filing_form: "F3X", line_number: "17", receipt_type_full: "GRANT" })).toBeNull();
    // The same words on a contribution line change nothing.
    expect(nonContributionReason({ filing_form: "F3", line_number: "11AI", memo_text: "LIST RENTAL" })).toBeNull();
  });

  it("leaves contribution lines alone, including presidential 17A", () => {
    expect(nonContributionReason({ filing_form: "F3X", line_number: "11AI" })).toBeNull();
    expect(nonContributionReason({ filing_form: "F3P", line_number: "17A" })).toBeNull();
    expect(nonContributionReason({ filing_form: "F3X", line_number: "12" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Joint fundraising memo attributions (migration 256)
//
// A JFC participant files the transfer (18G) and then one memo per donor
// attributing a share of it (memo_code X, 15J/18J/11J, 30J-32J, 30F-32F,
// back-referencing the transfer). Real lines from the FEC, checked 2026-10-19.
// ---------------------------------------------------------------------------
describe("JFC memo attributions", () => {
  it("drops an individual's share of a JFC transfer (15J)", () => {
    // DSCC, 2020, sub_id 4010620201683093555: Dirk Ziff, $25,000, back to a
    // House Senate Victory Fund transfer.
    expect(nonContributionReason({
      memo_code: "X", receipt_type: "15J", line_number: "12",
      receipt_type_full: "MEMO (FILER'S % OF CONTRIBUTION GIVEN TO JOIN",
      memo_text: "* HOUSE SENATE VICTORY FUND", back_reference_transaction_id: "13405250",
    })).toBe("jfc_memo_attribution");
  });

  it("drops a committee's share (18J) and party-account shares (31J, 32F)", () => {
    expect(nonContributionReason({ memo_code: "X", receipt_type: "18J", line_number: "12" })).toBe("jfc_memo_attribution");
    expect(nonContributionReason({ memo_code: "X", receipt_type: "31J", line_number: "17",
      receipt_type_full: "MEMO RECEIPT FROM INDIVIDUAL - JF HEADQUARTERS ACCOUNT" })).toBe("jfc_memo_attribution");
    expect(nonContributionReason({ memo_code: "X", receipt_type: "32F", line_number: "17" })).toBe("jfc_memo_attribution");
  });

  it("recognises the FEC label when the code is missing", () => {
    expect(nonContributionReason({ memo_code: "X", receipt_type: null,
      receipt_type_full: "MEMO (FILER'S % OF CONTRIBUTION GIVEN TO JOIN" })).toBe("jfc_memo_attribution");
  });

  it("keeps the JFC transfer itself", () => {
    expect(nonContributionReason({ memo_code: null, receipt_type: "18G", line_number: "12",
      receipt_type_full: "TRANSFER IN AFFILIATED", contributor_name: "JEFFRIES VICTORY FUND" })).toBeNull();
    expect(nonContributionReason({ memo_code: null, receipt_type: "31G", line_number: "17",
      receipt_type_full: "TRANSFER IN - HEADQUARTERS ACCOUNT" })).toBeNull();
  });

  it("keeps a coded line that is not memo-flagged", () => {
    expect(nonContributionReason({ memo_code: null, receipt_type: "15J", line_number: "12" })).toBeNull();
  });

  it("keeps partnership attribution memos", () => {
    expect(nonContributionReason({ memo_code: "X", receipt_type: "15", line_number: "11AI",
      receipt_type_full: "PARTNERSHIP ATTRIBUTION" })).toBeNull();
  });

  it("persists the code and back reference for the SQL re-audit", () => {
    const m = receiptAuditMetadata({ memo_code: "X", receipt_type: "15J", back_reference_transaction_id: "41245858" });
    expect(m.fec_receipt_type_code).toBe("15J");
    expect(m.fec_back_reference_transaction_id).toBe("41245858");
  });
});
