// src/lib/dc-map/names.test.ts
//
// Names on the map carry no middle initials.

import { describe, expect, it } from "vitest";
import { displayName, formerName } from "./names";

describe("displayName", () => {
  it("drops initials and keeps surnames, suffixes and nicknames", () => {
    expect(displayName("Jeremy S. McPike")).toBe("Jeremy McPike");
    expect(displayName("Rozia A. Henson, Jr.")).toBe("Rozia Henson, Jr.");
    expect(displayName("C. Todd Gilbert")).toBe("Todd Gilbert");
    expect(displayName("Jennifer D. Carroll Foy")).toBe("Jennifer Carroll Foy");
    expect(displayName("Richard C. \"Rip\" Sullivan, Jr.")).toBe("Richard \"Rip\" Sullivan, Jr.");
    expect(displayName("J.D. \"Danny\" Diggs")).toBe("Danny Diggs");
    expect(displayName("A.C. Cordoza")).toBe("A.C. Cordoza");
    expect(displayName("JJ Singh")).toBe("JJ Singh");
    expect(displayName("Kannan Srinivasan (Virginia candidate)")).toBe("Kannan Srinivasan");
    expect(displayName("Kannan Srinivasan (Virginia legislator)")).toBe("Kannan Srinivasan");
  });

  it("uses the current name where the record changed it", () => {
    expect(displayName("Ellen H. Campbell", "Virginia:97679db1-da0a-4626-a90c-5bac37367cd2")).toBe("Ellen McLaughlin");
    expect(formerName("Virginia:5a61a2d0-c7df-4bf7-9ce8-cb54dffb760d")).toBe("Emily Brewer");
  });
});
