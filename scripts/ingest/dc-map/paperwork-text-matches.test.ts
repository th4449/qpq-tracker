// scripts/ingest/dc-map/paperwork-text-matches.test.ts
//
// The text match quotes the sentence that mentions a data center, and
// prefers one about the request over one about the neighbors.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { bestQuote } = require("./paperwork-text-matches.js");

describe("bestQuote", () => {
  it("prefers the sentence about the request, and gives its page", () => {
    const q = bestQuote([
      "The property is east of an existing data center campus. It is vacant.",
      "Introduction\nThe Applicant seeks to rezone the Subject Property to the PD-IP district to allow its development with data\ncenter and other PD-IP uses.",
    ]);
    expect(q.page).toBe(2);
    expect(q.quote).toBe("The Applicant seeks to rezone the Subject Property to the PD-IP district to allow its development with data center and other PD-IP uses.");
  });

  it("returns nothing when no page mentions a data center", () => {
    expect(bestQuote(["A retail center of 120,000 square feet.", ""])).toBeNull();
  });
});
