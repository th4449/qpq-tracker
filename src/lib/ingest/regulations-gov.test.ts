// src/lib/ingest/regulations-gov.test.ts
//
// A docket code with no agency row is matched through the Federal Register
// agency list, and only when one agency carries that short name. DOI and FMCS
// were minted as new agency rows on 2026-12-09 beside the Department of the
// Interior and the Federal Mediation and Conciliation Service.

import { describe, expect, it } from "vitest";
import { frSlugForDocketCode } from "./regulations-gov";

// Rows as the Federal Register API returns them (federalregister.gov/api/v1/agencies.json).
const agencies = [
  { short_name: "DOI", slug: "interior-department" },
  { short_name: "FMCS", slug: "federal-mediation-and-conciliation-service" },
  { short_name: "FS", slug: "fiscal-service" },
  { short_name: "FS", slug: "forest-service" },
  { short_name: null, slug: "no-short-name-agency" },
];

describe("frSlugForDocketCode", () => {
  it("maps a docket code to the one agency with that short name", () => {
    expect(frSlugForDocketCode("DOI", agencies)).toBe("interior-department");
    expect(frSlugForDocketCode("fmcs", agencies)).toBe("federal-mediation-and-conciliation-service");
  });

  it("refuses a short name two agencies share", () => {
    expect(frSlugForDocketCode("FS", agencies)).toBeNull();
  });

  it("refuses an unknown or empty code", () => {
    expect(frSlugForDocketCode("ZZZ", agencies)).toBeNull();
    expect(frSlugForDocketCode("  ", agencies)).toBeNull();
  });
});
