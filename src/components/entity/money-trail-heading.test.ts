// src/components/entity/money-trail-heading.test.ts
//
// The Money Trail heading is derived from every trail under it, never from
// the single strongest row. Regression test for the Marc Andreessen page,
// which announced "How money flowed to Marc Andreessen" above $42M of his
// own giving because three small mis-attributed "received" rows carried
// policy outcomes and therefore outscored the giving rows.

import { describe, expect, it } from "vitest";
import { remainderPhrase, trailHeading, trailScope, trailSubtitle } from "./money-trail-heading";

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
