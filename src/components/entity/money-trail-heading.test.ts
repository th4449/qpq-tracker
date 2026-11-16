// src/components/entity/money-trail-heading.test.ts
//
// The Money Trail heading is derived from every trail under it, never from
// the single strongest row. Regression test for the Marc Andreessen page,
// which announced "How money flowed to Marc Andreessen" above $42M of his
// own giving because three small mis-attributed "received" rows carried
// policy outcomes and therefore outscored the giving rows.

import { describe, expect, it } from "vitest";
import { remainderPhrase, trailHeading, trailScope, trailSliceLabel, trailSubtitle, trailTotals } from "./money-trail-heading";

describe("trailScope", () => {
  it("is 'given' only when every trail shows the entity giving", () => {
    expect(trailScope(["given", "given", "given"])).toBe("given");
  });

  it("is 'received' only when every trail shows the entity receiving", () => {
    expect(trailScope(["received"])).toBe("received");
  });

  it("is 'mixed' when the entity gives in some trails and receives in others, whatever comes first", () => {
    expect(trailScope(["received", "given", "given"])).toBe("mixed");
    expect(trailScope(["given", "given", "received"])).toBe("mixed");
  });

  it("is 'via_relation' when the trails were reached through a relationship hop", () => {
    expect(trailScope(["via_relation", "via_relation"])).toBe("via_relation");
  });

  it("does not claim a direction for an empty set", () => {
    expect(trailScope([])).toBe("mixed");
  });
});

describe("trailHeading", () => {
  it("never says money flowed TO an entity that also gave in the same set", () => {
    const scope = trailScope(["received", "given"]);
    expect(trailHeading(scope, "Marc Andreessen")).toBe("How money associated with Marc Andreessen flowed");
    expect(trailHeading(scope, "Marc Andreessen")).not.toContain("flowed to");
  });

  it("keeps the direct wording when the direction is uniform", () => {
    expect(trailHeading("given", "AIPAC")).toBe("How money flowed from AIPAC");
    expect(trailHeading("received", "Sen. Fetterman")).toBe("How money flowed to Sen. Fetterman");
    expect(trailHeading("via_relation", "Champ Titles")).toBe("Money connected to Champ Titles");
  });
});

describe("trailSubtitle and remainderPhrase", () => {
  it("explains a mixed set and names the entity", () => {
    expect(trailSubtitle("mixed", "Marc Andreessen")).toContain("giver in some of these trails");
    expect(trailSubtitle("given", "AIPAC")).toBeNull();
    expect(trailSubtitle("received", "AIPAC")).toBeNull();
    expect(trailSubtitle("via_relation", "Champ Titles")).toContain("directly connected to Champ Titles");
  });

  it("uses a directionless phrase for a mixed remainder", () => {
    expect(remainderPhrase("given")).toBe("gave to");
    expect(remainderPhrase("received")).toBe("received from");
    expect(remainderPhrase("mixed")).toBe("is connected by money to");
    expect(remainderPhrase("via_relation")).toBe("is connected by money to");
  });
});

describe("trailSliceLabel", () => {
  it("calls the figure a slice when the query hit its row limit", () => {
    expect(trailSliceLabel(150, 150, 150)).toBe("sum of the 150 largest tracked donations shown, not a total");
    expect(trailSliceLabel(150, 150, 150)).toContain("not a total");
  });
  it("does not call a complete read a slice", () => {
    expect(trailSliceLabel(4, 4, 150)).toBe("sum of 4 tracked donations shown");
    expect(trailSliceLabel(1, 1, 150)).toBe("sum of 1 tracked donation shown");
  });
});

// Leading the Future's page printed "$107.1M": $75.1M received from its
// donors plus the $32M it then sent to its own two arms. Money in and money
// out are the same dollars at two points and are reported apart.
describe("trailTotals", () => {
  it("keeps money in and money out apart", () => {
    const t = trailTotals([
      { direction: "received", totalAmount: 25_000_000 },
      { direction: "received", totalAmount: 50_100_000 },
      { direction: "given", totalAmount: 17_500_000 },
      { direction: "given", totalAmount: 14_500_000 },
    ]);
    expect(t.received).toBe(75_100_000);
    expect(t.given).toBe(32_000_000);
    expect(t.other).toBe(0);
  });

  it("does not fold indirect trails into either side", () => {
    const t = trailTotals([
      { direction: "via_relation", totalAmount: 10 },
      { direction: "given", totalAmount: 5 },
    ]);
    expect(t).toEqual({ received: 0, given: 5, other: 10 });
  });
});
