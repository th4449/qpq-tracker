// Guards the cross-filer rule in _lib.js (migration 396). One PAC payment is
// on the payer's Schedule B (fec_pac_outflows) and the recipient's Schedule A
// (fec_pac_inflows). The rule compared the two only when both rows carried the
// same type, and the loaders type one payment differently: Katherine Clark for
// Congress's $500,000 to the DCCC building fund was "pac" on the payer's line
// and "party" on the receipt, and counted twice. 133 pairs, $2.83M.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crossFilerDecision } = require("./_lib.js");

const payer = (id: string, date: string, type = "pac", extra: Record<string, unknown> = {}) =>
  ({ id, date, type, metadata: { source: "fec_pac_outflows", fec_sub_id: `p-${id}`, ...extra } });
const copy = (id: string, date: string, type = "party", extra: Record<string, unknown> = {}) =>
  ({ id, date, type, metadata: { source: "fec_pac_inflows", fec_sub_id: `r-${id}`, ...extra } });

const incomingCopy = { date: "2024-09-18", type: "party", metadata: { source: "fec_pac_inflows", fec_sub_id: "new-r" } };
const incomingPayer = { date: "2024-09-18", type: "pac", metadata: { source: "fec_pac_outflows", fec_sub_id: "new-p" } };

describe("crossFilerDecision", () => {
  it("refuses a recipient copy of a payer line typed differently", () => {
    expect(crossFilerDecision(incomingCopy, [payer("a", "2024-09-18", "pac")])).toEqual({ action: "duplicate" });
  });

  it("lets a payer line replace the nearest recipient copy, whatever its type", () => {
    const nearby = [copy("far", "2024-09-30", "party"), copy("near", "2024-09-20", "pac")];
    expect(crossFilerDecision(incomingPayer, nearby)).toEqual({ action: "replace", id: "near" });
  });

  it("ignores rows that no longer count", () => {
    expect(crossFilerDecision(incomingCopy, [payer("q", "2024-09-18", "pac", { quarantined: true })])).toEqual({ action: "insert" });
    expect(crossFilerDecision(incomingPayer, [copy("c", "2024-09-18", "party", { quarantined: "true" })])).toEqual({ action: "insert" });
    expect(crossFilerDecision(incomingCopy, [payer("s", "2024-09-18", "pac", { superseded_filing: "20240920" })])).toEqual({ action: "insert" });
  });

  it("treats the same filed line arriving again as a duplicate", () => {
    const again = copy("old", "2024-09-18", "pac", { fec_sub_id: "new-r" });
    expect(crossFilerDecision(incomingCopy, [again])).toEqual({ action: "duplicate" });
  });

  it("inserts when the other side has nothing", () => {
    expect(crossFilerDecision(incomingCopy, [copy("sibling", "2024-09-18")])).toEqual({ action: "insert" });
    expect(crossFilerDecision(incomingPayer, [])).toEqual({ action: "insert" });
  });

  it("leaves rows from other loaders and independent expenditures alone", () => {
    expect(crossFilerDecision({ ...incomingCopy, metadata: { source: "fec_individual_donors" } }, [payer("a", "2024-09-18")])).toEqual({ action: "insert" });
    expect(crossFilerDecision({ ...incomingCopy, type: "independent_expenditure" }, [payer("a", "2024-09-18")])).toEqual({ action: "insert" });
  });
});
