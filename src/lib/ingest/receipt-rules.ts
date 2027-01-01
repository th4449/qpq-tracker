// src/lib/ingest/receipt-rules.ts
// The main loader's rules for which FEC Schedule A lines are gifts, written in
// TypeScript so the weekly loaders (Vercel cron) judge a line the same way the
// main loader (scripts/ingest/_lib.js, nonContributionReason) does.
//
// Before this file the weekly loaders stored every non-memo line as a gift and
// skipped every memo line. That put refunds, interest and the proceeds of
// assets sold on the books as gifts, stored a firm's own line where the main
// loader stores the partners' lines, and read the 2024 cycle only.
//
// Keep the patterns here in step with scripts/ingest/_lib.js. The test file
// beside this one runs both over the same lines and fails if they disagree.

/* eslint-disable @typescript-eslint/no-explicit-any */

const LIQUIDATION_RE =
  /\bSOLD VIA\b|\bPROCEEDS FROM (?:THE )?SALE\b|\bPURCHASER UNKNOWN\b/i;

const RESTATEMENT_RE =
  /\bPREVIOUSLY (?:DISCLOSED|REPORTED)\b|\bDISCLOSED\w*\s+ON\s+LINE\b|\bALREADY (?:REPORTED|DISCLOSED)\b|\bREDESIGNAT(?:ION|ED)\b|\bREATTRIBUT(?:ION|ED)\b/i;

const EARMARK_MEMO_RE = /\bEARMARKED\s+THROUGH\s+THIS\s+ORGANIZATION\b/i;
const CONDUIT_TOTAL_RE = /^\s*CONDUIT\s+TOTAL\b/i;

// A firm's own line beside its partners' memo lines. Filers word it several
// ways, and put it in the memo text or in the description field: Fairshake
// and Protect Progress write "SEE ATTRIBUTION BELOW" in the memo text, Defend
// American Jobs writes "SEE PARTNER MEMOS" in the description.
const ATTRIBUTED_PARENT_RE =
  /\bSEE\s+(PARTNERSHIP\s+)?ATTRIBUTIONS?\s+BELOW\b|\bATTRIBUTED\s+TO\s+PARTNERS\b|\bSEE\s+PARTNER(?:SHIP)?\s+MEMOS?\b/i;

const JFC_MEMO_RECEIPT_TYPE_RE = /^\d{2}[JF]$/i;
const JFC_MEMO_LABEL_RE = /\bFILER'?S\s*%\s*OF\s+CONTRIBUTION\s+GIVEN\s+TO\s+JOIN/i;

const NON_CONTRIBUTION_LINES = new Set([
  "F3X-13", "F3X-14", "F3X-15", "F3X-16",
  "F3-13A", "F3-13B", "F3-14",
  "F3P-19A", "F3P-19B", "F3P-20A", "F3P-20B", "F3P-20C",
]);
const OTHER_RECEIPT_LINES = new Set(["F3X-17", "F3-15", "F3P-21"]);
const NON_GIFT_RE =
  /\b(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS|LIST SALE|LIST RENTAL|RENTAL INCOME|GAIN ON INVESTMENT|INVESTMENT ACCOUNT GAIN|INVESTMENT GAIN|UNREALIZED|CHANGE IN MARKET VALUE|INSURANCE CLAIM)/i;

export type NonGiftReason =
  | "liquidation"
  | "partnership_parent"
  | "restatement"
  | "jfc_memo_attribution"
  | "conduit_earmark_memo"
  | "non_contribution_line"
  | "other_receipt_not_gift";

function isMemo(receipt: any): boolean {
  return String(receipt?.memo_code || "").trim().toUpperCase() === "X";
}

function isJfcMemoAttribution(receipt: any): boolean {
  if (!isMemo(receipt)) return false;
  return (
    JFC_MEMO_RECEIPT_TYPE_RE.test(String(receipt.receipt_type || "").trim()) ||
    JFC_MEMO_LABEL_RE.test(`${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""}`)
  );
}

function nonContributionLine(receipt: any): NonGiftReason | null {
  const line = String(receipt.line_number || "").toUpperCase();
  if (!line) return null;
  const form = String(receipt.filing_form || "F3X").toUpperCase().replace(/[NA]$/, "");
  const key = `${form}-${line}`;
  if (NON_CONTRIBUTION_LINES.has(key)) return "non_contribution_line";
  const text = `${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""} ${receipt.memo_text || ""}`;
  if (OTHER_RECEIPT_LINES.has(key) && NON_GIFT_RE.test(text) && !/JOINT FUNDRAISING|TRANSFER IN/i.test(text)) {
    return "other_receipt_not_gift";
  }
  return null;
}

/** True when the line is a firm's own line whose money is named on partner memo lines. */
export function isPartnershipParent(receipt: any): boolean {
  if (isMemo(receipt)) return false;
  return ATTRIBUTED_PARENT_RE.test(
    `${receipt.memo_text || ""} ${receipt.receipt_type_full || ""} ${receipt.receipt_type_desc || ""}`,
  );
}

/**
 * Why a filed Schedule A line is not a gift, or null when it is one. The same
 * answer as nonContributionReason in scripts/ingest/_lib.js.
 */
export function nonGiftReason(receipt: any): NonGiftReason | null {
  const text = `${receipt.receipt_type_full || ""} ${receipt.memo_text || ""}`;
  if (LIQUIDATION_RE.test(text)) return "liquidation";
  if (isPartnershipParent(receipt)) return "partnership_parent";
  if (isMemo(receipt) && RESTATEMENT_RE.test(text)) return "restatement";
  if (isJfcMemoAttribution(receipt)) return "jfc_memo_attribution";
  if (EARMARK_MEMO_RE.test(text) || CONDUIT_TOTAL_RE.test(String(receipt.contributor_occupation || ""))) {
    return "conduit_earmark_memo";
  }
  return nonContributionLine(receipt);
}

function lineIdOf(receipt: any): bigint | null {
  const v = receipt?.sub_id;
  if (v === null || v === undefined) return null;
  const text = String(v).trim();
  if (!/^\d+$/.test(text)) return null;
  return BigInt(text);
}

function cents(v: unknown): number {
  return Math.round(Number(v || 0) * 100);
}

/**
 * The partner memo lines that stand for a firm's own line, out of one batch of
 * lines read for one committee. Returns the FEC line ids (sub_id, as text) of
 * the memo lines to keep, and of the firm lines they replace.
 *
 * A memo line is tied to a firm line in one of two ways, both taken from the
 * filing itself:
 *   1. its back reference is the firm line's transaction id (Defend American
 *      Jobs files this way). These are kept whatever they add up to, because
 *      the filing states the tie. This holds even when the filer gave the
 *      memo line a joint fundraising code (30J, 31J, 32J), as the Republican
 *      National Committee does for trusts.
 *   2. it has no back reference and sits directly after the firm line in the
 *      same filing, on the same day, and the run of such lines adds up to the
 *      firm line exactly (Fairshake and Protect Progress file this way; the
 *      FEC numbers the lines of a filing in order).
 * A firm line with no partner lines found is left for the caller to decide.
 */
export function partnerLinesFor(lines: any[]): {
  partnerLineIds: Set<string>;
  replacedParentIds: Set<string>;
  unmatchedParentIds: Set<string>;
} {
  const partnerLineIds = new Set<string>();
  const replacedParentIds = new Set<string>();
  const unmatchedParentIds = new Set<string>();

  const byLineId = new Map<string, any>();
  for (const l of lines) {
    const id = lineIdOf(l);
    if (id !== null) byLineId.set(id.toString(), l);
  }

  for (const parent of lines) {
    if (!isPartnershipParent(parent)) continue;
    const parentId = lineIdOf(parent);
    if (parentId === null) continue;
    const parentKey = parentId.toString();
    const parentTxn = String(parent.transaction_id || "").trim();
    const day = String(parent.contribution_receipt_date || "").slice(0, 10);

    // 1. Memo lines that point back at the firm line.
    const pointed = parentTxn
      ? lines.filter(
          (l) =>
            isMemo(l) &&
            String(l.back_reference_transaction_id || "").trim() === parentTxn &&
            String(l.committee_id || "") === String(parent.committee_id || "") &&
            cents(l.contribution_receipt_amount) > 0 &&
            !RESTATEMENT_RE.test(`${l.receipt_type_full || ""} ${l.memo_text || ""}`),
        )
      : [];
    if (pointed.length > 0) {
      for (const l of pointed) {
        const id = lineIdOf(l);
        if (id !== null) partnerLineIds.add(id.toString());
      }
      replacedParentIds.add(parentKey);
      continue;
    }

    // 2. The run of memo lines directly after the firm line.
    const run: string[] = [];
    let sum = 0;
    const target = cents(parent.contribution_receipt_amount);
    for (let step = BigInt(1); step <= BigInt(40) && sum < target; step += BigInt(1)) {
      const next = byLineId.get((parentId + step).toString());
      if (!next) break;
      if (!isMemo(next)) break;
      if (String(next.back_reference_transaction_id || "").trim() !== "") break;
      if (String(next.contribution_receipt_date || "").slice(0, 10) !== day) break;
      if (String(next.file_number || "") !== String(parent.file_number || "")) break;
      if (nonGiftReason(next) !== null) break;
      sum += cents(next.contribution_receipt_amount);
      run.push((parentId + step).toString());
    }
    if (run.length > 0 && sum === target) {
      for (const id of run) partnerLineIds.add(id);
      replacedParentIds.add(parentKey);
    } else {
      unmatchedParentIds.add(parentKey);
    }
  }

  return { partnerLineIds, replacedParentIds, unmatchedParentIds };
}

export type LineVerdict =
  | { keep: true; as: "gift" | "partner_line" | "firm_line_without_partner_lines" }
  | { keep: false; reason: NonGiftReason | "memo_line" };

/**
 * What a weekly loader does with one line of a batch.
 *   - a partner memo line tied to a firm line is stored and counted;
 *   - the firm line it replaces is not stored;
 *   - a firm line whose partner lines were not found in the batch is stored,
 *     because it is then the only record of the money (the rule of migration
 *     360). The row is marked so a later pass can find it if the partner
 *     lines arrive;
 *   - any other memo line is skipped, as before;
 *   - any other line the main loader would not count is skipped.
 */
export function verdictFor(
  receipt: any,
  batch: ReturnType<typeof partnerLinesFor>,
): LineVerdict {
  const id = lineIdOf(receipt);
  const key = id === null ? null : id.toString();
  if (key && batch.partnerLineIds.has(key)) return { keep: true, as: "partner_line" };
  const reason = nonGiftReason(receipt);
  if (reason === "partnership_parent") {
    if (key && batch.replacedParentIds.has(key)) return { keep: false, reason };
    return { keep: true, as: "firm_line_without_partner_lines" };
  }
  if (reason) return { keep: false, reason };
  if (isMemo(receipt)) return { keep: false, reason: "memo_line" };
  return { keep: true, as: "gift" };
}

/** The donation type for a filed line, as the main loader sets it. */
export function donationTypeFor(receipt: any): "individual" | "corporate" | "party" | "pac" {
  const et = String(receipt?.entity_type || "").toUpperCase();
  if (et === "IND") return "individual";
  if (et === "ORG") return "corporate";
  if (et === "PTY") return "party";
  if (et === "COM" || et === "PAC" || et === "CAN" || et === "CCM") return "pac";
  return "individual";
}

/** The fields the main loader keeps with a row so a line can be judged again in SQL. */
export function auditFieldsFor(receipt: any): Record<string, unknown> {
  return {
    fec_filing_form: receipt.filing_form || null,
    fec_memo_text: receipt.memo_text || null,
    fec_receipt_type: receipt.receipt_type_full || receipt.receipt_type_desc || null,
    fec_receipt_type_code: receipt.receipt_type || null,
    fec_back_reference_transaction_id: receipt.back_reference_transaction_id || null,
    fec_contributor_name: receipt.contributor_name || null,
    fec_contributor_id: receipt.contributor_id || null,
  };
}

/**
 * The two-year periods a weekly loader reads on a given day. The FEC names a
 * period by its even year. The loader reads the current period, and through
 * 31 March of an odd year also the one that has just closed, so the year-end
 * reports (due 31 January) and their first amendments are still picked up.
 */
export function loaderCycles(today: Date = new Date()): number[] {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;
  const current = year % 2 === 0 ? year : year + 1;
  if (year % 2 === 1 && month <= 3) return [current, current - 2];
  return [current];
}
