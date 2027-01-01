import { describe, expect, it } from "vitest";
import { compareCycle, type Ledger } from "./compare";
import baseline from "./fairshake.json";

const periods = baseline.cycles.find(c => c.cycle === 2024)!.reports;
const ripple = periods.flatMap(p => p.lines).find(l => l.transaction === "SA11AI.4423")!;
const row: Ledger = { id: "ripple", date: ripple.date, cents: ripple.cents, cycle: 2024, eligible: true,
  schedule: "A", transaction: ripple.transaction, lineId: null, recipientFec: null, aggregate: false };
const compare = (rows: Ledger[]) => compareCycle(2024, periods, rows, baseline.payees);
describe("committee reconciliation", () => {
  it("requires one ledger row per current, nonmemo filing transaction", () => {
    expect(compare([row]).amounts.A.matched).toBe(2000000000);
    expect(compare([row, { ...row, id: "other" }]).amounts.A.matchedRows).toBe(0);
    expect(compare([{ ...row, eligible: false }]).amounts.A.excluded).toBe(row.cents);
    expect(compare([{ ...row, date: "2025-01-01" }]).outOfPeriod).toBe(1);
    expect(compare([{ ...row, cents: row.cents + 1 }]).amounts.A.matchedRows).toBe(0);
  });
  it("keeps memo attributions and unresolved aggregates out of matched money", () => {
    const memo = periods.flatMap(p => p.lines).find(l => l.schedule === "A" && "memo" in l && l.memo)!;
    const c = compare([{ ...row, date: memo.date, cents: memo.cents, transaction: memo.transaction },
      { ...row, id: "aggregate", aggregate: true, schedule: "E" }]);
    expect(c.amounts.A.memoRows).toBe(1);
    expect(c.amounts.A.matched).toBe(0);
    expect(c.amounts.E.aggregates).toBe(row.cents);
    expect(c.amounts.E.matched).toBe(0);
  });
  it("requires the recipient committee and an identified counterparty receipt for a mirror transfer", () => {
    const transfer = periods.flatMap(p => p.lines).find(l => l.schedule === "B" && "payee" in l && l.payee === "Defend American Jobs")!;
    const give: Ledger = { ...row, schedule: "B", date: transfer.date, cents: transfer.cents, transaction: null, recipientFec: "C00836221", lineId: "receipt" };
    expect(compare([give]).amounts.B.matchedRows).toBe(1);
    expect(compare([{ ...give, recipientFec: "other" }]).amounts.B.matchedRows).toBe(0);
    expect(compare([{ ...give, lineId: null }]).amounts.B.matchedRows).toBe(0);
  });
});
