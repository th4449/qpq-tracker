import { describe, expect, it } from "vitest";
import { flowKind, flowPhrase, isGift, summarizeMoney } from "./graph-flows";

describe("flowKind", () => {
  it("tells a gift from spending for or against a candidate", () => {
    expect(flowKind({ type: "donation", kind: "gift", support_oppose: "S" })).toBe("gift");
    expect(flowKind({ type: "donation", kind: "independent_expenditure", support_oppose: "S" })).toBe("spending_for");
    expect(flowKind({ type: "donation", kind: "independent_expenditure", support_oppose: "O" })).toBe("spending_against");
    expect(flowKind({ type: "donation", kind: "independent_expenditure", support_oppose: "U" })).toBe("spending_side_unknown");
    expect(flowKind({ type: "voted_on" })).toBeNull();
  });

  it("reads data from before migration 378 as it was read then", () => {
    expect(flowKind({ type: "donation", support_oppose: "S" })).toBe("gift");
    expect(flowKind({ type: "donation" })).toBe("gift");
    expect(flowKind({ type: "donation", support_oppose: "O" })).toBe("spending_against");
    expect(isGift({ type: "donation", support_oppose: "O" })).toBe(false);
  });

  it("words spending so it does not read as money received", () => {
    expect(flowPhrase("gift", false)).toBe("Funded by");
    expect(flowPhrase("spending_for", false)).toBe("Supported by spending from");
    expect(flowPhrase("spending_against", false)).toBe("Opposed by spending from");
    expect(flowPhrase("spending_for", true)).toBe("Spent in support of");
  });
});

describe("summarizeMoney", () => {
  const nodes = new Map([
    ["pac", { id: "pac" }],
    ["cand", { id: "cand" }],
    ["donor", { id: "donor" }],
  ]);
  const edges = [
    { source: "donor", target: "pac", type: "donation", kind: "gift", support_oppose: "S", amount: 1000, count: 2 },
    { source: "pac", target: "cand", type: "donation", kind: "gift", support_oppose: "S", amount: 5000, count: 1 },
    { source: "pac", target: "cand", type: "donation", kind: "independent_expenditure", support_oppose: "S", amount: 900000, count: 7 },
    { source: "pac", target: "cand", type: "donation", kind: "independent_expenditure", support_oppose: "O", amount: 40000, count: 3 },
    { source: "cand", target: "bill", type: "voted_on" },
  ];

  it("counts only gifts as received by the candidate", () => {
    const s = summarizeMoney("cand", edges, nodes);
    expect(s.receivedTotal).toBe(5000);
    expect(s.receivedCount).toBe(1);
    expect(s.spendingForThis).toBe(900000);
    expect(s.spendingAgainstThis).toBe(40000);
  });

  it("counts only gifts as given by the committee, and its spending apart", () => {
    const s = summarizeMoney("pac", edges, nodes);
    expect(s.givenTotal).toBe(5000);
    expect(s.receivedTotal).toBe(1000);
    expect(s.spentFor).toBe(900000);
    expect(s.spentAgainst).toBe(40000);
    expect(s.givenDetail).toHaveLength(1);
  });
});
