// src/lib/dc-map/money-kinds.test.ts
//
// Money kinds must match the SQL classifier (migration 312) case for case,
// and no helper may add kinds or forms together or print an unlabeled
// figure (PLAN.md, section 3: "Kinds are never summed together").

import { describe, it, expect } from "vitest";
import cases from "./money-kind-cases.json";
import {
  MONEY_KINDS,
  moneyKind,
  totalsByKind,
  formatMoneyFigure,
  UnlabeledFigureError,
  type ContributorClass,
  type PartyRole,
} from "./money-kinds";

describe("moneyKind", () => {
  it.each(cases)("$class with roles $roles is $expected", (c) => {
    expect(moneyKind(c.class as ContributorClass | null, c.roles as PartyRole[] | null)).toBe(c.expected);
  });

  it("covers every kind in the shared cases", () => {
    const seen = new Set(cases.map((c) => c.expected).filter(Boolean));
    for (const kind of MONEY_KINDS) expect(seen.has(kind)).toBe(true);
  });
});

describe("totalsByKind", () => {
  const lines = [
    { money_kind: "pac" as const, form: "cash" as const, amount: 2500 },
    { money_kind: "pac" as const, form: "cash" as const, amount: 500 },
    { money_kind: "union" as const, form: "in_kind" as const, amount: 55000 },
    { money_kind: "landowner_personal" as const, form: "cash" as const, amount: 100000 },
  ];

  it("keeps kinds and forms apart", () => {
    const totals = totalsByKind(lines);
    expect(totals.pac).toEqual({ cash: 3000, in_kind: 0 });
    expect(totals.union).toEqual({ cash: 0, in_kind: 55000 });
    expect(totals.landowner_personal.cash).toBe(100000);
  });

  it("has no total across kinds or forms", () => {
    const totals = totalsByKind(lines);
    expect(Object.keys(totals).sort()).toEqual([...MONEY_KINDS].sort());
    for (const kind of MONEY_KINDS) expect(Object.keys(totals[kind]).sort()).toEqual(["cash", "in_kind"]);
  });

  it("rejects a line with no kind", () => {
    expect(() => totalsByKind([{ money_kind: null as never, form: "cash", amount: 1 }])).toThrow(UnlabeledFigureError);
  });
});

describe("formatMoneyFigure", () => {
  it("prints the kind and form with the amount", () => {
    expect(formatMoneyFigure({ amount: 2500, kind: "pac", form: "cash" })).toBe("$2,500 (PAC, cash)");
    expect(formatMoneyFigure({ amount: 55000, kind: "union", form: "in_kind" })).toBe("$55,000 (union, in kind)");
  });

  it("refuses a bare dollar figure", () => {
    expect(() => formatMoneyFigure({ amount: 2500 })).toThrow(UnlabeledFigureError);
    expect(() => formatMoneyFigure({ amount: 2500, kind: "pac" })).toThrow(UnlabeledFigureError);
    expect(() => formatMoneyFigure({ amount: 2500, kind: "total" as never, form: "cash" })).toThrow(UnlabeledFigureError);
  });
});
