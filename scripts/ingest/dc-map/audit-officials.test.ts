// scripts/ingest/dc-map/audit-officials.test.ts
//
// The officials audit: a committee must name the member it is filed under,
// by surname and first name, with nicknames and one former surname read
// from the record. A shared surname alone is not enough.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { committeeNames, rollIds, sameName } = require("./audit-officials.js");

describe("committeeNames", () => {
  it("accepts the member's own committee under the names the record uses", () => {
    expect(committeeNames("Reid for Delegate - David", "David A. Reid")).toBe(true);
    expect(committeeNames("Morefield for Delegate - Will", "James W. Morefield")).toBe(true);
    expect(committeeNames("Sullivan for Delegate - Rip", "Richard C. \"Rip\" Sullivan, Jr.")).toBe(true);
    expect(committeeNames("O'Quinn for Delegate - Israel", "Israel D. O'Quinn")).toBe(true);
    expect(committeeNames("Tata for Delegate - Anne Ferrell", "Anne Ferrell Tata")).toBe(true);
    expect(committeeNames("Earley for Delegate - Mark Jr", "Mark L. Earley, Jr.")).toBe(true);
    expect(committeeNames("Cordoza for Delegate - AC", "A.C. Cordoza")).toBe(true);
    expect(committeeNames("Brewer for Delegate - Emily", "Emily M. Jordan")).toBe(true);
  });

  it("rejects another person's committee with the same surname or first name", () => {
    expect(committeeNames("Reid for Delegate - John", "David A. Reid")).toBe(false);
    expect(committeeNames("Brewer for Delegate - Emily", "Emily Smith")).toBe(false);
  });
});

describe("sameName", () => {
  it("matches a first name or initial with the surname", () => {
    expect(sameName("Kannan Srinivasan (Virginia candidate)", "Kannan Srinivasan")).toBe(true);
    expect(sameName("Michael J. Jones", "Mike Jones")).toBe(true);
    expect(sameName("David A. Reid", "John Reid")).toBe(false);
  });
});

describe("rollIds", () => {
  it("gives the ids a chamber and number can have in VOTE.CSV", () => {
    expect(rollIds("senate", 1527)).toEqual(["SV1527"]);
    expect(rollIds("house", 660)).toContain("HV0660");
    expect(rollIds("house", 2619864)).toContain("2619864");
  });
});
